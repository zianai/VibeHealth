'use strict'
/**
 * Companion Agent 测试装置：虚拟时间、假计时器、假端口。没有真实等待、没有真实 OS、没有网络。
 *
 * 两套装置：
 *   createRig      纯逻辑场景：HealthPort / ContextPort 都是假的，只回放给定的候选与快照。
 *   createRealRig  上下游联调：真实的 Health Engine + 真实的 Context 控制器（假 OS 适配器）+ 共享写入器。
 */

const fs = require('fs')
const path = require('path')
const crypto = require('crypto')
const companion = require('../../src/companion/index.cjs')
const context = require('../../src/context/index.cjs')
const health = require('../../src/health/index.cjs')
const { createFakeAdapter } = require('../../src/context/adapters/fake.cjs')
const { createFakePresenter } = require('../../src/companion/adapters/fake-presenter.cjs')
const { createFakeModel } = require('../../src/companion/adapters/fake-model.cjs')
const { createMemoryPreferences } = require('../../src/companion/adapters/memory-preferences.cjs')

const ROOT = path.join(__dirname, '..', '..')
const WALL0 = Date.UTC(2026, 11, 4, 1, 0, 0)
const MIN = 60 * 1000
const SEC = 1000

const R01 = 'R01.EYE_LOOK_AWAY'
const R02 = 'R02.MOVEMENT_BREAK'
const R03S = 'R03.WORK_BREAK_SHORT'
const R03L = 'R03.WORK_BREAK_EXTENDED'
const R04 = 'R04.HYDRATION_CHECK'
const R05 = 'R05.HYDRATION_REFERENCE'
const R06 = 'R06.SLEEP_WIND_DOWN'

// 假候选的规则表：行动、合并族、参数。数值只是让对象形状与上游一致，不是任何阈值。
const RULES = Object.freeze({
  [R01]: { kind: 'reminder', action: 'look_away', family: 'screen_break', parameters: { interval: [20, 'min'], goal_duration: [20, 's'] } },
  [R02]: { kind: 'reminder', action: 'gentle_movement', family: 'movement_break', parameters: { interval: [30, 'min'], walking_goal: [5, 'min'], short_walk_min: [1, 'min'], short_walk_optional: [2, 'min'] } },
  [R03S]: { kind: 'reminder', action: 'offscreen_break', family: 'screen_break', parameters: { interval: [60, 'min'], goal_min: [5, 'min'] } },
  [R03L]: { kind: 'reminder', action: 'extended_eye_rest', family: 'screen_break', parameters: { interval: [120, 'min'], goal_duration: [15, 'min'] } },
  [R04]: { kind: 'reminder', action: 'hydration_check', family: 'hydration', parameters: { interval: [60, 'min'] } },
  [R06]: { kind: 'calendar_reminder', action: 'wind_down', family: 'sleep', parameters: { lead_time: [30, 'min'] } },
})
const UNIT_MS = { s: SEC, min: MIN }

function iso(ms) {
  return new Date(ms).toISOString().replace('.000Z', 'Z')
}

/**
 * 造一条形状与 Health Engine 候选一致的对象。
 * overrides: due（相对 WALL0 的到期毫秒）、episode、mode: 'release'、release_approved、userPreference: [参数名]、
 * 以及任何要直接覆盖的字段（id、offer_eligible、suppress_reasons……）。
 */
function candidate(ruleId, overrides = {}) {
  const rule = RULES[ruleId]
  if (!rule) throw new Error(`candidate: unknown rule ${ruleId}`)
  const { due = 0, episode = 0, userPreference = [], ...rest } = overrides
  const release = overrides.mode === 'release'
  const approved = overrides.release_approved === true
  const calendar = rule.kind === 'calendar_reminder'
  const parameters = {}
  const medical = {}
  for (const [name, [value, unit]] of Object.entries(rule.parameters)) {
    const custom = userPreference.includes(name)
    parameters[name] = { value, unit, value_ms: value * UNIT_MS[unit], parameter_status: 'GUIDELINE', origin: custom ? 'user_preference' : 'default' }
    if (custom || release === false || approved) medical[name] = { value, unit, parameter_status: 'GUIDELINE' }
    // 与上游一致：release + 未批准时，非用户自设的默认值连数值都不外泄。
    if (release && !approved && !custom) Object.assign(parameters[name], { value: null, value_ms: null })
  }
  const id = `${ruleId}/s1/${calendar ? 'plan-1@2026-12-04' : `episode-${episode}`}`
  return {
    id,
    rule_id: ruleId,
    rule_version: '1.0.0-test',
    registry_version: 'reg-test',
    ruleset_version: 'rules-test',
    kind: rule.kind,
    episode: calendar ? 'plan-1@2026-12-04' : `episode-${episode}`,
    occurrence_id: calendar ? 'plan-1@2026-12-04' : null,
    window: calendar ? { start_utc: iso(WALL0), end_utc: iso(WALL0 + 30 * MIN) } : null,
    due_at_utc: iso(WALL0 + due),
    trigger_basis: 'work_proxy_interval',
    reason_code: 'WORK_PROXY_INTERVAL_REACHED',
    quality: 'inferred',
    estimated_work_ms: due,
    actual_sitting_ms: null,
    actual_screen_gaze_ms: null,
    proposal_action: rule.action,
    evidence_ids: [],
    merge_family: rule.family,
    parameters,
    display: {
      basis: release ? (approved ? 'release_approved' : 'user_preference_only') : 'prototype_synthetic',
      medical_numbers: release && !approved ? null : medical,
      user_preferences: {},
    },
    offer_eligible: true,
    suppress_reasons: [],
    applicability_unmet: [],
    clinical_review_status: 'pending',
    release_approved: approved,
    mode: release ? 'release' : 'prototype',
    synthetic: !release,
    ...rest,
  }
}

// —— 假计时器：由虚拟时钟驱动，按到点顺序触发 ——

function createFakeTimers(clock) {
  let seq = 0
  const pending = new Map()
  const stats = { armed: 0, fired: 0, cleared: 0 }
  const ordered = () => [...pending.entries()].sort((a, b) => (a[1].at - b[1].at) || (a[1].seq - b[1].seq))
    .map(([id, timer]) => ({ id, ...timer }))
  const timers = {
    setTimeout(fn, ms) {
      seq += 1
      stats.armed += 1
      const id = `t${seq}`
      pending.set(id, { at: clock.monotonicMs + ms, fn, seq })
      return id
    },
    clearTimeout(id) {
      if (pending.delete(id)) stats.cleared += 1
    },
    pending() { return ordered() },
    count() { return pending.size },
    stats() { return { ...stats } },
    // 推进时间；途中到点的计时器依次触发。不跨过任何未触发的计时器。
    advance(ms) {
      const target = clock.monotonicMs + ms
      for (;;) {
        const next = ordered()[0]
        if (!next || next.at > target) break
        clock.advance(next.at - clock.monotonicMs)
        pending.delete(next.id)
        stats.fired += 1
        next.fn()
      }
      clock.advance(target - clock.monotonicMs)
      return timers
    },
    // 时间跳变但不触发计时器（模拟休眠 / 进程被挂起）。
    jump(ms) {
      clock.advance(ms)
      return timers
    },
    // 触发所有已过期的计时器（跳变之后调用）。
    fire() {
      for (;;) {
        const next = ordered()[0]
        if (!next || next.at > clock.monotonicMs) break
        pending.delete(next.id)
        stats.fired += 1
        next.fn()
      }
      return timers
    },
  }
  return timers
}

// —— 假 HealthPort：记录回执，并按上游的合法转换做最简核对 ——

const RECEIPT_TRANSITIONS = Object.freeze({
  OFFERED: { from: [null], to: 'offered' },
  ACCEPTED: { from: ['offered'], to: 'accepted' },
  TIMER_STARTED: { from: ['accepted'], to: 'timer_running' },
  TIMER_FINISHED: { from: ['timer_running'], to: 'timer_finished' },
  SNOOZED: { from: ['offered', 'accepted', 'timer_finished'], to: 'snoozed' },
  SKIPPED: { from: ['offered', 'accepted', 'timer_running', 'timer_finished', 'snoozed'], to: 'skipped' },
  DISMISSED: { from: ['offered', 'accepted', 'timer_running', 'timer_finished', 'snoozed'], to: 'dismissed' },
  EXPIRED: { from: ['offered', 'snoozed'], to: 'expired' },
  CANCELLED: { from: ['offered', 'accepted', 'timer_running', 'timer_finished', 'snoozed'], to: 'cancelled' },
})

const CONTROL_KINDS = Object.freeze(['USER_MODE_CHANGED', 'CONSENT_CHANGED', 'SETTINGS_CHANGED', 'HISTORY_DELETED'])

function createFakeHealthPort(opts = {}) {
  const h = {
    available: true,
    stale: false,
    session_active: opts.session_active !== false,
    session_id: opts.session_id || 's1',
    mode: opts.mode || 'prototype',
    revision: opts.revision === undefined ? 0 : opts.revision,
    candidates: opts.candidates || [],
    consent: { work_proxy: true, history_opt_in: false, notifications: false, ...(opts.consent || {}) },
    modes: { quiet: false, focus: false, pause: false, hidden: false, ...(opts.modes || {}) },
    enabled_rules: opts.enabled_rules || Object.keys(RULES),
    device_state: opts.device_state || 'ACTIVE_ESTIMATE',
  }
  const submitted = []
  const rejected = []
  const actions = new Map()
  const interventions = {}
  const ok = (diagnostics = []) => ({ accepted: true, idempotent: false, diagnostics, state: null, effects: [] })
  const no = (code) => { rejected.push(code); return { accepted: false, idempotent: false, diagnostics: [{ code }], state: null, effects: [] } }

  const port = {
    registry: opts.registry || null,
    submitted,
    // 被这份假上游回绝的回执码。合法的调度器不该在这里留下任何东西。
    rejected,
    interventions,
    actions,
    // 按种类强制回绝。测试可以随时增删。
    reject: { ...(opts.reject || {}) },
    readSnapshot() {
      return { ...h, candidates: h.candidates, consent: { ...h.consent }, modes: { ...h.modes }, open_interventions: { ...interventions } }
    },
    set(patch) { Object.assign(h, patch) },
    explain(candidateId) {
      const found = h.candidates.find((item) => item && item.id === candidateId)
      if (!found) return null
      return { candidate_id: found.id, rule: { id: found.rule_id, name: `${found.rule_id} name` }, parameters: found.parameters, notice_codes: ['NOT_A_MEDICAL_DIAGNOSIS_OR_TREATMENT'] }
    },
    submit(kind, payload, options = {}) {
      submitted.push({ kind, payload: structuredClone(payload), source: options.source, quality: options.quality })
      if (port.reject[kind]) return no(port.reject[kind])
      if (kind === 'ACTION_REPORTED') {
        const fingerprint = JSON.stringify([payload.action_id, payload.action_kind, payload.attributes])
        const previous = actions.get(payload.action_id)
        if (previous !== undefined) {
          return previous === fingerprint ? ok([{ code: 'ACTION_DUPLICATE_IGNORED' }]) : { ...no('ACTION_ID_CONFLICT'), idempotent: false }
        }
        actions.set(payload.action_id, fingerprint)
        return ok()
      }
      const table = RECEIPT_TRANSITIONS[kind]
      // 控制类事件：只记录，不模拟上游的状态变化
      if (CONTROL_KINDS.includes(kind)) return ok()
      if (!table) return no('FORBIDDEN_KIND')
      const current = interventions[payload.intervention_id] || null
      if (!table.from.includes(current)) return no('INVALID_TRANSITION')
      if (kind === 'OFFERED') {
        const wanted = new Set(payload.candidate_ids)
        const found = h.candidates.filter((item) => wanted.has(item.id))
        if (found.length !== wanted.size) return no('UNKNOWN_CANDIDATE')
        if (found.some((item) => item.offer_eligible !== true)) return no('OFFER_NOT_ELIGIBLE')
      }
      interventions[payload.intervention_id] = table.to
      return ok()
    },
  }
  return port
}

// —— 假 ContextPort：回放一份固定的快照 ——

function contextSnapshot(overrides = {}) {
  const base = {
    schema_version: 1,
    device_state: 'ACTIVE_ESTIMATE',
    state_source: 'fixture',
    state_quality: 'inferred',
    work_window: true,
    consent: { work_proxy: true, history_opt_in: false, notifications: false },
    modes: { focus: false, quiet: false, pause: false, hidden: false },
    estimated_work_ms: 0,
    bounded_unknown_ms: 0,
    gap_count: 0,
    task_hint: null,
    blockers: [],
    reason_codes: [],
    session_id: 'ctx-s1',
    observation_open: true,
    sampling_open: true,
    candidate_gate: true,
    presentation_suppressed: false,
    generation: 1,
    legacy_gate: { quiet_pauses_timing: false, hidden_pauses_timing: false, accepted_new_semantics: true },
  }
  // consent / modes / legacy_gate 按字段合并，免得测试只想改一个开关却把别的清掉。
  return {
    ...base,
    ...overrides,
    consent: { ...base.consent, ...(overrides.consent || {}) },
    modes: { ...base.modes, ...(overrides.modes || {}) },
    legacy_gate: { ...base.legacy_gate, ...(overrides.legacy_gate || {}) },
  }
}

function createFakeContextPort(overrides = {}) {
  let snapshot = contextSnapshot(overrides)
  let revision = 1
  return {
    readSnapshot() { return Object.freeze({ ...snapshot, revision, clock_valid: snapshot.clock_valid !== false }) },
    get() { return snapshot },
    set(patch) {
      snapshot = {
        ...snapshot,
        ...patch,
        consent: { ...snapshot.consent, ...(patch.consent || {}) },
        modes: { ...snapshot.modes, ...(patch.modes || {}) },
        blockers: patch.blockers || snapshot.blockers,
        reason_codes: patch.reason_codes || snapshot.reason_codes,
      }
      revision += 1
    },
  }
}

// —— 纯逻辑装置 ——

/**
 * createRig({ candidates, context, health, policyOverrides, ack, ackDelayMs, mode, model, modelEnabled, session_id })
 * 默认关掉启动冷却，让场景直接从「可以评估」开始；专门测启动冷却的场景自己打开。
 */
function createRig(opts = {}) {
  const clock = context.createVirtualClock({ monotonicMs: 0, wallUtcMs: WALL0, zone: 'Asia/Shanghai' })
  const timers = createFakeTimers(clock)
  const seeds = companion.loadSeeds({
    policyOverrides: { startup_cooldown_ms: 0, ...(opts.policyOverrides || {}) },
  })
  if (!seeds.ok) throw new Error(`createRig: ${seeds.error.code}`)
  const healthPort = opts.health || createFakeHealthPort({ candidates: opts.candidates || [], session_id: opts.session_id, mode: opts.mode })
  // contextPort: null 表示「没有上下文」；要测 fail closed 时必须能显式传 null。
  const contextPort = Object.prototype.hasOwnProperty.call(opts, 'contextPort') ? opts.contextPort : createFakeContextPort(opts.context)
  const presenter = createFakePresenter({ ack: opts.ack || 'auto', timerPort: timers, ackDelayMs: opts.ackDelayMs })
  const preferences = createMemoryPreferences()
  const controller = companion.createCompanionController({
    healthPort,
    contextPort,
    presenter,
    timerPort: timers,
    clock,
    templates: seeds.templates,
    policy: seeds.policy,
    mode: opts.mode || 'prototype',
    preferencesPort: preferences,
    modelPort: opts.model || null,
  })
  const flush = async () => { for (let i = 0; i < 12; i++) await Promise.resolve() }
  return {
    clock, timers, controller, presenter, healthPort, contextPort, preferences, seeds,
    get model() { return opts.model || null },
    async flush() { await flush() },
    async advance(ms) { timers.advance(ms); await flush() },
    async jump(ms) { timers.jump(ms); await flush() },
    receipts(kind) { return healthPort.submitted.filter((item) => !kind || item.kind === kind) },
    kinds(kind) { return healthPort.submitted.filter((item) => !kind || item.kind === kind).map((item) => item.kind) },
    state() { return controller.getState() },
    view() { return controller.view() },
    token() { const offer = controller.getState().offer; return offer ? offer.reservation_token : null },
    diagCodes() { return controller.diagnostics().map((item) => item.code) },
  }
}

// —— 上下游联调装置：真实 Health + 真实 Context 控制器（假 OS 适配器）+ 共享写入器 ——

function loadHealthSeeds() {
  return {
    evidence: structuredClone(require(path.join(ROOT, 'src', 'health', 'data', 'evidence.json'))),
    rules: structuredClone(require(path.join(ROOT, 'src', 'health', 'data', 'rules.json'))),
  }
}

function prototypeRegistry() {
  const { evidence, rules } = loadHealthSeeds()
  return health.loadRegistry({ evidence, rules, mode: 'prototype', syntheticHarness: true })
}

function releaseRegistry() {
  const { evidence, rules } = loadHealthSeeds()
  return health.loadRegistry({ evidence, rules, mode: 'release' })
}

function realHealthConfig(rules, { overrides = {}, sleep_plan = null } = {}) {
  return {
    rules: Object.fromEntries(rules.map((id) => [id, { enabled: true, overrides: { ...(overrides[id] || {}) } }])),
    applicability: { adult_general: true, movement_appropriate: true, fluid_restriction: false, reference_conditions_confirmed: true },
    sleep_plan,
    work_window: true,
  }
}

function createRealRig(opts = {}) {
  const sourceMode = opts.sourceMode || 'fixture'
  const registry = opts.registry || (sourceMode === 'live' ? releaseRegistry() : prototypeRegistry())
  const mode = registry.mode
  const zone = opts.zone || 'Asia/Shanghai'
  const clock = context.createVirtualClock({ monotonicMs: 0, wallUtcMs: WALL0, zone })
  const timers = createFakeTimers(clock)
  const idFactory = context.createIdFactory()
  const seeds = companion.loadSeeds({ policyOverrides: opts.policyOverrides })
  if (!seeds.ok) throw new Error(`createRealRig: ${seeds.error.code}`)
  const healthConfig = opts.healthConfig || realHealthConfig(opts.rules || [R01])
  const writer = companion.createSharedEventWriter({
    registry, clock, idFactory, calendarResolver: opts.calendarResolver || null, config: healthConfig,
  })
  const healthPort = companion.createHealthPortAdapter(writer)
  const adapter = createFakeAdapter()
  let controller = null
  const ctx = context.createContextController({
    adapter,
    clock,
    sourceMode,
    healthPort: writer,
    healthConfig,
    scheduler: timers,
    idFactory,
    initialConsent: opts.initialConsent,
    initialModes: opts.initialModes,
    legacy: opts.legacy,
    zone,
    calendar: opts.calendar,
    config: opts.config,
    // 快照一变就对账：宿主在 Phase 05 要接的就是这一下。
    onSnapshot: () => { if (controller) controller.reconcile() },
  })
  const contextPort = companion.createContextPortAdapter({ read: () => ctx.snapshot(), clock })
  const presenter = createFakePresenter({ ack: opts.ack || 'auto', timerPort: timers })
  const preferences = createMemoryPreferences()
  // 控制器用自己的 ID 工厂（计时器、请求、行动）；Health 事件 ID 只由共享写入器与 Context 共用的那一个分配。
  controller = companion.createCompanionController({
    healthPort, contextPort, presenter, timerPort: timers, clock,
    templates: seeds.templates, policy: seeds.policy, mode, preferencesPort: preferences, modelPort: opts.model || null,
  })
  const rig = {
    ctx, controller, writer, healthPort, contextPort, presenter, clock, timers, adapter, registry, mode, preferences, idFactory, healthConfig,
    async flush() { for (let i = 0; i < 12; i++) await Promise.resolve() },
    // 推进时间并保持采样连续：每步一个 os_sample。Context 把超过 15 秒的采样间隔当成缺口并换段，
    // 所以这里不能只推时钟不采样。
    async advance(ms, options = {}) { rig.work(ms, options); await rig.flush() },
    receipts(kind) { return writer.log().filter((item) => !kind || item.kind === kind) },
    state() { return controller.getState() },
    view() { return controller.view() },
    token() { const offer = controller.getState().offer; return offer ? offer.reservation_token : null },
    // 连续的活跃采样：每步注入一个 os_sample，Context 据此发出 WORK_INTERVAL。
    // 时间经由假计时器推进，Context 的轮询与 companion 的计时都按到点顺序触发。
    work(totalMs, { stepMs = 15000, idle = 'active' } = {}) {
      let sent = 0
      while (sent < totalMs) {
        const length = Math.min(stepMs, totalMs - sent)
        timers.advance(length)
        ctx.inject({ kind: 'os_sample', idle_state: idle, idle_seconds: idle === 'active' ? 0 : null, mono_ms: clock.monotonicMs, wall_ms: clock.wallUtcMs })
        sent += length
      }
      return rig
    },
    // 一直工作到屏幕上出现一条可见的介入（或到上限）。返回用掉的毫秒数。
    workUntilOffered(maxMs = 45 * MIN, options = {}) {
      let sent = 0
      while (sent < maxMs && !(controller.getState().offer && controller.getState().offer.status === 'VISIBLE')) {
        rig.work(15000, options)
        sent += 15000
      }
      return sent
    },
    signal(kind, extra = {}) {
      return ctx.inject({ kind, mono_ms: clock.monotonicMs, wall_ms: clock.wallUtcMs, ...extra })
    },
  }
  return rig
}

function sha256File(file) {
  return crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex')
}

/**
 * 扫描源码：跳过注释之后，字符串 / 模板字面量里出现的非 ASCII 字符。
 * 返回 [ 'string L12', ... ]；空数组表示字面量全是 ASCII。
 */
function nonAsciiStringLiterals(source) {
  const out = []
  let mode = 'code'
  let quote = null
  let line = 1
  for (let i = 0; i < source.length; i += 1) {
    const c = source[i]
    const d = source[i + 1]
    if (c === '\n') { line += 1; continue }
    if (mode === 'code') {
      if (c === '/' && d === '/') { mode = 'line'; i += 1; continue }
      if (c === '/' && d === '*') { mode = 'block'; i += 1; continue }
      if (c === "'" || c === '"') { mode = 'str'; quote = c; continue }
      if (c === '`') { mode = 'tpl'; continue }
      continue
    }
    if (mode === 'line') continue
    if (mode === 'block') { if (c === '*' && d === '/') { mode = 'code'; i += 1 } continue }
    if (c === '\\') { i += 1; continue }
    if ((mode === 'str' && c === quote) || (mode === 'tpl' && c === '`')) { mode = 'code'; continue }
    if (c.charCodeAt(0) > 0x7F) out.push(`${mode} L${line}`)
  }
  return out
}

// 去掉注释后的源码，用来查 Date.now、require 之类的记号。
function stripComments(source) {
  return source.replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/\/\/[^\n]*/g, ' ')
}

function listSources(dir) {
  const out = []
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name)
    if (entry.isDirectory()) out.push(...listSources(full))
    else if (entry.name.endsWith('.cjs')) out.push(full)
  }
  return out
}

module.exports = {
  ROOT, WALL0, MIN, SEC,
  R01, R02, R03S, R03L, R04, R05, R06,
  candidate, contextSnapshot,
  createFakeTimers, createFakeHealthPort, createFakeContextPort, createFakePresenter, createFakeModel, createMemoryPreferences,
  createRig, createRealRig,
  prototypeRegistry, releaseRegistry, realHealthConfig, loadHealthSeeds,
  sha256File, nonAsciiStringLiterals, stripComments, listSources,
  companion, context, health,
}
