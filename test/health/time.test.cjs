'use strict'
// HE10–HE14、S01、S07、S08、S14：计时、幂等、重启、不确定区间、锁屏与休眠。
// 全部使用虚拟时间与合成事件；没有任何真实等待。

const test = require('node:test')
const assert = require('node:assert/strict')
const { health, createHarness, ZONE, R01, R02 } = require('./helpers.cjs')

const MIN = 60 * 1000

test('S01 / HE10 / HE18: 19:59.999 is not due, 20:00 is due, and repeated evaluate keeps the same candidate id', () => {
  const h = createHarness({ rules: [R01] })
  h.work(19 * MIN + 59999)
  assert.equal(h.candidate(R01), null)
  h.work(1)
  const first = h.candidate(R01)
  assert.ok(first)
  assert.equal(first.id, `${R01}/${h.state.session_id}/episode-1`)
  assert.equal(first.offer_eligible, true)
  assert.equal(first.reason_code, 'WORK_PROXY_INTERVAL_REACHED')
  assert.equal(first.estimated_work_ms, 20 * MIN)
  const again = health.evaluate(h.state, h.registry, h.clock, h.resolver)
  assert.deepEqual(again.candidates[0], first)
  assert.equal(h.state.rules[R01].episode, 1, 'evaluate must not open a new episode')
})

test('HE10: a 59.999 s interval and a 60 s interval both count in full', () => {
  const h = createHarness({ rules: [R01] })
  h.work(59999)
  h.work(60000)
  assert.equal(h.state.exposure.session_work_ms, 119999)
  assert.equal(h.state.exposure.unknown_ms, 0)
  assert.equal(h.state.exposure.discontinuities, 0)
})

test('HE10: a 60.001 s interval is recorded as unknown time and never counted', () => {
  const h = createHarness({ rules: [R01] })
  h.clock.advance(60001)
  const result = h.send('WORK_INTERVAL', { from_ms: 0, to_ms: 60001, device_state: 'ACTIVE_ESTIMATE', work_window: true })
  assert.equal(result.accepted, true, 'the interval was observed, so it is accepted as an observation')
  assert.equal(h.state.exposure.session_work_ms, 0)
  assert.equal(h.state.exposure.unknown_ms, 60001)
  assert.equal(h.state.rules[R01].exposure_since_opportunity_ms, 0)
  assert.ok(h.diagnostics.some((item) => item.code === 'INTERVAL_EXCEEDS_MAX'))
  // 连续性延续到它的终点：下一段必须从 60001 开始。
  h.clock.advance(1000)
  const next = h.send('WORK_INTERVAL', { from_ms: 60001, to_ms: 61001, device_state: 'ACTIVE_ESTIMATE', work_window: true })
  assert.equal(next.accepted, true)
  assert.equal(h.state.exposure.session_work_ms, 1000)
})

test('S14 / HE11: a replayed event id is idempotent; the same id with other content is a conflict', () => {
  const h = createHarness({ rules: [R01] })
  h.clock.advance(60000)
  const event = {
    schema_version: 1, id: 'synthetic-fixed-1', session_id: h.state.session_id, sequence: h.state.sequence + 1,
    kind: 'WORK_INTERVAL', wall_utc: h.clock.now().wall_utc, monotonic_ms: h.clock.now().monotonic_ms,
    source: 'synthetic', quality: 'inferred', payload: { from_ms: 0, to_ms: 60000, device_state: 'ACTIVE_ESTIMATE', work_window: true },
  }
  assert.equal(h.send('WORK_INTERVAL', event.payload, { raw: event }).accepted, true)
  const before = JSON.stringify(h.state.exposure)
  const replay = h.send('WORK_INTERVAL', event.payload, { raw: event })
  assert.equal(replay.accepted, false)
  assert.equal(replay.idempotent, true)
  assert.equal(replay.state, h.state, 'an ignored replay returns the same state object')
  assert.equal(JSON.stringify(h.state.exposure), before)
  assert.equal(h.state.sequence, 2, 'an ignored replay does not advance the sequence')

  const conflicting = { ...event, payload: { ...event.payload, to_ms: 59999 } }
  const conflict = h.send('WORK_INTERVAL', conflicting.payload, { raw: conflicting })
  assert.equal(conflict.accepted, false)
  assert.equal(conflict.diagnostics[0].code, 'EVENT_ID_CONFLICT')
  assert.equal(JSON.stringify(h.state.exposure), before)
})

test('HE11: a repeated or lower sequence number and an overlapping interval are rejected without state change', () => {
  const h = createHarness({ rules: [R01] })
  h.work(60000)
  const snapshot = JSON.stringify(h.state)
  const envelope = (sequence, from, to) => ({
    schema_version: 1, id: `synthetic-seq-${sequence}-${from}`, session_id: h.state.session_id, sequence,
    kind: 'WORK_INTERVAL', wall_utc: h.clock.now().wall_utc, monotonic_ms: h.clock.monotonicMs,
    source: 'synthetic', quality: 'inferred', payload: { from_ms: from, to_ms: to, device_state: 'ACTIVE_ESTIMATE', work_window: true },
  })
  assert.equal(h.send('WORK_INTERVAL', {}, { raw: envelope(2, 60000, 120000) }).diagnostics[0].code, 'SEQUENCE_OUT_OF_ORDER')
  assert.equal(h.send('WORK_INTERVAL', {}, { raw: envelope(1, 60000, 120000) }).diagnostics[0].code, 'SEQUENCE_OUT_OF_ORDER')
  h.clock.advance(30000)
  // [30000, 90000]：长度合法、终点等于事件时间，但起点落在上一段结束之前 —— 重叠。
  assert.equal(h.send('WORK_INTERVAL', {}, { raw: envelope(3, 30000, 90000) }).diagnostics[0].code, 'INTERVAL_OVERLAP')
  assert.equal(JSON.stringify(h.state), snapshot)
})

test('HE11: a sequence gap is accepted but marks uncertainty instead of backfilling', () => {
  const h = createHarness({ rules: [R01] })
  h.work(60000)
  h.clock.advance(60000)
  const event = {
    schema_version: 1, id: 'synthetic-gap', session_id: h.state.session_id, sequence: h.state.sequence + 2,
    kind: 'WORK_INTERVAL', wall_utc: h.clock.now().wall_utc, monotonic_ms: h.clock.monotonicMs,
    source: 'synthetic', quality: 'inferred', payload: { from_ms: 60000, to_ms: 120000, device_state: 'ACTIVE_ESTIMATE', work_window: true },
  }
  const result = h.send('WORK_INTERVAL', event.payload, { raw: event })
  assert.equal(result.accepted, true)
  assert.ok(h.diagnostics.some((item) => item.code === 'SEQUENCE_GAP'))
  assert.equal(h.state.exposure.discontinuities, 1)
  assert.equal(h.state.exposure.session_work_ms, 120000, 'only the two observed intervals are known')
})

test('HE12: a new session starts from zero; a long silent gap is unknown, never backfilled', () => {
  const first = createHarness({ rules: [R01] })
  first.work(20 * MIN)
  assert.ok(first.candidate(R01))
  const second = createHarness({ rules: [R01], sessionId: 'test-session-2' })
  assert.equal(second.state.exposure.session_work_ms, 0)
  assert.equal(second.state.rules[R01].exposure_since_opportunity_ms, 0)
  assert.equal(second.candidate(R01), null, 'a new session does not inherit the old candidate')
  assert.equal(Object.keys(second.state.actions.by_id).length, 0)

  const h = createHarness({ rules: [R01] })
  h.work(5 * MIN)
  h.clock.advance(8 * 60 * MIN)
  h.work(5 * MIN)
  assert.equal(h.state.exposure.session_work_ms, 10 * MIN)
  assert.equal(h.state.exposure.unknown_ms, 8 * 60 * MIN)
  assert.equal(h.state.rules[R01].exposure_since_opportunity_ms, 10 * MIN)
})

test('HE12: a wall clock that goes backwards or jumps only produces a diagnostic', () => {
  const h = createHarness({ rules: [R01] })
  h.work(60000)
  const wall = h.clock.wallUtcMs
  h.clock.setWall(wall - 60 * MIN)
  h.work(60000)
  assert.equal(h.state.exposure.session_work_ms, 120000, 'monotonic time still counts')
  assert.equal(h.state.context.wall.regressed, true)
  assert.ok(h.diagnostics.some((item) => item.code === 'WALL_CLOCK_REGRESSED'))
  h.clock.setWall(h.clock.wallUtcMs + 7 * 60 * MIN)
  h.work(60000)
  assert.equal(h.state.exposure.session_work_ms, 180000)
  assert.equal(h.state.exposure.unknown_ms, 0, 'a wall clock jump adds no work and no unknown time')
  assert.ok(h.diagnostics.some((item) => item.code === 'WALL_CLOCK_DISCONTINUITY'))
})

test('S07 / HE13: uncertain time is not counted and not recorded as a break; resuming keeps the earlier budget', () => {
  const h = createHarness({ rules: [R01] })
  h.work(15 * MIN)
  h.send('DEVICE_STATE_CHANGED', { device_state: 'INACTIVITY_UNCERTAIN' })
  h.clock.advance(10 * MIN)
  h.send('DEVICE_STATE_CHANGED', { device_state: 'ACTIVE_ESTIMATE' })
  const before = h.state.exposure
  assert.equal(before.session_work_ms, 15 * MIN, 'uncertain time adds no work')
  assert.equal(before.unknown_ms, 0, 'nothing was observed during the uncertain stretch yet')
  assert.equal(h.state.actions.order.length, 0, 'no input is not a break')
  h.work(5 * MIN)
  assert.equal(h.state.exposure.session_work_ms, 20 * MIN)
  assert.equal(h.state.exposure.unknown_ms, 10 * MIN, 'the unobserved stretch is unknown')
  assert.ok(h.state.exposure.discontinuities >= 1)
  const candidate = h.candidate(R01)
  assert.ok(candidate, 'the 15 known minutes before the uncertain stretch are preserved')
  assert.equal(candidate.quality, 'inferred')
  assert.equal(candidate.actual_screen_gaze_ms, null)
  assert.equal(candidate.actual_sitting_ms, null)
})

test('S08 / HE14: lock or suspend ends the segment, cancels the candidate and a restarted session starts from zero', () => {
  const h = createHarness({ rules: [R01, R02] })
  h.work(20 * MIN)
  assert.ok(h.candidate(R01))
  h.send('DEVICE_STATE_CHANGED', { device_state: 'LOCKED_OR_SUSPENDED' })
  assert.equal(h.candidate(R01), null, 'the pending candidate is withdrawn')
  assert.equal(h.state.rules[R01].status, 'cancelled')
  assert.equal(h.state.rules[R01].exposure_since_opportunity_ms, 0)
  h.clock.setWall(h.clock.wallUtcMs + 8 * 60 * MIN)
  assert.equal(h.candidate(R01), null, 'eight wall clock hours later nothing is made up')
  const restarted = createHarness({ rules: [R01], sessionId: 'test-session-after-resume' })
  assert.equal(restarted.state.exposure.session_work_ms, 0)
  assert.equal(restarted.candidate(R01), null)
  assert.equal(Object.keys(restarted.state.actions.by_id).length, 0, 'no completion is produced')
  assert.equal(Object.keys(h.state.actions.by_id).length, 0)
  assert.deepEqual(h.effects, [])
})

test('HE14: an active candidate is cancelled when the device locks and cannot be offered afterwards', () => {
  const h = createHarness({ rules: [R02] })
  h.work(30 * MIN)
  h.send('DEVICE_STATE_CHANGED', { device_state: 'LOCKED_OR_SUSPENDED' })
  h.send('DEVICE_STATE_CHANGED', { device_state: 'ACTIVE_ESTIMATE' })
  h.work(29 * MIN)
  assert.equal(h.candidate(R02), null, 'the budget restarts from zero after a lock')
  h.work(1 * MIN)
  assert.ok(h.candidate(R02))
})

test('HE17: the engine never reports measured sitting, gaze or sleep', () => {
  const h = createHarness({ rules: [R01, R02] })
  h.work(30 * MIN)
  for (const candidate of h.evaluate().candidates) {
    assert.equal(candidate.actual_sitting_ms, null)
    assert.equal(candidate.actual_screen_gaze_ms, null)
    assert.equal(candidate.quality, 'inferred')
    assert.ok(!('actual_sleep_ms' in candidate))
  }
  assert.equal(h.state.exposure.actual_sitting_ms, null)
  assert.equal(h.state.exposure.actual_screen_gaze_ms, null)
  assert.equal(h.state.exposure.actual_sleep_ms, null)
  h.work(5 * MIN, { workWindow: false })
  assert.equal(h.state.exposure.session_work_ms, 35 * MIN)
})

test('HE13: an unknown device state pauses accumulation but keeps the budget', () => {
  const h = createHarness({ rules: [R01] })
  h.work(15 * MIN)
  h.send('DEVICE_STATE_CHANGED', { device_state: 'UNKNOWN' })
  assert.equal(h.send('WORK_INTERVAL', { from_ms: h.clock.monotonicMs, to_ms: h.clock.monotonicMs + 1000, device_state: 'UNKNOWN', work_window: true }).diagnostics[0].code, 'INTERVAL_NOT_ACTIVE_ESTIMATE')
  h.send('DEVICE_STATE_CHANGED', { device_state: 'ACTIVE_ESTIMATE' })
  h.work(5 * MIN)
  assert.equal(h.state.rules[R01].exposure_since_opportunity_ms, 20 * MIN)
})

test('HE12 / S14: monotonic time may not go backwards inside a session', () => {
  const h = createHarness({ rules: [R01] })
  h.work(60000)
  const before = JSON.stringify(h.state.exposure)
  const stale = {
    schema_version: 1, id: 'synthetic-stale-mono', session_id: h.state.session_id, sequence: h.state.sequence + 1,
    kind: 'DEVICE_STATE_CHANGED', wall_utc: h.clock.now().wall_utc, monotonic_ms: 10,
    source: 'synthetic', quality: 'inferred', payload: { device_state: 'ACTIVE_ESTIMATE' },
  }
  const result = h.send('DEVICE_STATE_CHANGED', stale.payload, { raw: stale })
  assert.equal(result.accepted, false)
  assert.equal(result.diagnostics[0].code, 'MONOTONIC_TIME_REGRESSED')
  assert.equal(JSON.stringify(h.state.exposure), before)
})
