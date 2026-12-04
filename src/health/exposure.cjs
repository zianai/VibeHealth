'use strict'
/**
 * Health Engine 暴露计时：把合格的 WORK_INTERVAL 换成「工作代理」时长。
 *
 * 这里计的始终是「电脑活动的估计」，不是真实坐姿、看屏或用眼时长。那三个量
 * 在 Phase 02 恒为 null（未知），因为没有可信来源。
 *
 * 计时规则：
 * - 只累计连续、同会话、有界且顺序合法的区间；不用墙钟差值填充。
 * - 单段超过工程上限（policy.max_work_interval_ms，默认 60 秒）整段记为未知，不累计。
 * - 区间之间的空隙、被拒绝的区间、暂停、锁屏都不回填，只增加未知时长与不连续计数。
 */

const { checkIntervalBounds } = require('./clock.cjs')

function emptyExposure() {
  return {
    segment_work_ms: 0, // 当前观测段内已知的代理时长
    session_work_ms: 0, // 本会话累计的已知代理时长
    unknown_ms: 0, // 本会话累计的未知时长（不回填）
    segments: 1,
    discontinuities: 0,
    last_interval_end_ms: null, // 上一段合格区间的终点；null 表示连续性已断
    last_known_ms: null,
    quality: 'inferred',
    // 以下三项永远不是测量值。Phase 02 没有任何来源能提供它们。
    actual_sitting_ms: null,
    actual_screen_gaze_ms: null,
    actual_sleep_ms: null,
  }
}

/**
 * 判断一段 WORK_INTERVAL 能不能计。不修改任何状态。
 * 返回三种结果：
 *   { accept: false, code }                      拒绝，调用方不得改变计时状态
 *   { accept: true, counts: false, unknown_ms }  接受为观测，但整段未知（超过工程上限）
 *   { accept: true, counts: true, duration_ms, unknown_gap_ms, work_window }
 */
function assessWorkInterval(payload, event, context, exposure, maxMs) {
  if (!context.session_active) return { accept: false, code: 'SESSION_NOT_ACTIVE' }
  if (context.modes.pause) return { accept: false, code: 'PAUSED_COLLECTION_FORBIDDEN' }
  if (payload.device_state !== 'ACTIVE_ESTIMATE') return { accept: false, code: 'INTERVAL_NOT_ACTIVE_ESTIMATE' }
  if (!context.consent.work_proxy) return { accept: false, code: 'CONSENT_WORK_PROXY_MISSING' }
  const bound = checkIntervalBounds(payload, event.monotonic_ms, maxMs)
  const length = payload.to_ms - payload.from_ms
  if (bound === 'INTERVAL_EXCEEDS_MAX') {
    return { accept: true, counts: false, unknown_ms: length, unknown_gap_ms: gapBefore(exposure, payload.from_ms), end_ms: payload.to_ms }
  }
  if (bound) return { accept: false, code: bound }
  if (exposure.last_interval_end_ms !== null && payload.from_ms < exposure.last_interval_end_ms) {
    return { accept: false, code: 'INTERVAL_OVERLAP' }
  }
  return {
    accept: true,
    counts: true,
    duration_ms: length,
    unknown_gap_ms: gapBefore(exposure, payload.from_ms),
    work_window: payload.work_window === true,
    end_ms: payload.to_ms,
  }
}

// 这段区间开始之前，引擎有多久没有观测到任何东西。
function gapBefore(exposure, fromMs) {
  const anchor = exposure.last_interval_end_ms !== null ? exposure.last_interval_end_ms : exposure.last_known_ms
  return anchor === null ? 0 : Math.max(0, fromMs - anchor)
}

/**
 * 把一段合格区间的时长加到各规则的独立预算上。就地修改传入的 ruleStates 与 exposure
 * （调用方已经对状态做过结构化克隆）。
 * - 工作类规则（远眺、活动、离屏）：所有合格区间都计。
 * - 饮水检查（trigger_basis 以 eligible_work 开头）：只计工作窗口内的合格区间。
 * 未启用的规则不累计；规则关闭再打开，从打开那一刻起算。
 */
function accrue(ruleStates, exposure, info, registry, config) {
  if (info.unknown_gap_ms > 0) {
    exposure.unknown_ms += info.unknown_gap_ms
    exposure.discontinuities += 1
  }
  exposure.last_known_ms = info.end_ms
  // 区间本身被观测到了（只是太长），连续性延续到它的终点。
  exposure.last_interval_end_ms = info.end_ms
  if (!info.counts) {
    exposure.unknown_ms += info.unknown_ms
    exposure.discontinuities += 1
    return { counted: false }
  }
  exposure.segment_work_ms += info.duration_ms
  exposure.session_work_ms += info.duration_ms
  for (const rule of registry.rules.values()) {
    if (rule.kind !== 'reminder') continue
    const settings = config.rules[rule.id]
    if (!settings || !settings.enabled) continue
    if (rule.trigger_basis.startsWith('eligible_work') && !info.work_window) continue
    const ruleState = ruleStates[rule.id]
    ruleState.exposure_since_opportunity_ms += info.duration_ms
    ruleState.reinvitation_budget_ms += info.duration_ms
  }
  return { counted: true }
}

// 观测段结束（锁屏、睡眠、暂停、撤权、会话结束）：清空调度预算，不产生任何完成回执。
function resetSegment(exposure) {
  exposure.segment_work_ms = 0
  exposure.segments += 1
  exposure.last_interval_end_ms = null
}

// 连续性中断（无输入不确定、设备状态未知）：保留预算，只断开连续性。
function breakContinuity(exposure) {
  exposure.last_interval_end_ms = null
}

module.exports = { emptyExposure, assessWorkInterval, accrue, resetSegment, breakContinuity, gapBefore }
