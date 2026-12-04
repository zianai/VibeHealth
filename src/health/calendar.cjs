'use strict'
/**
 * Health Engine 日历契约：本地日期时间 + IANA 时区 → UTC 时刻。
 *
 * 契约（Phase 03 / Phase 05 必须遵守）：
 *   resolver.resolveLocal(localDate 'YYYY-MM-DD', localTime 'HH:MM', zone)
 *     → { utcMs, kind }  kind ∈ normal | gap_shifted | ambiguous_early
 *     - 夏令时春季跳过的「不存在的本地时刻」：取当日之后首个有效时刻（即跳变瞬间）。
 *     - 秋季重复出现的本地时刻：取较早的一个。
 *     - 无法解析（时区不认识等）：返回 { utcMs: null, kind: 'unresolvable' }。
 *   resolver.toLocal(utcMs, zone) → { localDate, localTime }
 *   resolver.supported() → boolean
 *
 * 本文件提供两个实现：
 *   - createFixedOffsetResolver( minutes )：固定偏移，合成测试用，没有任何夏令时。
 *   - createIntlZoneResolver()：用 Node 内置 Intl 的 IANA 时区数据解析，离线、无依赖。
 *     它依赖的是这份 Node 运行时自带的 ICU 时区数据，不是操作系统的日历；
 *     数据是否最新、是否与各平台系统时钟一致，属于 Phase 03 / Phase 05 的实测项。
 */

const DAY = 24 * 60 * 60 * 1000

const LOCAL_DATE_RE = /^\d{4}-\d{2}-\d{2}$/
const LOCAL_TIME_RE = /^\d{2}:\d{2}$/

function pad(n) {
  return String(n).padStart(2, '0')
}

function splitLocalDate(date) {
  const [y, m, d] = date.split('-').map(Number)
  return { y, m, d }
}

function validLocalDate(date) {
  if (!LOCAL_DATE_RE.test(date)) return false
  const { y, m, d } = splitLocalDate(date)
  if (m < 1 || m > 12 || d < 1 || d > 31) return false
  const probe = new Date(Date.UTC(y, m - 1, d))
  return probe.getUTCFullYear() === y && probe.getUTCMonth() === m - 1 && probe.getUTCDate() === d
}

function validArgs(date, time, zone) {
  if (!validLocalDate(date)) throw new Error('resolveLocal: localDate must be a real calendar date YYYY-MM-DD')
  if (!LOCAL_TIME_RE.test(time) || Number(time.slice(0, 2)) > 23 || Number(time.slice(3)) > 59) {
    throw new Error('resolveLocal: localTime must be HH:MM')
  }
  if (typeof zone !== 'string' || !zone) throw new Error('resolveLocal: zone is required')
}

// 固定偏移的合成 resolver。minutes：分钟，东为正。
function createFixedOffsetResolver(minutes) {
  if (!Number.isSafeInteger(minutes) || Math.abs(minutes) > 14 * 60) throw new Error('createFixedOffsetResolver: bad offset')
  const offsetMs = minutes * 60000
  return {
    kind: 'fixed_offset_synthetic',
    supported: (zone) => zone === 'Synthetic/Fixed',
    resolveLocal(date, time, zone) {
      validArgs(date, time, zone)
      if (zone !== 'Synthetic/Fixed') return { utcMs: null, kind: 'unresolvable' }
      const { y, m, d } = splitLocalDate(date)
      const utcMs = Date.UTC(y, m - 1, d, Number(time.slice(0, 2)), Number(time.slice(3))) - offsetMs
      return { utcMs, kind: 'normal' }
    },
    toLocal(utcMs, zone) {
      if (!Number.isSafeInteger(utcMs)) throw new Error('toLocal: utcMs must be a safe integer')
      const local = new Date(utcMs + offsetMs)
      return {
        localDate: `${local.getUTCFullYear()}-${pad(local.getUTCMonth() + 1)}-${pad(local.getUTCDate())}`,
        localTime: `${pad(local.getUTCHours())}:${pad(local.getUTCMinutes())}`,
      }
    },
  }
}

// 基于 Intl 的 IANA resolver。运行环境不认识该时区时 supported() 返回 false。
function createIntlZoneResolver() {
  let cache = new Map()
  function formatter(zone) {
    if (!cache.has(zone)) {
      cache.set(zone, new Intl.DateTimeFormat('en-US', {
        timeZone: zone,
        year: 'numeric', month: '2-digit', day: '2-digit',
        hour: '2-digit', minute: '2-digit', second: '2-digit',
        hourCycle: 'h23',
      }))
    }
    return cache.get(zone)
  }
  function partsAt(utcMs, zone) {
    const parts = formatter(zone).formatToParts(new Date(utcMs))
    const pick = (type) => Number(parts.find((part) => part.type === type).value)
    return { y: pick('year'), m: pick('month'), d: pick('day'), hh: pick('hour'), mm: pick('minute'), ss: pick('second') }
  }
  // 该 UTC 时刻下时区的偏移（分钟，东为正）。
  function offsetMinutesAt(utcMs, zone) {
    const p = partsAt(utcMs, zone)
    return Math.round((Date.UTC(p.y, p.m - 1, p.d, p.hh, p.mm, p.ss) - utcMs) / 60000)
  }
  function matches(utcMs, zone, y, m, d, hh, mm) {
    const p = partsAt(utcMs, zone)
    return p.y === y && p.m === m && p.d === d && p.hh === hh && p.mm === mm
  }
  return {
    kind: 'intl_icu',
    supported(zone) {
      try {
        formatter(zone)
        return true
      } catch {
        cache = new Map()
        return false
      }
    },
    resolveLocal(date, time, zone) {
      validArgs(date, time, zone)
      if (!this.supported(zone)) return { utcMs: null, kind: 'unresolvable' }
      const { y, m, d } = splitLocalDate(date)
      const hh = Number(time.slice(0, 2))
      const mm = Number(time.slice(3))
      const naive = Date.UTC(y, m - 1, d, hh, mm)
      // 前后各探一次偏移，得到至多两个候选 UTC 时刻。
      const before = naive - offsetMinutesAt(naive - DAY, zone) * 60000
      const after = naive - offsetMinutesAt(naive + DAY, zone) * 60000
      const candidates = before === after ? [before] : [before, after]
      const valid = candidates.filter((utcMs) => matches(utcMs, zone, y, m, d, hh, mm))
      if (valid.length >= 2) return { utcMs: Math.min(...valid), kind: 'ambiguous_early' }
      if (valid.length === 1) return { utcMs: valid[0], kind: 'normal' }
      // 不存在的本地时刻（春季跳变）：跳变瞬间 = 偏移发生变化的那个 UTC 时刻。
      let low = Math.min(before, after)
      let high = Math.max(before, after)
      const lowOffset = offsetMinutesAt(low, zone)
      while (high - low > 1000) {
        const mid = Math.floor((low + high) / 2)
        if (offsetMinutesAt(mid, zone) === lowOffset) low = mid
        else high = mid
      }
      return { utcMs: high, kind: 'gap_shifted' }
    },
    toLocal(utcMs, zone) {
      if (!Number.isSafeInteger(utcMs)) throw new Error('toLocal: utcMs must be a safe integer')
      if (!this.supported(zone)) return { localDate: null, localTime: null }
      const p = partsAt(utcMs, zone)
      return { localDate: `${p.y}-${pad(p.m)}-${pad(p.d)}`, localTime: `${pad(p.hh)}:${pad(p.mm)}` }
    },
  }
}

module.exports = { createFixedOffsetResolver, createIntlZoneResolver }
