const test = require('node:test')
const assert = require('node:assert/strict')
const { CHANNELS, PUSH_CHANNELS, senderRole, checkCall } = require('../../app/ipc-policy.cjs')

const ROLES = ['main', 'panel', 'pet', 'settings', 'other']
const windows = { main: { id: 'main' }, panel: { id: 'panel' }, pet: { id: 'pet' }, settings: { id: 'settings' } }

test('[UI28] only four channels can be invoked, each bound to exactly one sender', () => {
  assert.deepEqual(Object.keys(CHANNELS).sort(), ['app:get-snapshot', 'app:quiet:set', 'app:settings:update', 'main-window:open'])
  assert.deepEqual(CHANNELS['app:get-snapshot'].sender, 'main')
  assert.deepEqual(CHANNELS['app:settings:update'].sender, 'main')
  assert.deepEqual(CHANNELS['app:quiet:set'].sender, 'main')
  assert.deepEqual(CHANNELS['main-window:open'].sender, 'panel')
  for (const rule of Object.values(CHANNELS)) assert.ok(Object.isFrozen(rule))
})

test('[UI26] the main-window channels reject every sender that is not the main window', () => {
  const valid = { 'app:get-snapshot': undefined, 'app:settings:update': { sound: true }, 'app:quiet:set': true }
  for (const [channel, payload] of Object.entries(valid)) {
    assert.equal(checkCall(channel, 'main', payload).ok, true, channel)
    for (const role of ['panel', 'pet', 'settings', 'other']) {
      const result = checkCall(channel, role, payload)
      assert.equal(result.ok, false, `${channel} from ${role}`)
      assert.match(result.error, new RegExp(role))
      assert.equal('value' in result, false)
    }
  }
})

test('[UI26] the navigation channel accepts the Quick Panel only', () => {
  for (const role of ['main', 'pet', 'settings', 'other']) {
    assert.equal(checkCall('main-window:open', role, 'today').ok, false, role)
  }
  assert.deepEqual(checkCall('main-window:open', 'panel', 'today'), { ok: true, value: 'today' })
  assert.deepEqual(checkCall('main-window:open', 'panel', undefined), { ok: true, value: 'today' })
})

test('[UI27] the navigation channel rejects routes outside the allowlist', () => {
  for (const bad of ['rhythm', 'quick', 'desktop', 'TODAY', 'settings?', '../settings', 1, {}, ['settings']]) {
    const result = checkCall('main-window:open', 'panel', bad)
    assert.equal(result.ok, false, String(bad))
    assert.equal('value' in result, false)
  }
  for (const route of ['today', 'plan', 'evidence', 'settings']) {
    assert.deepEqual(checkCall('main-window:open', 'panel', route), { ok: true, value: route })
  }
})

test('[UI24] settings coming over IPC are validated before they reach the scheduler', () => {
  assert.deepEqual(checkCall('app:settings:update', 'main', { eyeIntervalMin: 30 }), { ok: true, value: { eyeIntervalMin: 30 } })
  assert.equal(checkCall('app:settings:update', 'main', { eyeIntervalMin: 4 }).ok, false)
  assert.equal(checkCall('app:settings:update', 'main', { position: { x: 1 } }).ok, false)
  assert.equal(checkCall('app:settings:update', 'main', 'preview-eye').ok, false)
  // 渲染端传不进任意 scheduler action：动作名会被当成不认识的键拒绝
  assert.equal(checkCall('app:settings:update', 'main', { action: 'start-rest' }).ok, false)
})

test('[UI14] the quiet channel takes booleans only', () => {
  assert.deepEqual(checkCall('app:quiet:set', 'main', true), { ok: true, value: true })
  assert.deepEqual(checkCall('app:quiet:set', 'main', false), { ok: true, value: false })
  for (const bad of ['true', 1, null, undefined, {}, []]) {
    assert.equal(checkCall('app:quiet:set', 'main', bad).ok, false, String(bad))
  }
})

test('[UI28][UI30] unknown or push-only channels cannot be invoked by anyone', () => {
  for (const channel of [...PUSH_CHANNELS, 'state:get', 'reminder:action', 'rest:start', 'pet:hidden', 'app:quit', 'settings:update', '__proto__', 'constructor', '']) {
    for (const role of ROLES) {
      assert.equal(checkCall(channel, role, 'today').ok, false, `${channel} from ${role}`)
    }
  }
  assert.deepEqual([...PUSH_CHANNELS].sort(), ['app:navigate', 'app:snapshot'])
})

test('[UI26] a window is identified by object identity; anything unknown is other', () => {
  assert.equal(senderRole(windows.main, windows), 'main')
  assert.equal(senderRole(windows.panel, windows), 'panel')
  assert.equal(senderRole(windows.pet, windows), 'pet')
  assert.equal(senderRole(windows.settings, windows), 'settings')
  assert.equal(senderRole({}, windows), 'other')
  assert.equal(senderRole(null, windows), 'other')
  assert.equal(senderRole(windows.main, {}), 'other')
  assert.equal(senderRole({ id: 'main' }, windows), 'other', 'a look-alike window is not the main window')
})
