'use strict'
/**
 * Health Engine 状态机：createState 与 reduce。
 *
 * 不变量：
 * - reduce 不修改传入的 state（每次先 structuredClone），不做 I/O，不读 Date.now、Math.random。
 * - 非法事件不改变状态；同一事件 ID 重发是幂等的；ID 相同但内容不同视为冲突并拒绝。
 * - 会话内序号严格递增。序号倒退或重复 → 拒绝；序号跳跃 → 接受但记一条「不确定」诊断，不回填。
 * - 时间只用事件自带的单调时间与墙钟。墙钟回退只记诊断并让日历规则停止自动提示，不补任何时间。
 */

const { validateEvent, ACTION_ATTRIBUTES, isPlainObject } = require('./contract.cjs')
const { isoFromMs, msFromIso } = require('./clock.cjs')
const { canonicalJson, sha256 } = require('./registry.cjs')
const { normalizeConfig, effectiveParameters } = require('./policy.cjs')
const { emptyExposure, assessWorkInterval, accrue, resetSegment, breakContinuity } = require('./exposure.cjs')
const { evaluateAction, R04, R06 } = require('./actions.cjs')
const { OPEN_STATUSES, listCandidates, calendarOccurrence } = require('./evaluator.cjs')

const SCHEMA_VERSION = 1
// 可以再次产生新 episode 的状态。到期、已展示、已接受、计时中、已推迟都是「进行中」。
const SETTLED_STATUSES = ['idle', 'skipped', 'dismissed', 'expired', 'cancelled', 'confirmed']
const CALENDAR_KIND = 'calendar_reminder'
const MAX_INTERVAL_DEFAULT_MS = 60 * 1000

function newRuleState(version) {
  return {
    rule_version: version,
    episode: 0,
    status: 'idle',
    exposure_since_opportunity_ms: 0,
    reinvitation_budget_ms: 0,
    due_at_utc: null,
    next_offer_not_before_ms: null,
    last_disposition: null,
    last_confirmed_action_id: null,
    last_outcome: null,
    hold_segment: null, // 「今天不再邀请」 holds until the observation segment ends
  }
}

function emptyHydration() {
  return {
    by_basis: {
      direct_drinking_water: { known_ml: 0, reports: 0, unknown_volume_reports: 0 },
      total_water: { known_ml: 0, reports: 0, unknown_volume_reports: 0 },
    },
    basis_unknown: { reports: 0 },
  }
}

/**
 * 创建会话状态。config 是用户设置（全部规则默认关闭）；registry 来自 loadRegistry。
 * initialLedger：重启后恢复的最小去重账本（只含日历 occurrence 的处置，不含行为历史）。
 */
function createState({ config, registry, sessionId, initialLedger = null } = {}) {
  if (!registry || !registry.rules) throw new Error('createState: registry is required')
  if (typeof sessionId !== 'string' || !sessionId) throw new Error('createState: sessionId is required')
  const configDiagnostics = []
  const normalized = normalizeConfig(config, registry, configDiagnostics)
  return {
    schema_version: SCHEMA_VERSION,
    session_id: sessionId,
    registry: {
      mode: registry.mode,
      synthetic: registry.synthetic,
      registry_version: registry.versions.registry,
      ruleset_version: registry.versions.ruleset,
    },
    sequence: 0,
    last_monotonic_ms: null,
    processed: {},
    tombstones: {},
    context: {
      session_active: false,
      device_state: 'UNKNOWN',
      consent: { work_proxy: false, history_opt_in: false, notifications: false },
      modes: { quiet: false, focus: false, pause: false, hidden: false },
      wall: { last_ms: null, regressed: false },
    },
    config: normalized,
    exposure: emptyExposure(),
    rules: Object.fromEntries([...registry.rules.keys()].map((id) => [id, newRuleState(registry.rules.get(id).version)])),
    interventions: {},
    actions: { order: [], by_id: {} },
    hydration: emptyHydration(),
    ledger: {
      occurrences: isPlainObject(initialLedger) && isPlainObject(initialLedger.occurrences) ? structuredClone(initialLedger.occurrences) : {},
      last_zone: isPlainObject(initialLedger) && typeof initialLedger.last_zone === 'string' ? initialLedger.last_zone : null,
      last_activity_wall_ms: null,
      zone_changed_wall_ms: null,
    },
    config_diagnostics: configDiagnostics,
  }
}

function rejected(state, event, code, message) {
  return {
    state,
    accepted: false,
    diagnostics: [{ code, message: message || code, event_id: event && event.id, sequence: event && event.sequence }],
    effects: [],
  }
}

/**
 * reduce：把一个事件应用到一个状态上，返回 { state, accepted, diagnostics, effects }。
 * 被拒绝时返回原 state（同一个引用），accepted 为 false。
 * calendarResolver：日历规则在 OFFERED / ACTION_REPORTED 时需要它换算本地窗口；缺了就拒绝这两类事件。
 */
function reduce(state, event, registry, { calendarResolver = null } = {}) {
  if (!isPlainObject(state) || !isPlainObject(registry)) throw new Error('reduce: state and registry are required')
  const error = validateEvent(event, { registryMode: registry.mode, sessionId: state.session_id, ruleIds: [...registry.rules.keys()] })
  if (error) return rejected(state, event, error.code, error.detail ? `${error.code}: ${error.detail}` : undefined)

  // —— 幂等与顺序 ——
  const fingerprint = sha256(canonicalJson(event))
  const seen = state.processed[event.id]
  if (seen !== undefined) {
    if (seen === fingerprint) {
      return { state, accepted: false, idempotent: true, diagnostics: [{ code: 'DUPLICATE_EVENT_IGNORED', event_id: event.id }], effects: [] }
    }
    return rejected(state, event, 'EVENT_ID_CONFLICT', 'EVENT_ID_CONFLICT: same id replayed with different content')
  }
  if (state.tombstones[sha256(event.id)]) {
    return { state, accepted: false, idempotent: true, diagnostics: [{ code: 'DELETED_EVENT_IGNORED', event_id: event.id }], effects: [] }
  }
  if (event.sequence <= state.sequence) return rejected(state, event, 'SEQUENCE_OUT_OF_ORDER')
  if (state.last_monotonic_ms !== null && event.monotonic_ms < state.last_monotonic_ms) {
    return rejected(state, event, 'MONOTONIC_TIME_REGRESSED')
  }

  const next = structuredClone(state)
  const diagnostics = []
  const effects = []
  const wallMs = msFromIso(event.wall_utc)

  // —— 时钟诊断：只记录，不回填 ——
  const lastWall = next.context.wall.last_ms
  if (lastWall !== null) {
    const wallDelta = wallMs - lastWall
    const monoDelta = event.monotonic_ms - state.last_monotonic_ms
    if (wallDelta < 0) {
      next.context.wall.regressed = true
      diagnostics.push({ code: 'WALL_CLOCK_REGRESSED', event_id: event.id })
    } else if (Math.abs(wallDelta - monoDelta) > 5000) {
      diagnostics.push({ code: 'WALL_CLOCK_DISCONTINUITY', event_id: event.id, delta_ms: wallDelta - monoDelta })
    }
  }
  if (event.sequence !== state.sequence + 1) {
    // 序号缺口：中间可能丢过事件。标记不确定，不回填。
    diagnostics.push({ code: 'SEQUENCE_GAP', event_id: event.id, expected: state.sequence + 1 })
    next.exposure.discontinuities += 1
    breakContinuity(next.exposure)
  }

  const now = { monotonic_ms: event.monotonic_ms, wall_ms: wallMs }
  const failure = apply(next, event, registry, now, diagnostics, effects, calendarResolver)
  if (failure) return rejected(state, event, failure.code, failure.message)

  next.sequence = event.sequence
  next.processed[event.id] = fingerprint
  next.last_monotonic_ms = event.monotonic_ms
  next.context.wall.last_ms = wallMs
  return { state: next, accepted: true, diagnostics, effects }
}

// 各事件类型的状态变更。返回 null 表示成功，返回 { code } 表示拒绝（调用方丢弃克隆）。
function apply(state, event, registry, now, diagnostics, effects, resolver) {
  const p = event.payload
  const context = state.context
  switch (event.kind) {
    case 'SESSION_BEGIN': {
      if (context.session_active) return { code: 'SESSION_ALREADY_BEGUN' }
      context.session_active = true
      context.device_state = p.device_state
      Object.assign(context.consent, p.consent)
      if ('work_window' in p) state.config.work_window = p.work_window
      state.exposure = emptyExposure()
      for (const ruleState of Object.values(state.rules)) {
        ruleState.exposure_since_opportunity_ms = 0
        ruleState.reinvitation_budget_ms = 0
        ruleState.status = 'idle'
        ruleState.next_offer_not_before_ms = null
        ruleState.hold_segment = null
      }
      noteZone(state, p.zone, now.wall_ms)
      return null
    }
    case 'WORK_INTERVAL': {
      const maxMs = registry.policy && registry.policy.max_work_interval_ms ? registry.policy.max_work_interval_ms : MAX_INTERVAL_DEFAULT_MS
      const info = assessWorkInterval(p, event, context, state.exposure, maxMs)
      if (!info.accept) return { code: info.code }
      if (!info.counts) diagnostics.push({ code: 'INTERVAL_EXCEEDS_MAX', event_id: event.id, unknown_ms: info.unknown_ms })
      accrue(state.rules, state.exposure, info, registry, state.config)
      settleDue(state, registry, now.wall_ms)
      return null
    }
    case 'DEVICE_STATE_CHANGED': {
      context.device_state = p.device_state
      if (p.device_state === 'LOCKED_OR_SUSPENDED') endSegment(state, 'device_locked_or_suspended')
      else if (p.device_state !== 'ACTIVE_ESTIMATE') breakContinuity(state.exposure) // 不确定：暂停累计，保留预算
      return null
    }
    case 'USER_MODE_CHANGED': {
      const turningOn = p.enabled && !context.modes[p.mode]
      context.modes[p.mode] = p.enabled
      if (p.mode === 'pause' && turningOn) endSegment(state, 'paused')
      if (p.mode === 'pause' && !p.enabled) breakContinuity(state.exposure) // 恢复：从新的观测段开始
      return null
    }
    case 'CONSENT_CHANGED': {
      const hadProxy = context.consent.work_proxy
      Object.assign(context.consent, p)
      if (hadProxy && !context.consent.work_proxy) endSegment(state, 'work_proxy_consent_withdrawn')
      return null
    }
    case 'SETTINGS_CHANGED': {
      const before = state.config
      const merged = {
        rules: { ...before.rules },
        applicability: { ...before.applicability },
        sleep_plan: before.sleep_plan,
        work_window: before.work_window,
      }
      for (const [id, value] of Object.entries(p.rules || {})) merged.rules[id] = value
      Object.assign(merged.applicability, p.applicability || {})
      if ('sleep_plan' in p) merged.sleep_plan = p.sleep_plan
      if ('work_window' in p) merged.work_window = p.work_window
      state.config = normalizeConfig(merged, registry, diagnostics)
      syncRuleStates(state, registry, before, now)
      const zone = isPlainObject(state.config.sleep_plan) ? state.config.sleep_plan.zone : null
      if (zone) noteZone(state, zone, now.wall_ms)
      settleDue(state, registry, now.wall_ms)
      return null
    }
    case 'CALENDAR_CHANGED': {
      if ('sleep_plan' in p) state.config.sleep_plan = p.sleep_plan
      const zone = p.zone !== undefined && p.zone !== null ? p.zone : (isPlainObject(p.sleep_plan) ? p.sleep_plan.zone : null)
      if (zone) noteZone(state, zone, now.wall_ms)
      // 重算窗口但不补发：evaluate 会按新时区重新判断，已处置的 occurrence 不会重开。
      return null
    }
    case 'OFFERED': {
      if (state.interventions[p.intervention_id]) return { code: 'INTERVENTION_ALREADY_EXISTS' }
      const wanted = new Set(p.candidate_ids)
      const candidates = listCandidates(state, registry, now, resolver).filter((candidate) => wanted.has(candidate.id))
      if (candidates.length !== wanted.size) return { code: 'UNKNOWN_CANDIDATE' }
      const blocked = candidates.filter((candidate) => !candidate.offer_eligible)
      if (blocked.length) return { code: 'OFFER_NOT_ELIGIBLE', message: `OFFER_NOT_ELIGIBLE: ${blocked.map((c) => `${c.rule_id}[${c.suppress_reasons.join('+')}]`).join(', ')}` }
      state.interventions[p.intervention_id] = {
        id: p.intervention_id,
        candidate_ids: [...p.candidate_ids],
        rule_ids: candidates.map((candidate) => candidate.rule_id),
        status: 'offered',
        offered_at_ms: now.monotonic_ms,
        offered_wall_ms: now.wall_ms,
        timer: null,
        snooze_count: 0,
        trail: [{ status: 'offered', at_ms: now.monotonic_ms }],
      }
      for (const candidate of candidates) {
        state.rules[candidate.rule_id].status = 'offered'
        if (candidate.occurrence_id) {
          state.ledger.occurrences[candidate.occurrence_id] = {
            offered_wall_ms: now.wall_ms, disposed: null, disposed_wall_ms: null, next_offer_not_before_ms: null,
          }
          state.ledger.last_activity_wall_ms = now.wall_ms
        }
      }
      return null
    }
    case 'ACCEPTED':
    case 'TIMER_STARTED':
    case 'TIMER_FINISHED':
    case 'SNOOZED':
    case 'SKIPPED':
    case 'DISMISSED':
    case 'EXPIRED':
    case 'CANCELLED':
      return applyReceipt(state, event, registry, now, resolver)
    case 'ACTION_REPORTED':
      return applyAction(state, event, registry, now, diagnostics, effects, resolver)
    case 'HISTORY_DELETED': {
      const scope = p.scope
      for (const id of Object.keys(state.actions.by_id)) state.tombstones[sha256(id)] = true
      state.actions = { order: [], by_id: {} }
      state.hydration = emptyHydration()
      if (scope === 'all') {
        // 全部删除：设置、账本、去重记录一并清掉，并进入暂停；已处理的事件 ID 只留哈希墓碑，
        // 防止旧事件重放把删掉的内容再建出来。
        for (const id of Object.keys(state.processed)) state.tombstones[sha256(id)] = true
        state.processed = {}
        endSegment(state, 'history_deleted')
        // 会话累计的代理时长与未知时长也是行为数据：一并清零。
        state.exposure = emptyExposure()
        state.config = normalizeConfig({}, registry, diagnostics)
        state.interventions = {}
        state.ledger = { occurrences: {}, last_zone: null, last_activity_wall_ms: null, zone_changed_wall_ms: null }
        context.modes.pause = true
      }
      effects.push({ type: 'history_clear', scope })
      return null
    }
    case 'SESSION_END': {
      if (!context.session_active) return { code: 'SESSION_NOT_ACTIVE' }
      context.session_active = false
      endSegment(state, 'session_end')
      return null
    }
    default:
      return { code: 'UNKNOWN_EVENT_KIND' }
  }
}

// 调度回执：offered → accepted → timer_running → timer_finished，以及 snoozed / skipped /
// dismissed / expired / cancelled。不合法的转换一律拒绝，状态不变。
function applyReceipt(state, event, registry, now, resolver) {
  const p = event.payload
  const intervention = state.interventions[p.intervention_id]
  if (!intervention) return { code: 'UNKNOWN_INTERVENTION' }
  const kind = event.kind
  const status = intervention.status
  const step = (nextStatus, extra) => {
    intervention.status = nextStatus
    intervention.trail.push({ status: nextStatus, at_ms: now.monotonic_ms, ...extra })
  }
  const closeRules = (disposition) => {
    for (const ruleId of intervention.rule_ids) {
      const ruleState = state.rules[ruleId]
      const rule = registry.rules.get(ruleId)
      if (!ruleState || !rule) continue
      if (rule.kind === CALENDAR_KIND) {
        for (const entry of Object.values(state.ledger.occurrences)) {
          if (entry.offered_wall_ms !== null && !entry.disposed) {
            entry.disposed = disposition
            entry.disposed_wall_ms = now.wall_ms
          }
        }
        state.ledger.last_activity_wall_ms = now.wall_ms
      } else {
        ruleState.status = disposition
        ruleState.last_disposition = disposition
        ruleState.next_offer_not_before_ms = null
        ruleState.reinvitation_budget_ms = 0
        // 「今天不再」：到当前观测段结束前都不再产生新 episode。
        ruleState.hold_segment = p.scope === 'today' ? state.exposure.segments : null
      }
    }
  }
  switch (kind) {
    case 'ACCEPTED':
      if (status !== 'offered') return { code: 'INVALID_TRANSITION', message: `INVALID_TRANSITION: accepted from ${status}` }
      step('accepted')
      for (const ruleId of intervention.rule_ids) state.rules[ruleId].status = 'accepted'
      return null
    case 'TIMER_STARTED':
      if (status !== 'accepted') return { code: 'INVALID_TRANSITION', message: `INVALID_TRANSITION: timer_started from ${status}` }
      step('timer_running', { timer_id: p.timer_id, duration_ms: p.duration_ms })
      intervention.timer = { id: p.timer_id, duration_ms: p.duration_ms }
      for (const ruleId of intervention.rule_ids) state.rules[ruleId].status = 'timer_running'
      return null
    case 'TIMER_FINISHED':
      if (status !== 'timer_running' || intervention.timer.id !== p.timer_id) return { code: 'INVALID_TRANSITION', message: `INVALID_TRANSITION: timer_finished from ${status}` }
      step('timer_finished', { timer_id: p.timer_id })
      // 只是定时到点。不生成任何行动回执，不算完成。
      for (const ruleId of intervention.rule_ids) state.rules[ruleId].status = 'timer_finished'
      return null
    case 'SNOOZED': {
      if (!['offered', 'accepted', 'timer_finished'].includes(status)) return { code: 'INVALID_TRANSITION', message: `INVALID_TRANSITION: snoozed from ${status}` }
      const notBefore = now.monotonic_ms + p.duration_ms
      step('snoozed', { duration_ms: p.duration_ms })
      intervention.snooze_count += 1
      for (const ruleId of intervention.rule_ids) {
        const ruleState = state.rules[ruleId]
        ruleState.status = 'snoozed'
        ruleState.next_offer_not_before_ms = notBefore // 只改下一次展示时机，不动暴露预算。
        if (registry.rules.get(ruleId).kind === CALENDAR_KIND) {
          for (const entry of Object.values(state.ledger.occurrences)) {
            if (entry.offered_wall_ms !== null && !entry.disposed) entry.next_offer_not_before_ms = now.wall_ms + p.duration_ms
          }
        }
      }
      return null
    }
    case 'SKIPPED':
    case 'DISMISSED':
      if (!['offered', 'accepted', 'timer_running', 'timer_finished', 'snoozed'].includes(status)) return { code: 'INVALID_TRANSITION', message: `INVALID_TRANSITION: ${kind.toLowerCase()} from ${status}` }
      step(kind.toLowerCase())
      closeRules(kind.toLowerCase())
      return null
    case 'EXPIRED':
      if (!['offered', 'snoozed'].includes(status)) return { code: 'INVALID_TRANSITION', message: `INVALID_TRANSITION: expired from ${status}` }
      step('expired', { reason: p.reason === undefined ? null : p.reason })
      closeRules('expired') // 无响应：未知，不是未完成，也不进任何补发队列。
      return null
    default: { // CANCELLED
      if (['skipped', 'dismissed', 'expired', 'cancelled', 'confirmed'].includes(status)) return { code: 'INVALID_TRANSITION', message: `INVALID_TRANSITION: cancelled from ${status}` }
      step('cancelled', { reason: p.reason === undefined ? null : p.reason })
      closeRules('cancelled')
      return null
    }
  }
}

function normalizeAttributes(attributes) {
  const out = {}
  for (const key of Object.keys(ACTION_ATTRIBUTES)) out[key] = attributes[key] === undefined ? null : attributes[key]
  return out
}

function applyAction(state, event, registry, now, diagnostics, effects, resolver) {
  const p = event.payload
  const previous = state.actions.by_id[p.action_id]
  const fingerprint = sha256(canonicalJson({ action_id: p.action_id, action_kind: p.action_kind, attributes: p.attributes || {}, intervention_id: p.intervention_id === undefined ? null : p.intervention_id }))
  if (state.tombstones[sha256(p.action_id)]) {
    diagnostics.push({ code: 'ACTION_DELETED_IGNORED', action_id: p.action_id })
    return null
  }
  if (previous) {
    if (previous.fingerprint === fingerprint) {
      diagnostics.push({ code: 'ACTION_DUPLICATE_IGNORED', action_id: p.action_id })
      return null
    }
    return { code: 'ACTION_ID_CONFLICT', message: 'ACTION_ID_CONFLICT: same action_id reported with different content' }
  }
  if (p.intervention_id !== undefined && p.intervention_id !== null && !state.interventions[p.intervention_id]) {
    return { code: 'UNKNOWN_INTERVENTION' }
  }
  if (!state.context.session_active) return { code: 'SESSION_NOT_ACTIVE' }
  if (state.context.modes.pause) return { code: 'PAUSED_COLLECTION_FORBIDDEN' }

  const attributes = normalizeAttributes(p.attributes || {})
  const parameters = {}
  for (const rule of registry.rules.values()) {
    const settings = state.config.rules[rule.id]
    if (settings && settings.enabled) parameters[rule.id] = effectiveParameters(rule, settings)
  }
  const { outcomes } = evaluateAction(p.action_kind, attributes, parameters)

  const record = {
    action_id: p.action_id,
    action_kind: p.action_kind,
    attributes,
    source: event.source,
    quality: event.quality,
    wall_utc: event.wall_utc,
    monotonic_ms: event.monotonic_ms,
    intervention_id: p.intervention_id === undefined ? null : p.intervention_id,
    outcomes: outcomes.map((outcome) => ({ ...outcome })),
    fingerprint,
  }
  state.actions.by_id[p.action_id] = record
  state.actions.order.push(p.action_id)

  for (const outcome of outcomes) {
    const ruleState = state.rules[outcome.rule_id]
    if (!ruleState) continue
    ruleState.last_outcome = outcome
    if (outcome.opportunity_reset) {
      ruleState.exposure_since_opportunity_ms = 0
      ruleState.reinvitation_budget_ms = 0
      ruleState.last_confirmed_action_id = p.action_id
      ruleState.hold_segment = null
      if (OPEN_STATUSES.includes(ruleState.status)) ruleState.status = 'confirmed'
    }
    if (outcome.rule_id === R06 && resolver) {
      const rule = registry.rules.get(R06)
      const occurrence = calendarOccurrence(state, rule, parameters[R06], now.wall_ms, resolver)
      if (occurrence.open) {
        const entry = state.ledger.occurrences[occurrence.id] || { offered_wall_ms: null, disposed: null, disposed_wall_ms: null, next_offer_not_before_ms: null }
        entry.disposed = 'confirmed'
        entry.disposed_wall_ms = now.wall_ms
        state.ledger.occurrences[occurrence.id] = entry
        state.ledger.last_activity_wall_ms = now.wall_ms
      }
    }
  }

  // 饮水记录：只累计用户报了体积的部分；没报体积记为未知，绝不当成 0 或任何默认杯量。
  if (p.action_kind === 'drink') {
    const volume = attributes.volume_ml
    if (attributes.intake_basis !== null && state.hydration.by_basis[attributes.intake_basis]) {
      const bucket = state.hydration.by_basis[attributes.intake_basis]
      bucket.reports += 1
      if (volume === null) bucket.unknown_volume_reports += 1
      else bucket.known_ml += volume
    } else {
      state.hydration.basis_unknown.reports += 1
    }
  }

  if (p.intervention_id) {
    const intervention = state.interventions[p.intervention_id]
    if (intervention && !['skipped', 'dismissed', 'expired', 'cancelled', 'confirmed'].includes(intervention.status)) {
      intervention.status = 'confirmed'
      intervention.trail.push({ status: 'confirmed', at_ms: now.monotonic_ms, action_id: p.action_id })
    }
  }

  // 行为历史默认不持久化。只有用户主动开启后，才把最小字段的记录交给调用方的存储端口。
  if (state.context.consent.history_opt_in) {
    effects.push({
      type: 'history_append',
      record: {
        action_kind: record.action_kind,
        reported_at: record.wall_utc,
        duration_ms: attributes.duration_ms,
        volume_ml: attributes.volume_ml,
        intake_basis: attributes.intake_basis,
        rule_ids: outcomes.map((outcome) => outcome.rule_id),
      },
    })
  }
  return null
}

// 规则启用状态变化后的收尾。关闭规则会取消它进行中的候选；打开规则从零开始累计。
function syncRuleStates(state, registry, before, now) {
  for (const [id, rule] of registry.rules) {
    const wasEnabled = !!(before.rules[id] && before.rules[id].enabled)
    const isEnabled = !!(state.config.rules[id] && state.config.rules[id].enabled)
    const ruleState = state.rules[id]
    if (isEnabled && !wasEnabled) {
      Object.assign(ruleState, newRuleState(rule.version), { episode: ruleState.episode })
    } else if (!isEnabled && wasEnabled) {
      if (OPEN_STATUSES.includes(ruleState.status)) {
        ruleState.status = 'cancelled'
        ruleState.last_disposition = 'cancelled'
      }
      ruleState.exposure_since_opportunity_ms = 0
      ruleState.reinvitation_budget_ms = 0
      ruleState.next_offer_not_before_ms = null
      ruleState.hold_segment = null
      for (const intervention of Object.values(state.interventions)) {
        if (intervention.rule_ids.includes(id) && !['skipped', 'dismissed', 'expired', 'cancelled', 'confirmed'].includes(intervention.status)) {
          intervention.status = 'cancelled'
          intervention.trail.push({ status: 'cancelled', at_ms: now.monotonic_ms, reason: 'rule_disabled' })
        }
      }
      if (rule.kind === CALENDAR_KIND) {
        for (const entry of Object.values(state.ledger.occurrences)) {
          if (entry.offered_wall_ms !== null && !entry.disposed) {
            entry.disposed = 'cancelled'
            entry.disposed_wall_ms = now.wall_ms
          }
        }
      }
    }
  }
}

// 观测段结束：撤销待展示候选、清空调度预算。不生成任何完成回执。
function endSegment(state, reason) {
  resetSegment(state.exposure)
  for (const [id, ruleState] of Object.entries(state.rules)) {
    if (OPEN_STATUSES.includes(ruleState.status)) {
      ruleState.status = 'cancelled'
      ruleState.last_disposition = 'cancelled'
    }
    ruleState.exposure_since_opportunity_ms = 0
    ruleState.reinvitation_budget_ms = 0
    ruleState.next_offer_not_before_ms = null
    ruleState.hold_segment = null
  }
  for (const intervention of Object.values(state.interventions)) {
    if (!['skipped', 'dismissed', 'expired', 'cancelled', 'confirmed'].includes(intervention.status)) {
      intervention.status = 'cancelled'
      intervention.trail.push({ status: 'cancelled', at_ms: null, reason })
    }
  }
}

// 已结束的 episode：攒够一个完整间隔的新预算后，产生下一个到期 episode。
function settleDue(state, registry, wallMs) {
  for (const [id, rule] of registry.rules) {
    if (rule.kind !== 'reminder') continue
    const settings = state.config.rules[id]
    if (!settings || !settings.enabled) continue
    const ruleState = state.rules[id]
    if (!SETTLED_STATUSES.includes(ruleState.status)) continue
    if (ruleState.hold_segment !== null && ruleState.hold_segment === state.exposure.segments) continue
    const interval = effectiveParameters(rule, settings).interval.value_ms
    if (ruleState.reinvitation_budget_ms >= interval && ruleState.exposure_since_opportunity_ms > 0) {
      ruleState.episode += 1
      ruleState.status = 'due'
      ruleState.due_at_utc = isoFromMs(wallMs)
      ruleState.reinvitation_budget_ms = 0
      ruleState.next_offer_not_before_ms = null
      ruleState.last_disposition = null
      ruleState.hold_segment = null
    }
  }
}

function noteZone(state, zone, wallMs) {
  if (!zone || zone === state.ledger.last_zone) return
  // 只有「从一个时区换到另一个时区」才启用防重复窗口；会话里第一次登记时区不算。
  if (state.ledger.last_zone !== null) state.ledger.zone_changed_wall_ms = wallMs
  state.ledger.last_zone = zone
}

module.exports = { createState, reduce, SETTLED_STATUSES }
