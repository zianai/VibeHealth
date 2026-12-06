const test = require('node:test')
const assert = require('node:assert/strict')
const scheduler = require('../../src/scheduler.cjs')
const { SETTING_KEYS, BOOL_KEYS, INT_KEYS, validateSettingsPatch } = require('../../app/settings-policy.cjs')

const defaults = scheduler.DEFAULT_SETTINGS

test('[UI24] the allowlist names exactly the settings the legacy scheduler supports', () => {
  assert.deepEqual([...SETTING_KEYS].sort(), Object.keys(defaults).sort())
  assert.deepEqual([...BOOL_KEYS].sort(), Object.keys(defaults).filter((key) => typeof defaults[key] === 'boolean').sort())
  assert.deepEqual(Object.keys(INT_KEYS).sort(), Object.keys(defaults).filter((key) => typeof defaults[key] === 'number').sort())
})

test('[UI12] the current defaults pass validation unchanged', () => {
  const result = validateSettingsPatch(defaults)
  assert.equal(result.ok, true)
  assert.deepEqual(result.patch, defaults)
})

test('[UI12][UI13] every accepted patch produces exactly the same settings as scheduler.updateSettings', () => {
  const base = scheduler.createState(0)
  base.runtime.welcomed = true
  const patches = [
    {},
    { eyeEnabled: false },
    { eyeEnabled: true, eyeIntervalMin: 5 },
    { eyeIntervalMin: 120 },
    { restSec: 5 },
    { restSec: 180 },
    { postponeMin: 1 },
    { postponeMin: 60 },
    { standEnabled: true, standIntervalMin: 10 },
    { standIntervalMin: 240 },
    { waterEnabled: true, waterIntervalMin: 240 },
    { bedtimeEnabled: false },
    { bedtime: '00:00' },
    { bedtime: '23:59' },
    { sound: true },
    { openAtLogin: true },
  ]
  for (const patch of patches) {
    const result = validateSettingsPatch(patch)
    assert.equal(result.ok, true, JSON.stringify(patch))
    assert.deepEqual(scheduler.updateSettings(base, result.patch).settings, { ...defaults, ...patch })
  }
})

test('[UI24] keys outside the allowlist reject the whole patch instead of being dropped silently', () => {
  for (const key of ['position', 'quiet', 'hidden', 'actual_sitting_ms', 'history', 'consent', 'constructor', '__proto__', 'rules']) {
    const result = validateSettingsPatch({ [key]: 1, sound: true })
    assert.equal(result.ok, false, key)
    assert.equal(result.key, key)
    assert.equal('patch' in result, false)
  }
  const inherited = validateSettingsPatch(JSON.parse('{"__proto__": {"eyeEnabled": false}}'))
  assert.equal(inherited.ok, false)
})

test('[UI24] values of the wrong type or outside the legacy range are rejected with the key named', () => {
  const bad = [
    { eyeEnabled: 'yes' }, { eyeEnabled: 1 }, { eyeEnabled: null },
    { eyeIntervalMin: 4 }, { eyeIntervalMin: 121 }, { eyeIntervalMin: 20.5 }, { eyeIntervalMin: '20' }, { eyeIntervalMin: NaN },
    { restSec: 4 }, { restSec: 181 }, { restSec: Infinity },
    { postponeMin: 0 }, { postponeMin: 61 },
    { standIntervalMin: 9 }, { standIntervalMin: 241 },
    { waterIntervalMin: 9 }, { waterIntervalMin: 241 },
    { bedtime: '24:00' }, { bedtime: '23:60' }, { bedtime: '9:00' }, { bedtime: 2300 }, { bedtime: '' },
    { sound: 'true' }, { openAtLogin: 0 },
  ]
  for (const patch of bad) {
    const result = validateSettingsPatch(patch)
    assert.equal(result.ok, false, JSON.stringify(patch))
    assert.equal(result.key, Object.keys(patch)[0])
    assert.ok(result.error.includes(result.key))
  }
})

test('[UI24] a patch that is not a plain object is rejected', () => {
  for (const patch of [undefined, null, 'sound', 1, true, [], [{ sound: true }], () => {}]) {
    assert.equal(validateSettingsPatch(patch).ok, false, String(patch))
  }
})

test('[UI24] a rejected patch leaves the settings it was mixed with unapplied', () => {
  // 界面收到 ok:false 就不会去调用调度器；这里确认通过的结果里只有校验过的键
  const result = validateSettingsPatch({ sound: true, eyeIntervalMin: 500 })
  assert.equal(result.ok, false)
  assert.equal('patch' in result, false)
})
