const { app, BrowserWindow, Tray, Menu, ipcMain, screen, nativeImage } = require('electron')
const fs = require('fs')
const os = require('os')
const path = require('path')
const scheduler = require('../src/scheduler.cjs')
const { POSES } = require('../src/sprite.js')
const figure = require('./figure.cjs')
const { trayPng } = require('./icon.cjs')

const PET_WIDTH = 300
const PET_HEIGHT = 360
const PANEL_WIDTH = 260
const PANEL_HEIGHT = 334

const root = path.join(__dirname, '..')
const selftest = process.argv.includes('--selftest')
const shot = process.argv.includes('--shot')
const preload = path.join(__dirname, 'preload.cjs')

if (selftest || shot) {
  app.setPath('userData', path.join(os.tmpdir(), selftest ? 'vibehealth-selftest' : 'vibehealth-shot'))
} else {
  const appData = app.getPath('appData')
  const next = path.join(appData, 'VibeHealth')
  const legacy = path.join(appData, '护眼精灵')
  const nextState = path.join(next, 'state.json')
  const legacyState = path.join(legacy, 'state.json')
  if (!fs.existsSync(nextState) && fs.existsSync(legacyState)) {
    fs.mkdirSync(next, { recursive: true })
    fs.copyFileSync(legacyState, nextState)
  }
  app.setPath('userData', next)
}

app.setAppUserModelId('com.vibehealth.app')

const gotLock = app.requestSingleInstanceLock()
if (!gotLock) {
  if (selftest || shot) app.exit(1)
  else app.quit()
}

let state = null
let petWin = null
let panelWin = null
let settingsWin = null
let tray = null
let quitting = false
let lastTick = Date.now()
let lastView = ''
let dirty = false
let mouseIgnored = false
let pointerHeld = false
let petLayout = null // 渲染端报来的 { pose, sprite, bubble }：人物图和气泡在窗口里的位置
let panelCard = null // 面板卡片在面板窗口里的位置（不含四周的阴影边）
let panelCardError = null
let lastPanelSpot = null
let cursorTimer = null
const masks = new Map() // 姿态 → 看得见的像素轮廓（electron/figure.cjs），报到哪个姿态才建哪个

function stateFile() {
  return path.join(app.getPath('userData'), 'state.json')
}

function loadState() {
  try {
    return scheduler.migrate(JSON.parse(fs.readFileSync(stateFile(), 'utf8')))
  } catch {
    return scheduler.createState()
  }
}

function save() {
  if (!state) return
  const file = stateFile()
  fs.mkdirSync(path.dirname(file), { recursive: true })
  fs.writeFileSync(file, JSON.stringify({ settings: state.settings, runtime: state.runtime }, null, 2))
  dirty = false
}

function persistSoon(immediate) {
  dirty = true
  if (immediate) save()
}

function broadcast() {
  const view = scheduler.viewModel(state)
  const packed = JSON.stringify(view)
  lastView = packed
  for (const win of BrowserWindow.getAllWindows()) {
    if (!win.isDestroyed()) win.webContents.send('state:update', view)
  }
  rebuildTray()
}

function publish() {
  const packed = JSON.stringify(scheduler.viewModel(state))
  if (packed !== lastView) broadcast()
}

function corner() {
  const area = screen.getPrimaryDisplay().workArea
  return {
    x: Math.round(area.x + area.width - PET_WIDTH - 12),
    y: Math.round(area.y + area.height - PET_HEIGHT - 8),
  }
}

function clampPos(x, y, width, height) {
  const displays = screen.getAllDisplays()
  let minX = Infinity
  let minY = Infinity
  let maxX = -Infinity
  let maxY = -Infinity
  for (const display of displays) {
    const area = display.workArea
    minX = Math.min(minX, area.x)
    minY = Math.min(minY, area.y)
    maxX = Math.max(maxX, area.x + area.width)
    maxY = Math.max(maxY, area.y + area.height)
  }
  const keep = 80
  return {
    x: Math.round(Math.min(Math.max(x, minX - width + keep), maxX - keep)),
    y: Math.round(Math.min(Math.max(y, minY - height + keep), maxY - keep)),
  }
}

function placePet() {
  const [width, height] = petWin.getSize()
  const saved = state.runtime.position
  let x
  let y
  if (!saved) {
    x = corner().x
    y = corner().y
  } else if (saved.width === width && saved.height === height) {
    x = saved.x
    y = saved.y
  } else {
    // Older saves only stored the top-left of the 420×700 window.
    const oldWidth = saved.width || 420
    const oldHeight = saved.height || 700
    x = saved.x + oldWidth - width
    y = saved.y + oldHeight - height
  }
  const next = clampPos(x, y, width, height)
  petWin.setPosition(next.x, next.y)
  if (saved && (saved.x !== next.x || saved.y !== next.y || saved.width !== width || saved.height !== height)) {
    state = scheduler.setPosition(state, { x: next.x, y: next.y, width, height })
    persistSoon(true)
  }
}

function showPet() {
  state = scheduler.setHidden(state, false)
  if (petWin && !petWin.isDestroyed()) {
    if (!petWin.isVisible()) petWin.showInactive()
    else petWin.moveTop()
    checkCursor() // 窗口一露面就看一眼光标，不等下一拍轮询
  }
  persistSoon(true)
  broadcast()
}

function hidePet() {
  state = scheduler.setHidden(state, true)
  if (petWin && !petWin.isDestroyed()) {
    petWin.hide()
    setMouseIgnored(true) // 藏起来的窗口一律穿透
  }
  hidePanelWin()
  persistSoon(true)
  broadcast()
}

function toggleQuiet() {
  state = scheduler.setQuiet(state, !state.runtime.quiet)
  persistSoon(true)
  broadcast()
}

function applyLogin() {
  if (selftest || shot) return
  app.setLoginItemSettings({ openAtLogin: !!state.settings.openAtLogin })
}

function rebuildTray() {
  if (!tray || !state) return
  const quiet = state.runtime.quiet
  const hidden = state.runtime.hidden
  tray.setToolTip(quiet ? 'VibeHealth · 安静' : 'VibeHealth')
  tray.setContextMenu(Menu.buildFromTemplate([
    { label: hidden ? '出来一下' : '先躲起来', click: () => (hidden ? showPet() : hidePet()) },
    { label: quiet ? '结束安静' : '安静一会儿', click: () => toggleQuiet() },
    { type: 'separator' },
    { label: '设置', click: () => openSettings() },
    { type: 'separator' },
    { label: '退出', click: () => quitApp() },
  ]))
}

function createTray() {
  const image = nativeImage.createFromBuffer(trayPng(48))
  image.setTemplateImage(false)
  tray = new Tray(image)
  tray.on('click', () => showPet())
  rebuildTray()
}

function setMouseIgnored(ignore) {
  if (!petWin || petWin.isDestroyed()) return
  const next = !!ignore
  if (next === mouseIgnored) return
  mouseIgnored = next
  if (next) petWin.setIgnoreMouseEvents(true, { forward: true })
  else petWin.setIgnoreMouseEvents(false)
}

function cursorInsideWindow(bounds, cursor) {
  return cursor.x >= bounds.x && cursor.y >= bounds.y
    && cursor.x < bounds.x + bounds.width
    && cursor.y < bounds.y + bounds.height
}

// 姿态图缩到屏幕上的尺寸，逐像素记下人物占哪里。同一姿态只算一次。
function maskFor(pose) {
  if (masks.has(pose)) return masks.get(pose)
  const entry = POSES[pose]
  const sprite = petLayout && petLayout.sprite
  if (!entry || !sprite) return null // 人物的位置还没报来：先不记，报来了再算
  let mask = null
  const image = nativeImage.createFromPath(path.join(root, 'src', entry.src))
  if (!image.isEmpty()) {
    const sheet = image.resize({
      width: Math.round(sprite.width * entry.frames),
      height: Math.round(sprite.height),
    })
    mask = figure.buildMask(sheet.toBitmap(), sheet.getSize().width, sheet.getSize().height, entry.frames, entry.lift || 0)
  }
  masks.set(pose, mask)
  return mask
}

// Windows does not deliver clicks through a transparent window that is
// ignoring the mouse, and it also drops the move that would turn that off.
// So the main process looks at the cursor itself instead of waiting for the page.
// 点击只落在看得见的人物像素（外圈放宽几像素）或气泡上；窗口里其余的透明部分
// ——站着时占了八九成——照旧穿透，后面的桌面和图标照样点得到。
let cursorProbe = () => screen.getCursorScreenPoint()

// 看一眼光标，决定桌宠窗口此刻接不接点击。返回下次隔多久再看。
function checkCursor() {
  if (!petWin || petWin.isDestroyed() || !petWin.isVisible()) return 16
  const cursor = cursorProbe()
  const bounds = petWin.getBounds()
  const hit = pointerHeld ? true : figure.cursorHits({ bounds, cursor, layout: petLayout, masks })
  if (hit === null) {
    // 渲染端还没报来人物的位置：退回老办法，光标在窗口里就接
    setMouseIgnored(!cursorInsideWindow(bounds, cursor))
    return 16
  }
  setMouseIgnored(!hit)
  // 光标在人物窗口里、却落在透明处：人就在她旁边，轮询查得勤一点
  // （Windows 上定时器最快 15.6ms 一跳，再短也只是这一跳）。
  return !hit && cursorInsideWindow(bounds, cursor) ? 4 : 16
}

function watchCursor() {
  const tick = () => {
    cursorTimer = setTimeout(tick, checkCursor())
  }
  tick()
}

// 轮询是兜底；真正快的是这条：窗口被穿透时，Electron 仍会把光标的移动转发给页面
// （setIgnoreMouseEvents 的 forward），每转发一条都会先经过主进程这里，
// 当场重查一次——光标刚移到人物身上，下一毫秒窗口就已经接得住点击。
function watchForwardedMoves() {
  petWin.webContents.on('before-mouse-event', (_event, mouse) => {
    if (mouseIgnored && mouse.type === 'mouseMove') checkCursor()
  })
}

function createPetWindow() {
  petWin = new BrowserWindow({
    width: PET_WIDTH,
    height: PET_HEIGHT,
    show: false,
    transparent: true,
    frame: false,
    resizable: false,
    hasShadow: false,
    skipTaskbar: true,
    alwaysOnTop: true,
    backgroundColor: '#00000000',
    webPreferences: {
      preload,
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      backgroundThrottling: false,
    },
  })
  petWin.setAlwaysOnTop(true, 'floating')
  petWin.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: false })
  setMouseIgnored(true)
  placePet()
  petWin.loadFile(path.join(root, 'src', 'pet.html'))
  watchCursor()
  watchForwardedMoves()
  petWin.once('ready-to-show', () => {
    if (!state.runtime.hidden) petWin.showInactive()
  })
  petWin.on('close', (event) => {
    if (!quitting) {
      event.preventDefault()
      hidePet()
    }
  })
  petWin.on('closed', () => clearTimeout(cursorTimer))
}

// —— 右键面板：独立小窗，贴着人物看得见的轮廓（左/上/右择位），不压人物也不压气泡。
// 面板窗口可以搭到桌宠窗口上：压到的只会是穿透的透明部分。
// 无边框透明、不可移动、置顶浮动；靠 blur 收起（点别处即失焦）。
function createPanelWindow() {
  panelWin = new BrowserWindow({
    width: PANEL_WIDTH,
    height: PANEL_HEIGHT,
    show: false,
    transparent: true,
    frame: false,
    resizable: false,
    movable: false,
    hasShadow: false,
    skipTaskbar: true,
    alwaysOnTop: true,
    backgroundColor: '#00000000',
    webPreferences: {
      preload,
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  })
  panelWin.setAlwaysOnTop(true, 'floating')
  panelWin.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: false })
  // 量一下卡片（不含阴影边）在窗口里的位置：贴人物要按卡片的边算距离。
  panelWin.loadFile(path.join(root, 'src', 'panel.html'))
    .then(() => panelWin.webContents.executeJavaScript(`(() => {
      const r = document.querySelector('.panel').getBoundingClientRect()
      return { x: r.x, y: r.y, width: r.width, height: r.height }
    })()`))
    .then((rect) => {
      if (!rect || !(rect.width > 0) || !panelWin || panelWin.isDestroyed()) return
      panelCard = rect
      if (panelWin.isVisible()) placePanel()
    })
    .catch((error) => { panelCardError = String(error && error.message || error) })
  panelWin.on('blur', () => hidePanelWin())
  panelWin.on('close', (event) => {
    if (!quitting) {
      event.preventDefault()
      panelWin.hide()
    }
  })
}

function isRect(value) {
  return !!value && [value.x, value.y, value.width, value.height].every(Number.isFinite)
    && value.width > 0 && value.height > 0
}

function placePanel() {
  if (!panelWin || panelWin.isDestroyed() || !petWin || petWin.isDestroyed()) return
  const pet = petWin.getBounds()
  // 人物看得见的那一块；渲染端还没报来布局时退回整扇人物窗口。
  const anchor = figure.figureRect(petLayout, pet, masks) || pet
  const area = screen.getDisplayMatching(anchor).workArea
  const bubble = petLayout && petLayout.bubble
    ? {
      x: pet.x + petLayout.bubble.x,
      y: pet.y + petLayout.bubble.y,
      width: petLayout.bubble.width,
      height: petLayout.bubble.height,
    }
    : null
  lastPanelSpot = figure.placePanel({
    figure: anchor,
    bubble,
    area,
    // 卡片还没量到时，按四周各留 12px 阴影边估
    card: panelCard || { x: 12, y: 12, width: PANEL_WIDTH - 24, height: PANEL_HEIGHT - 24 },
    panel: { width: PANEL_WIDTH, height: PANEL_HEIGHT },
  })
  panelWin.setBounds({
    x: lastPanelSpot.x,
    y: lastPanelSpot.y,
    width: PANEL_WIDTH,
    height: PANEL_HEIGHT,
  })
}

function showPanel() {
  if (!panelWin || panelWin.isDestroyed()) createPanelWindow()
  placePanel()
  panelWin.show()
  panelWin.moveTop()
}

function hidePanelWin() {
  if (panelWin && !panelWin.isDestroyed() && panelWin.isVisible()) panelWin.hide()
}

function openSettings() {
  hidePanelWin()
  if (settingsWin && !settingsWin.isDestroyed()) {
    settingsWin.show()
    settingsWin.focus()
    return
  }
  settingsWin = new BrowserWindow({
    width: 520,
    height: 800,
    minWidth: 400,
    minHeight: 560,
    show: false,
    autoHideMenuBar: true,
    backgroundColor: '#F3EADF',
    title: 'VibeHealth',
    icon: nativeImage.createFromBuffer(trayPng(48)),
    webPreferences: {
      preload,
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  })
  settingsWin.loadFile(path.join(root, 'src', 'settings.html'))
  settingsWin.once('ready-to-show', () => settingsWin.show())
  settingsWin.on('closed', () => { settingsWin = null })
}

function quitApp() {
  quitting = true
  save()
  app.quit()
}

function dispatch(action) {
  if (typeof action === 'string' && action.startsWith('preview-')) {
    state = scheduler.setHidden(state, false)
    if (petWin && !petWin.isDestroyed() && !petWin.isVisible()) petWin.showInactive()
  }
  state = scheduler.applyAction(state, action, Date.now())
  persistSoon(true)
  broadcast()
}

function registerIpc() {
  ipcMain.handle('state:get', () => scheduler.viewModel(state))
  ipcMain.handle('reminder:action', (_event, action) => {
    dispatch(action)
    return scheduler.viewModel(state)
  })
  // 右键面板的状态行：只读现有 runtime 计时，scheduler 不参与。
  ipcMain.handle('pet:status', () => ({
    quiet: state.runtime.quiet,
    eye: { enabled: state.settings.eyeEnabled, remainingMs: state.runtime.eyeRemainingMs },
    stand: { enabled: state.settings.standEnabled, remainingMs: state.runtime.standRemainingMs },
    water: { enabled: state.settings.waterEnabled, remainingMs: state.runtime.waterRemainingMs },
  }))
  // 面板的「现在就休息一下」：直接进入休息倒数。
  // 复用 scheduler 既有的 preview-eye → start-rest 链，秒数仍是设置里的 restSec，
  // 不新增文案（休息中的气泡照旧由 present() 给出）。
  ipcMain.handle('rest:start', () => {
    state = scheduler.setHidden(state, false)
    if (petWin && !petWin.isDestroyed() && !petWin.isVisible()) petWin.showInactive()
    hidePanelWin()
    state = scheduler.applyAction(state, 'preview-eye', Date.now())
    state = scheduler.applyAction(state, 'start-rest', Date.now())
    persistSoon(true)
    broadcast()
    return scheduler.viewModel(state)
  })
  ipcMain.handle('panel:open', () => showPanel())
  ipcMain.handle('panel:hide', () => hidePanelWin())
  ipcMain.handle('quiet:set', (_event, value) => {
    state = scheduler.setQuiet(state, value)
    persistSoon(true)
    broadcast()
    return scheduler.viewModel(state)
  })
  ipcMain.handle('pet:hidden', (_event, value) => {
    if (value) hidePet()
    else showPet()
    return scheduler.viewModel(state)
  })
  ipcMain.handle('settings:open', () => openSettings())
  ipcMain.handle('settings:update', (_event, patch) => {
    const before = state.settings.openAtLogin
    state = scheduler.updateSettings(state, patch)
    if (state.settings.openAtLogin !== before) applyLogin()
    persistSoon(true)
    broadcast()
    return scheduler.viewModel(state)
  })
  ipcMain.handle('app:quit', () => quitApp())
  ipcMain.handle('window:bounds', (event) => {
    const win = BrowserWindow.fromWebContents(event.sender)
    return win ? win.getBounds() : null
  })
  ipcMain.handle('window:setPos', (event, pos) => {
    const win = BrowserWindow.fromWebContents(event.sender)
    if (!win || !pos) return
    const [width, height] = win.getSize()
    win.setPosition(clampPos(pos.x, pos.y, width, height).x, clampPos(pos.x, pos.y, width, height).y)
  })
  ipcMain.handle('window:savePos', (event) => {
    const win = BrowserWindow.fromWebContents(event.sender)
    if (!win) return
    const [x, y] = win.getPosition()
    const [width, height] = win.getSize()
    state = scheduler.setPosition(state, { x, y, width, height })
    persistSoon(true)
  })
  ipcMain.on('pointer-held', (event, held) => {
    const win = BrowserWindow.fromWebContents(event.sender)
    if (!win || win.isDestroyed() || win !== petWin) return
    pointerHeld = !!held
    if (held) hidePanelWin()
    if (pointerHeld) setMouseIgnored(false)
  })
  // 渲染端报来人物姿态、人物图和气泡在窗口里的位置（src/pet.js 的 reportLayout）。
  // 点击命中和面板摆位都照它算；别的窗口报来的一概不收。
  ipcMain.on('pet:layout', (event, layout) => {
    const win = BrowserWindow.fromWebContents(event.sender)
    if (win !== petWin || !layout || typeof layout.pose !== 'string' || !isRect(layout.sprite)) return
    petLayout = {
      pose: layout.pose,
      sprite: layout.sprite,
      bubble: isRect(layout.bubble) ? layout.bubble : null,
    }
    maskFor(layout.pose)
    // 人物换了姿态、气泡刚冒出来：光标没动，底下的像素变了，也要当场重看一次
    checkCursor()
  })
}

function startClock() {
  lastTick = Date.now()
  setInterval(() => {
    const now = Date.now()
    const dt = now - lastTick
    lastTick = now
    const before = state.runtime.phase
    state = scheduler.tick(state, now, dt)
    if (state.runtime.phase === 'resting' || state.runtime.phase !== before || state.runtime.phase === 'afterglow') {
      broadcast()
    } else {
      publish()
    }
    dirty = true
  }, 1000)
  setInterval(() => {
    if (dirty) save()
  }, 30000)
}

// 人物窗口和面板窗口各截一张，按屏幕上的真实相对位置叠到同一张底色图上，
// 给人核「面板离人物多远」。虚线框是两扇窗口的边界，框里没画东西的地方都是穿透的。
async function shootPair(file) {
  const pb = panelWin.getBounds()
  const tb = petWin.getBounds()
  const [petShot, panelShot] = await Promise.all([petWin.capturePage(), panelWin.capturePage()])
  const pad = 24
  const left = Math.min(pb.x, tb.x) - pad
  const top = Math.min(pb.y, tb.y) - pad
  const width = Math.max(pb.x + pb.width, tb.x + tb.width) - left + pad
  const height = Math.max(pb.y + pb.height, tb.y + tb.height) - top + pad
  const layer = (bounds, src) => `<img src="${src}" style="left:${bounds.x - left}px;top:${bounds.y - top}px">`
    + `<i style="left:${bounds.x - left}px;top:${bounds.y - top}px;width:${bounds.width}px;height:${bounds.height}px"></i>`
  const win = new BrowserWindow({
    width,
    height,
    show: false,
    frame: false,
    useContentSize: true,
    webPreferences: { offscreen: true, contextIsolation: true, nodeIntegration: false, sandbox: true },
  })
  let latest = null
  win.webContents.on('paint', (_event, _dirty, image) => { latest = image })
  await win.loadURL('data:text/html;charset=utf-8,' + encodeURIComponent(
    '<!DOCTYPE html><meta charset="utf-8"><style>html,body{margin:0;background:#78829e}'
    + 'img,i{position:absolute;display:block}i{box-sizing:border-box;border:1px dashed rgba(255,255,255,.6)}</style>'
    + layer(tb, petShot.toDataURL()) + layer(pb, panelShot.toDataURL())))
  await delay(400)
  const shot = latest || await win.capturePage()
  fs.writeFileSync(path.join(root, file), shot.toPNG())
  win.destroy()
}

async function captureSheet() {
  const win = new BrowserWindow({
    width: 980,
    height: 860,
    show: true,
    backgroundColor: '#EFE4D4',
    webPreferences: { contextIsolation: true, nodeIntegration: false, sandbox: true },
  })
  await win.loadFile(path.join(root, 'src', 'preview.html'))
  await new Promise((resolve) => setTimeout(resolve, 800))
  const image = await win.capturePage()
  fs.writeFileSync(path.join(root, 'preview-shot.png'), image.toPNG())
  app.exit(0)
}

function delay(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

async function until(check, ms = 6000) {
  const end = Date.now() + ms
  while (!check() && Date.now() < end) await delay(50)
  return check()
}

async function runSelftest() {
  const notes = []
  const fail = (message) => {
    notes.push(message)
    throw new Error(message)
  }
  try {
    await new Promise((resolve) => {
      if (petWin.webContents.isLoading()) petWin.webContents.once('did-finish-load', resolve)
      else resolve()
    })
    await delay(400)
    const idlePose = await petWin.webContents.executeJavaScript(`document.querySelector('.sprite-host').className`)
    if (!idlePose.includes('pose-idle')) fail(`expected idle, got ${idlePose}`)
    const fit = await petWin.webContents.executeJavaScript(`(() => {
      const rect = document.querySelector('.sprite').getBoundingClientRect()
      return { bottom: rect.bottom, height: window.innerHeight }
    })()`)
    if (fit.bottom > fit.height - 1) fail(`sprite clipped at ${fit.bottom} of ${fit.height}`)

    // 裁切盒播放器：当前姿态在播（减少动态效果时停在第 1 帧），隐藏姿态不播。
    const sheets = await petWin.webContents.executeJavaScript(`(() => {
      const host = document.querySelector('.sprite-host')
      const current = [...host.classList].find((name) => name.startsWith('pose-')).slice(5)
      const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches
      const probe = (pose) => {
        const clip = document.querySelector('.clip[data-pose="' + pose + '"]')
        const img = clip.querySelector('img')
        const clipStyle = getComputedStyle(clip)
        const imgStyle = getComputedStyle(img)
        return {
          name: imgStyle.animationName,
          play: imgStyle.animationPlayState,
          opacity: clipStyle.opacity,
          width: img.getBoundingClientRect().width,
          clipWidth: clip.getBoundingClientRect().width,
          frames: Number(img.style.getPropertyValue('--frames')) || 1,
        }
      }
      return { reduced, current, now: probe(current), hidden: probe('still'), clipCount: document.querySelectorAll('.clip').length }
    })()`)
    if (sheets.clipCount !== 11) fail(`expected 11 clips, got ${sheets.clipCount}`)
    if (sheets.now.opacity !== '1') fail(`current clip hidden: ${JSON.stringify(sheets.now)}`)
    if (Math.abs(sheets.now.width - sheets.now.frames * sheets.now.clipWidth) > 1) {
      fail(`sheet img width ${sheets.now.width} != ${sheets.now.frames}x${sheets.now.clipWidth}`)
    }
    if (sheets.reduced) {
      if (sheets.now.name !== 'none') fail(`reduced motion but current clip animates: ${sheets.now.name}`)
    } else if (sheets.now.name === 'none' || sheets.now.play !== 'running') {
      fail(`current clip not playing: ${JSON.stringify(sheets.now)}`)
    }
    if (sheets.hidden.name !== 'none') fail(`hidden clip animating: ${sheets.hidden.name}`)
    if (sheets.hidden.opacity !== '0') fail(`hidden clip visible: ${sheets.hidden.opacity}`)
    if (!sheets.reduced) {
      // 逐帧采样：位移必须停在 225px 的整数倍上，并且真的会跳帧
      const steps = await petWin.webContents.executeJavaScript(`
        new Promise((resolve) => {
          const img = document.querySelector('.clip[data-pose="idle"] img')
          const readX = () => {
            const m = new DOMMatrixReadOnly(getComputedStyle(img).transform)
            return m.m41
          }
          const samples = []
          let n = 0
          const tick = () => {
            samples.push(readX())
            if (++n < 6) setTimeout(tick, 150)
            else resolve(samples)
          }
          tick()
        })
      `)
      const snapped = steps.map((x) => Math.round(x / 225) * 225)
      if (steps.some((x, i) => Math.abs(x - snapped[i]) > 1)) fail(`frame steps off grid: ${JSON.stringify(steps)}`)
      if (Math.max(...steps) - Math.min(...steps) < 100) fail(`frames not stepping: ${JSON.stringify(steps)}`)
      notes.push(`steps:${snapped.join(',')}`)
    }
    notes.push('idle', `sheet:${sheets.reduced ? 'reduced' : sheets.now.name}`)

    openSettings()
    await new Promise((resolve) => settingsWin.once('ready-to-show', resolve))
    await delay(400)
    const settingsShot = await settingsWin.capturePage()
    fs.writeFileSync(path.join(root, 'preview-settings.png'), settingsShot.toPNG())
    const settingsText = await settingsWin.webContents.executeJavaScript(`document.body.innerText`)
    if (!settingsText.includes('推迟、跳过、关掉，都不会被记下来。')) fail('settings footnote missing')
    if (!settingsText.includes('20 分钟') || !settingsText.includes('20 秒')) fail('default eye timing missing')
    notes.push('settings')

    dispatch('preview-eye')
    await delay(250)
    const eyeText = await petWin.webContents.executeJavaScript(`document.querySelector('.bubble-text').textContent`)
    if (eyeText !== '陪我看一会儿远处吧。') fail(`eye copy: ${eyeText}`)
    // 护眼提醒的 rub 裁切盒必须可见，且播的是真正的 6 帧循环
    // （历史 bug：单帧姿态接了 6 帧动画，位移按单帧宽度算，人物逐步平移；
    // 现在 rub 有自己的精灵图，断言它播 sheet6-loop，reduced-motion 下停第 1 帧）。
    const single = await petWin.webContents.executeJavaScript(`(() => {
      const clip = document.querySelector('.clip[data-pose="rub"]')
      return {
        name: getComputedStyle(clip.querySelector('img')).animationName,
        play: getComputedStyle(clip.querySelector('img')).animationPlayState,
        opacity: getComputedStyle(clip).opacity,
        reduced: matchMedia('(prefers-reduced-motion: reduce)').matches
      }
    })()`)
    if (single.opacity !== '1') fail(`eye-prompt rub hidden: ${single.opacity}`)
    if (single.reduced) {
      if (single.name !== 'none') fail(`rub animates under reduced motion: ${single.name}`)
    } else {
      if (single.name !== 'sheet6-loop') fail(`eye-prompt rub not looping: ${single.name}`)
      if (single.play !== 'running') fail(`eye-prompt rub not running: ${single.play}`)
    }
    const equal = await petWin.webContents.executeJavaScript(`
      (() => {
        const buttons = [...document.querySelectorAll('.actions button')]
        const colors = buttons.map((button) => getComputedStyle(button).backgroundColor)
        return { labels: buttons.map((button) => button.textContent), colors, same: colors.every((color) => color === colors[0]) }
      })()
    `)
    if (!equal.same) fail(`button colors differ ${JSON.stringify(equal)}`)
    if (!equal.labels.includes('这回先不用')) fail(`missing skip ${JSON.stringify(equal.labels)}`)
    const hit = await petWin.webContents.executeJavaScript(`(() => {
      const button = document.querySelector('[data-action="skip"]')
      const rect = button.getBoundingClientRect()
      const el = document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2)
      return el && el.closest('[data-action="skip"]') ? 'skip' : (el ? el.tagName : 'none')
    })()`)
    if (hit !== 'skip') fail(`skip button is covered by ${hit}`)
    // 气泡用的是自带的那份字体子集（真的加载上了），不是退回的系统楷体
    const voiceFont = await petWin.webContents.executeJavaScript(`(() => ({
      loaded: document.fonts.check('500 19px "LXGW WenKai"', '陪我看一会儿远处吧'),
      family: getComputedStyle(document.querySelector('.bubble-text')).fontFamily.split(',')[0].replace(/"/g, ''),
    }))()`)
    if (!voiceFont.loaded || voiceFont.family !== 'LXGW WenKai') fail(`voice font: ${JSON.stringify(voiceFont)}`)
    notes.push('eye-prompt', 'voice-font')

    await petWin.webContents.executeJavaScript(`
      document.documentElement.style.background = '#E7DCCD'
      document.body.style.background = '#E7DCCD'
      new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)))
    `)
    const promptShot = await petWin.capturePage()
    fs.writeFileSync(path.join(root, 'preview-prompt.png'), promptShot.toPNG())
    await petWin.webContents.executeJavaScript(`
      document.documentElement.style.background = 'transparent'
      document.body.style.background = 'transparent'
    `)

    await petWin.webContents.executeJavaScript(`document.querySelector('[data-action="skip"]').click()`)
    await delay(200)
    const skipped = await petWin.webContents.executeJavaScript(`document.querySelector('.bubble-text').textContent`)
    if (skipped !== '好呀。我在这儿。') fail(`skip copy: ${skipped}`)
    notes.push('skip')

    state = scheduler.updateSettings(state, { restSec: 2 })
    broadcast()
    dispatch('preview-eye')
    await delay(200)
    await petWin.webContents.executeJavaScript(`document.querySelector('[data-action="start-rest"]').click()`)
    await delay(200)
    const resting = await petWin.webContents.executeJavaScript(`(() => {
      const clip = document.querySelector('.clip[data-pose="look"]')
      return {
        text: document.querySelector('.bubble-text').textContent,
        pose: document.querySelector('.sprite-host').className,
        lookName: getComputedStyle(clip.querySelector('img')).animationName,
        reduced: matchMedia('(prefers-reduced-motion: reduce)').matches
      }
    })()`)
    if (resting.text !== '看着远处就好。') fail(`rest copy: ${resting.text}`)
    if (!resting.pose.includes('pose-look')) fail(`rest pose: ${resting.pose}`)
    if (resting.reduced) {
      if (resting.lookName !== 'none') fail(`rest clip animates under reduced motion: ${resting.lookName}`)
    } else {
      if (resting.lookName !== 'sheet6-loop') fail(`rest clip not looping: ${resting.lookName}`)
    }
    const finished = await petWin.webContents.executeJavaScript(`
      new Promise((resolve) => {
        const start = Date.now()
        const timer = setInterval(() => {
          const text = document.querySelector('.bubble-text')?.textContent || ''
          if (text === '这样就够了。' || Date.now() - start > 6000) {
            clearInterval(timer)
            resolve(text)
          }
        }, 100)
      })
    `)
    if (finished !== '这样就够了。') fail(`rest end: ${finished}`)
    notes.push('rest')

    dispatch('preview-bedtime')
    await delay(200)
    const bed = await petWin.webContents.executeJavaScript(`({
      text: document.querySelector('.bubble-text').textContent,
      pose: document.querySelector('.sprite-host').className,
      labels: [...document.querySelectorAll('.actions button')].map((button) => button.textContent),
      sleepName: getComputedStyle(document.querySelector('.clip[data-pose="sleep"] img')).animationName,
      reduced: matchMedia('(prefers-reduced-motion: reduce)').matches
    })`)
    if (bed.text !== '到点了。可以慢慢把今天收一收。') fail(`bed copy: ${bed.text}`)
    if (!bed.pose.includes('pose-sleep')) fail(`bed pose: ${bed.pose}`)
    if (!bed.labels.includes('今天先不用提醒')) fail(`bed actions: ${bed.labels.join(',')}`)
    if (bed.reduced) {
      if (bed.sleepName !== 'none') fail(`bed clip animates under reduced motion: ${bed.sleepName}`)
    } else {
      if (bed.sleepName !== 'sheet6-loop') fail(`bed clip not breathing: ${bed.sleepName}`)
    }
    await petWin.webContents.executeJavaScript(`document.querySelector('[data-action="dismiss-today"]').click()`)
    notes.push('bedtime')

    dispatch('preview-stand')
    await delay(200)
    const stand = await petWin.webContents.executeJavaScript(`(() => {
      const clip = document.querySelector('.clip[data-pose="stand"]')
      return {
        text: document.body.innerText,
        pose: document.querySelector('.sprite-host').className,
        standName: getComputedStyle(clip.querySelector('img')).animationName,
        reduced: matchMedia('(prefers-reduced-motion: reduce)').matches
      }
    })()`)
    if (!stand.text.includes('不想动也没关系')) fail('stand copy missing')
    if (/打卡|你应该|未完成|连续/.test(stand.text)) fail(`blame in stand: ${stand.text}`)
    if (!stand.pose.includes('pose-stand')) fail(`stand pose: ${stand.pose}`)
    // 人拍板：起身保持静态（单帧静图），任何动效模式都不该播
    if (stand.standName !== 'none') fail(`stand clip animates: ${stand.standName}`)
    notes.push('stand-static')

    state = scheduler.setQuiet(state, true)
    broadcast()
    await delay(200)
    const quiet = await petWin.webContents.executeJavaScript(`(() => {
      const clip = document.querySelector('.clip[data-pose="still"]')
      const style = getComputedStyle(clip.querySelector('img'))
      return {
        pose: document.querySelector('.sprite-host').className,
        hidden: document.querySelector('.bubble').hidden,
        reduced: matchMedia('(prefers-reduced-motion: reduce)').matches,
        name: style.animationName,
        play: style.animationPlayState,
        frames: clip.querySelector('img').style.getPropertyValue('--frames'),
        width: clip.querySelector('img').getBoundingClientRect().width,
        clipWidth: clip.getBoundingClientRect().width,
      }
    })()`)
    if (!quiet.pose.includes('pose-still')) fail(`quiet pose: ${quiet.pose}`)
    if (!quiet.hidden) fail('quiet still showing a bubble')
    const reduced = quiet.reduced
    if (reduced) {
      if (quiet.name !== 'none') fail(`quiet clip animates under reduced motion: ${quiet.name}`)
    } else {
      if (quiet.name !== 'sheet6-loop') fail(`quiet clip not on sheet6-loop: ${quiet.name}`)
      if (quiet.play !== 'running') fail(`quiet clip not running: ${quiet.play}`)
      if (Math.abs(quiet.width - 6 * quiet.clipWidth) > 1) fail(`still sheet width ${quiet.width} != 6x${quiet.clipWidth}`)
    }
    notes.push('quiet', `still:${quiet.name}`)

    // —— 点击命中和右键面板：点击只落在看得见的人物像素（外圈放宽 HALO 像素）和气泡上，
    //    桌宠窗口其余的透明部分穿透；面板贴着人物轮廓，不压人物也不压气泡 ——
    state = scheduler.setQuiet(state, false)
    broadcast()
    await delay(200)
    if (!petLayout || petLayout.pose !== 'idle') fail(`pet layout not reported: ${JSON.stringify(petLayout)}`)
    await petWin.webContents.executeJavaScript(`window.pet.openPanel()`)
    await delay(500)
    if (!panelWin || panelWin.isDestroyed() || !panelWin.isVisible()) fail('panel window not visible')
    // 面板第一次开要现建窗口、现加载页面：等到卡片量出来再量距离
    if (!(await until(() => panelCard))) fail(`panel card rect not measured: ${panelCardError}`)
    const pb = panelWin.getBounds()
    const tb = petWin.getBounds()
    const work = screen.getDisplayMatching(tb).workArea
    const near = (a, b) => Math.abs(a - b) <= 1
    const cardOn = (at) => ({
      x: at.x + panelCard.x,
      y: at.y + panelCard.y,
      width: panelCard.width,
      height: panelCard.height,
    })
    const inWork = (rect) => rect.x >= work.x && rect.y >= work.y
      && rect.x + rect.width <= work.x + work.width
      && rect.y + rect.height <= work.y + work.height
    // 人物看得见的轮廓：站着时只占窗口一小条，面板卡片离它正好 PANEL_GAP
    const body = figure.figureRect(petLayout, tb, masks)
    const card = cardOn(pb)
    if (lastPanelSpot.side !== 'left') fail(`panel side at the screen corner: ${lastPanelSpot.side}`)
    if (!near(body.x - (card.x + card.width), figure.PANEL_GAP)) {
      fail(`panel card is not ${figure.PANEL_GAP}px from the figure: ${body.x - (card.x + card.width)}`)
    }
    if (!inWork(card)) fail(`panel card outside the work area: ${JSON.stringify(card)}`)
    // 站着的人物只占窗口右下的一小条：左边空出一大截（人物图的留白），上头是气泡的位置
    if (body.width > tb.width / 2 || body.x - tb.x < 50 || body.y - tb.y < 100 || body.height > tb.height / 2) {
      fail(`figure box is not a tight part of the window: ${JSON.stringify(body)}`)
    }
    const panel1 = await panelWin.webContents.executeJavaScript(`(() => {
      const el = document.querySelector('.panel')
      const r = el.getBoundingClientRect()
      return {
        fits: r.right <= window.innerWidth + 0.5 && r.bottom <= window.innerHeight + 0.5,
        rows: [...el.querySelectorAll('.status-row .status-value')].map((cell) => cell.textContent),
        badgeHidden: el.querySelector('.panel-badge').hidden,
      }
    })()`)
    if (!panel1.fits) fail('panel clipped inside its window')
    if (!/^(1[5-9]|20) 分钟后$/.test(panel1.rows[0])) fail(`panel eye row: ${panel1.rows[0]}`)
    if (panel1.rows[1] !== '已关' || panel1.rows[2] !== '已关') fail(`panel off rows: ${panel1.rows.join('|')}`)
    if (!panel1.badgeHidden) fail('quiet badge shown while not quiet')
    if (await petWin.webContents.executeJavaScript(`!!document.querySelector('.tools')`)) fail('hover tools still present')
    notes.push('panel', `rows:${panel1.rows.join('/')}`, `side:${lastPanelSpot.side} gap:${body.x - (card.x + card.width)} figure:${body.width}x${body.height}`)

    // 用假光标走一遍真正的看光标逻辑（checkCursor）：桌宠窗口到底接不接点击。
    // Windows 上定时器最快 15.6ms 一跳，所以每一步都等到状态翻转再断言。
    const realProbe = cursorProbe
    const settle = async (ignored) => {
      const end = Date.now() + 1500
      while (mouseIgnored !== ignored && Date.now() < end) await delay(10)
      return mouseIgnored === ignored
    }
    const park = (x, y, ignored) => {
      cursorProbe = () => ({ x, y })
      return settle(ignored)
    }
    // 轮廓里离（指定几行的）中心最近的实心像素：人物身上肯定点得到的一点
    const coreOf = (m, from = 0, to = m.height) => {
      const cx = m.box.x + m.box.width / 2
      const cy = (Math.max(from, m.box.y) + Math.min(to, m.box.y + m.box.height)) / 2
      let best = null
      for (let v = from; v < to; v++) {
        for (let u = 0; u < m.width; u++) {
          if (!m.solid[v * m.width + u]) continue
          const d = (u - cx) ** 2 + (v - cy) ** 2
          if (!best || d < best.d) best = { u, v, d }
        }
      }
      return best
    }
    const mask = masks.get('idle')
    if (!mask) fail('idle outline missing')
    const core = coreOf(mask)
    let rim = 0
    while (rim < mask.width && !mask.solid[core.v * mask.width + rim]) rim++
    const at = (u, v, ignored) => park(tb.x + petLayout.sprite.x + u, tb.y + petLayout.sprite.y + v, ignored)
    if (!(await at(core.u, core.v, false))) fail('a click on the figure passes through')
    if (!(await at(rim, core.v, false))) fail(`the ${figure.HALO}px rim around the figure is not clickable`)
    if (rim > 0 && !(await at(rim - 1, core.v, true))) fail('a click just outside the rim is taken')
    if (!(await at(10, core.v, true))) fail('blank padding inside the sprite frame takes clicks')
    if (!(await park(tb.x + 2, tb.y + 2, true))) fail('the empty bubble zone above the figure takes clicks')
    if (!(await park(tb.x - 40, tb.y + 100, true))) fail('a click outside the pet window is taken')

    // 轮询之外那条快路：光标刚移到人物身上，转发来的那条鼠标移动就要让窗口当场接点击，
    // 不等下一拍。先停掉轮询，只剩这一条路能翻面。
    clearTimeout(cursorTimer)
    const blank = { x: tb.x + 2, y: tb.y + 2 }
    cursorProbe = () => blank
    checkCursor()
    cursorProbe = () => ({ x: tb.x + petLayout.sprite.x + core.u, y: tb.y + petLayout.sprite.y + core.v })
    petWin.webContents.sendInputEvent({
      type: 'mouseMove',
      x: petLayout.sprite.x + core.u,
      y: petLayout.sprite.y + core.v,
    })
    if (!(await settle(false))) fail('a mouse move alone did not wake the hit check')
    watchCursor()
    if (!(await park(blank.x, blank.y, true))) fail('clicks stay on the figure after the cursor leaves it')
    let taking = 0
    for (const on of mask.solid) taking += on
    // 气泡开着时它自己要能点，窗口其余空白照样穿透
    dispatch('preview-eye')
    await delay(300)
    if (!petLayout.bubble) fail('bubble rect not reported')
    const bub = petLayout.bubble
    if (!(await park(tb.x + bub.x + bub.width / 2, tb.y + bub.y + 20, false))) fail('the speech bubble does not take clicks')
    if (!(await park(tb.x + 2, tb.y + 2, true))) fail('the blank corner takes clicks while the bubble is up')
    state = scheduler.setQuiet(state, true)
    broadcast()
    await delay(200)
    if (petLayout.bubble) fail('bubble still reported after quiet')
    state = scheduler.setQuiet(state, false)
    broadcast()
    await delay(200)
    cursorProbe = realProbe
    notes.push('hit-area', `clickable:${(100 * taking / (tb.width * tb.height)).toFixed(1)}% of the window, idle figure ${mask.box.width}x${mask.box.height}`)

    await shootPair('preview-panel.png')

    // 贴着屏幕左下角躺着：左边放不下，面板贴到人物头顶上方；
    // 躺着的轮廓又矮又宽，站着时头所在的那块地方现在要穿透
    hidePanelWin()
    await petWin.webContents.executeJavaScript(`(() => { ambientPose = 'doze'; ambientUntil = Date.now() + 8000; render() })()`)
    await delay(200)
    if (petLayout.pose !== 'doze') fail(`doze pose not reported: ${petLayout.pose}`)
    petWin.setPosition(work.x + 2, work.y + work.height - PET_HEIGHT - 8)
    await delay(150)
    const tb2 = petWin.getBounds()
    await petWin.webContents.executeJavaScript(`window.pet.openPanel()`)
    await delay(300)
    const lying = figure.figureRect(petLayout, tb2, masks)
    const card2 = cardOn(panelWin.getBounds())
    if (lastPanelSpot.side !== 'above') fail(`panel side at the screen edge: ${lastPanelSpot.side}`)
    if (!near(card2.y + card2.height, lying.y - figure.PANEL_GAP)) {
      fail(`panel card is not ${figure.PANEL_GAP}px above the lying figure: ${lying.y - (card2.y + card2.height)}`)
    }
    if (!near(card2.x, lying.x)) fail(`panel card not aligned with the lying figure: ${card2.x} vs ${lying.x}`)
    if (!inWork(card2)) fail(`panel card outside the work area: ${JSON.stringify(card2)}`)
    if (lying.height >= 120) fail(`lying figure should be low and wide: ${JSON.stringify(lying)}`)
    const lyingMask = masks.get('doze')
    const lyingCore = coreOf(lyingMask)
    const head = coreOf(mask, 0, mask.box.y + 40)
    const at2 = (u, v, ignored) => park(tb2.x + petLayout.sprite.x + u, tb2.y + petLayout.sprite.y + v, ignored)
    if (!(await at2(lyingCore.u, lyingCore.v, false))) fail('a click on the lying figure passes through')
    if (lyingMask.solid[head.v * lyingMask.width + head.u]) fail('test point overlaps the lying figure')
    if (!(await at2(head.u, head.v, true))) fail('the standing outline still takes clicks while she is lying')
    cursorProbe = realProbe
    await shootPair('preview-panel-edge.png')
    await petWin.webContents.executeJavaScript(`(() => { ambientUntil = 0; render() })()`)
    petWin.setPosition(tb.x, tb.y)
    await delay(150)
    notes.push('panel-edge', `side:above gap:${lying.y - (card2.y + card2.height)} figure:${lying.width}x${lying.height}`)

    await panelWin.webContents.executeJavaScript(`document.querySelector('[data-panel="rest"]').click()`)
    await delay(300)
    const panelRest = await petWin.webContents.executeJavaScript(`(() => ({
      text: document.querySelector('.bubble-text').textContent,
      pose: document.querySelector('.sprite-host').className,
    }))()`)
    if (panelRest.text !== '看着远处就好。') fail(`panel rest copy: ${panelRest.text}`)
    if (!panelRest.pose.includes('pose-look')) fail(`panel rest pose: ${panelRest.pose}`)
    if (panelWin.isVisible()) fail('panel stayed open after rest')
    notes.push('panel-rest')

    await petWin.webContents.executeJavaScript(`window.pet.openPanel()`)
    await delay(300)
    const quietBefore = await panelWin.webContents.executeJavaScript(`document.querySelector('[data-panel="quiet"]').textContent`)
    if (quietBefore !== '安静一会儿') fail(`quiet label before toggle: ${quietBefore}`)
    await panelWin.webContents.executeJavaScript(`document.querySelector('[data-panel="quiet"]').click()`)
    await delay(250)
    const panelQuiet = await panelWin.webContents.executeJavaScript(`(() => {
      const el = document.querySelector('.panel')
      return {
        label: el.querySelector('[data-panel="quiet"]').textContent,
        badge: !el.querySelector('.panel-badge').hidden,
      }
    })()`)
    const quietPose = await petWin.webContents.executeJavaScript(`document.querySelector('.sprite-host').className`)
    if (panelQuiet.label !== '结束安静') fail(`quiet label after toggle: ${panelQuiet.label}`)
    if (!panelQuiet.badge) fail('quiet badge missing after toggle')
    if (!quietPose.includes('pose-still')) fail(`quiet pose via panel: ${quietPose}`)
    hidePanelWin()
    await delay(100)
    if (panelWin.isVisible()) fail('panel hide failed')
    await petWin.webContents.executeJavaScript(`window.pet.setQuiet(false)`)
    await delay(150)
    notes.push('panel-quiet')

    // —— 偶尔的打盹、伸懒腰到点要自己切回待机：没人碰她的时候不会有别的机会重画。
    //    时长临时缩到 400ms，两种各起一次；姿态类名、报给主进程的姿态、到点回 idle 都要对 ——
    const ambientFrom = await petWin.webContents.executeJavaScript(`(() => {
      AMBIENT_MS.doze = 400
      AMBIENT_MS.stretch = 400
      return document.querySelector('.sprite-host').className
    })()`)
    if (!ambientFrom.includes('pose-idle')) fail(`not idle before the ambient check: ${ambientFrom}`)
    for (const pose of ['doze', 'stretch']) {
      const shown = await petWin.webContents.executeJavaScript(`
        startAmbient('${pose}') ? document.querySelector('.sprite-host').className : 'refused'
      `)
      if (!shown.includes(`pose-${pose}`)) fail(`ambient ${pose} did not show: ${shown}`)
      await delay(150)
      if (petLayout.pose !== pose) fail(`ambient ${pose} not reported to the main process: ${petLayout.pose}`)
      if (!masks.get(pose)) fail(`ambient ${pose} outline missing`)
      if (!(await until(() => petLayout.pose === 'idle', 3000))) fail(`${pose} did not settle back to idle: ${petLayout.pose}`)
      const settled = await petWin.webContents.executeJavaScript(`document.querySelector('.sprite-host').className`)
      if (!settled.includes('pose-idle')) fail(`${pose} settled on ${settled}`)
    }
    notes.push('ambient', 'doze/stretch -> idle')

    fs.writeFileSync(path.join(root, 'selftest-result.json'), JSON.stringify({ ok: true, notes }, null, 2))
    app.exit(0)
  } catch (error) {
    fs.writeFileSync(path.join(root, 'selftest-result.json'), JSON.stringify({
      ok: false,
      notes,
      error: String(error && error.stack || error),
    }, null, 2))
    app.exit(1)
  }
}

if (gotLock) {
  app.on('second-instance', () => showPet())
  app.on('before-quit', () => { quitting = true })
  app.on('window-all-closed', (event) => {
    if (!quitting) event.preventDefault()
  })

  app.whenReady().then(async () => {
    if (shot) {
      await captureSheet()
      return
    }
    state = loadState()
    if (selftest) {
      state = scheduler.createState()
      state.runtime.welcomed = true
      state.settings.bedtimeEnabled = false
      state.runtime.eyeRemainingMs = 20 * 60 * 1000
    }
    registerIpc()
    createPetWindow()
    if (!selftest) createTray()
    if (state.settings.openAtLogin) applyLogin()
    startClock()
    if (selftest) await runSelftest()
  })
}
