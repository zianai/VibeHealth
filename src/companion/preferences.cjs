'use strict'
/**
 * 会话内偏好与可控记忆。
 *
 * 不变量：
 * - 优先级：用户显式设置 > 用户确认过的建议 > 默认值。
 * - 跳过、关闭、过期、无响应、计时结束都不是偏好证据，这里没有任何入口接收它们。
 * - 纯函数：记录由 PreferenceStore 端口保存，本模块只做校验与解析，不碰磁盘。
 * - 偏好持久化是另一项授权（preference_persistence_opt_in，默认关），由端口与控制器把关。
 */

const DEFAULT_PREFERENCES = Object.freeze({
  tone: Object.freeze('brief'),
  channels: Object.freeze({ pet: true, tray: true }),
  snooze_ms: null, // null 表示沿用策略默认值
  hydration_merge_opt_in: false,
  rule_overrides: Object.freeze({}),
})

const TONES = Object.freeze(['brief'])
const RECORD_KEYS = Object.freeze([
  'tone', 'channels.pet', 'channels.tray', 'snooze_ms', 'hydration_merge_opt_in', 'rule_interval',
])
const SOURCES = Object.freeze(['explicit', 'suggestion'])
const STATUSES = Object.freeze(['proposed', 'confirmed', 'rejected'])

function isPlainObject(value) {
  return !!value && typeof value === 'object' && !Array.isArray(value)
}

function freezeDeep(value) {
  for (const item of Object.values(value)) {
    if (item && typeof item === 'object') freezeDeep(item)
  }
  return Object.freeze(value)
}

/**
 * 校验一条偏好记录。ruleIds 给出时，规则相关的记录只能指向这些规则。
 * 返回 { ok: true, record }（规范化后的副本）或 { ok: false, error }。
 */
function validatePreferenceRecord(record, { policy, ruleIds = null } = {}) {
  if (!isPlainObject(record)) return { ok: false, error: { code: 'PREFERENCE_NOT_OBJECT' } }
  if (typeof record.id !== 'string' || !record.id || record.id.length > 200) return { ok: false, error: { code: 'PREFERENCE_BAD_ID' } }
  if (!RECORD_KEYS.includes(record.key)) return { ok: false, error: { code: 'PREFERENCE_UNKNOWN_KEY', detail: record.key } }
  if (!SOURCES.includes(record.source)) return { ok: false, error: { code: 'PREFERENCE_BAD_SOURCE' } }
  if (!STATUSES.includes(record.status)) return { ok: false, error: { code: 'PREFERENCE_BAD_STATUS' } }
  if (!Number.isSafeInteger(record.created_at_ms) || record.created_at_ms < 0) {
    return { ok: false, error: { code: 'PREFERENCE_BAD_TIME' } }
  }
  const value = record.value
  switch (record.key) {
    case 'tone':
      if (!TONES.includes(value)) return { ok: false, error: { code: 'PREFERENCE_BAD_VALUE', detail: 'tone' } }
      break
    case 'channels.pet':
    case 'channels.tray':
    case 'hydration_merge_opt_in':
      if (typeof value !== 'boolean') return { ok: false, error: { code: 'PREFERENCE_BAD_VALUE', detail: record.key } }
      break
    case 'snooze_ms': {
      const [min, max] = policy.bounds.snooze_ms
      if (!Number.isSafeInteger(value) || value < min || value > max) return { ok: false, error: { code: 'PREFERENCE_BAD_VALUE', detail: 'snooze_ms' } }
      break
    }
    case 'rule_interval':
      if (typeof record.rule_id !== 'string' || !record.rule_id) return { ok: false, error: { code: 'PREFERENCE_BAD_VALUE', detail: 'rule_id' } }
      if (Array.isArray(ruleIds) && !ruleIds.includes(record.rule_id)) return { ok: false, error: { code: 'PREFERENCE_UNKNOWN_RULE', detail: record.rule_id } }
      if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0) return { ok: false, error: { code: 'PREFERENCE_BAD_VALUE', detail: 'rule_interval' } }
      break
    default:
      return { ok: false, error: { code: 'PREFERENCE_UNKNOWN_KEY', detail: record.key } }
  }
  return {
    ok: true,
    record: {
      id: record.id,
      key: record.key,
      value,
      source: record.source,
      status: record.status,
      created_at_ms: record.created_at_ms,
      ...(record.rule_id ? { rule_id: record.rule_id } : {}),
    },
  }
}

/**
 * 把记录解析成生效偏好。未确认的建议、被拒绝的记录都不生效。
 * 同一个键上，后写入的显式设置覆盖已确认的建议。
 */
function resolvePreferences(policy, records = []) {
  const out = {
    tone: DEFAULT_PREFERENCES.tone,
    channels: { ...DEFAULT_PREFERENCES.channels },
    snooze_ms: DEFAULT_PREFERENCES.snooze_ms,
    hydration_merge_opt_in: policy.defaults.hydration_merge_opt_in === true,
    rule_overrides: {},
  }
  const applyRecord = (record) => {
    switch (record.key) {
      case 'tone': out.tone = record.value; break
      case 'channels.pet': out.channels.pet = record.value === true; break
      case 'channels.tray': out.channels.tray = record.value === true; break
      case 'snooze_ms': out.snooze_ms = record.value; break
      case 'hydration_merge_opt_in': out.hydration_merge_opt_in = record.value === true; break
      case 'rule_interval': out.rule_overrides[record.rule_id] = { ...(out.rule_overrides[record.rule_id] || {}), interval: record.value }; break
      default: break
    }
  }
  for (const record of records) {
    if (isPlainObject(record) && record.source === 'suggestion' && record.status === 'confirmed') applyRecord(record)
  }
  for (const record of records) {
    if (isPlainObject(record) && record.source === 'explicit' && record.status === 'confirmed') applyRecord(record)
  }
  if (out.snooze_ms === null) out.snooze_ms = policy.defaults.snooze_ms
  return freezeDeep(out)
}

module.exports = { DEFAULT_PREFERENCES, RECORD_KEYS, validatePreferenceRecord, resolvePreferences }
