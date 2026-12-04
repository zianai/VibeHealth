'use strict'
/**
 * Health Engine 事件契约 v1：枚举与结构校验。
 *
 * 设计约束（见 docs/vibehealth/phase02/EVENT-CONTRACT.md）：
 * - 本目录的字符串字面量里不放非 ASCII 字符。tools/build-font.cjs 会把 src/ 下
 *   js/cjs 字符串字面量里的汉字收进桌宠字体子集，这里一旦出现中文，字体测试就会红。
 *   面向用户的中文一律来自 src/health/data/*.json。注释不受影响。
 * - 不读 I/O、时钟、随机数；纯函数。
 */

const SCHEMA_VERSION = 1

const EVENT_KINDS = Object.freeze([
  'SESSION_BEGIN', 'WORK_INTERVAL', 'DEVICE_STATE_CHANGED', 'USER_MODE_CHANGED',
  'CONSENT_CHANGED', 'SETTINGS_CHANGED', 'CALENDAR_CHANGED',
  'OFFERED', 'ACCEPTED', 'TIMER_STARTED', 'TIMER_FINISHED', 'SNOOZED',
  'SKIPPED', 'DISMISSED', 'EXPIRED', 'CANCELLED',
  'ACTION_REPORTED', 'HISTORY_DELETED', 'SESSION_END',
])

const SOURCES = Object.freeze(['os_signal', 'user_self_report', 'user_control', 'scheduler', 'synthetic'])
const QUALITIES = Object.freeze(['observed', 'inferred', 'self_reported', 'unknown'])
const DEVICE_STATES = Object.freeze(['ACTIVE_ESTIMATE', 'INACTIVITY_UNCERTAIN', 'LOCKED_OR_SUSPENDED', 'UNKNOWN'])
const USER_MODES = Object.freeze(['quiet', 'focus', 'pause', 'hidden'])
const HISTORY_SCOPES = Object.freeze(['history', 'all'])
const DISPOSITION_SCOPES = Object.freeze(['offer', 'today'])
const INTAKE_BASES = Object.freeze(['direct_drinking_water', 'total_water'])

const ACTION_KINDS = Object.freeze([
  'look_away', 'walking', 'standing', 'stretching', 'other_movement',
  'offscreen_break', 'extended_eye_rest', 'drink', 'wind_down_preparation',
])

// 合法的行动属性。缺省即 null；不认识的属性一律拒绝，避免夹带任意 payload。
const ACTION_ATTRIBUTES = Object.freeze({
  duration_ms: 'non_negative_int',
  looked_far_confirmed: 'boolean',
  offscreen_confirmed: 'boolean',
  eye_rest_confirmed: 'boolean',
  volume_ml: 'non_negative_finite',
  intake_basis: 'enumerated',
  alternative_chosen: 'boolean',
})

// 各事件允许携带的 payload 键。严格白名单：多一个键就拒绝。
const PAYLOAD_KEYS = Object.freeze({
  SESSION_BEGIN: ['device_state', 'consent', 'work_window', 'zone'],
  WORK_INTERVAL: ['from_ms', 'to_ms', 'device_state', 'work_window'],
  DEVICE_STATE_CHANGED: ['device_state'],
  USER_MODE_CHANGED: ['mode', 'enabled'],
  CONSENT_CHANGED: ['work_proxy', 'history_opt_in', 'notifications'],
  SETTINGS_CHANGED: ['rules', 'applicability', 'sleep_plan', 'work_window'],
  CALENDAR_CHANGED: ['zone', 'sleep_plan'],
  OFFERED: ['intervention_id', 'candidate_ids', 'occurrence_id'],
  ACCEPTED: ['intervention_id'],
  TIMER_STARTED: ['intervention_id', 'timer_id', 'duration_ms'],
  TIMER_FINISHED: ['intervention_id', 'timer_id'],
  SNOOZED: ['intervention_id', 'duration_ms'],
  SKIPPED: ['intervention_id', 'scope'],
  DISMISSED: ['intervention_id', 'scope'],
  EXPIRED: ['intervention_id', 'reason'],
  CANCELLED: ['intervention_id', 'reason'],
  ACTION_REPORTED: ['action_id', 'action_kind', 'attributes', 'intervention_id'],
  HISTORY_DELETED: ['scope'],
  SESSION_END: ['reason'],
})

// 事件来源 → 允许的事件种类。合成来源只在原型模式放行（由调用方结合 registry 判断）。
const SOURCE_KINDS = Object.freeze({
  os_signal: ['SESSION_BEGIN', 'WORK_INTERVAL', 'DEVICE_STATE_CHANGED', 'SESSION_END'],
  user_self_report: ['ACTION_REPORTED', 'CONSENT_CHANGED', 'SETTINGS_CHANGED', 'HISTORY_DELETED', 'USER_MODE_CHANGED', 'SESSION_BEGIN', 'SESSION_END'],
  user_control: ['USER_MODE_CHANGED', 'CONSENT_CHANGED', 'SETTINGS_CHANGED', 'CALENDAR_CHANGED', 'HISTORY_DELETED', 'SESSION_BEGIN', 'SESSION_END'],
  scheduler: ['OFFERED', 'ACCEPTED', 'TIMER_STARTED', 'TIMER_FINISHED', 'SNOOZED', 'SKIPPED', 'DISMISSED', 'EXPIRED', 'CANCELLED'],
  synthetic: EVENT_KINDS,
})

const CONSENT_KEYS = ['work_proxy', 'history_opt_in', 'notifications']

// 稳定的理由码。文案层只能解释这些码，不得自行编造临床事实。
const REASON_CODES = Object.freeze({
  WORK_PROXY_INTERVAL_REACHED: 'work_proxy_interval_reached',
  WORK_PROXY_SINCE_OFFSCREEN_REACHED: 'work_proxy_since_offscreen_reached',
  HYDRATION_CHECK_DUE: 'eligible_work_since_drink_or_enable_reached',
  SLEEP_PLAN_WINDOW_OPEN: 'sleep_plan_window_open',
})

const SUPPRESS_REASONS = Object.freeze([
  'RULE_DISABLED',
  'ALREADY_OFFERED',
  'PAUSED',
  'SESSION_NOT_ACTIVE',
  'CONSENT_WORK_PROXY_MISSING',
  'APPLICABILITY_UNCONFIRMED',
  'SAFETY_FLUID_RESTRICTION',
  'FOCUS_QUIET_ACTIVE',
  'HIDDEN_NOTIFICATIONS_DISALLOWED',
  'SNOOZED_NOT_BEFORE',
  'CLINICAL_REVIEW_PENDING',
  'OCCURRENCE_ALREADY_DISPOSED',
  'CROSS_ZONE_DUPLICATE_GUARD',
  'WALL_CLOCK_UNTRUSTED',
  'PLAN_UNRESOLVABLE',
])

function isPlainObject(value) {
  return !!value && typeof value === 'object' && !Array.isArray(value)
    && (Object.getPrototypeOf(value) === Object.prototype || Object.getPrototypeOf(value) === null)
}

function isSafeInt(value) {
  return Number.isSafeInteger(value)
}

function isNonNegativeFinite(value) {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0
}

const ISO_UTC_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d{1,3})?)?Z$/
const ZONE_RE = /^[A-Za-z_]+(\/[A-Za-z_+\-0-9]+){0,2}$/
const LOCAL_TIME_RE = /^\d{2}:\d{2}$/
const NON_EMPTY_ID_RE = /^\S.{0,199}$/

function fail(code, detail) {
  return { ok: false, error: { code, detail: detail || null } }
}

// 基础信封校验。不涉及业务语义；返回 null 表示通过，否则返回 { code, detail }。
function validateEnvelope(event) {
  if (!isPlainObject(event)) return { code: 'EVENT_NOT_OBJECT', detail: null }
  if (event.schema_version !== SCHEMA_VERSION) return { code: 'UNSUPPORTED_SCHEMA_VERSION', detail: event.schema_version }
  if (typeof event.id !== 'string' || !NON_EMPTY_ID_RE.test(event.id)) return { code: 'BAD_EVENT_ID', detail: null }
  if (typeof event.session_id !== 'string' || !event.session_id) return { code: 'BAD_SESSION_ID', detail: null }
  if (!isSafeInt(event.sequence) || event.sequence < 1) return { code: 'BAD_SEQUENCE', detail: event.sequence }
  if (!EVENT_KINDS.includes(event.kind)) return { code: 'UNKNOWN_EVENT_KIND', detail: event.kind }
  if (!SOURCES.includes(event.source)) return { code: 'UNKNOWN_SOURCE', detail: event.source }
  if (!QUALITIES.includes(event.quality)) return { code: 'UNKNOWN_QUALITY', detail: event.quality }
  if (typeof event.wall_utc !== 'string' || !ISO_UTC_RE.test(event.wall_utc)) return { code: 'BAD_WALL_UTC', detail: null }
  if (!isSafeInt(event.monotonic_ms) || event.monotonic_ms < 0) return { code: 'BAD_MONOTONIC', detail: event.monotonic_ms }
  if (!SOURCE_KINDS[event.source].includes(event.kind)) return { code: 'SOURCE_NOT_ALLOWED_FOR_KIND', detail: `${event.source}:${event.kind}` }
  if (!isPlainObject(event.payload)) return { code: 'BAD_PAYLOAD', detail: null }
  const allowed = PAYLOAD_KEYS[event.kind]
  const extra = Object.keys(event.payload).filter((key) => !allowed.includes(key))
  if (extra.length) return { code: 'UNKNOWN_PAYLOAD_KEY', detail: extra.join(',') }
  return null
}

function checkDeviceState(value) {
  return DEVICE_STATES.includes(value) ? null : { code: 'BAD_DEVICE_STATE', detail: value }
}

function checkConsent(consent) {
  if (!isPlainObject(consent)) return { code: 'BAD_CONSENT', detail: null }
  const extra = Object.keys(consent).filter((key) => !CONSENT_KEYS.includes(key))
  if (extra.length) return { code: 'UNKNOWN_CONSENT_KEY', detail: extra.join(',') }
  for (const key of CONSENT_KEYS) {
    if (key in consent && typeof consent[key] !== 'boolean') return { code: 'BAD_CONSENT', detail: key }
  }
  return null
}

function checkZone(zone) {
  if (zone === null || zone === undefined) return null
  return (typeof zone === 'string' && ZONE_RE.test(zone)) ? null : { code: 'BAD_ZONE', detail: null }
}

function checkSleepPlan(plan) {
  if (plan === null || plan === undefined) return null
  if (!isPlainObject(plan)) return { code: 'BAD_SLEEP_PLAN', detail: null }
  const extra = Object.keys(plan).filter((key) => !['plan_id', 'local_time', 'zone'].includes(key))
  if (extra.length) return { code: 'UNKNOWN_SLEEP_PLAN_KEY', detail: extra.join(',') }
  if (typeof plan.plan_id !== 'string' || !plan.plan_id) return { code: 'BAD_SLEEP_PLAN', detail: 'plan_id' }
  if (typeof plan.local_time !== 'string' || !LOCAL_TIME_RE.test(plan.local_time)
    || Number(plan.local_time.slice(0, 2)) > 23 || Number(plan.local_time.slice(3)) > 59) {
    return { code: 'BAD_SLEEP_PLAN', detail: 'local_time' }
  }
  return checkZone(plan.zone)
}

function checkActionAttributes(attributes) {
  if (!isPlainObject(attributes)) return { code: 'BAD_ATTRIBUTES', detail: null }
  for (const [key, value] of Object.entries(attributes)) {
    const type = ACTION_ATTRIBUTES[key]
    if (!type) return { code: 'UNKNOWN_ATTRIBUTE', detail: key }
    if (value === null) continue
    if (type === 'non_negative_int' && !(isSafeInt(value) && value >= 0)) return { code: 'BAD_ATTRIBUTE_VALUE', detail: key }
    if (type === 'non_negative_finite' && !isNonNegativeFinite(value)) return { code: 'BAD_ATTRIBUTE_VALUE', detail: key }
    if (type === 'boolean' && typeof value !== 'boolean') return { code: 'BAD_ATTRIBUTE_VALUE', detail: key }
    if (type === 'enumerated' && !INTAKE_BASES.includes(value)) return { code: 'BAD_ATTRIBUTE_VALUE', detail: key }
  }
  return null
}

// 各事件 payload 的业务形状校验。返回 null 表示通过。
function validatePayload(event, context = {}) {
  const p = event.payload
  switch (event.kind) {
    case 'SESSION_BEGIN': {
      const bad = checkDeviceState(p.device_state) || checkConsent(p.consent) || checkZone(p.zone)
      if (bad) return bad
      if ('work_window' in p && typeof p.work_window !== 'boolean') return { code: 'BAD_WORK_WINDOW', detail: null }
      return null
    }
    case 'WORK_INTERVAL': {
      const bad = checkDeviceState(p.device_state)
      if (bad) return bad
      if (!isSafeInt(p.from_ms) || !isSafeInt(p.to_ms) || p.from_ms < 0) return { code: 'BAD_INTERVAL', detail: null }
      if (p.to_ms <= p.from_ms) return { code: 'BAD_INTERVAL', detail: 'to_ms must exceed from_ms' }
      if ('work_window' in p && typeof p.work_window !== 'boolean') return { code: 'BAD_WORK_WINDOW', detail: null }
      return null
    }
    case 'DEVICE_STATE_CHANGED':
      return checkDeviceState(p.device_state)
    case 'USER_MODE_CHANGED': {
      if (!USER_MODES.includes(p.mode)) return { code: 'BAD_USER_MODE', detail: p.mode }
      if (typeof p.enabled !== 'boolean') return { code: 'BAD_MODE_FLAG', detail: null }
      return null
    }
    case 'CONSENT_CHANGED':
      return checkConsent(p)
    case 'SETTINGS_CHANGED': {
      if (p.rules !== undefined) {
        if (!isPlainObject(p.rules)) return { code: 'BAD_RULE_SETTINGS', detail: null }
        for (const [id, value] of Object.entries(p.rules)) {
          if (!isPlainObject(value)) return { code: 'BAD_RULE_SETTINGS', detail: id }
          // 引擎不认识的规则 ID 直接拒绝（需要调用方在 context.ruleIds 里给出已载入的规则）。
          if (Array.isArray(context.ruleIds) && !context.ruleIds.includes(id)) return { code: 'BAD_RULE_SETTINGS', detail: `${id}: unknown rule` }
          const extra = Object.keys(value).filter((key) => !['enabled', 'overrides', 'alternative_selected'].includes(key))
          if (extra.length) return { code: 'BAD_RULE_SETTINGS', detail: `${id}:${extra.join(',')}` }
          if (value.enabled !== undefined && typeof value.enabled !== 'boolean') return { code: 'BAD_RULE_SETTINGS', detail: `${id}:enabled` }
          if (value.alternative_selected !== undefined && typeof value.alternative_selected !== 'boolean') return { code: 'BAD_RULE_SETTINGS', detail: `${id}:alternative_selected` }
          if (value.overrides !== undefined && !isPlainObject(value.overrides)) return { code: 'BAD_RULE_SETTINGS', detail: `${id}:overrides` }
        }
      }
      if (p.applicability !== undefined) {
        if (!isPlainObject(p.applicability)) return { code: 'BAD_APPLICABILITY', detail: null }
        for (const [key, value] of Object.entries(p.applicability)) {
          if (!['adult_general', 'movement_appropriate', 'fluid_restriction', 'reference_conditions_confirmed'].includes(key)) {
            return { code: 'BAD_APPLICABILITY', detail: key }
          }
          if (typeof value !== 'boolean' && value !== null) return { code: 'BAD_APPLICABILITY', detail: key }
        }
      }
      if (p.work_window !== undefined && typeof p.work_window !== 'boolean') return { code: 'BAD_WORK_WINDOW', detail: null }
      return checkSleepPlan(p.sleep_plan)
    }
    case 'CALENDAR_CHANGED': {
      const bad = checkZone(p.zone) || checkSleepPlan(p.sleep_plan)
      return bad
    }
    case 'OFFERED': {
      if (typeof p.intervention_id !== 'string' || !p.intervention_id) return { code: 'BAD_INTERVENTION_ID', detail: null }
      if (!Array.isArray(p.candidate_ids) || !p.candidate_ids.length
        || p.candidate_ids.some((id) => typeof id !== 'string' || !id)) return { code: 'BAD_CANDIDATE_IDS', detail: null }
      if ('occurrence_id' in p && p.occurrence_id !== null && typeof p.occurrence_id !== 'string') return { code: 'BAD_OCCURRENCE_ID', detail: null }
      return null
    }
    case 'ACCEPTED':
    case 'TIMER_FINISHED':
    case 'SKIPPED':
    case 'DISMISSED':
    case 'EXPIRED':
    case 'CANCELLED': {
      if (typeof p.intervention_id !== 'string' || !p.intervention_id) return { code: 'BAD_INTERVENTION_ID', detail: null }
      if ((event.kind === 'SKIPPED' || event.kind === 'DISMISSED') && !DISPOSITION_SCOPES.includes(p.scope)) return { code: 'BAD_SCOPE', detail: p.scope }
      if ('reason' in p && (typeof p.reason !== 'string' || p.reason.length > 200)) return { code: 'BAD_REASON', detail: null }
      return null
    }
    case 'TIMER_STARTED':
      if (typeof p.intervention_id !== 'string' || !p.intervention_id) return { code: 'BAD_INTERVENTION_ID', detail: null }
      if (typeof p.timer_id !== 'string' || !p.timer_id) return { code: 'BAD_TIMER_ID', detail: null }
      if (!isSafeInt(p.duration_ms) || p.duration_ms <= 0) return { code: 'BAD_DURATION', detail: p.duration_ms }
      return null
    case 'SNOOZED':
      if (typeof p.intervention_id !== 'string' || !p.intervention_id) return { code: 'BAD_INTERVENTION_ID', detail: null }
      if (!isSafeInt(p.duration_ms) || p.duration_ms <= 0) return { code: 'BAD_DURATION', detail: p.duration_ms }
      return null
    case 'ACTION_REPORTED': {
      if (typeof p.action_id !== 'string' || !p.action_id) return { code: 'BAD_ACTION_ID', detail: null }
      if (!ACTION_KINDS.includes(p.action_kind)) return { code: 'UNKNOWN_ACTION_KIND', detail: p.action_kind }
      if ('intervention_id' in p && p.intervention_id !== null && typeof p.intervention_id !== 'string') return { code: 'BAD_INTERVENTION_ID', detail: null }
      // 饮水量与记录口径只属于「喝水」这一个行动：别的行动带着毫升数，不当作饮水报告。
      if (p.action_kind !== 'drink' && ('volume_ml' in (p.attributes || {}) || 'intake_basis' in (p.attributes || {}))) {
        return { code: 'ATTRIBUTE_NOT_APPLICABLE', detail: `${p.action_kind}:volume_ml/intake_basis` }
      }
      return checkActionAttributes(p.attributes === undefined ? {} : p.attributes)
    }
    case 'HISTORY_DELETED':
      return HISTORY_SCOPES.includes(p.scope) ? null : { code: 'BAD_SCOPE', detail: p.scope }
    case 'SESSION_END':
      if ('reason' in p && (typeof p.reason !== 'string' || p.reason.length > 200)) return { code: 'BAD_REASON', detail: null }
      return null
    default:
      return { code: 'UNKNOWN_EVENT_KIND', detail: event.kind }
  }
}

/**
 * 完整校验一个事件。context: { registryMode, sessionId }。
 * 返回 null 表示通过，否则返回错误对象。不做任何状态修改。
 */
function validateEvent(event, context) {
  const envelope = validateEnvelope(event)
  if (envelope) return envelope
  if (context && context.sessionId !== undefined && event.session_id !== context.sessionId) {
    return { code: 'SESSION_MISMATCH', detail: null }
  }
  if (event.source === 'synthetic' && (!context || context.registryMode !== 'prototype')) {
    return { code: 'SYNTHETIC_SOURCE_NOT_ALLOWED', detail: 'synthetic events are only accepted in prototype mode' }
  }
  if (event.kind === 'ACTION_REPORTED' && event.source === 'os_signal') {
    return { code: 'SENSOR_ACTION_NOT_ALLOWED', detail: 'P0 accepts self-reported actions only' }
  }
  return validatePayload(event, context)
}

module.exports = {
  SCHEMA_VERSION,
  EVENT_KINDS,
  SOURCES,
  QUALITIES,
  DEVICE_STATES,
  USER_MODES,
  HISTORY_SCOPES,
  DISPOSITION_SCOPES,
  INTAKE_BASES,
  ACTION_KINDS,
  ACTION_ATTRIBUTES,
  REASON_CODES,
  SUPPRESS_REASONS,
  isPlainObject,
  isSafeInt,
  isNonNegativeFinite,
  validateEvent,
}
