'use strict'
/**
 * Bounded interval construction. First sample is an anchor only.
 * Adjacent active samples may count as inferred work; boundaries and idle
 * pairs count as bounded unknown locally and are never sent as ACTIVE_ESTIMATE.
 */

const { workWindowOpen, hasHardBlocker, acquisitionBlocked } = require('./policy.cjs')

function sampleIsActive(sample, declarationActive) {
  if (!sample) return false
  if (sample.device_state === 'ACTIVE_ESTIMATE') return true
  if (declarationActive && sample.device_state === 'INACTIVITY_UNCERTAIN') return true
  return false
}

function declarationActiveAt(state, monoMs) {
  if (!state.declaration) return false
  return monoMs < state.declaration.until_mono_ms
}

function classifyInterval(prev, curr, state, transition) {
  if (!prev || !curr) return { kind: 'anchor' }
  if (transition.kind === 'duplicate') return { kind: 'duplicate' }
  if (transition.kind === 'stale') return { kind: 'stale' }
  if (!transition.ok) return { kind: 'discontinuity', reason: transition.kind }

  const blocked = acquisitionBlocked(state) || hasHardBlocker(state) || !state.observation_open
  if (blocked) return { kind: 'ineligible', reason: 'blocked' }
  if (!workWindowOpen(state)) return { kind: 'ineligible', reason: 'no_work_window' }

  const declPrev = declarationActiveAt(state, prev.mono_ms)
  const declCurr = declarationActiveAt(state, curr.mono_ms)
  const prevActive = sampleIsActive(prev, declPrev)
  const currActive = sampleIsActive(curr, declCurr)
  const from = prev.mono_ms
  const to = curr.mono_ms
  const delta = to - from
  if (delta <= 0) return { kind: 'empty' }

  if (prevActive && currActive) {
    const selfReported = (declPrev || declCurr) && (prev.device_state !== 'ACTIVE_ESTIMATE' || curr.device_state !== 'ACTIVE_ESTIMATE')
    if (selfReported) {
      return {
        kind: 'self_reported_work',
        from_ms: from,
        to_ms: to,
        device_state: 'ACTIVE_ESTIMATE',
        quality: 'self_reported',
      }
    }
    return {
      kind: 'work',
      from_ms: from,
      to_ms: to,
      device_state: 'ACTIVE_ESTIMATE',
      quality: 'inferred',
    }
  }

  const deviceState = prevActive || currActive ? 'UNKNOWN' : 'INACTIVITY_UNCERTAIN'
  return {
    kind: 'bounded_unknown',
    from_ms: from,
    to_ms: to,
    device_state: deviceState,
    quality: 'unknown',
  }
}

module.exports = { sampleIsActive, declarationActiveAt, classifyInterval }
