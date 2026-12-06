'use strict'
/**
 * 安全文案模板与 CompanionView。
 *
 * 不变量：
 * - 本目录的字符串字面量里不放非 ASCII 字符（字体子集约束）。面向用户的中文只来自
 *   data/templates.json。注释不受影响。
 * - 模板 ID 稳定。载入时逐条过白名单：出现指责词、事实断言词或任何数字即拒绝整份词典。
 * - 不捏造数字、时长、完成状态或医学事实。医学数字只能来自 Health 的 explain，模板里不出现。
 * - TASK_OPPORTUNITY 只属于合成测试：release 下永不渲染。
 */

const ID_RE = /^[A-Z][A-Z0-9_]{1,63}$/
const DIGIT_RE = /[0-9\uFF10-\uFF19]/
const CATEGORIES = Object.freeze(['offer', 'ack', 'timer', 'manual', 'synthetic_only'])
const OFFER_COMBOS = Object.freeze(['single', 'pair', 'related'])

// 计时选项只能来自这些行动的参数，且参数必须是已批准可展示的或用户自己设的。
const TIMER_PARAMETERS = Object.freeze({
  look_away: Object.freeze(['goal_duration']),
  gentle_movement: Object.freeze(['walking_goal', 'short_walk_min', 'short_walk_optional']),
  offscreen_break: Object.freeze(['goal_min']),
  extended_eye_rest: Object.freeze(['goal_duration']),
})

// 行为确认表：每个被提议的行动，用户可以明确确认哪些属性。表外的属性一律不接受。
const REPORT_SHEETS = Object.freeze({
  look_away: Object.freeze({ action: 'look_away', action_kind: 'look_away', attributes: Object.freeze(['looked_far_confirmed', 'duration_ms']), alternatives: Object.freeze([]) }),
  gentle_movement: Object.freeze({ action: 'gentle_movement', action_kind: 'walking', attributes: Object.freeze(['duration_ms', 'offscreen_confirmed', 'alternative_chosen']), alternatives: Object.freeze(['standing', 'stretching', 'other_movement']) }),
  offscreen_break: Object.freeze({ action: 'offscreen_break', action_kind: 'offscreen_break', attributes: Object.freeze(['offscreen_confirmed', 'duration_ms']), alternatives: Object.freeze([]) }),
  extended_eye_rest: Object.freeze({ action: 'extended_eye_rest', action_kind: 'extended_eye_rest', attributes: Object.freeze(['eye_rest_confirmed', 'duration_ms', 'offscreen_confirmed']), alternatives: Object.freeze([]) }),
  hydration_check: Object.freeze({ action: 'hydration_check', action_kind: 'drink', attributes: Object.freeze(['volume_ml', 'intake_basis']), alternatives: Object.freeze([]) }),
  wind_down: Object.freeze({ action: 'wind_down', action_kind: 'wind_down_preparation', attributes: Object.freeze([]), alternatives: Object.freeze([]) }),
})

function isPlainObject(value) {
  return !!value && typeof value === 'object' && !Array.isArray(value)
}

function freezeDeep(value) {
  for (const item of Object.values(value)) {
    if (item && typeof item === 'object') freezeDeep(item)
  }
  return Object.freeze(value)
}

function guardProblem(text, guard) {
  for (const term of (guard && guard.blame_terms) || []) {
    if (text.includes(term)) return `blame:${term}`
  }
  for (const term of (guard && guard.claim_terms) || []) {
    if (text.includes(term)) return `claim:${term}`
  }
  return DIGIT_RE.test(text) ? 'digit' : null
}

/**
 * 载入模板词典。任何一条不合格都整份拒绝。required 里的 ID 缺一不可。
 * 返回 { ok: true, registry: { version, byId, list } } 或 { ok: false, error }。
 */
function createTemplateRegistry(seed) {
  if (!isPlainObject(seed) || !Array.isArray(seed.templates)) return { ok: false, error: { code: 'TEMPLATES_NOT_OBJECT' } }
  const byId = new Map()
  for (const template of seed.templates) {
    if (!isPlainObject(template) || typeof template.id !== 'string' || !ID_RE.test(template.id)) {
      return { ok: false, error: { code: 'TEMPLATE_BAD_ID', detail: template && template.id } }
    }
    if (byId.has(template.id)) return { ok: false, error: { code: 'TEMPLATE_DUPLICATE_ID', detail: template.id } }
    if (!CATEGORIES.includes(template.category) || typeof template.combo !== 'string' || !template.combo) {
      return { ok: false, error: { code: 'TEMPLATE_BAD_CATEGORY', detail: template.id } }
    }
    if (typeof template.text !== 'string' || !template.text.trim() || template.text.length > 200) {
      return { ok: false, error: { code: 'TEMPLATE_BAD_TEXT', detail: template.id } }
    }
    if (!Array.isArray(template.rules) || template.rules.some((rule) => typeof rule !== 'string')) {
      return { ok: false, error: { code: 'TEMPLATE_BAD_RULES', detail: template.id } }
    }
    const problem = guardProblem(template.text, seed.guard)
    if (problem) return { ok: false, error: { code: 'TEMPLATE_FORBIDDEN_CONTENT', detail: `${template.id}:${problem}` } }
    byId.set(template.id, freezeDeep({ ...template, rules: [...template.rules] }))
  }
  for (const id of seed.required || []) {
    if (!byId.has(id)) return { ok: false, error: { code: 'TEMPLATE_MISSING', detail: id } }
  }
  return { ok: true, registry: { version: seed.version, byId, list: [...byId.values()] } }
}

function templateText(registry, id) {
  const template = registry.byId.get(id)
  return template ? template.text : null
}

function isHydration(candidate) {
  return candidate.merge_family === 'hydration'
}

// 模板与一束候选是否相称。饮水作为附加项时只算附加行，不参与主文案的匹配：
// 「成对」「相关」模板要求至少有一个非饮水的附加候选。
function templateFits(template, bundle) {
  const mainRelated = bundle.related.filter((candidate) => !isHydration(candidate))
  const rules = new Set([bundle.primary.rule_id, ...mainRelated.map((candidate) => candidate.rule_id)])
  if (template.combo === 'single') return template.rules.includes(bundle.primary.rule_id)
  if (template.combo === 'pair') return mainRelated.length > 0 && template.rules.length === rules.size && template.rules.every((rule) => rules.has(rule))
  if (template.combo === 'related') return mainRelated.length > 0 && [...rules].every((rule) => template.rules.includes(rule))
  return false
}

/**
 * 给一束候选选主文案。返回模板 ID；没有相称的模板时返回 null（宁可不说）。
 * 合成的「任务机会」文案只在 prototype、且确有运行中的合成提示时使用。
 */
function pickOfferTemplate(registry, bundle, { mode = 'prototype', taskHint = null } = {}) {
  if (mode !== 'release' && taskHint && taskHint.kind === 'running' && registry.byId.has('TASK_OPPORTUNITY')) {
    return 'TASK_OPPORTUNITY'
  }
  const offers = registry.list.filter((template) => template.category === 'offer' && OFFER_COMBOS.includes(template.combo))
  if (bundle.related.length) {
    const pair = offers.find((template) => template.combo === 'pair' && templateFits(template, bundle))
    if (pair) return pair.id
    const related = offers.find((template) => template.combo === 'related' && templateFits(template, bundle))
    if (related) return related.id
  }
  const single = offers.find((template) => template.combo === 'single' && templateFits(template, { ...bundle, related: [] }))
  return single ? single.id : null
}

// 附加的饮水提示：只在饮水作为附加项出现时给一行，不带动量，不重复主文案。
function secondaryTemplate(registry, bundle) {
  const hydration = bundle.related.find(isHydration)
  if (!hydration) return null
  const template = registry.byId.get('WITH_WATER_OPTION')
  return template && template.rules.includes(hydration.rule_id) ? template.id : null
}

/**
 * 计时选项（毫秒，升序）。只取该行动参数里「已批准可展示」或「用户自设」的正整数时长。
 * 没有这样的参数就没有计时选项：不为未获批准的规则编一个默认时长。
 */
function timerOptionsFor(candidate) {
  if (!isPlainObject(candidate) || !isPlainObject(candidate.parameters)) return []
  const names = TIMER_PARAMETERS[candidate.proposal_action] || []
  const medical = isPlainObject(candidate.display) && isPlainObject(candidate.display.medical_numbers)
    ? candidate.display.medical_numbers
    : null
  const out = new Set()
  for (const name of names) {
    const entry = candidate.parameters[name]
    if (!isPlainObject(entry)) continue
    const usable = entry.origin === 'user_preference' || !!(medical && medical[name])
    if (usable && Number.isSafeInteger(entry.value_ms) && entry.value_ms > 0) out.add(entry.value_ms)
  }
  return [...out].sort((a, b) => a - b)
}

function reportSheetFor(action) {
  return REPORT_SHEETS[action] || null
}

// release 下永不渲染只属于合成测试的模板。
function renderable(registry, mode, templateId) {
  const template = registry.byId.get(templateId)
  if (!template) return false
  return mode === 'release' ? template.category !== 'synthetic_only' : true
}

const EMPTY_VIEW = freezeDeep({ schema_version: 1, state: 'EMPTY', status: 'IDLE', mode: null })

/**
 * 由调度状态生成一份 CompanionView（给 Phase 05 的渲染层）。
 * 视图只复述状态机里已有的东西，不补充任何事实。
 */
function buildCompanionView(state, registry) {
  const mode = state.mode
  if (state.stopped && !state.ack) return freezeDeep({ ...EMPTY_VIEW, status: 'STOPPED', mode })
  const offer = state.offer
  if (offer) {
    if (!renderable(registry, mode, offer.template_id)) return freezeDeep({ ...EMPTY_VIEW, status: 'SUPPRESSED', mode })
    const secondary = offer.secondary_template_id && renderable(registry, mode, offer.secondary_template_id)
      ? offer.secondary_template_id
      : null
    // 计时结束后不再重复邀请文案，只提示「计时结束」并给出确认表。
    const mainTemplate = offer.status === 'TIMER_FINISHED' && renderable(registry, mode, 'TIMER_DONE')
      ? 'TIMER_DONE'
      : offer.template_id
    const done = mainTemplate !== offer.template_id
    return freezeDeep({
      schema_version: 1,
      state: 'OFFER',
      status: offer.status,
      mode,
      synthetic: mode !== 'release',
      intervention_id: offer.intervention_id,
      reservation_token: offer.reservation_token,
      session_id: offer.session_id,
      generation: offer.generation,
      channel: offer.channel,
      kind: offer.kind,
      template_id: mainTemplate,
      text: templateText(registry, mainTemplate),
      secondary_template_id: done ? null : secondary,
      secondary_text: done || !secondary ? null : templateText(registry, secondary),
      candidate_ids: [...offer.candidate_ids],
      primary_candidate_id: offer.primary_candidate_id,
      reason_codes: [...offer.reason_codes],
      allowed_actions: [...offer.allowed_actions],
      timer_options_ms: [...offer.timer_options_ms],
      timer: state.timer ? { id: state.timer.id, ends_at_ms: state.timer.ends_at_ms } : null,
      timer_stopped_early: state.timer_stopped_early === true,
      report_sheet: offer.status === 'TIMER_FINISHED' ? reportSheetFor(offer.primary_action) : null,
      why_available: true,
      created_monotonic_ms: offer.created_monotonic_ms,
    })
  }
  if (state.manual && renderable(registry, mode, state.manual.template_id)) {
    return freezeDeep({
      schema_version: 1,
      state: 'MANUAL',
      status: 'MANUAL',
      mode,
      synthetic: mode !== 'release',
      reservation_token: state.manual.token,
      channel: state.manual.channel,
      template_id: state.manual.template_id,
      text: templateText(registry, state.manual.template_id),
      candidate_ids: [],
      allowed_actions: [],
      why_available: false,
      opened_at_ms: state.manual.opened_at_ms,
    })
  }
  if (state.ack && renderable(registry, mode, state.ack.template_id)) {
    return freezeDeep({
      schema_version: 1,
      state: 'ACK',
      status: state.ack.status,
      mode,
      synthetic: mode !== 'release',
      template_id: state.ack.template_id,
      text: templateText(registry, state.ack.template_id),
      intervention_id: state.ack.intervention_id,
      resume_at_ms: state.ack.resume_at_ms,
      at_ms: state.ack.at_ms,
    })
  }
  return freezeDeep({ ...EMPTY_VIEW, mode })
}

module.exports = {
  TIMER_PARAMETERS,
  REPORT_SHEETS,
  createTemplateRegistry,
  templateText,
  templateFits,
  pickOfferTemplate,
  secondaryTemplate,
  timerOptionsFor,
  reportSheetFor,
  buildCompanionView,
}
