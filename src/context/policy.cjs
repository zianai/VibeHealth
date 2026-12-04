'use strict'
/**
 * Context Engine policy: centralized UX sampling defaults and validation.
 *
 * These numbers are engineering / UX candidates, never medical thresholds.
 * Comments may be Chinese; string literals stay ASCII for the font subset.
 */

const DEFAULTS = Object.freeze({
  poll_ms: 5000,
  inactivity_threshold_sec: 300,
  max_interval_ms: 15000,
  wall_drift_tolerance_ms: 5000,
  manual_work_ttl_ms: 600000,
  task_hint_ttl_ms: 120000,
  retry_backoff_ms: 30000,
  focus_presets_minutes: Object.freeze([25, 50]),
})

const UPSTREAM_MAX_INTERVAL_MS = 60000

const TASK_HINT_KINDS = Object.freeze([
  'running', 'waiting_user', 'completed', 'failed', 'cancelled', 'unknown',
])

const TASK_HINT_KEYS = Object.freeze(['kind', 'source', 'received_mono_ms', 'ttl_ms'])

const DEVICE_STATES = Object.freeze([
  'ACTIVE_ESTIMATE', 'INACTIVITY_UNCERTAIN', 'LOCKED_OR_SUSPENDED', 'UNKNOWN',
])

const USER_MODES = Object.freeze(['quiet', 'focus', 'pause', 'hidden'])

const IDLE_STATES = Object.freeze(['active', 'idle', 'locked', 'unknown'])

const FORBIDDEN_HEALTH_KINDS = Object.freeze([
  'OFFERED', 'ACCEPTED', 'TIMER_STARTED', 'TIMER_FINISHED', 'SNOOZED',
  'SKIPPED', 'DISMISSED', 'EXPIRED', 'CANCELLED', 'ACTION_REPORTED',
  'HISTORY_DELETED', 'SETTINGS_CHANGED',
])

const ALLOWED_HEALTH_KINDS = Object.freeze([
  'SESSION_BEGIN', 'WORK_INTERVAL', 'DEVICE_STATE_CHANGED',
  'USER_MODE_CHANGED', 'CONSENT_CHANGED', 'CALENDAR_CHANGED', 'SESSION_END',
])

function isPlainObject(value) {
  return !!value && typeof value === 'object' && !Array.isArray(value)
    && (Object.getPrototypeOf(value) === Object.prototype || Object.getPrototypeOf(value) === null)
}

function isPositiveSafeInt(value) {
  return Number.isSafeInteger(value) && value > 0
}

function fail(code, detail) {
  return { ok: false, error: { code, detail: detail || null } }
}

function validateConfig(config) {
  if (config === undefined || config === null) {
    return { ok: true, config: { ...DEFAULTS, focus_presets_minutes: [...DEFAULTS.focus_presets_minutes] } }
  }
  if (!isPlainObject(config)) return fail('CONFIG_NOT_OBJECT')
  const next = { ...DEFAULTS, focus_presets_minutes: [...DEFAULTS.focus_presets_minutes] }
  for (const [key, value] of Object.entries(config)) {
    if (!(key in DEFAULTS)) return fail('UNKNOWN_CONFIG_KEY', key)
    if (key === 'focus_presets_minutes') {
      if (!Array.isArray(value) || value.length === 0 || value.some((item) => !isPositiveSafeInt(item))) {
        return fail('BAD_FOCUS_PRESETS', key)
      }
      next.focus_presets_minutes = [...value]
      continue
    }
    if (typeof value === 'number' && !Number.isFinite(value)) return fail('CONFIG_NOT_FINITE', key)
    if (!isPositiveSafeInt(value)) return fail('CONFIG_NOT_POSITIVE_INT', key)
    next[key] = value
  }
  if (next.max_interval_ms > UPSTREAM_MAX_INTERVAL_MS) {
    return fail('MAX_INTERVAL_EXCEEDS_UPSTREAM', next.max_interval_ms)
  }
  if (next.poll_ms > next.max_interval_ms) {
    return fail('POLL_EXCEEDS_MAX_INTERVAL', next.poll_ms)
  }
  return { ok: true, config: next }
}

function normalizeConsent(input) {
  const src = isPlainObject(input) ? input : {}
  return {
    work_proxy: src.work_proxy === true,
    history_opt_in: src.history_opt_in === true,
    notifications: src.notifications === true,
  }
}

function normalizeModes(input) {
  const src = isPlainObject(input) ? input : {}
  return {
    focus: src.focus === true,
    quiet: src.quiet === true,
    pause: src.pause === true,
    hidden: src.hidden === true,
  }
}

function normalizeLegacy(input) {
  const src = isPlainObject(input) ? input : {}
  return {
    quiet_pauses_timing: src.quiet_pauses_timing === true,
    hidden_pauses_timing: src.hidden_pauses_timing === true,
    accepted_new_semantics: src.accepted_new_semantics === true,
  }
}

function acquisitionBlocked(state) {
  if (!state.consent.work_proxy) return 'NO_CONSENT'
  if (state.modes.pause) return 'PAUSED'
  if (!state.legacy.accepted_new_semantics && state.legacy.quiet_pauses_timing && state.modes.quiet) {
    return 'LEGACY_QUIET_PAUSE'
  }
  if (!state.legacy.accepted_new_semantics && state.legacy.hidden_pauses_timing && state.modes.hidden) {
    return 'LEGACY_HIDDEN_PAUSE'
  }
  if (state.downstream_failed) return 'DOWNSTREAM_FAILED'
  return null
}

function hardBlockers(state) {
  const list = []
  if (state.blockers.lock) list.push('lock')
  if (state.blockers.suspend) list.push('suspend')
  if (state.blockers.login_inactive) list.push('login_inactive')
  return list
}

function hasHardBlocker(state) {
  return hardBlockers(state).length > 0
}

function workWindowOpen(state) {
  if (state.work_window.explicit) return true
  if (state.work_window.calendar_disabled) return false
  return state.work_window.calendar_ok === true
}

function presentationSuppressed(state) {
  return state.modes.focus === true || state.modes.quiet === true
}

function declarationAllowed(state) {
  if (acquisitionBlocked(state)) return false
  if (hasHardBlocker(state)) return false
  if (!workWindowOpen(state)) return false
  if (state.device_state !== 'ACTIVE_ESTIMATE' && state.device_state !== 'INACTIVITY_UNCERTAIN') return false
  return true
}

function mapIdleState(idleState) {
  if (idleState === 'active') return 'ACTIVE_ESTIMATE'
  if (idleState === 'idle') return 'INACTIVITY_UNCERTAIN'
  if (idleState === 'locked') return 'LOCKED_OR_SUSPENDED'
  return 'UNKNOWN'
}

module.exports = {
  DEFAULTS,
  UPSTREAM_MAX_INTERVAL_MS,
  TASK_HINT_KINDS,
  TASK_HINT_KEYS,
  DEVICE_STATES,
  USER_MODES,
  IDLE_STATES,
  FORBIDDEN_HEALTH_KINDS,
  ALLOWED_HEALTH_KINDS,
  isPlainObject,
  isPositiveSafeInt,
  validateConfig,
  normalizeConsent,
  normalizeModes,
  normalizeLegacy,
  acquisitionBlocked,
  hardBlockers,
  hasHardBlocker,
  workWindowOpen,
  presentationSuppressed,
  declarationAllowed,
  mapIdleState,
}
