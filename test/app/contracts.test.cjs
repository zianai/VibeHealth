// 对着源码立的契约：窗口怎么建、渲染端能碰到什么、哪些话不许出现。
// 运行时的那一份在 electron/selftest-app.cjs（`npm run selftest`）；这里只读文件，不需要 Electron。
const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('fs')
const path = require('path')
const scheduler = require('../../src/scheduler.cjs')
const { CHANNELS, PUSH_CHANNELS } = require('../../app/ipc-policy.cjs')

const root = path.join(__dirname, '..', '..')
// 受版本管理的源文件在本机是 CRLF，按 LF 读，正则里才好写换行
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8').replace(/\r\n/g, '\n')
const between = (text, from, to) => {
  const start = text.indexOf(from)
  assert.ok(start >= 0, `"${from}" not found`)
  const end = text.indexOf(to, start)
  assert.ok(end > start, `"${to}" not found after "${from}"`)
  return text.slice(start, end)
}

const mainSource = read('electron/main.cjs')
const mainAppHtml = read('app/app.html')
const preloadSource = read('electron/app-preload.cjs')
const renderer = ['app/app.js', 'app/views.js', 'app/app.html'].map(read).join('\n')

test('[UI29][UI02] the main window is a normal resizable window with an isolated, sandboxed renderer and its own preload', () => {
  const body = between(mainSource, 'function createMainWindow() {', 'mainWin.setMenu(null)')
  for (const line of ['preload: appPreload', 'contextIsolation: true', 'nodeIntegration: false', 'sandbox: true', 'useContentSize: true']) {
    assert.ok(body.includes(line), `main window is missing "${line}"`)
  }
  assert.equal(body.includes('transparent'), false, 'the main window must not be transparent')
  assert.equal(body.includes('alwaysOnTop'), false, 'the main window must not be always on top')
  assert.equal(body.includes('webviewTag'), false, 'the main window must not enable webview')
})

test('[UI31][UI32] the main window refuses navigation, popups and remote code', () => {
  const body = between(mainSource, 'function createMainWindow() {', 'async function openMain(')
  assert.match(body, /webContents\.on\('will-navigate', \(event\) => event\.preventDefault\(\)\)/)
  assert.match(body, /setWindowOpenHandler\(\(\) => \(\{ action: 'deny' \}\)\)/)
  assert.match(body, /mainWin\.setMenu\(null\)/)
  assert.equal(/openDevTools/.test(mainSource), false, 'nothing may open devtools on the main window')
  assert.equal(/shell\.openExternal/.test(mainSource), false, 'nothing may open external URLs')
})

test('[UI07] closing the main window only hides it; quitting still goes through the tray', () => {
  const body = between(mainSource, 'function createMainWindow() {', 'async function openMain(')
  assert.match(body, /mainWin\.on\('close', \(event\) => \{[\s\S]*?event\.preventDefault\(\)\s*\n\s*mainWin\.hide\(\)/)
  assert.match(between(mainSource, 'function quitApp() {', 'function updateSettings('), /app\.quit\(\)/)
})

test('[UI05] the tray gets an entry that opens the main window, and it disappears in legacy mode', () => {
  assert.match(mainSource, /\{ label: '打开 VibeHealth', click: \(\) => openMain\('today'\) \}/)
  assert.match(mainSource, /legacyUi \? \[\] : \[/)
  assert.match(mainSource, /\{ label: '设置', click: \(\) => openSettings\(\) \}/)
  assert.match(mainSource, /\{ label: '退出', click: \(\) => quitApp\(\) \}/)
})

test('[UI26][UI28] every new IPC channel is guarded before it touches any state', () => {
  const handlers = between(mainSource, 'const appHandlers = {', 'function dispatch(')
  for (const channel of Object.keys(CHANNELS)) {
    const body = between(handlers, `'${channel}': (event`, '\n  },')
    assert.ok(body.includes(`guard(event, '${channel}'`), `${channel} must call guard first`)
    // 校验之后才准碰状态或窗口：guard 要么排在前面的单独一句，要么就是那个动作的参数（先求值）
    const guardAt = body.indexOf('guard(event')
    for (const action of ['currentSnapshot(', 'updateSettings(', 'setQuiet(', 'openMain(']) {
      const at = body.indexOf(action)
      assert.ok(at < 0 || guardAt < at || body.includes(`${action}guard(event, '${channel}'`), `${channel} must guard before ${action}`)
    }
  }
  // 渲染端 preload 里出现的通道，只能是策略表里登记过的：三个可调用的，加两个只收不发的
  const used = [...preloadSource.matchAll(/'(app:[a-z:-]+|main-window:open)'/g)].map((match) => match[1]).sort()
  assert.deepEqual(used, ['app:get-snapshot', 'app:navigate', 'app:quiet:set', 'app:settings:update', 'app:snapshot'])
  for (const channel of used) {
    assert.ok(Object.hasOwn(CHANNELS, channel) || PUSH_CHANNELS.includes(channel), `the preload uses an unregistered channel ${channel}`)
  }
  assert.equal(/ipcRenderer\.send\b/.test(preloadSource), false, 'the main window has no fire-and-forget channel')
})

test('[UI30] the main window preload exposes exactly four methods and two subscriptions', () => {
  const body = between(preloadSource, 'contextBridge.exposeInMainWorld(\'vibeHealth\', {', '})')
  const keys = [...body.matchAll(/^\s{2}([A-Za-z]+): /gm)].map((match) => match[1]).sort()
  assert.deepEqual(keys, ['getSnapshot', 'onNavigate', 'onSnapshot', 'setQuiet', 'updateSettings'])
  assert.equal(preloadSource.includes('exposeInMainWorld(\'pet\''), false, 'the main window must not get the pet API')
  for (const forbidden of ['fs', 'require(\'electron\').ipcRenderer', 'getBounds', 'setPos', 'quit', 'action', 'startRest']) {
    assert.equal(body.includes(forbidden), false, `the main preload must not expose ${forbidden}`)
  }
})

test('[UI11] the shared preload gains only the one navigation method', () => {
  const source = read('electron/preload.cjs')
  assert.match(source, /openMain: \(route\) => ipcRenderer\.invoke\('main-window:open', route\)/)
  const keys = [...source.matchAll(/^\s{2}([A-Za-z]+): /gm)].map((match) => match[1])
  assert.equal(keys.length, 18, 'the pet / panel preload keeps its 17 methods plus openMain')
})

test('[UI31] the page ships a strict CSP and nothing inline or remote', () => {
  const head = between(mainAppHtml, '<head>', '</head>')
  const policy = head.match(/<meta http-equiv="Content-Security-Policy" content="([^"]+)">/)
  assert.ok(policy, 'the CSP meta is missing')
  assert.ok(head.indexOf('Content-Security-Policy') < head.indexOf('<link'), 'the CSP meta must come before any resource')
  assert.deepEqual(policy[1].split('; ').map((part) => part.split(' ')[0]).sort(), [
    'base-uri', 'connect-src', 'default-src', 'form-action', 'img-src', 'object-src', 'script-src', 'style-src',
  ])
  for (const directive of policy[1].split('; ')) {
    if (directive.startsWith('script-src') || directive.startsWith('style-src')) assert.equal(directive, `${directive.split(' ')[0]} 'self'`)
    if (directive.startsWith('connect-src') || directive.startsWith('object-src') || directive.startsWith('default-src')) {
      assert.equal(directive, `${directive.split(' ')[0]} 'none'`)
    }
  }
  assert.equal(policy[1].includes('unsafe-inline'), false)
  assert.equal(policy[1].includes('unsafe-eval'), false)
  assert.equal(/https?:\/\//.test(mainAppHtml.replace(/xmlns='[^']*'/g, '')), false, 'no remote resource in the page')
  assert.equal(/\son[a-z]+=/.test(mainAppHtml), false, 'no inline event handlers')
  assert.equal(/\sstyle="/.test(mainAppHtml), false, 'no inline style attributes')
  assert.deepEqual([...mainAppHtml.matchAll(/<script src="([^"]+)"><\/script>/g)].map((match) => match[1]), ['views.js', 'app.js'])
  assert.match(mainAppHtml, /<html lang="zh-CN">/)
})

test('[UI33] the page has one main landmark outside the top bar, and the skip link leads to it', () => {
  assert.equal((mainAppHtml.match(/<main\b/g) || []).length, 1)
  assert.match(mainAppHtml, /<main id="main" tabindex="-1">/)
  assert.match(mainAppHtml, /<a class="skip-link" href="#main">/)
  const mainAt = mainAppHtml.indexOf('<main id="main"')
  assert.ok(mainAppHtml.indexOf('<header class="topbar">') < mainAt, 'the top bar must sit before main, outside it')
  assert.equal(/<script>[^<]/.test(mainAppHtml), false, 'no inline script')
})

test('[UI16–UI25] the renderer contains no demo data, no invented measurements and no withheld evidence fields', () => {
  for (const forbidden of [
    '02h', '14m', '演示数据', '候选干预', 'Design candidate', 'NOT APPROVED', '复用现有角色立绘',
    '正在检测', '健康总分', 'supports_claim', 'study_details', 'certainty_if_reported', 'source_url',
  ]) {
    assert.equal(renderer.includes(forbidden), false, `renderer must not contain "${forbidden}"`)
  }
  for (const file of ['app/app.js', 'app/views.js']) {
    assert.equal(/innerHTML|insertAdjacentHTML|document\.write|outerHTML\s*=/.test(read(file)), false, `${file} must build its DOM with textContent / DOM API`)
  }
})

test('[UI18–UI20] not-connected engines are stated in the UI, never simulated', () => {
  for (const must of ['尚未接入生产路径', '临床审核待完成', '不会调用任何模型 API', 'AI 伴侣与模型：没有接入']) {
    assert.ok(renderer.includes(must), `the UI must say "${must}"`)
  }
  for (const forbidden of ['createContextController', 'evaluate(', 'getSystemIdleTime', 'ACTIVE_ESTIMATE', 'chat', 'Agent 正在']) {
    assert.equal(renderer.includes(forbidden), false, `the renderer must not contain "${forbidden}"`)
  }
  assert.equal(/require\(['"]\.\.\/src\/(health|context|companion)/.test(read('app/snapshot.cjs')), false, 'the snapshot must not load an engine')
  assert.equal(/require\(['"](\.\.\/src\/(health|context|companion)|electron|fs|child_process|http|https|net)/.test(
    ['app/routes.cjs', 'app/settings-policy.cjs', 'app/snapshot.cjs', 'app/evidence-index.cjs', 'app/ipc-policy.cjs'].map(read).join('\n'),
  ), false, 'the pure modules stay pure')
})

test('[UI25] nothing in the new UI persists behaviour: no storage, no timers of its own', () => {
  for (const file of ['app/app.js', 'app/views.js', 'electron/main.cjs', 'electron/app-preload.cjs']) {
    assert.equal(/localStorage|indexedDB|sessionStorage|sqlite|level\(/.test(read(file)), false, `${file} must not use client-side storage`)
  }
  for (const file of ['app/app.js', 'app/views.js']) {
    assert.equal(/setInterval|setTimeout/.test(read(file)), false, `${file} must not run a timer`)
  }
})

test('[UI33–UI36] the stylesheets carry focus rings and respect reduced motion', () => {
  for (const file of ['app/app.css', 'src/panel.css']) {
    const css = read(file)
    assert.match(css, /:focus-visible/, `${file} must style keyboard focus`)
  }
  assert.match(read('app/app.css'), /@media \(prefers-reduced-motion: reduce\)/)
  assert.equal(/font-size:\s*(?:[0-9]|1[0-2])(?:\.\d+)?px/.test(read('app/app.css')), false, 'no text below 13px in the main window stylesheet')
  assert.equal(/font-size:\s*(?:[0-9]|1[0-2])(?:\.\d+)?px/.test(read('src/panel.css')), false, 'no text below 13px in the quick panel stylesheet')
})

test('[UI06][UI10] the quick panel keeps its window, its card hook and six actions, and gains the entry', () => {
  assert.ok(/const PANEL_WIDTH = 260\nconst PANEL_HEIGHT = 334/.test(mainSource), 'the panel window is no longer 260x334')
  assert.match(mainSource, /document\.querySelector\('\.panel'\)\.getBoundingClientRect\(\)/, 'the card is still measured for figure placement')
  const html = read('src/panel.html')
  assert.match(html, /<div class="panel">/)
  assert.match(html, /<button type="button" data-panel="open">打开 VibeHealth<\/button>/)
  assert.deepEqual([...html.matchAll(/data-panel="([a-z]+)"/g)].map((match) => match[1]).sort(), ['hide', 'open', 'quiet', 'quit', 'rest', 'settings'])
  assert.match(read('src/panel.js'), /window\.pet\.openMain\(\)/)
})

test('[UI09] the pet window is built exactly as before', () => {
  assert.ok(/const PET_WIDTH = 300\nconst PET_HEIGHT = 360/.test(mainSource), 'the pet window is no longer 300x360')
  const body = between(mainSource, 'function createPetWindow() {', 'function createPanelWindow(')
  for (const line of ['transparent: true', 'alwaysOnTop: true', 'resizable: false', 'hasShadow: false', 'preload,']) {
    assert.ok(body.includes(line), `pet window is missing "${line}"`)
  }
})

test('[UI12] the legacy reminder defaults are exactly the documented baseline', () => {
  assert.deepEqual(scheduler.DEFAULT_SETTINGS, {
    eyeEnabled: true, eyeIntervalMin: 20, restSec: 20, postponeMin: 5,
    standEnabled: false, standIntervalMin: 60,
    waterEnabled: false, waterIntervalMin: 45,
    bedtimeEnabled: true, bedtime: '23:00',
    sound: false, openAtLogin: false,
  })
})

test('[UI14][UI15] quiet and hidden still go through the existing scheduler functions', () => {
  assert.match(between(mainSource, 'function setQuiet(value) {', 'function applyLogin('), /state = scheduler\.setQuiet\(state, value\)/)
  assert.match(mainSource, /state = scheduler\.setHidden\(state, (true|false)\)/)
  assert.equal(/runtime\.quiet\s*=/.test(mainSource), false, 'quiet is never written around the scheduler')
  assert.equal(/runtime\.hidden\s*=/.test(mainSource), false, 'hidden is never written around the scheduler')
})

test('[UI13] the legacy settings window stays as the fallback, behind an unchanged page', () => {
  const body = between(mainSource, 'function openLegacySettings() {', 'function quitApp(')
  for (const line of ['width: 520', 'height: 800', "settingsWin.loadFile(path.join(root, 'src', 'settings.html'))", 'preload,']) {
    assert.ok(body.includes(line), `legacy settings window is missing "${line}"`)
  }
  assert.match(mainSource, /process\.env\.VIBEHEALTH_LEGACY_UI === '1'/)
  assert.match(between(mainSource, 'async function openMain(', 'async function openSettings('), /openLegacySettings\(\)/)
})
