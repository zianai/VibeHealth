'use strict'
/**
 * Capability flags. Presence of an API is not evidence of event delivery.
 * Real OS verification stays unverified until an authorized probe runs.
 */

const STATUSES = Object.freeze(['supported', 'unsupported', 'unverified', 'error', 'synthetic_only'])

function defaultCapabilities(input) {
  const src = input && typeof input === 'object' ? input : {}
  return {
    idle_state: src.idle_state || 'unverified',
    idle_time: src.idle_time || 'unverified',
    lock_events: src.lock_events || 'unverified',
    suspend_events: src.suspend_events || 'unverified',
    login_session: src.login_session || 'unverified',
    task_hint: src.task_hint || 'synthetic_only',
    platform: src.platform || 'unknown',
    electron_version: src.electron_version || null,
    probe_status: src.probe_status || 'NOT_RUN',
  }
}

function mergeCapabilities(base, patch) {
  return defaultCapabilities({ ...base, ...patch })
}

module.exports = { STATUSES, defaultCapabilities, mergeCapabilities }
