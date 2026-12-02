/**
 * Reminder rules for the desk sprite.
 * Time the person spends away from the machine (a long gap between ticks)
 * does not count as screen time, and nothing here records compliance.
 */

const MIN = 60 * 1000
const GAP_MS = 60 * 1000

const DEFAULT_SETTINGS = {
  eyeEnabled: true,
  eyeIntervalMin: 20,
  restSec: 20,
  postponeMin: 5,
  standEnabled: false,
  standIntervalMin: 60,
  waterEnabled: false,
  waterIntervalMin: 45,
  bedtimeEnabled: true,
  bedtime: '23:00',
  sound: false,
  openAtLogin: false,
}

const CLICK_LINES = ['我在。', '你先忙就好。', '眼睛酸了再叫我。', '我看着这边的光。']

const BLAME_PATTERN = /应该|必须|怎么还|又忘|偷懒|失败|坚持一下|打卡|连续|警告|太久|再不|你怎么|未完成|没做到/

function createState(now = Date.now()) {
  return {
    settings: { ...DEFAULT_SETTINGS },
    runtime: {
      quiet: false,
      hidden: false,
      phase: 'idle',
      promptKind: null,
      preview: false,
      afterglow: null,
      afterglowMs: 0,
      restRemainingMs: 0,
      eyeRemainingMs: DEFAULT_SETTINGS.eyeIntervalMin * MIN,
      standRemainingMs: DEFAULT_SETTINGS.standIntervalMin * MIN,
      waterRemainingMs: DEFAULT_SETTINGS.waterIntervalMin * MIN,
      bedtimeDismissedKey: null,
      welcomed: false,
      position: null,
    },
    now,
  }
}

function clone(state) {
  return structuredClone(state)
}

function clampInt(value, min, max, fallback) {
  const n = Math.round(Number(value))
  if (!Number.isFinite(n)) return fallback
  return Math.min(max, Math.max(min, n))
}

function sanitize(patch) {
  const out = {}
  if (!patch || typeof patch !== 'object') return out
  if ('eyeEnabled' in patch) out.eyeEnabled = !!patch.eyeEnabled
  if ('eyeIntervalMin' in patch) out.eyeIntervalMin = clampInt(patch.eyeIntervalMin, 5, 120, DEFAULT_SETTINGS.eyeIntervalMin)
  if ('restSec' in patch) out.restSec = clampInt(patch.restSec, 5, 180, DEFAULT_SETTINGS.restSec)
  if ('postponeMin' in patch) out.postponeMin = clampInt(patch.postponeMin, 1, 60, DEFAULT_SETTINGS.postponeMin)
  if ('standEnabled' in patch) out.standEnabled = !!patch.standEnabled
  if ('standIntervalMin' in patch) out.standIntervalMin = clampInt(patch.standIntervalMin, 10, 240, DEFAULT_SETTINGS.standIntervalMin)
  if ('waterEnabled' in patch) out.waterEnabled = !!patch.waterEnabled
  if ('waterIntervalMin' in patch) out.waterIntervalMin = clampInt(patch.waterIntervalMin, 10, 240, DEFAULT_SETTINGS.waterIntervalMin)
  if ('bedtimeEnabled' in patch) out.bedtimeEnabled = !!patch.bedtimeEnabled
  if ('bedtime' in patch && typeof patch.bedtime === 'string' && /^\d{2}:\d{2}$/.test(patch.bedtime)) {
    const [h, m] = patch.bedtime.split(':').map(Number)
    if (h >= 0 && h < 24 && m >= 0 && m < 60) out.bedtime = patch.bedtime
  }
  if ('sound' in patch) out.sound = !!patch.sound
  if ('openAtLogin' in patch) out.openAtLogin = !!patch.openAtLogin
  return out
}

function dateKey(input) {
  const dt = input instanceof Date ? input : new Date(input)
  const y = dt.getFullYear()
  const mo = String(dt.getMonth() + 1).padStart(2, '0')
  const da = String(dt.getDate()).padStart(2, '0')
  return `${y}-${mo}-${da}`
}

function bedtimeOccurrenceKey(now, timeStr) {
  if (!/^\d{2}:\d{2}$/.test(timeStr || '')) return null
  const [h, m] = timeStr.split(':').map(Number)
  const start = new Date(now)
  start.setSeconds(0, 0)
  start.setHours(h, m, 0, 0)
  if (now < start.getTime()) start.setDate(start.getDate() - 1)
  const begin = start.getTime()
  const end = begin + 2 * 60 * MIN
  if (now >= begin && now < end) return dateKey(start)
  return null
}

function graceMs(settings) {
  return settings.postponeMin * MIN
}

function deferOthers(runtime, settings, kind) {
  const g = graceMs(settings)
  if (kind !== 'eye' && settings.eyeEnabled && runtime.eyeRemainingMs <= 0) runtime.eyeRemainingMs = g
  if (kind !== 'stand' && settings.standEnabled && runtime.standRemainingMs <= 0) runtime.standRemainingMs = g
  if (kind !== 'water' && settings.waterEnabled && runtime.waterRemainingMs <= 0) runtime.waterRemainingMs = g
}

function clearSurface(runtime) {
  runtime.phase = 'idle'
  runtime.promptKind = null
  runtime.preview = false
  runtime.afterglow = null
  runtime.afterglowMs = 0
  runtime.restRemainingMs = 0
}

function disarmSurface(state) {
  const r = state.runtime
  const s = state.settings
  if (r.phase === 'prompt') {
    const g = graceMs(s)
    if (!r.preview && r.promptKind === 'eye') r.eyeRemainingMs = g
    if (!r.preview && r.promptKind === 'stand') r.standRemainingMs = g
    if (!r.preview && r.promptKind === 'water') r.waterRemainingMs = g
    clearSurface(r)
  } else if (r.phase === 'resting') {
    r.eyeRemainingMs = s.eyeIntervalMin * MIN
    clearSurface(r)
  } else if (r.phase === 'afterglow') {
    clearSurface(r)
  }
}

function migrate(raw) {
  const base = createState()
  if (!raw || typeof raw !== 'object') return base
  Object.assign(base.settings, sanitize(raw.settings || {}))
  const r = raw.runtime || {}
  const b = base.runtime
  const keys = Object.keys(b)
  for (const key of keys) {
    if (r[key] !== undefined && r[key] !== null) b[key] = r[key]
  }
  b.quiet = !!b.quiet
  b.hidden = !!b.hidden
  b.preview = !!b.preview
  b.welcomed = !!b.welcomed
  b.eyeRemainingMs = finite(b.eyeRemainingMs, base.settings.eyeIntervalMin * MIN)
  b.standRemainingMs = finite(b.standRemainingMs, base.settings.standIntervalMin * MIN)
  b.waterRemainingMs = finite(b.waterRemainingMs, base.settings.waterIntervalMin * MIN)
  b.restRemainingMs = finite(b.restRemainingMs, 0)
  b.afterglowMs = finite(b.afterglowMs, 0)
  if (!['idle', 'prompt', 'resting', 'afterglow'].includes(b.phase)) b.phase = 'idle'
  if (b.position && (typeof b.position.x !== 'number' || typeof b.position.y !== 'number')) b.position = null
  return base
}

function finite(value, fallback) {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback
}

function updateSettings(state, patch) {
  const next = clone(state)
  const prev = { ...next.settings }
  Object.assign(next.settings, sanitize(patch))
  const s = next.settings
  const r = next.runtime
  if (s.eyeIntervalMin !== prev.eyeIntervalMin) {
    r.eyeRemainingMs = Math.min(r.eyeRemainingMs, s.eyeIntervalMin * MIN)
  }
  if (!prev.standEnabled && s.standEnabled) r.standRemainingMs = s.standIntervalMin * MIN
  else if (s.standIntervalMin !== prev.standIntervalMin) {
    r.standRemainingMs = Math.min(r.standRemainingMs, s.standIntervalMin * MIN)
  }
  if (!prev.waterEnabled && s.waterEnabled) r.waterRemainingMs = s.waterIntervalMin * MIN
  else if (s.waterIntervalMin !== prev.waterIntervalMin) {
    r.waterRemainingMs = Math.min(r.waterRemainingMs, s.waterIntervalMin * MIN)
  }
  if (!s.eyeEnabled && (r.promptKind === 'eye' || r.phase === 'resting')) clearSurface(r)
  if (!s.standEnabled && r.promptKind === 'stand') clearSurface(r)
  if (!s.waterEnabled && r.promptKind === 'water') clearSurface(r)
  if (!s.bedtimeEnabled && r.promptKind === 'bedtime') clearSurface(r)
  return next
}

function setQuiet(state, quiet) {
  const next = clone(state)
  const on = !!quiet
  if (on && !next.runtime.quiet) disarmSurface(next)
  next.runtime.quiet = on
  return next
}

function setHidden(state, hidden) {
  const next = clone(state)
  const on = !!hidden
  if (on && !next.runtime.hidden) disarmSurface(next)
  next.runtime.hidden = on
  return next
}

function setPosition(state, position) {
  const next = clone(state)
  if (!position || typeof position.x !== 'number' || typeof position.y !== 'number') return next
  const previous = next.runtime.position || {}
  const saved = { x: Math.round(position.x), y: Math.round(position.y) }
  const width = typeof position.width === 'number' ? position.width : previous.width
  const height = typeof position.height === 'number' ? position.height : previous.height
  if (typeof width === 'number') saved.width = Math.round(width)
  if (typeof height === 'number') saved.height = Math.round(height)
  next.runtime.position = saved
  return next
}

function openPrompt(state, kind, preview) {
  const next = clone(state)
  const r = next.runtime
  r.phase = 'prompt'
  r.promptKind = kind
  r.preview = !!preview
  r.afterglow = null
  r.afterglowMs = 0
  if (!preview) deferOthers(r, next.settings, kind)
  return next
}

function applyAction(state, action, now = Date.now()) {
  const next = clone(state)
  const r = next.runtime
  const s = next.settings

  if (typeof action === 'string' && action.startsWith('preview-')) {
    if (r.phase === 'resting') return next
    const kind = action.slice('preview-'.length)
    if (!['eye', 'stand', 'water', 'bedtime'].includes(kind)) return next
    return openPrompt(next, kind, true)
  }

  if (action === 'start-rest' && r.phase === 'prompt' && r.promptKind === 'eye') {
    r.phase = 'resting'
    r.promptKind = null
    r.preview = false
    r.restRemainingMs = s.restSec * 1000
    return next
  }

  if (action === 'postpone' && r.phase === 'prompt' && r.promptKind === 'eye') {
    r.eyeRemainingMs = s.postponeMin * MIN
    r.phase = 'afterglow'
    r.promptKind = null
    r.preview = false
    r.afterglow = '好，我等你。'
    r.afterglowMs = 2200
    return next
  }

  if (action === 'skip' && r.phase === 'prompt' && r.promptKind === 'eye') {
    r.eyeRemainingMs = s.eyeIntervalMin * MIN
    r.phase = 'afterglow'
    r.promptKind = null
    r.preview = false
    r.afterglow = '好呀。我在这儿。'
    r.afterglowMs = 2200
    return next
  }

  if (action === 'end-rest' && r.phase === 'resting') {
    r.restRemainingMs = 0
    r.eyeRemainingMs = s.eyeIntervalMin * MIN
    r.phase = 'afterglow'
    r.promptKind = null
    r.preview = false
    r.afterglow = '回来就好。'
    r.afterglowMs = 2200
    return next
  }

  if (action === 'dismiss' && r.phase === 'prompt' && (r.promptKind === 'stand' || r.promptKind === 'water')) {
    if (r.promptKind === 'stand') r.standRemainingMs = s.standIntervalMin * MIN
    if (r.promptKind === 'water') r.waterRemainingMs = s.waterIntervalMin * MIN
    r.phase = 'afterglow'
    r.promptKind = null
    r.preview = false
    r.afterglow = '嗯。'
    r.afterglowMs = 1600
    return next
  }

  if ((action === 'dismiss' || action === 'dismiss-today') && r.phase === 'prompt' && r.promptKind === 'bedtime') {
    r.bedtimeDismissedKey = bedtimeOccurrenceKey(now, s.bedtime) || dateKey(now)
    deferOthers(r, s, 'bedtime')
    r.phase = 'afterglow'
    r.promptKind = null
    r.preview = false
    r.afterglow = action === 'dismiss-today' ? '今晚我不出声了。' : '慢慢来。'
    r.afterglowMs = 2200
    return next
  }

  return next
}

function finishRest(runtime, settings) {
  runtime.restRemainingMs = 0
  runtime.phase = 'afterglow'
  runtime.promptKind = null
  runtime.preview = false
  runtime.afterglow = '这样就够了。'
  runtime.afterglowMs = 2800
  runtime.eyeRemainingMs = settings.eyeIntervalMin * MIN
}

function tick(state, now, dtMs) {
  const next = clone(state)
  const r = next.runtime
  const s = next.settings
  const gap = !(typeof dtMs === 'number' && dtMs > 0 && dtMs <= GAP_MS)
  const step = gap ? 0 : dtMs

  if (!r.welcomed && r.phase === 'idle' && !r.quiet && !r.hidden) {
    r.welcomed = true
    r.phase = 'afterglow'
    r.afterglow = '我会待在角落里。'
    r.afterglowMs = 5000
    return next
  }

  if (r.phase === 'afterglow') {
    r.afterglowMs -= step
    if (r.afterglowMs <= 0) {
      r.phase = 'idle'
      r.afterglow = null
      r.afterglowMs = 0
    }
    return next
  }

  if (r.phase === 'resting') {
    if (!r.hidden) r.restRemainingMs -= step
    if (r.restRemainingMs <= 0) finishRest(r, s)
    return next
  }

  if (r.phase === 'prompt') return next

  if (r.quiet || r.hidden) return next

  const bedKey = s.bedtimeEnabled ? bedtimeOccurrenceKey(now, s.bedtime) : null
  if (bedKey && r.bedtimeDismissedKey !== bedKey) {
    return openPrompt(next, 'bedtime', false)
  }

  if (s.eyeEnabled && r.eyeRemainingMs <= 0) return openPrompt(next, 'eye', false)
  if (s.standEnabled && r.standRemainingMs <= 0) return openPrompt(next, 'stand', false)
  if (s.waterEnabled && r.waterRemainingMs <= 0) return openPrompt(next, 'water', false)

  if (s.eyeEnabled) r.eyeRemainingMs -= step
  if (s.standEnabled) r.standRemainingMs -= step
  if (s.waterEnabled) r.waterRemainingMs -= step

  if (s.eyeEnabled && r.eyeRemainingMs <= 0) return openPrompt(next, 'eye', false)
  if (s.standEnabled && r.standRemainingMs <= 0) return openPrompt(next, 'stand', false)
  if (s.waterEnabled && r.waterRemainingMs <= 0) return openPrompt(next, 'water', false)
  return next
}

function present(state) {
  const r = state.runtime
  const s = state.settings
  const suppressed = (r.quiet || r.hidden) && !r.preview
  if (suppressed) {
    return { pose: 'still', bubble: null, allowAmbient: false, quiet: !!r.quiet }
  }

  if (r.phase === 'prompt' && r.promptKind === 'eye') {
    return {
      pose: 'rub',
      allowAmbient: false,
      quiet: !!r.quiet,
      bubble: {
        text: '陪我看一会儿远处吧。',
        countdown: null,
        actions: [
          { id: 'start-rest', label: `看 ${s.restSec} 秒` },
          { id: 'postpone', label: `过 ${s.postponeMin} 分钟` },
          { id: 'skip', label: '这回先不用' },
        ],
      },
    }
  }

  if (r.phase === 'prompt' && r.promptKind === 'stand') {
    return {
      pose: 'stand',
      allowAmbient: false,
      quiet: !!r.quiet,
      bubble: {
        text: '要不要起来走两步？不想动也没关系。',
        countdown: null,
        actions: [{ id: 'dismiss', label: '知道了' }],
      },
    }
  }

  if (r.phase === 'prompt' && r.promptKind === 'water') {
    return {
      pose: 'sip',
      allowAmbient: false,
      quiet: !!r.quiet,
      bubble: {
        text: '水杯如果在旁边，可以喝一口。',
        countdown: null,
        actions: [{ id: 'dismiss', label: '知道了' }],
      },
    }
  }

  if (r.phase === 'prompt' && r.promptKind === 'bedtime') {
    return {
      pose: 'sleep',
      allowAmbient: false,
      quiet: !!r.quiet,
      bubble: {
        text: '到点了。可以慢慢把今天收一收。',
        countdown: null,
        actions: [
          { id: 'dismiss', label: '知道了' },
          { id: 'dismiss-today', label: '今天先不用提醒' },
        ],
      },
    }
  }

  if (r.phase === 'resting') {
    return {
      pose: 'look',
      allowAmbient: false,
      quiet: !!r.quiet,
      bubble: {
        text: '看着远处就好。',
        countdown: Math.max(0, Math.ceil(r.restRemainingMs / 1000)),
        actions: [{ id: 'end-rest', label: '先回来' }],
      },
    }
  }

  if (r.phase === 'afterglow' && r.afterglow) {
    return {
      pose: 'idle',
      allowAmbient: false,
      quiet: !!r.quiet,
      bubble: { text: r.afterglow, countdown: null, actions: [] },
    }
  }

  return { pose: r.quiet ? 'still' : 'idle', bubble: null, allowAmbient: !r.quiet, quiet: !!r.quiet }
}

function viewModel(state) {
  return {
    presentation: present(state),
    settings: state.settings,
    runtime: {
      quiet: state.runtime.quiet,
      hidden: state.runtime.hidden,
      phase: state.runtime.phase,
      promptKind: state.runtime.promptKind,
    },
    clickLines: CLICK_LINES,
  }
}

function collectCopy() {
  const welcomed = createState()
  welcomed.runtime.welcomed = true
  const lines = [...CLICK_LINES, '我会待在角落里。']
  for (const kind of ['eye', 'stand', 'water', 'bedtime']) {
    const prompted = applyAction(welcomed, `preview-${kind}`)
    const view = present(prompted)
    lines.push(view.bubble.text)
    for (const action of view.bubble.actions) lines.push(action.label)
  }
  const resting = applyAction(applyAction(welcomed, 'preview-eye'), 'start-rest')
  lines.push(present(resting).bubble.text)
  lines.push(present(resting).bubble.actions[0].label)
  lines.push(applyAction(applyAction(welcomed, 'preview-eye'), 'skip').runtime.afterglow)
  lines.push(applyAction(applyAction(welcomed, 'preview-eye'), 'postpone').runtime.afterglow)
  lines.push(applyAction(resting, 'end-rest').runtime.afterglow)
  const done = clone(resting)
  finishRest(done.runtime, done.settings)
  lines.push(done.runtime.afterglow)
  lines.push(applyAction(applyAction(welcomed, 'preview-bedtime'), 'dismiss').runtime.afterglow)
  lines.push(applyAction(applyAction(welcomed, 'preview-bedtime'), 'dismiss-today').runtime.afterglow)
  lines.push(applyAction(applyAction(welcomed, 'preview-stand'), 'dismiss').runtime.afterglow)
  return lines
}

module.exports = {
  MIN,
  DEFAULT_SETTINGS,
  CLICK_LINES,
  BLAME_PATTERN,
  createState,
  migrate,
  tick,
  applyAction,
  setQuiet,
  setHidden,
  setPosition,
  updateSettings,
  present,
  viewModel,
  collectCopy,
  bedtimeOccurrenceKey,
  dateKey,
}
