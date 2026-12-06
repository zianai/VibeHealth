'use strict'
/**
 * Companion Agent 调度策略：校验种子、解析覆盖值。
 *
 * 不变量：
 * - 纯函数。不读文件、时钟、随机数；种子由调用方传入（index.cjs 或测试装置）。
 * - 这里的数值全部是 UX / 工程候选，没有一个是医学阈值（03-SCHEDULER-POLICY.json）。
 * - 种子里写死的安全约束必须原样成立；被放松过的种子直接拒绝（fail closed）。
 */

const SCHEMA_VERSION = 1
// 交付包写明的上限：一条介入最多一个主行动加两个附加行动。
const HARD_MAX_CANDIDATES = 3

const INT_DEFAULTS = Object.freeze([
  'merge_window_ms', 'snooze_ms', 'cooldown_ms', 'startup_cooldown_ms', 'offer_ttl_ms',
  'presenter_ack_timeout_ms', 'rolling_window_ms', 'max_auto_offers', 'max_active_offers',
  'max_candidates_per_offer', 'max_auto_snooze_retries_per_episode', 'aging_ms', 'model_timeout_ms',
  'max_model_inflight', 'max_model_retries', 'preference_feedback_threshold', 'max_preference_suggestions_per_session',
])
const BOOL_DEFAULTS = Object.freeze([
  'hydration_merge_opt_in', 'model_enabled', 'preference_persistence_opt_in', 'history_opt_in', 'sound',
])
const LIST_KEYS = Object.freeze(['priority_order', 'reference_only', 'compatible_break_rules', 'standalone_rules'])
// 种子里的安全约束：前者必须为 true，后者必须为 false。少一个键同样算不合格。
const MUST_BE_TRUE = Object.freeze([
  'no_medical_thresholds', 'only_current_eligible', 'no_predicted_due_without_authoritative_api',
  'one_channel', 'no_replay', 'no_network',
])
const MUST_BE_FALSE = Object.freeze([
  'allow_work_proxy_offer_when_uncertain', 'skip_resets_exposure', 'timer_finishes_health_action',
  'model_can_change_rules', 'model_can_send_events', 'live_model_allowed', 'live_task_hint_allowed',
  'synthetic_release_allowed', 'persist_health_history_by_default', 'persist_preferences_by_default',
])
// 宿主或测试可以覆盖的键。安全约束不在此列，覆盖值放松不了它们。
const OVERRIDABLE = Object.freeze([
  'snooze_ms', 'cooldown_ms', 'startup_cooldown_ms', 'offer_ttl_ms', 'aging_ms', 'presenter_ack_timeout_ms',
  'hydration_merge_opt_in', 'model_enabled', 'sound',
])

function isPlainObject(value) {
  return !!value && typeof value === 'object' && !Array.isArray(value)
    && (Object.getPrototypeOf(value) === Object.prototype || Object.getPrototypeOf(value) === null)
}

function isNonNegInt(value) {
  return Number.isSafeInteger(value) && value >= 0
}

function isNonEmptyStringList(value) {
  return Array.isArray(value) && value.length > 0
    && value.every((item) => typeof item === 'string' && item.length > 0)
    && new Set(value).size === value.length
}

function fail(code, detail) {
  return { ok: false, error: { code, detail: detail === undefined ? null : detail } }
}

function freezeDeep(value) {
  for (const item of Object.values(value)) {
    if (item && typeof item === 'object') freezeDeep(item)
  }
  return Object.freeze(value)
}

/**
 * 校验一份策略种子。通过时返回冻结的 policy，否则返回 { ok: false, error }。
 * 任何一处不合格都整份拒绝，不做部分修补。
 */
function validatePolicy(seed) {
  if (!isPlainObject(seed)) return fail('POLICY_NOT_OBJECT')
  if (seed.schema_version !== SCHEMA_VERSION) return fail('UNSUPPORTED_POLICY_SCHEMA', seed.schema_version)
  const defaults = seed.defaults
  if (!isPlainObject(defaults)) return fail('POLICY_DEFAULTS_MISSING')
  for (const key of INT_DEFAULTS) {
    if (!isNonNegInt(defaults[key])) return fail('POLICY_BAD_VALUE', key)
  }
  for (const key of BOOL_DEFAULTS) {
    if (typeof defaults[key] !== 'boolean') return fail('POLICY_BAD_VALUE', key)
  }
  if (defaults.max_auto_offers < 1) return fail('POLICY_BAD_VALUE', 'max_auto_offers')
  if (defaults.max_active_offers !== 1) return fail('POLICY_BAD_VALUE', 'max_active_offers')
  if (defaults.max_candidates_per_offer < 1 || defaults.max_candidates_per_offer > HARD_MAX_CANDIDATES) {
    return fail('POLICY_BAD_VALUE', 'max_candidates_per_offer')
  }
  const bounds = seed.bounds
  if (!isPlainObject(bounds) || !Array.isArray(bounds.snooze_ms) || bounds.snooze_ms.length !== 2) {
    return fail('POLICY_BOUNDS_MISSING')
  }
  const [min, max] = bounds.snooze_ms
  if (!isNonNegInt(min) || !isNonNegInt(max) || min < 1 || min > max) return fail('POLICY_BAD_BOUNDS', 'snooze_ms')
  if (defaults.snooze_ms < min || defaults.snooze_ms > max) return fail('POLICY_BAD_VALUE', 'snooze_ms')
  for (const key of LIST_KEYS) {
    if (!isNonEmptyStringList(seed[key])) return fail('POLICY_BAD_LIST', key)
  }
  const constraints = seed.constraints
  if (!isPlainObject(constraints)) return fail('POLICY_CONSTRAINTS_MISSING')
  for (const key of MUST_BE_TRUE) {
    if (constraints[key] !== true) return fail('POLICY_CONSTRAINT_RELAXED', key)
  }
  for (const key of MUST_BE_FALSE) {
    if (constraints[key] !== false) return fail('POLICY_CONSTRAINT_RELAXED', key)
  }
  return {
    ok: true,
    policy: freezeDeep({
      ...seed,
      defaults: { ...defaults },
      bounds: { snooze_ms: [min, max] },
      constraints: { ...constraints },
      priority_order: [...seed.priority_order],
      reference_only: [...seed.reference_only],
      compatible_break_rules: [...seed.compatible_break_rules],
      standalone_rules: [...seed.standalone_rules],
    }),
  }
}

/**
 * 在校验过的种子上应用覆盖值。只接受 OVERRIDABLE 里的键；推迟时长必须落在边界内。
 * 调用方显式配置 > 种子默认值。安全约束不参与解析。
 */
function resolvePolicy(seed, overrides) {
  const checked = validatePolicy(seed)
  if (!checked.ok) return checked
  if (overrides === undefined || overrides === null) return checked
  if (!isPlainObject(overrides)) return fail('POLICY_OVERRIDES_NOT_OBJECT')
  const policy = structuredClone(checked.policy)
  for (const [key, value] of Object.entries(overrides)) {
    if (!OVERRIDABLE.includes(key)) return fail('POLICY_OVERRIDE_NOT_ALLOWED', key)
    if (typeof policy.defaults[key] === 'boolean') {
      if (typeof value !== 'boolean') return fail('POLICY_BAD_VALUE', key)
    } else if (!isNonNegInt(value)) {
      return fail('POLICY_BAD_VALUE', key)
    }
    if (key === 'snooze_ms' && (value < policy.bounds.snooze_ms[0] || value > policy.bounds.snooze_ms[1])) {
      return fail('SNOOZE_OUT_OF_BOUNDS', value)
    }
    policy.defaults[key] = value
  }
  return { ok: true, policy: freezeDeep(policy) }
}

// 一次推迟的时长：没给就用默认值；给了就必须是边界内的整数。不合格返回 null，由调用方拒绝。
function snoozeDuration(policy, requested) {
  if (requested === undefined || requested === null) return policy.defaults.snooze_ms
  const [min, max] = policy.bounds.snooze_ms
  if (!Number.isSafeInteger(requested) || requested < min || requested > max) return null
  return requested
}

module.exports = {
  SCHEMA_VERSION,
  HARD_MAX_CANDIDATES,
  OVERRIDABLE,
  validatePolicy,
  resolvePolicy,
  snoozeDuration,
}
