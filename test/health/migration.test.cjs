'use strict'
// HE38、S16：旧版配置迁移（纯函数）。输入全部是合成的旧 state.json 形状，不是任何真实用户数据。

const test = require('node:test')
const assert = require('node:assert/strict')
const { health, createHarness, prototypeRegistry, R01, R02, R04, R06 } = require('./helpers.cjs')

const migrate = health.migrateLegacySettings

const legacy = (settings = {}, runtime = {}) => ({ settings, runtime })

test('S16 / HE38: the old user\'s choices are kept and nothing new is switched on behind their back', () => {
  const input = legacy(
    { eyeEnabled: false, standEnabled: true, standIntervalMin: 60, waterEnabled: false, bedtime: '23:00', sound: true, openAtLogin: false },
    { quiet: true, hidden: true, position: { x: 12, y: 40 } },
  )
  const before = JSON.stringify(input)
  const result = migrate(input)
  assert.equal(JSON.stringify(input), before, 'migration does not touch its input')

  assert.equal(result.config.rules[R01].enabled, false, 'eye reminder was off: stays off')
  assert.equal(result.config.rules[R02].enabled, true, 'stand reminder was on: stays on')
  assert.equal(result.config.rules[R02].overrides.interval, 60, 'with the old interval')
  assert.equal(result.config.rules[R04].enabled, false)
  assert.equal(result.config.rules['R03.WORK_BREAK_SHORT'], undefined, 'rules that did not exist before are not created as enabled')
  assert.equal(result.config.sleep_plan, null, 'no new sleep plan is invented')
  assert.deepEqual(result.legacy.bedtime_reminder, {
    enabled: true, local_time: '23:00', semantic: 'legacy_reminder_time_after_which_to_remind',
  }, '23:00 keeps its old meaning: a time after which to remind, not a planned sleep time')
  assert.equal(result.modes.pause, true, 'old quiet / hidden meant pause: the engine starts paused until the user confirms')
  assert.equal(result.legacy.quiet_pauses_timing, true)
  assert.equal(result.legacy.hidden_pauses_timing, true)
  assert.equal(result.consent.work_proxy, false, 'work proxy sensing is new and needs consent')
  assert.equal(result.consent.history_opt_in, false)
  assert.deepEqual(result.legacy.carried, { sound: true, openAtLogin: false, position: { x: 12, y: 40 } })
  assert.deepEqual(result.history, [], 'migration never produces behaviour history')
  assert.ok(result.needs_confirmation.includes('work_proxy_consent'))
  assert.ok(result.needs_confirmation.includes('quiet_and_hidden_semantics'))
  assert.ok(result.needs_confirmation.includes('sleep_plan'))
  assert.ok(result.needs_confirmation.includes('movement_appropriate'))
  assert.ok(!result.needs_confirmation.includes('fluid_restriction'), 'water was off, so nobody is asked about it')
})

test('HE38: old runtime timers and the pending prompt are not backfilled', () => {
  const result = migrate(legacy(
    { eyeEnabled: true },
    { phase: 'prompt', promptKind: 'eye', eyeRemainingMs: 0, restRemainingMs: 12000, afterglow: 'x', afterglowMs: 1000, bedtimeDismissedKey: '2026-12-03', welcomed: true },
  ))
  const diagnostic = result.diagnostics.find((item) => item.code === 'LEGACY_RUNTIME_TIMERS_NOT_BACKFILLED')
  assert.ok(diagnostic)
  assert.ok(diagnostic.keys.includes('eyeRemainingMs'))
  // 迁移结果里没有任何计时余量、相位或旧提示：键名只出现在诊断里，值哪里都没有。
  const carried = JSON.stringify({ config: result.config, modes: result.modes, legacy: result.legacy, consent: result.consent, history: result.history })
  for (const forbidden of ['eyeRemainingMs', 'promptKind', 'afterglow', 'bedtimeDismissedKey', '12000']) {
    assert.equal(carried.includes(forbidden), false, `${forbidden} must not be carried into the migrated configuration`)
  }
})

test('HE38: every old interval, rest duration and carried field survives for a user who had everything on', () => {
  const result = migrate(legacy(
    { eyeEnabled: true, eyeIntervalMin: 45, restSec: 30, postponeMin: 10, standEnabled: true, standIntervalMin: 90, waterEnabled: true, waterIntervalMin: 120, bedtimeEnabled: false, bedtime: '22:30' },
    { quiet: false, hidden: false },
  ))
  assert.deepEqual(result.config.rules[R01].overrides, { interval: 45, goal_duration: 30 })
  assert.equal(result.config.rules[R02].overrides.interval, 90)
  assert.equal(result.config.rules[R04].overrides.interval, 120)
  assert.equal(result.legacy.bedtime_reminder.enabled, false)
  assert.equal(result.modes.pause, false)
  assert.deepEqual(result.needs_confirmation.filter((item) => ['fluid_restriction', 'work_window', 'movement_appropriate'].includes(item)).sort(), ['fluid_restriction', 'movement_appropriate', 'work_window'])
})

test('HE38: bad data degrades safely and valid items are kept', () => {
  const result = migrate(legacy(
    { eyeEnabled: 'yes', eyeIntervalMin: 'nope', restSec: 9999, standEnabled: true, standIntervalMin: -5, bedtime: '25:00', waterEnabled: true, waterIntervalMin: 'x' },
    { quiet: 'true', position: { x: NaN } },
  ))
  assert.equal(result.config.rules[R01].enabled, true, 'a non-boolean falls back to the old default (eye was on by default)')
  assert.equal(result.config.rules[R01].overrides.interval, 20)
  assert.equal(result.config.rules[R01].overrides.goal_duration, 20)
  assert.equal(result.config.rules[R02].enabled, true, 'the valid choice next to the bad one is kept')
  assert.equal(result.config.rules[R02].overrides.interval, 60)
  assert.equal(result.config.rules[R04].overrides.interval, 45)
  assert.equal(result.legacy.bedtime_reminder, null)
  assert.equal(result.modes.pause, false)
  assert.equal(result.legacy.carried.position, undefined)
  const codes = result.diagnostics.map((item) => item.code)
  for (const key of ['eyeEnabled', 'eyeIntervalMin', 'restSec', 'standIntervalMin', 'bedtime', 'waterIntervalMin']) {
    assert.ok(result.diagnostics.some((item) => item.code === 'LEGACY_VALUE_INVALID' && item.key === key), `diagnostic for ${key}`)
  }
  assert.ok(!JSON.stringify(result.diagnostics).includes('nope'), 'diagnostics name the key and the reason, but never echo the bad value')
  assert.ok(codes.every((code) => ['LEGACY_VALUE_INVALID'].includes(code)))
})

test('HE38: missing or garbage input never throws and yields defaults with nothing enabled', () => {
  for (const input of [null, undefined, 42, 'settings', [], {}, { settings: null, runtime: 7 }]) {
    const result = migrate(input)
    assert.equal(result.config.rules[R02].enabled, false)
    assert.equal(result.config.rules[R04].enabled, false)
    assert.equal(result.consent.work_proxy, false)
    assert.equal(result.modes.pause, false)
    assert.deepEqual(result.history, [])
  }
  assert.ok(migrate(null).diagnostics.some((item) => item.code === 'LEGACY_STATE_NOT_OBJECT'))
  assert.ok(migrate({}).diagnostics.some((item) => item.code === 'LEGACY_SETTINGS_MISSING'))
})

test('HE38: unknown keys are reported by name only; the output is directly usable by the engine', () => {
  const result = migrate(legacy({ medical_condition: 'x' }, { streak: 3, mouseLog: [] }))
  assert.deepEqual(result.dropped_keys, ['settings.medical_condition', 'runtime.streak', 'runtime.mouseLog'])
  assert.equal(JSON.stringify(result.diagnostics).includes('medical_condition'), false)
  assert.equal(JSON.stringify(result).includes('mouseLog['), false)

  // 迁移结果可以直接喂给 createState：保留的选择生效，但新能力没有偷偷打开。
  const h = createHarness({ config: result.config, begin: false })
  assert.equal(h.state.config.rules[R02].enabled, false)
  assert.equal(h.rejected.length, 0)
  const on = migrate(legacy({ standEnabled: true }))
  const engine = createHarness({ registry: prototypeRegistry(), config: on.config, begin: false })
  assert.equal(engine.state.config.rules[R02].enabled, true)
  // 旧用户没有确认适用性：引擎不会催他站起来。
  engine.send('SESSION_BEGIN', { device_state: 'ACTIVE_ESTIMATE', consent: { work_proxy: true }, zone: 'UTC' })
  engine.work(60 * 60000)
  const candidate = engine.candidate(R02)
  assert.ok(candidate)
  assert.equal(candidate.offer_eligible, false)
  assert.ok(candidate.suppress_reasons.includes('APPLICABILITY_UNCONFIRMED'))
  assert.equal(engine.candidate(R06), null)
})
