'use strict'
// HE39、HE40：解释的可追溯性与可复现性。
// explain 只输出注册表里已验证过的结构化内容；医学断言与发布门禁同步。

const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('path')
const { health, createHarness, releaseRegistry, prototypeRegistry, SCENARIO_COVERAGE, loadSeeds, R01, R02, R05 } = require('./helpers.cjs')

const MIN = 60 * 1000

test('HE39: an explanation traces back to rule version, registry version, reason code, parameters and evidence', () => {
  const h = createHarness({ rules: [R01] })
  h.work(20 * MIN)
  const candidate = h.candidate(R01)
  const explanation = health.explain(candidate, h.registry)
  assert.equal(explanation.candidate_id, candidate.id)
  assert.equal(explanation.rule.id, R01)
  assert.equal(explanation.rule.version, '1.0.0-draft')
  assert.equal(explanation.registry_version, '1.0.0-draft')
  assert.equal(explanation.ruleset_version, '1.0.0-draft')
  assert.equal(explanation.reason_code, 'WORK_PROXY_INTERVAL_REACHED')
  assert.equal(explanation.trigger_basis, 'work_proxy_since_opportunity')
  assert.equal(explanation.estimate.estimated_work_ms, 20 * MIN)
  assert.deepEqual(explanation.unknowns, ['actual_sitting_ms', 'actual_screen_gaze_ms'])
  assert.deepEqual(explanation.parameters.map((parameter) => parameter.name), ['interval', 'goal_duration', 'distance_approx', 'offscreen_opportunity'])
  assert.deepEqual(explanation.parameters.map((parameter) => parameter.parameter_status), ['GUIDELINE', 'GUIDELINE', 'GUIDELINE', 'UX_POLICY'])
  assert.deepEqual(explanation.evidence.map((item) => item.id), ['E01', 'E02', 'E03', 'E04'])
  const registry = h.registry
  for (const item of explanation.evidence) {
    const record = registry.evidenceById.get(item.id)
    assert.equal(item.title, record.title)
    assert.equal(item.publisher, record.publisher)
    assert.equal(item.supports_claim, record.supports_claim)
    assert.equal(item.limitations, record.limitations)
    assert.equal(item.clinical_review_status, 'pending')
    assert.equal(item.source_check_status, 'source_checked')
  }
  assert.equal(explanation.clinical_review_status, 'pending')
  assert.equal(explanation.release_approved, false)
  assert.equal(explanation.mode, 'prototype')
  assert.ok(explanation.notice_codes.includes('WORK_PROXY_IS_NOT_MEASURED_BEHAVIOUR'))
  assert.ok(explanation.notice_codes.includes('TIMER_FINISHED_IS_NOT_COMPLETION'))
  assert.ok(explanation.notice_codes.includes('NOT_A_MEDICAL_DIAGNOSIS_OR_TREATMENT'))
  // 解释里除了注册表登记过的文本，没有自由生成的医学断言：每个 evidence 文本都逐字来自注册表。
  const texts = explanation.evidence.flatMap((item) => [item.supports_claim, item.limitations])
  for (const text of texts) assert.ok([...registry.evidenceById.values()].some((record) => record.supports_claim === text || record.limitations === text))
})

test('HE39: an explanation in release mode without approval carries no medical claim text', () => {
  const config = {
    rules: { [R01]: { enabled: true, overrides: { interval: 25 } } },
    applicability: { adult_general: true, movement_appropriate: true, fluid_restriction: false, reference_conditions_confirmed: true },
    sleep_plan: null, work_window: false,
  }
  const h = createHarness({ config, registry: releaseRegistry() })
  h.work(25 * MIN)
  const explanation = health.explain(h.candidate(R01), h.registry)
  assert.ok(explanation.evidence.every((item) => item.supports_claim === null && item.limitations === null))
  assert.ok(explanation.notice_codes.includes('CLAIMS_WITHHELD_PENDING_CLINICAL_REVIEW'))
  assert.equal(explanation.release_approved, false)
  assert.deepEqual(explanation.parameters.filter((parameter) => parameter.value !== null).map((parameter) => parameter.name), ['interval'])
  assert.equal(explanation.parameters.find((parameter) => parameter.name === 'interval').origin, 'user_preference')
})

test('HE39: explain does not invent evidence for a rule whose evidence was marked rejected', () => {
  const { evidence, rules } = loadSeeds()
  const h = createHarness({ rules: [R01], registry: prototypeRegistry({ evidence, rules }) })
  h.work(20 * MIN)
  const explanation = health.explain(h.candidate(R01), h.registry)
  assert.equal(explanation.evidence.length, rules.rules.find((rule) => rule.id === R01).evidence_ids.length)
})

test('HE40: the same synthetic event script always produces the same candidates (reproducible, no real waiting)', () => {
  const run = () => {
    const h = createHarness({ rules: [R01, R02] })
    const started = process.hrtime.bigint()
    h.work(30 * MIN)
    h.offer(R02, 'iv-1')
    h.send('SNOOZED', { intervention_id: 'iv-1', duration_ms: 300000 })
    h.clock.advance(300000)
    h.work(10 * MIN)
    h.send('ACTION_REPORTED', { action_id: 'a-1', action_kind: 'walking', attributes: { duration_ms: 5 * MIN } })
    const elapsedMs = Number(process.hrtime.bigint() - started) / 1e6
    return { candidates: h.evaluate().candidates, diagnostics: h.diagnostics, elapsedMs }
  }
  const first = run()
  const second = run()
  assert.deepEqual(first.candidates, second.candidates)
  assert.deepEqual(first.diagnostics, second.diagnostics)
  assert.equal(first.candidates.length, 1)
  assert.equal(first.candidates[0].rule_id, R01)
  assert.ok(first.elapsedMs < 2000, `40 virtual minutes and 5 more must not be waited out in real time (took ${first.elapsedMs.toFixed(1)} ms)`)
})

test('HE40: every delivery package scenario (S01–S16) is turned into executable assertions somewhere', () => {
  const fixtures = JSON.parse(fs.readFileSync(path.join(__dirname, 'fixtures', 'scenarios.json'), 'utf8'))
  assert.equal(fixtures.synthetic_only, true)
  assert.equal(fixtures.scenarios.length, 16)
  const ids = fixtures.scenarios.map((scenario) => scenario.id)
  for (const id of ids) {
    assert.ok(SCENARIO_COVERAGE[id], `${id} has no executable test`);
    const file = path.join(__dirname, SCENARIO_COVERAGE[id])
    assert.ok(fs.existsSync(file), `${id}: ${SCENARIO_COVERAGE[id]} exists`)
    const text = fs.readFileSync(file, 'utf8')
    assert.ok(text.includes(`${id} `) || text.includes(`${id}/`) || text.includes(`${id}:`), `${id} is named in ${SCENARIO_COVERAGE[id]}`)
  }
  // 每个登记的文件都真的存在，且没有把场景映射到不存在的文件。
  for (const file of new Set(Object.values(SCENARIO_COVERAGE))) assert.ok(fs.existsSync(path.join(__dirname, file)))
})

test('HE40: the reference view is part of evaluate output and never carries a deficit', () => {
  const h = createHarness({ rules: [R05] })
  const { reference } = h.evaluate()
  assert.equal(reference.rule_id, R05)
  assert.equal(reference.deficit_ml, null)
  assert.deepEqual(reference.reported.status, 'no_reports')
  assert.equal(reference.reported.direct_drinking_water_known_ml, null)
})
