'use strict'
/**
 * 旧版配置 → 新版配置的纯函数迁移。
 *
 * 输入是旧 state.json 的形状（{ settings, runtime }），输出是 Health Engine 的 config 与
 * 迁移诊断。本函数：
 * - 不打开、不写入任何文件。真实文件的备份、原子落盘、迁移通知都在 Phase 05。
 * - 保留旧用户的每一个选择：启用与否、间隔、休息时长、推迟时长、声音、开机自启、位置。
 * - 不替旧用户启用任何新能力：工作代理感知需要授权（consent 默认 false）；新规则（离屏休息、
 *   饮水参考、睡前离屏）默认关闭；旧「安静 / 躲起来」是暂停语义，迁移后保持暂停直到用户确认。
 * - 旧的 23:00 是「到点之后提醒」的旧提醒时点，不是计划入睡时间：单独保留，不自行当成新计划。
 * - 旧的运行态计时（还剩多少毫秒、挂着的提示）一律不带过来，不回填；不生成任何行为历史。
 */

const R01 = 'R01.EYE_LOOK_AWAY'
const R02 = 'R02.MOVEMENT_BREAK'
const R04 = 'R04.HYDRATION_CHECK'

const LEGACY_DEFAULTS = {
  eyeEnabled: true, eyeIntervalMin: 20, restSec: 20, postponeMin: 5,
  standEnabled: false, standIntervalMin: 60, waterEnabled: false, waterIntervalMin: 45,
  bedtimeEnabled: true, bedtime: '23:00', sound: false, openAtLogin: false,
}

// 与旧 scheduler.cjs 的 sanitize() 一致的取值范围。
const LEGACY_RANGES = {
  eyeIntervalMin: [5, 120], restSec: [5, 180], postponeMin: [1, 60],
  standIntervalMin: [10, 240], waterIntervalMin: [10, 240],
}

const CARRIED_KEYS = ['sound', 'openAtLogin']

function isPlainObject(value) {
  return !!value && typeof value === 'object' && !Array.isArray(value)
}

function legacyInt(settings, key, diagnostics) {
  const raw = settings[key]
  const [min, max] = LEGACY_RANGES[key]
  const value = Math.round(Number(raw))
  if (raw === undefined) return LEGACY_DEFAULTS[key]
  if (!Number.isFinite(value) || value < min || value > max) {
    // 诊断只记键名与原始值的类型，不回显原值。
    diagnostics.push({ code: 'LEGACY_VALUE_INVALID', key, value_type: raw === null ? 'null' : typeof raw })
    return LEGACY_DEFAULTS[key]
  }
  return value
}

function legacyBool(settings, key, diagnostics) {
  const raw = settings[key]
  if (raw === undefined) return LEGACY_DEFAULTS[key]
  if (typeof raw !== 'boolean') {
    diagnostics.push({ code: 'LEGACY_VALUE_INVALID', key })
    return LEGACY_DEFAULTS[key]
  }
  return raw
}

/**
 * @param legacyState  { settings, runtime }，或任何畸形的输入；都不会抛错
 * @returns {
 *   config: { rules, applicability, sleep_plan, work_window },
 *   consent: { work_proxy, history_opt_in, notifications },
 *   modes: { quiet, focus, pause, hidden },
 *   legacy: { bedtime_reminder, quiet_pauses_timing, hidden_pauses_timing, carried },
 *   needs_confirmation: [string],
 *   dropped_keys: [string],
 *   diagnostics: [object],
 *   history: []   恒为空：迁移不生成行为历史
 * }
 */
function migrateLegacySettings(legacyState) {
  const diagnostics = []
  const input = isPlainObject(legacyState) ? legacyState : {}
  if (!isPlainObject(legacyState)) diagnostics.push({ code: 'LEGACY_STATE_NOT_OBJECT' })
  const settings = isPlainObject(input.settings) ? input.settings : {}
  const runtime = isPlainObject(input.runtime) ? input.runtime : {}
  if (isPlainObject(legacyState) && !isPlainObject(legacyState.settings)) diagnostics.push({ code: 'LEGACY_SETTINGS_MISSING' })

  // —— 三个旧提醒 → 对应的新规则。启用与否照搬用户原来的选择。——
  const rules = {}
  const eyeInterval = legacyInt(settings, 'eyeIntervalMin', diagnostics)
  const restSec = legacyInt(settings, 'restSec', diagnostics)
  const standInterval = legacyInt(settings, 'standIntervalMin', diagnostics)
  const waterInterval = legacyInt(settings, 'waterIntervalMin', diagnostics)
  rules[R01] = {
    enabled: legacyBool(settings, 'eyeEnabled', diagnostics),
    overrides: { interval: eyeInterval, goal_duration: restSec },
  }
  // 新规则的产品范围比旧范围宽，所以旧值总能原样带过来；带不过来的在这里记下来。
  rules[R02] = {
    enabled: legacyBool(settings, 'standEnabled', diagnostics),
    alternative_selected: false,
    overrides: { interval: standInterval },
  }
  rules[R04] = { enabled: legacyBool(settings, 'waterEnabled', diagnostics), overrides: { interval: waterInterval } }

  // —— 睡前：旧时点只作为「旧提醒」保留，不生成新计划。——
  const bedtimeRaw = settings.bedtime
  const bedtimeValid = typeof bedtimeRaw === 'string' && /^\d{2}:\d{2}$/.test(bedtimeRaw)
    && Number(bedtimeRaw.slice(0, 2)) < 24 && Number(bedtimeRaw.slice(3)) < 60
  if (bedtimeRaw !== undefined && !bedtimeValid) diagnostics.push({ code: 'LEGACY_VALUE_INVALID', key: 'bedtime' })
  const bedtimeReminder = bedtimeValid
    ? { enabled: legacyBool(settings, 'bedtimeEnabled', diagnostics), local_time: bedtimeRaw, semantic: 'legacy_reminder_time_after_which_to_remind' }
    : null

  // —— 安静 / 躲起来：旧版就是暂停。迁移后保持暂停，直到用户明确确认新语义。——
  const quiet = runtime.quiet === true
  const hidden = runtime.hidden === true

  // —— 原样带走的无关字段。——
  const carried = {}
  for (const key of CARRIED_KEYS) if (key in settings) carried[key] = settings[key]
  if (isPlainObject(runtime.position) && Number.isFinite(runtime.position.x) && Number.isFinite(runtime.position.y)) {
    carried.position = { x: Math.round(runtime.position.x), y: Math.round(runtime.position.y) }
  }

  // —— 被丢弃的键：只记键名，不记内容（可能是敏感信息）。——
  const knownSettings = new Set([...Object.keys(LEGACY_DEFAULTS)])
  const knownRuntime = new Set(['quiet', 'hidden', 'position'])
  const dropped_keys = [
    ...Object.keys(settings).filter((key) => !knownSettings.has(key)).map((key) => `settings.${key}`),
    ...Object.keys(runtime).filter((key) => !knownRuntime.has(key)).map((key) => `runtime.${key}`),
  ]
  const timerKeys = ['eyeRemainingMs', 'standRemainingMs', 'waterRemainingMs', 'restRemainingMs', 'afterglowMs', 'phase', 'promptKind', 'preview', 'afterglow', 'bedtimeDismissedKey', 'welcomed']
  const droppedTimers = timerKeys.filter((key) => key in runtime)
  if (droppedTimers.length) diagnostics.push({ code: 'LEGACY_RUNTIME_TIMERS_NOT_BACKFILLED', keys: droppedTimers })

  return {
    schema_version: 1,
    config: {
      rules,
      // 适用性在旧版里不存在：全部未知，等用户确认。未确认之前引擎不会发出相关邀请。
      applicability: { adult_general: null, movement_appropriate: null, fluid_restriction: null, reference_conditions_confirmed: false },
      sleep_plan: null,
      work_window: false,
    },
    consent: { work_proxy: false, history_opt_in: false, notifications: false },
    modes: { quiet: false, focus: false, pause: quiet || hidden, hidden: false },
    legacy: {
      bedtime_reminder: bedtimeReminder,
      quiet_pauses_timing: true,
      hidden_pauses_timing: true,
      carried,
    },
    needs_confirmation: [
      'work_proxy_consent',
      'adult_general_applicability',
      'quiet_and_hidden_semantics',
      'sleep_plan',
      ...(rules[R02].enabled ? ['movement_appropriate'] : []),
      ...(rules[R04].enabled ? ['fluid_restriction', 'work_window'] : []),
    ],
    dropped_keys,
    diagnostics,
    history: [],
  }
}

module.exports = { migrateLegacySettings, LEGACY_DEFAULTS, LEGACY_RANGES }
