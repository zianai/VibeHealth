'use strict'
/**
 * Whitelist incoming signals. Extra keys are dropped; unknown kinds fail closed.
 * Never stores raw input content, paths, titles, or screenshots.
 */

const { isPlainObject, IDLE_STATES, USER_MODES, TASK_HINT_KINDS, TASK_HINT_KEYS, mapIdleState } = require('./policy.cjs')

const SIGNAL_KINDS = Object.freeze([
  'os_sample',
  'lock', 'unlock', 'suspend', 'resume', 'login_inactive', 'login_active',
  'consent', 'mode', 'declare_still_working', 'clear_declaration',
  'start_work_window', 'end_work_window', 'accept_new_semantics',
  'zone_changed', 'calendar_resolved', 'calendar_failed',
  'task_hint', 'start', 'stop', 'retry', 'downstream_reject',
  'focus_expired', 'quiet_expired', 'declaration_expired',
])

const SAMPLE_KEYS = Object.freeze([
  'kind', 'generation', 'mono_ms', 'wall_ms', 'zone', 'clock_rollback',
  'idle_state', 'idle_seconds',
])

function fail(code, detail) {
  return { ok: false, error: { code, detail: detail || null } }
}

function pick(src, keys) {
  const out = {}
  for (const key of keys) if (src[key] !== undefined) out[key] = src[key]
  return out
}

function normalizeSignal(raw, generation) {
  if (!isPlainObject(raw)) return fail('SIGNAL_NOT_OBJECT')
  const kind = raw.kind
  if (!SIGNAL_KINDS.includes(kind)) return fail('UNKNOWN_SIGNAL_KIND', kind)
  if (raw.generation !== undefined && raw.generation !== generation) {
    return fail('GENERATION_FENCED', raw.generation)
  }
  if (raw.mono_ms !== undefined && (!Number.isSafeInteger(raw.mono_ms) || raw.mono_ms < 0)) {
    return fail('BAD_MONO', raw.mono_ms)
  }
  if (raw.wall_ms !== undefined && !Number.isSafeInteger(raw.wall_ms)) {
    return fail('BAD_WALL', raw.wall_ms)
  }

  if (kind === 'os_sample') {
    const idleState = raw.idle_state
    if (!IDLE_STATES.includes(idleState)) return fail('BAD_IDLE_STATE', idleState)
    if (raw.idle_seconds !== undefined && raw.idle_seconds !== null) {
      if (!Number.isSafeInteger(raw.idle_seconds) || raw.idle_seconds < 0) return fail('BAD_IDLE_SECONDS')
    }
    const extra = Object.keys(raw).filter((key) => !SAMPLE_KEYS.includes(key))
    if (extra.length) return fail('UNKNOWN_SAMPLE_KEY', extra.join(','))
    return {
      ok: true,
      signal: {
        kind,
        generation: raw.generation,
        mono_ms: raw.mono_ms,
        wall_ms: raw.wall_ms,
        zone: typeof raw.zone === 'string' ? raw.zone : null,
        clock_rollback: raw.clock_rollback === true,
        idle_state: idleState,
        idle_seconds: raw.idle_seconds === undefined ? null : raw.idle_seconds,
        mapped_state: mapIdleState(idleState),
      },
    }
  }

  if (kind === 'mode') {
    if (!USER_MODES.includes(raw.mode)) return fail('BAD_USER_MODE', raw.mode)
    if (typeof raw.enabled !== 'boolean') return fail('BAD_MODE_FLAG')
    return { ok: true, signal: { kind, generation: raw.generation, mono_ms: raw.mono_ms, wall_ms: raw.wall_ms, mode: raw.mode, enabled: raw.enabled } }
  }

  if (kind === 'consent') {
    const patch = {}
    for (const key of ['work_proxy', 'history_opt_in', 'notifications']) {
      if (raw[key] !== undefined) {
        if (typeof raw[key] !== 'boolean') return fail('BAD_CONSENT', key)
        patch[key] = raw[key]
      }
    }
    return { ok: true, signal: { kind, generation: raw.generation, mono_ms: raw.mono_ms, wall_ms: raw.wall_ms, patch } }
  }

  if (kind === 'task_hint') {
    const extra = Object.keys(raw.payload || raw).filter((key) => {
      if (['kind', 'generation', 'mono_ms', 'wall_ms', 'payload'].includes(key)) return false
      return !TASK_HINT_KEYS.includes(key)
    })
    const payload = isPlainObject(raw.payload) ? raw.payload : pick(raw, TASK_HINT_KEYS)
    const payloadExtra = Object.keys(payload).filter((key) => !TASK_HINT_KEYS.includes(key))
    if (extra.length || payloadExtra.length) return fail('TASK_HINT_EXTRA_KEYS', [...extra, ...payloadExtra].join(','))
    if (!TASK_HINT_KINDS.includes(payload.kind)) return fail('BAD_TASK_HINT_KIND', payload.kind)
    return {
      ok: true,
      signal: {
        kind,
        generation: raw.generation,
        mono_ms: raw.mono_ms,
        wall_ms: raw.wall_ms,
        hint: {
          kind: payload.kind,
          source: typeof payload.source === 'string' ? payload.source : 'synthetic',
          received_mono_ms: payload.received_mono_ms,
          ttl_ms: payload.ttl_ms,
        },
      },
    }
  }

  if (kind === 'zone_changed') {
    if (typeof raw.zone !== 'string' || !raw.zone) return fail('BAD_ZONE')
    return { ok: true, signal: { kind, generation: raw.generation, mono_ms: raw.mono_ms, wall_ms: raw.wall_ms, zone: raw.zone } }
  }

  if (kind === 'calendar_resolved') {
    if (typeof raw.eligible !== 'boolean') return fail('BAD_CALENDAR')
    return { ok: true, signal: { kind, generation: raw.generation, mono_ms: raw.mono_ms, wall_ms: raw.wall_ms, eligible: raw.eligible, zone: raw.zone || null } }
  }

  if (kind === 'downstream_reject') {
    return { ok: true, signal: { kind, generation: raw.generation, mono_ms: raw.mono_ms, wall_ms: raw.wall_ms, code: typeof raw.code === 'string' ? raw.code : 'DOWNSTREAM_REJECTED' } }
  }

  if (kind === 'stop') {
    return { ok: true, signal: { kind, generation: raw.generation, mono_ms: raw.mono_ms, wall_ms: raw.wall_ms, reason: typeof raw.reason === 'string' ? raw.reason : 'stop' } }
  }

  if (kind === 'start') {
    return { ok: true, signal: { kind, generation: raw.generation, mono_ms: raw.mono_ms, wall_ms: raw.wall_ms, userInitiated: raw.userInitiated === true } }
  }

  return { ok: true, signal: { kind, generation: raw.generation, mono_ms: raw.mono_ms, wall_ms: raw.wall_ms } }
}

module.exports = { SIGNAL_KINDS, normalizeSignal }
