// 主窗口的自检与取证。只在 `electron . --selftest`（runAppChecks）和 `electron . --shot-app`（captureEvidence）
// 下被 main.cjs 加载；正常运行时这个文件不进内存。
const fs = require('fs')
const path = require('path')
const assert = require('node:assert/strict')
const { createHash } = require('crypto')
const { execFileSync } = require('child_process')
const { pathToFileURL } = require('node:url')
const { nativeImage } = require('electron')

const ROUTES = ['today', 'plan', 'evidence', 'settings']
const ROUTE_TITLES = { today: '今天的节奏', plan: '你的日常节奏', evidence: '科学依据', settings: '设置' }
const CSP = "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self'; connect-src 'none'; object-src 'none'; base-uri 'none'; form-action 'none'"
const APPROVED_BASELINE = 'sha256:f611af097dbe6ae83b6b71d1b3b8d20203ab0476556604f0de4377207f16b7f0'
// 实现清单里要记下哈希的源文件：截图是这些字节渲染出来的
const RENDER_SOURCES = [
  'app/app.html', 'app/app.css', 'app/app.js', 'app/views.js', 'app/assets/whale-tail.svg',
  'electron/app-preload.cjs', 'electron/main.cjs', 'electron/preload.cjs',
  'src/panel.html', 'src/panel.css', 'src/panel.js',
  'src/pet.html', 'src/pet.css', 'src/pet.js', 'src/scheduler.cjs', 'src/health/data/evidence.json',
]
// 合成图的底色（#E4E7EC），按位图里的顺序 B、G、R 拆开
const BACKDROP = { b: 0xEC, g: 0xE7, r: 0xE4 }

const sha256 = (buffer) => createHash('sha256').update(buffer).digest('hex')
const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
const clone = (value) => JSON.parse(JSON.stringify(value))

async function until(check, ms = 6000) {
  const end = Date.now() + ms
  let value = await check()
  while (!value && Date.now() < end) {
    await delay(50)
    value = await check()
  }
  return value
}

function forcedScale() {
  const arg = process.argv.find((item) => item.startsWith('--scale=')) || ''
  const value = arg.slice('--scale='.length)
  return /^\d+(\.\d+)?$/.test(value) ? Number(value) : null
}

// 在窗口的页面里跑（会被转成字符串交给 executeJavaScript，所以里面不能用模板字符串）：
// 字号、对比度、可访问名称、焦点样式、点击目标、语言与标题层级。
function auditDom() {
  const MIN_FONT = 13
  const parse = (color) => {
    const match = color.match(/[\d.]+/g)
    if (!match) return null
    return { r: Number(match[0]), g: Number(match[1]), b: Number(match[2]), a: match.length > 3 ? Number(match[3]) : 1 }
  }
  const channel = (value) => {
    const v = value / 255
    return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4
  }
  const luminance = (c) => 0.2126 * channel(c.r) + 0.7152 * channel(c.g) + 0.0722 * channel(c.b)
  const ratio = (a, b) => {
    const pair = [luminance(a), luminance(b)].sort((x, y) => y - x)
    return (pair[0] + 0.05) / (pair[1] + 0.05)
  }
  const over = (top, base) => ({
    r: top.a * top.r + (1 - top.a) * base.r,
    g: top.a * top.g + (1 - top.a) * base.g,
    b: top.a * top.b + (1 - top.a) * base.b,
    a: 1,
  })
  const WHITE = { r: 255, g: 255, b: 255, a: 1 }
  // 有效的底色：沿祖先把半透明的底叠起来；遇到渐变时每个色标都算，取最差的一个
  function backgrounds(element) {
    const layers = []
    const stops = []
    for (let node = element; node && node.nodeType === 1; node = node.parentElement) {
      const style = getComputedStyle(node)
      if (style.backgroundImage && style.backgroundImage !== 'none') {
        for (const raw of style.backgroundImage.match(/rgba?\([^)]*\)/g) || []) {
          const color = parse(raw)
          if (color) stops.push(color)
        }
      }
      const color = parse(style.backgroundColor)
      if (color && color.a > 0) {
        layers.push(color)
        if (color.a === 1) break
      }
    }
    let base = WHITE
    for (const layer of layers.reverse()) base = over(layer, base)
    return stops.length ? stops.map((stop) => over(stop, base)) : [base]
  }
  const shown = (element) => {
    const rect = element.getBoundingClientRect()
    return rect.width > 0 && rect.height > 0 && !element.closest('[hidden]')
  }
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT)
  const textIssues = []
  let textCount = 0
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const label = node.textContent.trim()
    if (!label) continue
    const element = node.parentElement
    if (!element || !shown(element) || element.closest('.sr-only')) continue
    const style = getComputedStyle(element)
    if (style.visibility === 'hidden' || style.opacity === '0') continue
    textCount += 1
    const size = parseFloat(style.fontSize)
    const weight = Number.parseInt(style.fontWeight, 10) || 400
    const large = size >= 24 || (size >= 18.66 && weight >= 700)
    const need = large ? 3 : 4.5
    const color = parse(style.color)
    const worst = Math.min.apply(null, backgrounds(element).map((bg) => ratio(over(color, bg), bg)))
    const sample = label.slice(0, 24)
    if (size < MIN_FONT - 0.01) textIssues.push({ kind: 'font', sample, size })
    if (!(worst >= need)) textIssues.push({ kind: 'contrast', sample, ratio: Math.round(worst * 100) / 100, need })
  }
  const nameOf = (element) => {
    const ids = (element.getAttribute('aria-labelledby') || '').split(/\s+/).filter(Boolean)
    const referenced = ids.map((id) => (document.getElementById(id) || {}).textContent || '').join(' ').trim()
    return element.getAttribute('aria-label') || referenced || element.textContent.trim()
      || (element.labels ? Array.from(element.labels).map((label) => label.textContent.trim()).join(' ') : '')
      || element.title || ''
  }
  const controls = Array.from(document.querySelectorAll('button, input, select, textarea, a[href]')).filter(shown)
  const box = (element) => element.getBoundingClientRect()
  const unnamed = controls.filter((element) => !nameOf(element)).map((element) => element.outerHTML.slice(0, 80))
  // WCAG 2.5.8：能点的东西不小于 24×24；句子里的行内文字链接不在此列
  const smallTargets = controls.filter((element) => (
    (box(element).width < 24 || box(element).height < 24) && !element.classList.contains('text-link')
  )).map((element) => (
    element.tagName.toLowerCase() + '.' + element.className + ' ' + Math.round(box(element).width) + 'x' + Math.round(box(element).height)
  ))
  const focusables = Array.from(document.querySelectorAll('button, input, [tabindex]:not([tabindex="-1"])')).filter(shown)
  let focusRing = null
  if (focusables.length) {
    const target = focusables[0]
    target.focus({ focusVisible: true })
    const active = document.activeElement === target
    const style = active ? getComputedStyle(target) : null
    focusRing = {
      active,
      focusVisible: active ? target.matches(':focus-visible') : false,
      outline: style ? style.outlineStyle + ' ' + style.outlineWidth + ' ' + style.outlineColor : 'none',
    }
    target.blur()
  }
  const headings = Array.from(document.querySelectorAll('h1,h2,h3,h4,h5,h6')).filter(shown)
  let previous = 0
  const skipped = []
  for (const heading of headings) {
    const level = Number(heading.tagName.slice(1))
    if (previous && level > previous + 1) skipped.push(heading.tagName + ':' + heading.textContent.trim().slice(0, 20))
    previous = level
  }
  const view = Array.from(document.querySelectorAll('.view[data-view]')).find((node) => !node.hidden)
  const idCounts = {}
  for (const element of document.querySelectorAll('[id]')) idCounts[element.id] = (idCounts[element.id] || 0) + 1
  const danglingRefs = []
  for (const element of document.querySelectorAll('[aria-labelledby],[aria-controls]')) {
    for (const attr of ['aria-labelledby', 'aria-controls']) {
      const ids = (element.getAttribute(attr) || '').split(/\s+/).filter(Boolean)
      for (const id of ids) if (!document.getElementById(id)) danglingRefs.push(attr + ':' + id)
    }
  }
  return {
    route: view ? view.dataset.view : null,
    title: document.title,
    lang: document.documentElement.lang,
    landmarks: {
      main: document.querySelectorAll('main').length,
      topbarInsideMain: !!document.querySelector('header.topbar') && !!document.querySelector('header.topbar').closest('main'),
      skipTargetIsMain: (document.querySelector('a.skip-link') && document.getElementById(document.querySelector('a.skip-link').getAttribute('href').slice(1))) === document.querySelector('main'),
    },
    textCount,
    textIssues,
    unnamed,
    smallTargets,
    focusRing,
    headings: { count: headings.length, h1: headings.filter((heading) => heading.tagName === 'H1').length, skipped },
    ariaCurrent: Array.from(document.querySelectorAll('.nav-item[aria-current="page"]')).map((node) => node.dataset.route),
    liveRegions: ['live-status', 'live-alert'].map((id) => !!document.getElementById(id)),
    controlCount: controls.length,
    duplicateIds: Object.keys(idCounts).filter((id) => idCounts[id] > 1),
    danglingRefs,
  }
}

function assertAudit(report, where) {
  if (report.textIssues.length) throw new Error(`${where}: text below the floor: ${JSON.stringify(report.textIssues.slice(0, 6))}`)
  if (report.unnamed.length) throw new Error(`${where}: controls without a name: ${JSON.stringify(report.unnamed.slice(0, 6))}`)
  if (report.smallTargets.length) throw new Error(`${where}: targets smaller than 24px: ${JSON.stringify(report.smallTargets.slice(0, 6))}`)
  if (report.duplicateIds.length || report.danglingRefs.length) {
    throw new Error(`${where}: broken id references: ${JSON.stringify([report.duplicateIds, report.danglingRefs])}`)
  }
  if (where.startsWith('main:')) {
    assert.deepEqual(report.landmarks, { main: 1, topbarInsideMain: false, skipTargetIsMain: true }, `${where}: page landmarks`)
  }
  const ring = report.focusRing
  if (!ring || !ring.active || !ring.focusVisible || ring.outline.indexOf('solid') !== 0) {
    throw new Error(`${where}: keyboard focus ring is not visible: ${JSON.stringify(ring)}`)
  }
}

// —— 自检：接在原有的 runSelftest 后面跑。任何一条不过就抛错，由 main.cjs 记进 selftest-result.json ——
async function runAppChecks(h) {
  const notes = []
  const fail = (message) => { throw new Error(`[app] ${message}`) }
  const js = (win, code) => win.webContents.executeJavaScript(code)
  const pet = h.petWin
  const panel = h.panelWin
  const settingsBefore = clone(h.state.settings)

  // UI02 UI04 UI29：窗口本身
  const main = await h.openMain('today')
  if (!main) fail('the main window could not be created')
  const first = await until(() => js(main, `(document.querySelector('[data-bind="version"]') || {}).textContent || ''`))
  if (!String(first).startsWith('VibeHealth ')) fail(`the first snapshot never arrived: ${first}`)
  assert.deepEqual(h.rendererConsole.filter((item) => item.level === 'warning' || item.level === 'error'), [],
    'the main window logged warnings or errors while loading')
  if (!main.isVisible()) fail('the main window is not visible after openMain')
  const prefs = main.webContents.getLastWebPreferences()
  if (prefs.contextIsolation !== true || prefs.nodeIntegration !== false || prefs.sandbox !== true) fail(`web preferences: ${JSON.stringify(prefs)}`)
  // 用的是不是主窗口专用的 preload：看渲染端实际拿到了什么（下面 UI30 那一段）——共用 preload 会暴露 window.pet
  if (!main.isResizable() || main.isAlwaysOnTop()) fail('the main window must be resizable and not always on top')
  const [contentWidth, contentHeight] = main.getContentSize()
  if (contentWidth < 920 || contentHeight < 640) fail(`content area ${contentWidth}x${contentHeight} is below 920x640`)
  notes.push('app-window', `${contentWidth}x${contentHeight}`)

  // UI30：渲染端能摸到什么
  const surface = await js(main, `({
    keys: Object.keys(window.vibeHealth).sort(),
    pet: typeof window.pet,
    require: typeof window.require,
    process: typeof window.process,
  })`)
  assert.deepEqual(surface, {
    keys: ['getSnapshot', 'onNavigate', 'onSnapshot', 'setQuiet', 'updateSettings'],
    pet: 'undefined',
    require: 'undefined',
    process: 'undefined',
  })

  // UI31 UI32：CSP 与导航守卫是真的在起作用，不只是写在源码里
  const guards = await js(main, `new Promise((resolve) => {
    const report = {}
    const meta = document.querySelector('meta[http-equiv="Content-Security-Policy"]')
    report.policy = meta ? meta.content : ''
    const button = document.createElement('button')
    button.setAttribute('onclick', 'window.__inlineHandler = true')
    document.body.appendChild(button)
    button.click()
    button.remove()
    const script = document.createElement('script')
    script.textContent = 'window.__inlineScript = true'
    document.body.appendChild(script)
    script.remove()
    report.inlineHandlerRan = window.__inlineHandler === true
    report.inlineScriptRan = window.__inlineScript === true
    report.popupOpened = window.open('about:blank') !== null
    report.styleAttributes = Array.from(document.querySelectorAll('[style]')).length
    report.scripts = Array.from(document.scripts).map((node) => node.getAttribute('src'))
    fetch('http://127.0.0.1:9/csp-probe').then(() => { report.network = 'allowed' }, () => { report.network = 'blocked' })
      .then(() => resolve(report))
  })`)
  assert.deepEqual(guards, {
    policy: CSP,
    inlineHandlerRan: false,
    inlineScriptRan: false,
    popupOpened: false,
    styleAttributes: 0,
    scripts: ['views.js', 'app.js'],
    network: 'blocked',
  })
  // 顺带确认控制台收集器真的在收：上面故意触发的 CSP 拦截应当出现在里面（取证清单里的「0 条问题」才算数）
  assert.ok(h.rendererConsole.some((item) => /Refused|Content Security Policy/i.test(item.message)),
    'the renderer console collector saw none of the CSP violations')
  await js(main, `location.href = ${JSON.stringify(pathToFileURL(path.join(h.root, 'src', 'panel.html')).href)}`)
  await delay(300)
  const stayed = await js(main, `/app\\.html$/.test(decodeURIComponent(location.pathname)) && typeof window.vibeHealth === 'object'`)
  if (!stayed) fail('will-navigate did not keep the main window on its own page')
  notes.push('app-security')

  // —— 发布加固（T-015）：四扇窗口的页面配置、桌宠三页的 CSP、导航与新窗口、权限、旧通道的发送方校验 ——
  // 每一扇窗口都是隔离、沙箱、没有 Node，不关 webSecurity，不开 webview，不许实验特性
  const strict = {
    contextIsolation: true, nodeIntegration: false, nodeIntegrationInWorker: false, sandbox: true,
    webSecurity: true, allowRunningInsecureContent: false, webviewTag: false, experimentalFeatures: false,
  }
  const pages = { main, pet, panel, settings: h.settingsWin }
  for (const [name, win] of Object.entries(pages)) {
    if (!win || win.isDestroyed()) fail(`the ${name} window is missing for the web-preference check`)
    const prefs = win.webContents.getLastWebPreferences()
    for (const [key, value] of Object.entries(strict)) {
      if (prefs[key] !== value) fail(`${name} window: ${key} is ${prefs[key]}, expected ${value}`)
    }
  }
  // 桌宠与旧设置页的姿态图把帧数写在 style 属性里，样式放行内联；快速面板没有内联样式，样式也只认本站
  const PAGE_CSP = {
    pet: "default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self'; connect-src 'none'; object-src 'none'; base-uri 'none'; form-action 'none'",
    settings: "default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self'; connect-src 'none'; object-src 'none'; base-uri 'none'; form-action 'none'",
    panel: "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self' data:; font-src 'self'; connect-src 'none'; object-src 'none'; base-uri 'none'; form-action 'none'",
  }
  const guardProbe = (win) => js(win, `new Promise((resolve) => {
    const report = { violations: [] }
    document.addEventListener('securitypolicyviolation', (event) => { report.violations.push(event.effectiveDirective) })
    const meta = document.querySelector('meta[http-equiv="Content-Security-Policy"]')
    report.policy = meta ? meta.content : ''
    const button = document.createElement('button')
    button.setAttribute('onclick', 'window.__inlineHandler = true')
    document.body.appendChild(button)
    button.click()
    button.remove()
    report.inlineHandlerRan = window.__inlineHandler === true
    delete window.__inlineHandler
    report.popupOpened = window.open('about:blank') !== null
    fetch('http://127.0.0.1:9/csp-probe').catch(() => {}).then(() => setTimeout(() => resolve(report), 200))
  })`)
  for (const [name, win] of Object.entries({ pet, panel, settings: h.settingsWin })) {
    const report = await guardProbe(win)
    if (report.policy !== PAGE_CSP[name]) fail(`${name} page CSP: ${report.policy}`)
    if (report.inlineHandlerRan) fail(`an inline event handler ran in the ${name} page`)
    if (report.popupOpened) fail(`the ${name} page opened a new window`)
    if (!report.violations.some((directive) => /script-src/.test(directive))) {
      fail(`${name} page: the inline handler was not stopped by CSP (${report.violations.join(',')})`)
    }
    if (!report.violations.includes('connect-src')) fail(`${name} page: the network request was not stopped by CSP`)
    // 这扇窗口只认自己的页面：让它跳去主窗口的页面，应该原地不动
    await js(win, `location.href = ${JSON.stringify(pathToFileURL(path.join(h.root, 'app', 'app.html')).href)}`)
  }
  await delay(300)
  const own = { pet: 'pet\\.html', panel: 'panel\\.html', settings: 'settings\\.html' }
  for (const [name, win] of Object.entries({ pet, panel, settings: h.settingsWin })) {
    const stayed = await js(win, `new RegExp(${JSON.stringify(own[name])} + '$').test(decodeURIComponent(location.pathname)) && typeof window.vibeHealth === 'undefined'`)
    if (!stayed) fail(`will-navigate let the ${name} window leave its own page`)
  }
  // 权限一律拒绝：定位直接拿到「拒绝」，通知拿不到授权
  const permission = await js(pet, `new Promise((resolve) => {
    navigator.geolocation.getCurrentPosition(() => resolve('granted'), (error) => resolve('error ' + error.code + ' ' + error.message), { timeout: 4000 })
  })`)
  if (!/^error 1\b/.test(permission)) fail(`geolocation was not refused: ${permission}`)
  assert.equal(await js(pet, `Notification.permission`), 'denied')
  notes.push('release-hardening', 'web preferences x4', 'CSP x3', 'navigation + new window denied x3', 'permissions refused')

  // 旧通道：发送方不对的一律被拒，理由里点名是哪扇窗口，状态不留痕迹（策略表在 electron/ipc-policy.cjs）
  const beforeRefusals = clone(h.state.settings)
  const quietBeforeRefusals = h.state.runtime.quiet
  const attempt = (win, code) => js(win, `${code}.then(() => 'resolved', (error) => 'rejected: ' + error.message)`)
  // 退出只认快速面板：从桌宠页面调它必须被拒——要是没拒，应用会当场退出，这份自检也就写不出结果
  const fromPet = await Promise.all([
    attempt(pet, 'window.pet.startRest()'),
    attempt(pet, 'window.pet.openSettings()'),
    attempt(pet, 'window.pet.updateSettings({ sound: false })'),
    attempt(pet, 'window.pet.getStatus()'),
    attempt(pet, 'window.pet.quit()'),
  ])
  const fromPanel = await Promise.all([
    attempt(panel, 'window.pet.updateSettings({ eyeIntervalMin: 30 })'),
    attempt(panel, 'window.pet.savePos()'),
    attempt(panel, 'window.pet.openPanel()'),
  ])
  for (const [where, results] of [['pet', fromPet], ['panel', fromPanel]]) {
    for (const result of results) {
      if (!result.startsWith('rejected: ') || !result.includes(`来自 ${where}`)) fail(`${where} called a channel it does not own: ${result}`)
    }
  }
  assert.deepEqual(clone(h.state.settings), beforeRefusals)
  assert.equal(h.state.runtime.quiet, quietBeforeRefusals)
  notes.push('release-ipc', 'pet and panel cannot call each other\'s channels; quit is the Quick Panel\'s alone')

  // UI03 UI33：四个页面，鼠标点得进，键盘也走得进
  const navButtons = await js(main, `Array.from(document.querySelectorAll('.nav-item[data-route]')).map((b) => b.dataset.route + '=' + b.textContent.trim())`)
  assert.deepEqual(navButtons, ['today=今日', 'plan=节奏', 'evidence=科学依据', 'settings=设置'])
  const page = (win) => js(win, `(() => {
    const view = Array.from(document.querySelectorAll('.view[data-view]')).find((v) => !v.hidden)
    return {
      view: view && view.dataset.view,
      current: Array.from(document.querySelectorAll('.nav-item[aria-current="page"]')).map((b) => b.dataset.route),
      title: document.getElementById('page-title').textContent,
      doc: document.title,
      focus: document.activeElement && document.activeElement.id,
    }
  })()`)
  for (const route of ['plan', 'evidence', 'settings', 'today']) {
    await js(main, `document.querySelector('.nav-item[data-route="${route}"]').click()`)
    await delay(80)
    assert.deepEqual(await page(main), {
      view: route, current: [route], title: ROUTE_TITLES[route], doc: `${ROUTE_TITLES[route]} · VibeHealth`, focus: 'page-title',
    })
  }
  // 真的从窗口送按键进去（不是在页面里造事件）。Electron 的合成输入不会自己生成 char，
  // 而 Enter 是在 char（回车符）那一步点下按钮的，所以替它补上；空格则是松开时点。
  // keyCode 用 Electron 的键名（Down / Up），到了页面里就是 KeyboardEvent.key 的 ArrowDown。
  const tap = async (keyCode) => {
    const virtual = { Enter: 13, Tab: 9, ' ': 32, Down: 40, Up: 38, Home: 36, End: 35 }[keyCode]
    main.webContents.focus()
    main.webContents.sendInputEvent({ type: 'keyDown', keyCode, windowsVirtualKeyCode: virtual })
    if (keyCode === 'Enter') main.webContents.sendInputEvent({ type: 'char', keyCode: '\r' })
    main.webContents.sendInputEvent({ type: 'keyUp', keyCode, windowsVirtualKeyCode: virtual })
    await delay(120)
  }
  await js(main, `document.querySelector('.nav-item[data-route="evidence"]').focus()`)
  await tap('Enter')
  if ((await page(main)).view !== 'evidence') fail('Enter on a focused nav button did not change the page')
  await js(main, `document.querySelector('.nav-item[data-route="today"]').focus()`)
  await tap('Tab')
  assert.equal(await js(main, `document.activeElement && document.activeElement.dataset.route`), 'plan', 'Tab must move along the nav')
  await tap(' ')
  if ((await page(main)).view !== 'plan') fail('Space on a focused nav button did not change the page')
  assert.equal(await js(main, `document.activeElement && document.activeElement.id`), 'page-title',
    'changing the page must move focus to the new page title')
  await js(main, `document.querySelector('.nav-item[data-route="plan"]').focus()`)
  await tap('Tab')
  assert.equal(await js(main, `document.activeElement && document.activeElement.dataset.route`), 'evidence', 'a second Tab must reach the next nav button')
  await js(main, `document.querySelector('.nav-item[data-route="settings"]').click()`)
  await delay(80)
  await js(main, `document.getElementById('tab-general').focus()`)
  await tap('Down')
  assert.deepEqual(await js(main, `({
    selected: Array.from(document.querySelectorAll('[role="tab"][aria-selected="true"]')).map((t) => t.id),
    shown: Array.from(document.querySelectorAll('[role="tabpanel"]')).filter((p) => !p.hidden).map((p) => p.id),
    focus: document.activeElement.id,
  })`), { selected: ['tab-reminders'], shown: ['panel-reminders'], focus: 'tab-reminders' })
  await tap('End')
  assert.equal(await js(main, `document.activeElement.id`), 'tab-model', 'End must jump to the last tab')
  await tap('Up')
  assert.equal(await js(main, `document.activeElement.id`), 'tab-privacy', 'ArrowUp must move back one tab')
  await tap('Home')
  assert.deepEqual(await js(main, `({
    selected: Array.from(document.querySelectorAll('[role="tab"][aria-selected="true"]')).map((t) => t.id),
    focus: document.activeElement.id,
  })`), { selected: ['tab-general'], focus: 'tab-general' })
  notes.push('app-nav', 'mouse+keyboard: Enter, Space, Tab, arrows, Home, End')

  // UI16–UI20 UI25：今日页只有真实的旧版提醒设置与「未接入」的说明
  await js(main, `document.querySelector('.nav-item[data-route="today"]').click()`)
  await delay(80)
  const today = await js(main, `document.querySelector('[data-view="today"]').innerText`)
  const settingsNow = clone(h.state.settings)
  for (const must of [
    '电脑活动感知尚未接入生产路径', '实际用眼与久坐状态未知', '基础桌宠提醒', '默认不保存行为历史', '推迟、跳过、关闭不会被记账',
    '不计算健康分数', '现在没有提醒', `每 ${settingsNow.eyeIntervalMin} 分钟`,
  ]) {
    if (!today.includes(must)) fail(`the today page is missing "${must}"`)
  }
  if (/02h|14m|演示数据|候选干预|NOT APPROVED|Design candidate|复用现有角色立绘|正在检测/.test(today)) {
    fail(`the today page shows demo or invented data: ${RegExp.lastMatch}`)
  }
  if (/\d+\s*%|连续\s*\d+\s*天|健康总分|排名/.test(today)) fail('the today page shows a score, a streak or a ranking')
  notes.push('app-today')

  // UI21–UI23：科学依据页只有来源元数据与审核状态
  const registry = JSON.parse(fs.readFileSync(path.join(h.root, 'src', 'health', 'data', 'evidence.json'), 'utf8'))
  await js(main, `document.querySelector('.nav-item[data-route="evidence"]').click()`)
  await delay(150)
  const evidence = await js(main, `({
    ids: Array.from(document.querySelectorAll('[data-evidence-id]')).map((b) => b.dataset.evidenceId),
    text: document.querySelector('[data-view="evidence"]').innerText,
    detail: document.getElementById('evidence-detail-title').textContent,
  })`)
  assert.deepEqual(evidence.ids, registry.records.map((record) => record.id))
  for (const must of ['来源已登记不等于医学审核通过', '临床审核待完成', ...registry.records.map((record) => record.title)]) {
    if (!evidence.text.includes(must)) fail(`the evidence page is missing "${must}"`)
  }
  for (const record of registry.records) {
    if (record.supports_claim && evidence.text.includes(record.supports_claim)) fail(`${record.id} shows its claim`)
  }
  assert.equal(evidence.detail, registry.records[0].title)
  await js(main, `document.querySelectorAll('[data-evidence-id]')[1].click()`)
  await delay(80)
  assert.equal(await js(main, `document.getElementById('evidence-detail-title').textContent`), registry.records[1].title)
  assert.equal(await js(main, `document.querySelectorAll('[data-evidence-id][aria-current="true"]').length`), 1)
  notes.push(`app-evidence records:${registry.records.length}`)

  // UI12 UI13 UI24：节奏页读写的就是现行调度器的设置，两处渲染是同一份
  await js(main, `document.querySelector('.nav-item[data-route="plan"]').click()`)
  await delay(150)
  const pressed = () => js(main, `Array.from(document.querySelectorAll('.choices')).map((g) => {
    const chip = g.querySelector('[aria-pressed="true"]')
    return g.dataset.setting + '=' + (chip ? chip.textContent : 'none')
  }).join(' | ')`)
  const expectPressed = (s) => [0, 1].map(() => [
    `eyeIntervalMin=${s.eyeIntervalMin} 分钟`, `restSec=${s.restSec} 秒`, `postponeMin=${s.postponeMin} 分钟`,
    `standIntervalMin=${s.standIntervalMin} 分钟`, `waterIntervalMin=${s.waterIntervalMin} 分钟`,
  ].join(' | ')).join(' | ')
  const planBefore = clone(h.state.settings)
  assert.equal(await pressed(), expectPressed(planBefore))
  await js(main, `Array.from(document.querySelectorAll('[data-view="plan"] .choices[data-setting="eyeIntervalMin"] .chip')).find((c) => c.textContent === '30 分钟').click()`)
  assert.deepEqual(await until(() => (h.state.settings.eyeIntervalMin === 30 ? clone(h.state.settings) : null)), { ...planBefore, eyeIntervalMin: 30 })
  assert.equal(await pressed(), expectPressed({ ...planBefore, eyeIntervalMin: 30 }))
  await js(main, `document.querySelector('[data-view="plan"] [data-toggle="standEnabled"]').click()`)
  await until(() => h.state.settings.standEnabled === true)
  assert.deepEqual(await js(main, `(() => {
    const row = document.querySelector('[data-view="plan"] [data-rule="stand"]')
    return {
      checked: row.querySelector('[data-toggle]').getAttribute('aria-checked'),
      hidden: row.querySelector('[data-params]').hidden,
      note: row.querySelector('[data-bind="rule-note"]').textContent,
    }
  })()`), { checked: 'true', hidden: false, note: `已启用 · 每 ${planBefore.standIntervalMin} 分钟提醒一次` })
  await js(main, `document.querySelector('[data-view="plan"] [data-toggle="bedtimeEnabled"]').click()`)
  await until(() => h.state.settings.bedtimeEnabled === true)
  await js(main, `(() => {
    const input = document.querySelector('[data-view="plan"] input[data-setting="bedtime"]')
    input.value = '22:30'
    input.dispatchEvent(new Event('change', { bubbles: true }))
  })()`)
  await until(() => h.state.settings.bedtime === '22:30')
  assert.deepEqual(clone(h.state.settings), {
    ...planBefore, eyeIntervalMin: 30, standEnabled: true, bedtimeEnabled: true, bedtime: '22:30',
  })
  notes.push('app-plan', 'eye=30 stand=on bedtime=22:30')

  // UI14 UI15 UI24：设置页的开关改的都是现行字段；安静仍走 scheduler.setQuiet
  await js(main, `document.querySelector('.nav-item[data-route="settings"]').click()`)
  await delay(80)
  for (const [selector, read] of [
    ['.switch[data-toggle="openAtLogin"]', () => h.state.settings.openAtLogin],
    ['.switch[data-toggle="sound"]', () => h.state.settings.sound],
  ]) {
    await js(main, `document.querySelector('${selector}').click()`)
    await until(() => read() === true)
    assert.equal(await js(main, `document.querySelector('${selector}').getAttribute('aria-checked')`), 'true')
    await js(main, `document.querySelector('${selector}').click()`)
    await until(() => read() === false)
  }
  await js(main, `document.querySelector('.switch[data-quiet]').click()`)
  await until(() => h.state.runtime.quiet === true)
  await until(() => js(pet, `document.querySelector('.sprite-host').className`).then((name) => name.includes('pose-still')))
  assert.equal(await js(main, `document.querySelector('.switch[data-quiet]').getAttribute('aria-checked')`), 'true')
  await js(main, `document.querySelector('.switch[data-quiet]').click()`)
  await until(() => h.state.runtime.quiet === false)
  // 五个页签逐个点开看：藏着的页签不在 innerText 里
  const settingsText = await js(main, `(() => {
    const out = []
    for (const tab of document.querySelectorAll('[role="tab"]')) {
      tab.click()
      const panel = document.getElementById(tab.getAttribute('aria-controls'))
      out.push(panel ? panel.innerText : '')
    }
    document.getElementById('tab-general').click()
    return out.join('\\n')
  })()`)
  for (const must of ['尚未接入生产路径', '临床审核待完成', '不会调用任何模型 API', '默认不保存行为历史']) {
    if (!settingsText.includes(must)) fail(`the settings page is missing "${must}"`)
  }
  if (/电脑活动估计|手动工作时段|本地行为记录/.test(settingsText)) fail('the settings page offers a control that has no real function')
  // 设置页里能动的只有现行字段：常规两个开关、安静一个、提醒页签四个，外加一个时间框
  assert.deepEqual(
    await js(main, `Array.from(document.querySelectorAll('[data-view="settings"] .switch')).map((b) => b.dataset.toggle || 'quiet').sort()`),
    ['bedtimeEnabled', 'eyeEnabled', 'openAtLogin', 'quiet', 'sound', 'standEnabled', 'waterEnabled'],
  )
  assert.deepEqual(
    await js(main, `Array.from(document.querySelectorAll('[data-view="settings"] input')).map((i) => i.type + ':' + i.dataset.setting)`),
    ['time:bedtime'],
  )
  notes.push('app-settings')

  // UI26–UI28：从渲染端发来的，不合规的一律被拒；合规的照常生效
  // （安静开关除外：preload 发送前就把值转成了布尔，渲染端发不出别的类型；那一条在下面直接调主进程的处理器验证）
  const verdicts = await js(main, `Promise.all([
    window.vibeHealth.updateSettings({ eyeIntervalMin: 4 }).then(() => 'resolved', () => 'rejected'),
    window.vibeHealth.updateSettings({ position: { x: 1, y: 2 } }).then(() => 'resolved', () => 'rejected'),
    window.vibeHealth.updateSettings('start-rest').then(() => 'resolved', () => 'rejected'),
    window.vibeHealth.updateSettings({ eyeEnabled: 'yes' }).then(() => 'resolved', () => 'rejected'),
    window.vibeHealth.updateSettings({}).then(() => 'resolved', () => 'rejected'),
    window.vibeHealth.updateSettings({ sound: true }).then((snap) => 'sound:' + snap.settings.sound, () => 'rejected'),
    window.vibeHealth.setQuiet(true).then((snap) => snap.runtime.quiet + ':' + snap.presentation.pose, () => 'rejected'),
  ])`)
  assert.deepEqual(verdicts, ['rejected', 'rejected', 'rejected', 'rejected', 'resolved', 'sound:true', 'true:still'])
  await js(main, `window.vibeHealth.setQuiet(false)`)
  await until(() => h.state.runtime.quiet === false)
  // 发送方不对的一律被拒，拒绝的理由里点名是哪扇窗口；状态不留任何痕迹
  const outsiders = {
    pet: pet.webContents,
    settings: h.settingsWin && h.settingsWin.webContents,
    other: null,
  }
  const frozen = clone(h.state.settings)
  for (const [channel, payload] of [['app:get-snapshot', undefined], ['app:settings:update', { sound: false }], ['app:quiet:set', true]]) {
    for (const [name, sender] of Object.entries(outsiders)) {
      assert.ok(sender || name === 'other', `${name} window is missing for the sender check`)
      assert.throws(() => h.appHandlers[channel]({ sender }, payload), (error) => error.message.includes(`来自 ${name}`),
        `${channel} must reject ${name}`)
    }
  }
  assert.deepEqual(clone(h.state.settings), frozen)
  assert.equal(h.state.runtime.quiet, false)
  // 发送方对、参数不对：同样拒绝，而且不留痕迹
  for (const bad of ['yes', 1, null, {}, []]) {
    assert.throws(() => h.appHandlers['app:quiet:set']({ sender: main.webContents }, bad), /布尔值/)
  }
  assert.throws(() => h.appHandlers['app:settings:update']({ sender: main.webContents }, { history: true }), /不支持设置的键：history/)
  assert.deepEqual(clone(h.state.settings), frozen)
  assert.equal(h.state.runtime.quiet, false)
  assert.throws(() => h.appHandlers['main-window:open']({ sender: pet.webContents }, 'today'), /不接受来自 pet/)
  for (const bad of ['rhythm', 'quick', 'TODAY', '../settings', 1]) {
    assert.throws(() => h.appHandlers['main-window:open']({ sender: panel.webContents }, bad), /不认识的路由/)
  }
  assert.equal(h.appHandlers['main-window:open']({ sender: panel.webContents }, 'plan'), true)
  await until(async () => (await page(main)).view === 'plan')
  notes.push('app-ipc', 'sender+route+settings allowlists')

  // UI04 UI07：重复打开复用同一扇窗口；关掉只是藏起来，桌宠还在，计时不受影响
  const eyeBefore = h.state.runtime.eyeRemainingMs
  // 记下渲染端每次收到的导航，以及收到时窗口是不是可见的：藏起来又显示之后，导航不许丢
  await js(main, `(() => { window.__navLog = []; window.vibeHealth.onNavigate((route) => window.__navLog.push(route + '@' + document.visibilityState)) })()`)
  assert.equal(await h.openMain('plan'), main, 'openMain must reuse the one main window')
  main.close()
  await delay(250)
  if (main.isDestroyed() || main.isVisible()) fail('closing the main window must only hide it')
  if (!pet || pet.isDestroyed() || !panel || panel.isDestroyed()) fail('closing the main window must not close the pet or the panel')
  const eyeAfter = h.state.runtime.eyeRemainingMs
  if (!(eyeAfter <= eyeBefore && eyeBefore - eyeAfter < 5000)) {
    fail(`opening or closing the main window changed the eye timer: ${eyeBefore} -> ${eyeAfter}`)
  }
  assert.equal(await h.openMain('today'), main)
  const reopened = await until(async () => main.isVisible() && (await page(main)).view === 'today', 4000)
  const reopenedTrace = await js(main, `JSON.stringify(window.__navLog)`)
  if (!reopened) fail(`reopening did not land on today; navigations received: ${reopenedTrace}`)
  await h.openSettings()
  const landed = await until(async () => (await page(main)).view === 'settings', 4000)
  const trace = await js(main, `JSON.stringify(window.__navLog)`)
  if (!landed) fail(`the tray "设置" entry must land on the settings page; navigations received: ${trace}`)
  notes.push('app-reuse-close')

  // UI05：托盘菜单的入口。自检不建托盘，所以直接调菜单项（菜单就是用这个模板建的）
  const trayItems = h.trayMenu.filter((item) => item.label)
  assert.deepEqual(trayItems.map((item) => item.label), ['先躲起来', '安静一会儿', '打开 VibeHealth', '设置', '退出'])
  trayItems.find((item) => item.label === '打开 VibeHealth').click()
  const fromTray = await until(async () => main.isVisible() && (await page(main)).view === 'today', 4000)
  if (!fromTray) fail('the tray "打开 VibeHealth" entry did not open the main window on today')
  trayItems.find((item) => item.label === '设置').click()
  const traySettings = await until(async () => (await page(main)).view === 'settings', 4000)
  if (!traySettings) fail('the tray "设置" entry did not land on the settings page')
  notes.push('app-tray', '打开 VibeHealth → today, 设置 → settings')

  // UI06 UI10：快速面板的入口
  await js(pet, `window.pet.openPanel()`)
  await until(() => h.panelCard, 5000)
  await delay(300)
  const entry = await js(panel, `(() => {
    const button = document.querySelector('[data-panel="open"]')
    const card = document.querySelector('.panel').getBoundingClientRect()
    return {
      label: button ? button.textContent : null,
      actions: Array.from(document.querySelectorAll('.panel [data-panel]')).map((b) => b.dataset.panel).sort(),
      fits: card.right <= window.innerWidth + 0.5 && card.bottom <= window.innerHeight + 0.5,
      width: card.width,
      height: card.height,
    }
  })()`)
  assert.equal(entry.label, '打开 VibeHealth')
  assert.deepEqual(entry.actions, ['hide', 'open', 'quiet', 'quit', 'rest', 'settings'])
  if (!entry.fits) fail(`the panel card does not fit its window: ${entry.width}x${entry.height}`)
  await js(panel, `document.querySelector('[data-panel="open"]').click()`)
  await until(async () => main.isVisible() && (await page(main)).view === 'today', 5000)
  await until(() => !panel.isVisible(), 2000)
  notes.push(`app-panel-entry card:${Math.round(entry.width)}x${Math.round(entry.height)}`)

  // 回退路径：主窗口加载失败时回到旧设置窗口，之后还能恢复
  h.setMainPageOverride(path.join(h.root, 'app', 'no-such-page.html'))
  main.destroy()
  await delay(100)
  if (h.mainWin) fail('a destroyed main window is still registered')
  const fallen = await h.openMain('settings')
  h.setMainPageOverride(null)
  if (fallen !== null) fail('a failed main-window load must report failure')
  await until(() => h.settingsWin && h.settingsWin.isVisible(), 5000)
  if (h.mainWin) fail('a failed main-window load must not leave a main window behind')
  // 恢复：从没有窗口的状态连着打开两次（托盘上快速点两下），也只建出一扇
  const [firstOpen, secondOpen] = await Promise.all([h.openMain('plan'), h.openMain('today')])
  if (!firstOpen) fail('the main window did not come back after the fallback')
  assert.equal(firstOpen, secondOpen, 'concurrent opens must share one main window')
  const mains = []
  for (const win of h.BrowserWindow.getAllWindows()) {
    if (await win.webContents.executeJavaScript('typeof window.vibeHealth').catch(() => 'error') === 'object') mains.push(win)
  }
  assert.deepEqual(mains, [firstOpen], 'there must be exactly one main window')
  await until(() => firstOpen.isVisible())
  await until(async () => (await page(firstOpen)).view === 'today', 4000)
  // 渲染进程没了：空窗口自己收掉，下次打开重建
  firstOpen.webContents.forcefullyCrashRenderer()
  await until(() => h.mainWin === null, 5000) || fail('a crashed main window was left behind')
  const back = await h.openMain('today')
  if (!back || back === firstOpen) fail('the main window was not rebuilt after its renderer crashed')
  const fresh = await until(() => js(back, `(document.querySelector('[data-bind="version"]') || {}).textContent || ''`), 6000)
  if (!String(fresh).startsWith('VibeHealth ')) fail(`the rebuilt main window never got a snapshot: ${fresh}`)
  notes.push('app-fallback', 'legacy settings window; one window under concurrent opens; rebuilt after a renderer crash')

  // UI33–UI36：在真实的 Electron 窗口里量一遍——字号、对比度、可访问名称、焦点样式、点击目标
  const audit = (win) => win.webContents.executeJavaScript(`(${auditDom.toString()})()`)
  const audits = {}
  for (const route of ROUTES) {
    await js(back, `document.querySelector('.nav-item[data-route="${route}"]').click()`)
    await delay(200)
    audits[route] = await audit(back)
    assertAudit(audits[route], `main:${route}`)
    const report = audits[route]
    if (report.lang !== 'zh-CN' || report.headings.h1 !== 1 || report.headings.skipped.length) {
      fail(`main:${route}: language or heading structure is off: ${JSON.stringify(report.headings)} ${report.lang}`)
    }
    assert.deepEqual(report.ariaCurrent, [route])
    assert.deepEqual(report.liveRegions, [true, true])
    fs.writeFileSync(path.join(h.artifacts, `preview-app-${route}.png`), (await back.capturePage()).toPNG())
  }
  await js(pet, `window.pet.openPanel()`)
  await until(() => h.panelCard && panel.isVisible(), 5000)
  await delay(300)
  audits.quickPanel = await audit(panel)
  assertAudit(audits.quickPanel, 'quick-panel')
  fs.writeFileSync(path.join(h.artifacts, 'preview-app-quick-panel.png'), (await panel.capturePage()).toPNG())
  h.hidePanelWin()
  notes.push('app-audit', ...Object.entries(audits).map(([name, report]) => (
    `${name}: text ${report.textCount}, controls ${report.controlCount}, issues 0`
  )))

  h.state = h.scheduler.updateSettings(h.state, settingsBefore)
  h.broadcast()
  return notes
}

// —— 回退模式的自检（--selftest --legacy-ui）：主窗口整个入口停用，托盘「设置」与面板的入口都落到旧设置窗口 ——
async function runLegacyChecks(h) {
  const notes = []
  const fail = (message) => { throw new Error(`[legacy] ${message}`) }
  const js = (win, code) => win.webContents.executeJavaScript(code)
  const pet = h.petWin
  // 前面的桌宠自检已经开过旧设置窗口：先关掉，确认这些入口会自己把它开出来
  h.settingsWin.close()
  if (!(await until(() => !h.settingsWin, 3000))) fail('the legacy settings window did not close')
  // 托盘「设置」：回退模式下不开主窗口，开的是旧设置窗口
  await h.openSettings()
  if (h.mainWin) fail('the tray "设置" entry created the main window in legacy mode')
  if (!(await until(() => h.settingsWin && h.settingsWin.isVisible(), 5000))) fail('the tray "设置" entry did not open the legacy settings window')
  // 托盘菜单里没有「打开 VibeHealth」
  assert.equal(h.trayMenu.some((item) => item.label === '打开 VibeHealth'), false, 'the tray must not offer the main window in legacy mode')
  assert.equal(h.trayMenu.some((item) => item.label === '设置'), true)
  const legacyHtml = fs.readFileSync(path.join(h.root, 'src', 'settings.html'), 'utf8')
  assert.deepEqual(await js(h.settingsWin, `({
    page: decodeURIComponent(location.pathname).split('/').pop(),
    switches: document.querySelectorAll('.switch[data-setting]').length,
    footnote: document.body.innerText.includes('推迟、跳过、关掉，都不会被记下来。'),
    pet: typeof window.pet,
    vibe: typeof window.vibeHealth,
  })`), {
    page: 'settings.html',
    switches: (legacyHtml.match(/class="switch" data-setting="/g) || []).length,
    footnote: true,
    pet: 'object',
    vibe: 'undefined',
  })
  // 托盘的「打开 VibeHealth」在回退模式下不出现；就算有人调到 openMain，也只开旧设置窗口
  const legacy = h.settingsWin
  if ((await h.openMain('today')) !== null || h.settingsWin !== legacy || h.mainWin) fail('openMain created a window in legacy mode')
  // 快速面板的「打开 VibeHealth」同样落到旧设置窗口
  await js(pet, `window.pet.openPanel()`)
  await until(() => h.panelWin && h.panelWin.isVisible(), 5000)
  await js(h.panelWin, `document.querySelector('[data-panel="open"]').click()`)
  await until(() => h.panelWin && !h.panelWin.isVisible() && h.settingsWin && h.settingsWin.isVisible(), 5000)
    || fail('the panel entry did not lead to the legacy settings window')
  if (h.mainWin || h.settingsWin !== legacy) fail('the panel entry created a new window in legacy mode')
  notes.push('legacy-ui', 'no main window; tray and panel entries open the legacy settings window')
  return notes
}

// —— 取证：真实的 Electron 窗口 + 固定的种子状态，截完写清单 ——
function outDir(root) {
  const arg = process.argv.find((item) => item.startsWith('--out=')) || ''
  const value = arg.slice('--out='.length)
  return path.resolve(root, value || path.join('design', 'vibehealth', 'phase05', 'implementation-evidence'))
}

function gitHead(root) {
  try {
    return execFileSync('git', ['rev-parse', 'HEAD'], { cwd: root, encoding: 'utf8' }).trim()
  } catch {
    return null
  }
}

// 把几扇透明窗口的截图按屏幕上的相对位置叠到同一张底色图上（面板离人物多远，一眼能看出来）。
// 直接拼像素，不另开窗口：capturePage 的位图是预乘过的 BGRA、物理像素，所以按「源 + 底色 ×(1−alpha)」叠，
// 输出也是物理像素，跟显示缩放一致，字不发虚。
function compose(h, layers) {
  const scale = h.screen.getDisplayMatching(layers[0].bounds).scaleFactor || 1
  const shots = layers.map((layer) => ({
    width: layer.image.getSize().width,
    height: layer.image.getSize().height,
    pixels: layer.image.toBitmap(),
    left: Math.round(layer.bounds.x * scale),
    top: Math.round(layer.bounds.y * scale),
  }))
  const pad = Math.round(24 * scale)
  const left = Math.min(...shots.map((shot) => shot.left)) - pad
  const top = Math.min(...shots.map((shot) => shot.top)) - pad
  const width = Math.max(...shots.map((shot) => shot.left + shot.width)) - left + pad
  const height = Math.max(...shots.map((shot) => shot.top + shot.height)) - top + pad
  const out = Buffer.alloc(width * height * 4)
  for (let at = 0; at < out.length; at += 4) {
    out[at] = BACKDROP.b
    out[at + 1] = BACKDROP.g
    out[at + 2] = BACKDROP.r
    out[at + 3] = 0xFF
  }
  for (const shot of shots) {
    for (let y = 0; y < shot.height; y += 1) {
      const row = y + shot.top - top
      if (row < 0 || row >= height) continue
      for (let x = 0; x < shot.width; x += 1) {
        const column = x + shot.left - left
        if (column < 0 || column >= width) continue
        const from = (y * shot.width + x) * 4
        const alpha = shot.pixels[from + 3]
        if (alpha === 0) continue
        const to = (row * width + column) * 4
        if (alpha === 255) {
          out[to] = shot.pixels[from]
          out[to + 1] = shot.pixels[from + 1]
          out[to + 2] = shot.pixels[from + 2]
        } else {
          const keep = 1 - alpha / 255
          out[to] = Math.round(shot.pixels[from] + out[to] * keep)
          out[to + 1] = Math.round(shot.pixels[from + 1] + out[to + 1] * keep)
          out[to + 2] = Math.round(shot.pixels[from + 2] + out[to + 2] * keep)
        }
      }
    }
  }
  return nativeImage.createFromBitmap(out, { width, height })
}

async function captureEvidence(h) {
  const { app, screen } = h
  const js = (win, code) => win.webContents.executeJavaScript(code)
  const out = outDir(h.root)
  try {
    fs.mkdirSync(out, { recursive: true })
    const pet = h.petWin
    await until(async () => (
      (await js(pet, `document.readyState`)) === 'complete'
      && !!(await js(pet, `!!document.querySelector('.sprite-host.pose-idle')`))
    ), 10000)
    const main = await h.openMain('today')
    if (!main) throw new Error('the main window could not be created')
    await until(() => js(main, `(document.querySelector('[data-bind="version"]') || {}).textContent || ''`))
    const display = screen.getDisplayMatching(main.getBounds())
    const audit = (win) => win.webContents.executeJavaScript(`(${auditDom.toString()})()`)
    const audits = {}
    const screens = []

    // 截下来的必须是那一页，而且在真实的 Electron 窗口里过得了字号、对比度、名称、焦点这一套量法
    const checked = async (name, win, expect) => {
      const report = await audit(win)
      if (expect && (report.route !== expect.route || report.title !== expect.title)) {
        throw new Error(`${name}: the window shows ${report.route} "${report.title}", expected ${expect.route} "${expect.title}"`)
      }
      assertAudit(report, win === main ? `main:${name}` : name)
      audits[name] = report
      return report
    }

    const record = async (view, win, name, image, extra) => {
      const png = image.toPNG()
      const file = `${name}.png`
      fs.writeFileSync(path.join(out, file), png)
      const [contentWidth, contentHeight] = win.getContentSize()
      const report = audits[name]
      screens.push({
        view,
        file,
        window: win === main ? 'main' : 'companion',
        content_size: { width: contentWidth, height: contentHeight },
        image_size: image.getSize(),
        bytes: png.length,
        sha256: sha256(png),
        ...(report ? { audit: { text: report.textCount, controls: report.controlCount, issues: 0 } } : {}),
        ...extra,
      })
    }
    // 真实的鼠标可能正停在这扇窗口上，给某一行带上悬停样式。截图前把一次指针移动送到窗口左上角的空白处
    // （那里只有屏幕外的「跳到主要内容」链接），画面就只取决于代码，不取决于取证时鼠标停在哪。
    const parkPointer = async (win) => {
      win.webContents.sendInputEvent({ type: 'mouseMove', x: 2, y: 2 })
      await delay(200)
    }
    const shootMain = async (route, name, extra) => {
      main.webContents.send('app:navigate', route)
      await delay(600)
      await parkPointer(main)
      await checked(name, main, { route, title: `${ROUTE_TITLES[route]} · VibeHealth` })
      await record(route, main, name, await main.capturePage(), extra)
    }

    for (const route of ROUTES) await shootMain(route, `app-${route}`, { layout: 'default' })
    main.setContentSize(920, 640)
    for (const route of ['today', 'plan', 'settings']) await shootMain(route, `app-${route}-min`, { layout: 'minimum' })
    main.setContentSize(1120, 780)
    await delay(400)

    // 快速面板：贴着人物轮廓摆好后，和桌宠窗口叠成一张（面板窗口是第一次打开时才建的）
    await js(pet, `window.pet.openPanel()`)
    await until(() => h.panelCard && h.panelWin && h.panelWin.isVisible(), 6000)
    const panel = h.panelWin
    await delay(600)
    await parkPointer(panel)
    const petForPanel = await pet.capturePage()
    const panelShot = await panel.capturePage()
    await checked('quick-panel', panel, null)
    const quickPanel = compose(h, [
      { bounds: pet.getBounds(), image: petForPanel },
      { bounds: panel.getBounds(), image: panelShot },
    ])
    // 拼像素的前提（位图是预乘的 BGRA）：左上角只该有底色
    assert.deepEqual([...quickPanel.toBitmap().subarray(0, 4)], [0xEC, 0xE7, 0xE4, 0xFF], 'the composite must start from a clean backdrop corner')
    await record('quick-panel', panel, 'quick-panel', quickPanel, { layout: 'panel-on-figure', card: h.panelCard })
    h.hidePanelWin()
    await delay(400)

    // 桌面伴侣：待机，以及护眼提醒出现的时候
    await record('desktop-companion', pet, 'desktop-companion', compose(h, [{ bounds: pet.getBounds(), image: await pet.capturePage() }]), { pet_state: 'idle' })
    h.dispatch('preview-eye')
    await delay(700)
    await record('desktop-companion', pet, 'desktop-companion-prompt', compose(h, [{ bounds: pet.getBounds(), image: await pet.capturePage() }]), { pet_state: 'eye-prompt' })
    h.dispatch('skip')
    await delay(2600)

    // 整个取证过程里，渲染端不许有任何警告或错误（这里没有故意触发的 CSP 测试）
    const problems = h.rendererConsole.filter((item) => item.level === 'warning' || item.level === 'error')
    assert.deepEqual(problems, [], 'the renderer logged warnings or errors during the capture')

    const measurements = JSON.stringify({
      captured_at: new Date().toISOString(),
      scale_factor: display.scaleFactor,
      renderer_console: { messages: h.rendererConsole.length, problems: 0 },
      audits,
    }, null, 2) + '\n'
    fs.writeFileSync(path.join(out, 'measurements.json'), measurements)
    const sources = Object.fromEntries(RENDER_SOURCES.map((file) => [file, sha256(fs.readFileSync(path.join(h.root, file)))]))
    const manifest = {
      schema_version: 1,
      kind: 'vibehealth-phase05b-implementation-render',
      captured_at: new Date().toISOString(),
      renderer: 'Electron BrowserWindow.capturePage on the real app windows (seeded state, temporary userData)',
      repository_head: gitHead(h.root),
      app: { name: 'VibeHealth', version: app.getVersion() },
      environment: {
        os: `${process.platform} ${process.getSystemVersion()}`,
        arch: process.arch,
        electron: process.versions.electron,
        chromium: process.versions.chrome,
        node: process.versions.node,
      },
      display: {
        scale_factor: display.scaleFactor,
        forced_scale_factor: forcedScale(),
        // Electron 在 Windows 上不单独报 DPI：按 96 × 缩放系数折算，并写明这是折算值
        dpi: display.dpi || Math.round(96 * display.scaleFactor),
        dpi_source: display.dpi ? 'electron' : 'derived from 96 × scale_factor',
        bounds: display.bounds,
        work_area: display.workArea,
      },
      approved_baseline_subject: APPROVED_BASELINE,
      renderer_console: { messages: h.rendererConsole.length, warnings_or_errors: 0 },
      sources,
      seed: {
        // 设置就是现行默认值；下面的运行态只为取证定住画面
        settings: clone(h.state.settings),
        settings_are_defaults: JSON.stringify(h.state.settings) === JSON.stringify(h.scheduler.DEFAULT_SETTINGS),
        runtime: { phase: h.state.runtime.phase, quiet: h.state.runtime.quiet, hidden: h.state.runtime.hidden, eyeRemainingMs: h.state.runtime.eyeRemainingMs },
      },
      audit: { file: 'measurements.json', sha256: sha256(measurements) },
      screens,
    }
    const text = JSON.stringify(manifest, null, 2) + '\n'
    const file = path.join(out, 'implementation-manifest.json')
    fs.writeFileSync(file, text)
    console.log(`implementation evidence written to ${path.relative(h.root, out)}`)
    for (const item of screens) console.log(`  ${item.file}  ${item.image_size.width}x${item.image_size.height}  ${item.sha256}`)
    console.log(`  implementation-manifest.json  sha256:${sha256(text)}`)
    app.exit(0)
  } catch (error) {
    console.error('[shot-app]', error && error.stack ? error.stack : error)
    app.exit(1)
  }
}

module.exports = { runAppChecks, runLegacyChecks, captureEvidence, auditDom }
