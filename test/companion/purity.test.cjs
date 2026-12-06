'use strict'
// AS01：核心可离线——没有 Electron、LLM、I/O 依赖；reducer 纯净；无外部调用。

const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('fs')
const path = require('path')
const http = require('http')
const https = require('https')
const {
  listSources, stripComments, nonAsciiStringLiterals, createRig, createFakeHealthPort, createFakeContextPort,
  candidate, R01, R02, R04, companion,
} = require('./helpers.cjs')

const SRC = path.join(__dirname, '..', '..', 'src', 'companion')
const FORBIDDEN_MODULES = ['electron', 'fs', 'child_process', 'http', 'https', 'net', 'tls', 'dgram', 'dns', 'worker_threads', 'crypto']
const FORBIDDEN_CALLS = ['Date.now', 'Math.random', 'process.hrtime', 'performance.now', 'fetch', 'XMLHttpRequest', 'WebSocket']

function sources() {
  return listSources(SRC)
}

test('[AS01] core modules import nothing that touches the machine or the network', () => {
  for (const file of sources()) {
    const code = stripComments(fs.readFileSync(file, 'utf8'))
    for (const module of FORBIDDEN_MODULES) {
      const pattern = new RegExp(`require\\(\\s*['"]${module}['"]\\s*\\)`)
      assert.equal(pattern.test(code), false, `${path.relative(SRC, file)} requires ${module}`)
    }
    // 只允许 require 同仓的纯模块与两份 JSON 种子
    for (const match of code.matchAll(/require\(\s*['"]([^'"]+)['"]\s*\)/g)) {
      assert.ok(/^\.{1,2}\//.test(match[1]), `${path.relative(SRC, file)} requires ${match[1]}`)
    }
  }
})

test('[AS01] core modules never read the wall clock or roll dice', () => {
  for (const file of sources()) {
    const code = stripComments(fs.readFileSync(file, 'utf8'))
    for (const call of FORBIDDEN_CALLS) {
      assert.equal(code.includes(call), false, `${path.relative(SRC, file)} uses ${call}`)
    }
  }
})

test('[AS01] string literals stay ASCII so the pet font subset is untouched', () => {
  for (const file of sources()) {
    assert.deepEqual(nonAsciiStringLiterals(fs.readFileSync(file, 'utf8')), [], path.relative(SRC, file))
  }
})

test('[AS01] the JSON seeds load only at the entry file', () => {
  const data = sources().filter((file) => /['"]\.\/data\//.test(fs.readFileSync(file, 'utf8')))
  assert.deepEqual(data.map((file) => path.relative(SRC, file)), ['index.cjs'])
  const seeds = companion.loadSeeds()
  assert.equal(seeds.ok, true)
  assert.equal(seeds.templates.list.length, 14)
})

// 一段完整的状态机脚本：预留、可见、接受、计时、确认、新的预留、两次推迟。
function scriptedRun() {
  const seeds = companion.loadSeeds({ policyOverrides: { startup_cooldown_ms: 0 } })
  const policy = seeds.policy
  const health = createFakeHealthPort({ candidates: [candidate(R02), candidate(R01, { due: 60000 }), candidate(R04, { due: 7200000 })] })
  const context = createFakeContextPort()
  const deps = { registry: seeds.templates }
  const transcript = []
  let state = companion.createScheduler({ policy, mode: 'prototype', sessionId: 's1', now: 0 })
  const snapshot = () => ({ health: health.readSnapshot(), context: context.readSnapshot() })
  const steps = [
    (s) => ({ type: 'RECONCILE', now: 0, ...snapshot() }),
    (s) => ({ type: 'ACK', now: 0, token: s.offer.reservation_token, shown: true, session_id: 's1', channel: 'pet' }),
    (s) => ({ type: 'USER_ACCEPT', now: 1000, token: s.offer.reservation_token }),
    (s) => ({ type: 'USER_START_TIMER', now: 2000, token: s.offer.reservation_token, duration_ms: s.offer.timer_options_ms[0] }),
    (s) => ({ type: 'TIMER_ELAPSED', now: s.timer.ends_at_ms, valid: true }),
    (s) => ({ type: 'USER_REPORT_ACCEPTED', now: 72000, intervention_id: s.offer.intervention_id }),
    (s) => ({ type: 'RECONCILE', now: 400000, ...snapshot() }),
    (s) => ({ type: 'RECONCILE', now: 700000, ...snapshot() }),
    (s) => ({ type: 'ACK', now: 700000, token: s.offer.reservation_token, shown: true, session_id: 's1', channel: 'pet' }),
    (s) => ({ type: 'USER_SNOOZE', now: 700001, token: s.offer.reservation_token }),
    (s) => ({ type: 'RECONCILE', now: 1000001, ...snapshot() }),
    (s) => ({ type: 'ACK', now: 1000001, token: s.offer.reservation_token, shown: true, session_id: 's1', channel: 'pet' }),
    (s) => ({ type: 'USER_SNOOZE', now: 1000002, token: s.offer.reservation_token }),
    (s) => ({ type: 'RECONCILE', now: 1300002, ...snapshot() }),
  ]
  const statuses = []
  for (const make of steps) {
    const before = state
    const frozen = structuredClone(before)
    const event = make(before)
    const result = companion.reduceScheduler(before, event, deps)
    transcript.push(JSON.stringify({ next: result.next, effects: result.effects, diagnostics: result.diagnostics }))
    // 上一步的状态对象没有被改动
    assert.deepEqual(before, frozen)
    state = result.next
    statuses.push(state.status)
  }
  return { transcript, state, statuses }
}

test('[AS01] reduceScheduler is pure: inputs stay untouched and the same events give the same result', () => {
  const first = scriptedRun()
  const second = scriptedRun()
  assert.deepEqual(first.transcript, second.transcript)
  assert.deepEqual(first.state, second.state)
  assert.equal(first.transcript.length, 14)
  assert.deepEqual(first.statuses, [
    'RESERVED', 'VISIBLE', 'ACCEPTED', 'TIMER_RUNNING', 'TIMER_FINISHED', 'CONFIRMED', 'RESERVED',
    'RESERVED', 'VISIBLE', 'SNOOZED', 'RESERVED', 'VISIBLE', 'SNOOZED', 'SNOOZED',
  ])
  assert.equal(first.state.ledger[candidate(R04).id].retries_exhausted, true)
})

test('[AS01] a dropped event returns the same state reference and no effects', () => {
  const policy = companion.loadSeeds().policy
  const state = companion.createScheduler({ policy, mode: 'prototype', sessionId: 's1', now: 0 })
  for (const event of [{ type: 'NOPE', now: 0 }, { type: 'ACK', now: 0, token: 'x' }, { type: 'TTL_ELAPSED', now: 5 }, { type: 'RECONCILE' }]) {
    const result = companion.reduceScheduler(state, event, {})
    assert.equal(result.next, state)
    assert.deepEqual(result.effects, [])
    assert.ok(result.diagnostics.length <= 1)
  }
  assert.deepEqual(state, companion.createScheduler({ policy, mode: 'prototype', sessionId: 's1', now: 0 }))
})

test('[AS01] a full flow runs with no network, no real timers and no external calls', async () => {
  const original = { fetch: globalThis.fetch, setTimeout: globalThis.setTimeout, request: http.request, get: http.get, httpsRequest: https.request }
  let calls = 0
  const tripwire = () => { calls += 1; throw new Error('external call attempted') }
  globalThis.fetch = tripwire
  globalThis.setTimeout = tripwire
  http.request = tripwire
  http.get = tripwire
  https.request = tripwire
  try {
    const rig = createRig({ candidates: [candidate(R02), candidate(R01, { due: 300000 })] })
    rig.controller.reconcile()
    const token = rig.token()
    assert.equal(rig.view().state, 'OFFER')
    rig.controller.handleUserAction({ type: 'accept', token })
    rig.controller.handleUserAction({ type: 'start_timer', token, duration_ms: rig.view().timer_options_ms[0] })
    await rig.advance(rig.view().timer_options_ms[0])
    rig.controller.handleUserAction({ type: 'report', action_kind: 'walking', attributes: { duration_ms: null } })
    assert.deepEqual(rig.kinds(), ['OFFERED', 'ACCEPTED', 'TIMER_STARTED', 'TIMER_FINISHED', 'ACTION_REPORTED'])
    assert.equal(rig.state().status, 'CONFIRMED')
  } finally {
    globalThis.fetch = original.fetch
    globalThis.setTimeout = original.setTimeout
    http.request = original.request
    http.get = original.get
    https.request = original.httpsRequest
  }
  assert.equal(calls, 0)
})
