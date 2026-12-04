'use strict'
// CE35-CE39, CE36, CE37, G34 contract checks against the real Health Engine.

const test = require('node:test')
const assert = require('node:assert/strict')
const { createHarness, sample, eventAt, kinds, workIntervals, health, releaseRegistry, prototypeRegistry } = require('./helpers.cjs')
const { buildEnvelope } = require('../../src/context/index.cjs')

test('CE35: self-reported WORK_INTERVAL is withheld from Health', () => {
  const built = buildEnvelope({
    kind: 'WORK_INTERVAL',
    quality: 'self_reported',
    sourceKey: 'WORK_INTERVAL_SELF',
    payload: { from_ms: 0, to_ms: 5000, device_state: 'ACTIVE_ESTIMATE', work_window: true },
    mono_ms: 5000,
    wall_ms: Date.UTC(2026, 11, 4, 1, 0, 5),
  }, {
    id: 'x',
    sessionId: 's',
    sequence: 2,
    wallUtc: '2026-12-04T01:00:05Z',
    monotonicMs: 5000,
    sourceMode: 'live',
  })
  assert.equal(built.ok, false)
  assert.equal(built.error.code, 'WORK_INTERVAL_SOURCE_UNSUPPORTED')
})

test('CE36: SESSION_BEGIN / WORK_INTERVAL / SESSION_END sequence is valid for Health', () => {
  const h = createHarness()
  h.controller.start({ consent: true, workWindow: true })
  sample(h, 'active', 0)
  sample(h, 'active', 5000)
  eventAt(h, 'lock', 6000)
  const emitted = h.controller.emitted()
  assert.equal(emitted[0].kind === 'CONSENT_CHANGED' || emitted.some((item) => item.kind === 'SESSION_BEGIN'), true)
  const begin = emitted.find((item) => item.kind === 'SESSION_BEGIN')
  const work = emitted.find((item) => item.kind === 'WORK_INTERVAL')
  const end = emitted.find((item) => item.kind === 'SESSION_END')
  assert.ok(begin)
  assert.ok(work)
  assert.ok(end)
  assert.equal(work.payload.to_ms - work.payload.from_ms, 5000)
  assert.equal(work.source, 'synthetic')
  const ids = emitted.map((item) => item.id)
  assert.equal(new Set(ids).size, ids.length)
  for (const event of emitted) {
    const error = health.contract.validateEvent(event, { registryMode: 'prototype', sessionId: event.session_id })
    assert.equal(error, null, JSON.stringify(error))
  }
})

test('CE37: controls without an observation stream do not open a fake stream', () => {
  const h = createHarness()
  eventAt(h, 'lock', 0)
  h.controller.setConsent({ work_proxy: false })
  const emitted = h.controller.emitted()
  assert.equal(emitted.some((item) => item.kind === 'SESSION_BEGIN'), false)
  assert.equal(emitted.some((item) => item.kind === 'WORK_INTERVAL'), false)
  assert.equal(h.controller.snapshot().candidate_gate, false)
})

test('CE38: downstream reject invalidates the stream and retry starts fresh', () => {
  const h = createHarness()
  h.controller.start({ consent: true, workWindow: true })
  const port = h.healthPort
  const original = port.push.bind(port)
  port.push = (event) => {
    if (event.kind === 'WORK_INTERVAL') return { accepted: false, diagnostics: [{ code: 'TEST_REJECT' }] }
    return original(event)
  }
  sample(h, 'active', 0)
  sample(h, 'active', 5000)
  assert.equal(h.controller.snapshot().candidate_gate, false)
  assert.equal(h.controller.getState().observation_open, false)
})

test('CE39: live source cannot attach to prototype; synthetic cannot attach to release', () => {
  assert.throws(() => createHarness({ sourceMode: 'live', registry: prototypeRegistry() }))
  assert.throws(() => createHarness({ sourceMode: 'fixture', registry: releaseRegistry() }))
})

test('G34: release Health Engine accepts live os_signal intervals and keeps the clinical gate closed', () => {
  const h = createHarness({ sourceMode: 'live' })
  h.controller.start({ consent: true, workWindow: true })
  sample(h, 'active', 0)
  sample(h, 'active', 5000)
  const state = h.healthPort.getState()
  assert.ok(state)
  assert.equal(state.context.session_active, true)
  assert.equal(state.exposure.session_work_ms, 5000)
  const evaluated = h.healthPort.evaluate({ monotonic_ms: 5000, wall_ms: Date.UTC(2026, 11, 4, 1, 0, 5) })
  for (const candidate of evaluated.candidates || []) {
    assert.equal(candidate.release_approved === true, false)
  }
  assert.equal(h.controller.emitted().some((item) => item.kind === 'ACTION_REPORTED'), false)
  assert.equal(h.healthPort.registry.mode, 'release')
  for (const event of h.controller.emitted()) {
    assert.notEqual(event.source, 'synthetic')
    const error = health.contract.validateEvent(event, { registryMode: 'release', sessionId: event.session_id })
    assert.equal(error, null, JSON.stringify({ error, event }))
  }
})

test('CE28: focus/quiet USER_MODE_CHANGED is forwarded while work continues', () => {
  const h = createHarness({ sourceMode: 'live' })
  h.controller.start({ consent: true, workWindow: true })
  sample(h, 'active', 0)
  sample(h, 'active', 5000)
  h.controller.setMode('focus', true)
  sample(h, 'active', 10000)
  assert.equal(h.healthPort.getState().exposure.session_work_ms, 10000)
  assert.equal(h.healthPort.getState().context.modes.focus, true)
  assert.equal(kinds(h).includes('USER_MODE_CHANGED'), true)
})
