'use strict'
/**
 * Health Engine 公开接口（Phase 02）。
 *
 * 引擎是纯逻辑：不依赖 Electron、DOM、网络、大模型、真实用户数据。桌宠的运行入口
 * （electron/main.cjs、src/scheduler.cjs）在 Phase 05 切换之前完全不接入这里。
 *
 *   const registry = loadRegistry({ evidence, rules, reviewManifest, mode })   // 默认 release
 *   const state = createState({ config, registry, sessionId })
 *   const { state: next, accepted, diagnostics, effects } = reduce(state, event, registry, { calendarResolver })
 *   const { candidates, reference } = evaluate(next, registry, clock, calendarResolver)
 *   const explanation = explain(candidates[0], registry)
 *   const migration = migrateLegacySettings(legacyState)
 *
 * prototype 模式只允许带 syntheticHarness: true 的测试装置使用。
 */

const { loadRegistry, checkManifest, approvalContentHash, canonicalJson, sha256 } = require('./registry.cjs')
const { createState, reduce } = require('./engine.cjs')
const { evaluate, explain, listCandidates, referenceView, hydrationSummary, OPEN_STATUSES } = require('./evaluator.cjs')
const { migrateLegacySettings } = require('./migration.cjs')
const { createVirtualClock, isoFromMs, msFromIso } = require('./clock.cjs')
const { createIntlZoneResolver } = require('./calendar.cjs')
const contract = require('./contract.cjs')

module.exports = {
  loadRegistry,
  checkManifest,
  approvalContentHash,
  canonicalJson,
  sha256,
  createState,
  reduce,
  evaluate,
  explain,
  listCandidates,
  referenceView,
  hydrationSummary,
  OPEN_STATUSES,
  migrateLegacySettings,
  createVirtualClock,
  isoFromMs,
  msFromIso,
  createIntlZoneResolver,
  contract,
}
