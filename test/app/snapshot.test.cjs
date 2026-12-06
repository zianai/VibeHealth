const test = require('node:test')
const assert = require('node:assert/strict')
const scheduler = require('../../src/scheduler.cjs')
const { buildSnapshot, ENGINES, ACTUAL } = require('../../app/snapshot.cjs')

function ready(extra) {
  const state = scheduler.createState(0)
  state.runtime.welcomed = true
  if (extra) Object.assign(state.runtime, extra)
  return state
}

test('[UI17] actual sitting, gaze, drink and sleep are always null, in every phase', () => {
  const states = [
    ready(),
    ready({ quiet: true }),
    ready({ hidden: true }),
    scheduler.applyAction(ready(), 'preview-eye'),
    scheduler.applyAction(scheduler.applyAction(ready(), 'preview-eye'), 'start-rest'),
    scheduler.applyAction(ready(), 'preview-stand'),
    scheduler.applyAction(ready(), 'preview-water'),
    scheduler.applyAction(ready(), 'preview-bedtime'),
    scheduler.applyAction(scheduler.applyAction(ready(), 'preview-eye'), 'skip'),
    ready({ eyeRemainingMs: 0 }),
    ready({ eyeRemainingMs: 45 * scheduler.MIN }),
  ]
  assert.deepEqual(ACTUAL, { sitting: null, gaze: null, drink: null, sleep: null })
  for (const state of states) {
    const snap = buildSnapshot(state, { now: 123 })
    assert.deepEqual(snap.actual, ACTUAL, state.runtime.phase)
    for (const value of Object.values(snap.actual)) assert.equal(value, null)
  }
})

test('[UI18][UI19][UI20] engine status is the constant not-connected state, whatever the scheduler is doing', () => {
  assert.deepEqual(ENGINES, {
    health: { status: 'NOT_INTEGRATED', clinicalReview: 'clinical_review_pending' },
    context: { status: 'NOT_CONNECTED', deviceState: 'UNKNOWN' },
    companion: { status: 'NOT_IMPLEMENTED' },
  })
  const snap = buildSnapshot(scheduler.applyAction(ready({ eyeRemainingMs: 0 }), 'preview-eye'))
  assert.deepEqual(snap.engines, ENGINES)
  assert.equal(JSON.stringify(snap).includes('ACTIVE'), false)
})

test('[UI16] settings and timers mirror the real legacy scheduler state', () => {
  const state = ready({ eyeRemainingMs: 12 * scheduler.MIN, standRemainingMs: 3 * scheduler.MIN, waterRemainingMs: 9 * scheduler.MIN })
  state.settings.standEnabled = true
  const snap = buildSnapshot(state, { now: 7, appVersion: '0.1.0' })
  assert.deepEqual(snap.settings, state.settings)
  assert.equal(snap.now, 7)
  assert.deepEqual(snap.app, { version: '0.1.0' })
  assert.deepEqual(snap.timers, {
    eye: { enabled: true, remainingMs: 12 * scheduler.MIN, intervalMin: 20 },
    stand: { enabled: true, remainingMs: 3 * scheduler.MIN, intervalMin: 60 },
    water: { enabled: false, remainingMs: 9 * scheduler.MIN, intervalMin: 45 },
  })
  assert.deepEqual(snap.bedtime, { enabled: true, time: '23:00' })
  assert.deepEqual(snap.runtime, { quiet: false, hidden: false, phase: 'idle', promptKind: null })
})

test('[UI16] the snapshot is a copy: changing it cannot touch the scheduler state', () => {
  const state = ready()
  const snap = buildSnapshot(state)
  snap.settings.eyeEnabled = false
  snap.runtime.quiet = true
  snap.timers.eye.remainingMs = 1
  snap.bedtime.time = '01:00'
  assert.equal(state.settings.eyeEnabled, true)
  assert.equal(state.runtime.quiet, false)
  assert.equal(state.runtime.eyeRemainingMs, 20 * scheduler.MIN)
  assert.equal(state.settings.bedtime, '23:00')
})

test('[UI16] the prompt card copy is the existing bubble text, never a composed candidate', () => {
  const eye = buildSnapshot(scheduler.applyAction(ready(), 'preview-eye'))
  assert.equal(eye.presentation.bubble.text, '陪我看一会儿远处吧。')
  assert.equal(eye.runtime.phase, 'prompt')
  assert.equal(eye.runtime.promptKind, 'eye')
  const idle = buildSnapshot(ready())
  assert.equal(idle.presentation.bubble, null)
  assert.equal(idle.runtime.phase, 'idle')
  const quiet = buildSnapshot(scheduler.setQuiet(ready(), true))
  assert.equal(quiet.runtime.quiet, true)
  assert.equal(quiet.presentation.bubble, null)
  assert.equal(quiet.presentation.pose, 'still')
})

test('[UI16] a missing remaining time stays null instead of becoming zero', () => {
  const state = ready({ eyeRemainingMs: NaN })
  const snap = buildSnapshot(state)
  assert.equal(snap.timers.eye.remainingMs, null)
})

test('[UI21] the evidence payload is carried through untouched or absent', () => {
  const evidence = { reviewStatus: 'clinical_review_pending', registryVersion: '1.0.0-draft', records: [] }
  assert.equal(buildSnapshot(ready(), { evidence }).evidence, evidence)
  assert.equal(buildSnapshot(ready()).evidence, null)
})
