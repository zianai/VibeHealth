'use strict'
// AS24、AS43、AS44：与仓库里真实的 Health Engine、Context Engine 联调（假 OS 适配器、虚拟时间）。
// 真实操作系统、真实界面、真实模型都不在范围之内；这里证明的是引擎级的接口与序号链确实接得上。

const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('fs')
const path = require('path')
const {
  ROOT, MIN, R01, R02, R06, createRealRig, realHealthConfig, candidate, createRig, companion, context, health,
} = require('./helpers.cjs')

const { createFixedOffsetResolver } = require('../../src/health/calendar.cjs')

function acceptedSinceSessionBegin(rig) {
  const log = rig.writer.log()
  const begin = log.findIndex((entry) => entry.kind === 'SESSION_BEGIN')
  return log.slice(begin).filter((entry) => entry.accepted)
}

test('[AS24] Context signals and scheduler receipts share one serialized sequence with no gaps or duplicates', async () => {
  const rig = createRealRig({ rules: [R01] })
  rig.ctx.start({ consent: true, workWindow: true })
  rig.workUntilOffered()
  await rig.flush()
  assert.equal(rig.view().status, 'VISIBLE')
  assert.equal(rig.view().template_id, 'EYE')

  // 让候选到期的那一段 WORK_INTERVAL 与调度器的 OFFERED 在同一拍先后进入同一条序号链
  const log = rig.writer.log()
  const offeredIndex = log.findIndex((entry) => entry.kind === 'OFFERED')
  assert.equal(log[offeredIndex - 1].kind, 'WORK_INTERVAL')
  assert.equal(log[offeredIndex].accepted, true)

  // 之后 Context 的工作区间与调度回执继续交错
  const token = rig.token()
  const interventionId = rig.state().offer.intervention_id
  rig.work(30000)
  rig.controller.handleUserAction({ type: 'accept', token })
  rig.controller.handleUserAction({ type: 'start_timer', token, duration_ms: rig.view().timer_options_ms[0] })
  rig.work(30000)
  const reported = rig.controller.handleUserAction({ type: 'report', action_kind: 'look_away', attributes: { looked_far_confirmed: true, duration_ms: 20000 } })
  assert.equal(reported.ok, true)

  const accepted = acceptedSinceSessionBegin(rig)
  assert.deepEqual(accepted.map((entry) => entry.sequence), accepted.map((_, index) => accepted[0].sequence + index), 'contiguous')
  assert.equal(new Set(accepted.map((entry) => entry.id)).size, accepted.length, 'event ids are unique')
  assert.equal(rig.writer.log().some((entry) => !entry.accepted && !entry.idempotent), false, 'nothing was rejected')
  assert.equal(rig.writer.getState().sequence, accepted.at(-1).sequence)
  const kinds = accepted.map((entry) => entry.kind)
  assert.deepEqual(kinds.filter((kind) => kind !== 'WORK_INTERVAL'), ['SESSION_BEGIN', 'OFFERED', 'ACCEPTED', 'TIMER_STARTED', 'TIMER_FINISHED', 'ACTION_REPORTED'])
  assert.ok(kinds.lastIndexOf('WORK_INTERVAL') > kinds.indexOf('TIMER_STARTED'), 'work intervals keep flowing between receipts')
  assert.deepEqual([...new Set(accepted.filter((entry) => entry.kind !== 'WORK_INTERVAL' && entry.kind !== 'SESSION_BEGIN').map((entry) => `${entry.kind}:${entry.source}`))], [
    'OFFERED:synthetic', 'ACCEPTED:synthetic', 'TIMER_STARTED:synthetic', 'TIMER_FINISHED:synthetic', 'ACTION_REPORTED:user_self_report',
  ])
  // Context 自己发出的事件 ID 与写入器发出的不重复：两者共用同一个 ID 工厂
  const contextIds = rig.ctx.emitted().map((event) => event.id)
  assert.equal(new Set([...contextIds, ...accepted.map((entry) => entry.id)]).size, contextIds.length + accepted.filter((entry) => !contextIds.includes(entry.id)).length)

  // 上游状态：行为被明确确认，规则机会重置，介入已确认
  const state = rig.writer.getState()
  assert.equal(state.interventions[interventionId].status, 'confirmed')
  assert.equal(state.rules[R01].status, 'confirmed')
  assert.equal(state.rules[R01].exposure_since_opportunity_ms, 0)
  assert.equal(state.actions.order.length, 1)
  assert.equal(state.actions.by_id[state.actions.order[0]].source, 'user_self_report')

  // 失败不伪造：会话结束后的回执在本地被拒，不进入序号链，上游状态也不变
  const sequenceBefore = rig.writer.getState().sequence
  rig.signal('lock')
  await rig.flush()
  const after = rig.writer.getState()
  assert.equal(after.context.session_active, false)
  const refused = rig.writer.submit('OFFERED', { intervention_id: 'ghost', candidate_ids: [candidate(R01).id] }, { source: 'synthetic' })
  assert.equal(refused.accepted, false)
  assert.equal(refused.diagnostics[0].code, 'SESSION_NOT_ACTIVE')
  assert.equal(rig.writer.getState().sequence, after.sequence)
  assert.equal(rig.writer.log().at(-1).accepted, false)
  assert.ok(after.sequence > sequenceBefore)
})

test('[AS24] the Context door still refuses receipts; only the submit door takes them', () => {
  const registry = health.loadRegistry({
    evidence: require(path.join(ROOT, 'src', 'health', 'data', 'evidence.json')),
    rules: require(path.join(ROOT, 'src', 'health', 'data', 'rules.json')),
    mode: 'prototype', syntheticHarness: true,
  })
  const rig = createRealRig({ rules: [R01], registry })
  rig.ctx.start({ consent: true, workWindow: true })
  // 观测会话在第一个采样之后才真正打开
  rig.work(15000)
  const sessionId = rig.writer.getState().session_id
  assert.equal(rig.writer.getState().context.session_active, true)
  const receipt = {
    schema_version: 1, id: 'probe-1', session_id: sessionId, sequence: 999, kind: 'OFFERED',
    wall_utc: '2026-12-04T01:00:00Z', monotonic_ms: 0, source: 'synthetic', quality: 'inferred',
    payload: { intervention_id: 'probe', candidate_ids: [] },
  }
  assert.equal(rig.writer.push(receipt).diagnostics[0].code, 'FORBIDDEN_KIND')
  assert.equal(rig.writer.submit('SESSION_BEGIN', {}, { source: 'os_signal' }).diagnostics[0].code, 'FORBIDDEN_KIND')
  assert.equal(rig.writer.submit('ACTION_REPORTED', {}, { source: 'scheduler' }).diagnostics[0].code, 'SOURCE_NOT_ALLOWED')
  assert.equal(rig.writer.submit('OFFERED', { intervention_id: 'probe', candidate_ids: [] }, { source: 'user_control' }).diagnostics[0].code, 'SOURCE_NOT_ALLOWED')
  // Context 自带的端口照旧拒绝（CE41 不变）
  const own = context.createHealthPort({ registry, health, config: realHealthConfig([R01]) })
  own.ensure(sessionId)
  assert.equal(own.push(receipt).diagnostics[0].code, 'FORBIDDEN_KIND')
  // 模型与呈现层拿不到写入器：共享写入器只经 HealthPort.submit 与控制器内部效果可达
  assert.equal(rig.presenter.writer, undefined)
})

test('[AS43] without Health nothing is constructed; without Context the scheduler fails closed', () => {
  const seeds = companion.loadSeeds()
  const clock = context.createVirtualClock()
  const timers = { setTimeout: () => 1, clearTimeout: () => {} }
  const base = { timerPort: timers, clock, templates: seeds.templates, policy: seeds.policy, mode: 'prototype' }
  assert.throws(() => companion.createCompanionController({ ...base }), /healthPort is required/)
  const noContext = createRig({ candidates: [candidate(R02)], contextPort: null })
  noContext.controller.reconcile()
  assert.equal(noContext.presenter.log.reserved.length, 0)
  assert.deepEqual(noContext.kinds(), [])
  assert.ok(noContext.diagCodes().includes('CONTEXT_PORT_UNAVAILABLE'))
  // 快照读不出来（端口故障）：同样不展示
  const broken = createRig({ candidates: [candidate(R02)] })
  broken.healthPort.readSnapshot = () => { throw new Error('port down') }
  broken.controller.reconcile()
  assert.equal(broken.presenter.log.reserved.length, 0)
  assert.ok(broken.diagCodes().includes('HEALTH_PORT_UNAVAILABLE'))
})

test('[AS43] a rejected contract on the real upstream retracts and blocks until an explicit resync', async () => {
  const rig = createRealRig({ rules: [R01] })
  rig.ctx.start({ consent: true, workWindow: true })
  const original = rig.writer.submit.bind(rig.writer)
  let rejectOnce = true
  rig.writer.submit = (kind, payload, options) => {
    if (kind === 'OFFERED' && rejectOnce) {
      rejectOnce = false
      return { accepted: false, idempotent: false, diagnostics: [{ code: 'TEST_REJECT' }] }
    }
    return original(kind, payload, options)
  }
  rig.work(21 * MIN)
  await rig.flush()
  assert.equal(rig.view().state, 'EMPTY')
  assert.equal(rig.state().budget.auto_blocked, true)
  assert.equal(rig.presenter.visibleTokens().length, 0)
  assert.equal(rig.writer.interventionStatus(rig.state().last_closed.intervention_id), null, 'nothing reached the upstream')
  // 冷却与新的对账都不会自动恢复
  await rig.advance(6 * MIN)
  assert.equal(rig.presenter.log.reserved.length, 1)
  // 显式 resync：同一个 episode 重新可发（它从未到达上游），这次被接受
  rig.controller.resync()
  await rig.flush()
  assert.equal(rig.presenter.log.reserved.length, 2)
  assert.equal(rig.view().status, 'VISIBLE')
  assert.equal(rig.writer.log().filter((entry) => entry.kind === 'OFFERED' && entry.accepted).length, 1)
})

test('[AS43] valid real path (prototype): offer, visible ack, accept, timer and an explicit report all land in the real engine', async () => {
  const rig = createRealRig({ rules: [R01, R02] })
  rig.ctx.start({ consent: true, workWindow: true })
  const before = acceptedSinceSessionBegin(rig).length
  const used = rig.workUntilOffered()
  assert.ok(used >= 20 * MIN, 'the upstream must be the one that produces the candidate')
  assert.equal(rig.state().offer.primary_candidate_id.startsWith(R01), true)
  assert.deepEqual(rig.view().candidate_ids, [rig.state().offer.primary_candidate_id], 'R02 is not due yet')
  const token = rig.token()
  assert.equal(rig.controller.handleUserAction({ type: 'accept', token }).ok, true)
  assert.equal(rig.controller.handleUserAction({ type: 'start_timer', token, duration_ms: 20000 }).ok, true)
  await rig.advance(30000)
  assert.equal(rig.view().template_id, 'TIMER_DONE')
  // 不回应：不产生任何行为；随后按无回应收尾
  await rig.advance(45000)
  const kinds = acceptedSinceSessionBegin(rig).slice(before).map((entry) => entry.kind)
  assert.deepEqual(kinds.filter((kind) => kind !== 'WORK_INTERVAL'), ['OFFERED', 'ACCEPTED', 'TIMER_STARTED', 'TIMER_FINISHED', 'CANCELLED'])
  assert.equal(rig.writer.getState().actions.order.length, 0)
  assert.equal(rig.writer.getState().rules[R01].status, 'cancelled')
})

test('[AS27] on the real upstream a snooze only moves the next offer; exposure and episode are untouched', async () => {
  const rig = createRealRig({ rules: [R01] })
  rig.ctx.start({ consent: true, workWindow: true })
  rig.workUntilOffered()
  const before = rig.writer.getState().rules[R01]
  const exposure = before.exposure_since_opportunity_ms
  const episode = before.episode
  assert.ok(exposure >= 20 * MIN)
  const episodeId = rig.state().offer.candidate_ids[0]
  const res = rig.controller.handleUserAction({ type: 'snooze', token: rig.token() })
  await rig.flush()
  assert.equal(res.ok, true)
  const rule = rig.writer.getState().rules[R01]
  assert.equal(rule.status, 'snoozed')
  assert.equal(rule.episode, episode, 'a snooze never opens a new episode')
  // 暴露预算由上游只在合格的工作区间里累计：推迟本身既不重置它，也不凭空增加它。
  // 推迟之后没有再注入任何工作区间，所以它必须一毫秒不差。
  assert.equal(rule.exposure_since_opportunity_ms, exposure)
  assert.equal(rig.writer.getState().interventions[rig.state().last_closed.intervention_id].status, 'snoozed')
  // 推迟期间上游把候选标成不可展示
  const held = rig.healthPort.readSnapshot().candidates[0]
  assert.equal(held.id, episodeId)
  assert.equal(held.offer_eligible, false)
  assert.ok(held.suppress_reasons.includes('SNOOZED_NOT_BEFORE'))
  // 到期之后上游重新认为可展示，仍是同一集；companion 只再自动来一次。
  // 重试已经被接受，所以此刻上游的理由是 ALREADY_OFFERED（它已再次被发出）。
  await rig.advance(5 * MIN)
  assert.equal(rig.healthPort.readSnapshot().candidates.length, 1)
  assert.equal(rig.healthPort.readSnapshot().candidates[0].id, episodeId)
  assert.equal(rig.presenter.log.reserved.length, 2, 'one automatic retry')
  assert.equal(rig.state().offer.status, 'VISIBLE')
  assert.deepEqual(rig.state().offer.candidate_ids, [episodeId], 'the retry is the same episode')
  assert.equal(rig.writer.getState().rules[R01].status, 'offered')
  const snoozes = () => rig.writer.log().filter((entry) => entry.kind === 'SNOOZED' && entry.accepted).length
  const snoozesBefore = snoozes()
  rig.controller.handleUserAction({ type: 'snooze', token: rig.token() })
  await rig.advance(5 * MIN)
  rig.controller.reconcile()
  assert.equal(snoozes(), snoozesBefore + 1, 'the second snooze reached the upstream')
  assert.equal(rig.presenter.log.reserved.length, 2, 'no second automatic retry for the same episode')
  assert.equal(rig.state().ledger[episodeId].retries_exhausted, true)
  assert.equal(rig.writer.log().some((entry) => entry.kind === 'ACTION_REPORTED'), false)
})

test('[AS43] valid real path (release + live labels): unapproved rules never render; a user-set trigger makes them offerable', async () => {
  const plain = createRealRig({ sourceMode: 'live', rules: [R01] })
  assert.equal(plain.mode, 'release')
  plain.ctx.start({ consent: true, workWindow: true })
  plain.work(45 * MIN)
  await plain.flush()
  assert.equal(plain.presenter.log.reserved.length, 0)
  const upstream = plain.healthPort.readSnapshot().candidates.find((item) => item.rule_id === R01)
  assert.ok(upstream, 'the upstream still reports the candidate')
  assert.equal(upstream.offer_eligible, false)
  assert.ok(upstream.suppress_reasons.includes('CLINICAL_REVIEW_PENDING'))
  assert.equal(upstream.display.medical_numbers, null, 'unapproved defaults are withheld upstream')
  // 即使端口错标成可展示，companion 也不渲染
  assert.equal(companion.evaluateCandidate({ ...upstream, offer_eligible: true, suppress_reasons: [] }, {
    gate: companion.evaluateContextGate({
      health: plain.healthPort.readSnapshot(), context: plain.contextPort.readSnapshot(), mode: 'release', policy: plain.controller.policy,
    }),
    mode: 'release', policy: plain.controller.policy, now: plain.clock.monotonicMs,
  }).reasons.includes('CLINICAL_REVIEW_PENDING'), true)
  // 解释里的医学断言与数字被上游扣住
  const explanation = plain.controller.explain(upstream.id)
  assert.equal(explanation.notice_codes.includes('CLAIMS_WITHHELD_PENDING_CLINICAL_REVIEW'), true)
  assert.equal(explanation.evidence.every((item) => item.supports_claim === null && item.limitations === null), true)

  // 用户自己设了触发参数：可以展示。回执来源是 scheduler，视图里没有数字。
  const custom = createRealRig({ sourceMode: 'live', rules: [R01], healthConfig: realHealthConfig([R01], { overrides: { [R01]: { interval: 5 } } }) })
  custom.ctx.start({ consent: true, workWindow: true })
  custom.workUntilOffered(15 * MIN)
  await custom.flush()
  assert.equal(custom.view().status, 'VISIBLE')
  assert.equal(custom.view().template_id, 'EYE')
  assert.equal(custom.view().synthetic, false)
  assert.equal(/[0-9]/.test(custom.view().text), false)
  assert.deepEqual(custom.view().timer_options_ms, [], 'no timer from an unapproved default')
  const offered = custom.writer.log().find((entry) => entry.kind === 'OFFERED')
  assert.equal(offered.accepted, true)
  assert.equal(offered.source, 'scheduler')
})

test('[AS43] the real upstream closes an offer by itself on pause: the companion hides it and sends no doomed receipt', async () => {
  const rig = createRealRig({ rules: [R01] })
  rig.ctx.start({ consent: true, workWindow: true })
  rig.workUntilOffered()
  const interventionId = rig.state().offer.intervention_id
  assert.equal(rig.writer.interventionStatus(interventionId), 'offered')
  const before = rig.writer.log().length
  rig.ctx.setMode('pause', true)
  await rig.flush()
  assert.equal(rig.view().state, 'EMPTY')
  assert.equal(rig.presenter.visibleTokens().length, 0)
  assert.equal(rig.writer.interventionStatus(interventionId), 'cancelled', 'closed by the upstream')
  const added = rig.writer.log().slice(before)
  assert.equal(added.some((entry) => ['CANCELLED', 'EXPIRED', 'SKIPPED', 'DISMISSED'].includes(entry.kind)), false, 'no receipt for an intervention the upstream already closed')
  assert.equal(added.some((entry) => !entry.accepted), false)
  assert.equal(rig.controller.handleUserAction({ type: 'report', action_kind: 'look_away', attributes: {} }).ok, false)
})

test('[AS13] valid real path: the wind-down reminder comes from the real calendar rule and stands alone', async () => {
  // 固定零偏移时区里本地时间就是 UTC；计划 01:20 休息，提前 30 分钟开窗。
  const resolver = createFixedOffsetResolver(0)
  const plan = { plan_id: 'plan-1', local_time: '01:20', zone: 'Synthetic/Fixed' }
  const rig = createRealRig({
    rules: [R06], calendarResolver: resolver,
    healthConfig: realHealthConfig([R06], { sleep_plan: plan }),
  })
  rig.ctx.start({ consent: true, workWindow: true })
  // 窗口 [00:50, 01:20)：启动时钟是 01:00，启动冷却（5 分钟）结束时窗口仍然开着
  rig.workUntilOffered(10 * MIN)
  await rig.flush()
  assert.equal(rig.view().status, 'VISIBLE')
  assert.equal(rig.view().template_id, 'WIND_DOWN')
  assert.equal(rig.view().text, '离你计划的休息时间不远了，要不要收尾？')
  assert.equal(rig.writer.log().find((entry) => entry.kind === 'OFFERED').accepted, true)
  assert.equal(rig.state().offer.occurrence_id, 'plan-1@2026-12-04')
  assert.equal(rig.state().offer.timer_options_ms.length, 0)
  // 无回应 45 秒：这一次按无回应处置，之后窗口内也不再展示
  await rig.advance(45000)
  assert.equal(rig.view().state, 'EMPTY')
  assert.equal(rig.writer.getState().ledger.occurrences['plan-1@2026-12-04'].disposed, 'expired')
  await rig.advance(10 * MIN)
  assert.equal(rig.presenter.log.reserved.length, 1)
  // 窗口已经过去（计划 00:55，窗口 [00:25, 00:55)）：什么都不发
  const passed = createRealRig({
    rules: [R06], calendarResolver: resolver,
    healthConfig: realHealthConfig([R06], { sleep_plan: { ...plan, local_time: '00:55' } }),
  })
  passed.ctx.start({ consent: true, workWindow: true })
  await passed.advance(6 * MIN)
  assert.equal(passed.presenter.log.reserved.length, 0)
  assert.deepEqual(passed.receipts('OFFERED'), [])
})

test('[AS44] regression and handoff: the normal pet entry is untouched and nothing in it reaches the companion', () => {
  for (const file of ['electron/main.cjs', 'electron/preload.cjs', 'src/scheduler.cjs']) {
    const source = fs.readFileSync(path.join(ROOT, file), 'utf8')
    assert.equal(/companion|intervention/i.test(source), false, file)
  }
  const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'))
  assert.equal(pkg.main, 'electron/main.cjs')
  assert.equal(fs.existsSync(path.join(ROOT, 'src', 'companion', 'main.cjs')), false)
  // 全量脚本：原有三套都在，companion 追加在最后
  for (const name of ['test:legacy', 'test:health', 'test:context', 'test:companion']) assert.ok(pkg.scripts[name], name)
  for (const name of ['test:legacy', 'test:health', 'test:context']) assert.ok(pkg.scripts.test.includes(`npm run ${name}`), name)
  assert.ok(pkg.scripts.test.includes('npm run test:companion'))
  // 仓库里只有一个调度器来源：被取代的首个增量已退役，旧的桌宠调度器仍由入口自己 require
  assert.equal(pkg.scripts['test:intervention'], undefined)
  assert.equal(fs.existsSync(path.join(ROOT, 'src', 'intervention')), false)
  assert.equal(fs.existsSync(path.join(ROOT, 'test', 'intervention')), false)
  // 没有运行时依赖。开发依赖只有 Electron，加上打包用的 electron-builder（T-015 按发布指令加的，固定版本）
  assert.equal(pkg.dependencies, undefined)
  assert.deepEqual(Object.keys(pkg.devDependencies || {}), ['electron', 'electron-builder'])
})
