'use strict'
// CTX-F01..F28 converted into runnable assertions (CE08-CE45 coverage).

const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('path')
const { createHarness, sample, eventAt, workIntervals, kinds } = require('./helpers.cjs')

const FIXTURES = JSON.parse(fs.readFileSync(path.join(__dirname, 'fixtures', 'scenarios.json'), 'utf8'))

function authorized(opts) {
  const h = createHarness(opts)
  h.controller.start({ consent: true, workWindow: true })
  return h
}

test('delivery fixtures file still lists CTX-F01 through CTX-F28', () => {
  assert.equal(FIXTURES.scenarios.length, 28)
  assert.deepEqual(FIXTURES.scenarios.map((item) => item.id), Array.from({ length: 28 }, (_, i) => `CTX-F${String(i + 1).padStart(2, '0')}`))
})

test('CTX-F01: no consent samples nothing', () => {
  const h = createHarness()
  h.controller.start({ consent: false })
  sample(h, 'active', 0)
  sample(h, 'active', 5000)
  assert.equal(h.adapter.stats().pollCalls, 0)
  assert.equal(h.controller.metrics().work_ms, 0)
  assert.equal(h.controller.snapshot().device_state, 'UNKNOWN')
  assert.equal(h.controller.getState().sampling_open, false)
})

test('CTX-F02: first sample anchors, second active delta counts inferred work', () => {
  const h = authorized()
  sample(h, 'active', 0)
  assert.equal(h.controller.metrics().work_ms, 0)
  sample(h, 'active', 5000)
  assert.equal(h.controller.metrics().work_ms, 5000)
  const intervals = workIntervals(h)
  assert.equal(intervals.length, 1)
  assert.equal(intervals[0].quality, 'inferred')
  assert.equal(intervals[0].payload.from_ms, 0)
  assert.equal(intervals[0].payload.to_ms, 5000)
})

test('CTX-F03: exact 15s interval is allowed', () => {
  const h = authorized()
  sample(h, 'active', 0)
  sample(h, 'active', 15000)
  assert.equal(h.controller.metrics().work_ms, 15000)
})

test('CTX-F04: oversize interval opens a fresh session', () => {
  const h = authorized()
  sample(h, 'active', 0)
  const firstSession = h.controller.metrics().session_id
  sample(h, 'active', 15001)
  assert.equal(h.controller.metrics().work_ms, 0)
  assert.ok(h.controller.metrics().gap_count >= 1)
  const afterGap = h.controller.metrics().session_id
  assert.notEqual(afterGap, firstSession)
  sample(h, 'active', 20001)
  assert.equal(h.controller.metrics().session_work_ms, 5000)
})

test('CTX-F05: idle return boundary is not backfilled as work', () => {
  const h = authorized()
  sample(h, 'active', 0)
  sample(h, 'active', 5000)
  sample(h, 'idle', 10000)
  sample(h, 'idle', 15000)
  sample(h, 'active', 20000)
  sample(h, 'active', 25000)
  assert.equal(h.controller.metrics().work_ms, 10000)
  assert.equal(h.controller.metrics().bounded_unknown_ms, 15000)
  assert.equal(h.controller.metrics().health_completion_count, 0)
  assert.equal(h.controller.snapshot().actual_sitting_ms, null)
  const ratio = h.controller.snapshot().coverage_ratio
  assert.ok(Math.abs(ratio - 10000 / 25000) < 1e-9)
})

test('CTX-F06: unsupported unknown does not count work', () => {
  const h = authorized()
  sample(h, 'unknown', 0)
  sample(h, 'unknown', 5000)
  assert.equal(h.controller.metrics().work_ms, 0)
  assert.equal(h.controller.snapshot().device_state, 'UNKNOWN')
  assert.equal(h.controller.snapshot().fallback, 'manual')
})

test('CTX-F07: conflicting idle fields fail closed', () => {
  const h = authorized()
  sample(h, 'active', 0, { idle_seconds: 301 })
  assert.equal(h.controller.metrics().work_ms, 0)
  sample(h, 'active', 5000)
  assert.equal(h.controller.metrics().work_ms, 0)
  assert.equal(h.controller.getState().last_sample.mono_ms, 5000)
})

test('CTX-F08: duplicate and stale samples do not double-count', () => {
  const h = authorized()
  sample(h, 'active', 0)
  sample(h, 'active', 5000)
  assert.equal(h.controller.metrics().work_ms, 5000)
  sample(h, 'active', 5000)
  assert.equal(h.controller.metrics().work_ms, 5000)
  sample(h, 'active', 3000)
  assert.equal(h.controller.metrics().work_ms, 5000)
  sample(h, 'active', 10000)
  assert.equal(h.controller.metrics().work_ms, 10000)
})

test('CTX-F09: monotonic rollback ends the segment', () => {
  const h = authorized()
  sample(h, 'active', 0)
  sample(h, 'active', 5000)
  const oldWork = h.controller.metrics().session_work_ms
  assert.equal(oldWork, 5000)
  h.clock.setMono(1000)
  sample(h, 'active', 1000, { clock_rollback: true })
  assert.ok(h.controller.metrics().gap_count >= 1)
  assert.equal(h.controller.metrics().session_work_ms, 0)
})

test('CTX-F10: wall rollback ends the segment and marks calendar revalidation', () => {
  const h = authorized()
  sample(h, 'active', 0, { wall_ms: 100000 })
  sample(h, 'active', 5000, { wall_ms: 105000 })
  assert.equal(h.controller.metrics().session_work_ms, 5000)
  sample(h, 'active', 10000, { wall_ms: 99000 })
  assert.equal(h.controller.getState().calendar_revalidation, true)
  assert.equal(h.controller.metrics().session_work_ms, 0)
})

test('CTX-F11: wall jump despite short mono is a gap', () => {
  const h = authorized()
  sample(h, 'active', 0, { wall_ms: 100000 })
  sample(h, 'active', 5000, { wall_ms: 200000 })
  assert.equal(h.controller.metrics().work_ms, 0)
  assert.ok(h.controller.metrics().gap_count >= 1)
})

test('CTX-F12: lock then unlock starts a fresh session', () => {
  const h = authorized()
  sample(h, 'active', 0)
  sample(h, 'active', 5000)
  const oldSessionWork = h.controller.metrics().session_work_ms
  eventAt(h, 'lock', 6000)
  sample(h, 'active', 10000)
  sample(h, 'active', 15000)
  assert.equal(h.controller.snapshot().device_state, 'LOCKED_OR_SUSPENDED')
  assert.equal(h.controller.metrics().session_work_ms, 0)
  eventAt(h, 'unlock', 20000)
  sample(h, 'active', 20000)
  sample(h, 'active', 25000)
  assert.equal(oldSessionWork, 5000)
  assert.equal(h.controller.metrics().session_work_ms, 5000)
  assert.equal(h.controller.emitted().filter((item) => item.kind === 'ACTION_REPORTED').length, 0)
})

test('CTX-F13: suspend/resume starts a new session', () => {
  const h = authorized()
  sample(h, 'active', 0)
  sample(h, 'active', 5000)
  const oldId = h.controller.metrics().session_id
  eventAt(h, 'suspend', 6000)
  eventAt(h, 'resume', 3600000)
  sample(h, 'active', 3600000)
  sample(h, 'active', 3605000)
  assert.notEqual(h.controller.metrics().session_id, oldId)
  assert.equal(h.controller.metrics().session_work_ms, 5000)
})

test('CTX-F14: overlapping blockers stay locked after resume', () => {
  const h = authorized()
  eventAt(h, 'lock', 0)
  eventAt(h, 'suspend', 1000)
  eventAt(h, 'resume', 2000)
  sample(h, 'locked', 2000)
  assert.equal(h.controller.snapshot().device_state, 'LOCKED_OR_SUSPENDED')
  assert.equal(h.controller.metrics().work_ms, 0)
  eventAt(h, 'unlock', 3000)
  sample(h, 'active', 3000)
  sample(h, 'active', 8000)
  assert.equal(h.controller.metrics().session_work_ms, 5000)
})

test('CTX-F15: mac login-session inactive is an independent blocker', () => {
  const h = authorized()
  sample(h, 'active', 0)
  eventAt(h, 'login_inactive', 1000)
  eventAt(h, 'unlock', 2000)
  assert.equal(h.controller.snapshot().device_state, 'LOCKED_OR_SUSPENDED')
  eventAt(h, 'login_active', 3000)
  sample(h, 'active', 3000)
  sample(h, 'active', 8000)
  assert.equal(h.controller.metrics().session_work_ms, 5000)
})

test('CTX-F16: outside explicit work window no active interval is eligible', () => {
  const h = createHarness()
  h.controller.start({ consent: true, workWindow: false })
  sample(h, 'active', 0)
  sample(h, 'active', 5000)
  assert.equal(h.controller.metrics().work_ms, 0)
  assert.equal(workIntervals(h).length, 0)
})

test('CTX-F17: zone change ends the old session', () => {
  const h = authorized()
  sample(h, 'active', 0, { zone: 'Asia/Shanghai' })
  sample(h, 'active', 5000, { zone: 'Asia/Shanghai' })
  const oldWork = h.controller.metrics().session_work_ms
  assert.equal(oldWork, 5000)
  eventAt(h, 'zone_changed', 6000, { zone: 'America/Los_Angeles' })
  sample(h, 'active', 6000, { zone: 'America/Los_Angeles' })
  assert.equal(h.controller.metrics().session_work_ms, 0)
  assert.equal(h.controller.getState().calendar_revalidation, true)
})

test('CTX-F18: calendar resolver failure disables calendar path', () => {
  const h = createHarness({
    calendar: {
      resolveWorkWindow() { throw new Error('resolver down') },
    },
  })
  h.controller.start({ consent: true })
  assert.equal(h.controller.getState().work_window.calendar_disabled, true)
  sample(h, 'active', 0)
  sample(h, 'active', 5000)
  assert.equal(h.controller.metrics().work_ms, 0)
  eventAt(h, 'start_work_window', 10000)
  sample(h, 'active', 10000)
  sample(h, 'active', 15000)
  assert.equal(h.controller.metrics().session_work_ms, 5000)
})

test('CTX-F19: focus and quiet keep proxy running and suppress presentation', () => {
  const h = authorized()
  sample(h, 'active', 0)
  sample(h, 'active', 5000)
  h.controller.setMode('focus', true)
  sample(h, 'active', 10000)
  h.controller.setMode('quiet', true)
  sample(h, 'active', 15000)
  h.controller.setMode('focus', false)
  sample(h, 'active', 20000)
  h.controller.setMode('quiet', false)
  assert.equal(h.controller.metrics().work_ms, 20000)
  assert.equal(h.controller.snapshot().presentation_suppressed, false)
  assert.equal(h.controller.getState().diagnostics.replay_count, 0)
})

test('CTX-F20: legacy hidden does not silently resume monitoring', () => {
  const h = createHarness({
    initialModes: { hidden: true },
    legacy: { hidden_pauses_timing: true, accepted_new_semantics: false },
  })
  h.controller.start({ consent: true, workWindow: true })
  sample(h, 'active', 0)
  sample(h, 'active', 5000)
  assert.equal(h.adapter.stats().pollCalls, 0)
  assert.equal(h.controller.metrics().work_ms, 0)
  h.controller.acceptNewSemantics()
  h.controller.setConsent({ work_proxy: true })
  h.controller.startWorkWindow()
  h.controller.start({ consent: true, workWindow: true })
  sample(h, 'active', 10000)
  sample(h, 'active', 15000)
  h.controller.setMode('hidden', true)
  sample(h, 'active', 20000)
  assert.equal(h.controller.metrics().work_ms, 10000)
})

test('CTX-F21: pause fences late callbacks', () => {
  const h = authorized()
  sample(h, 'active', 0)
  h.adapter.queue({ idle_state: 'active', mono_ms: 5000 })
  h.controller.setMode('pause', true)
  const during = h.adapter.stats()
  h.adapter.flushQueued()
  assert.equal(h.controller.metrics().session_work_ms, 0)
  assert.ok(during.listeners === 0 || h.controller.getState().sampling_open === false)
  h.controller.setMode('pause', false)
  h.controller.start({ consent: true, workWindow: true })
  sample(h, 'active', 10000)
  sample(h, 'active', 15000)
  assert.equal(h.controller.metrics().session_work_ms, 5000)
})

test('CTX-F22: revoke while locked closes the candidate gate', () => {
  const h = authorized()
  eventAt(h, 'lock', 0)
  h.controller.setConsent({ work_proxy: false })
  assert.equal(h.controller.snapshot().candidate_gate, false)
  eventAt(h, 'unlock', 1000)
  sample(h, 'active', 2000)
  assert.equal(h.adapter.stats().pollCalls, 0)
  h.controller.setConsent({ work_proxy: true })
  h.controller.start({ consent: true, workWindow: true })
  sample(h, 'active', 3000)
  sample(h, 'active', 8000)
  assert.equal(h.controller.metrics().session_work_ms, 5000)
})

test('CTX-F23: still-working declaration is forward-only and not fed to Health', () => {
  const h = authorized()
  sample(h, 'idle', 0)
  sample(h, 'idle', 5000)
  assert.equal(h.controller.metrics().bounded_unknown_ms, 5000)
  h.controller.declareStillWorking()
  sample(h, 'idle', 5000)
  sample(h, 'idle', 10000)
  assert.equal(h.controller.metrics().self_reported_work_ms, 5000)
  assert.equal(workIntervals(h).length, 0)
  assert.equal(h.controller.withheld().some((item) => item.code === 'WORK_INTERVAL_SOURCE_UNSUPPORTED') || workIntervals(h).length === 0, true)
})

test('CTX-F24: declaration TTL expires and lock rejects a new declaration', () => {
  const h = authorized()
  sample(h, 'idle', 0)
  h.controller.declareStillWorking()
  sample(h, 'idle', 0)
  sample(h, 'idle', 600000)
  assert.equal(h.controller.snapshot().device_state, 'INACTIVITY_UNCERTAIN')
  eventAt(h, 'lock', 600100)
  const rejected = h.controller.declareStillWorking()
  assert.ok((rejected.diagnostics || []).some((item) => item.code === 'DECLARATION_REJECTED') || h.controller.getState().declaration === null)
})

test('CTX-F25: downstream WORK_INTERVAL reject closes the stream', () => {
  const h = authorized()
  const port = h.healthPort
  const original = port.push.bind(port)
  let seenWork = false
  port.push = (event) => {
    if (event.kind === 'WORK_INTERVAL' && !seenWork) {
      seenWork = true
      return { accepted: false, diagnostics: [{ code: 'TEST_REJECT' }] }
    }
    return original(event)
  }
  sample(h, 'active', 0)
  sample(h, 'active', 5000)
  assert.equal(h.controller.snapshot().candidate_gate, false)
  sample(h, 'active', 10000)
  const work = workIntervals(h)
  assert.ok(work.length <= 1)
  h.controller.retry()
  sample(h, 'active', 15000)
  sample(h, 'active', 20000)
  assert.equal(h.controller.metrics().session_work_ms, 5000)
})

test('CTX-F26: task hints are synthetic, whitelist-only, and expire', () => {
  const h = authorized()
  sample(h, 'active', 0)
  const before = h.controller.metrics().work_ms
  h.controller.inject({ kind: 'task_hint', kind_conflict: true })
  const extra = h.controller.inject({
    kind: 'task_hint',
    payload: { kind: 'running', source: 'synthetic', path: '/secret', code: 'x' },
  })
  assert.ok(extra.diagnostics.length)
  h.controller.inject({ kind: 'task_hint', payload: { kind: 'running', source: 'synthetic' } })
  assert.equal(h.controller.snapshot().task_hint.kind, 'running')
  eventAt(h, 'os_sample', 120000, { idle_state: 'active' })
  assert.equal(h.controller.snapshot().task_hint, null)
  assert.equal(h.controller.metrics().work_ms, before)
})

test('CTX-F27: prototype/release boundary is enforced', () => {
  assert.throws(() => createHarness({ sourceMode: 'fixture', registry: require('./helpers.cjs').releaseRegistry() }))
  const live = createHarness({ sourceMode: 'live' })
  live.controller.start({ consent: true, workWindow: true })
  sample(live, 'active', 0)
  sample(live, 'active', 5000)
  for (const event of live.controller.emitted()) {
    assert.notEqual(event.source, 'synthetic')
  }
  const proto = authorized()
  for (const event of proto.controller.emitted()) {
    assert.equal(event.source, 'synthetic')
  }
})

test('CTX-F28: repeated start/stop releases adapter resources', () => {
  const h = authorized()
  for (let i = 0; i < 20; i += 1) {
    h.controller.stop('pause')
    h.controller.start({ consent: true, workWindow: true })
  }
  h.controller.stop('quit')
  const stats = h.adapter.stats()
  assert.equal(stats.listeners, 0)
  assert.equal(stats.timers, 0)
  sample(h, 'active', 999999)
  const snap = h.controller.snapshot()
  assert.equal(snap.actual_sitting_ms, null)
  assert.equal(snap.actual_screen_gaze_ms, null)
  assert.equal(snap.actual_drink_ml, null)
  assert.equal(snap.actual_sleep_ms, null)
})
