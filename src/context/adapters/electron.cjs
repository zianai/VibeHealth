'use strict'
/**
 * Electron main-process adapter. Created only after app.ready and explicit opt-in.
 * Does not load electron itself; the caller injects the module.
 *
 * Never records idle time series, window titles, key content, or screenshots.
 * Does not register powerSaveBlocker.
 */

function inspectPowerMonitor(powerMonitor, platform) {
  const has = (name) => !!(powerMonitor && typeof powerMonitor[name] === 'function')
  return {
    idle_state: has('getSystemIdleState') ? 'supported' : 'unsupported',
    idle_time: has('getSystemIdleTime') ? 'supported' : 'unsupported',
    lock_events: 'unverified',
    suspend_events: 'unverified',
    login_session: platform === 'darwin' ? 'unverified' : (platform === 'win32' ? 'unverified' : 'unsupported'),
    task_hint: 'synthetic_only',
    platform: platform || 'unknown',
    probe_status: 'NOT_RUN',
  }
}

function createElectronAdapter({ electron, app, platform, scheduler } = {}) {
  if (!electron) {
    return {
      available: false,
      reason: 'ELECTRON_NOT_PROVIDED',
      capabilities: inspectPowerMonitor(null, platform),
      start() { throw new Error('electron adapter: module not provided') },
      stop() {},
      stats() { return { pollCalls: 0, listeners: 0, timers: 0, running: false } },
    }
  }
  const appRef = app || electron.app
  const powerMonitor = electron.powerMonitor
  const plat = platform || (typeof process !== 'undefined' ? process.platform : 'unknown')
  const capabilities = inspectPowerMonitor(powerMonitor, plat)
  const sched = scheduler || { setTimeout, clearTimeout }

  let running = false
  let generation = 0
  let onSample = null
  let onEvent = null
  let pollCalls = 0
  let listeners = 0
  let timerId = null
  let pollMs = 5000
  let idleThreshold = 300
  const attached = []

  function on(name, handler) {
    if (!powerMonitor || typeof powerMonitor.on !== 'function') return
    powerMonitor.on(name, handler)
    attached.push([name, handler])
    listeners += 1
  }

  function detach() {
    for (const [name, handler] of attached) {
      if (powerMonitor && typeof powerMonitor.off === 'function') powerMonitor.off(name, handler)
      else if (powerMonitor && typeof powerMonitor.removeListener === 'function') powerMonitor.removeListener(name, handler)
    }
    attached.length = 0
    listeners = 0
  }

  function readIdle() {
    if (!powerMonitor || typeof powerMonitor.getSystemIdleState !== 'function') {
      return { idle_state: 'unknown', idle_seconds: null }
    }
    const idle_state = powerMonitor.getSystemIdleState(idleThreshold)
    let idle_seconds = null
    if (typeof powerMonitor.getSystemIdleTime === 'function') {
      const value = powerMonitor.getSystemIdleTime()
      if (Number.isSafeInteger(value) && value >= 0) idle_seconds = value
    }
    return { idle_state, idle_seconds }
  }

  const adapter = {
    available: true,
    capabilities,
    start(opts) {
      if (appRef && typeof appRef.isReady === 'function' && !appRef.isReady()) {
        throw new Error('electron adapter: app is not ready')
      }
      if (!opts || !opts.optIn && opts.optIn !== undefined) {
        /* controller only starts after consent; extra optIn flag for probe */
      }
      adapter.stop()
      running = true
      generation = opts.generation
      onSample = opts.onSample
      onEvent = opts.onEvent
      pollMs = opts.pollMs || 5000
      idleThreshold = opts.inactivityThresholdSec || 300

      on('lock-screen', () => { if (running && onEvent) onEvent({ kind: 'lock', generation }) })
      on('unlock-screen', () => { if (running && onEvent) onEvent({ kind: 'unlock', generation }) })
      on('suspend', () => { if (running && onEvent) onEvent({ kind: 'suspend', generation }) })
      on('resume', () => { if (running && onEvent) onEvent({ kind: 'resume', generation }) })
      if (plat === 'darwin') {
        on('user-did-resign-active', () => { if (running && onEvent) onEvent({ kind: 'login_inactive', generation }) })
        on('user-did-become-active', () => { if (running && onEvent) onEvent({ kind: 'login_active', generation }) })
      }

      const gen = generation
      const tick = () => {
        if (!running || gen !== generation) return
        adapter.poll()
        timerId = sched.setTimeout(tick, pollMs)
      }
      timerId = sched.setTimeout(tick, pollMs)
    },
    stop() {
      running = false
      onSample = null
      onEvent = null
      detach()
      if (timerId !== null) {
        sched.clearTimeout(timerId)
        timerId = null
      }
    },
    poll() {
      if (!running) return
      pollCalls += 1
      const sample = readIdle()
      if (typeof onSample === 'function') {
        onSample({ kind: 'os_sample', idle_state: sample.idle_state, idle_seconds: sample.idle_seconds, generation })
      }
    },
    stats() {
      return { pollCalls, listeners, timers: timerId !== null ? 1 : 0, running, generation }
    },
  }
  return adapter
}

module.exports = { createElectronAdapter, inspectPowerMonitor }
