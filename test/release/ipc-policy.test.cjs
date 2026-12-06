const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const { CHANNELS, PUSH_CHANNELS, REMINDER_ACTIONS, checkCall } = require('../../electron/ipc-policy.cjs')
const { CHANNELS: APP_CHANNELS, PUSH_CHANNELS: APP_PUSH } = require('../../app/ipc-policy.cjs')
const scheduler = require('../../src/scheduler.cjs')

const ROLES = ['main', 'panel', 'pet', 'settings', 'other']
const read = (file) => fs.readFileSync(path.join(__dirname, '../..', file), 'utf8')
const senders = (rule) => (Array.isArray(rule.sender) ? rule.sender : [rule.sender])

test('[REL-IPC-01] every invoke channel the main process registers is in exactly one policy table', () => {
  const source = read('electron/main.cjs')
  // 两张处理器表的键在源码里各占一行：两个空格缩进、带引号的通道名、冒号、一个箭头函数
  const handlers = [...source.matchAll(/^  '([a-z][A-Za-z:-]+)': \(/gm)].map((match) => match[1])
  const tabled = [...Object.keys(CHANNELS), ...Object.keys(APP_CHANNELS)]
  assert.deepEqual([...handlers].sort(), [...tabled].sort())
  assert.equal(new Set(tabled).size, tabled.length, 'a channel is listed in both tables')
  // 处理器只经这一句注册；没有哪条通道绕过两张表直接 ipcMain.handle
  assert.deepEqual([...source.matchAll(/ipcMain\.handle\(\s*'([^']+)'/g)], [], 'a channel is registered without going through the policy tables')
  assert.match(source, /ipcMain\.handle\(channel, handler\)/)
})

test('[REL-IPC-02] the two tables do not overlap, and every rule is frozen', () => {
  for (const channel of Object.keys(CHANNELS)) assert.equal(Object.hasOwn(APP_CHANNELS, channel), false, channel)
  for (const rule of Object.values(CHANNELS)) assert.ok(Object.isFrozen(rule))
})

test('[REL-IPC-03] everything the renderers can reach over IPC is governed', () => {
  // preload.cjs 暴露给桌宠、快速面板与旧设置窗口：它的通道分在两张表里（导航那一条在主窗口的表里）
  const channelsIn = (file) => [...read(file).matchAll(/ipcRenderer\.(?:invoke|send|on)\(\s*'([^']+)'/g)].map((match) => match[1])
  for (const channel of channelsIn('electron/preload.cjs')) {
    const governed = Object.hasOwn(CHANNELS, channel) || Object.hasOwn(APP_CHANNELS, channel)
      || PUSH_CHANNELS.includes(channel) || ['pointer-held', 'pet:layout'].includes(channel)
    assert.ok(governed, `preload.cjs reaches ${channel}, which no table covers`)
  }
  for (const channel of channelsIn('electron/app-preload.cjs')) {
    assert.ok(Object.hasOwn(APP_CHANNELS, channel) || APP_PUSH.includes(channel), `app-preload.cjs reaches ${channel}, which no table covers`)
  }
  // 只收不回的两个通道，主进程自己按窗口身份核对发送方
  const source = read('electron/main.cjs')
  assert.deepEqual([...source.matchAll(/ipcMain\.on\(\s*'([^']+)'/g)].map((match) => match[1]).sort(), ['pet:layout', 'pointer-held'])
  assert.equal([...source.matchAll(/win !== petWin/g)].length, 2, 'both push channels check the sender against the pet window')
})

test('[REL-IPC-04] each channel lets in only its own windows and names the window it refused', () => {
  for (const [channel, rule] of Object.entries(CHANNELS)) {
    const allowed = senders(rule)
    const payload = samplePayload(channel)
    for (const role of allowed) assert.equal(checkCall(channel, role, payload).ok, true, `${channel} from ${role}`)
    for (const role of ROLES.filter((role) => !allowed.includes(role))) {
      const result = checkCall(channel, role, payload)
      assert.equal(result.ok, false, `${channel} from ${role}`)
      assert.match(result.error, new RegExp(`^${channel.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')} 不接受来自 ${role} 的调用$`))
      assert.equal('value' in result, false)
    }
  }
})

function samplePayload(channel) {
  if (channel === 'reminder:action') return 'skip'
  if (channel === 'quiet:set' || channel === 'pet:hidden') return true
  if (channel === 'window:setPos') return { x: 10, y: 20 }
  if (channel === 'settings:update') return { sound: true }
  return undefined
}

test('[REL-IPC-05] the privileged channels stay with one window each', () => {
  assert.deepEqual(senders(CHANNELS['app:quit']), ['panel'])
  assert.deepEqual(senders(CHANNELS['settings:update']), ['settings'])
  assert.deepEqual(senders(CHANNELS['panel:open']), ['pet'])
  for (const channel of ['window:bounds', 'window:setPos', 'window:savePos']) assert.deepEqual(senders(CHANNELS[channel]), ['pet'])
  // 主窗口改设置走的是它自己那条通道，不经过旧设置窗口的
  assert.deepEqual(senders(APP_CHANNELS['app:settings:update']), ['main'])
})

test('[REL-IPC-06] reminder actions are a closed list that matches what the scheduler can act on', () => {
  let base = scheduler.createState(0)
  base.runtime.welcomed = true
  const fromScheduler = new Set()
  for (const kind of ['eye', 'stand', 'water', 'bedtime']) {
    fromScheduler.add(`preview-${kind}`)
    for (const action of scheduler.present(scheduler.applyAction(base, `preview-${kind}`, 0)).bubble.actions) fromScheduler.add(action.id)
  }
  const resting = scheduler.applyAction(scheduler.applyAction(base, 'preview-eye', 0), 'start-rest', 0)
  assert.equal(resting.runtime.phase, 'resting')
  for (const action of scheduler.present(resting).bubble.actions) fromScheduler.add(action.id)
  assert.deepEqual([...REMINDER_ACTIONS].sort(), [...fromScheduler].sort())
  for (const action of REMINDER_ACTIONS) assert.deepEqual(checkCall('reminder:action', 'pet', action), { ok: true, value: action })
  for (const bad of ['start', 'PREVIEW-eye', 'preview-eye ', '__proto__', 'constructor', 'skip\n', '', 1, null, undefined, {}, ['skip'], ['__proto__', 'skip']]) {
    const result = checkCall('reminder:action', 'pet', bad)
    assert.equal(result.ok, false, String(bad))
    assert.equal('value' in result, false)
  }
})

test('[REL-IPC-07] switches take booleans, a position takes two finite numbers, settings go through the strict whitelist', () => {
  for (const channel of ['quiet:set', 'pet:hidden']) {
    assert.deepEqual(checkCall(channel, senders(CHANNELS[channel])[0], true), { ok: true, value: true })
    assert.deepEqual(checkCall(channel, senders(CHANNELS[channel])[0], false), { ok: true, value: false })
    for (const bad of ['true', 1, null, undefined, {}, []]) assert.equal(checkCall(channel, senders(CHANNELS[channel])[0], bad).ok, false, `${channel}: ${String(bad)}`)
  }
  const panel = 'panel'
  assert.deepEqual(checkCall('window:setPos', panel, { x: -1400.5, y: 12 }), { ok: false, error: 'window:setPos 不接受来自 panel 的调用' })
  assert.deepEqual(checkCall('window:setPos', 'pet', { x: -1400.5, y: 12, extra: 1 }), { ok: true, value: { x: -1400.5, y: 12 } })
  for (const bad of [null, undefined, {}, { x: 1 }, { x: '1', y: 2 }, { x: NaN, y: 2 }, { x: 1, y: Infinity }, [1, 2], '1,2']) {
    assert.equal(checkCall('window:setPos', 'pet', bad).ok, false, String(JSON.stringify(bad)))
  }
  assert.deepEqual(checkCall('settings:update', 'settings', { eyeIntervalMin: 30, sound: false }), { ok: true, value: { eyeIntervalMin: 30, sound: false } })
  for (const bad of [{ history: true }, { position: { x: 1, y: 2 } }, { eyeIntervalMin: 4 }, { bedtime: '25:00' }, { sound: 'yes' }, 'start-rest', null, [], 1]) {
    const result = checkCall('settings:update', 'settings', bad)
    assert.equal(result.ok, false, String(JSON.stringify(bad)))
    assert.equal('value' in result, false)
  }
})

test('[REL-IPC-08] a channel no table knows is refused for everyone', () => {
  for (const channel of [...PUSH_CHANNELS, ...APP_PUSH, 'state:update', 'pointer-held', 'pet:layout', '__proto__', 'constructor', 'toString', '']) {
    for (const role of ROLES) {
      assert.equal(checkCall(channel, role, 'skip').ok, false, `${channel} from ${role}`)
    }
  }
})
