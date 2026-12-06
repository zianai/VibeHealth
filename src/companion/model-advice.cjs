'use strict'
/**
 * 可选的模型建议端口（本期只有合成实现）。
 *
 * 不变量：
 * - 本模块不联网、不读文件、不持有密钥、不执行工具。模型只能从请求列出的白名单模板里挑一个。
 * - 请求与响应都是固定 schema 的 JSON：多一个键、超过 2KB、枚举之外、对不上 request_id 或快照版本，一律作废。
 * - 建议只影响「用哪条已批准的文案」，不改变选哪条候选、何时发、发什么事件，也写不了任何规则。
 * - 请求里只有粗粒度上下文（设备状态的四个档位），没有任何工作内容、输入内容或身份信息。
 * - timing_hint 不能让展示晚于确定性方案允许的时刻：没有获准的延后时机，非 NOW 的提示一律忽略。
 */

const { templateFits } = require('./templates.cjs')

const SCHEMA_VERSION = 1
const MAX_BYTES = 2048
const TIMING_HINTS = Object.freeze(['NOW', 'NEXT_ALLOWED_OPPORTUNITY'])
const RATIONALE_CODES = Object.freeze(['MATCH_STYLE', 'COMPATIBLE_BREAK', 'CONTEXT_OPPORTUNITY', 'DEFAULT'])
const STYLES = Object.freeze(['brief'])
const REQUEST_KEYS = Object.freeze([
  'schema_version', 'request_id', 'snapshot_revision', 'eligible_kinds', 'allowed_template_ids',
  'coarse_context', 'style', 'allowed_timing_hints',
])
const RESPONSE_KEYS = Object.freeze([
  'schema_version', 'request_id', 'snapshot_revision', 'template_id', 'timing_hint', 'rationale_code',
])

const KIND_BY_ACTION = Object.freeze({
  look_away: 'eye',
  gentle_movement: 'movement',
  offscreen_break: 'break',
  extended_eye_rest: 'break',
  hydration_check: 'hydration',
  wind_down: 'wind_down',
})

const COARSE_BY_DEVICE = Object.freeze({
  ACTIVE_ESTIMATE: 'active_estimate',
  INACTIVITY_UNCERTAIN: 'uncertain',
  LOCKED_OR_SUSPENDED: 'locked',
  UNKNOWN: 'unknown',
})

function isPlainObject(value) {
  return !!value && typeof value === 'object' && !Array.isArray(value)
}

function invalid(code) {
  return { ok: false, error: { code } }
}

function coarseContextFor(deviceState) {
  return COARSE_BY_DEVICE[deviceState] || 'unknown'
}

/**
 * 由确定性方案生成一份模型请求。候选集合、文案白名单都来自这份方案本身；
 * 模型没有机会引入方案之外的东西。
 */
function buildAdviceRequest({ bundle, context, registry, requestId, snapshotRevision }) {
  const members = [bundle.primary, ...bundle.related]
  const allowed = registry.list
    .filter((template) => template.category === 'offer' && ['single', 'pair', 'related'].includes(template.combo) && templateFits(template, bundle))
    .map((template) => template.id)
    .sort()
  return {
    schema_version: SCHEMA_VERSION,
    request_id: requestId,
    snapshot_revision: snapshotRevision,
    eligible_kinds: [...new Set(members.map((candidate) => KIND_BY_ACTION[candidate.proposal_action] || 'other'))].sort(),
    allowed_template_ids: allowed,
    coarse_context: coarseContextFor(context && context.device_state),
    style: STYLES[0],
    allowed_timing_hints: [...TIMING_HINTS],
  }
}

/** 严格校验一份模型响应。任何一处不合格都作废，调用方退回确定性方案。 */
function validateAdviceResponse(raw, { request }) {
  if (!isPlainObject(raw)) return invalid('ADVICE_NOT_OBJECT')
  const keys = Object.keys(raw)
  if (keys.length !== RESPONSE_KEYS.length || keys.some((key) => !RESPONSE_KEYS.includes(key))) return invalid('ADVICE_UNEXPECTED_KEY')
  if (Buffer.byteLength(JSON.stringify(raw), 'utf8') > MAX_BYTES) return invalid('ADVICE_TOO_LARGE')
  if (raw.schema_version !== SCHEMA_VERSION) return invalid('ADVICE_BAD_SCHEMA')
  if (raw.request_id !== request.request_id) return invalid('ADVICE_REQUEST_MISMATCH')
  if (raw.snapshot_revision !== request.snapshot_revision) return invalid('ADVICE_REVISION_MISMATCH')
  if (!request.allowed_template_ids.includes(raw.template_id)) return invalid('ADVICE_TEMPLATE_NOT_ALLOWED')
  if (!request.allowed_timing_hints.includes(raw.timing_hint)) return invalid('ADVICE_TIMING_NOT_ALLOWED')
  if (!RATIONALE_CODES.includes(raw.rationale_code)) return invalid('ADVICE_RATIONALE_NOT_ALLOWED')
  return {
    ok: true,
    advice: { template_id: raw.template_id, timing_hint: raw.timing_hint, rationale_code: raw.rationale_code },
  }
}

/**
 * 时机提示的落地结果。没有获准的延后时机：任何非 NOW 的提示都不产生延迟，只记一笔。
 */
function applyTimingHint(hint) {
  return { dispatch: 'NOW', ignored: hint !== 'NOW' }
}

module.exports = {
  SCHEMA_VERSION,
  MAX_BYTES,
  TIMING_HINTS,
  RATIONALE_CODES,
  REQUEST_KEYS,
  RESPONSE_KEYS,
  coarseContextFor,
  buildAdviceRequest,
  validateAdviceResponse,
  applyTimingHint,
}
