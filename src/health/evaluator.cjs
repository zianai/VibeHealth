'use strict'
/**
 * Health Engine 确定性规则求值：从状态里读出「现在有哪些到期候选」。
 *
 * 不变量：
 * - 纯函数。不修改传入的状态；同一状态 + 同一时刻 → 同一候选集合、同一候选 ID。
 * - 候选 ID 由规则、会话与 episode 派生，不带随机数、不依赖求值次数。
 * - 返回完整的到期集合：被抑制的候选也在里面，只是 offer_eligible 为 false 并给出理由码。
 *   选哪一条、何时展示、怎么合并，都是 Phase 04 的事。Phase 02 不发通知。
 * - 发布门禁在这里生效：release 模式下没有有效批准的规则，不输出带医学出处的数值；
 *   触发参数没有被用户自定义时，候选不可展示。
 */

const { isoFromMs, DAY, MIN } = require('./clock.cjs')
const { effectiveParameters, triggerParameterName, checkApplicability } = require('./policy.cjs')

const OPEN_STATUSES = ['due', 'offered', 'accepted', 'timer_running', 'timer_finished', 'snoozed']
const CALENDAR_RULE = 'R06.SLEEP_WIND_DOWN'
const REFERENCE_RULE = 'R05.HYDRATION_REFERENCE'

function isPlainObject(value) {
  return !!value && typeof value === 'object' && !Array.isArray(value)
}

// 候选里「数字」怎么给。prototype：可见但标明合成；release + 已批准：可见；
// release + 未批准：只给用户自己设的偏好，默认的医学来源数值一律不给。
function displayFor(rule, parameters, registry) {
  const medical = {}
  const preferences = {}
  const approved = registry.mode === 'release' && rule.release_approved === true
  const showMedical = registry.mode === 'prototype' || approved
  for (const [name, entry] of Object.entries(parameters)) {
    if (entry.origin === 'user_preference') preferences[name] = { value: entry.value, unit: entry.unit }
    else if (showMedical) medical[name] = { value: entry.value, unit: entry.unit, parameter_status: entry.parameter_status }
  }
  return {
    basis: showMedical ? (registry.mode === 'prototype' ? 'prototype_synthetic' : 'release_approved') : 'user_preference_only',
    medical_numbers: showMedical ? medical : null,
    user_preferences: preferences,
  }
}

// 未获批准时，默认值连数值都不能外泄：参数表里只保留用户偏好，其余置空但保留单位与来源类型。
function sanitizedParameters(rule, parameters, registry) {
  const approved = registry.mode === 'release' && rule.release_approved === true
  if (registry.mode === 'prototype' || approved) return parameters
  return Object.fromEntries(Object.entries(parameters).map(([name, entry]) => [name, entry.origin === 'user_preference'
    ? entry
    : { ...entry, value: null, value_ms: null }]))
}

function triggerParameter(rule, parameters) {
  const name = triggerParameterName(rule)
  return parameters[name] || null
}

/**
 * 列出某条规则当前的候选。没有到期 episode 时返回 null。
 * 这里的所有判断都只读。
 */
function buildCandidate(state, rule, registry, now, calendarResolver) {
  const settings = state.config.rules[rule.id]
  if (!settings || !settings.enabled) return null
  const parameters = effectiveParameters(rule, settings)
  const ruleState = state.rules[rule.id]
  const context = state.context
  let occurrence = null
  let reasonCode
  let dueAtUtc
  let estimatedWorkMs = null
  if (rule.kind === 'calendar_reminder') {
    occurrence = calendarOccurrence(state, rule, parameters, now.wall_ms, calendarResolver)
    if (!occurrence.open) return null
    reasonCode = 'SLEEP_PLAN_WINDOW_OPEN'
    dueAtUtc = occurrence.due_at_utc
  } else {
    if (!ruleState || !OPEN_STATUSES.includes(ruleState.status)) return null
    reasonCode = rule.trigger_basis === 'work_proxy_since_offscreen_break' || rule.trigger_basis === 'work_proxy_since_meaningful_offscreen'
      ? 'WORK_PROXY_SINCE_OFFSCREEN_REACHED'
      : rule.trigger_basis.startsWith('eligible_work') ? 'HYDRATION_CHECK_DUE' : 'WORK_PROXY_INTERVAL_REACHED'
    dueAtUtc = ruleState.due_at_utc
    estimatedWorkMs = ruleState.exposure_since_opportunity_ms
  }

  const suppress = []
  const applicability = checkApplicability(rule, state.config, context.consent)
  if (!context.session_active) suppress.push('SESSION_NOT_ACTIVE')
  if (context.modes.pause) suppress.push('PAUSED')
  if (applicability.safety) suppress.push('SAFETY_FLUID_RESTRICTION')
  else if (applicability.unmet.length) suppress.push('APPLICABILITY_UNCONFIRMED')
  if (context.modes.quiet || context.modes.focus) suppress.push('FOCUS_QUIET_ACTIVE')
  if (context.modes.hidden && !context.consent.notifications) suppress.push('HIDDEN_NOTIFICATIONS_DISALLOWED')

  if (rule.kind === 'calendar_reminder') {
    suppress.push(...occurrence.suppress)
  } else {
    if (ruleState.status === 'snoozed' && now.monotonic_ms < ruleState.next_offer_not_before_ms) suppress.push('SNOOZED_NOT_BEFORE')
    if (['offered', 'accepted', 'timer_running', 'timer_finished'].includes(ruleState.status)) suppress.push('ALREADY_OFFERED')
  }

  // 发布门禁：release 模式、未获批准、触发参数又是默认值 → 不可展示。
  const approved = registry.mode === 'release' && rule.release_approved === true
  if (registry.mode === 'release' && !approved && triggerParameter(rule, parameters).origin !== 'user_preference') {
    suppress.push('CLINICAL_REVIEW_PENDING')
  }

  const episode = rule.kind === 'calendar_reminder' ? occurrence.id : `episode-${ruleState.episode}`
  return {
    id: `${rule.id}/${state.session_id}/${episode}`,
    rule_id: rule.id,
    rule_version: rule.version,
    registry_version: registry.versions.registry,
    ruleset_version: registry.versions.ruleset,
    kind: rule.kind,
    episode,
    occurrence_id: occurrence ? occurrence.id : null,
    window: occurrence ? { start_utc: occurrence.window_start_utc, end_utc: occurrence.window_end_utc } : null,
    due_at_utc: dueAtUtc,
    trigger_basis: rule.trigger_basis,
    reason_code: reasonCode,
    quality: 'inferred',
    estimated_work_ms: estimatedWorkMs,
    actual_sitting_ms: null,
    actual_screen_gaze_ms: null,
    proposal_action: rule.action,
    evidence_ids: [...rule.evidence_ids],
    merge_family: rule.merge_family,
    parameters: sanitizedParameters(rule, parameters, registry),
    display: displayFor(rule, parameters, registry),
    offer_eligible: suppress.length === 0,
    suppress_reasons: suppress,
    applicability_unmet: applicability.unmet,
    clinical_review_status: rule.clinical_review_status,
    release_approved: approved,
    mode: registry.mode,
    synthetic: registry.synthetic,
  }
}

/**
 * 日历规则的「今晚这一次」。窗口是 [计划入睡 − 提前量, 计划入睡)，锚定计划入睡的本地日期，
 * 所以跨午夜时不会按提醒发生的日期去计数。
 * 返回 { open, id, due_at_utc, window_start_utc, window_end_utc, suppress }。
 */
function calendarOccurrence(state, rule, parameters, wallMs, resolver) {
  const plan = state.config.sleep_plan
  const leadMs = parameters.lead_time.value_ms
  const none = { open: false, id: null, due_at_utc: null, window_start_utc: null, window_end_utc: null, suppress: [] }
  if (!isPlainObject(plan) || !plan.zone || !plan.local_time) return { ...none, suppress: ['PLAN_UNRESOLVABLE'] }
  if (!resolver || typeof resolver.resolveLocal !== 'function') return { ...none, suppress: ['PLAN_UNRESOLVABLE'] }
  const local = resolver.toLocal(wallMs, plan.zone)
  if (!local || !local.localDate) return { ...none, suppress: ['PLAN_UNRESOLVABLE'] }
  const candidates = [local.localDate, resolver.toLocal(wallMs + DAY, plan.zone).localDate]
  for (const date of candidates) {
    const target = resolver.resolveLocal(date, plan.local_time, plan.zone)
    if (target.utcMs === null) return { ...none, suppress: ['PLAN_UNRESOLVABLE'] }
    const start = target.utcMs - leadMs
    if (wallMs >= start && wallMs < target.utcMs) {
      const id = `${plan.plan_id}@${date}`
      const entry = state.ledger.occurrences[id]
      // 已处置的这一次不再自动提示，也不再出现在候选集合里。
      if (entry && entry.disposed) return none
      const suppress = []
      // 已经展示过且仍在展示中：不重复；推迟过：到了时间可以再邀请，没到则继续等。
      if (entry && entry.offered_wall_ms !== null) {
        if (entry.next_offer_not_before_ms === null) suppress.push('ALREADY_OFFERED')
        else if (wallMs < entry.next_offer_not_before_ms) suppress.push('SNOOZED_NOT_BEFORE')
      }
      const ledger = state.ledger
      if (ledger.zone_changed_wall_ms !== null && ledger.last_activity_wall_ms !== null
        && wallMs - ledger.last_activity_wall_ms < rule.parameterByName.cross_zone_duplicate_guard.value * 3600000) {
        suppress.push('CROSS_ZONE_DUPLICATE_GUARD')
      }
      if (state.context.wall.regressed) suppress.push('WALL_CLOCK_UNTRUSTED')
      return { open: true, id, due_at_utc: isoFromMs(start), window_start_utc: isoFromMs(start), window_end_utc: isoFromMs(target.utcMs), suppress }
    }
  }
  return none
}

function listCandidates(state, registry, now, calendarResolver) {
  const out = []
  for (const rule of registry.rules.values()) {
    if (rule.kind === 'reference_only') continue
    const candidate = buildCandidate(state, rule, registry, now, calendarResolver)
    if (candidate) out.push(candidate)
  }
  // 稳定顺序：先按规则 ID。Phase 04 可以用自己的 tie-break 重排。
  out.sort((a, b) => (a.rule_id < b.rule_id ? -1 : a.rule_id > b.rule_id ? 1 : 0))
  return out
}

/**
 * 饮水参考量（R05）不是提醒，只在这里给出「能不能展示、展示什么」。
 * 限液、适用条件未确认、规则未开启时一律不展示，也永远不给出差额或补水量。
 */
function referenceView(state, registry) {
  const rule = registry.rules.get(REFERENCE_RULE)
  if (!rule) return null
  const settings = state.config.rules[rule.id]
  const view = {
    rule_id: rule.id,
    rule_version: rule.version,
    kind: 'reference_only',
    visible: false,
    reference_ml: null,
    basis: null,
    intake_basis: 'direct_drinking_water',
    reported: hydrationSummary(state),
    deficit_ml: null, // 永远为 null：不做差额催促。
    suppress_reasons: [],
  }
  const suppress = view.suppress_reasons
  if (!settings || !settings.enabled) {
    suppress.push('RULE_DISABLED')
    return view
  }
  const applicability = checkApplicability(rule, state.config, state.context.consent)
  if (state.context.modes.pause) suppress.push('PAUSED')
  if (applicability.safety) suppress.push('SAFETY_FLUID_RESTRICTION')
  else if (applicability.unmet.length) suppress.push('APPLICABILITY_UNCONFIRMED')
  if (suppress.length) return view
  const approved = registry.mode === 'release' && rule.release_approved === true
  if (registry.mode === 'release' && !approved) {
    suppress.push('CLINICAL_REVIEW_PENDING')
    return view
  }
  view.visible = true
  view.reference_ml = rule.parameterByName.optional_direct_water_reference.value
  view.basis = registry.mode === 'prototype' ? 'prototype_synthetic' : 'release_approved'
  return view
}

// 当日自报饮水的小结。没有报告或有无体积未知的报告时，明确标出不完整。
function hydrationSummary(state) {
  const hydration = state.hydration
  const direct = hydration.by_basis.direct_drinking_water
  const other = hydration.by_basis.total_water
  const unknown = hydration.basis_unknown.reports + direct.unknown_volume_reports + other.unknown_volume_reports
  const total = direct.reports + other.reports + hydration.basis_unknown.reports
  return {
    status: total === 0 ? 'no_reports' : unknown > 0 ? 'incomplete' : 'complete',
    direct_drinking_water_known_ml: direct.reports === 0 ? null : direct.known_ml,
    total_water_known_ml: other.reports === 0 ? null : other.known_ml,
    reports_with_unknown_volume: unknown,
  }
}

/**
 * evaluate：返回当前到期候选与参考量视图。不改变状态。
 * @param clock     带 now() 的时钟（虚拟或 Phase 03 提供的真实时钟）
 */
function evaluate(state, registry, clock, calendarResolver) {
  const now = typeof clock.now === 'function' ? clock.now() : clock
  const candidates = listCandidates(state, registry, now, calendarResolver)
  return { candidates, reference: referenceView(state, registry), diagnostics: [] }
}

/**
 * explain：把一条候选翻译成结构化的、可追溯的说明。只输出注册表里已验证过的内容。
 * 医学断言原文与发布门禁同步：没有批准就不外发。
 */
function explain(candidate, registry) {
  const rule = registry.rules.get(candidate.rule_id)
  const showClaims = !!candidate.display && candidate.display.medical_numbers !== null
  return {
    candidate_id: candidate.id,
    rule: {
      id: rule.id, name: rule.name, version: rule.version, kind: rule.kind,
      action: rule.action, completion_condition: rule.completion_condition,
    },
    registry_version: registry.versions.registry,
    ruleset_version: registry.versions.ruleset,
    mode: registry.mode,
    synthetic: registry.synthetic,
    clinical_review_status: rule.clinical_review_status,
    release_approved: registry.mode === 'release' && rule.release_approved === true,
    reason_code: candidate.reason_code,
    trigger_basis: rule.trigger_basis,
    quality: candidate.quality,
    estimate: { estimated_work_ms: candidate.estimated_work_ms },
    unknowns: ['actual_sitting_ms', 'actual_screen_gaze_ms'],
    parameters: Object.entries(candidate.parameters).map(([name, entry]) => ({
      name, value: entry.value, unit: entry.unit, parameter_status: entry.parameter_status, origin: entry.origin,
    })),
    evidence: rule.evidence_ids.map((id) => {
      const record = registry.evidenceById.get(id)
      return {
        id, title: record.title, publisher: record.publisher, version: record.version,
        evidence_type: record.evidence_type, access_scope: record.access_scope,
        source_check_status: record.source_check_status, source_checked_at: record.source_checked_at,
        clinical_review_status: record.clinical_review_status,
        // 未获批准时，医学断言原文与限制说明不外发。
        supports_claim: showClaims ? record.supports_claim : null,
        limitations: showClaims ? record.limitations : null,
      }
    }),
    notice_codes: [
      'WORK_PROXY_IS_NOT_MEASURED_BEHAVIOUR',
      'TIMER_FINISHED_IS_NOT_COMPLETION',
      'NOT_A_MEDICAL_DIAGNOSIS_OR_TREATMENT',
      ...(showClaims ? [] : ['CLAIMS_WITHHELD_PENDING_CLINICAL_REVIEW']),
    ],
  }
}

module.exports = {
  OPEN_STATUSES,
  buildCandidate,
  listCandidates,
  calendarOccurrence,
  evaluate,
  explain,
  referenceView,
  hydrationSummary,
}
