'use strict'
/**
 * 共享事件写入器：Context 信号、调度回执、用户行动走同一个 Health 状态、同一套序号与 ID。
 *
 * 为什么需要它：Context 自带的 Health 端口按设计拒绝一切调度回执（CE41），而 Health 状态是它私有的。
 * Phase 04 的回执必须和 Context 的信号排在同一条序号链上——上游把跳号记成「不确定」并打断连续性。
 *
 * 不变量：
 * - 三扇门、一套串行 reduce：push() 给 Context 信号（照旧拒绝回执）；submit() 给调度回执与用户行动。
 * - 不重开已结束的会话。会话结束后的回执在本地拒绝，不进入上游。
 * - 回执只允许交付包列出的种类与来源。模型、呈现层拿不到这扇门。
 * - 不修改 src/context 与 src/health。
 */

const health = require('../health/index.cjs')
const { FORBIDDEN_HEALTH_KINDS } = require('../context/policy.cjs')

const RECEIPT_KINDS = Object.freeze([
  'OFFERED', 'ACCEPTED', 'TIMER_STARTED', 'TIMER_FINISHED', 'SNOOZED', 'SKIPPED', 'DISMISSED', 'EXPIRED', 'CANCELLED',
])
const USER_ACTION_KINDS = Object.freeze(['ACTION_REPORTED'])
const CONTROL_KINDS = Object.freeze(['USER_MODE_CHANGED', 'CONSENT_CHANGED', 'SETTINGS_CHANGED', 'HISTORY_DELETED'])
const SUBMIT_KINDS = new Set([...RECEIPT_KINDS, ...USER_ACTION_KINDS, ...CONTROL_KINDS])
const MAX_LOG = 200

function sourcesFor(kind, registryMode) {
  if (RECEIPT_KINDS.includes(kind)) return registryMode === 'prototype' ? ['scheduler', 'synthetic'] : ['scheduler']
  if (kind === 'ACTION_REPORTED') return ['user_self_report']
  return ['user_control']
}

/**
 * 创建共享写入器。
 *   registry          Health 注册表（loadRegistry 的结果）
 *   clock             { now() }，与 Context 控制器共用同一个
 *   idFactory         { nextId() }，必须与 Context 控制器共用，事件 ID 才不重复
 *   calendarResolver  日历规则需要的换算器（可为 null）
 *   config            新会话的默认设置
 */
function createSharedEventWriter({ registry, clock, idFactory, calendarResolver = null, config = null }) {
  if (!registry || !registry.rules) throw new Error('createSharedEventWriter: registry is required')
  if (!clock || typeof clock.now !== 'function') throw new Error('createSharedEventWriter: clock is required')
  if (!idFactory || typeof idFactory.nextId !== 'function') throw new Error('createSharedEventWriter: idFactory.nextId is required')
  let state = null
  let sessionId = null
  const log = []

  function note(event, result, code) {
    log.push({
      id: event && event.id,
      sequence: event && event.sequence,
      kind: event && event.kind,
      source: event && event.source,
      accepted: result ? result.accepted === true : false,
      idempotent: !!(result && result.idempotent),
      code: code || null,
    })
    if (log.length > MAX_LOG) log.splice(0, log.length - MAX_LOG)
  }

  function localReject(code, event) {
    note(event, null, code)
    return { accepted: false, idempotent: false, diagnostics: [{ code }], state, effects: [] }
  }

  function apply(event) {
    const result = health.reduce(state, event, registry, { calendarResolver })
    if (result.accepted) state = result.state
    note(event, result, result.accepted ? null : (result.diagnostics[0] && result.diagnostics[0].code) || 'REJECTED')
    return result
  }

  function envelope(kind, payload, source, quality, eventId) {
    const stamp = clock.now()
    return {
      schema_version: 1,
      id: eventId || idFactory.nextId(),
      session_id: state.session_id,
      // 序号在提交的那一刻分配：与 Context 的信号共用同一条链，不留缺口。
      sequence: state.sequence + 1,
      kind,
      wall_utc: stamp.wall_utc || health.isoFromMs(stamp.wall_ms),
      monotonic_ms: stamp.monotonic_ms,
      source,
      quality,
      payload,
    }
  }

  return {
    registry,
    getState() { return state },
    log() { return log.slice() },
    lastSequence() { return state ? state.sequence : 0 },
    ensure(id, sessionConfig) {
      if (state && sessionId === id) return
      sessionId = id
      state = health.createState({ config: sessionConfig || config || {}, registry, sessionId: id })
    },
    // Context 的门：信号类事件。回执照旧拒绝，CE41 不变。
    push(event) {
      if (FORBIDDEN_HEALTH_KINDS.includes(event.kind)) return localReject('FORBIDDEN_KIND', event)
      if (!state) this.ensure(event.session_id, config)
      else if (state.session_id !== event.session_id) this.ensure(event.session_id, config)
      return apply(event)
    },
    evaluate() {
      if (!state) return { candidates: [], reference: null, diagnostics: [] }
      return health.evaluate(state, registry, clock, calendarResolver)
    },
    explain(candidate) {
      return state ? health.explain(candidate, registry) : null
    },
    interventionStatus(id) {
      const intervention = state && state.interventions[id]
      return intervention ? intervention.status : null
    },
    /**
     * 调度 / 用户行动的门。只收交付包列出的种类与来源；会话结束后一律拒绝，不重开会话。
     * options: { source, quality, event_id }。event_id 用于调用方需要幂等重放的控制事件。
     */
    submit(kind, payload, { source, quality = 'inferred', event_id = null } = {}) {
      if (!SUBMIT_KINDS.has(kind)) {
        return localReject('FORBIDDEN_KIND', { id: event_id, kind, source })
      }
      if (!state || !state.context.session_active) {
        return localReject('SESSION_NOT_ACTIVE', { id: event_id, kind, source })
      }
      if (!sourcesFor(kind, registry.mode).includes(source)) {
        return localReject('SOURCE_NOT_ALLOWED', { id: event_id, kind, source })
      }
      return apply(envelope(kind, payload, source, quality, event_id))
    },
  }
}

// 上游里仍然「开着」的介入状态。
const OPEN_UPSTREAM_STATUSES = Object.freeze(['offered', 'accepted', 'timer_running', 'timer_finished', 'snoozed'])

/**
 * 交付包里的 HealthPort：readSnapshot / explain / submit。
 * 上游没有修订号，也没有 open_interventions 字段——适配器从 Health 状态里补出来。
 */
function createHealthPortAdapter(writer) {
  if (!writer || typeof writer.getState !== 'function') throw new Error('createHealthPortAdapter: writer is required')
  let lastCandidates = []
  return {
    registry: writer.registry,
    writer,
    readSnapshot() {
      const state = writer.getState()
      const base = {
        available: true,
        stale: false,
        mode: writer.registry.mode,
        registry_version: writer.registry.versions.registry,
        consent: state ? { ...state.context.consent } : { work_proxy: false, history_opt_in: false, notifications: false },
        modes: state ? { ...state.context.modes } : { quiet: false, focus: false, pause: false, hidden: false },
      }
      if (!state) {
        return { ...base, session_active: false, session_id: null, revision: 0, candidates: [], reference: null, enabled_rules: [], open_interventions: {} }
      }
      const { candidates, reference } = writer.evaluate()
      lastCandidates = candidates
      const open_interventions = {}
      for (const [id, intervention] of Object.entries(state.interventions)) open_interventions[id] = intervention.status
      return {
        ...base,
        session_active: state.context.session_active === true,
        session_id: state.session_id,
        // 上游的修订号用事件序号：任何一个事件进来都会让它前进。
        revision: state.sequence,
        candidates,
        reference,
        device_state: state.context.device_state,
        enabled_rules: [...writer.registry.rules.keys()].filter((id) => state.config.rules[id] && state.config.rules[id].enabled),
        open_interventions,
      }
    },
    explain(candidateId) {
      const current = writer.evaluate().candidates.find((candidate) => candidate.id === candidateId)
      const candidate = current || lastCandidates.find((item) => item.id === candidateId)
      return candidate ? writer.explain(candidate) : null
    },
    submit(kind, payload, options) {
      return writer.submit(kind, payload, options)
    },
  }
}

/**
 * 交付包里的 ContextPort：readSnapshot。
 * 上游 Context 没有修订号，也没有时钟有效性字段——适配器在快照变化时递增修订号，并从时钟补 clock_valid。
 * read 是宿主提供的取快照函数（通常是 () => contextController.snapshot()）。
 */
function createContextPortAdapter({ read, clock }) {
  if (typeof read !== 'function') throw new Error('createContextPortAdapter: read is required')
  if (!clock || typeof clock.now !== 'function') throw new Error('createContextPortAdapter: clock is required')
  let lastKey = null
  let revision = 0
  return {
    readSnapshot() {
      const snapshot = read()
      if (!snapshot || typeof snapshot !== 'object') return null
      const key = JSON.stringify(snapshot)
      if (key !== lastKey) {
        revision += 1
        lastKey = key
      }
      const stamp = clock.now()
      return Object.freeze({
        ...snapshot,
        revision,
        clock_valid: stamp.clock_rollback !== true,
      })
    },
    revision() { return revision },
  }
}

module.exports = {
  RECEIPT_KINDS,
  USER_ACTION_KINDS,
  CONTROL_KINDS,
  OPEN_UPSTREAM_STATUSES,
  createSharedEventWriter,
  createHealthPortAdapter,
  createContextPortAdapter,
}
