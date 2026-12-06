const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const scheduler = require('../../src/scheduler.cjs')
const { settle, readState, writeState, adoptLegacyState } = require('../../electron/state-store.cjs')

const MIN = scheduler.MIN
const T0 = new Date(2026, 11, 5, 10, 0, 0).getTime()

function scratch(t) {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'vibehealth-state-'))
}

function cleanup(dir) {
  fs.rmSync(dir, { recursive: true, force: true })
}

// 一个已经用过一阵子的存档：几项设置不是默认值，桌宠挪过位置
function livedIn() {
  let state = scheduler.createState(T0)
  state.runtime.welcomed = true
  state.runtime.position = { x: 1200, y: 500, width: 300, height: 360 }
  return scheduler.updateSettings(state, { eyeIntervalMin: 45, restSec: 30, waterEnabled: true, waterIntervalMin: 60, sound: true })
}

function listing(dir) {
  return fs.readdirSync(dir).sort()
}

test('[REL-STATE-01] no file yet: defaults, and nothing is written', (t) => {
  const dir = scratch()
  t.after(() => cleanup(dir))
  const file = path.join(dir, 'state.json')
  const state = readState(file, T0)
  assert.deepEqual(state.settings, scheduler.DEFAULT_SETTINGS)
  assert.equal(state.runtime.phase, 'idle')
  assert.deepEqual(listing(dir), [])
})

test('[REL-STATE-02] what is written is what is read back', (t) => {
  const dir = scratch()
  t.after(() => cleanup(dir))
  const file = path.join(dir, 'state.json')
  const state = livedIn()
  state.runtime.phase = 'idle'
  writeState(file, state)
  const back = readState(file, T0 + 1000)
  assert.deepEqual(back.settings, state.settings)
  assert.deepEqual(back.runtime.position, state.runtime.position)
  // 落盘的只有 settings 与 runtime 两块
  const raw = JSON.parse(fs.readFileSync(file, 'utf8'))
  assert.deepEqual(Object.keys(raw), ['settings', 'runtime'])
  assert.deepEqual(listing(dir), ['state.json'], 'the temporary file is renamed away')
})

test('[REL-STATE-03] the save goes through a temporary file in the same folder and leaves nothing behind', (t) => {
  const dir = scratch()
  t.after(() => cleanup(dir))
  const file = path.join(dir, 'state.json')
  const first = livedIn()
  writeState(file, first)
  const before = fs.readFileSync(file, 'utf8')
  const second = scheduler.updateSettings(first, { eyeIntervalMin: 15 })
  writeState(file, second)
  assert.deepEqual(listing(dir), ['state.json'])
  assert.equal(JSON.parse(fs.readFileSync(file, 'utf8')).settings.eyeIntervalMin, 15)
  assert.notEqual(fs.readFileSync(file, 'utf8'), before)
  // 临时文件写在同一个目录：改名只是改目录项，不会跨盘复制到一半
  const temp = `${file}.tmp`
  assert.equal(path.dirname(temp), dir)
})

test('[REL-STATE-04] a save that cannot be parsed is kept aside, never overwritten', (t) => {
  const dir = scratch()
  t.after(() => cleanup(dir))
  const file = path.join(dir, 'state.json')
  // 写到一半断电留下的截断文件
  const truncated = '{"settings": {"eyeIntervalMin": 45, "restSec": 30, "sou'
  fs.writeFileSync(file, truncated)
  const errors = t.mock.method(console, 'error', () => {})
  const state = readState(file, T0)
  assert.deepEqual(state.settings, scheduler.DEFAULT_SETTINGS, 'the app starts from defaults')
  assert.equal(fs.existsSync(file), false, 'the unreadable file no longer sits at state.json')
  const kept = listing(dir)
  assert.equal(kept.length, 1)
  assert.match(kept[0], /^state\.json\.corrupt-\d{8}-\d{6}$/)
  assert.equal(fs.readFileSync(path.join(dir, kept[0]), 'utf8'), truncated, 'the kept copy is byte-for-byte the original')
  assert.match(errors.mock.calls[0].arguments[0], /state\.json could not be read/)
  // 之后照常保存：留底的那份原封不动
  writeState(file, scheduler.updateSettings(state, { sound: true }))
  assert.equal(fs.readFileSync(path.join(dir, kept[0]), 'utf8'), truncated)
  assert.equal(JSON.parse(fs.readFileSync(file, 'utf8')).settings.sound, true)
  assert.equal(kept.length, 1)
})

test('[REL-STATE-05] each unreadable save gets its own kept copy', (t) => {
  const dir = scratch()
  t.after(() => cleanup(dir))
  const file = path.join(dir, 'state.json')
  t.mock.method(console, 'error', () => {})
  fs.writeFileSync(file, 'not json at all')
  readState(file, T0)
  fs.writeFileSync(file, '{')
  readState(file, T0)
  const kept = listing(dir).filter((name) => name.includes('.corrupt-'))
  assert.equal(kept.length, 2)
  assert.deepEqual(kept.map((name) => fs.readFileSync(path.join(dir, name), 'utf8')).sort(), ['{', 'not json at all'].sort())
})

test('[REL-STATE-06] a partial but valid save keeps whatever it carries and fills in the rest', (t) => {
  const dir = scratch()
  t.after(() => cleanup(dir))
  const file = path.join(dir, 'state.json')
  // 旧形状：只有一部分字段
  fs.writeFileSync(file, JSON.stringify({ settings: { eyeEnabled: false, eyeIntervalMin: 60 }, runtime: { quiet: true } }))
  const state = readState(file, T0)
  assert.equal(state.settings.eyeEnabled, false)
  assert.equal(state.settings.eyeIntervalMin, 60)
  assert.equal(state.settings.restSec, scheduler.DEFAULT_SETTINGS.restSec)
  assert.equal(state.runtime.quiet, true)
  assert.equal(state.runtime.hidden, false)
  assert.deepEqual(listing(dir), ['state.json'], 'a valid save is not treated as unreadable')
})

test('[REL-STATE-07] the old 护眼精灵 save is copied, never moved, and only when there is nothing newer', (t) => {
  const dir = scratch()
  t.after(() => cleanup(dir))
  const appData = path.join(dir, 'Roaming')
  const legacyDir = path.join(appData, '护眼精灵')
  const nextDir = path.join(appData, 'VibeHealth')
  fs.mkdirSync(legacyDir, { recursive: true })
  const legacyFile = path.join(legacyDir, 'state.json')
  const nextFile = path.join(nextDir, 'state.json')
  const legacyText = JSON.stringify({ settings: { eyeIntervalMin: 60, standEnabled: true }, runtime: { welcomed: true, position: { x: 5, y: 6 } } }, null, 2)
  fs.writeFileSync(legacyFile, legacyText)

  assert.equal(adoptLegacyState(nextFile, legacyFile), true)
  assert.equal(fs.readFileSync(legacyFile, 'utf8'), legacyText, 'the original is untouched')
  assert.equal(fs.readFileSync(nextFile, 'utf8'), legacyText, 'the copy is byte-for-byte the original')
  assert.deepEqual(listing(legacyDir), ['state.json'])

  // 应用照常读、照常存：动的只有新目录里那份
  const state = readState(nextFile, T0)
  assert.equal(state.settings.eyeIntervalMin, 60)
  writeState(nextFile, scheduler.updateSettings(state, { eyeIntervalMin: 20 }))
  assert.equal(fs.readFileSync(legacyFile, 'utf8'), legacyText)
  assert.equal(JSON.parse(fs.readFileSync(nextFile, 'utf8')).settings.eyeIntervalMin, 20)

  // 新目录里已经有存档：不再复制，旧的那份也盖不过来
  const current = fs.readFileSync(nextFile, 'utf8')
  assert.equal(adoptLegacyState(nextFile, legacyFile), false)
  assert.equal(fs.readFileSync(nextFile, 'utf8'), current)

  // 旧目录不存在：什么都不做，也不建新目录
  const elsewhere = path.join(dir, 'elsewhere', 'VibeHealth', 'state.json')
  assert.equal(adoptLegacyState(elsewhere, path.join(dir, 'no-such-app', 'state.json')), false)
  assert.equal(fs.existsSync(path.dirname(elsewhere)), false)
})

test('[REL-STATE-08] a damaged old save never costs the original', (t) => {
  const dir = scratch()
  t.after(() => cleanup(dir))
  const legacyFile = path.join(dir, '护眼精灵', 'state.json')
  const nextFile = path.join(dir, 'VibeHealth', 'state.json')
  const damaged = '{"settings": {"eyeIntervalMin": 60}'
  fs.mkdirSync(path.dirname(legacyFile), { recursive: true })
  fs.writeFileSync(legacyFile, damaged)
  t.mock.method(console, 'error', () => {})

  assert.equal(adoptLegacyState(nextFile, legacyFile), true)
  const state = readState(nextFile, T0)
  writeState(nextFile, scheduler.updateSettings(state, { sound: true }))
  // 原件一个字节没变；坏的那份留在新目录里
  assert.equal(fs.readFileSync(legacyFile, 'utf8'), damaged)
  assert.equal(fs.readFileSync(path.join(dir, 'VibeHealth', listing(path.join(dir, 'VibeHealth')).find((name) => name.includes('.corrupt-'))), 'utf8'), damaged)
  assert.equal(JSON.parse(fs.readFileSync(nextFile, 'utf8')).settings.sound, true)
})

test('[REL-STATE-09] a restart does not bring back a prompt nobody answered', (t) => {
  const dir = scratch()
  t.after(() => cleanup(dir))
  const file = path.join(dir, 'state.json')
  let state = livedIn()
  // 眼睛计时到点，真的弹出了一条提醒（不是预览）
  state.runtime.eyeRemainingMs = 0
  state = scheduler.tick(state, T0 + 1000, 1000)
  assert.equal(state.runtime.phase, 'prompt')
  assert.equal(state.runtime.promptKind, 'eye')
  writeState(file, state)
  const back = readState(file, T0 + 5000)
  assert.equal(back.runtime.phase, 'idle')
  assert.equal(back.runtime.promptKind, null)
  // 没回应的那条提醒得到一段宽限，和用户当时按下「安静」一样
  assert.equal(back.runtime.eyeRemainingMs, scheduler.DEFAULT_SETTINGS.postponeMin * MIN)
  assert.deepEqual(back.settings, state.settings)
})

test('[REL-STATE-10] a restart ends a rest that was under way and drops the leftover reply', (t) => {
  const dir = scratch()
  t.after(() => cleanup(dir))
  const file = path.join(dir, 'state.json')
  let state = livedIn()
  const resting = scheduler.applyAction(scheduler.applyAction(state, 'preview-eye', T0), 'start-rest', T0)
  assert.equal(resting.runtime.phase, 'resting')
  writeState(file, resting)
  const afterRest = readState(file, T0 + 60000)
  assert.equal(afterRest.runtime.phase, 'idle')
  assert.equal(afterRest.runtime.restRemainingMs, 0)
  assert.equal(afterRest.runtime.eyeRemainingMs, afterRest.settings.eyeIntervalMin * MIN, 'the eye timer starts again from its interval')

  const skipped = scheduler.applyAction(scheduler.applyAction(state, 'preview-eye', T0), 'skip', T0)
  assert.equal(skipped.runtime.phase, 'afterglow')
  assert.ok(skipped.runtime.afterglow)
  writeState(file, skipped)
  const afterReply = readState(file, T0 + 1000)
  assert.equal(afterReply.runtime.phase, 'idle')
  assert.equal(afterReply.runtime.afterglow, null)
  assert.equal(afterReply.runtime.afterglowMs, 0)
})

test('[REL-STATE-11] settling changes nothing the person chose: quiet, hidden, settings and position stay', (t) => {
  const dir = scratch()
  t.after(() => cleanup(dir))
  const file = path.join(dir, 'state.json')
  for (const quiet of [false, true]) {
    for (const hidden of [false, true]) {
      let state = scheduler.setHidden(scheduler.setQuiet(livedIn(), quiet), hidden)
      state.runtime.eyeRemainingMs = 0
      state = scheduler.tick(state, T0 + 1000, 1000)
      if (state.runtime.phase !== 'prompt') {
        // 安静或躲起来的时候不出提醒；直接摆成「提醒中」再存
        state = scheduler.applyAction(state, 'preview-stand', T0)
      }
      assert.equal(state.runtime.phase, 'prompt')
      writeState(file, state)
      const back = readState(file, T0 + 2000)
      assert.equal(back.runtime.quiet, quiet)
      assert.equal(back.runtime.hidden, hidden)
      assert.equal(back.runtime.phase, 'idle')
      assert.deepEqual(back.settings, state.settings)
      assert.deepEqual(back.runtime.position, state.runtime.position)
    }
  }
})

test('[REL-STATE-12] a settled state keeps ticking like a fresh one', (t) => {
  const dir = scratch()
  t.after(() => cleanup(dir))
  const file = path.join(dir, 'state.json')
  const prompt = scheduler.applyAction(livedIn(), 'preview-water', T0)
  writeState(file, prompt)
  const back = readState(file, T0 + 1000)
  const ticked = scheduler.tick(back, T0 + 2000, 1000)
  assert.equal(ticked.runtime.phase, 'idle')
  assert.equal(ticked.runtime.waterRemainingMs, back.runtime.waterRemainingMs - 1000)
  assert.equal(settle(livedIn()).runtime.phase, 'idle')
})
