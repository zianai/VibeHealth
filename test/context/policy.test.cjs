'use strict'
// CE05 config validation.

const test = require('node:test')
const assert = require('node:assert/strict')
const { validateConfig, DEFAULTS } = require('../../src/context/index.cjs')

test('CE05: defaults are centralized and positive', () => {
  const ok = validateConfig()
  assert.equal(ok.ok, true)
  assert.equal(ok.config.poll_ms, 5000)
  assert.equal(ok.config.inactivity_threshold_sec, 300)
  assert.equal(ok.config.max_interval_ms, 15000)
  assert.equal(ok.config.manual_work_ttl_ms, 600000)
  assert.equal(ok.config.task_hint_ttl_ms, 120000)
  assert.deepEqual(ok.config.focus_presets_minutes, [25, 50])
  assert.equal(DEFAULTS.max_interval_ms, 15000)
})

test('CE05: rejects NaN, negative, unknown keys and inconsistent thresholds', () => {
  assert.equal(validateConfig({ poll_ms: NaN }).ok, false)
  assert.equal(validateConfig({ poll_ms: -1 }).ok, false)
  assert.equal(validateConfig({ poll_ms: 0 }).ok, false)
  assert.equal(validateConfig({ max_interval_ms: 60001 }).ok, false)
  assert.equal(validateConfig({ poll_ms: 20000, max_interval_ms: 15000 }).ok, false)
  assert.equal(validateConfig({ mystery: 1 }).ok, false)
  assert.equal(validateConfig('fast').ok, false)
  assert.equal(validateConfig({ inactivity_threshold_sec: 1.5 }).ok, false)
})
