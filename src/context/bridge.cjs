'use strict'
/**
 * Build Health Engine v1 envelopes. Does not call Health. Fail closed on
 * unsupported source/kind combinations. Never emits action receipts.
 */

const { FORBIDDEN_HEALTH_KINDS, ALLOWED_HEALTH_KINDS } = require('./policy.cjs')
const { isoFromMs } = require('./clock.cjs')

const LIVE_SOURCE = Object.freeze({
  SESSION_BEGIN: { source: 'os_signal', quality: 'inferred' },
  SESSION_BEGIN_USER: { source: 'user_control', quality: 'self_reported' },
  WORK_INTERVAL: { source: 'os_signal', quality: 'inferred' },
  DEVICE_STATE_CHANGED: { source: 'os_signal', quality: 'observed' },
  USER_MODE_CHANGED: { source: 'user_control', quality: 'self_reported' },
  CONSENT_CHANGED: { source: 'user_control', quality: 'self_reported' },
  CALENDAR_CHANGED: { source: 'user_control', quality: 'self_reported' },
  SESSION_END: { source: 'os_signal', quality: 'inferred' },
  SESSION_END_USER: { source: 'user_control', quality: 'self_reported' },
})

function sourceFor(draft, sourceMode) {
  if (sourceMode === 'fixture') return { source: 'synthetic', quality: draft.quality || 'inferred' }
  const key = draft.sourceKey || draft.kind
  const mapped = LIVE_SOURCE[key] || LIVE_SOURCE[draft.kind]
  if (!mapped) return { source: 'os_signal', quality: draft.quality || 'inferred' }
  return {
    source: mapped.source,
    quality: draft.quality || mapped.quality,
  }
}

function canEmitWorkInterval(draft, sourceMode) {
  if (draft.kind !== 'WORK_INTERVAL') return true
  if (draft.payload.device_state !== 'ACTIVE_ESTIMATE') return false
  if (draft.quality === 'self_reported' || draft.sourceKey === 'WORK_INTERVAL_SELF') return false
  const src = sourceFor(draft, sourceMode)
  if (src.source !== 'os_signal' && src.source !== 'synthetic') return false
  return true
}

function buildEnvelope(draft, { id, sessionId, sequence, wallUtc, monotonicMs, sourceMode }) {
  if (FORBIDDEN_HEALTH_KINDS.includes(draft.kind)) {
    return { ok: false, error: { code: 'FORBIDDEN_KIND', detail: draft.kind } }
  }
  if (!ALLOWED_HEALTH_KINDS.includes(draft.kind)) {
    return { ok: false, error: { code: 'UNKNOWN_KIND', detail: draft.kind } }
  }
  if (!canEmitWorkInterval(draft, sourceMode)) {
    return { ok: false, error: { code: 'WORK_INTERVAL_SOURCE_UNSUPPORTED', detail: draft.quality || draft.sourceKey } }
  }
  const { source, quality } = sourceFor(draft, sourceMode)
  return {
    ok: true,
    event: {
      schema_version: 1,
      id,
      session_id: sessionId,
      sequence,
      kind: draft.kind,
      wall_utc: wallUtc || isoFromMs(draft.wall_ms),
      monotonic_ms: monotonicMs !== undefined ? monotonicMs : draft.mono_ms,
      source,
      quality,
      payload: draft.payload,
    },
  }
}

module.exports = { LIVE_SOURCE, sourceFor, canEmitWorkInterval, buildEnvelope, FORBIDDEN_HEALTH_KINDS }
