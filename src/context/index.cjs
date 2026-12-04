'use strict'
/**
 * Context Engine public API (Phase 03).
 *
 * Pure core lives in sibling modules. The controller owns serialization,
 * generation fencing, one timer, and the Health bridge. Adapters are opt-in
 * and never load from this file, so importing the engine does not touch Electron.
 *
 *   const ctx = createContext({ config, initialConsent })
 *   const { next, effects } = reduceContext(ctx, normalizedSignal)
 *   const snapshot = getContextSnapshot(next)
 *   const controller = createContextController({ adapter, clock, healthPort })
 */

const { createContext, reduceContext } = require('./reducer.cjs')
const { getContextSnapshot, getMetrics } = require('./snapshot.cjs')
const { normalizeSignal } = require('./normalizer.cjs')
const { validateConfig, DEFAULTS, FORBIDDEN_HEALTH_KINDS, ALLOWED_HEALTH_KINDS } = require('./policy.cjs')
const { createVirtualClock, isoFromMs, msFromIso, inspectTransition } = require('./clock.cjs')
const { buildEnvelope } = require('./bridge.cjs')
const { defaultCapabilities } = require('./capabilities.cjs')
const { createContextController, createHealthPort, createIdFactory } = require('./controller.cjs')

module.exports = {
  createContext,
  reduceContext,
  getContextSnapshot,
  getMetrics,
  normalizeSignal,
  validateConfig,
  DEFAULTS,
  FORBIDDEN_HEALTH_KINDS,
  ALLOWED_HEALTH_KINDS,
  createVirtualClock,
  isoFromMs,
  msFromIso,
  inspectTransition,
  buildEnvelope,
  defaultCapabilities,
  createContextController,
  createHealthPort,
  createIdFactory,
}
