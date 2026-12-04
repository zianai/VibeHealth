'use strict'
/**
 * Context controller: serializes signals, generation fence, one timer, Health bridge.
 * Timer and adapter are injected. This module does not import electron or Date.now.
 */

const { createContext, reduceContext } = require('./reducer.cjs')
const { normalizeSignal } = require('./normalizer.cjs')
const { getContextSnapshot, getMetrics } = require('./snapshot.cjs')
const { buildEnvelope, FORBIDDEN_HEALTH_KINDS } = require('./bridge.cjs')
const { isoFromMs } = require('./clock.cjs')
const { validateConfig } = require('./policy.cjs')

function createIdFactory() {
  let n = 0
  return {
    nextId() {
      n += 1
      return `ctx-evt-${n}`
    },
    nextSessionId() {
      n += 1
      return `ctx-sess-${n}`
    },
  }
}

function createHealthPort({ registry, health, calendarResolver, config }) {
  if (!registry || !health) return null
  let state = null
  let sessionId = null
  const accepted = []
  const rejected = []
  const completions = []
  return {
    registry,
    getState() { return state },
    accepted,
    rejected,
    completions,
    ensure(id, sessionConfig) {
      if (state && sessionId === id) return
      sessionId = id
      state = health.createState({ config: sessionConfig || config || {}, registry, sessionId: id })
    },
    push(event) {
      if (FORBIDDEN_HEALTH_KINDS.includes(event.kind)) {
        rejected.push({ event, code: 'FORBIDDEN_KIND' })
        return { accepted: false, diagnostics: [{ code: 'FORBIDDEN_KIND' }] }
      }
      if (!state) {
        this.ensure(event.session_id, config)
      }
      if (state.session_id !== event.session_id) {
        this.ensure(event.session_id, config)
      }
      const result = health.reduce(state, event, registry, { calendarResolver: calendarResolver || null })
      if (result.accepted) {
        state = result.state
        accepted.push(event)
      } else if (!result.idempotent) {
        rejected.push({ event, code: (result.diagnostics[0] && result.diagnostics[0].code) || 'REJECTED' })
      }
      return result
    },
    evaluate(clock) {
      if (!state) return { candidates: [], reference: null }
      return health.evaluate(state, registry, clock, calendarResolver || null)
    },
  }
}

function createContextController(opts = {}) {
  const configCheck = validateConfig(opts.config)
  if (!configCheck.ok) throw new Error(`createContextController: ${configCheck.error.code}`)
  const clock = opts.clock
  if (!clock || typeof clock.now !== 'function') throw new Error('createContextController: clock is required')
  const idFactory = opts.idFactory || createIdFactory()
  const adapter = opts.adapter || null
  const scheduler = opts.scheduler || null
  const sourceMode = opts.sourceMode === 'live' ? 'live' : 'fixture'
  const healthPort = opts.healthPort || null
  const onSnapshot = opts.onSnapshot || null
  const calendar = opts.calendar || null

  if (sourceMode === 'fixture' && healthPort && healthPort.registry && healthPort.registry.mode === 'release') {
    throw new Error('createContextController: synthetic fixture source cannot attach to a release registry')
  }
  if (sourceMode === 'live' && healthPort && healthPort.registry && healthPort.registry.mode === 'prototype') {
    throw new Error('createContextController: live OS-labelled events cannot attach to a prototype registry')
  }

  let state = createContext({
    config: configCheck.config,
    initialConsent: opts.initialConsent,
    initialModes: opts.initialModes,
    capabilities: opts.capabilities,
    legacy: opts.legacy,
    zone: opts.zone,
  })
  let timerId = null
  let closed = false
  const emitted = []
  const withheld = []
  const controlHealth = { lastSessionId: null }

  function nowStamp() {
    const n = clock.now()
    return { mono_ms: n.monotonic_ms, wall_ms: n.wall_ms, wall_utc: n.wall_utc, zone: n.zone, clock_rollback: n.clock_rollback === true }
  }

  function snapshot() {
    const n = nowStamp()
    return getContextSnapshot(state, { mono_ms: n.mono_ms })
  }

  function attachHealthSession(sessionId) {
    if (!healthPort || !sessionId) return
    const cfg = opts.healthConfig || {
      rules: {},
      applicability: {
        adult_general: true,
        movement_appropriate: true,
        fluid_restriction: false,
        reference_conditions_confirmed: true,
      },
      sleep_plan: null,
      work_window: false,
    }
    healthPort.ensure(sessionId, cfg)
    controlHealth.lastSessionId = sessionId
  }

  function materialize(draft) {
    let sessionId = draft.session_id || state.session_id
    if (!sessionId && !draft.allow_without_session) return null
    if (!sessionId && draft.allow_without_session) {
      if (!controlHealth.lastSessionId) {
        controlHealth.lastSessionId = idFactory.nextSessionId()
      }
      sessionId = controlHealth.lastSessionId
    }
    if (draft.kind === 'SESSION_BEGIN') {
      sessionId = draft.session_id || state.session_id
      attachHealthSession(sessionId)
    }
    if (!sessionId) return null
    if (healthPort && healthPort.getState && healthPort.getState() && healthPort.getState().session_id !== sessionId) {
      attachHealthSession(sessionId)
    } else if (healthPort && !healthPort.getState()) {
      attachHealthSession(sessionId)
    }
    const seq = healthPort && healthPort.getState() ? healthPort.getState().sequence + 1 : (emitted.length + 1)
    const built = buildEnvelope(draft, {
      id: idFactory.nextId(),
      sessionId,
      sequence: seq,
      wallUtc: isoFromMs(draft.wall_ms),
      monotonicMs: draft.mono_ms,
      sourceMode,
    })
    return built
  }

  function applyEffects(effects) {
    let rejectCode = null
    let rejectAt = null
    for (const effect of effects) {
      if (effect.type === 'subscribe' && adapter && typeof adapter.start === 'function') {
        adapter.start({
          generation: state.generation,
          pollMs: state.config.poll_ms,
          inactivityThresholdSec: state.config.inactivity_threshold_sec,
          onSample: (sample) => dispatch({ ...sample, kind: sample.kind || 'os_sample', generation: state.generation }),
          onEvent: (event) => dispatch({ ...event, generation: state.generation }),
          clock,
        })
      }
      if (effect.type === 'unsubscribe' && adapter && typeof adapter.stop === 'function') {
        adapter.stop()
      }
      if (effect.type === 'start_timer' && scheduler) {
        if (timerId !== null && scheduler.clearTimeout) scheduler.clearTimeout(timerId)
        const gen = effect.generation
        const tick = () => {
          if (closed || gen !== state.generation) return
          if (adapter && typeof adapter.poll === 'function') adapter.poll()
          if (state.sampling_open && scheduler && scheduler.setTimeout) {
            timerId = scheduler.setTimeout(tick, state.config.poll_ms)
          }
        }
        timerId = scheduler.setTimeout(tick, effect.poll_ms)
      }
      if (effect.type === 'stop_timer' && scheduler && timerId !== null) {
        scheduler.clearTimeout(timerId)
        timerId = null
      }
      if (effect.type === 'requery' && adapter && typeof adapter.poll === 'function' && state.sampling_open) {
        adapter.poll()
      }
      if (effect.type === 'health_event') {
        const built = materialize(effect)
        if (!built) continue
        if (!built.ok) {
          withheld.push(built.error)
          continue
        }
        emitted.push(built.event)
        if (healthPort) {
          const result = healthPort.push(built.event)
          if (!result.accepted && !result.idempotent && effect.kind !== 'SESSION_END') {
            rejectCode = (result.diagnostics[0] && result.diagnostics[0].code) || 'REJECTED'
            rejectAt = { mono_ms: effect.mono_ms, wall_ms: effect.wall_ms }
            break
          }
        }
      }
    }
    return { rejectCode, rejectAt }
  }

  function dispatch(raw) {
    if (closed && raw.kind !== 'stop') {
      state = { ...state, diagnostics: { ...state.diagnostics, fenced_callbacks: state.diagnostics.fenced_callbacks + 1 } }
      return { next: state, effects: [], diagnostics: [{ code: 'CONTROLLER_CLOSED' }] }
    }
    const stamp = nowStamp()
    const incoming = {
      ...raw,
      mono_ms: raw.mono_ms !== undefined ? raw.mono_ms : stamp.mono_ms,
      wall_ms: raw.wall_ms !== undefined ? raw.wall_ms : stamp.wall_ms,
      zone: raw.zone !== undefined ? raw.zone : stamp.zone,
      clock_rollback: raw.clock_rollback === true,
      generation: raw.generation !== undefined ? raw.generation : state.generation,
    }
    const normalized = normalizeSignal(incoming, state.generation)
    if (!normalized.ok) {
      if (normalized.error.code === 'GENERATION_FENCED') {
        state.diagnostics.fenced_callbacks += 1
      } else {
        state.diagnostics.rejected_samples += 1
        state.diagnostics.sanitized_errors += 1
      }
      return { next: state, effects: [], diagnostics: [normalized.error] }
    }
    const result = reduceContext(state, normalized.signal)
    state = result.next
    const applied = applyEffects(result.effects)
    if (applied && applied.rejectCode && normalized.signal.kind !== 'downstream_reject') {
      const rejectResult = reduceContext(state, {
        kind: 'downstream_reject',
        code: applied.rejectCode,
        generation: state.generation,
        mono_ms: applied.rejectAt && applied.rejectAt.mono_ms,
        wall_ms: applied.rejectAt && applied.rejectAt.wall_ms,
      })
      state = rejectResult.next
      applyEffects(rejectResult.effects)
    }
    if (onSnapshot) onSnapshot(snapshot())
    return result
  }

  function start({ consent, workWindow, userInitiated } = {}) {
    if (consent && consent.work_proxy !== undefined) dispatch({ kind: 'consent', ...consent })
    else if (consent === true) dispatch({ kind: 'consent', work_proxy: true })
    if (workWindow === true) dispatch({ kind: 'start_work_window' })
    if (calendar && typeof calendar.resolveWorkWindow === 'function') {
      try {
        const resolved = calendar.resolveWorkWindow({ wallMs: nowStamp().wall_ms, zone: nowStamp().zone })
        if (resolved && resolved.failed) dispatch({ kind: 'calendar_failed' })
        else if (resolved) dispatch({ kind: 'calendar_resolved', eligible: resolved.eligible === true, zone: resolved.zone })
      } catch {
        dispatch({ kind: 'calendar_failed' })
      }
    }
    return dispatch({ kind: 'start', userInitiated: userInitiated === true })
  }

  function stop(reason) {
    const result = dispatch({ kind: 'stop', reason: reason || 'stop' })
    if (reason === 'quit' || reason === 'exit') {
      closed = true
      if (adapter && typeof adapter.stop === 'function') adapter.stop()
      if (scheduler && timerId !== null) {
        scheduler.clearTimeout(timerId)
        timerId = null
      }
    }
    return result
  }

  return {
    start,
    stop,
    setMode(mode, enabled) { return dispatch({ kind: 'mode', mode, enabled: enabled === true }) },
    setConsent(patch) { return dispatch({ kind: 'consent', ...patch }) },
    declareStillWorking() { return dispatch({ kind: 'declare_still_working' }) },
    clearDeclaration() { return dispatch({ kind: 'clear_declaration' }) },
    startWorkWindow() { return dispatch({ kind: 'start_work_window' }) },
    endWorkWindow() { return dispatch({ kind: 'end_work_window' }) },
    acceptNewSemantics() { return dispatch({ kind: 'accept_new_semantics' }) },
    retry() { return dispatch({ kind: 'retry' }) },
    inject(signal) { return dispatch(signal) },
    snapshot,
    metrics() { return getMetrics(state) },
    getState() { return state },
    emitted() { return emitted.slice() },
    withheld() { return withheld.slice() },
    healthPort() { return healthPort },
    sourceMode() { return sourceMode },
    adapterStats() { return adapter && typeof adapter.stats === 'function' ? adapter.stats() : { pollCalls: 0, listeners: 0, timers: 0 } },
  }
}

module.exports = { createContextController, createHealthPort, createIdFactory }
