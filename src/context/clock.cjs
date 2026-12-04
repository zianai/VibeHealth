'use strict'
/**
 * Injected clocks and continuity checks. Never reads Date.now or process.hrtime
 * unless the caller passed those functions in.
 */

function isSafeInt(value) {
  return Number.isSafeInteger(value)
}

function isoFromMs(ms) {
  return ms === null || ms === undefined ? null : new Date(ms).toISOString().replace('.000Z', 'Z')
}

function msFromIso(iso) {
  if (typeof iso !== 'string' || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d{1,3})?)?Z$/.test(iso)) return null
  const ms = Date.parse(iso)
  return Number.isFinite(ms) ? ms : null
}

function createVirtualClock({ monotonicMs = 0, wallUtcMs = Date.UTC(2026, 11, 4, 1, 0, 0), zone = 'Asia/Shanghai' } = {}) {
  if (!isSafeInt(monotonicMs) || monotonicMs < 0) throw new Error('createVirtualClock: monotonicMs must be a non-negative safe integer')
  if (!isSafeInt(wallUtcMs)) throw new Error('createVirtualClock: wallUtcMs must be a safe integer')
  const clock = {
    monotonicMs,
    wallUtcMs,
    zone,
    highWaterMonoMs: monotonicMs,
    advance(ms) {
      if (!isSafeInt(ms) || ms < 0) throw new Error('clock.advance: ms must be a non-negative safe integer')
      clock.monotonicMs += ms
      clock.wallUtcMs += ms
      if (clock.monotonicMs > clock.highWaterMonoMs) clock.highWaterMonoMs = clock.monotonicMs
      return clock
    },
    setWall(ms) {
      if (!isSafeInt(ms)) throw new Error('clock.setWall: ms must be a safe integer')
      clock.wallUtcMs = ms
      return clock
    },
    setMono(ms) {
      if (!isSafeInt(ms) || ms < 0) throw new Error('clock.setMono: ms must be a non-negative safe integer')
      clock.monotonicMs = ms
      if (ms > clock.highWaterMonoMs) clock.highWaterMonoMs = ms
      return clock
    },
    setZone(next) {
      clock.zone = next
      return clock
    },
    now() {
      return {
        monotonic_ms: clock.monotonicMs,
        wall_utc: isoFromMs(clock.wallUtcMs),
        wall_ms: clock.wallUtcMs,
        zone: clock.zone,
        clock_rollback: clock.monotonicMs < clock.highWaterMonoMs,
      }
    },
  }
  return clock
}

/**
 * Compare two samples. Duplicate and stale delayed callbacks are not
 * discontinuities; clock rollback, oversize gaps, and wall anomalies are.
 */
function inspectTransition(prev, curr, config) {
  if (!curr || !isSafeInt(curr.mono_ms) || curr.mono_ms < 0) {
    return { ok: false, kind: 'invalid_mono' }
  }
  if (!isSafeInt(curr.wall_ms)) return { ok: false, kind: 'invalid_wall' }
  if (!prev) return { ok: true, kind: 'anchor', delta_ms: 0 }
  const dMono = curr.mono_ms - prev.mono_ms
  if (dMono === 0) return { ok: true, kind: 'duplicate', delta_ms: 0 }
  if (dMono < 0) {
    if (curr.clock_rollback) return { ok: false, kind: 'mono_rollback', delta_ms: dMono }
    return { ok: true, kind: 'stale', delta_ms: dMono }
  }
  if (dMono > config.max_interval_ms) return { ok: false, kind: 'gap', delta_ms: dMono }
  const dWall = curr.wall_ms - prev.wall_ms
  if (dWall < 0) return { ok: false, kind: 'wall_rollback', delta_ms: dMono }
  if (Math.abs(dWall - dMono) > config.wall_drift_tolerance_ms) {
    return { ok: false, kind: 'wall_drift', delta_ms: dMono }
  }
  if (prev.zone && curr.zone && prev.zone !== curr.zone) {
    return { ok: false, kind: 'zone_change', delta_ms: dMono }
  }
  return { ok: true, kind: 'continuous', delta_ms: dMono }
}

module.exports = {
  isSafeInt,
  isoFromMs,
  msFromIso,
  createVirtualClock,
  inspectTransition,
}
