'use strict'
/**
 * Pure Context reducer. Same input, same output. No Electron, I/O, Date.now, or random.
 */

const {
  validateConfig, normalizeConsent, normalizeModes, normalizeLegacy,
  acquisitionBlocked, hasHardBlocker, workWindowOpen, declarationAllowed,
  mapIdleState,
} = require('./policy.cjs')
const { defaultCapabilities } = require('./capabilities.cjs')
const { inspectTransition } = require('./clock.cjs')
const { classifyInterval } = require('./intervals.cjs')
const {
  bumpGeneration, closeObservation, openObservation, applySamplingGate,
  clearDeclaration, expireHintsAndDeclaration, reasonCodes,
} = require('./lifecycle.cjs')

function emptyDiagnostics() {
  return {
    rejected_samples: 0,
    fenced_callbacks: 0,
    poll_calls: 0,
    sanitized_errors: 0,
    health_completion_count: 0,
    replay_count: 0,
  }
}

function createContext({ config, initialConsent, initialModes, capabilities, legacy, zone } = {}) {
  const validated = validateConfig(config)
  if (!validated.ok) throw new Error(`createContext: ${validated.error.code}`)
  const consent = normalizeConsent(initialConsent)
  const modes = normalizeModes(initialModes)
  const legacyGate = normalizeLegacy(legacy)
  let pauseFromLegacy = false
  if (legacyGate.quiet_pauses_timing && modes.quiet && !legacyGate.accepted_new_semantics) {
    modes.pause = true
    pauseFromLegacy = true
  }
  if (legacyGate.hidden_pauses_timing && modes.hidden && !legacyGate.accepted_new_semantics) {
    modes.pause = true
    pauseFromLegacy = true
  }
  return {
    schema_version: 1,
    config: validated.config,
    generation: 0,
    started: false,
    session_seq: 0,
    event_seq: 0,
    session_id: null,
    sequence: 0,
    consent,
    modes,
    pause_from_legacy: pauseFromLegacy,
    legacy: legacyGate,
    work_window: {
      explicit: false,
      calendar_ok: false,
      calendar_disabled: false,
    },
    device_state: 'UNKNOWN',
    state_source: 'unknown',
    state_quality: 'unknown',
    blockers: { lock: false, suspend: false, login_inactive: false },
    sampling_open: false,
    observation_open: false,
    candidate_gate: true,
    downstream_failed: false,
    calendar_revalidation: false,
    anchor: null,
    last_sample: null,
    zone: zone || null,
    estimated_work_ms: 0,
    bounded_unknown_ms: 0,
    self_reported_work_ms: 0,
    gap_count: 0,
    session_estimated_work_ms: 0,
    session_bounded_unknown_ms: 0,
    declaration: null,
    task_hint: null,
    capabilities: defaultCapabilities(capabilities),
    reason_codes: consent.work_proxy ? [] : ['NO_CONSENT'],
    diagnostics: emptyDiagnostics(),
    last_health_kinds: [],
  }
}

function atOf(signal, state) {
  return {
    mono_ms: signal.mono_ms !== undefined ? signal.mono_ms : (state.last_sample ? state.last_sample.mono_ms : 0),
    wall_ms: signal.wall_ms !== undefined ? signal.wall_ms : (state.last_sample ? state.last_sample.wall_ms : 0),
  }
}

function pushHealth(state, effects, draft) {
  effects.push({
    type: 'health_event',
    ...draft,
    session_id: draft.session_id || state.session_id,
  })
}

function emitDevice(state, effects, at, deviceState, quality) {
  if (state.device_state === deviceState && state.observation_open) {
    state.device_state = deviceState
    return
  }
  const open = state.observation_open
  const sessionId = state.session_id
  state.device_state = deviceState
  if (!open) return
  pushHealth(state, effects, {
    kind: 'DEVICE_STATE_CHANGED',
    session_id: sessionId,
    sourceKey: 'DEVICE_STATE_CHANGED',
    quality: quality || (deviceState === 'LOCKED_OR_SUSPENDED' ? 'observed' : 'inferred'),
    mono_ms: at.mono_ms,
    wall_ms: at.wall_ms,
    payload: { device_state: deviceState },
  })
}

function emitMode(state, effects, at, mode, enabled) {
  pushHealth(state, effects, {
    kind: 'USER_MODE_CHANGED',
    sourceKey: 'USER_MODE_CHANGED',
    quality: 'self_reported',
    mono_ms: at.mono_ms,
    wall_ms: at.wall_ms,
    payload: { mode, enabled },
    allow_without_session: true,
  })
}

function emitConsent(state, effects, at) {
  pushHealth(state, effects, {
    kind: 'CONSENT_CHANGED',
    sourceKey: 'CONSENT_CHANGED',
    quality: 'self_reported',
    mono_ms: at.mono_ms,
    wall_ms: at.wall_ms,
    payload: { ...state.consent },
    allow_without_session: true,
  })
}

function maybeOpen(state, effects, at, deviceState, userInitiated) {
  if (state.observation_open) return
  if (acquisitionBlocked(state)) return
  if (hasHardBlocker(state)) return
  if (state.downstream_failed) return
  openObservation(state, effects, at, deviceState || state.device_state, userInitiated ? 'SESSION_BEGIN_USER' : 'SESSION_BEGIN')
}

function applyInterval(state, effects, classified, at) {
  if (classified.kind === 'work') {
    const duration = classified.to_ms - classified.from_ms
    state.estimated_work_ms += duration
    state.session_estimated_work_ms += duration
    pushHealth(state, effects, {
      kind: 'WORK_INTERVAL',
      sourceKey: 'WORK_INTERVAL',
      quality: 'inferred',
      mono_ms: classified.to_ms,
      wall_ms: at.wall_ms,
      payload: {
        from_ms: classified.from_ms,
        to_ms: classified.to_ms,
        device_state: 'ACTIVE_ESTIMATE',
        work_window: true,
      },
    })
    return
  }
  if (classified.kind === 'self_reported_work') {
    const duration = classified.to_ms - classified.from_ms
    state.self_reported_work_ms += duration
    // Health contract rejects user_self_report WORK_INTERVAL. Fail closed: local only.
    return
  }
  if (classified.kind === 'bounded_unknown') {
    const duration = classified.to_ms - classified.from_ms
    state.bounded_unknown_ms += duration
    state.session_bounded_unknown_ms += duration
  }
}

function handleDiscontinuity(state, effects, at, reason) {
  state.gap_count += 1
  closeObservation(state, effects, reason, reason === 'stop' || reason === 'pause' || reason === 'revoke' ? 'SESSION_END_USER' : 'SESSION_END', at)
  state.anchor = null
  state.last_sample = null
  if (reason === 'zone_change' || reason === 'wall_rollback' || reason === 'wall_drift') {
    state.calendar_revalidation = true
  }
}

function resolveSampleState(state, signal) {
  const threshold = state.config.inactivity_threshold_sec
  if (signal.idle_state === 'active' && signal.idle_seconds !== null && signal.idle_seconds >= threshold) {
    return { device_state: 'UNKNOWN', conflict: true }
  }
  if (signal.idle_state === 'locked') {
    return { device_state: 'LOCKED_OR_SUSPENDED', conflict: false, lock: true }
  }
  let deviceState = mapIdleState(signal.idle_state)
  if (state.declaration && signal.mono_ms < state.declaration.until_mono_ms
    && (deviceState === 'INACTIVITY_UNCERTAIN' || deviceState === 'ACTIVE_ESTIMATE')) {
    // Local declaration does not change the observed OS mapping used for blockers;
    // interval classifier applies the TTL separately.
  }
  return { device_state: deviceState, conflict: false, lock: signal.idle_state === 'locked' }
}

function recordSample(state, signal, deviceState) {
  const sample = {
    mono_ms: signal.mono_ms,
    wall_ms: signal.wall_ms,
    zone: signal.zone || state.zone,
    device_state: deviceState,
    idle_state: signal.idle_state,
    clock_rollback: signal.clock_rollback === true,
  }
  state.last_sample = sample
  state.anchor = sample
  return sample
}

function handleOsSample(state, signal, effects) {
  const at = atOf(signal, state)
  if (!state.sampling_open) {
    state.diagnostics.rejected_samples += 1
    return
  }
  expireHintsAndDeclaration(state, at.mono_ms)

  const resolved = resolveSampleState(state, signal)
  if (resolved.conflict) {
    state.diagnostics.rejected_samples += 1
    state.diagnostics.sanitized_errors += 1
    emitDevice(state, effects, at, 'UNKNOWN', 'unknown')
    state.state_source = 'os_signal'
    state.state_quality = 'unknown'
    state.anchor = null
    return
  }

  if (resolved.lock) state.blockers.lock = true

  if (hasHardBlocker(state) || resolved.device_state === 'LOCKED_OR_SUSPENDED') {
    const nextState = hasHardBlocker(state) ? 'LOCKED_OR_SUSPENDED' : resolved.device_state
    if (state.observation_open) {
      emitDevice(state, effects, at, nextState, 'observed')
      closeObservation(state, effects, 'device_locked_or_suspended', 'SESSION_END', at)
    } else {
      state.device_state = nextState
    }
    state.state_source = 'os_signal'
    state.state_quality = 'observed'
    state.anchor = null
    state.last_sample = recordSample(state, signal, nextState)
    clearDeclaration(state)
    return
  }

  const prev = state.last_sample
  const curr = {
    mono_ms: signal.mono_ms,
    wall_ms: signal.wall_ms,
    zone: signal.zone || state.zone,
    device_state: resolved.device_state,
    clock_rollback: signal.clock_rollback === true,
  }
  const transition = inspectTransition(prev, curr, state.config)
  if (transition.kind === 'stale' || transition.kind === 'duplicate') {
    state.diagnostics.rejected_samples += 1
    return
  }
  if (!transition.ok) {
    handleDiscontinuity(state, effects, at, transition.kind)
    maybeOpen(state, effects, at, resolved.device_state, false)
    emitDevice(state, effects, at, resolved.device_state, resolved.device_state === 'UNKNOWN' ? 'unknown' : 'inferred')
    recordSample(state, signal, resolved.device_state)
    state.state_source = 'os_signal'
    state.state_quality = resolved.device_state === 'UNKNOWN' ? 'unknown' : 'inferred'
    return
  }

  maybeOpen(state, effects, at, resolved.device_state, false)
  if (state.device_state !== resolved.device_state) {
    emitDevice(state, effects, at, resolved.device_state, resolved.device_state === 'UNKNOWN' ? 'unknown' : 'inferred')
  } else {
    state.device_state = resolved.device_state
  }
  state.state_source = 'os_signal'
  state.state_quality = resolved.device_state === 'UNKNOWN' ? 'unknown' : 'inferred'

  if (transition.kind === 'anchor' || !prev) {
    recordSample(state, signal, resolved.device_state)
    return
  }

  const classified = classifyInterval(prev, curr, state, transition)
  applyInterval(state, effects, classified, at)
  recordSample(state, signal, resolved.device_state)
}

function handleBlocker(state, signal, effects, name, enabled) {
  const at = atOf(signal, state)
  const was = hasHardBlocker(state)
  state.blockers[name] = enabled
  clearDeclaration(state)
  if (enabled) {
    emitDevice(state, effects, at, 'LOCKED_OR_SUSPENDED', 'observed')
    closeObservation(state, effects, name, 'SESSION_END', at)
    state.state_source = 'os_signal'
    state.state_quality = 'observed'
    state.anchor = null
    return
  }
  // Clearing one blocker does not clear the others. Never enter active directly.
  if (hasHardBlocker(state)) {
    state.device_state = 'LOCKED_OR_SUSPENDED'
    state.state_quality = 'observed'
    state.anchor = null
    return
  }
  if (was && !hasHardBlocker(state)) {
    state.device_state = 'UNKNOWN'
    state.state_quality = 'unknown'
    state.anchor = null
    state.last_sample = null
    effects.push({ type: 'requery' })
  }
}

function reduceContext(state, signal) {
  const next = structuredClone(state)
  const effects = []
  const diagnostics = []
  const at = atOf(signal, next)

  if (signal.generation !== undefined && signal.generation !== next.generation) {
    next.diagnostics.fenced_callbacks += 1
    diagnostics.push({ code: 'GENERATION_FENCED' })
    next.reason_codes = reasonCodes(next)
    return { next, effects, diagnostics }
  }

  expireHintsAndDeclaration(next, at.mono_ms)

  switch (signal.kind) {
    case 'start': {
      next.started = true
      next.downstream_failed = false
      bumpGeneration(next)
      applySamplingGate(next, effects)
      if (!acquisitionBlocked(next) && !hasHardBlocker(next)) {
        next.candidate_gate = true
      }
      break
    }
    case 'stop': {
      const reason = signal.reason || 'stop'
      if (reason === 'pause') next.modes.pause = true
      else next.started = false
      bumpGeneration(next)
      closeObservation(next, effects, reason, 'SESSION_END_USER', at)
      applySamplingGate(next, effects)
      next.anchor = null
      next.last_sample = null
      next.task_hint = null
      break
    }
    case 'retry': {
      next.downstream_failed = false
      next.candidate_gate = true
      bumpGeneration(next)
      next.anchor = null
      next.last_sample = null
      applySamplingGate(next, effects)
      break
    }
    case 'consent': {
      const had = next.consent.work_proxy
      Object.assign(next.consent, signal.patch)
      emitConsent(next, effects, at)
      if (!next.consent.work_proxy) {
        next.candidate_gate = false
        if (had) {
          bumpGeneration(next)
          closeObservation(next, effects, 'work_proxy_consent_withdrawn', 'SESSION_END_USER', at)
          clearDeclaration(next)
          next.task_hint = null
        }
      }
      applySamplingGate(next, effects)
      break
    }
    case 'mode': {
      const mode = signal.mode
      const enabled = signal.enabled
      const turningOn = enabled && !next.modes[mode]
      next.modes[mode] = enabled
      emitMode(next, effects, at, mode, enabled)
      if (mode === 'pause' && turningOn) {
        bumpGeneration(next)
        closeObservation(next, effects, 'paused', 'SESSION_END_USER', at)
        next.candidate_gate = false
        applySamplingGate(next, effects)
      }
      if (mode === 'pause' && !enabled) {
        bumpGeneration(next)
        next.anchor = null
        next.last_sample = null
        applySamplingGate(next, effects)
      }
      if (!next.legacy.accepted_new_semantics) {
        if (mode === 'quiet' && next.legacy.quiet_pauses_timing) {
          next.modes.pause = enabled
          if (enabled) {
            bumpGeneration(next)
            closeObservation(next, effects, 'legacy_quiet', 'SESSION_END_USER', at)
            applySamplingGate(next, effects)
          }
        }
        if (mode === 'hidden' && next.legacy.hidden_pauses_timing) {
          next.modes.pause = enabled
          if (enabled) {
            bumpGeneration(next)
            closeObservation(next, effects, 'legacy_hidden', 'SESSION_END_USER', at)
            applySamplingGate(next, effects)
          }
        }
      }
      break
    }
    case 'accept_new_semantics': {
      next.legacy.accepted_new_semantics = true
      if (next.pause_from_legacy) {
        next.modes.pause = false
        next.pause_from_legacy = false
      }
      break
    }
    case 'start_work_window': {
      next.work_window.explicit = true
      next.anchor = null
      next.last_sample = null
      break
    }
    case 'end_work_window': {
      next.work_window.explicit = false
      closeObservation(next, effects, 'work_window_closed', 'SESSION_END_USER', at)
      next.anchor = null
      break
    }
    case 'calendar_resolved': {
      next.work_window.calendar_ok = signal.eligible === true
      next.work_window.calendar_disabled = false
      if (signal.zone) next.zone = signal.zone
      break
    }
    case 'calendar_failed': {
      next.work_window.calendar_ok = false
      next.work_window.calendar_disabled = true
      break
    }
    case 'zone_changed': {
      next.zone = signal.zone
      next.calendar_revalidation = true
      if (next.observation_open) {
        pushHealth(state, effects, {
          kind: 'CALENDAR_CHANGED',
          sourceKey: 'CALENDAR_CHANGED',
          quality: 'self_reported',
          mono_ms: at.mono_ms,
          wall_ms: at.wall_ms,
          payload: { zone: signal.zone },
        })
      }
      handleDiscontinuity(next, effects, at, 'zone_change')
      break
    }
    case 'declare_still_working': {
      if (!declarationAllowed(next)) {
        diagnostics.push({ code: 'DECLARATION_REJECTED' })
        break
      }
      next.declaration = {
        started_mono_ms: at.mono_ms,
        until_mono_ms: at.mono_ms + next.config.manual_work_ttl_ms,
        ttl_ms: next.config.manual_work_ttl_ms,
      }
      next.anchor = null
      next.last_sample = null
      break
    }
    case 'clear_declaration':
    case 'declaration_expired': {
      clearDeclaration(next)
      break
    }
    case 'task_hint': {
      const ttl = Number.isSafeInteger(signal.hint.ttl_ms) && signal.hint.ttl_ms > 0
        ? signal.hint.ttl_ms
        : next.config.task_hint_ttl_ms
      const received = Number.isSafeInteger(signal.hint.received_mono_ms)
        ? signal.hint.received_mono_ms
        : at.mono_ms
      next.task_hint = {
        kind: signal.hint.kind,
        source: signal.hint.source || 'synthetic',
        received_mono_ms: received,
        ttl_ms: ttl,
        expires_mono_ms: received + ttl,
      }
      break
    }
    case 'lock':
      handleBlocker(next, signal, effects, 'lock', true)
      break
    case 'unlock':
      handleBlocker(next, signal, effects, 'lock', false)
      break
    case 'suspend':
      handleBlocker(next, signal, effects, 'suspend', true)
      break
    case 'resume':
      handleBlocker(next, signal, effects, 'suspend', false)
      break
    case 'login_inactive':
      handleBlocker(next, signal, effects, 'login_inactive', true)
      break
    case 'login_active':
      handleBlocker(next, signal, effects, 'login_inactive', false)
      break
    case 'os_sample':
      handleOsSample(next, signal, effects)
      break
    case 'downstream_reject': {
      next.downstream_failed = true
      next.candidate_gate = false
      bumpGeneration(next)
      closeObservation(next, effects, 'downstream_reject', 'SESSION_END', at)
      applySamplingGate(next, effects)
      diagnostics.push({ code: 'DOWNSTREAM_REJECTED', detail: signal.code })
      break
    }
    case 'focus_expired': {
      if (next.modes.focus) {
        next.modes.focus = false
        emitMode(next, effects, at, 'focus', false)
      }
      break
    }
    case 'quiet_expired': {
      if (next.modes.quiet) {
        next.modes.quiet = false
        emitMode(next, effects, at, 'quiet', false)
      }
      break
    }
    default:
      diagnostics.push({ code: 'UNKNOWN_SIGNAL_KIND', detail: signal.kind })
  }

  next.reason_codes = reasonCodes(next)
  next.last_health_kinds = effects.filter((item) => item.type === 'health_event').map((item) => item.kind)
  return { next, effects, diagnostics }
}

module.exports = { createContext, reduceContext }
