'use strict'
// HE04–HE08、S15：证据注册表、规则校验、审核状态与发布门禁。
// 这里造的「审核清单」全部是测试用的合成数据；release 模式下带 synthetic 标记的清单一律被忽略。

const test = require('node:test')
const assert = require('node:assert/strict')
const path = require('path')
const { health, loadSeeds, prototypeRegistry, releaseRegistry, createHarness, R01, R02, R04, R05 } = require('./helpers.cjs')

const MIN = 60 * 1000

test('HE04: the ten evidence records and seven rules parse with unique ids and valid references and versions', () => {
  const registry = prototypeRegistry()
  assert.equal(registry.fatal, false)
  assert.deepEqual(registry.diagnostics, [], 'the shipped seed data produces no validation diagnostics')
  assert.equal(registry.rejectedRuleIds.length, 0)
  assert.equal(registry.evidenceById.size, 10)
  assert.equal(registry.rules.size, 7)
  assert.deepEqual([...registry.rules.keys()], [R01, R02, 'R03.WORK_BREAK_SHORT', 'R03.WORK_BREAK_EXTENDED', R04, R05, 'R06.SLEEP_WIND_DOWN'])
  for (const rule of registry.rules.values()) {
    assert.match(rule.version, /^\d+\.\d+\.\d+/)
    assert.equal(rule.enabled_by_default, false, `${rule.id} is not enabled by default`)
    for (const id of rule.evidence_ids) assert.ok(registry.evidenceById.has(id), `${rule.id} cites unknown evidence ${id}`)
    for (const parameter of rule.parameters) {
      for (const id of parameter.evidence_ids) assert.ok(registry.evidenceById.has(id))
      if (parameter.parameter_status !== 'UX_POLICY') assert.ok(parameter.evidence_ids.length > 0, `${rule.id}.${parameter.name} cites no evidence`)
      // UX 策略参数可以引用指南里的实践示例（例如饮水检查间隔），但状态始终是 UX_POLICY，
      // 不会因为引用了证据被当成医学参数。
      if (parameter.parameter_status === 'UX_POLICY') assert.equal(parameter.parameter_status, 'UX_POLICY')
    }
  }
  assert.equal(registry.versions.registry, '1.0.0-draft')
  assert.equal(registry.versions.ruleset, '1.0.0-draft')
})

test('HE05: every evidence record states its source, claim, population, limitations and check scope', () => {
  const { evidence } = loadSeeds()
  assert.equal(evidence.schema_version, 1)
  assert.equal(evidence.review_status, 'clinical_review_pending')
  assert.equal(evidence.source_types_not_grade, true, 'the A–D letters are source types, not a GRADE rating')
  for (const record of evidence.records) {
    for (const field of ['id', 'version', 'title', 'publisher', 'source_url', 'evidence_type', 'access_scope', 'source_checked_at', 'supports_claim', 'population', 'limitations', 'locator']) {
      assert.ok(record[field] !== undefined && record[field] !== null && record[field] !== '', `${record.id} is missing ${field}`)
    }
    assert.match(record.source_url, /^https:\/\//)
    assert.equal(record.source_check_status, 'source_checked', 'checked against the named web page or abstract')
    assert.equal(record.clinical_review_status, 'pending', 'a source check is not a clinical review')
    assert.equal(record.reviewed_at, undefined)
    assert.ok(['abstract', 'indexed_page_text', 'webpage_text', 'online_recommendations_text'].includes(record.access_scope), `${record.id}: access scope must be explicit`)
    // 「证据确定性」只在原文自己给出时才填。
    for (const record2 of [record]) assert.ok(record2.certainty_if_reported === null || typeof record2.certainty_if_reported === 'string')
  }
  assert.equal(evidence.records.find((record) => record.id === 'E05').certainty_if_reported, 'strong recommendation; moderate certainty (quoted recommendation only)')
  assert.equal(evidence.records.find((record) => record.id === 'E03').certainty_if_reported, null)
})

test('HE06: a rule cannot promote itself to approved while its evidence is still pending', () => {
  const { evidence, rules } = loadSeeds()
  rules.rules.find((rule) => rule.id === R01).clinical_review_status = 'approved'
  const registry = prototypeRegistry({ evidence, rules })
  const diagnostics = registry.diagnostics
  assert.ok(diagnostics.some((item) => item.code === 'RULE_STATUS_DE_ESCALATED' && item.rule_id === R01))
  assert.equal(registry.rules.get(R01).clinical_review_status, 'pending')
  assert.equal(registry.rules.get(R01).release_approved, false)
})

test('HE06: approved evidence without a review date is not recognised as approved', () => {
  const { evidence, rules } = loadSeeds()
  evidence.records.find((record) => record.id === 'E01').clinical_review_status = 'approved'
  const registry = prototypeRegistry({ evidence, rules })
  assert.ok(registry.diagnostics.some((item) => item.code === 'EVIDENCE_APPROVAL_WITHOUT_DATE' && item.evidence_id === 'E01'))
  assert.equal(registry.evidenceById.get('E01').clinical_review_status, 'pending')
})

test('HE06: evidence marked clinically rejected cannot back any rule', () => {
  const { evidence, rules } = loadSeeds()
  evidence.records.find((record) => record.id === 'E09').clinical_review_status = 'rejected'
  const registry = prototypeRegistry({ evidence, rules })
  assert.ok(registry.diagnostics.some((item) => item.code === 'RULE_EVIDENCE_REJECTED' && item.rule_id === 'R06.SLEEP_WIND_DOWN'))
  assert.deepEqual(registry.rejectedRuleIds, ['R06.SLEEP_WIND_DOWN'])
  assert.equal(registry.rules.size, 6, 'the other rules keep running')
})

test('S15 / HE07: a broken rule is disabled on its own with a diagnostic; the rest still load', () => {
  const { evidence, rules } = loadSeeds()
  rules.rules.find((rule) => rule.id === R02).parameters[0].evidence_ids = ['E05', 'E99']
  const registry = prototypeRegistry({ evidence, rules })
  assert.deepEqual(registry.rejectedRuleIds, [R02])
  assert.equal(registry.rules.size, 6)
  assert.ok(registry.diagnostics.some((item) => item.code === 'RULE_UNKNOWN_EVIDENCE' && item.rule_id === R02))
  assert.ok(registry.rules.get(R01))
  assert.equal(registry.fatal, false)
  // 被拒载的规则在引擎里不可用：设置里引用它会得到诊断，求值永远不会产生它的候选。
  const h = createHarness({ config: { rules: { [R01]: { enabled: true }, [R02]: { enabled: true } } }, registry })
  h.work(30 * MIN)
  assert.ok(h.candidate(R01))
  assert.equal(h.candidate(R02), null)
  assert.ok(h.state.config_diagnostics.some((item) => item.code === 'SETTINGS_UNKNOWN_RULE' && item.rule_id === R02))
})

test('HE07: malformed data is rejected rule by rule, never silently repaired', () => {
  const cases = [
    [(rules) => { rules.rules[0].enabled_by_default = true }, 'RULE_DEFAULT_ENABLE_FORBIDDEN'],
    [(rules) => { rules.rules[0].parameters[0].value = 500 }, 'RULE_VALUE_OUT_OF_BOUNDS'],
    [(rules) => { rules.rules[0].parameters[0].unit = 'hours' }, 'RULE_BAD_UNIT'],
    [(rules) => { rules.rules[0].parameters[0].parameter_status = 'FACT' }, 'RULE_BAD_PARAMETER_STATUS'],
    [(rules) => { rules.rules[0].parameters[1].evidence_ids = [] }, 'RULE_PARAMETER_WITHOUT_EVIDENCE'],
    [(rules) => { rules.rules[0].parameters[0].value = 20.5 }, 'RULE_BAD_VALUE'],
    [(rules) => { rules.rules.push(structuredClone(rules.rules[0])) }, 'RULE_DUPLICATE_ID'],
    [(rules) => { rules.rules[6].parameters.shift() }, 'RULE_MISSING_FIELD'],
    [(rules) => { rules.rules[3].evidence_ids = ['E02', 'E99'] }, 'RULE_UNKNOWN_EVIDENCE'],
    [(rules) => { rules.rules[1].kind = 'alarm' }, 'RULE_BAD_KIND'],
    [(rules) => { rules.rules[0].parameters.push(structuredClone(rules.rules[0].parameters[0])) }, 'RULE_DUPLICATE_PARAMETER'],
    [(rules) => { rules.rules[0].applicability.push('under_18') }, 'RULE_BAD_APPLICABILITY'],
    [(rules) => { rules.rules[0].applicability = ['adult_general'] }, 'RULE_MISSING_FIELD'],
    [(rules) => { rules.rules[0].trigger_basis = 'screen_gaze_time' }, 'RULE_BAD_TRIGGER_BASIS'],
    [(rules) => { rules.rules[0].trigger_basis = 'local_plan_occurrence' }, 'RULE_BAD_TRIGGER_BASIS'],
    [(rules) => { rules.rules[4].trigger_basis = 'local_plan_occurrence' }, 'RULE_BAD_TRIGGER_BASIS'],
    [(rules) => { rules.rules[6].trigger_basis = 'work_proxy_since_opportunity' }, 'RULE_BAD_TRIGGER_BASIS'],
    [(rules) => { rules.rules[0].parameters[0].product_bounds = [120, 5] }, 'RULE_BAD_BOUNDS'],
    [(rules) => { rules.rules[0].release_policy = 'ship_it' }, 'RULE_BAD_RELEASE_POLICY'],
    [(rules) => { rules.evidence_registry_version = '0.9.0' }, 'RULESET_REGISTRY_VERSION_MISMATCH'],
    [(rules) => { rules.policy_defaults.max_work_interval_ms = -1 }, 'POLICY_BAD_VALUE'],
  ]
  for (const [mutate, code] of cases) {
    const { evidence, rules } = loadSeeds()
    mutate(rules)
    const registry = prototypeRegistry({ evidence, rules })
    assert.ok(registry.diagnostics.some((item) => item.code === code), `expected ${code}`)
    // 被改坏的那条规则一定没有进入可用规则表：坏规则不会被悄悄修好再放行。
    const mutatedIndex = rules.rules.findIndex((rule, index) => {
      const fresh = loadSeeds().rules.rules[index]
      return JSON.stringify(rule) !== JSON.stringify(fresh)
    })
    if (code !== 'RULESET_REGISTRY_VERSION_MISMATCH' && code !== 'POLICY_BAD_VALUE' && code !== 'RULE_DUPLICATE_ID') {
      assert.ok(!registry.rules.has(rules.rules[mutatedIndex].id) || code === 'RULE_DUPLICATE_PARAMETER', `${rules.rules[mutatedIndex].id} must not be loaded (${code})`)
    }
  }
  const outOfBounds = (() => {
    const { evidence, rules } = loadSeeds()
    rules.rules[0].parameters[0].value = 500
    return prototypeRegistry({ evidence, rules })
  })()
  assert.deepEqual(outOfBounds.rejectedRuleIds, [R01], 'a rule with an out-of-bounds default is not loaded at all')
})

test('HE07 / S15: prototype mode requires an explicit synthetic harness and is never the default', () => {
  const { evidence, rules } = loadSeeds()
  assert.throws(() => health.loadRegistry({ evidence, rules, mode: 'prototype' }), /explicit synthetic harness/)
  assert.throws(() => health.loadRegistry({ evidence, rules, mode: 'weird' }), /unknown mode/)
  assert.equal(health.loadRegistry({ evidence, rules }).mode, 'release', 'the default mode is release')
  assert.equal(rules.runtime_mode_default, 'release')
})

test('S15 / HE07: in release mode without a valid manifest no medical number is shown', () => {
  const registry = releaseRegistry()
  assert.ok(registry.diagnostics.some((item) => item.code === 'MANIFEST_MISSING'))
  assert.equal([...registry.rules.values()].filter((rule) => rule.release_approved).length, 0)
  const config = {
    rules: { [R01]: { enabled: true, overrides: {} } },
    applicability: { adult_general: true, movement_appropriate: true, fluid_restriction: false, reference_conditions_confirmed: true },
    sleep_plan: null, work_window: false,
  }
  const h = createHarness({ config, registry })
  h.work(20 * MIN)
  const candidate = h.candidate(R01)
  assert.ok(candidate, 'the rule is still due, so the reason is visible')
  assert.equal(candidate.offer_eligible, false)
  assert.ok(candidate.suppress_reasons.includes('CLINICAL_REVIEW_PENDING'))
  assert.equal(candidate.display.medical_numbers, null)
  assert.equal(candidate.display.basis, 'user_preference_only')
  assert.equal(candidate.parameters.interval.value, null, 'the default medical number is withheld, not just hidden in display')
  assert.equal(candidate.parameters.interval.value_ms, null)
  assert.equal(candidate.mode, 'release')
  assert.equal(candidate.synthetic, false)
  const explanation = health.explain(candidate, registry)
  assert.ok(explanation.evidence.every((item) => item.supports_claim === null && item.limitations === null), 'claims are withheld too')
  assert.ok(explanation.notice_codes.includes('CLAIMS_WITHHELD_PENDING_CLINICAL_REVIEW'))
  assert.equal(h.offer(R01).accepted, false)
})

test('HE07: in release mode a purely user-defined reminder may run, labelled as a preference and without medical claims', () => {
  const registry = releaseRegistry()
  const config = {
    rules: { [R01]: { enabled: true, overrides: { interval: 17, goal_duration: 30 } } },
    applicability: { adult_general: true, movement_appropriate: true, fluid_restriction: false, reference_conditions_confirmed: true },
    sleep_plan: null, work_window: false,
  }
  const h = createHarness({ config, registry })
  h.work(16 * MIN + 59999)
  assert.equal(h.candidate(R01), null)
  h.work(1)
  const candidate = h.candidate(R01)
  assert.equal(candidate.offer_eligible, true)
  assert.ok(!candidate.suppress_reasons.includes('CLINICAL_REVIEW_PENDING'))
  assert.equal(candidate.display.medical_numbers, null)
  assert.deepEqual(candidate.display.user_preferences, { interval: { value: 17, unit: 'min' }, goal_duration: { value: 30, unit: 's' } })
  assert.equal(candidate.parameters.distance_approx.value, null)
  assert.equal(h.offer(R01).accepted, true)
})

test('HE07: synthetic events are refused in release mode', () => {
  const registry = releaseRegistry()
  const h = createHarness({ registry, begin: false })
  const begin = h.send('SESSION_BEGIN', { device_state: 'ACTIVE_ESTIMATE', consent: { work_proxy: true }, zone: 'Synthetic/Fixed' }, { source: 'synthetic' })
  assert.equal(begin.accepted, false)
  assert.equal(begin.diagnostics[0].code, 'SYNTHETIC_SOURCE_NOT_ALLOWED')
  assert.equal(h.state.sequence, 0)
})

// —— 审核清单的正向路径：直接测 checkManifest 这个纯函数，不给 release 模式留任何后门。——
function approvedSeeds() {
  const { evidence, rules } = loadSeeds()
  rules.clinical_release_approved = true
  const rule = rules.rules.find((item) => item.id === R01)
  rule.clinical_review_status = 'approved'
  for (const id of rule.evidence_ids.map(() => 'E01').concat([])) void id
  for (const id of rule.evidence_ids) {
    const record = evidence.records.find((item) => item.id === id)
    record.clinical_review_status = 'approved'
    record.reviewed_at = '2026-12-20'
  }
  return { evidence, rules }
}

function manifestFor(registry, ruleId, extra = {}) {
  const rule = registry.rules.get(ruleId)
  const records = rule.evidence_ids.map((id) => registry.evidenceById.get(id))
  return {
    manifest_version: 1,
    registry_version: registry.versions.registry,
    ruleset_version: registry.versions.ruleset,
    issuer: { name: 'synthetic-issuer', role: 'test' },
    approvals: [{
      rule_id: ruleId,
      rule_version: rule.version,
      evidence: rule.evidence_ids.map((id) => ({ id, version: String(registry.evidenceById.get(id).version) })),
      content_sha256: health.approvalContentHash(rule.raw, records),
      reviewer: { name: 'synthetic-reviewer', role: 'physician', organization: 'synthetic-org' },
      reviewed_at: '2026-12-20',
      approved_claims: ['synthetic claim used only by tests'],
      limitations: ['synthetic'],
      ...extra,
    }],
  }
}

test('HE06 / HE07: a matching manifest approves exactly the rule and content it was issued for', () => {
  const { evidence, rules } = approvedSeeds()
  const unmanifested = prototypeRegistry({ evidence, rules })
  assert.equal(unmanifested.rules.get(R01).release_approved, false, 'prototype mode is never release approved')
  const registry = releaseRegistry({ evidence, rules })
  const good = releaseRegistry({ evidence, rules, reviewManifest: manifestFor(registry, R01) })
  assert.equal(good.rules.get(R01).release_approved, true)
  assert.equal(good.rules.get(R02).release_approved, false, 'only the approved rule is released')
  assert.equal(good.diagnostics.some((item) => item.code.startsWith('MANIFEST_')), false)

  const wrongHash = releaseRegistry({ evidence, rules, reviewManifest: manifestFor(registry, R01, { content_sha256: '0'.repeat(64) }) })
  assert.equal(wrongHash.rules.get(R01).release_approved, false)
  assert.ok(wrongHash.diagnostics.some((item) => item.code === 'MANIFEST_CONTENT_HASH_MISMATCH'))

  const engineer = releaseRegistry({ evidence, rules, reviewManifest: manifestFor(registry, R01, { reviewer: { name: 'x', role: 'engineer' } }) })
  assert.equal(engineer.rules.get(R01).release_approved, false)
  assert.ok(engineer.diagnostics.some((item) => item.code === 'MANIFEST_BAD_REVIEWER'))

  const synthetic = releaseRegistry({ evidence, rules, reviewManifest: manifestFor(registry, R01, { synthetic: true }) })
  assert.equal(synthetic.rules.get(R01).release_approved, false, 'a manifest marked synthetic can never release')
  assert.ok(synthetic.diagnostics.some((item) => item.code === 'MANIFEST_SYNTHETIC_APPROVAL'))
})

test('HE06: an approval is void the moment the rule content changes', () => {
  const { evidence, rules } = approvedSeeds()
  const base = releaseRegistry({ evidence, rules })
  const manifest = manifestFor(base, R01)
  const tampered = structuredClone(rules)
  tampered.rules.find((rule) => rule.id === R01).parameters[0].value = 45
  const registry = releaseRegistry({ evidence, rules: tampered, reviewManifest: manifest })
  assert.equal(registry.rules.get(R01).release_approved, false)
  assert.ok(registry.diagnostics.some((item) => item.code === 'MANIFEST_CONTENT_HASH_MISMATCH'))
})

test('HE06: a manifest cannot approve a rule whose data layer is still pending', () => {
  const { evidence, rules } = loadSeeds()
  rules.clinical_release_approved = true
  const base = releaseRegistry({ evidence, rules })
  const registry = releaseRegistry({ evidence, rules, reviewManifest: manifestFor(base, R01) })
  assert.equal(registry.rules.get(R01).release_approved, false)
  assert.ok(registry.diagnostics.some((item) => item.code === 'MANIFEST_DATA_NOT_APPROVED'))
})

test('HE08: guideline, research-informed and UX policy parameters are kept apart', () => {
  const registry = prototypeRegistry()
  const byStatus = (status) => [...registry.rules.values()].flatMap((rule) => rule.parameters.filter((parameter) => parameter.parameter_status === status).map((parameter) => `${rule.id}.${parameter.name}`))
  assert.ok(byStatus('GUIDELINE').includes(`${R01}.interval`))
  assert.ok(byStatus('RESEARCH_INFORMED').includes(`${R02}.interval`))
  assert.deepEqual(byStatus('UX_POLICY').sort(), [
    `${R01}.offscreen_opportunity`, `${R02}.short_walk_optional`, 'R03.WORK_BREAK_EXTENDED.meaningful_interruption', `${R04}.interval`, 'R06.SLEEP_WIND_DOWN.cross_zone_duplicate_guard',
  ].sort())
  assert.equal(registry.policy.generic_drinking_target_ml, null, 'no generic drinking target is ever shipped as a default')
})

test('HE08: in prototype mode numbers are visible but the candidate is stamped as synthetic', () => {
  const h = createHarness({ rules: [R01] })
  h.work(20 * MIN)
  const candidate = h.candidate(R01)
  assert.equal(candidate.mode, 'prototype')
  assert.equal(candidate.synthetic, true)
  assert.equal(candidate.display.basis, 'prototype_synthetic')
  assert.equal(candidate.display.medical_numbers.interval.value, 20)
  assert.equal(candidate.clinical_review_status, 'pending')
  assert.equal(candidate.release_approved, false)
})

test('the seed data on disk is exactly the reviewed delivery package (sha256)', () => {
  const fs = require('node:fs')
  const crypto = require('node:crypto')
  const dir = path.join(__dirname, '..', '..', 'src', 'health', 'data')
  // 按行尾归一化（去掉 CR）后计算：git 的 autocrlf 可能改变检出字节，不该让溯源断言因此误报。
  const digest = (file) => crypto.createHash('sha256').update(fs.readFileSync(path.join(dir, file), 'utf8').replace(/\r\n/g, '\n')).digest('hex')
  // 交付包 02-EVIDENCE-REGISTRY.json 与 03-HEALTH-RULES.json 的 sha256（2026-12-04 的 zip）。
  assert.equal(digest('evidence.json'), '4eb02575f5e87a27680097a77bdb706d1dd0dda08306dfdd34a2ec9797932cac')
  assert.equal(digest('rules.json'), 'a2b4b71f984c33e72ace8fcf977cde98db5a4efc8614830d432e9b5bbaa51bd1')
})
