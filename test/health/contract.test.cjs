'use strict'
// HE02、HE03、HE09：隔离与兼容，以及非法输入的拒绝。
// 这些用例故意构造畸形事件，断言「状态一个字节都没变」。

const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('path')
const { createHarness, releaseRegistry, health, R01 } = require('./helpers.cjs')

const ROOT = path.join(__dirname, '..', '..')
const HEALTH_DIR = path.join(ROOT, 'src', 'health')

test('HE02: src/health is pure logic: no Electron, DOM, network, LLM, clock, randomness or environment', () => {
  const files = fs.readdirSync(HEALTH_DIR).filter((file) => file.endsWith('.cjs'))
  assert.ok(files.length >= 9)
  const forbidden = [
    [/require\(['"]electron['"]/, 'electron'], [/require\(['"]child_process['"]/, 'child_process'],
    [/require\(['"]fs['"]/, 'fs'], [/require\(['"]http/, 'http'], [/require\(['"]net['"]/, 'net'],
    [/\bdocument\./, 'DOM'], [/\bwindow\./, 'window'], [/\bfetch\(/, 'fetch'], [/XMLHttpRequest/, 'XHR'],
    [/Date\.now\(/, 'Date.now'], [/Math\.random/, 'Math.random'], [/process\.env/, 'process.env'],
    [/setTimeout\(/, 'setTimeout'], [/setInterval\(/, 'setInterval'],
  ]
  const strip = (text) => text.replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/^\s*\/\/.*$/gm, ' ')
  for (const file of files) {
    // 只看代码，不看注释（注释里会提到这些被禁的东西）。
    const text = strip(fs.readFileSync(path.join(HEALTH_DIR, file), 'utf8'))
    for (const [pattern, label] of forbidden) {
      assert.equal(pattern.test(text), false, `${file} must not use ${label}`)
    }
    // 只允许引用 Node 内置的 node:crypto 与本目录的相对模块。
    for (const match of text.matchAll(/require\(([^)]+)\)/g)) {
      assert.ok(/^['"]\.\/[a-z]+\.cjs['"]$/.test(match[1]) || match[1] === "'node:crypto'", `${file}: unexpected require ${match[1]}`)
    }
  }
  // 数据文件只有两份 JSON，不夹带任何可执行内容。
  assert.deepEqual(fs.readdirSync(path.join(HEALTH_DIR, 'data')).sort(), ['evidence.json', 'rules.json'])
})

test('HE02: string literals under src/health stay ASCII so the desk pet font subset test is unaffected', () => {
  // 与 tools/build-font.cjs 同一套扫描方式：字符串字面量里的非 ASCII 字符会被收进字体子集。
  const LITERAL = /'(?:[^'\\\n]|\\.)*'|"(?:[^"\\\n]|\\.)*"|`(?:[^`\\]|\\.)*`/g
  const strip = (text) => text.replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/^\s*\/\/.*$/gm, ' ')
  for (const file of fs.readdirSync(HEALTH_DIR).filter((name) => name.endsWith('.cjs'))) {
    const text = strip(fs.readFileSync(path.join(HEALTH_DIR, file), 'utf8'))
    const nonAscii = [...new Set((text.match(LITERAL) || []).join('').match(/[^\x00-\x7f]/g) || [])]
    assert.deepEqual(nonAscii, [], `${file} has non-ASCII characters inside string literals`)
  }
})

test('HE03: the desk pet runtime entry, the old scheduler and the old tests are untouched', () => {
  const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'))
  assert.equal(pkg.main, 'electron/main.cjs', 'the Electron entry is unchanged')
  for (const file of ['electron/main.cjs', 'electron/preload.cjs', 'src/scheduler.cjs', 'src/pet.js', 'src/panel.js', 'src/settings.js']) {
    const text = fs.readFileSync(path.join(ROOT, file), 'utf8')
    assert.equal(/src\/health/.test(text), false, `${file} does not reference the health engine`)
  }
  for (const file of ['test/scheduler.test.cjs', 'test/figure.test.cjs', 'test/bubble-font.test.cjs']) {
    assert.ok(fs.existsSync(path.join(ROOT, file)), `${file} still exists`)
  }
  // npm test 仍然跑原来的三个文件（经 test:legacy），原有覆盖一个不少；新引擎的测试另有一条脚本。
  for (const file of ['test/scheduler.test.cjs', 'test/figure.test.cjs', 'test/bubble-font.test.cjs']) {
    assert.ok(pkg.scripts['test:legacy'].includes(file), `npm run test:legacy still runs ${file}`)
    assert.ok(!pkg.scripts['test:health'].includes(file), 'the legacy files are not moved into the health script')
  }
  assert.ok(pkg.scripts.test.includes('test:legacy') && pkg.scripts.test.includes('test:health'))
  assert.match(pkg.scripts['test:health'] || '', /node --test/)
})

test('HE09: malformed events are rejected and never change the state', () => {
  const h = createHarness({ rules: [R01] })
  h.work(60000)
  const snapshot = JSON.stringify(h.state)
  const base = () => ({
    schema_version: 1, id: `synthetic-bad-${Math.floor(h.state.sequence * 1000 + Math.abs(h.rejected.length))}`, session_id: h.state.session_id,
    sequence: h.state.sequence + 1, kind: 'WORK_INTERVAL', wall_utc: h.clock.now().wall_utc, monotonic_ms: h.clock.monotonicMs + 60000,
    source: 'synthetic', quality: 'inferred', payload: { from_ms: h.clock.monotonicMs, to_ms: h.clock.monotonicMs + 60000, device_state: 'ACTIVE_ESTIMATE', work_window: true },
  })
  const bad = []
  let n = 0
  const expectReject = (mutate, code) => {
    n += 1
    const event = base()
    event.id = `synthetic-bad-${n}`
    mutate(event)
    const result = health.reduce(h.state, event, h.registry, { calendarResolver: h.resolver })
    assert.equal(result.accepted, false, `case ${n} (${code}) must be rejected`)
    assert.equal(result.diagnostics[0].code, code, `case ${n}`)
    assert.equal(result.state, h.state, 'a rejected event returns the very same state object')
    bad.push(code)
  }
  expectReject((e) => { e.schema_version = 2 }, 'UNSUPPORTED_SCHEMA_VERSION')
  expectReject((e) => { e.id = '' }, 'BAD_EVENT_ID')
  expectReject((e) => { e.sequence = 1.5 }, 'BAD_SEQUENCE')
  expectReject((e) => { e.sequence = 0 }, 'BAD_SEQUENCE')
  expectReject((e) => { e.kind = 'KEYSTROKE' }, 'UNKNOWN_EVENT_KIND')
  expectReject((e) => { e.source = 'browser_extension' }, 'UNKNOWN_SOURCE')
  expectReject((e) => { e.quality = 'certain' }, 'UNKNOWN_QUALITY')
  expectReject((e) => { e.wall_utc = '2026-12-04T01:00:00' }, 'BAD_WALL_UTC') // 没有时区标记的墙钟
  expectReject((e) => { e.wall_utc = '2026-12-04T01:00:00+08:00' }, 'BAD_WALL_UTC') // 只接受 UTC
  expectReject((e) => { e.monotonic_ms = NaN }, 'BAD_MONOTONIC')
  expectReject((e) => { e.monotonic_ms = Infinity }, 'BAD_MONOTONIC')
  expectReject((e) => { e.monotonic_ms = -1 }, 'BAD_MONOTONIC')
  expectReject((e) => { e.session_id = 'someone-else' }, 'SESSION_MISMATCH')
  expectReject((e) => { e.payload.to_ms = NaN }, 'BAD_INTERVAL')
  expectReject((e) => { e.payload.from_ms = -5; e.payload.to_ms = 10 }, 'BAD_INTERVAL')
  expectReject((e) => { e.payload.to_ms = Infinity }, 'BAD_INTERVAL')
  expectReject((e) => { e.payload.from_ms = 10; e.payload.to_ms = 10 }, 'BAD_INTERVAL')
  expectReject((e) => { e.payload.window_title = 'salary.xlsx' }, 'UNKNOWN_PAYLOAD_KEY')
  expectReject((e) => { e.payload.keystrokes = 'a' }, 'UNKNOWN_PAYLOAD_KEY')
  expectReject((e) => { e.payload = null }, 'BAD_PAYLOAD')
  expectReject((e) => { e.kind = 'WORK_INTERVAL'; e.source = 'scheduler' }, 'SOURCE_NOT_ALLOWED_FOR_KIND')
  expectReject((e) => { e.kind = 'DEVICE_STATE_CHANGED'; e.payload = { device_state: 'STARING_AT_SCREEN' } }, 'BAD_DEVICE_STATE')
  expectReject((e) => { e.kind = 'ACTION_REPORTED'; e.payload = { action_id: 'x', action_kind: 'blink_detection', attributes: {} } }, 'UNKNOWN_ACTION_KIND')
  expectReject((e) => { e.kind = 'ACTION_REPORTED'; e.payload = { action_id: 'x', action_kind: 'drink', attributes: { volume_ml: -1 } } }, 'BAD_ATTRIBUTE_VALUE')
  expectReject((e) => { e.kind = 'ACTION_REPORTED'; e.payload = { action_id: 'x', action_kind: 'drink', attributes: { volume_ml: '200' } } }, 'BAD_ATTRIBUTE_VALUE')
  expectReject((e) => { e.kind = 'ACTION_REPORTED'; e.payload = { action_id: 'x', action_kind: 'drink', attributes: { intake_basis: 'tap_water' } } }, 'BAD_ATTRIBUTE_VALUE')
  expectReject((e) => { e.kind = 'ACTION_REPORTED'; e.payload = { action_id: 'x', action_kind: 'look_away', attributes: { duration_ms: -20 } } }, 'BAD_ATTRIBUTE_VALUE')
  expectReject((e) => { e.kind = 'ACTION_REPORTED'; e.payload = { action_id: 'x', action_kind: 'look_away', attributes: { diagnosis: 'dry_eye' } } }, 'UNKNOWN_ATTRIBUTE')
  expectReject((e) => { e.kind = 'ACTION_REPORTED'; e.payload = { action_id: '', action_kind: 'look_away', attributes: {} } }, 'BAD_ACTION_ID')
  expectReject((e) => { e.kind = 'USER_MODE_CHANGED'; e.payload = { mode: 'do_not_disturb', enabled: true } }, 'BAD_USER_MODE')
  expectReject((e) => { e.kind = 'USER_MODE_CHANGED'; e.payload = { mode: 'focus', enabled: 'yes' } }, 'BAD_MODE_FLAG')
  expectReject((e) => { e.kind = 'HISTORY_DELETED'; e.payload = { scope: 'yesterday' } }, 'BAD_SCOPE')
  expectReject((e) => { e.kind = 'SNOOZED'; e.payload = { intervention_id: 'iv', duration_ms: -5 } }, 'BAD_DURATION')
  expectReject((e) => { e.kind = 'TIMER_STARTED'; e.payload = { intervention_id: 'iv', timer_id: 't', duration_ms: 0 } }, 'BAD_DURATION')
  expectReject((e) => { e.kind = 'SKIPPED'; e.payload = { intervention_id: 'iv', scope: 'forever' } }, 'BAD_SCOPE')
  expectReject((e) => { e.kind = 'CONSENT_CHANGED'; e.payload = { work_proxy: 'true' } }, 'BAD_CONSENT')
  expectReject((e) => { e.kind = 'CONSENT_CHANGED'; e.payload = { work_proxy: true, camera: true } }, 'UNKNOWN_PAYLOAD_KEY')
  expectReject((e) => { e.kind = 'SETTINGS_CHANGED'; e.payload = { rules: { 'R99.NOPE': { enabled: true } } } }, 'BAD_RULE_SETTINGS')
  expectReject((e) => { e.kind = 'SETTINGS_CHANGED'; e.payload = { rules: { [R01]: { enabled: 'yes' } } } }, 'BAD_RULE_SETTINGS')
  expectReject((e) => { e.kind = 'SETTINGS_CHANGED'; e.payload = { rules: { [R01]: { enabled: true, interval: 5 } } } }, 'BAD_RULE_SETTINGS')
  expectReject((e) => { e.kind = 'SETTINGS_CHANGED'; e.payload = { applicability: { pregnant: true } } }, 'BAD_APPLICABILITY')
  expectReject((e) => { e.kind = 'SETTINGS_CHANGED'; e.payload = { sleep_plan: { plan_id: 'p', local_time: '25:00', zone: 'UTC' } } }, 'BAD_SLEEP_PLAN')
  expectReject((e) => { e.kind = 'SETTINGS_CHANGED'; e.payload = { sleep_plan: { plan_id: 'p', local_time: '23:00', zone: 'Mars/Olympus!!' } } }, 'BAD_ZONE')
  expectReject((e) => { e.kind = 'SESSION_BEGIN'; e.payload = { device_state: 'ACTIVE_ESTIMATE', consent: { work_proxy: true }, zone: 'UTC' } }, 'SESSION_ALREADY_BEGUN')
  assert.equal(JSON.stringify(h.state), snapshot, 'none of the malformed events changed a byte')
})

test('HE09: an os_signal can never confirm drinking, looking away or walking', () => {
  const h = createHarness({ rules: [R01] })
  const before = JSON.stringify(h.state)
  const event = {
    schema_version: 1, id: 'synthetic-sensor-action', session_id: h.state.session_id, sequence: h.state.sequence + 1,
    kind: 'ACTION_REPORTED', wall_utc: h.clock.now().wall_utc, monotonic_ms: h.clock.monotonicMs,
    source: 'os_signal', quality: 'observed', payload: { action_id: 'auto-1', action_kind: 'walking', attributes: { duration_ms: 300000 } },
  }
  const result = health.reduce(h.state, event, h.registry, { calendarResolver: h.resolver })
  assert.equal(result.accepted, false)
  assert.equal(result.diagnostics[0].code, 'SOURCE_NOT_ALLOWED_FOR_KIND')
  assert.equal(JSON.stringify(h.state), before)
})

test('HE09: in release mode a synthetic event is refused, in prototype mode it is stamped as such', () => {
  const release = createHarness({ registry: releaseRegistry(), begin: false })
  const event = {
    schema_version: 1, id: 'synthetic-leak', session_id: release.state.session_id, sequence: 1,
    kind: 'SESSION_BEGIN', wall_utc: release.clock.now().wall_utc, monotonic_ms: 0, source: 'synthetic', quality: 'inferred',
    payload: { device_state: 'ACTIVE_ESTIMATE', consent: { work_proxy: true }, zone: 'UTC' },
  }
  const result = health.reduce(release.state, event, release.registry, {})
  assert.equal(result.accepted, false)
  assert.equal(result.diagnostics[0].code, 'SYNTHETIC_SOURCE_NOT_ALLOWED')
  assert.equal(release.registry.synthetic, false)
  assert.equal(createHarness().registry.synthetic, true)
})

test('HE09: reduce does not mutate its input and returns a new state object on success', () => {
  const h = createHarness({ rules: [R01] })
  const frozen = structuredClone(h.state)
  Object.freeze(frozen)
  Object.freeze(frozen.context)
  const event = {
    schema_version: 1, id: 'synthetic-frozen', session_id: frozen.session_id, sequence: frozen.sequence + 1,
    kind: 'USER_MODE_CHANGED', wall_utc: h.clock.now().wall_utc, monotonic_ms: 1,
    source: 'synthetic', quality: 'inferred', payload: { mode: 'quiet', enabled: true },
  }
  const result = health.reduce(frozen, event, h.registry, {})
  assert.equal(result.accepted, true)
  assert.equal(result.state.context.modes.quiet, true)
  assert.equal(frozen.context.modes.quiet, false, 'the input state is left untouched')
  assert.notEqual(result.state, frozen)
})
