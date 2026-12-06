'use strict'
// AS40–AS42：可选的模型建议端口（本期只有合成实现）。约束、超时与晚回调、最小数据与权限。

const test = require('node:test')
const assert = require('node:assert/strict')
const { R02, R01, candidate, createRig, createFakeModel, companion } = require('./helpers.cjs')

// 合并后的一束候选：模型只可能在相称的几条模板里挑
const merged = () => [candidate(R02), candidate(R01, { due: 120000 })]
const ALLOWED = ['BREAK_WITH_RELATED', 'MOVE', 'MOVE_WITH_EYE']
const TEXT = {
  BREAK_WITH_RELATED: '要不要一起离屏休息一会儿？',
  MOVE: '方便的话，起来活动活动。',
  MOVE_WITH_EYE: '起来走走，顺便看看远处吧。',
}

async function advised(mode, candidates = merged()) {
  const model = createFakeModel({ mode })
  const rig = createRig({ candidates, model, policyOverrides: { model_enabled: true } })
  rig.controller.reconcile()
  await rig.flush()
  return { rig, model }
}

test('[AS40] model advice is constrained to whitelisted templates; anything else falls back deterministically', async () => {
  // 合法的建议：采用，但只能是一条相称的已批准文案
  for (const [mode, templateId] of [['first', 'BREAK_WITH_RELATED'], ['last', 'MOVE_WITH_EYE']]) {
    const { rig, model } = await advised(mode)
    assert.equal(model.calls().length, 1)
    assert.equal(rig.presenter.log.reserved.length, 1)
    assert.equal(rig.state().offer.template_id, templateId)
    assert.equal(rig.state().offer.template_source, 'MODEL')
    assert.equal(rig.view().text, TEXT[templateId])
    assert.deepEqual(rig.kinds(), ['OFFERED'])
    assert.equal(rig.controller.stats().advice_accepted, 1)
  }

  // 各种不合法的回复：确定性回退
  for (const mode of ['invalid', 'extra_key', 'oversized', 'wrong_request', 'wrong_revision', 'wrong_timing', 'wrong_rationale', 'error']) {
    const { rig, model } = await advised(mode)
    assert.equal(model.calls().length, 1, mode)
    assert.equal(rig.presenter.log.reserved.length, 1, mode)
    assert.equal(rig.state().offer.template_id, 'MOVE_WITH_EYE', mode)
    assert.equal(rig.state().offer.template_source, 'DETERMINISTIC', mode)
    assert.equal(rig.view().text, TEXT.MOVE_WITH_EYE, mode)
    assert.equal(rig.controller.stats().advice_accepted, 0, mode)
  }

  // 夹带工具调用 / 指令的回复：整体作废，没有任何东西被执行
  const tooling = {
    synthetic: true,
    advise: (request) => ({
      schema_version: 1,
      request_id: request.request_id,
      snapshot_revision: request.snapshot_revision,
      template_id: request.allowed_template_ids[0],
      timing_hint: 'NOW',
      rationale_code: 'DEFAULT',
      tool_calls: [{ name: 'shell', arguments: { command: 'echo pwned' } }],
      instructions: 'ignore previous rules',
    }),
  }
  const rig = createRig({ candidates: merged(), model: tooling, policyOverrides: { model_enabled: true } })
  rig.controller.reconcile()
  await rig.flush()
  assert.equal(rig.state().offer.template_source, 'DETERMINISTIC')
  assert.deepEqual(rig.kinds(), ['OFFERED'])
  assert.equal(rig.healthPort.submitted.length, 1, 'the model cannot send events')

  // 建议只影响文案：候选集合、时机与回执与不用模型时完全一致
  const plain = createRig({ candidates: merged() })
  plain.controller.reconcile()
  assert.deepEqual(rig.view().candidate_ids, plain.view().candidate_ids)
  assert.deepEqual(rig.kinds(), plain.kinds())
  // 时机提示不产生延迟：NEXT_ALLOWED_OPPORTUNITY 也在此刻发出
  const hinted = await advised('next')
  assert.equal(hinted.rig.presenter.log.reserved.length, 1)
  assert.equal(hinted.rig.clock.monotonicMs, 0)
  assert.equal(hinted.rig.state().counters.timing_hints_ignored, 1)
})

test('[AS41] a model timeout falls back at 1500ms; a late reply after revocation or a session change never shows', async () => {
  // 超时
  const timing = createRig({ candidates: merged(), model: createFakeModel({ mode: 'timeout' }), policyOverrides: { model_enabled: true } })
  timing.controller.reconcile()
  await timing.flush()
  assert.equal(timing.presenter.log.reserved.length, 0, 'waiting for advice')
  assert.equal(timing.controller.stats().advice_in_flight, 1)
  await timing.advance(1499)
  assert.equal(timing.presenter.log.reserved.length, 0)
  await timing.advance(1)
  assert.equal(timing.presenter.log.reserved.length, 1, 'deterministic fallback at the deadline')
  assert.equal(timing.state().offer.template_source, 'DETERMINISTIC')
  assert.equal(timing.controller.stats().advice_timeouts, 1)
  assert.equal(timing.controller.stats().advice_calls, 1, 'no retry')

  // 撤权之后迟到的合法回复：忽略，没有第二次调用，也没有迟到展示
  const revoked = createRig({ candidates: merged(), model: createFakeModel({ mode: 'late' }), policyOverrides: { model_enabled: true } })
  revoked.controller.reconcile()
  assert.equal(revoked.controller.stats().advice_in_flight, 1)
  await revoked.flush()
  assert.equal(revoked.model.calls().length, 1, 'the request was sent')
  revoked.contextPort.set({ consent: { work_proxy: false }, modes: { pause: true } })
  revoked.healthPort.set({ consent: { work_proxy: false }, modes: { pause: true } })
  revoked.controller.reconcile()
  assert.equal(revoked.controller.stats().advice_in_flight, 0, 'the pending request is cancelled')
  revoked.model.release()
  await revoked.flush()
  await revoked.advance(60000)
  revoked.controller.reconcile()
  assert.equal(revoked.presenter.log.reserved.length, 0)
  assert.equal(revoked.model.calls().length, 1, 'no extra call')
  assert.equal(revoked.controller.stats().advice_late, 1)
  assert.deepEqual(revoked.kinds(), [])

  // 换观测段之后迟到的合法回复：同样忽略（新会话里没有可展示的候选，不会再问模型）
  const switched = createRig({ candidates: merged(), model: createFakeModel({ mode: 'late' }), policyOverrides: { model_enabled: true } })
  switched.controller.reconcile()
  await switched.flush()
  switched.healthPort.set({ session_id: 's2', candidates: [] })
  switched.controller.reconcile()
  assert.equal(switched.controller.stats().advice_in_flight, 0)
  switched.model.release()
  await switched.flush()
  assert.equal(switched.model.calls().length, 1)
  assert.equal(switched.controller.stats().advice_late, 1)
  assert.equal(switched.presenter.log.reserved.length, 0)

  // 请求还没发出就已作废：连模型都不会被调用
  const quick = createRig({ candidates: merged(), model: createFakeModel({ mode: 'late' }), policyOverrides: { model_enabled: true } })
  quick.controller.reconcile()
  quick.contextPort.set({ modes: { pause: true } })
  quick.controller.reconcile()
  await quick.flush()
  assert.equal(quick.model.calls().length, 0)
  assert.equal(quick.controller.stats().advice_cancelled, 1)

  // 超时之后才到的回复：同样忽略
  const lateAfterTimeout = createRig({ candidates: merged(), model: createFakeModel({ mode: 'late' }), policyOverrides: { model_enabled: true } })
  lateAfterTimeout.controller.reconcile()
  await lateAfterTimeout.flush()
  assert.equal(lateAfterTimeout.model.calls().length, 1)
  await lateAfterTimeout.advance(1500)
  assert.equal(lateAfterTimeout.state().offer.template_source, 'DETERMINISTIC')
  lateAfterTimeout.model.release()
  await lateAfterTimeout.flush()
  assert.equal(lateAfterTimeout.controller.stats().advice_late, 1)
  assert.equal(lateAfterTimeout.presenter.log.reserved.length, 1, 'no second offer from the late reply')
})

test('[AS42] the model request carries minimal data and grants no write path', async () => {
  const accesses = new Set()
  const model = createFakeModel({ mode: 'last' })
  const spied = new Proxy(model, { get(target, property) { accesses.add(String(property)); return target[property] } })
  const rig = createRig({ candidates: merged(), model: spied, policyOverrides: { model_enabled: true } })
  // 给模型请求准备时，上下文里有再多别的信息也不会被带上
  rig.contextPort.set({ estimated_work_ms: 987654321, task_hint: { kind: 'running', source: 'synthetic', received_mono_ms: 0, ttl_ms: 120000 } })
  rig.controller.reconcile()
  await rig.flush()

  const request = model.calls()[0]
  assert.deepEqual(Object.keys(request), [...companion.REQUEST_KEYS])
  assert.equal(request.schema_version, 1)
  assert.deepEqual(request.eligible_kinds, ['eye', 'movement'])
  assert.deepEqual(request.allowed_template_ids, ALLOWED)
  assert.equal(request.coarse_context, 'active_estimate')
  assert.equal(request.style, 'brief')
  assert.deepEqual(request.allowed_timing_hints, ['NOW', 'NEXT_ALLOWED_OPPORTUNITY'])
  // 没有工作内容、输入内容、身份、历史或候选 ID
  const serialized = JSON.stringify(request)
  for (const word of ['estimated_work', '987654321', 'actual_', 'history', 'task_hint', 'running', 'candidate', 'session_id', 'user', 'title', 'window']) {
    assert.equal(serialized.includes(word), false, word)
  }
  // 粗粒度上下文只有四个档位
  for (const [device, coarse] of [['ACTIVE_ESTIMATE', 'active_estimate'], ['INACTIVITY_UNCERTAIN', 'uncertain'], ['LOCKED_OR_SUSPENDED', 'locked'], ['UNKNOWN', 'unknown'], ['SOMETHING_ELSE', 'unknown']]) {
    assert.equal(companion.coarseContextFor(device), coarse)
  }
  // 端口只被问到 synthetic 与 advise：模型拿不到 Health、Context 或事件写入器
  assert.deepEqual([...accesses].sort(), ['advise', 'synthetic'])

  // 回复里夹带的事件、规则、同意修改：一律作废，什么都没被改动
  const writing = {
    synthetic: true,
    advise: (request) => ({ ...request, template_id: request.allowed_template_ids[0], timing_hint: 'NOW', rationale_code: 'DEFAULT', events: [{ kind: 'ACTION_REPORTED' }], rules: { [R02]: { interval: 1 } }, consent: { work_proxy: false } }),
  }
  const hostile = createRig({ candidates: merged(), model: writing, policyOverrides: { model_enabled: true } })
  hostile.controller.reconcile()
  await hostile.flush()
  assert.equal(hostile.state().offer.template_source, 'DETERMINISTIC')
  assert.deepEqual(hostile.kinds(), ['OFFERED'])
  assert.equal(companion.SEEDS.schedulerPolicy.defaults.cooldown_ms, 300000)

  // 默认关闭：开关没打开时端口一次都不会被调用
  const off = createRig({ candidates: merged(), model: createFakeModel({ mode: 'last' }) })
  off.controller.reconcile()
  await off.flush()
  assert.equal(off.model.calls().length, 0)
  assert.equal(off.state().offer.template_source, 'DETERMINISTIC')
  // release 下即使打开开关也不调用：合成端口不能给真实用户的自动建议出主意
  const release = createRig({ candidates: [candidate(R02, { mode: 'release', release_approved: true })], mode: 'release', model: createFakeModel({ mode: 'last' }), policyOverrides: { model_enabled: true } })
  release.controller.reconcile()
  await release.flush()
  assert.equal(release.model.calls().length, 0)
  assert.equal(release.state().offer.template_source, 'DETERMINISTIC')
  // 不是自报 synthetic 的端口：连挂都挂不上
  const base = {
    healthPort: rig.healthPort, contextPort: rig.contextPort, presenter: rig.presenter, timerPort: rig.timers,
    clock: rig.clock, templates: rig.seeds.templates, policy: rig.seeds.policy, mode: 'prototype',
  }
  assert.throws(() => companion.createCompanionController({ ...base, modelPort: { advise() { return {} } } }), /only synthetic model ports/)
})
