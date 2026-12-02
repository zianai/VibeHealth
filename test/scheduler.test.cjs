const test = require('node:test')
const assert = require('node:assert/strict')
const {
  createState,
  tick,
  applyAction,
  setQuiet,
  setHidden,
  updateSettings,
  present,
  migrate,
  collectCopy,
  bedtimeOccurrenceKey,
  BLAME_PATTERN,
} = require('../src/scheduler.cjs')

function at(y, m, d, h, mi, s = 0) {
  return new Date(y, m - 1, d, h, mi, s).getTime()
}

function ready(extra) {
  const state = createState(at(2026, 11, 19, 10, 0))
  state.runtime.welcomed = true
  if (extra) Object.assign(state.runtime, extra)
  return state
}

test('eye reminder appears after the active interval and says the agreed line', () => {
  let state = ready({ eyeRemainingMs: 1500 })
  const t0 = at(2026, 11, 19, 10, 0)
  state = tick(state, t0 + 1000, 1000)
  assert.equal(state.runtime.phase, 'idle')
  state = tick(state, t0 + 2000, 1000)
  assert.equal(state.runtime.phase, 'prompt')
  assert.equal(state.runtime.promptKind, 'eye')
  const bubble = present(state).bubble
  assert.equal(bubble.text, '陪我看一会儿远处吧。')
  assert.deepEqual(bubble.actions.map((item) => item.id), ['start-rest', 'postpone', 'skip'])
})

test('a long sleep gap does not count as screen time', () => {
  const state = ready({ eyeRemainingMs: 5000 })
  const later = tick(state, at(2026, 11, 19, 18, 0), 8 * 60 * 60 * 1000)
  assert.equal(later.runtime.phase, 'idle')
  assert.equal(later.runtime.eyeRemainingMs, 5000)
})

test('quiet and hide pause the eye timer', () => {
  let quiet = setQuiet(ready({ eyeRemainingMs: 10_000 }), true)
  quiet = tick(quiet, at(2026, 11, 19, 10, 1), 60_000)
  assert.equal(quiet.runtime.eyeRemainingMs, 10_000)
  assert.equal(quiet.runtime.phase, 'idle')

  let hidden = setHidden(ready({ eyeRemainingMs: 10_000 }), true)
  hidden = tick(hidden, at(2026, 11, 19, 10, 1), 60_000)
  assert.equal(hidden.runtime.eyeRemainingMs, 10_000)
})

test('skip and postpone restart without any compliance record', () => {
  const prompted = applyAction(ready({ eyeRemainingMs: 0, phase: 'prompt', promptKind: 'eye' }), 'preview-eye')
  const skipped = applyAction(prompted, 'skip')
  assert.equal(skipped.runtime.phase, 'afterglow')
  assert.equal(skipped.runtime.afterglow, '好呀。我在这儿。')
  assert.equal(skipped.runtime.eyeRemainingMs, 20 * 60 * 1000)
  assert.equal(skipped.runtime.streak, undefined)
  assert.equal(skipped.runtime.missed, undefined)

  const postponed = applyAction(prompted, 'postpone')
  assert.equal(postponed.runtime.afterglow, '好，我等你。')
  assert.equal(postponed.runtime.eyeRemainingMs, 5 * 60 * 1000)
})

test('rest counts down, can end early, and does not shorten the next interval', () => {
  let state = applyAction(applyAction(ready(), 'preview-eye'), 'start-rest')
  assert.equal(state.runtime.phase, 'resting')
  assert.equal(present(state).bubble.countdown, 20)
  assert.equal(present(state).pose, 'look')
  const early = applyAction(state, 'end-rest')
  assert.equal(early.runtime.afterglow, '回来就好。')
  assert.equal(early.runtime.eyeRemainingMs, 20 * 60 * 1000)

  state = applyAction(applyAction(ready(), 'preview-eye'), 'start-rest')
  state = tick(state, at(2026, 11, 19, 10, 0, 19), 19_000)
  assert.equal(state.runtime.phase, 'resting')
  state = tick(state, at(2026, 11, 19, 10, 0, 20), 1000)
  assert.equal(state.runtime.afterglow, '这样就够了。')
  assert.equal(state.runtime.eyeRemainingMs, 20 * 60 * 1000)
})

test('quiet pauses an open prompt instead of keeping the bubble up', () => {
  const prompted = ready({ phase: 'prompt', promptKind: 'eye', eyeRemainingMs: 0, preview: false })
  const quiet = setQuiet(prompted, true)
  assert.equal(quiet.runtime.phase, 'idle')
  assert.equal(present(quiet).bubble, null)
  assert.equal(present(quiet).pose, 'still')
  assert.equal(quiet.runtime.eyeRemainingMs, 5 * 60 * 1000)
})

test('an explicit preview still shows while quiet, and does not start the timers', () => {
  let state = setQuiet(ready({ eyeRemainingMs: 50_000 }), true)
  state = applyAction(state, 'preview-eye')
  assert.equal(present(state).bubble.text, '陪我看一会儿远处吧。')
  state = tick(state, at(2026, 11, 19, 12, 0), 1000)
  assert.equal(state.runtime.phase, 'prompt')
  assert.equal(state.runtime.eyeRemainingMs, 50_000)
  const left = setQuiet(setQuiet(state, false), true)
  assert.equal(left.runtime.phase, 'idle')
  assert.equal(left.runtime.eyeRemainingMs, 50_000)
})

test('stand and water stay off until enabled, and dismiss is not a check-in', () => {
  let state = ready({ standRemainingMs: 0, waterRemainingMs: 0, eyeRemainingMs: 60_000 })
  state = tick(state, at(2026, 11, 19, 10, 0), 1000)
  assert.notEqual(state.runtime.promptKind, 'stand')
  assert.notEqual(state.runtime.promptKind, 'water')

  state = updateSettings(ready(), { standEnabled: true, standIntervalMin: 30 })
  assert.equal(state.runtime.standRemainingMs, 30 * 60 * 1000)
  state.runtime.standRemainingMs = 0
  state.runtime.eyeRemainingMs = 60_000
  state = tick(state, at(2026, 11, 19, 10, 0), 1000)
  assert.equal(state.runtime.promptKind, 'stand')
  const bubble = present(state).bubble
  assert.equal(bubble.text, '要不要起来走两步？不想动也没关系。')
  assert.deepEqual(bubble.actions.map((item) => item.id), ['dismiss'])
  const dismissed = applyAction(state, 'dismiss')
  assert.equal(dismissed.runtime.standRemainingMs, 30 * 60 * 1000)
  assert.equal(dismissed.runtime.completed, undefined)
})

test('bedtime fires only inside its window and once per night, including after midnight', () => {
  assert.equal(bedtimeOccurrenceKey(at(2026, 11, 19, 22, 59), '23:00'), null)
  assert.equal(bedtimeOccurrenceKey(at(2026, 11, 19, 23, 0), '23:00'), '2026-11-19')
  assert.equal(bedtimeOccurrenceKey(at(2026, 11, 20, 0, 30), '23:00'), '2026-11-19')
  assert.equal(bedtimeOccurrenceKey(at(2026, 11, 20, 1, 0), '23:00'), null)

  let state = ready({ eyeRemainingMs: 60_000 })
  state = tick(state, at(2026, 11, 19, 23, 10), 1000)
  assert.equal(state.runtime.promptKind, 'bedtime')
  assert.equal(present(state).pose, 'sleep')
  assert.equal(present(state).bubble.text, '到点了。可以慢慢把今天收一收。')
  assert.ok(present(state).bubble.actions.some((item) => item.label === '今天先不用提醒'))

  state = applyAction(state, 'dismiss-today', at(2026, 11, 19, 23, 10))
  assert.equal(state.runtime.bedtimeDismissedKey, '2026-11-19')
  state = tick(state, at(2026, 11, 20, 0, 20), 3000)
  assert.equal(state.runtime.phase, 'idle')
  state = tick(state, at(2026, 11, 20, 0, 21), 1000)
  assert.notEqual(state.runtime.promptKind, 'bedtime')

  state = tick(state, at(2026, 11, 20, 23, 5), 1000)
  assert.equal(state.runtime.promptKind, 'bedtime')
})

test('bedtime does not fire when it is turned off, and a due eye reminder waits one grace period', () => {
  let state = updateSettings(ready({ eyeRemainingMs: 0 }), { bedtimeEnabled: false })
  state = tick(state, at(2026, 11, 19, 23, 10), 1000)
  assert.equal(state.runtime.promptKind, 'eye')

  state = ready({ eyeRemainingMs: 0, standRemainingMs: 0 })
  state = updateSettings(state, { standEnabled: true })
  state.runtime.standRemainingMs = 0
  state.runtime.eyeRemainingMs = 0
  state = tick(state, at(2026, 11, 19, 15, 0), 1000)
  assert.equal(state.runtime.promptKind, 'eye')
  assert.ok(state.runtime.standRemainingMs > 0)
})

test('while a prompt is up, other reminders wait', () => {
  let state = applyAction(ready({ standRemainingMs: 1000 }), 'preview-eye')
  state = updateSettings(state, { standEnabled: true })
  state.runtime.standRemainingMs = 1000
  state = tick(state, at(2026, 11, 19, 10, 1), 5000)
  assert.equal(state.runtime.promptKind, 'eye')
  assert.equal(state.runtime.standRemainingMs, 1000)
})

test('turning a reminder off clears it without a scolding line', () => {
  let state = applyAction(ready(), 'preview-water')
  state = updateSettings(state, { waterEnabled: false })
  assert.equal(state.runtime.phase, 'idle')
  assert.equal(present(state).bubble, null)
})

test('welcome is a single quiet hello', () => {
  let state = createState(at(2026, 11, 19, 9, 0))
  state = tick(state, at(2026, 11, 19, 9, 0), 1000)
  assert.equal(state.runtime.afterglow, '我会待在角落里。')
  assert.equal(state.runtime.welcomed, true)
  state = tick(state, at(2026, 11, 19, 9, 0, 6), 5000)
  assert.equal(state.runtime.phase, 'idle')
  state = tick(state, at(2026, 11, 19, 9, 0, 7), 1000)
  assert.equal(state.runtime.afterglow, null)
})

test('no spoken line blames the person', () => {
  const lines = collectCopy()
  assert.ok(lines.length > 10)
  for (const line of lines) {
    assert.equal(BLAME_PATTERN.test(line), false, line)
  }
})

test('migrate keeps known settings and drops corrupt timers', () => {
  const state = migrate({
    settings: { eyeIntervalMin: 45, bedtime: '22:30', eyeEnabled: false, unknown: true },
    runtime: { eyeRemainingMs: 'nope', quiet: true, position: { x: 12, y: 40 } },
  })
  assert.equal(state.settings.eyeIntervalMin, 45)
  assert.equal(state.settings.bedtime, '22:30')
  assert.equal(state.settings.eyeEnabled, false)
  assert.equal(state.settings.unknown, undefined)
  assert.equal(state.runtime.quiet, true)
  assert.equal(state.runtime.eyeRemainingMs, 45 * 60 * 1000)
  assert.deepEqual(state.runtime.position, { x: 12, y: 40 })
})
