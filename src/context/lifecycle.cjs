'use strict'
/**
 * Generation tokens, sampling gate, and observation segment helpers.
 * Pure: no timers, no OS subscriptions.
 */

const { acquisitionBlocked, hasHardBlocker, workWindowOpen } = require('./policy.cjs')

function bumpGeneration(state) {
  state.generation += 1
  state.anchor = null
  state.last_sample = null
}

function closeObservation(state, effects, reason, sourceKey, at) {
  if (!state.observation_open) return
  effects.push({
    type: 'health_event',
    kind: 'SESSION_END',
    session_id: state.session_id,
    sourceKey: sourceKey || 'SESSION_END',
    quality: sourceKey === 'SESSION_END_USER' ? 'self_reported' : 'inferred',
    mono_ms: at.mono_ms,
    wall_ms: at.wall_ms,
    payload: { reason },
  })
  state.observation_open = false
  state.session_id = null
  state.sequence = 0
  state.session_estimated_work_ms = 0
  state.session_bounded_unknown_ms = 0
  state.anchor = null
  state.last_sample = null
}

function openObservation(state, effects, at, deviceState, sourceKey) {
  if (state.observation_open) return
  state.session_seq += 1
  state.session_id = `ctx-session-${state.session_seq}`
  state.sequence = 0
  state.observation_open = true
  if (deviceState) state.device_state = deviceState
  state.session_estimated_work_ms = 0
  state.session_bounded_unknown_ms = 0
  state.candidate_gate = true
  effects.push({
    type: 'health_event',
    kind: 'SESSION_BEGIN',
    session_id: state.session_id,
    sourceKey: sourceKey || 'SESSION_BEGIN',
    quality: sourceKey === 'SESSION_BEGIN_USER' ? 'self_reported' : 'inferred',
    mono_ms: at.mono_ms,
    wall_ms: at.wall_ms,
    payload: {
      device_state: deviceState || state.device_state,
      consent: { ...state.consent },
      work_window: workWindowOpen(state),
      zone: state.zone,
    },
  })
}

function samplingShouldRun(state) {
  return !acquisitionBlocked(state) && state.started
}

function applySamplingGate(state, effects) {
  const should = samplingShouldRun(state)
  if (should && !state.sampling_open) {
    state.sampling_open = true
    effects.push({ type: 'subscribe', generation: state.generation })
    effects.push({ type: 'start_timer', generation: state.generation, poll_ms: state.config.poll_ms })
  }
  if (!should && state.sampling_open) {
    state.sampling_open = false
    effects.push({ type: 'unsubscribe' })
    effects.push({ type: 'stop_timer' })
  }
}

function clearDeclaration(state) {
  state.declaration = null
}

function expireHintsAndDeclaration(state, monoMs) {
  if (state.declaration && monoMs >= state.declaration.until_mono_ms) state.declaration = null
  if (state.task_hint && monoMs >= state.task_hint.expires_mono_ms) state.task_hint = null
}

function reasonCodes(state) {
  const codes = []
  const blocked = acquisitionBlocked(state)
  if (blocked) codes.push(blocked)
  if (hasHardBlocker(state)) codes.push('HARD_BLOCKER')
  if (state.device_state === 'INACTIVITY_UNCERTAIN') codes.push('NO_RECENT_INPUT')
  if (state.device_state === 'UNKNOWN') codes.push('SIGNAL_UNKNOWN')
  if (!workWindowOpen(state)) codes.push('NO_WORK_WINDOW')
  if (state.downstream_failed) codes.push('DOWNSTREAM_FAILED')
  if (state.gap_count > 0) codes.push('DISCONTINUITY')
  return codes
}

module.exports = {
  bumpGeneration,
  closeObservation,
  openObservation,
  samplingShouldRun,
  applySamplingGate,
  clearDeclaration,
  expireHintsAndDeclaration,
  reasonCodes,
}
