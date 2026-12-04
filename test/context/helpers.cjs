'use strict'
/**
 * Context Engine test harness. Virtual time only. Fake adapter. No real OS.
 */

const path = require('path')
const context = require('../../src/context/index.cjs')
const { createFakeAdapter } = require('../../src/context/adapters/fake.cjs')
const health = require('../../src/health/index.cjs')

function loadHealthSeeds() {
  const evidence = require(path.join(__dirname, '..', '..', 'src', 'health', 'data', 'evidence.json'))
  const rules = require(path.join(__dirname, '..', '..', 'src', 'health', 'data', 'rules.json'))
  return { evidence: structuredClone(evidence), rules: structuredClone(rules) }
}

function prototypeRegistry() {
  const { evidence, rules } = loadHealthSeeds()
  return health.loadRegistry({ evidence, rules, mode: 'prototype', syntheticHarness: true })
}

function releaseRegistry() {
  const { evidence, rules } = loadHealthSeeds()
  return health.loadRegistry({ evidence, rules, mode: 'release' })
}

function healthConfig() {
  return {
    rules: {
      'R01.EYE_LOOK_AWAY': { enabled: true, overrides: {} },
    },
    applicability: {
      adult_general: true,
      movement_appropriate: true,
      fluid_restriction: false,
      reference_conditions_confirmed: true,
    },
    sleep_plan: null,
    work_window: true,
  }
}

function createHarness(opts = {}) {
  const clock = opts.clock || context.createVirtualClock({
    monotonicMs: 0,
    wallUtcMs: opts.wallUtcMs !== undefined ? opts.wallUtcMs : Date.UTC(2026, 11, 4, 1, 0, 0),
    zone: opts.zone || 'Asia/Shanghai',
  })
  const adapter = opts.adapter || createFakeAdapter()
  const sourceMode = opts.sourceMode || 'fixture'
  const registry = opts.registry || (sourceMode === 'live' ? releaseRegistry() : prototypeRegistry())
  const healthPort = opts.healthPort === null
    ? null
    : (opts.healthPort || context.createHealthPort({
      registry,
      health,
      config: opts.healthConfig || healthConfig(),
    }))
  const controller = context.createContextController({
    adapter,
    clock,
    sourceMode,
    healthPort,
    healthConfig: opts.healthConfig || healthConfig(),
    initialConsent: opts.initialConsent,
    initialModes: opts.initialModes,
    capabilities: opts.capabilities,
    legacy: opts.legacy,
    zone: opts.zone || 'Asia/Shanghai',
    calendar: opts.calendar,
    config: opts.config,
  })
  return { controller, clock, adapter, healthPort, registry }
}

function goTo(clock, monoMs, wallMs) {
  clock.setMono(monoMs)
  if (wallMs !== undefined) clock.setWall(wallMs)
  else {
    const origin = Date.UTC(2026, 11, 4, 1, 0, 0)
    clock.setWall(origin + monoMs)
  }
}

function sample(h, idle, monoMs, extra = {}) {
  goTo(h.clock, monoMs, extra.wall_ms)
  return h.controller.inject({
    kind: 'os_sample',
    idle_state: idle,
    idle_seconds: extra.idle_seconds === undefined ? null : extra.idle_seconds,
    mono_ms: monoMs,
    wall_ms: extra.wall_ms !== undefined ? extra.wall_ms : h.clock.wallUtcMs,
    zone: extra.zone,
    clock_rollback: extra.clock_rollback === true,
  })
}

function eventAt(h, kind, monoMs, extra = {}) {
  goTo(h.clock, monoMs, extra.wall_ms)
  return h.controller.inject({ kind, mono_ms: monoMs, wall_ms: extra.wall_ms !== undefined ? extra.wall_ms : h.clock.wallUtcMs, ...extra })
}

function kinds(h) {
  return h.controller.emitted().map((item) => item.kind)
}

function workIntervals(h) {
  return h.controller.emitted().filter((item) => item.kind === 'WORK_INTERVAL')
}

module.exports = {
  context,
  health,
  createHarness,
  prototypeRegistry,
  releaseRegistry,
  healthConfig,
  goTo,
  sample,
  eventAt,
  kinds,
  workIntervals,
  loadHealthSeeds,
}
