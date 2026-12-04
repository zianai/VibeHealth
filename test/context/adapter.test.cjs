'use strict'
// CE06, CE15, CE30, CE31, CE45: adapter lifecycle with the fake (and injectable electron) adapter.

const test = require('node:test')
const assert = require('node:assert/strict')
const { createFakeAdapter } = require('../../src/context/adapters/fake.cjs')
const { createElectronAdapter, inspectPowerMonitor } = require('../../src/context/adapters/electron.cjs')
const { ingestTaskHint } = require('../../src/context/adapters/task-hint.cjs')
const { createHarness, sample } = require('./helpers.cjs')

function virtualScheduler() {
  const tasks = new Map()
  let nextId = 1
  return {
    setTimeout(fn, ms) {
      const id = nextId
      nextId += 1
      tasks.set(id, { fn, ms, cleared: false })
      return id
    },
    clearTimeout(id) {
      const task = tasks.get(id)
      if (task) task.cleared = true
    },
    pending() { return [...tasks.values()].filter((item) => !item.cleared) },
    fire() {
      for (const task of [...tasks.values()]) {
        if (!task.cleared) {
          task.cleared = true
          task.fn()
        }
      }
    },
  }
}

test('CE06: OS adapter starts only after explicit consent', () => {
  const h = createHarness()
  h.controller.start({ consent: false })
  assert.equal(h.adapter.stats().running, false)
  h.controller.setConsent({ work_proxy: true })
  h.controller.startWorkWindow()
  h.controller.start({ consent: true, workWindow: true })
  assert.equal(h.adapter.stats().running, true)
  assert.equal(h.adapter.stats().listeners, 1)
})

test('CE15: a single non-reentrant poll timer is used', () => {
  const scheduler = virtualScheduler()
  const adapter = createFakeAdapter({ scheduler })
  const h = createHarness({ adapter })
  h.controller.start({ consent: true, workWindow: true })
  assert.ok(scheduler.pending().length <= 1)
  adapter.poll()
  adapter.poll()
  assert.equal(adapter.stats().pollCalls, 2)
})

test('CE30: pause physically stops subscriptions and timers', () => {
  const h = createHarness()
  h.controller.start({ consent: true, workWindow: true })
  sample(h, 'active', 0)
  h.controller.setMode('pause', true)
  const stats = h.adapter.stats()
  assert.equal(stats.running, false)
  assert.equal(stats.listeners, 0)
  assert.equal(stats.timers, 0)
  sample(h, 'active', 5000)
  assert.equal(h.controller.metrics().work_ms, 0)
})

test('CE31: revoke fences late adapter callbacks', () => {
  const h = createHarness()
  h.controller.start({ consent: true, workWindow: true })
  sample(h, 'active', 0)
  const gen = h.adapter.stats().generation
  h.controller.setConsent({ work_proxy: false })
  const delivered = h.adapter.injectSample({ idle_state: 'active', mono_ms: 5000, generation: gen })
  assert.equal(delivered.delivered, false)
  assert.equal(h.controller.metrics().work_ms, 0)
})

test('CE45: repeated start/stop returns listeners and timers to baseline', () => {
  const h = createHarness()
  const baseline = h.adapter.stats()
  for (let i = 0; i < 20; i += 1) {
    h.controller.start({ consent: true, workWindow: true })
    h.controller.stop('stop')
  }
  const after = h.adapter.stats()
  assert.equal(after.listeners, baseline.listeners)
  assert.equal(after.timers, baseline.timers)
  assert.equal(after.running, false)
})

test('CE07: electron adapter maps idle states through an injected powerMonitor', () => {
  const events = {}
  const powerMonitor = {
    getSystemIdleState(seconds) {
      assert.equal(typeof seconds, 'number')
      return 'idle'
    },
    getSystemIdleTime() { return 12 },
    on(name, handler) { events[name] = handler },
    off(name) { delete events[name] },
  }
  const fakeElectron = {
    app: { isReady() { return true } },
    powerMonitor,
  }
  const adapter = createElectronAdapter({ electron: fakeElectron, platform: 'win32', scheduler: virtualScheduler() })
  assert.equal(adapter.available, true)
  assert.equal(adapter.capabilities.idle_state, 'supported')
  let sample = null
  adapter.start({
    generation: 1,
    optIn: true,
    pollMs: 5000,
    inactivityThresholdSec: 300,
    onSample(s) { sample = s },
    onEvent() {},
  })
  adapter.poll()
  assert.equal(sample.idle_state, 'idle')
  assert.equal(sample.idle_seconds, 12)
  adapter.stop()
  assert.equal(adapter.stats().running, false)
})

test('CE06: electron adapter refuses to start before app.ready', () => {
  const adapter = createElectronAdapter({
    electron: { app: { isReady() { return false } }, powerMonitor: {} },
    platform: 'win32',
  })
  assert.throws(() => adapter.start({ generation: 1, onSample() {}, onEvent() {} }))
})

test('CE24: macOS login-session listeners are attached only on darwin', () => {
  const names = []
  const powerMonitor = {
    getSystemIdleState() { return 'active' },
    on(name) { names.push(name) },
    off() {},
  }
  const adapter = createElectronAdapter({
    electron: { app: { isReady() { return true } }, powerMonitor },
    platform: 'darwin',
    scheduler: virtualScheduler(),
  })
  adapter.start({ generation: 1, onSample() {}, onEvent() {} })
  assert.ok(names.includes('user-did-resign-active'))
  assert.ok(names.includes('user-did-become-active'))
  adapter.stop()
  const win = createElectronAdapter({
    electron: { app: { isReady() { return true } }, powerMonitor: { getSystemIdleState() { return 'active' }, on(name) { names.push('win-' + name) }, off() {} } },
    platform: 'win32',
    scheduler: virtualScheduler(),
  })
  const before = names.length
  win.start({ generation: 1, onSample() {}, onEvent() {} })
  assert.equal(names.some((name, i) => i >= before && name === 'win-user-did-resign-active'), false)
  win.stop()
})

test('CE40: task hint port rejects extra keys', () => {
  assert.equal(ingestTaskHint({ kind: 'running', source: 'synthetic' }).ok, true)
  assert.equal(ingestTaskHint({ kind: 'running', path: '/repo' }).ok, false)
})

test('inspectPowerMonitor never claims unverified events as supported', () => {
  const caps = inspectPowerMonitor({ getSystemIdleState() {} }, 'win32')
  assert.equal(caps.lock_events, 'unverified')
  assert.equal(caps.suspend_events, 'unverified')
  assert.equal(caps.probe_status, 'NOT_RUN')
})
