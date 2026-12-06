// 主窗口看到的全部数据都从这一个函数出。它只读现行调度器（src/scheduler.cjs）的状态，
// 不调用 Health / Context / Companion 里的任何东西。
const scheduler = require('../src/scheduler.cjs')

// 三个引擎都没有接入生产路径。这些是常量：不从任何信号推断，也不会在运行中变成别的值。
const ENGINES = Object.freeze({
  health: Object.freeze({ status: 'NOT_INTEGRATED', clinicalReview: 'clinical_review_pending' }),
  context: Object.freeze({ status: 'NOT_CONNECTED', deviceState: 'UNKNOWN' }),
  companion: Object.freeze({ status: 'NOT_IMPLEMENTED' }),
})

// 实际用眼、久坐、饮水、睡眠一律未知：没有可靠信号，也不推算。
const ACTUAL = Object.freeze({ sitting: null, gaze: null, drink: null, sleep: null })

function timer(enabled, remainingMs, intervalMin) {
  return { enabled: !!enabled, remainingMs: Number.isFinite(remainingMs) ? remainingMs : null, intervalMin }
}

function buildSnapshot(state, { now = Date.now(), evidence = null, appVersion = '' } = {}) {
  const settings = state.settings
  const runtime = state.runtime
  return {
    now,
    app: { version: appVersion },
    settings: { ...settings },
    runtime: {
      quiet: !!runtime.quiet,
      hidden: !!runtime.hidden,
      phase: runtime.phase,
      promptKind: runtime.promptKind,
    },
    // 现行气泡的文案与动作，原样带过来；主窗口只显示文字，不自己编提醒
    presentation: scheduler.viewModel(state).presentation,
    // 旧版桌宠提醒计时，不是久坐、用眼或饮水的测量
    timers: {
      eye: timer(settings.eyeEnabled, runtime.eyeRemainingMs, settings.eyeIntervalMin),
      stand: timer(settings.standEnabled, runtime.standRemainingMs, settings.standIntervalMin),
      water: timer(settings.waterEnabled, runtime.waterRemainingMs, settings.waterIntervalMin),
    },
    bedtime: { enabled: !!settings.bedtimeEnabled, time: settings.bedtime },
    actual: ACTUAL,
    engines: ENGINES,
    evidence,
  }
}

module.exports = { buildSnapshot, ENGINES, ACTUAL }
