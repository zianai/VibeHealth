'use strict'
/**
 * Phase 05A design evidence tool. Development only: not part of the app, not on any
 * startup path, no dependencies.
 *
 * Renders the static design prototype in the bundled Chromium (Electron), saves one
 * PNG per view plus an overview sheet, measures the rendered pages, and writes a
 * manifest with SHA-256 for every file it produced.
 *
 *   node node_modules/electron/cli.js design/vibehealth/phase05/tools/render-evidence.cjs \
 *     --prototype design/vibehealth/phase05/prototype \
 *     --out design/vibehealth/phase05/visual-evidence \
 *     [--compare docs/vibehealth/phase05/package/design/vibehealth/phase05/visual-evidence] \
 *     [--tokens docs/vibehealth/phase05/package/docs/vibehealth/phase05/DESIGN-TOKENS.json]
 *
 * Uses a temporary userData directory. Never opens the app's real state.json.
 */

const os = require('os')
const fs = require('fs')
const path = require('path')
const crypto = require('crypto')
const { pathToFileURL } = require('url')

const VIEWS = ['today', 'rhythm', 'evidence', 'settings', 'quick', 'desktop']
const LABELS = {
  today: 'TODAY', rhythm: 'RHYTHM', evidence: 'EVIDENCE',
  settings: 'SETTINGS', quick: 'QUICK PANEL', desktop: 'DESKTOP COMPANION',
}
const VIEWPORT = { width: 1600, height: 1000 }
const EXTRA_SIZES = [[1280, 800], [1120, 780]]
const OVERVIEW = { width: 1320, pad: 30, header: 96, gap: 30, label: 44 }
const PROTOTYPE_FILES = ['index.html', 'styles.css', 'app.js', 'assets/whale-tail.svg']
const PROBE_FAMILIES = ['Noto Sans CJK SC', 'Microsoft YaHei', 'Segoe UI', 'DengXian', 'LXGW WenKai', 'KaiTi']
const ROOT = path.resolve(__dirname, '..', '..', '..', '..')

const args = parseArgs(process.argv.slice(2))
const protoDir = path.resolve(ROOT, args.prototype || 'design/vibehealth/phase05/prototype')
const outDir = path.resolve(ROOT, args.out || 'design/vibehealth/phase05/visual-evidence')
const compareDir = args.compare ? path.resolve(ROOT, args.compare) : null
const tokensPath = path.resolve(ROOT, args.tokens
  || 'docs/vibehealth/phase05/package/docs/vibehealth/phase05/DESIGN-TOKENS.json')

function parseArgs(argv) {
  const out = {}
  for (let i = 0; i < argv.length; i += 1) {
    const item = argv[i]
    if (!item.startsWith('--')) continue
    const next = argv[i + 1]
    if (next !== undefined && !next.startsWith('--')) {
      out[item.slice(2)] = next
      i += 1
    } else {
      out[item.slice(2)] = true
    }
  }
  return out
}

const sha256 = (buffer) => crypto.createHash('sha256').update(buffer).digest('hex')
const rel = (absolute) => path.relative(ROOT, absolute).split(path.sep).join('/')
// --debug-log <file>: step log for diagnosing a hang. Off by default.
const debugLog = args['debug-log'] ? path.resolve(ROOT, args['debug-log']) : null
const debug = (message) => {
  if (debugLog) fs.appendFileSync(debugLog, `${new Date().toISOString()} ${message}\n`)
}

// ---------------------------------------------------------------- in-page probes
// Each function is serialized into the page, so it must be self-contained.

function pageOverflow() {
  const de = document.documentElement
  return {
    innerWidth,
    innerHeight,
    scrollWidth: de.scrollWidth,
    scrollHeight: de.scrollHeight,
    clientWidth: de.clientWidth,
    clientHeight: de.clientHeight,
    devicePixelRatio,
  }
}

function pageMeasure() {
  const toRgb = (value) => {
    const m = /^rgba?\(([^)]+)\)$/.exec(value || '')
    if (!m) return null
    const p = m[1].split(/[,\s/]+/).filter(Boolean).map(Number)
    if (p.length < 3 || p.some((n) => !Number.isFinite(n))) return null
    return { r: p[0], g: p[1], b: p[2], a: p.length > 3 ? p[3] : 1 }
  }
  const hex = (c) => [c.r, c.g, c.b].map((v) => Math.round(v).toString(16).padStart(2, '0')).join('').toUpperCase()
  const over = (top, under) => ({
    r: top.r * top.a + under.r * (1 - top.a),
    g: top.g * top.a + under.g * (1 - top.a),
    b: top.b * top.a + under.b * (1 - top.a),
    a: 1,
  })
  const luminance = (c) => {
    const f = (v) => {
      v /= 255
      return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4
    }
    return 0.2126 * f(c.r) + 0.7152 * f(c.g) + 0.0722 * f(c.b)
  }
  const ratio = (a, b) => {
    const x = luminance(a) + 0.05
    const y = luminance(b) + 0.05
    return Math.max(x, y) / Math.min(x, y)
  }
  const stops = (image) => {
    const list = []
    const re = /rgba?\([^)]+\)/g
    let m
    while ((m = re.exec(image))) {
      const c = toRgb(m[0])
      if (c) list.push(c)
    }
    return list
  }
  const isVisible = (el) => {
    if (!el.getClientRects().length) return false
    for (let e = el; e; e = e.parentElement) {
      const cs = getComputedStyle(e)
      if (cs.display === 'none' || cs.visibility === 'hidden') return false
    }
    return true
  }
  // What is painted under an element: every background layer from the canvas up to the
  // element itself, composited in order. A gradient is evaluated at every colour stop,
  // so text on it must clear the threshold at the worst stop.
  const CANVAS = { r: 255, g: 255, b: 255, a: 1 }
  const backgroundOf = (el) => {
    const under = el && el.nodeType === 1 ? backgroundOf(el.parentElement) : { stops: [CANVAS], kind: 'canvas-default' }
    if (!el || el.nodeType !== 1) return under
    const cs = getComputedStyle(el)
    const color = toRgb(cs.backgroundColor)
    const own = color && color.a > 0
      ? { stops: under.stops.map((u) => over(color, u)), kind: color.a >= 1 ? 'solid' : under.kind }
      : under
    const image = cs.backgroundImage && cs.backgroundImage !== 'none' ? cs.backgroundImage : null
    if (!image) return own
    const list = stops(image).filter((c) => c.a > 0)
    if (!list.length) return own
    return { stops: list.flatMap((c) => own.stops.map((o) => over(c, o))), kind: 'gradient' }
  }
  const className = (el) => (typeof el.className === 'string' ? el.className : '')

  const textRuns = []
  for (const el of document.querySelectorAll('body *')) {
    if (el.tagName === 'SCRIPT' || el.tagName === 'STYLE') continue
    const text = [...el.childNodes]
      .filter((n) => n.nodeType === 3)
      .map((n) => n.nodeValue)
      .join('')
      .replace(/\s+/g, ' ')
      .trim()
    if (!text || !isVisible(el)) continue
    const cs = getComputedStyle(el)
    const bg = backgroundOf(el)
    const raw = toRgb(cs.color) || { r: 0, g: 0, b: 0, a: 1 }
    const fg = raw.a < 1 ? over(raw, bg.stops[0]) : raw
    const rect = el.getBoundingClientRect()
    textRuns.push({
      text: text.slice(0, 40),
      tag: el.tagName.toLowerCase(),
      cls: className(el),
      size: parseFloat(cs.fontSize),
      weight: cs.fontWeight,
      family: cs.fontFamily,
      color: hex(fg),
      background: bg.stops.map(hex),
      background_kind: bg.kind,
      ratio: Math.round(Math.min(...bg.stops.map((s) => ratio(fg, s))) * 100) / 100,
      width: Math.round(rect.width),
      height: Math.round(rect.height),
    })
  }

  const nameSource = (el) => {
    if (el.getAttribute('aria-label')) return 'aria-label'
    if (el.getAttribute('aria-labelledby')) return 'aria-labelledby'
    if (el.id) {
      const label = document.querySelector(`label[for="${CSS.escape(el.id)}"]`)
      if (label && label.textContent.trim()) return 'label[for]'
    }
    const wrap = el.closest('label')
    if (wrap && wrap.textContent.trim()) return 'wrapping label text'
    if ((el.tagName === 'BUTTON' || el.tagName === 'A') && el.textContent.trim()) return 'textContent'
    if (el.getAttribute('title')) return 'title'
    return null
  }
  const controls = [...document.querySelectorAll('button, a[href], input, select, textarea, [tabindex]')]
    .filter(isVisible)
    .map((el) => {
      const rect = el.getBoundingClientRect()
      return {
        tag: el.tagName.toLowerCase(),
        type: el.getAttribute('type'),
        cls: className(el),
        text: el.textContent.replace(/\s+/g, ' ').trim().slice(0, 30),
        name: nameSource(el),
        role: el.getAttribute('role'),
        ariaChecked: el.getAttribute('aria-checked'),
        ariaCurrent: el.getAttribute('aria-current'),
        tabindex: el.getAttribute('tabindex'),
        width: Math.round(rect.width),
        height: Math.round(rect.height),
      }
    })

  const sheetFacts = { rules: 0, focusRules: [], hoverRules: 0, reducedMotionRules: 0 }
  const walk = (rules) => {
    for (const rule of rules) {
      if (rule.selectorText) {
        sheetFacts.rules += 1
        if (/:focus/.test(rule.selectorText)) sheetFacts.focusRules.push(rule.selectorText)
        if (/:hover/.test(rule.selectorText)) sheetFacts.hoverRules += 1
      }
      if (rule.media && /prefers-reduced-motion/.test(rule.media.mediaText)) sheetFacts.reducedMotionRules += 1
      if (rule.cssRules) walk(rule.cssRules)
    }
  }
  for (const sheet of document.styleSheets) {
    let rules
    try {
      rules = sheet.cssRules
    } catch (err) {
      continue
    }
    walk(rules)
  }

  const landmarks = [...document.querySelectorAll('nav, main, header, footer, aside, h1, h2, h3, [aria-live], [role]')]
    .filter(isVisible)
    .map((el) => {
      const attrs = []
      if (el.getAttribute('role')) attrs.push(`role=${el.getAttribute('role')}`)
      if (el.getAttribute('aria-live')) attrs.push(`aria-live=${el.getAttribute('aria-live')}`)
      if (el.getAttribute('aria-label')) attrs.push(`aria-label=${el.getAttribute('aria-label')}`)
      return `${el.tagName.toLowerCase()}${attrs.length ? `[${attrs.join(' ')}]` : ''}`
    })
  const images = [...document.querySelectorAll('img')].map((el) => ({
    src: el.getAttribute('src'),
    alt: el.getAttribute('alt'),
    visible: isVisible(el),
  }))

  const root = document.documentElement
  return {
    view: document.body.dataset.view,
    lang: document.documentElement.getAttribute('lang'),
    title: document.title,
    overflow: {
      innerWidth,
      innerHeight,
      scrollWidth: root.scrollWidth,
      scrollHeight: root.scrollHeight,
      clientWidth: root.clientWidth,
      clientHeight: root.clientHeight,
      devicePixelRatio,
    },
    textRuns,
    controls,
    sheetFacts,
    landmarks,
    images,
    text: document.body.innerText,
  }
}

function pageFonts(families) {
  const canvas = document.createElement('canvas')
  const ctx = canvas.getContext('2d')
  const sample = 'VibeHealth 0123 安静的工作室秧穗郁'
  const width = (font) => {
    ctx.font = font
    return ctx.measureText(sample).width
  }
  const generics = ['monospace', 'serif', 'sans-serif']
  const base = generics.map((g) => width(`72px ${g}`))
  return families.map((family) => ({
    family,
    // A family that is not installed silently falls back, so its width equals the generic's.
    installed: generics.some((g, i) => width(`72px "${family}", ${g}`) !== base[i]),
  }))
}

function pageInteractions() {
  const steps = []
  const shown = (id) => getComputedStyle(document.getElementById(id)).display !== 'none'
  const state = () => ({
    view: document.body.dataset.view,
    visiblePanels: [...document.querySelectorAll('[data-view-panel]')].filter((p) => !p.hidden).map((p) => p.dataset.viewPanel),
    activeNav: [...document.querySelectorAll('.nav-item.active')].map((b) => b.dataset.target),
    title: (document.getElementById('page-title') || {}).textContent || null,
    appShell: shown('app-shell'),
    quickStage: shown('quick-stage'),
    desktopStage: shown('desktop-stage'),
  })
  const expect = (label, ok) => steps.push({ label, ok: !!ok, state: state() })
  for (const target of ['rhythm', 'evidence', 'settings', 'today']) {
    document.querySelector(`.nav-item[data-target="${target}"]`).click()
    expect(`click nav item: ${target}`, document.body.dataset.view === target)
  }
  const link = document.querySelector('.text-link[data-target="rhythm"]')
  if (link) {
    link.click()
    expect('click "管理计划" link on Today', document.body.dataset.view === 'rhythm')
  }
  window.vibeHealthSetPrototypeView('rhythm')
  const open = document.querySelector('.rhythm-note [data-target="settings"]')
  if (open) {
    open.click()
    expect('click "打开设置" on Rhythm', document.body.dataset.view === 'settings')
  }
  const subTabs = [...document.querySelectorAll('.settings-nav button')]
  const before = subTabs.map((b) => b.className).join(',')
  subTabs[1].click()
  steps.push({
    label: 'click second Settings sub-tab (提醒)',
    ok: true,
    inert: subTabs.map((b) => b.className).join(',') === before,
    note: 'inert = no handler: the selection does not move and the content does not change',
    state: state(),
  })
  window.vibeHealthSetPrototypeView('quick')
  expect('API: quick', document.body.dataset.view === 'quick' && shown('quick-stage') && !shown('app-shell'))
  window.vibeHealthSetPrototypeView('desktop')
  expect('API: desktop', document.body.dataset.view === 'desktop' && shown('desktop-stage') && !shown('app-shell'))
  window.vibeHealthSetPrototypeView('nope')
  expect('API: unknown view falls back to today', document.body.dataset.view === 'today')
  return steps
}

// ---------------------------------------------------------------- analysis (Node)

function analyzeView(measure) {
  const runs = measure.textRuns
  const sizes = {}
  for (const run of runs) sizes[run.size] = (sizes[run.size] || 0) + 1
  const contrastFailures = []
  for (const run of runs) {
    const weight = Number(run.weight) >= 700
    const large = run.size >= 24 || (run.size >= 18.66 && weight)
    const threshold = large ? 3 : 4.5
    if (run.ratio < threshold) contrastFailures.push({ ...run, threshold })
  }
  const unnamed = measure.controls.filter((c) => !c.name)
  return {
    view: measure.view,
    lang: measure.lang,
    title: measure.title,
    overflow: measure.overflow,
    textRuns: runs.length,
    fontSizes: Object.keys(sizes).map(Number).sort((a, b) => a - b)
      .map((size) => ({ size, runs: sizes[size] })),
    runsBelow13px: runs.filter((r) => r.size < 13).length,
    contrast: {
      measured: runs.length,
      belowAA: contrastFailures.length,
      failures: contrastFailures.sort((a, b) => a.ratio - b.ratio).slice(0, 40),
      lowest: runs.length ? Math.min(...runs.map((r) => r.ratio)) : null,
    },
    controls: {
      total: measure.controls.length,
      unnamed: unnamed.length,
      unnamedList: unnamed,
      smallestTarget: measure.controls.reduce((min, c) => (Math.min(c.width, c.height) < Math.min(min.width, min.height) ? c : min), measure.controls[0] || null),
      roles: measure.controls.reduce((acc, c) => {
        const key = `${c.tag}${c.type ? `[${c.type}]` : ''}:role=${c.role || 'implicit'}:aria-checked=${c.ariaChecked || 'none'}`
        acc[key] = (acc[key] || 0) + 1
        return acc
      }, {}),
    },
    sheetFacts: measure.sheetFacts,
    landmarks: measure.landmarks,
    images: measure.images,
  }
}

function scanCss(css) {
  const colors = {}
  const add = (key) => {
    colors[key] = (colors[key] || 0) + 1
  }
  for (const m of css.matchAll(/#([0-9a-fA-F]{8}|[0-9a-fA-F]{6}|[0-9a-fA-F]{3})\b/g)) {
    let value = m[1].toUpperCase()
    if (value.length === 3) value = value.split('').map((c) => c + c).join('')
    if (value.length === 8) add(`#${value.slice(0, 6)} @${(parseInt(value.slice(6), 16) / 255).toFixed(2)}`)
    else add(`#${value}`)
  }
  for (const m of css.matchAll(/rgba?\(([^)]+)\)/g)) {
    const p = m[1].split(/[,\s/]+/).filter(Boolean).map(Number)
    if (p.length < 3 || p.some((n) => !Number.isFinite(n))) continue
    const rgb = `#${[p[0], p[1], p[2]].map((v) => Math.round(v).toString(16).padStart(2, '0').toUpperCase()).join('')}`
    add(p.length > 3 && p[3] < 1 ? `${rgb} @${p[3].toFixed(2)}` : rgb)
  }
  const fontSizes = {}
  for (const m of css.matchAll(/font(?:-size)?:\s*(?:\d{3}\s+)?(?:\d+\s+)?([\d.]+)px/g)) {
    fontSizes[m[1]] = (fontSizes[m[1]] || 0) + 1
  }
  const radii = {}
  for (const m of css.matchAll(/border-radius:\s*([^;}]+)/g)) {
    radii[m[1].trim()] = (radii[m[1].trim()] || 0) + 1
  }
  const shadows = [...css.matchAll(/(?:box|drop)-shadow:\s*([^;}]+)/g)].map((m) => m[1].trim())
  const customProperties = [...css.matchAll(/(--[a-z-]+):\s*([^;}]+)/g)].map((m) => ({ name: m[1], value: m[2].trim() }))
  return { colors, fontSizes, radii, shadows, customProperties }
}

function scanCopy(text) {
  const hit = (re) => {
    const out = []
    for (const m of text.matchAll(re)) {
      const start = Math.max(0, m.index - 14)
      out.push(text.slice(start, m.index + m[0].length + 14).replace(/\s+/g, ' '))
    }
    return out
  }
  return {
    blameTerms: hit(/应该|必须|怎么还|又忘|偷懒|失败|坚持一下|打卡|连续|警告|太久|再不|你怎么|未完成|没做到/g),
    claimTerms: hit(/久坐|坐了|缺水|颈椎病|已保护|已完成|脱水|保护视力|视力|得病|生病|风险|疲劳|分钟|毫升|小时|秒/g),
    scoreOrStreak: hit(/健康分|评分|排名|排行榜|streak|成就|徽章/gi),
    medicalLookingNumbers: hit(/\d+-\d+-\d+|\d+\s*(?:分钟|小时|秒|毫升|ml|m)\b/gi),
  }
}

function pixelDiff(fileA, fileB, nativeImage) {
  const a = nativeImage.createFromPath(fileA)
  const b = nativeImage.createFromPath(fileB)
  if (a.isEmpty() || b.isEmpty()) return { error: 'EMPTY_IMAGE' }
  const sa = a.getSize()
  const sb = b.getSize()
  const out = { a_size: [sa.width, sa.height], b_size: [sb.width, sb.height] }
  if (sa.width !== sb.width || sa.height !== sb.height) {
    out.error = 'SIZE_MISMATCH'
    return out
  }
  const ba = a.toBitmap()
  const bb = b.toBitmap()
  const pixels = sa.width * sa.height
  const bpp = ba.length / pixels
  let changed = 0
  let sum = 0
  let minX = Infinity
  let minY = Infinity
  let maxX = -1
  let maxY = -1
  for (let p = 0; p < pixels; p += 1) {
    let delta = 0
    for (let c = 0; c < 3; c += 1) {
      const d = Math.abs(ba[p * bpp + c] - bb[p * bpp + c])
      if (d > delta) delta = d
      sum += d
    }
    if (delta >= 8) {
      changed += 1
      const x = p % sa.width
      const y = Math.floor(p / sa.width)
      if (x < minX) minX = x
      if (y < minY) minY = y
      if (x > maxX) maxX = x
      if (y > maxY) maxY = y
    }
  }
  out.changed_pixels_delta_ge_8 = changed
  out.changed_pct_delta_ge_8 = Number((100 * changed / pixels).toFixed(3))
  out.mean_abs_channel_delta = Number((sum / (pixels * 3)).toFixed(4))
  if (changed) out.changed_bbox_delta_ge_8 = [minX, minY, maxX, maxY]
  return out
}

// ---------------------------------------------------------------- main

async function run() {
  const electron = require('electron')
  if (typeof electron === 'string') {
    process.stderr.write('run me with the bundled Electron: node node_modules/electron/cli.js <this file> --out <dir>\n')
    process.exit(2)
  }
  const { app, BrowserWindow, nativeImage, session } = electron
  app.setPath('userData', fs.mkdtempSync(path.join(os.tmpdir(), 'vh-phase05-render-')))
  app.setAppUserModelId('com.vibehealth.phase05-render')
  app.commandLine.appendSwitch('force-device-scale-factor', '1')
  app.disableHardwareAcceleration()
  await app.whenReady()

  fs.mkdirSync(outDir, { recursive: true })
  if (debugLog) fs.writeFileSync(debugLog, '')
  debug('ready; registering request listener')
  const requests = []
  session.defaultSession.webRequest.onBeforeRequest((details, callback) => {
    requests.push(details.url)
    callback({})
  })
  debug('request listener registered')

  const win = new BrowserWindow({
    show: false,
    width: VIEWPORT.width,
    height: VIEWPORT.height,
    useContentSize: true,
    webPreferences: {
      offscreen: true,
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
      backgroundThrottling: false,
    },
  })
  const wc = win.webContents
  const consoleMessages = []
  wc.on('console-message', (...argv) => {
    const [first, second] = argv
    if (first && typeof first === 'object' && 'message' in first) {
      consoleMessages.push({ level: String(first.level), message: String(first.message) })
    } else {
      consoleMessages.push({ level: String(first), message: String(second) })
    }
  })

  const settle = () => wc.executeJavaScript(`new Promise((resolve) => {
    const done = () => requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(() => resolve(true), 300)))
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(done, done); else done()
  })`)
  const resize = async (width, height) => {
    debug(`resize ${width}x${height}: start`)
    win.setContentSize(width, height)
    await settle()
    debug('resize: done')
  }
  const loadView = async (search) => {
    requests.length = 0
    consoleMessages.length = 0
    debug(`load ${search === null ? '(no search)' : search}: start`)
    await wc.loadFile(path.join(protoDir, 'index.html'), search === null ? {} : { search })
    debug('load: resolved')
    await settle()
    debug('settle: done')
  }

  const analysis = {}
  const viewRequests = {}
  const viewConsole = {}
  const overflows = {}
  for (const view of VIEWS) {
    // The window already opens at the viewport size, and nothing may wait for a frame
    // before the first page has loaded: about:blank never paints.
    if (view !== VIEWS[0]) await resize(VIEWPORT.width, VIEWPORT.height)
    await loadView(`view=${view}`)
    debug(`${view}: measuring`)
    const measure = await wc.executeJavaScript(`(${pageMeasure.toString()})()`)
    debug(`${view}: measured ${measure.textRuns.length} text runs`)
    const image = await wc.capturePage()
    debug(`${view}: captured`)
    const png = image.toPNG()
    const file = path.join(outDir, `${view}.png`)
    fs.writeFileSync(file, png)
    const size = image.getSize()
    analysis[view] = analyzeView(measure)
    analysis[view].copy = scanCopy(measure.text)
    analysis[view].screenshot = {
      path: rel(file), bytes: png.length, sha256: sha256(png), image_size: [size.width, size.height],
    }
    viewRequests[view] = requests.slice()
    viewConsole[view] = consoleMessages.slice()
    overflows[view] = [{ width: VIEWPORT.width, height: VIEWPORT.height, ...measure.overflow }]
    for (const [width, height] of EXTRA_SIZES) {
      debug(`${view}: extra size ${width}x${height}`)
      await resize(width, height)
      overflows[view].push({ width, height, ...(await wc.executeJavaScript(`(${pageOverflow.toString()})()`)) })
    }
    debug(`${view}: done`)
  }

  // Entry points: opened without a view parameter, and with an unknown one.
  debug('entry points: start')
  const entry = {}
  await resize(VIEWPORT.width, VIEWPORT.height)
  await loadView(null)
  entry.withoutParameter = await wc.executeJavaScript('document.body.dataset.view')
  await loadView('view=nope')
  entry.unknownParameter = await wc.executeJavaScript('document.body.dataset.view')
  debug('entry points: done')

  await loadView('view=today')
  debug('interactions: start')
  const interactions = await wc.executeJavaScript(`(${pageInteractions.toString()})()`)
  debug('interactions: done')
  const fonts = await wc.executeJavaScript(`(${pageFonts.toString()})(${JSON.stringify(PROBE_FAMILIES)})`)
  debug('fonts: done')

  // Overview sheet: a real render of the six PNGs that were just written.
  const cellWidth = Math.floor((OVERVIEW.width - OVERVIEW.pad * 2 - OVERVIEW.gap) / 2)
  const imageWidth = cellWidth - 24
  const imageHeight = Math.round(imageWidth * VIEWPORT.height / VIEWPORT.width)
  const rows = Math.ceil(VIEWS.length / 2)
  const overviewHeight = OVERVIEW.pad * 2 + OVERVIEW.header + rows * (OVERVIEW.label + imageHeight) + (rows - 1) * OVERVIEW.gap
  const figures = VIEWS.map((view) => {
    const src = pathToFileURL(path.join(outDir, `${view}.png`)).href
    return `<figure><figcaption>${LABELS[view]}</figcaption><img src="${src}"></figure>`
  }).join('')
  const sheet = path.join(app.getPath('userData'), 'overview.html')
  fs.writeFileSync(sheet, `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><title>overview</title><style>
    html,body{margin:0;overflow:hidden;background:#E9E8E4;font-family:"Microsoft YaHei","Segoe UI",sans-serif;color:#2E3752}
    .sheet{padding:${OVERVIEW.pad}px}
    h1{margin:0;font-size:28px;line-height:36px;font-weight:650}
    .sub{margin:4px 0 0;font-size:13px;line-height:18px;color:#7A8190}
    .grid{margin-top:${OVERVIEW.header - 58}px;display:grid;grid-template-columns:repeat(2,${cellWidth}px);gap:${OVERVIEW.gap}px}
    figure{margin:0;background:#FFFEFB;border-radius:14px 14px 4px 4px;padding:12px 12px 0;box-shadow:0 10px 30px rgba(35,45,70,.07)}
    figcaption{font-size:20px;letter-spacing:.04em;height:${OVERVIEW.label - 12}px;line-height:${OVERVIEW.label - 12}px}
    img{display:block;width:${imageWidth}px;height:${imageHeight}px;border-radius:8px;background:#F4F2EE}
  </style></head><body><div class="sheet">
    <h1>VibeHealth · Phase 05A</h1>
    <p class="sub">Quiet Atelier 候选 · 本机 Chromium 实际渲染（1600×1000，缩放 1）· 未经人工批准</p>
    <div class="grid">${figures}</div>
  </div></body></html>`)
  await resize(OVERVIEW.width, overviewHeight)
  debug(`overview: loading sheet ${OVERVIEW.width}x${overviewHeight}`)
  await wc.loadFile(sheet)
  await settle()
  await wc.executeJavaScript('Promise.all([...document.images].map((img) => img.decode().catch(() => null)))')
  debug('overview: images decoded')
  const sheetImage = await wc.capturePage()
  debug('overview: captured')
  const sheetPng = sheetImage.toPNG()
  const sheetFile = path.join(outDir, 'overview.png')
  fs.writeFileSync(sheetFile, sheetPng)

  // Compare with the screenshots that came inside the delivery package, if present.
  let comparison = null
  if (compareDir) {
    comparison = {}
    for (const view of [...VIEWS, 'overview']) {
      const theirs = path.join(compareDir, `${view}.png`)
      comparison[view] = fs.existsSync(theirs)
        ? pixelDiff(theirs, path.join(outDir, `${view}.png`), nativeImage)
        : { error: 'PACKAGE_FILE_MISSING' }
    }
  }

  // Literal scan of the stylesheet against the token file.
  const cssFacts = scanCss(fs.readFileSync(path.join(protoDir, 'styles.css'), 'utf8'))
  const tokens = JSON.parse(fs.readFileSync(tokensPath, 'utf8'))
  const tokenColors = Object.fromEntries(Object.entries(tokens.colors).map(([name, c]) => [c.value.toUpperCase(), name]))
  const untokenizedColors = Object.keys(cssFacts.colors).filter((key) => !tokenColors[key])
  const protoUrl = pathToFileURL(protoDir).href.toLowerCase()
  const requestSummary = {}
  for (const [view, list] of Object.entries(viewRequests)) {
    const other = list.filter((u) => !u.toLowerCase().startsWith(protoUrl))
    requestSummary[view] = {
      total: list.length,
      fileUnderPrototype: list.length - other.length,
      http: list.filter((u) => /^https?:/i.test(u)).length,
      other,
    }
  }

  const generated = new Date().toISOString()
  const renderer = {
    engine: 'Electron offscreen BrowserWindow, loadFile (file://), capturePage',
    electron: process.versions.electron,
    chrome: process.versions.chrome,
    node: process.versions.node,
    platform: process.platform,
    os: `${os.type()} ${os.release()}`,
    arch: process.arch,
    hardware_acceleration: false,
  }
  const command = `node node_modules/electron/cli.js ${rel(__filename)} --prototype ${rel(protoDir)} --out ${rel(outDir)}${compareDir ? ` --compare ${rel(compareDir)}` : ''}`
  const protoFiles = PROTOTYPE_FILES.map((name) => {
    const buffer = fs.readFileSync(path.join(protoDir, name))
    return { path: rel(path.join(protoDir, name)), bytes: buffer.length, sha256: sha256(buffer) }
  })

  const measurements = {
    generated_utc: generated,
    renderer,
    entry,
    interactions,
    fonts,
    console: viewConsole,
    requests: requestSummary,
    overflows,
    views: analysis,
    css: { ...cssFacts, untokenizedColors, tokenColors, tokensFile: rel(tokensPath) },
    tokensFile: rel(tokensPath),
  }
  const measurementsFile = path.join(outDir, 'measurements.json')
  const measurementsText = `${JSON.stringify(measurements, null, 2)}\n`
  fs.writeFileSync(measurementsFile, measurementsText)

  const manifest = {
    schema_version: 1,
    status: 'rendered_candidate_pending_human_approval',
    generated_utc: generated,
    renderer,
    viewport: { width: VIEWPORT.width, height: VIEWPORT.height, device_scale_factor: 1 },
    fonts,
    command,
    prototype: { dir: rel(protoDir), files: protoFiles },
    screenshots: [
      ...VIEWS.map((view) => ({ view, path: analysis[view].screenshot.path, bytes: analysis[view].screenshot.bytes, sha256: analysis[view].screenshot.sha256, image_size: analysis[view].screenshot.image_size })),
      {
        view: 'overview', path: rel(sheetFile), bytes: sheetPng.length, sha256: sha256(sheetPng),
        image_size: [sheetImage.getSize().width, sheetImage.getSize().height], derived_from: VIEWS,
      },
    ],
    measurements: { path: rel(measurementsFile), bytes: measurementsText.length, sha256: sha256(measurementsText) },
    comparison_with_package: comparison ? { package_dir: rel(compareDir), a: 'package screenshot', b: 'this render', results: comparison } : null,
    human_approval: 'pending',
  }
  const manifestFile = path.join(outDir, 'manifest.json')
  const manifestText = `${JSON.stringify(manifest, null, 2)}\n`
  fs.writeFileSync(manifestFile, manifestText)
  debug('manifest written')

  process.stdout.write(`${JSON.stringify({
    manifest: rel(manifestFile),
    manifest_sha256: sha256(manifestText),
    renderer,
    entry,
    interactionsOk: interactions.filter((s) => s.ok !== false).length,
    interactionsTotal: interactions.length,
    httpRequests: Object.values(requestSummary).reduce((n, r) => n + r.http, 0),
    consoleMessages: Object.values(viewConsole).reduce((n, c) => n + c.length, 0),
    fonts,
    screenshots: manifest.screenshots.map((s) => ({ view: s.view, bytes: s.bytes, image_size: s.image_size })),
    comparison,
    sizes: Object.fromEntries(VIEWS.map((v) => [v, {
      runs: analysis[v].textRuns, below13: analysis[v].runsBelow13px, belowAA: analysis[v].contrast.belowAA,
      controls: analysis[v].controls.total, unnamed: analysis[v].controls.unnamed,
    }])),
    untokenizedColors: untokenizedColors.length,
  })}\n`)
  app.exit(0)
}

// Electron 45 does not make the entry script `require.main`, so do not gate on that.
if (!process.versions.electron || process.type !== 'browser') {
  process.stderr.write('run me with the bundled Electron: node node_modules/electron/cli.js <this file> --out <dir>\n')
  process.exit(2)
}
// Watchdog: a hung render must not leave a stray Electron process behind.
setTimeout(() => {
  process.stderr.write('RENDER TIMEOUT after 120s\n')
  process.exit(4)
}, 120000)
run().catch((err) => {
  process.stderr.write(`RENDER FAILED: ${err && err.stack}\n`)
  process.exit(1)
})
