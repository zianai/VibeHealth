'use strict'
/**
 * Health Engine 时钟契约。
 *
 * 引擎内部一律用注入的时钟：单调时间（monotonic_ms）算时长，墙钟（wall_utc）只用于
 * 日历与展示。reduce / evaluate 从不调用 Date.now()。真实系统时钟由 Phase 03 的
 * 适配器提供；Phase 02 只提供测试用的虚拟时钟。
 */

function isSafeInt(value) {
  return Number.isSafeInteger(value)
}

function isoFromMs(ms) {
  return ms === null || ms === undefined ? null : new Date(ms).toISOString().replace('.000Z', 'Z')
}

function msFromIso(iso) {
  // 契约只接受带 Z 的 UTC ISO8601，这里不再宽松解析。
  if (typeof iso !== 'string' || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d{1,3})?)?Z$/.test(iso)) return null
  const ms = Date.parse(iso)
  return Number.isFinite(ms) ? ms : null
}

/**
 * 虚拟时钟。时间只由测试显式推进，没有任何真实等待。
 * 调用方在构造每个事件时用 now() 取信封里的两个时间字段。
 */
function createVirtualClock({ monotonicMs = 0, wallUtcMs = Date.UTC(2026, 11, 4, 1, 0, 0) } = {}) {
  if (!isSafeInt(monotonicMs) || monotonicMs < 0) throw new Error('createVirtualClock: monotonicMs must be a non-negative safe integer')
  if (!isSafeInt(wallUtcMs)) throw new Error('createVirtualClock: wallUtcMs must be a safe integer')
  const clock = {
    monotonicMs,
    wallUtcMs,
    advance(ms) {
      if (!isSafeInt(ms) || ms < 0) throw new Error('clock.advance: ms must be a non-negative safe integer')
      clock.monotonicMs += ms
      clock.wallUtcMs += ms
      return clock
    },
    // 只动墙钟：模拟系统时间被回拨或跳变。单调时间不受影响。
    setWall(ms) {
      if (!isSafeInt(ms)) throw new Error('clock.setWall: ms must be a safe integer')
      clock.wallUtcMs = ms
      return clock
    },
    now() {
      return { monotonic_ms: clock.monotonicMs, wall_utc: isoFromMs(clock.wallUtcMs), wall_ms: clock.wallUtcMs }
    },
  }
  return clock
}

/**
 * 校验一段 WORK_INTERVAL 是否合格。
 * 返回 null 表示合格；否则返回拒绝码。
 *   from_ms / to_ms：整数；to > from；(to - from) <= maxMs；to 必须等于事件自己的 monotonic_ms。
 * 连续性与重叠（from 是否等于上一段的 to）由 exposure 模块结合状态判断。
 */
function checkIntervalBounds(payload, eventMonotonicMs, maxMs) {
  const { from_ms: from, to_ms: to } = payload
  if (!isSafeInt(from) || !isSafeInt(to)) return 'INTERVAL_NOT_INTEGER'
  if (from < 0) return 'INTERVAL_NEGATIVE'
  if (to <= from) return 'INTERVAL_EMPTY_OR_REVERSED'
  if (to - from > maxMs) return 'INTERVAL_EXCEEDS_MAX' // 超过工程上限：整段记为未知，不累计
  if (to !== eventMonotonicMs) return 'INTERVAL_END_NOT_AT_EVENT_TIME'
  return null
}

const MIN = 60 * 1000
const HOUR = 60 * MIN
const DAY = 24 * HOUR

module.exports = { MIN, HOUR, DAY, createVirtualClock, isoFromMs, msFromIso, checkIntervalBounds }
