// 主窗口能改哪些设置：键、类型、范围都与 src/scheduler.cjs 的 sanitize 一致。
// 这是白名单，不是替调度器把关的副本——超出白名单的整份拒绝，交回界面去说明。

const BOOL_KEYS = Object.freeze(['eyeEnabled', 'standEnabled', 'waterEnabled', 'bedtimeEnabled', 'sound', 'openAtLogin'])

const INT_KEYS = Object.freeze({
  eyeIntervalMin: [5, 120],
  restSec: [5, 180],
  postponeMin: [1, 60],
  standIntervalMin: [10, 240],
  waterIntervalMin: [10, 240],
})

const SETTING_KEYS = Object.freeze([
  'eyeEnabled', 'eyeIntervalMin', 'restSec', 'postponeMin',
  'standEnabled', 'standIntervalMin',
  'waterEnabled', 'waterIntervalMin',
  'bedtimeEnabled', 'bedtime',
  'sound', 'openAtLogin',
])

const BEDTIME = /^([01]\d|2[0-3]):[0-5]\d$/

function isPlainObject(value) {
  return !!value && typeof value === 'object' && !Array.isArray(value)
}

// 返回 { ok: true, patch } 或 { ok: false, error, key }。通过的 patch 只含白名单里的键、类型正确的值。
function validateSettingsPatch(patch) {
  if (!isPlainObject(patch)) return { ok: false, error: '设置必须是对象' }
  const out = {}
  for (const [key, value] of Object.entries(patch)) {
    if (BOOL_KEYS.includes(key)) {
      if (typeof value !== 'boolean') return { ok: false, error: `${key} 应为开关`, key }
      out[key] = value
    } else if (Object.hasOwn(INT_KEYS, key)) {
      const [min, max] = INT_KEYS[key]
      if (typeof value !== 'number' || !Number.isInteger(value) || value < min || value > max) {
        return { ok: false, error: `${key} 应为 ${min}–${max} 的整数`, key }
      }
      out[key] = value
    } else if (key === 'bedtime') {
      if (typeof value !== 'string' || !BEDTIME.test(value)) return { ok: false, error: 'bedtime 应为 HH:MM', key }
      out.bedtime = value
    } else {
      return { ok: false, error: `不支持设置的键：${key}`, key }
    }
  }
  return { ok: true, patch: out }
}

module.exports = { SETTING_KEYS, BOOL_KEYS, INT_KEYS, validateSettingsPatch }
