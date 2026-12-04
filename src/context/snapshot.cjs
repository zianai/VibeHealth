'use strict'
/**
 * Immutable ContextSnapshot. No health claims, no fabricated sitting/gaze/sleep.
 */

const { hardBlockers, workWindowOpen, presentationSuppressed, acquisitionBlocked } = require('./policy.cjs')

function freezeDeep(value) {
  if (!value || typeof value !== 'object') return value
  for (const item of Object.values(value)) freezeDeep(item)
  return Object.freeze(value)
}

function coverageRatio(estimated, unknown) {
  const denom = estimated + unknown
  if (denom <= 0) return null
  return estimated / denom
}

function getContextSnapshot(state, now = null) {
  const blocked = acquisitionBlocked(state)
  const eligibleView = !blocked && workWindowOpen(state) && state.observation_open
  const estimated = state.estimated_work_ms
  const unknown = state.bounded_unknown_ms
  const last = state.last_sample
  const age = now && last ? Math.max(0, now.mono_ms - last.mono_ms) : (last ? 0 : null)
  const remaining = state.declaration && now
    ? Math.max(0, state.declaration.until_mono_ms - now.mono_ms)
    : (state.declaration ? state.declaration.ttl_ms : null)

  let taskHint = null
  if (state.task_hint) {
    if (now && now.mono_ms >= state.task_hint.expires_mono_ms) taskHint = null
    else {
      taskHint = {
        kind: state.task_hint.kind,
        source: state.task_hint.source,
        received_mono_ms: state.task_hint.received_mono_ms,
        ttl_ms: state.task_hint.ttl_ms,
      }
    }
  }

  const snapshot = {
    schema_version: 1,
    device_state: state.device_state,
    state_source: state.state_source,
    state_quality: state.state_quality,
    work_window: workWindowOpen(state),
    consent: { ...state.consent },
    modes: { ...state.modes },
    capabilities: { ...state.capabilities },
    estimated_work_ms: eligibleView ? estimated : (blocked ? null : estimated),
    bounded_unknown_ms: unknown,
    gap_count: state.gap_count,
    coverage_ratio: coverageRatio(estimated, unknown),
    coverage_denominator_ms: estimated + unknown,
    manual_work_remaining_ms: remaining === null ? null : remaining,
    task_hint: taskHint,
    actual_sitting_ms: null,
    actual_screen_gaze_ms: null,
    actual_drink_ml: null,
    actual_sleep_ms: null,
    blockers: hardBlockers(state),
    reason_codes: [...state.reason_codes],
    session_id: state.session_id,
    last_observation_age_ms: last ? age : null,
    presentation_suppressed: presentationSuppressed(state),
    candidate_gate: state.candidate_gate,
    sampling_open: state.sampling_open,
    observation_open: state.observation_open,
    fallback: state.device_state === 'UNKNOWN' || state.capabilities.idle_state === 'unsupported' ? 'manual' : null,
    generation: state.generation,
    legacy_gate: {
      quiet_pauses_timing: state.legacy.quiet_pauses_timing,
      hidden_pauses_timing: state.legacy.hidden_pauses_timing,
      accepted_new_semantics: state.legacy.accepted_new_semantics,
    },
  }
  return freezeDeep(snapshot)
}

function getMetrics(state) {
  return {
    work_ms: state.estimated_work_ms,
    session_work_ms: state.session_estimated_work_ms,
    bounded_unknown_ms: state.bounded_unknown_ms,
    session_bounded_unknown_ms: state.session_bounded_unknown_ms,
    self_reported_work_ms: state.self_reported_work_ms,
    gap_count: state.gap_count,
    poll_calls: state.diagnostics.poll_calls,
    fenced_callbacks: state.diagnostics.fenced_callbacks,
    rejected_samples: state.diagnostics.rejected_samples,
    health_completion_count: state.diagnostics.health_completion_count,
    session_id: state.session_id,
    observation_open: state.observation_open,
    sampling_open: state.sampling_open,
    candidate_gate: state.candidate_gate,
    generation: state.generation,
  }
}

module.exports = { getContextSnapshot, getMetrics, coverageRatio }
