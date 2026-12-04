'use strict'
/**
 * Health Engine 测试装置：合成事件、虚拟时间、固定时区。
 *
 * 这里产生的一切都是合成数据（source: 'synthetic'），只在原型模式的注册表下被接受。
 * 没有任何真实等待，不读取任何个人数据。
 */

const path = require('path')
const health = require('../../src/health/index.cjs')
const { createFixedOffsetResolver } = require('../../src/health/calendar.cjs')

const ZONE = 'Synthetic/Fixed'
// 零偏移的合成时区：本地时间就是 UTC，没有任何夏令时。
const fixedResolver = createFixedOffsetResolver(0)

function loadSeeds() {
  // eslint-disable-next-line import/no-dynamic-require
  const evidence = require(path.join(__dirname, '..', '..', 'src', 'health', 'data', 'evidence.json'))
  const rules = require(path.join(__dirname, '..', '..', 'src', 'health', 'data', 'rules.json'))
  return { evidence: structuredClone(evidence), rules: structuredClone(rules) }
}

function prototypeRegistry(overrides = {}) {
  const { evidence, rules } = loadSeeds()
  return health.loadRegistry({ evidence, rules, mode: 'prototype', syntheticHarness: true, ...overrides })
}

function releaseRegistry(overrides = {}) {
  const { evidence, rules } = loadSeeds()
  return health.loadRegistry({ evidence, rules, mode: 'release', ...overrides })
}

const R01 = 'R01.EYE_LOOK_AWAY'
const R02 = 'R02.MOVEMENT_BREAK'
const R03S = 'R03.WORK_BREAK_SHORT'
const R03L = 'R03.WORK_BREAK_EXTENDED'
const R04 = 'R04.HYDRATION_CHECK'
const R05 = 'R05.HYDRATION_REFERENCE'
const R06 = 'R06.SLEEP_WIND_DOWN'
const ALL_RULES = [R01, R02, R03S, R03L, R04, R05, R06]

function baseConfig(enabledRules = []) {
  return {
    rules: Object.fromEntries(ALL_RULES.map((id) => [id, { enabled: enabledRules.includes(id), overrides: {} }])),
    applicability: {
      // 全部显式确认，避免每条测试重复；需要「未知」的场景在测试里单独覆盖。
      adult_general: true,
      movement_appropriate: true,
      fluid_restriction: false,
      reference_conditions_confirmed: true,
    },
    sleep_plan: null,
    work_window: false,
  }
}

/**
 * 一个会话装置。事件 ID 与序号自动递增，时间由调用方通过 clock 推进。
 */
function createHarness({ rules = [R01], registry = null, config = null, sessionId = 'test-session-1', resolver = null, initialLedger = null, begin = true, startWallMs = undefined } = {}) {
  // 默认起点：2026-12-04T01:00:00Z。需要别的日期（例如夏令时切换日）的用例传 startWallMs，
  // 避免把墙钟从默认起点往回拨。
  const clock = startWallMs === undefined
    ? health.createVirtualClock()
    : health.createVirtualClock({ wallUtcMs: startWallMs })
  const calendarResolver = resolver || fixedResolver
  const reg = registry || prototypeRegistry()
  const merged = config || baseConfig(rules)
  let state = health.createState({ config: merged, registry: reg, sessionId, initialLedger })
  let counter = 0
  const diagnostics = []
  const effects = []
  const rejected = []

  function envelope(kind, payload, source, quality) {
    counter += 1
    const now = clock.now()
    return {
      schema_version: 1,
      id: `synthetic-${sessionId}-${counter}`,
      session_id: sessionId,
      sequence: state.sequence + 1,
      kind,
      wall_utc: now.wall_utc,
      monotonic_ms: now.monotonic_ms,
      source,
      quality,
      payload,
    }
  }

  // 事件来源：原型模式一律用合成来源；release 模式按契约用真实来源类别
  // （这里仍然只是测试装置产生的数据，绝不是真实采集）。
  const OS_KINDS = ['SESSION_BEGIN', 'WORK_INTERVAL', 'DEVICE_STATE_CHANGED']
  const SCHEDULER_KINDS = ['OFFERED', 'ACCEPTED', 'TIMER_STARTED', 'TIMER_FINISHED', 'SNOOZED', 'SKIPPED', 'DISMISSED', 'EXPIRED', 'CANCELLED']
  const defaultSource = (kind) => {
    if (reg.mode === 'prototype') return 'synthetic'
    if (OS_KINDS.includes(kind)) return 'os_signal'
    if (SCHEDULER_KINDS.includes(kind)) return 'scheduler'
    return kind === 'ACTION_REPORTED' ? 'user_self_report' : 'user_control'
  }
  const defaultQuality = (kind, source) => (kind === 'ACTION_REPORTED' ? 'self_reported' : source === 'os_signal' ? 'inferred' : 'inferred')

  function send(kind, payload, { source = defaultSource(kind), quality = defaultQuality(kind, defaultSource(kind)), raw = null } = {}) {
    const event = raw || envelope(kind, payload, source, quality)
    const result = health.reduce(state, event, reg, { calendarResolver })
    for (const item of result.diagnostics) diagnostics.push({ kind, ...item })
    for (const effect of result.effects || []) effects.push(effect)
    if (!result.accepted && !result.idempotent) rejected.push({ kind, event, ...result.diagnostics[0] })
    if (result.accepted) state = result.state
    return { ...result, event }
  }

  // 连续的合格工作区间：每步 stepMs 一段，段与段首尾相接。
  function work(totalMs, { stepMs = 60 * 1000, workWindow = true, deviceState = 'ACTIVE_ESTIMATE' } = {}) {
    let sent = 0
    const results = []
    while (sent < totalMs) {
      const length = Math.min(stepMs, totalMs - sent)
      clock.advance(length)
      const from = clock.monotonicMs - length
      results.push(send('WORK_INTERVAL', { from_ms: from, to_ms: clock.monotonicMs, device_state: deviceState, work_window: workWindow }))
      sent += length
    }
    return results
  }

  // SESSION_BEGIN 默认授权工作代理；工作窗口是用户设置，由 config 决定，这里不覆盖。
  if (begin) {
    send('SESSION_BEGIN', { device_state: 'ACTIVE_ESTIMATE', consent: { work_proxy: true, history_opt_in: false, notifications: false }, zone: ZONE })
  }

  return {
    clock,
    registry: reg,
    resolver: calendarResolver,
    diagnostics,
    effects,
    rejected,
    send,
    work,
    get state() { return state },
    set state(value) { state = value },
    evaluate() { return health.evaluate(state, reg, clock, calendarResolver) },
    candidate(ruleId) { return health.evaluate(state, reg, clock, calendarResolver).candidates.find((item) => item.rule_id === ruleId) || null },
    // 模拟 Phase 04：把一条当前可展示的候选发出去。
    offer(ruleId, interventionId = `iv-${ruleId}-${state.sequence}`) {
      const candidate = this.candidate(ruleId)
      return send('OFFERED', { intervention_id: interventionId, candidate_ids: candidate ? [candidate.id] : [] })
    },
  }
}

// 每个交付包场景（06-SCENARIO-FIXTURES.json）由哪个测试文件落实成可执行断言。
const SCENARIO_COVERAGE = Object.freeze({
  S01: 'time.test.cjs', S02: 'rules.test.cjs', S03: 'rules.test.cjs', S04: 'rules.test.cjs',
  S05: 'rules.test.cjs', S06: 'rules.test.cjs', S07: 'time.test.cjs', S08: 'time.test.cjs',
  S09: 'modes.test.cjs', S10: 'lifecycle.test.cjs', S11: 'rules.test.cjs', S12: 'rules.test.cjs',
  S13: 'calendar.test.cjs', S14: 'time.test.cjs', S15: 'registry.test.cjs', S16: 'migration.test.cjs',
})

module.exports = {
  health,
  ZONE,
  fixedResolver,
  prototypeRegistry,
  releaseRegistry,
  loadSeeds,
  createHarness,
  baseConfig,
  SCENARIO_COVERAGE,
  R01, R02, R03S, R03L, R04, R05, R06, ALL_RULES,
}
