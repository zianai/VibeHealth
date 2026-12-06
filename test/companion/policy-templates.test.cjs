'use strict'
// 数据与白名单：策略种子、模板词典与交付包逐字节一致；载入校验 fail closed。
// 另含 G46 的场景覆盖核对：AS01–AS44 每个场景至少有一条可执行断言。

const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('fs')
const path = require('path')
const {
  ROOT, sha256File, candidate, R02, R04, R05, companion,
} = require('./helpers.cjs')

// 交付包 VibeHealth-Phase04-Companion-Agent.zip 里对应文件的 sha256。
const PACKAGE_HASHES = Object.freeze({
  'src/companion/data/scheduler-policy.json': '6d78c0644819393e71c32e1ed1ad56a0efdd911155842ad5bf7b91457bba1d0d',
  'test/companion/fixtures/scenarios.json': '56abe06fd95259732b79a4dec284dd5479e6fdec7a1d310daee2f97d29ca2534',
})

// 04-COMPANION-VOICE-AND-MODEL.md 词典的原文。文案只能从这里来。
const DICTIONARY = Object.freeze({
  EYE: '要不要把视线移到远处，休息一小会儿？',
  MOVE: '方便的话，起来活动活动。',
  SHORT_BREAK: '要不要离开屏幕，休息一会儿？',
  EXTENDED_BREAK: '可以安排一段稍长的离屏休息。',
  WATER: '水杯在手边的话，可以喝几口。',
  WIND_DOWN: '离你计划的休息时间不远了，要不要收尾？',
  MOVE_WITH_EYE: '起来走走，顺便看看远处吧。',
  BREAK_WITH_RELATED: '要不要一起离屏休息一会儿？',
  WITH_WATER_OPTION: '如果水杯在手边，也可以喝几口。',
  SNOOZE_ACK: '好，等你方便。',
  SKIP_ACK: '好呀。',
  TIMER_DONE: '计时结束。如果你愿意，可以确认刚才做了什么。',
  MANUAL_GENERIC: '要不要休息一下？',
  TASK_OPPORTUNITY: '任务正在运行，如果方便，可以休息一下。',
})

test('the policy seed and the scenario fixtures are byte-identical to the delivery package', () => {
  for (const [file, digest] of Object.entries(PACKAGE_HASHES)) {
    assert.equal(sha256File(path.join(ROOT, file)), digest, file)
  }
})

test('every default in the policy seed is a UX or engineering candidate with the documented value', () => {
  const { ok, policy } = companion.validatePolicy(companion.SEEDS.schedulerPolicy)
  assert.equal(ok, true)
  assert.equal(policy.parameter_status, 'UX_POLICY_NOT_MEDICAL')
  assert.deepEqual(policy.bounds.snooze_ms, [60000, 3600000])
  assert.equal(policy.defaults.offer_ttl_ms, 45000)
  assert.equal(policy.defaults.presenter_ack_timeout_ms, 2000)
  assert.equal(policy.defaults.max_auto_offers, 3)
  assert.equal(policy.defaults.rolling_window_ms, 3600000)
  assert.equal(policy.defaults.aging_ms, 600000)
  assert.equal(policy.defaults.model_enabled, false)
  assert.equal(policy.defaults.preference_persistence_opt_in, false)
  assert.equal(policy.defaults.history_opt_in, false)
})

test('a relaxed policy seed is rejected whole (fail closed)', () => {
  const relax = (mutate) => {
    const seed = structuredClone(companion.SEEDS.schedulerPolicy)
    mutate(seed)
    return companion.validatePolicy(seed)
  }
  for (const key of ['allow_work_proxy_offer_when_uncertain', 'skip_resets_exposure', 'timer_finishes_health_action',
    'model_can_change_rules', 'model_can_send_events', 'live_model_allowed', 'live_task_hint_allowed',
    'synthetic_release_allowed', 'persist_health_history_by_default', 'persist_preferences_by_default']) {
    assert.equal(relax((seed) => { seed.constraints[key] = true }).ok, false, key)
  }
  for (const key of ['no_medical_thresholds', 'only_current_eligible', 'no_predicted_due_without_authoritative_api', 'one_channel', 'no_replay', 'no_network']) {
    assert.equal(relax((seed) => { seed.constraints[key] = false }).ok, false, key)
    assert.equal(relax((seed) => { delete seed.constraints[key] }).ok, false, `${key} missing`)
  }
  assert.equal(relax((seed) => { seed.defaults.max_candidates_per_offer = 4 }).ok, false)
  assert.equal(relax((seed) => { seed.defaults.max_active_offers = 2 }).ok, false)
  assert.equal(relax((seed) => { seed.defaults.snooze_ms = 1000 }).ok, false)
  assert.equal(relax((seed) => { seed.schema_version = 2 }).ok, false)
})

test('overrides may tune UX values inside their bounds but never touch safety constraints', () => {
  const base = companion.SEEDS.schedulerPolicy
  assert.equal(companion.resolvePolicy(base, { snooze_ms: 60000 }).ok, true)
  assert.equal(companion.resolvePolicy(base, { snooze_ms: 3600000 }).ok, true)
  assert.equal(companion.resolvePolicy(base, { snooze_ms: 59999 }).error.code, 'SNOOZE_OUT_OF_BOUNDS')
  assert.equal(companion.resolvePolicy(base, { snooze_ms: 3600001 }).error.code, 'SNOOZE_OUT_OF_BOUNDS')
  for (const key of ['allow_work_proxy_offer_when_uncertain', 'no_network', 'live_model_allowed', 'preference_persistence_opt_in', 'max_candidates_per_offer']) {
    assert.equal(companion.resolvePolicy(base, { [key]: true }).error.code, 'POLICY_OVERRIDE_NOT_ALLOWED', key)
  }
  // 覆盖值不改动种子本身
  assert.equal(companion.resolvePolicy(base, { cooldown_ms: 1000 }).policy.defaults.cooldown_ms, 1000)
  assert.equal(companion.SEEDS.schedulerPolicy.defaults.cooldown_ms, 300000)
  assert.equal(Object.isFrozen(companion.SEEDS.schedulerPolicy), false)
})

test('templates: the 14 approved IDs carry exactly the dictionary copy', () => {
  const { ok, registry } = companion.createTemplateRegistry(companion.SEEDS.templates)
  assert.equal(ok, true)
  assert.deepEqual(registry.list.map((item) => item.id).sort(), Object.keys(DICTIONARY).sort())
  for (const template of registry.list) {
    assert.equal(template.text, DICTIONARY[template.id], template.id)
    assert.equal(/[0-9０-９]/.test(template.text), false, `${template.id} carries a digit`)
  }
  assert.equal(registry.byId.get('TASK_OPPORTUNITY').category, 'synthetic_only')
})

test('templates: blaming, claiming or numeric copy is refused at load time', () => {
  const withTemplate = (text, extra = {}) => {
    const seed = structuredClone(companion.SEEDS.templates)
    seed.templates.push({ id: 'EXTRA_X', category: 'offer', rules: [R02], combo: 'single', text, ...extra })
    return companion.createTemplateRegistry(seed)
  }
  for (const text of [
    '你应该起来活动', // 指责
    '你已久坐 45 分钟', // 事实断言 + 数字
    '已保护视力', // 捏造的完成状态
    '方便的话，起来活动活动。', // 合法
  ]) {
    const result = withTemplate(text)
    if (text === '方便的话，起来活动活动。') assert.equal(result.ok, true)
    else assert.equal(result.ok, false, text)
  }
  assert.equal(withTemplate('好', { id: 'bad id' }).ok, false)
  assert.equal(withTemplate('好', { category: 'unknown' }).ok, false)
  const missing = structuredClone(companion.SEEDS.templates)
  missing.templates = missing.templates.filter((item) => item.id !== 'WIND_DOWN')
  assert.equal(companion.createTemplateRegistry(missing).error.code, 'TEMPLATE_MISSING')
})

test('the template registry never renders a synthetic-only template in release', () => {
  const { registry } = companion.createTemplateRegistry(companion.SEEDS.templates)
  const bundle = { primary: candidate(R02, { mode: 'release', release_approved: true, userPreference: ['interval'] }), related: [], rule_ids: [R02], candidate_ids: [] }
  assert.equal(companion.pickOfferTemplate(registry, bundle, { mode: 'release', taskHint: { kind: 'running' } }), 'MOVE')
  assert.equal(companion.pickOfferTemplate(registry, bundle, { mode: 'prototype', taskHint: { kind: 'running' } }), 'TASK_OPPORTUNITY')
  // release + 未批准：没有计时选项（默认数值不外泄）
  const unapproved = candidate(R02, { mode: 'release', release_approved: false, userPreference: ['interval'] })
  assert.deepEqual(companion.timerOptionsFor(unapproved), [])
  assert.deepEqual(companion.timerOptionsFor(candidate(R02)), [60000, 120000, 300000])
})

test('G46 scenario coverage: every fixture AS01-AS44 is executed by at least one test', () => {
  const ids = new Set()
  for (const file of fs.readdirSync(__dirname).filter((name) => name.endsWith('.test.cjs'))) {
    const source = fs.readFileSync(path.join(__dirname, file), 'utf8')
    for (const match of source.matchAll(/\[AS(\d{2})\]/g)) ids.add(Number(match[1]))
  }
  const missing = []
  for (let n = 1; n <= 44; n += 1) if (!ids.has(n)) missing.push(`AS${String(n).padStart(2, '0')}`)
  assert.deepEqual(missing, [])
})

test('the scenario fixture file itself still declares the 44 design vectors', () => {
  const fixtures = JSON.parse(fs.readFileSync(path.join(__dirname, 'fixtures', 'scenarios.json'), 'utf8'))
  assert.equal(fixtures.fixtures.length, 44)
  assert.deepEqual(fixtures.fixtures.map((item) => item.id), Array.from({ length: 44 }, (_, i) => `AS${String(i + 1).padStart(2, '0')}`))
})

test('[AS06] reference-only rules never enter a plan, and conflicting episodes block the rule', () => {
  const { planProposal } = companion
  const policy = companion.loadSeeds().policy
  const reference = { ...candidate(R04), id: `${R05}/s1/episode-0`, rule_id: R05, kind: 'reference_only' }
  const health = {
    session_active: true, session_id: 's1', mode: 'prototype', revision: 1, consent: { work_proxy: true, history_opt_in: false, notifications: false },
    modes: { quiet: false, focus: false, pause: false, hidden: false },
    candidates: [candidate(R02), reference, candidate(R02, { id: 'R02.MOVEMENT_BREAK/s1/episode-0-dup' })],
  }
  const snapshot = {
    device_state: 'ACTIVE_ESTIMATE', work_window: true, consent: { work_proxy: true, history_opt_in: false, notifications: false },
    modes: { quiet: false, focus: false, pause: false, hidden: false }, blockers: [], reason_codes: [],
    observation_open: true, candidate_gate: true, legacy_gate: { accepted_new_semantics: true },
  }
  const planned = planProposal({ health, context: snapshot, mode: 'prototype', policy, ledger: {}, firstSeen: {}, now: 0 })
  // 同一规则两个 episode：不猜，整条规则暂不展示
  assert.equal(planned.proposal, null)
  assert.ok(planned.waiting.some((item) => item.reasons.includes('RULE_EPISODE_CONFLICT')))
  health.candidates = [candidate(R02), reference]
  const clean = planProposal({ health, context: snapshot, mode: 'prototype', policy, ledger: {}, firstSeen: {}, now: 0 })
  assert.deepEqual(clean.proposal.candidate_ids, [candidate(R02).id])
  assert.ok(clean.waiting.some((item) => item.reasons.includes('REFERENCE_ONLY')))
})
