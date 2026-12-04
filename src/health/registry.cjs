'use strict'
/**
 * Health Engine 证据注册表与规则校验。
 *
 * 三件事：
 *   1. 校验证据记录与规则的结构、外键、单位、取值范围、版本。
 *   2. 对坏规则 fail closed：受影响的规则被禁用并给出机器可读诊断，其余合法规则照常可用。
 *   3. 发布门禁：release 模式下，只有「数据层已批准 + 审核清单逐项匹配内容哈希」的规则
 *      才允许输出带医学出处的数值。工程人员不能凭空造出批准——合成清单在 release
 *      模式下一律忽略。
 *
 * 模式：
 *   - prototype：只允许显式的合成测试装置使用（syntheticHarness: true），事件来源限合成。
 *   - release（默认）：真实运行的拟用模式。没有有效批准 → 医学数值不可展示。
 */

const { createHash } = require('node:crypto')

const SCHEMA_VERSION = 1
const MODES = ['prototype', 'release']
const PARAMETER_STATUSES = ['GUIDELINE', 'RESEARCH_INFORMED', 'UX_POLICY']
const UNITS = ['min', 's', 'm', 'mL/day', 'h']
const RULE_KINDS = ['reminder', 'calendar_reminder', 'reference_only']
const CLINICAL_STATUSES = ['pending', 'approved', 'rejected']
const ENABLE_POLICIES = ['recommend_then_confirm', 'opt_in']
const RELEASE_POLICIES = ['requires_signed_review_manifest']
const RULE_ID_RE = /^R\d{2}\.[A-Z][A-Z0-9_]{1,40}$/
// 引擎认识的适用性条件与触发依据。数据里出现别的值，规则在载入时就被拒，不留到运行期。
const APPLICABILITY_CONDITIONS = [
  'adult_general', 'user_enabled', 'explicit_opt_in', 'authorized_work_proxy_or_manual',
  'movement_appropriate_or_user_selected_alternative', 'fluid_restriction_not_applicable',
  'user_defined_work_window_or_manual_session', 'reference_conditions_confirmed', 'valid_user_sleep_plan_and_zone',
]
const TRIGGER_BASES = [
  'work_proxy_since_opportunity', 'work_proxy_since_offscreen_break', 'work_proxy_since_meaningful_offscreen',
  'eligible_work_proxy_since_drink_or_enable', 'local_plan_occurrence', 'none',
]
// 能驱动「工作类提醒」的触发依据。
const WORK_TRIGGER_BASES = TRIGGER_BASES.filter((basis) => basis !== 'local_plan_occurrence' && basis !== 'none')
const SEMVER_RE = /^\d+\.\d+\.\d+([-+][0-9A-Za-z.-]+)?$/
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/
const REVIEWER_ROLES = ['physician', 'clinical_reviewer', 'medical_reviewer']

const UNIT_MS = { min: 60 * 1000, s: 1000, h: 3600 * 1000, m: 1, 'mL/day': 1 }

function isPlainObject(value) {
  return !!value && typeof value === 'object' && !Array.isArray(value)
}

function isFiniteNumber(value) {
  return typeof value === 'number' && Number.isFinite(value)
}

// 稳定的 JSON 序列化：键排序。用于内容哈希与事件指纹。
function canonicalJson(value) {
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(',')}]`
  if (isPlainObject(value)) {
    return `{${Object.keys(value).sort().map((key) => `${JSON.stringify(key)}:${canonicalJson(value[key])}`).join(',')}}`
  }
  return JSON.stringify(value === undefined ? null : value)
}

function sha256(text) {
  return createHash('sha256').update(text).digest('hex')
}

// 一条规则连同它引用的证据记录的内容摘要。规则或证据任何一处改动，摘要都会变。
function approvalContentHash(rule, evidenceRecords) {
  const evidence = [...evidenceRecords].sort((a, b) => (a.id < b.id ? -1 : 1))
  return sha256(canonicalJson({ rule, evidence }))
}

function diagnostic(code, message, extra) {
  return { code, message, ...extra }
}

function validateEvidenceRegistry(evidence, diagnostics) {
  if (!isPlainObject(evidence)) {
    diagnostics.push(diagnostic('EVIDENCE_REGISTRY_MISSING', 'evidence registry must be an object'))
    return { version: null, byId: new Map() }
  }
  if (evidence.schema_version !== SCHEMA_VERSION) diagnostics.push(diagnostic('EVIDENCE_BAD_SCHEMA', 'unsupported evidence schema_version'))
  if (typeof evidence.registry_version !== 'string' || !SEMVER_RE.test(evidence.registry_version)) {
    diagnostics.push(diagnostic('EVIDENCE_BAD_VERSION', 'registry_version must be semver'))
  }
  const byId = new Map()
  for (const entry of Array.isArray(evidence.records) ? evidence.records : []) {
    let record = entry
    const where = { evidence_id: record && record.id }
    if (!isPlainObject(record) || typeof record.id !== 'string' || !/^E\d{2,}$/.test(record.id)) {
      diagnostics.push(diagnostic('EVIDENCE_BAD_ID', 'evidence record has no valid id', where))
      continue
    }
    if (byId.has(record.id)) {
      diagnostics.push(diagnostic('EVIDENCE_DUPLICATE_ID', 'duplicate evidence id', where))
      continue
    }
    if (!SEMVER_RE.test(String(record.version))) diagnostics.push(diagnostic('EVIDENCE_BAD_VERSION', 'evidence version must be semver', where))
    for (const field of ['title', 'publisher', 'source_url', 'supports_claim', 'population', 'limitations', 'locator', 'evidence_type', 'access_scope']) {
      if (typeof record[field] !== 'string' || !record[field].trim()) diagnostics.push(diagnostic('EVIDENCE_MISSING_FIELD', `evidence field "${field}" is required`, where))
    }
    if (typeof record.source_url === 'string' && !/^https:\/\//.test(record.source_url)) {
      diagnostics.push(diagnostic('EVIDENCE_BAD_URL', 'source_url must be an https URL', where))
    }
    if (!DATE_RE.test(String(record.source_checked_at))) diagnostics.push(diagnostic('EVIDENCE_BAD_CHECK_DATE', 'source_checked_at must be YYYY-MM-DD', where))
    if (!['source_checked', 'unchecked'].includes(record.source_check_status)) diagnostics.push(diagnostic('EVIDENCE_BAD_CHECK_STATUS', 'unknown source_check_status', where))
    if (!CLINICAL_STATUSES.includes(record.clinical_review_status)) diagnostics.push(diagnostic('EVIDENCE_BAD_CLINICAL_STATUS', 'unknown clinical_review_status', where))
    // 已通过临床审核的记录必须留下审核日期；没有日期的「已批准」不被承认。
    if (record.clinical_review_status === 'approved' && !DATE_RE.test(String(record.reviewed_at))) {
      diagnostics.push(diagnostic('EVIDENCE_APPROVAL_WITHOUT_DATE', 'approved evidence must carry reviewed_at', where))
      record = { ...record, clinical_review_status: 'pending' }
    }
    if (record.clinical_review_status === 'rejected') diagnostics.push(diagnostic('EVIDENCE_REJECTED', 'evidence record is clinically rejected and cannot back any rule', where))
    byId.set(record.id, record)
  }
  return { version: evidence.registry_version, byId }
}

function validateParameter(ruleId, parameter, evidenceById, index, diagnostics) {
  const where = { rule_id: ruleId, parameter: parameter && parameter.name }
  if (!isPlainObject(parameter) || typeof parameter.name !== 'string' || !/^[a-z][a-z0-9_]*$/.test(parameter.name)) {
    diagnostics.push(diagnostic('RULE_BAD_PARAMETER', `parameter #${index} has no valid name`, where))
    return null
  }
  if (!UNITS.includes(parameter.unit)) {
    diagnostics.push(diagnostic('RULE_BAD_UNIT', `parameter "${parameter.name}" has unknown unit`, where))
    return null
  }
  const arrayOk = parameter.unit === 'mL/day' && Array.isArray(parameter.value)
    && parameter.value.length > 0 && parameter.value.every(isFiniteNumber)
  if (!(arrayOk || isFiniteNumber(parameter.value))) {
    diagnostics.push(diagnostic('RULE_BAD_VALUE', `parameter "${parameter.name}" value must be a finite number`, where))
    return null
  }
  if (!PARAMETER_STATUSES.includes(parameter.parameter_status)) {
    diagnostics.push(diagnostic('RULE_BAD_PARAMETER_STATUS', `parameter "${parameter.name}" has unknown parameter_status`, where))
    return null
  }
  const ids = Array.isArray(parameter.evidence_ids) ? parameter.evidence_ids : []
  if (ids.some((id) => !evidenceById.has(id))) {
    diagnostics.push(diagnostic('RULE_UNKNOWN_EVIDENCE', `parameter "${parameter.name}" references unknown evidence`, { ...where, evidence_ids: ids }))
    return null
  }
  // 带医学来源的参数必须挂证据；UX 策略参数不冒充有证据。
  if (parameter.parameter_status !== 'UX_POLICY' && ids.length === 0) {
    diagnostics.push(diagnostic('RULE_PARAMETER_WITHOUT_EVIDENCE', `parameter "${parameter.name}" claims ${parameter.parameter_status} but cites no evidence`, where))
    return null
  }
  // UX 策略参数允许引用指南里的实践示例（例如饮水检查间隔引用指南的「每 1–2 小时一杯」），
  // 但它的状态始终是 UX_POLICY，不会因为引用了证据而被当成医学参数。
  if (parameter.product_bounds !== null && parameter.product_bounds !== undefined) {
    const bounds = parameter.product_bounds
    if (!Array.isArray(bounds) || bounds.length !== 2 || !bounds.every(isFiniteNumber) || !(bounds[0] <= bounds[1])) {
      diagnostics.push(diagnostic('RULE_BAD_BOUNDS', `parameter "${parameter.name}" has malformed product_bounds`, where))
      return null
    }
    const values = arrayOk ? parameter.value : [parameter.value]
    if (values.some((value) => value < bounds[0] || value > bounds[1])) {
      diagnostics.push(diagnostic('RULE_VALUE_OUT_OF_BOUNDS', `parameter "${parameter.name}" default is outside its own product_bounds`, where))
      return null
    }
  }
  // 整数单位的值必须是整数（min、s、h），避免出现 20.5 分钟这类配置。
  if (['min', 's', 'h'].includes(parameter.unit) && !Number.isSafeInteger(parameter.value)) {
    diagnostics.push(diagnostic('RULE_BAD_VALUE', `parameter "${parameter.name}" must be an integer in ${parameter.unit}`, where))
    return null
  }
  const ms = arrayOk ? null : parameter.value * UNIT_MS[parameter.unit]
  return {
    name: parameter.name,
    value: parameter.value,
    unit: parameter.unit,
    parameter_status: parameter.parameter_status,
    evidence_ids: ids,
    notes: typeof parameter.notes === 'string' ? parameter.notes : '',
    product_bounds: parameter.product_bounds === undefined ? null : parameter.product_bounds,
    value_ms: ms,
  }
}

function validateRule(raw, evidenceById, expectedRegistryVersion, diagnostics) {
  const where = { rule_id: raw && raw.id }
  const failWith = (code, message, fatal) => {
    diagnostics.push(diagnostic(code, message, { ...where, fatal: !!fatal }))
    return null
  }
  if (!isPlainObject(raw) || typeof raw.id !== 'string' || !RULE_ID_RE.test(raw.id)) return failWith('RULE_BAD_ID', 'rule has no valid id', true)
  if (!RULE_KINDS.includes(raw.kind)) return failWith('RULE_BAD_KIND', 'rule kind is unknown')
  if (!SEMVER_RE.test(String(raw.version))) return failWith('RULE_BAD_VERSION', 'rule version must be semver')
  if (raw.clinical_release_approved === true && raw.clinical_review_status !== 'approved') return failWith('RULE_APPROVAL_INCONSISTENT', 'clinical_release_approved without approved status')
  if (!ENABLE_POLICIES.includes(raw.enable_policy)) return failWith('RULE_BAD_ENABLE_POLICY', 'enable_policy is unknown')
  if (!RELEASE_POLICIES.includes(raw.release_policy)) return failWith('RULE_BAD_RELEASE_POLICY', 'release_policy is unknown')
  if (!CLINICAL_STATUSES.includes(raw.clinical_review_status)) return failWith('RULE_BAD_CLINICAL_STATUS', 'clinical_review_status is unknown')
  if (raw.enabled_by_default !== false) return failWith('RULE_DEFAULT_ENABLE_FORBIDDEN', 'no rule may be enabled by default; every rule needs user confirmation')
  if (typeof raw.trigger_basis !== 'string' || !raw.trigger_basis) return failWith('RULE_MISSING_FIELD', 'trigger_basis is required')
  if (!TRIGGER_BASES.includes(raw.trigger_basis)) return failWith('RULE_BAD_TRIGGER_BASIS', `unknown trigger_basis "${raw.trigger_basis}"`)
  if (raw.kind === 'calendar_reminder' && raw.trigger_basis !== 'local_plan_occurrence') return failWith('RULE_BAD_TRIGGER_BASIS', 'a calendar reminder must use trigger_basis local_plan_occurrence')
  if (raw.kind === 'reminder' && !WORK_TRIGGER_BASES.includes(raw.trigger_basis)) {
    return failWith('RULE_BAD_TRIGGER_BASIS', `trigger_basis "${raw.trigger_basis}" cannot drive a work reminder`)
  }
  if (typeof raw.action !== 'string' || !raw.action) return failWith('RULE_MISSING_FIELD', 'action is required')
  if (typeof raw.completion_condition !== 'string' || !raw.completion_condition) return failWith('RULE_MISSING_FIELD', 'completion_condition is required')
  if (!Array.isArray(raw.applicability) || raw.applicability.length === 0) return failWith('RULE_MISSING_FIELD', 'applicability is required')
  if (raw.applicability.some((condition) => !APPLICABILITY_CONDITIONS.includes(condition))) {
    return failWith('RULE_BAD_APPLICABILITY', 'applicability names a condition the engine does not know')
  }
  // 任何可被邀请的规则都必须以「用户启用」为前提；参考量也一样。
  if (raw.applicability.includes('user_enabled') === false && raw.applicability.includes('explicit_opt_in') === false) {
    return failWith('RULE_MISSING_FIELD', 'every rule must require the user to enable it')
  }
  if (raw.kind === 'reference_only' ? raw.trigger_basis !== 'none' : raw.trigger_basis === 'none') {
    return failWith('RULE_BAD_TRIGGER_BASIS', 'only reference_only rules may have trigger_basis none')
  }
  if (!Array.isArray(raw.evidence_ids) || raw.evidence_ids.some((id) => !evidenceById.has(id))) {
    return failWith('RULE_UNKNOWN_EVIDENCE', 'rule references unknown evidence')
  }
  const cited = raw.evidence_ids.map((id) => evidenceById.get(id))
  // 状态不得被自动升级：规则声称已批准，但它引用的证据只要有一条不是已批准，规则就退回 pending。
  let clinicalStatus = raw.clinical_review_status
  if (clinicalStatus === 'approved' && cited.some((record) => record.clinical_review_status !== 'approved')) {
    diagnostics.push(diagnostic('RULE_STATUS_DE_ESCALATED', 'rule claims approval but cites evidence that is not clinically approved; rule kept pending', where))
    clinicalStatus = 'pending'
  }
  if (cited.some((record) => record.clinical_review_status === 'rejected')) return failWith('RULE_EVIDENCE_REJECTED', 'rule cites clinically rejected evidence')
  if (!Array.isArray(raw.parameters) || raw.parameters.length === 0) return failWith('RULE_MISSING_FIELD', 'parameters are required')
  const parameters = []
  const names = new Set()
  raw.parameters.forEach((parameter, index) => {
    const checked = validateParameter(raw.id, parameter, evidenceById, index, diagnostics)
    if (!checked) return
    if (names.has(checked.name)) {
      diagnostics.push(diagnostic('RULE_DUPLICATE_PARAMETER', `duplicate parameter "${checked.name}"`, where))
      return
    }
    names.add(checked.name)
    parameters.push(checked)
  })
  if (parameters.length !== raw.parameters.length) return null
  return {
    id: raw.id,
    prd_id: raw.prd_id || null,
    version: raw.version,
    name: typeof raw.name === 'string' ? raw.name : raw.id,
    kind: raw.kind,
    enabled_by_default: false,
    enable_policy: raw.enable_policy,
    trigger_basis: raw.trigger_basis,
    parameters,
    parameterByName: Object.fromEntries(parameters.map((parameter) => [parameter.name, parameter])),
    evidence_ids: [...raw.evidence_ids],
    applicability: [...raw.applicability],
    action: raw.action,
    completion_condition: raw.completion_condition,
    merge_family: raw.merge_family === undefined ? null : raw.merge_family,
    clinical_review_status: clinicalStatus,
    release_policy: raw.release_policy,
    // 发布门禁的结论由 checkApproval 填写。
    release_approved: false,
    raw,
  }
}

/**
 * 审核清单校验。清单里每条批准必须：版本对得上、证据清单对得上、内容哈希对得上、
 * 审核人与日期齐全、批准的断言非空。任何一项不符，这条批准无效。
 * 带 synthetic 标记的批准在任何情况下都无效——这里没有留任何放行合成清单的开关。
 * 返回 { approvals: Map<ruleId, approval>, diagnostics }。
 */
function checkManifest(manifest, rules, evidenceById, versions) {
  const diagnostics = []
  const approvals = new Map()
  const reject = (code, message, where) => diagnostics.push(diagnostic(code, message, where || {}))
  if (!isPlainObject(manifest)) {
    reject('MANIFEST_MISSING', 'no review manifest: no rule is approved for medical output in release mode')
    return { approvals, diagnostics }
  }
  if (manifest.manifest_version !== SCHEMA_VERSION) reject('MANIFEST_BAD_VERSION', 'unsupported manifest_version')
  if (manifest.registry_version !== versions.registry || manifest.ruleset_version !== versions.ruleset) {
    reject('MANIFEST_VERSION_MISMATCH', 'manifest was issued for a different registry or ruleset version')
  }
  if (!isPlainObject(manifest.issuer) || !manifest.issuer.name) reject('MANIFEST_NO_ISSUER', 'manifest has no issuer')
  for (const approval of Array.isArray(manifest.approvals) ? manifest.approvals : []) {
    const where = { rule_id: approval && approval.rule_id }
    if (!isPlainObject(approval)) { reject('MANIFEST_BAD_APPROVAL', 'approval entry is not an object'); continue }
    if (approval.synthetic === true) {
      reject('MANIFEST_SYNTHETIC_APPROVAL', 'synthetic approval ignored', where)
      continue
    }
    const rule = rules.get(approval.rule_id)
    if (!rule) { reject('MANIFEST_UNKNOWN_RULE', 'approval names a rule that is not loaded', where); continue }
    if (approval.rule_version !== rule.version) { reject('MANIFEST_RULE_VERSION_MISMATCH', 'approval was written for another rule version', where); continue }
    const expectedEvidence = rule.evidence_ids.map((id) => ({ id, version: String(evidenceById.get(id).version) }))
    const given = Array.isArray(approval.evidence) ? approval.evidence : []
    const sameEvidence = given.length === expectedEvidence.length
      && expectedEvidence.every((item) => given.some((other) => other.id === item.id && String(other.version) === item.version))
    if (!sameEvidence) { reject('MANIFEST_EVIDENCE_MISMATCH', 'approval covers a different set or version of evidence', where); continue }
    if (approval.content_sha256 !== approvalContentHash(rule.raw, rule.evidence_ids.map((id) => evidenceById.get(id)))) {
      reject('MANIFEST_CONTENT_HASH_MISMATCH', 'rule or evidence changed after this approval was issued', where)
      continue
    }
    const reviewer = approval.reviewer
    if (!isPlainObject(reviewer) || typeof reviewer.name !== 'string' || !reviewer.name.trim() || !REVIEWER_ROLES.includes(reviewer.role)) {
      reject('MANIFEST_BAD_REVIEWER', 'approval lacks an identifiable clinical reviewer', where)
      continue
    }
    if (!DATE_RE.test(String(approval.reviewed_at))) { reject('MANIFEST_NO_REVIEW_DATE', 'approval lacks reviewed_at', where); continue }
    if (!Array.isArray(approval.approved_claims) || approval.approved_claims.length === 0) {
      reject('MANIFEST_NO_CLAIMS', 'approval does not state which claims it approves', where)
      continue
    }
    if (rule.clinical_review_status !== 'approved' || !rule.clinical_release_approved) {
      reject('MANIFEST_DATA_NOT_APPROVED', 'manifest approves a rule whose data layer is still pending', where)
      continue
    }
    approvals.set(rule.id, approval)
  }
  return { approvals, diagnostics }
}

/**
 * 载入并校验注册表。
 * @param evidence   证据注册表 JSON（src/health/data/evidence.json）
 * @param rules      规则集 JSON（src/health/data/rules.json）
 * @param reviewManifest  审核清单；release 模式下缺它就没有任何规则获准输出医学数值
 * @param mode       'release'（默认）| 'prototype'
 * @param syntheticHarness  prototype 模式必须显式为 true
 */
function loadRegistry({ evidence, rules, reviewManifest = null, mode = 'release', syntheticHarness = false } = {}) {
  if (!MODES.includes(mode)) throw new Error(`loadRegistry: unknown mode "${mode}"`)
  if (mode === 'prototype' && syntheticHarness !== true) {
    throw new Error('loadRegistry: prototype mode is only allowed with an explicit synthetic harness')
  }
  const diagnostics = []
  const checkedEvidence = validateEvidenceRegistry(evidence, diagnostics)
  const versions = { registry: checkedEvidence.version, ruleset: isPlainObject(rules) ? rules.ruleset_version : null }
  if (!isPlainObject(rules)) {
    diagnostics.push(diagnostic('RULESET_MISSING', 'rules must be an object'))
    return {
      mode, synthetic: mode === 'prototype', versions, rules: new Map(), evidenceById: checkedEvidence.byId,
      clinicalReleaseApproved: false, rejectedRuleIds: [], diagnostics, fatal: true,
    }
  }
  if (rules.schema_version !== SCHEMA_VERSION) diagnostics.push(diagnostic('RULESET_BAD_SCHEMA', 'unsupported rules schema_version'))
  if (!SEMVER_RE.test(String(rules.ruleset_version))) diagnostics.push(diagnostic('RULESET_BAD_VERSION', 'ruleset_version must be semver'))
  if (rules.evidence_registry_version !== versions.registry) {
    diagnostics.push(diagnostic('RULESET_REGISTRY_VERSION_MISMATCH', 'ruleset was written for another evidence registry version'))
  }
  if (rules.runtime_mode_default !== 'release') {
    diagnostics.push(diagnostic('RULESET_DEFAULT_MODE_NOT_RELEASE', 'runtime_mode_default must be release'))
  }
  const clinicalReleaseApproved = rules.clinical_release_approved === true
  // 工程策略默认值（间隔上限、不确定阈值等）。全部是 UX/工程参数，不是临床阈值。
  const policy = {}
  const rawPolicy = isPlainObject(rules.policy_defaults) ? rules.policy_defaults : {}
  for (const key of ['max_work_interval_ms', 'inactivity_uncertainty_ms', 'snooze_ms', 'merge_window_ms', 'cooldown_ms']) {
    const value = rawPolicy[key]
    if (!Number.isSafeInteger(value) || value <= 0) {
      diagnostics.push(diagnostic('POLICY_BAD_VALUE', `policy_defaults.${key} must be a positive safe integer`, { policy_key: key }))
      policy[key] = null
    } else policy[key] = value
  }
  policy.history_opt_in_default = rawPolicy.history_opt_in === true
  policy.generic_drinking_target_ml = null // 参考量只能由用户主动选择；数据里即使写了值也不采信。
  const map = new Map()
  const rejectedRuleIds = []
  for (const raw of Array.isArray(rules.rules) ? rules.rules : []) {
    const rule = validateRule(raw, checkedEvidence.byId, versions.registry, diagnostics)
    if (!rule) {
      // fail closed：这条规则被拒载，其余规则照常可用。
      if (isPlainObject(raw) && typeof raw.id === 'string') rejectedRuleIds.push(raw.id)
      continue
    }
    if (map.has(rule.id)) {
      diagnostics.push(diagnostic('RULE_DUPLICATE_ID', 'duplicate rule id', { rule_id: rule.id }))
      map.delete(rule.id)
      rejectedRuleIds.push(rule.id)
      continue
    }
    rule.clinical_release_approved = clinicalReleaseApproved && rule.clinical_review_status === 'approved'
    map.set(rule.id, rule)
  }
  // 日历规则必须有提前量参数，否则没法算提醒窗口。
  for (const rule of [...map.values()]) {
    if (rule.kind === 'calendar_reminder' && !rule.parameterByName.lead_time) {
      diagnostics.push(diagnostic('RULE_MISSING_FIELD', 'calendar reminder needs a lead_time parameter', { rule_id: rule.id }))
      map.delete(rule.id)
      rejectedRuleIds.push(rule.id)
    }
  }
  // 审核清单只在 release 模式或调用方显式提供时才校验；原型模式与批准无关。
  const manifest = (mode === 'release' || reviewManifest)
    ? checkManifest(reviewManifest, map, checkedEvidence.byId, versions)
    : { approvals: new Map(), diagnostics: [] }
  diagnostics.push(...manifest.diagnostics)
  for (const rule of map.values()) {
    const approval = manifest.approvals.get(rule.id)
    rule.release_approved = mode === 'release' && !!approval
    rule.approval = approval || null
  }
  return {
    mode,
    synthetic: mode === 'prototype',
    versions,
    rules: map,
    evidenceById: checkedEvidence.byId,
    clinicalReleaseApproved,
    policy,
    // 被拒载的规则：绝不参与求值，诊断里逐条说明了原因。
    rejectedRuleIds,
    diagnostics,
    fatal: diagnostics.some((item) => item.code === 'EVIDENCE_REGISTRY_MISSING' || item.code === 'RULESET_MISSING'),
  }
}

module.exports = {
  loadRegistry,
  checkManifest,
  approvalContentHash,
  canonicalJson,
  sha256,
  UNIT_MS,
  APPLICABILITY_CONDITIONS,
  TRIGGER_BASES,
  WORK_TRIGGER_BASES,
}
