'use strict'
/**
 * Isolated Context Engine probe. Not the normal app startup path.
 *
 *   electron scripts/context-probe.cjs            # prints usage, no acquisition
 *   electron scripts/context-probe.cjs --opt-in   # authorized diagnostic session
 *
 * Uses a temp userData directory. Never reads or writes the real state.json.
 * Prints enums, relative times and counters only.
 */

const os = require('os')
const path = require('path')
const fs = require('fs')

const OPT_IN = process.argv.includes('--opt-in')
const SAVE = process.argv.includes('--save')

function usage() {
  process.stdout.write([
    'VibeHealth Context Engine probe',
    'This is a diagnostic entry, not the desk-pet app.',
    '',
    '  electron scripts/context-probe.cjs           dry run, no OS sampling',
    '  electron scripts/context-probe.cjs --opt-in  authorized session',
    '  electron scripts/context-probe.cjs --opt-in --save',
    '',
    'Requires explicit --opt-in before any powerMonitor call.',
    'userData is a temp directory. Real state.json is never opened.',
    'Output is enums, relative ms and counters. No titles, paths, or raw input.',
    '',
  ].join('\n'))
}

if (!OPT_IN) {
  usage()
  process.exit(0)
}

let electron
try {
  electron = require('electron')
} catch (err) {
  process.stdout.write('BLOCKED: electron module is not installed in this worktree\n')
  process.exit(2)
}

const { app } = electron
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'vh-context-probe-'))
app.setPath('userData', tmp)
app.setAppUserModelId('com.eyecare.sprite.context-probe')

const { createElectronAdapter, inspectPowerMonitor } = require('../src/context/adapters/electron.cjs')
const { createContextController } = require('../src/context/index.cjs')

function relativeClock() {
  const originMono = process.hrtime.bigint()
  const originWall = Date.now()
  return {
    now() {
      const mono = Number(process.hrtime.bigint() - originMono) / 1e6
      return {
        monotonic_ms: Math.round(mono),
        wall_ms: originWall + Math.round(mono),
        wall_utc: new Date(originWall + Math.round(mono)).toISOString(),
        zone: 'UTC',
        clock_rollback: false,
      }
    },
  }
}

app.whenReady().then(() => {
  const adapter = createElectronAdapter({ electron, app, platform: process.platform })
  const caps = adapter.capabilities || inspectPowerMonitor(electron.powerMonitor, process.platform)
  process.stdout.write(JSON.stringify({
    event: 'probe_start',
    platform: process.platform,
    electron: process.versions.electron || null,
    capabilities: caps,
    userData_is_temp: true,
    real_state_json_opened: false,
  }) + '\n')

  const controller = createContextController({
    adapter,
    clock: relativeClock(),
    sourceMode: 'live',
    capabilities: caps,
  })
  controller.start({ consent: { work_proxy: true }, workWindow: true, userInitiated: true })

  const started = Date.now()
  const timer = setInterval(() => {
    const snap = controller.snapshot()
    const stats = controller.adapterStats()
    process.stdout.write(JSON.stringify({
      event: 'tick',
      elapsed_ms: Date.now() - started,
      device_state: snap.device_state,
      blockers: snap.blockers,
      estimated_work_ms: snap.estimated_work_ms,
      bounded_unknown_ms: snap.bounded_unknown_ms,
      gap_count: snap.gap_count,
      pollCalls: stats.pollCalls,
      listeners: stats.listeners,
      actual_sitting_ms: snap.actual_sitting_ms,
      actual_screen_gaze_ms: snap.actual_screen_gaze_ms,
    }) + '\n')
  }, 5000)

  const halt = () => {
    clearInterval(timer)
    controller.stop('quit')
    const snap = controller.snapshot()
    const report = {
      event: 'probe_stop',
      elapsed_ms: Date.now() - started,
      device_state: snap.device_state,
      gap_count: snap.gap_count,
      estimated_work_ms: snap.estimated_work_ms,
      actual_sitting_ms: null,
      actual_screen_gaze_ms: null,
      actual_drink_ml: null,
      actual_sleep_ms: null,
      real_state_json_opened: false,
    }
    process.stdout.write(JSON.stringify(report) + '\n')
    if (SAVE) {
      const out = path.join(tmp, 'probe-summary.json')
      fs.writeFileSync(out, JSON.stringify(report, null, 2))
      process.stdout.write(JSON.stringify({ event: 'saved', temp_only: true }) + '\n')
    }
    app.exit(0)
  }

  process.on('SIGINT', halt)
  if (app.on) app.on('before-quit', halt)
}).catch((err) => {
  process.stdout.write(JSON.stringify({ event: 'error', code: 'PROBE_FAILED', message: 'sanitized' }) + '\n')
  app.exit(1)
})
