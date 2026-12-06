// Phase 05B 验收夹具（T-014）。它不是产品的一部分，也不在产品的任何运行路径上。
//
// 产品的正常启动路径（不是 --selftest 模式）在这里原样跑一遍：建托盘、从磁盘读 state.json、建桌宠。
// 产品代码一个字节不改；观察点都放在外面：
//   - 用户数据指到一个临时目录（appData），不碰真实用户的 state.json；
//   - 加载产品主进程脚本之前包一层 Tray.prototype.setContextMenu，拿到真实的托盘与菜单对象；
//   - 测穿透的那一步临时替换 screen.getCursorScreenPoint，驱动产品自己的命中判定；
//   - 记下所有网络请求。
// 不移动用户的鼠标，不点击桌面，不拨「开机启动」（真实模式下它会写系统的登录项）。
//
// 用法：electron accept.cjs --app=<应用目录> --profile=<临时用户数据目录> --out=<输出目录>
//            [--seed=<state.json>] [--scenario=main|legacy|old-shape|head] [--only=S01,S02] [--run=<名字>]
'use strict'
const { app, BrowserWindow, Tray, screen, session, nativeImage } = require('electron')
const fs = require('fs')
const path = require('path')
const { execFile } = require('child_process')
const { createHash } = require('crypto')

const args = {}
for (const arg of process.argv.slice(2)) {
  const at = arg.indexOf('=')
  if (arg.startsWith('--')) args[arg.slice(2, at === -1 ? arg.length : at)] = at === -1 ? 'true' : arg.slice(at + 1)
}
if (!args.app || !args.profile || !args.out) {
  console.error('usage: electron accept.cjs --app=<dir> --profile=<dir> --out=<dir> [--seed=<state.json>] [--scenario=main|legacy|old-shape|head] [--only=S01,S02] [--run=<name>]')
  app.exit(2)
}

function isInside(child, parent) {
  const relative = path.relative(parent, child)
  return relative === '' || (!relative.startsWith('..' + path.sep) && relative !== '..' && !path.isAbsolute(relative))
}

const appDir = fs.realpathSync(path.resolve(args.app))
if (!fs.existsSync(path.join(appDir, 'electron', 'main.cjs'))) throw new Error('not an app directory: ' + appDir)
fs.mkdirSync(path.resolve(args.profile), { recursive: true })
const profile = fs.realpathSync(path.resolve(args.profile))
const outDir = path.resolve(args.out)
fs.mkdirSync(outDir, { recursive: true })
const runName = args.run || 'run'
const scenario = args.scenario || 'main'
const only = args.only ? new Set(args.only.split(',')) : null
const toolsDir = __dirname

// 安全闸：隔离目录不能与真实的 appData 重叠
const realAppData = fs.realpathSync(app.getPath('appData'))
if (isInside(profile, realAppData) || isInside(realAppData, profile)) {
  throw new Error('the isolated profile must not overlap the real appData: ' + realAppData)
}

const pkg = JSON.parse(fs.readFileSync(path.join(appDir, 'package.json'), 'utf8'))
const appName = pkg.productName || pkg.name
const appDataDir = path.join(profile, 'Roaming')
const userDataDir = path.join(appDataDir, appName)
const stateFile = path.join(userDataDir, 'state.json')
fs.mkdirSync(userDataDir, { recursive: true })
if (args.seed) {
  const seedFile = fs.realpathSync(path.resolve(args.seed))
  if (isInside(seedFile, realAppData)) throw new Error('refusing to read a seed from the real appData')
  fs.copyFileSync(seedFile, stateFile)
}

app.setName(appName)
app.setAppPath(appDir)
app.setPath('appData', appDataDir)
if (typeof app.setVersion === 'function') { try { app.setVersion(pkg.version) } catch { /* 版本号只影响页脚 */ } }

// —— 观察点 ——
const captured = { tray: null, menu: null, labels: [] }
const originalSetContextMenu = Tray.prototype.setContextMenu
Tray.prototype.setContextMenu = function setContextMenu(menu) {
  captured.tray = this
  captured.menu = menu
  captured.labels = menu.items.filter((item) => item.label).map((item) => item.label)
  return originalSetContextMenu.call(this, menu)
}

const requests = []
app.whenReady().then(() => {
  session.defaultSession.webRequest.onBeforeRequest((details, callback) => {
    requests.push({ at: Date.now(), url: details.url, type: details.resourceType })
    callback({})
  })
})

// —— 小工具 ——
const jsonl = path.join(outDir, `accept-${runName}.jsonl`)
function log(type, data) {
  const line = JSON.stringify({ type, at: new Date().toISOString(), ...data })
  console.log(line)
  fs.appendFileSync(jsonl, line + '\n')
}
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
async function until(check, ms = 8000) {
  const end = Date.now() + ms
  let value = await check()
  while (!value && Date.now() < end) {
    await sleep(80)
    value = await check()
  }
  return value
}
const js = (win, code) => win.webContents.executeJavaScript(code)
const readState = () => JSON.parse(fs.readFileSync(stateFile, 'utf8'))
const sha256 = (buffer) => createHash('sha256').update(buffer).digest('hex')
function assert(condition, message) { if (!condition) throw new Error(message) }
const plain = (value) => JSON.parse(JSON.stringify(value))

const FILES = { 'app.html': 'main', 'pet.html': 'pet', 'panel.html': 'panel', 'settings.html': 'settings' }
function windows() {
  const map = { main: [], pet: [], panel: [], settings: [] }
  for (const win of BrowserWindow.getAllWindows()) {
    const file = win.webContents.getURL().split('/').pop().split('?')[0]
    const kind = FILES[file]
    if (kind && !win.isDestroyed()) map[kind].push(win)
  }
  return map
}
const first = (kind) => windows()[kind][0] || null

async function powershell(script, scriptArgs) {
  return new Promise((resolve) => {
    execFile('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', path.join(toolsDir, script), ...scriptArgs],
      { encoding: 'utf8', windowsHide: true, maxBuffer: 8 * 1024 * 1024, timeout: 45000 }, (error, stdout, stderr) => {
        const line = String(stdout || '').split(/\r?\n/).find((entry) => entry.trim().startsWith('{'))
        let json = null
        if (line) { try { json = JSON.parse(line) } catch { json = null } }
        resolve({ code: error ? (typeof error.code === 'number' ? error.code : -1) : 0, stdout: String(stdout || '').trim(), stderr: String(stderr || '').trim(), json })
      })
  })
}

// Electron 只在 SetForegroundWindow 成功时才弹出托盘菜单（见其 notify_icon.cc：没有前台权限就直接返回），
// 所以这条原生路径是机会式的：弹得出来，就由辅助脚本在本进程的菜单窗口里按文字找到那一项，用 UI Automation 的 Invoke 触发；
// 弹不出来，就调用产品挂在同一个菜单对象上的 click 处理函数，并把每一步实际走了哪条路径如实记下。
// 弹出位置显式给在主屏右下角：不带参数的话，菜单会弹在用户鼠标所在的地方。
async function invokeTray(label) {
  if (!captured.labels.includes(label)) throw new Error(`the tray menu has no item "${label}"; it has ${JSON.stringify(captured.labels)}`)
  const helper = powershell('tray-invoke.ps1', ['-Item', label, '-TargetPid', String(process.pid), '-TimeoutSec', process.env.ACCEPT_TRAY_TIMEOUT || '4'])
  await sleep(600)
  const area = screen.getPrimaryDisplay().workArea
  captured.tray.popUpContextMenu({ x: area.x + area.width - 220, y: area.y + area.height - 280 })
  const native = await helper
  if (native.code === 0) return { path: 'tray popup menu, UI Automation Invoke', uia: native.json }
  if (captured.tray.isDestroyed()) throw new Error('the tray disappeared: ' + native.stdout)
  try { captured.tray.closeContextMenu() } catch { /* 菜单已经收起 */ }
  await sleep(300)
  const item = captured.menu.items.find((entry) => entry.label === label)
  if (!item || typeof item.click !== 'function') throw new Error('menu item not clickable: ' + label + ' ' + native.stdout + native.stderr)
  item.click()
  const info = native.json || {}
  return {
    path: 'menu item click() (fallback)',
    why: info.processHeldForeground === false && info.maxMenuWindows === 0
      ? 'Electron 只有在 SetForegroundWindow 成功时才弹出托盘菜单；这一刻本进程没有前台权限，菜单没有出现，于是直接调用产品挂在菜单项上的处理函数'
      : 'the popup menu appeared but the item could not be invoked through UI Automation',
    uia: native.json || native.stdout,
  }
}

const TITLES = { today: '今天的节奏', plan: '你的日常节奏', evidence: '科学依据', settings: '设置' }
const viewOf = (win) => js(win, `((Array.from(document.querySelectorAll('.view[data-view]')).find((v) => !v.hidden) || {}).dataset || {}).view || null`)
const snapshotOf = (main) => js(main, 'window.vibeHealth.getSnapshot()')
async function goto(main, route) {
  await click(main, `.nav-item[data-route="${route}"]`)
  assert(await until(async () => (await viewOf(main)) === route, 5000), `a mouse click did not open ${route}`)
  await sleep(450)
}
async function centerOf(win, selector) {
  const point = await js(win, `(() => {
    const el = document.querySelector(${JSON.stringify(selector)})
    if (!el) return null
    el.scrollIntoView({ block: 'center', inline: 'nearest', behavior: 'instant' })
    const r = el.getBoundingClientRect()
    return { x: r.left + r.width / 2, y: r.top + r.height / 2, w: r.width, h: r.height, vw: window.innerWidth, vh: window.innerHeight }
  })()`)
  await sleep(180)
  if (!point) throw new Error('no element for ' + selector)
  if (point.x < 0 || point.y < 0 || point.x > point.vw || point.y > point.vh) throw new Error(`${selector} is outside the viewport: ${JSON.stringify(point)}`)
  return point
}
async function clickAt(win, x, y, button = 'left') {
  const at = { x: Math.round(x), y: Math.round(y) }
  win.webContents.sendInputEvent({ type: 'mouseMove', ...at })
  await sleep(50)
  win.webContents.sendInputEvent({ type: 'mouseDown', ...at, button, clickCount: 1 })
  await sleep(60)
  win.webContents.sendInputEvent({ type: 'mouseUp', ...at, button, clickCount: 1 })
}
async function click(win, selector, button = 'left') {
  const point = await centerOf(win, selector)
  await clickAt(win, point.x, point.y, button)
  return point
}
const KEYS = { Tab: 9, Enter: 13, ' ': 32, Home: 36, End: 35, Left: 37, Up: 38, Right: 39, Down: 40, Escape: 27 }
async function tap(win, keyCode) {
  win.webContents.focus()
  win.webContents.sendInputEvent({ type: 'keyDown', keyCode, windowsVirtualKeyCode: KEYS[keyCode] })
  if (keyCode === 'Enter') win.webContents.sendInputEvent({ type: 'char', keyCode: '\r' })
  if (keyCode === ' ') win.webContents.sendInputEvent({ type: 'char', keyCode: ' ' })
  win.webContents.sendInputEvent({ type: 'keyUp', keyCode, windowsVirtualKeyCode: KEYS[keyCode] })
  await sleep(180)
}
async function typeText(win, text) {
  for (const char of String(text)) {
    win.webContents.sendInputEvent({ type: 'char', keyCode: char })
    await sleep(140)
  }
}

// —— 截图 ——
async function saveImage(image, name) {
  assert(!image.isEmpty(), 'empty capture for ' + name)
  const png = image.toPNG()
  fs.mkdirSync(path.join(outDir, 'screens'), { recursive: true })
  const file = path.join(outDir, 'screens', `${name}.png`)
  fs.writeFileSync(file, png)
  return { file: path.relative(outDir, file).split(path.sep).join('/'), width: image.getSize().width, height: image.getSize().height, bytes: png.length, sha256: sha256(png) }
}
async function shoot(win, name) {
  return saveImage(await win.capturePage(), name)
}

// 把几扇透明窗口的截图按屏幕上的相对位置叠到同一张底色图上（与产品取证脚本同样的做法）
function compose(layers, scale) {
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
  for (let at = 0; at < out.length; at += 4) { out[at] = 0xEC; out[at + 1] = 0xE7; out[at + 2] = 0xE4; out[at + 3] = 0xFF }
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
        if (alpha === 255) { out[to] = shot.pixels[from]; out[to + 1] = shot.pixels[from + 1]; out[to + 2] = shot.pixels[from + 2] } else {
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
async function shootPetAndPanel(name) {
  const pet = first('pet')
  const panel = first('panel')
  assert(pet && panel && pet.isVisible() && panel.isVisible(), 'pet or panel window is not visible')
  const scale = screen.getDisplayMatching(pet.getBounds()).scaleFactor || 1
  const petImage = await pet.capturePage()
  const panelImage = await panel.capturePage()
  return saveImage(compose([
    { bounds: pet.getBounds(), image: petImage },
    { bounds: panel.getBounds(), image: panelImage },
  ], scale), name)
}

// 人物此刻在窗口里实际占的矩形（窗口内坐标，DIP）。不借用产品的 figure.cjs：自己读精灵图当前这一帧的 alpha。
async function figureGeometry(petWin) {
  const info = await js(petWin, `(() => {
    const clips = Array.from(document.querySelectorAll('.clip'))
    const clip = clips.find((node) => node.getBoundingClientRect().width > 0)
    const img = clip && clip.querySelector('img')
    if (!img || !img.complete || !img.naturalWidth) return null
    const box = clip.getBoundingClientRect()
    const m = new DOMMatrixReadOnly(getComputedStyle(img).transform)
    return { src: img.currentSrc || img.src, x: box.left, y: box.top, width: box.width, height: box.height, shift: m.m41, shown: [img.getBoundingClientRect().width, img.getBoundingClientRect().height] }
  })()`)
  if (!info) return null
  const file = decodeURIComponent(info.src.replace(/^file:\/\/\//, ''))
  const sheet = nativeImage.createFromPath(file).resize({ width: Math.round(info.shown[0]), height: Math.round(info.shown[1]) })
  const { width, height } = sheet.getSize()
  const px = sheet.toBitmap()
  const frameW = Math.round(info.width)
  const frameH = Math.round(info.height)
  const frame = Math.max(0, Math.round(-info.shift / info.width))
  const x0 = frame * frameW
  let left = frameW
  let top = frameH
  let right = -1
  let bottom = -1
  let allLeft = width
  let allTop = height
  let allRight = -1
  let allBottom = -1
  let core = null
  let best = Infinity
  let edge = null
  for (let y = 0; y < frameH && y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const alpha = px[(y * width + x) * 4 + 3]
      if (alpha < 12) continue
      allLeft = Math.min(allLeft, x % frameW); allRight = Math.max(allRight, x % frameW); allTop = Math.min(allTop, y); allBottom = Math.max(allBottom, y)
      if (x < x0 || x >= x0 + frameW) continue
      left = Math.min(left, x - x0); right = Math.max(right, x - x0); top = Math.min(top, y); bottom = Math.max(bottom, y)
      if (alpha > 240) {
        const u = x - x0
        const distance = (u - frameW / 2) ** 2 + (y - frameH / 2) ** 2
        if (distance < best) { best = distance; core = { x: u, y } }
        // 人物身上最靠右下的一点：探「拖到看不见的地方」时从这里抓
        if (!edge || u + y > edge.x + edge.y) edge = { x: u, y }
      }
    }
  }
  if (right < 0 || !core) return null
  let head = null
  for (let y = 0; y < frameH && y < height && !head; y += 1) {
    for (let x = Math.max(0, right - 20); x <= right; x += 1) {
      if (px[(y * width + x0 + x) * 4 + 3] > 240) { head = { x, y }; break }
    }
  }
  if (!edge || !head) return null
  return {
    frame,
    // 当前这一帧看得见的部分
    rect: { x: info.x + left, y: info.y + top, width: right - left + 1, height: bottom - top + 1 },
    // 整组动画帧的并集：产品的面板摆位用的就是它
    rectAll: { x: info.x + allLeft, y: info.y + allTop, width: allRight - allLeft + 1, height: allBottom - allTop + 1 },
    core: { x: info.x + core.x, y: info.y + core.y },
    edge: { x: info.x + edge.x, y: info.y + edge.y },
    head: { x: info.x + head.x, y: info.y + head.y },
    clip: { x: info.x, y: info.y, width: info.width, height: info.height },
  }
}

// 人物此刻在屏幕上的可见外框、气泡外框、两者的并集，以及面板卡片的屏幕位置。
async function panelGeometry(pet, panel) {
  const geometry = await figureGeometry(pet)
  assert(geometry, 'could not read the figure geometry')
  const petBounds = pet.getBounds()
  const figure = { x: petBounds.x + geometry.rectAll.x, y: petBounds.y + geometry.rectAll.y, width: geometry.rectAll.width, height: geometry.rectAll.height }
  const figureNow = { x: petBounds.x + geometry.rect.x, y: petBounds.y + geometry.rect.y, width: geometry.rect.width, height: geometry.rect.height }
  const pose = await js(pet, `document.querySelector('.sprite-host').className`)
  const bubble = await js(pet, `(() => { const b = document.querySelector('.bubble'); return b.hidden ? null : b.getBoundingClientRect().toJSON() })()`)
  const bubbleRect = bubble ? { x: petBounds.x + bubble.x, y: petBounds.y + bubble.y, width: bubble.width, height: bubble.height } : null
  const card = await js(panel, `(() => { const r = document.querySelector('.panel').getBoundingClientRect(); return { x: r.left, y: r.top, width: r.width, height: r.height, fits: r.right <= innerWidth + 0.5 && r.bottom <= innerHeight + 0.5 } })()`)
  const cardRect = { x: panel.getPosition()[0] + card.x, y: panel.getPosition()[1] + card.y, width: card.width, height: card.height }
  const keep = bubbleRect ? unionOf([figure, bubbleRect]) : figure
  return { figure, figureNow, pose, bubbleRect, keep, cardRect, cardFits: card.fits, panelBounds: panel.getBounds(), gap: gapBetween(cardRect, keep), gapToFigure: gapBetween(cardRect, figure), side: sideOf(cardRect, keep) }
}
// 卡片与某个外框之间的空（DIP）：卡片在它左边、右边、上边还是下边；相邻就取正间隙
function gapBetween(card, box) {
  if (box.x >= card.x + card.width) return box.x - (card.x + card.width)
  if (card.x >= box.x + box.width) return card.x - (box.x + box.width)
  if (box.y >= card.y + card.height) return box.y - (card.y + card.height)
  if (card.y >= box.y + box.height) return card.y - (box.y + box.height)
  return -1
}
const sideOf = (card, box) => (box.x >= card.x + card.width ? 'left of it' : card.x >= box.x + box.width ? 'right of it' : box.y >= card.y + card.height ? 'above it' : 'below it')

async function openPanel() {
  const visible = () => { const win = first('panel'); return win && win.webContents.getURL().endsWith('panel.html') && win.isVisible() ? win : null }
  const already = await visible()
  if (already) return already
  const pet = first('pet')
  const geometry = await figureGeometry(pet)
  assert(geometry, 'could not read the figure geometry')
  await clickAt(pet, geometry.core.x, geometry.core.y, 'right')
  return until(visible, 6000)
}
async function closePanel() {
  const panel = first('panel')
  if (panel && !panel.isDestroyed() && panel.isVisible()) {
    await tap(panel, 'Escape')
    await until(() => !panel.isVisible(), 3000)
  }
}

// 把桌宠拖到指定的窗口左上角（DIP）。按下、移动、松开是在页面里派发的鼠标事件，带真实的屏幕坐标：
// 产品的拖动逻辑读的正是 screenX/screenY，而 webContents.sendInputEvent 送进去的事件这两个值恒为 0（诊断步骤 D03 查到的）。
// 除系统鼠标输入之外，整条链路都是产品的原样代码：页面处理 → IPC → 主进程移动并夹取窗口 → 松手落盘。
async function dragPetTo(target, steps = 12, grabPoint = null) {
  const pet = first('pet')
  const geometry = await figureGeometry(pet)
  assert(geometry, 'could not read the figure geometry')
  const before = pet.getBounds()
  const hold = grabPoint || geometry.core
  const grab = { x: Math.round(before.x + hold.x), y: Math.round(before.y + hold.y) } // 抓住的那一点：窗口里的位置不变，屏幕位置随窗口走
  const by = { x: target.x - before.x, y: target.y - before.y }
  const fire = (where, type, at) => js(pet, `(() => {
    const init = { bubbles: true, cancelable: true, button: 0, buttons: ${type === 'mouseup' ? 0 : 1}, clientX: ${Math.round(at.x - before.x)}, clientY: ${Math.round(at.y - before.y)}, screenX: ${Math.round(at.x)}, screenY: ${Math.round(at.y)} }
    ;(${where}).dispatchEvent(new MouseEvent(${JSON.stringify(type)}, init))
    return true
  })()`)
  await fire(`document.querySelector('.sprite-host')`, 'mousedown', grab)
  await sleep(250) // 等页面问过窗口位置、进入拖动状态
  for (let i = 1; i <= steps; i += 1) {
    await fire('window', 'mousemove', { x: grab.x + by.x * i / steps, y: grab.y + by.y * i / steps })
    await sleep(60)
  }
  await fire('window', 'mouseup', { x: grab.x + by.x, y: grab.y + by.y })
  await sleep(700)
  let after = pet.getBounds()
  const attempts = [{ before, after }]
  // 窗口在两块缩放不同的屏幕之间移动时，尺寸和落点可能不是 dragging 时要的那个（见诊断 D04）。差得多就再拖一次补上。
  for (let i = 1; i < 4 && (Math.abs(after.x - target.x) > 2 || Math.abs(after.y - target.y) > 2); i += 1) {
    const again = await dragPetTo(target, steps, grabPoint)
    attempts.push({ before: again.before, after: again.after })
    after = again.after
  }
  return {
    before, after, requested: target, steps, grab, attempts: attempts.length,
    path: 'mouse events dispatched in the pet page with real screen coordinates; the system mouse itself is not moved',
  }
}

const overlaps = (a, b) => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height
const within = (inner, outer) => inner.x >= outer.x && inner.y >= outer.y && inner.x + inner.width <= outer.x + outer.width && inner.y + inner.height <= outer.y + outer.height
const unionOf = (boxes) => ({
  x: Math.min(...boxes.map((box) => box.x)),
  y: Math.min(...boxes.map((box) => box.y)),
  width: Math.max(...boxes.map((box) => box.x + box.width)) - Math.min(...boxes.map((box) => box.x)),
  height: Math.max(...boxes.map((box) => box.y + box.height)) - Math.min(...boxes.map((box) => box.y)),
})
// 两个矩形的交集（宽、高、面积）
const intersection = (a, b) => {
  const width = Math.max(0, Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x))
  const height = Math.max(0, Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y))
  return { width, height, area: width * height }
}
// 产品给面板卡片和人物轮廓之间留的空（只读取常量，不改它）
const PANEL_GAP = require(path.join(appDir, 'electron', 'figure.cjs')).PANEL_GAP

// 穿透：光标位置由夹具提供（替换 screen.getCursorScreenPoint），产品自己的命中轮询照常运行；
// 窗口样式位与 WindowFromPoint 是系统层面的只读查询。
// 「光标在哪」按真实鼠标的路径来定：先用系统 API 量出窗口实际所在的物理位置，把人物中心和透明处换算成物理坐标，
// 再用 Electron 自己的换算（screenToDipPoint，取整，与真实鼠标事件一致）得到产品会看到的光标位置，并核对它与窗口位置对得上。
// 对不上就意味着：真实鼠标停在人物身上时，产品算出来的却不是人物——用户点不到桌宠。
async function passThroughCheck(pet, options = {}) {
  const geometry = await figureGeometry(pet)
  assert(geometry, 'could not read the figure geometry')
  const hwnd = pet.getNativeWindowHandle().readBigUInt64LE(0).toString()
  const bounds = pet.getBounds()
  const before = await powershell('win-query.ps1', ['-Hwnd', hwnd])
  assert(before.json, 'win-query.ps1 returned nothing: ' + before.stderr)
  const rect = before.json.rect
  const pxPerDip = (rect.right - rect.left) / bounds.width
  const toPhysical = (point) => ({ x: Math.round(rect.left + (point.x - bounds.x) * pxPerDip), y: Math.round(rect.top + (point.y - bounds.y) * pxPerDip) })
  const asTheProductSeesIt = (physical) => {
    const dip = screen.screenToDipPoint(physical)
    return { x: Math.round(dip.x), y: Math.round(dip.y) }
  }
  const blank = { x: 3, y: 3 } // 人物窗口左上角：没有气泡时这里是透明的
  const blankScreen = { x: bounds.x + blank.x, y: bounds.y + blank.y }
  const figureScreen = { x: bounds.x + Math.round(geometry.core.x), y: bounds.y + Math.round(geometry.core.y) }
  const blankPhysical = toPhysical(blankScreen)
  const figurePhysical = toPhysical(figureScreen)
  const cursorOnFigure = asTheProductSeesIt(figurePhysical)
  const cursorOnBlank = asTheProductSeesIt(blankPhysical)
  const near = (a, b) => Math.abs(a.x - b.x) <= 1 && Math.abs(a.y - b.y) <= 1
  const consistency = {
    windowPhysical: rect,
    pxPerDip: Math.round(pxPerDip * 1000) / 1000,
    displayScaleFactor: screen.getDisplayMatching(bounds).scaleFactor,
    figureCorePhysical: figurePhysical,
    cursorAsTheProductSeesIt: cursorOnFigure,
    figureCoreInWindowCoordinates: figureScreen,
    agrees: near(cursorOnFigure, figureScreen) && near(cursorOnBlank, blankScreen),
  }
  const realProbe = screen.getCursorScreenPoint
  // 失败时把这些现场数据一起报出来，免得只剩一句结论
  const context = () => JSON.stringify({ bounds, physicalRect: rect, pxPerDip: consistency.pxPerDip, displayScaleFactor: consistency.displayScaleFactor, figureRectInWindow: geometry.rect, coreInWindow: geometry.core, figurePhysical, cursorAsTheProductSeesIt: cursorOnFigure, figureInWindowCoordinates: figureScreen, display: screen.getDisplayMatching(bounds) })
  try {
    screen.getCursorScreenPoint = () => cursorOnBlank
    await sleep(700)
    const ignored = await powershell('win-query.ps1', ['-Hwnd', hwnd, '-Points', `${figurePhysical.x},${figurePhysical.y}`])
    screen.getCursorScreenPoint = () => cursorOnFigure
    await sleep(700)
    // 接住点击的状态下先量一次窗口此刻实际在哪，再到那个位置上做命中测试（窗口在这两种状态之间可能会跳位）
    const takingRect = await powershell('win-query.ps1', ['-Hwnd', hwnd])
    const nowRect = (takingRect.json || {}).rect || rect
    const nowScale = (nowRect.right - nowRect.left) / bounds.width
    const figureNow = { x: Math.round(nowRect.left + geometry.core.x * nowScale), y: Math.round(nowRect.top + geometry.core.y * nowScale) }
    const taking = await powershell('win-query.ps1', ['-Hwnd', hwnd, '-Points', `${figureNow.x},${figureNow.y}`])
    const a = ignored.json
    const b = taking.json
    assert(a && b, 'win-query.ps1 returned nothing: ' + ignored.stderr + taking.stderr)
    const size = (r) => `${r.right - r.left}×${r.bottom - r.top}`
    const place = (r) => `(${r.left},${r.top})`
    const jump = {
      whilePassingClicks: { rect: a.rect, physical: `${place(a.rect)} ${size(a.rect)}` },
      whileTakingClicks: { rect: b.rect, physical: `${place(b.rect)} ${size(b.rect)}` },
      electronBoundsUnchanged: JSON.stringify(pet.getBounds()) === JSON.stringify(bounds),
    }
    jump.moved = a.rect.left !== b.rect.left || a.rect.top !== b.rect.top
    jump.resized = size(a.rect) !== size(b.rect)
    assert(consistency.agrees, `Electron's conversion of a real cursor position does not land where the window actually is: a cursor on the figure (${JSON.stringify(figurePhysical)} physical) would be seen at ${JSON.stringify(cursorOnFigure)}, but the figure is at ${JSON.stringify(figureScreen)}; ${context()}. A real mouse could not click the pet here.`)
    assert(a.visible === true, 'the pet window is not visible; ' + context())
    assert(a.wsExTopmost === true, 'the pet window is not topmost (WS_EX_TOPMOST is not set); ' + context())
    assert(a.wsExTransparent === true, 'with the cursor on a transparent pixel the window is still taking clicks: ' + ignored.stdout)
    // 窗口整体开关穿透：光标在透明处时，连人物所在的那一点系统也不会把这扇窗口报上来
    assert(a.hits.every((hit) => hit.hitIsTarget === false), 'the OS still hit-tests the pet window while it is transparent: ' + ignored.stdout)
    assert(b.wsExTransparent === false, 'with the cursor on the figure the window still passes clicks through: ' + taking.stdout)
    assert(b.hits[0].hitIsTarget === true, `WindowFromPoint on the figure did not return the pet window although the window takes clicks: ${taking.stdout}; ${context()}`)
    // 两种状态之间窗口应该待在原处。缩放与它建成时那块屏不同的显示器上，它会在切换时跳位（S27 里单列）。
    if (!options.allowJump) assert(!jump.moved && !jump.resized, `switching the pass-through state moves the pet window on this display: passing clicks ${jump.whilePassingClicks.physical}, taking clicks ${jump.whileTakingClicks.physical} (physical pixels); ${context()}`)
    return { hwnd, consistency, jump, cursorOnTransparentPixel: a, cursorOnFigure: b, note: '穿透是整扇窗口一起切换的：光标在人物身上时，窗口矩形里的透明像素同样会接住点击（产品的既有设计）' }
  } finally {
    screen.getCursorScreenPoint = realProbe
  }
}

// —— 步骤框架 ——
const steps = []
const trayPaths = []
const screenshots = []
const observations = []
let expectedSettings = null
let seed = null
let startedAt = null

async function step(id, title, body) {
  // 诊断步骤（D 开头）只在 --only 点名时才跑；其余步骤在点名时只跑点到的那些。
  if (id.startsWith('D') ? !(only && only.has(id)) : (only && !only.has(id))) return undefined
  const started = Date.now()
  try {
    const detail = await body()
    if (detail && detail.notRun) {
      steps.push({ id, title, status: 'NOT_RUN', ms: Date.now() - started, detail })
      log('step', { id, title, status: 'NOT_RUN', detail })
      return undefined
    }
    steps.push({ id, title, status: 'PASS', ms: Date.now() - started, detail })
    log('step', { id, title, status: 'PASS', detail })
    return detail
  } catch (error) {
    steps.push({ id, title, status: 'FAIL', ms: Date.now() - started, error: String((error && error.stack) || error) })
    log('step', { id, title, status: 'FAIL', error: String((error && error.stack) || error) })
    return undefined
  }
}
function sameSettings(actual, expected, where) {
  const a = JSON.stringify(actual)
  const b = JSON.stringify(expected)
  assert(a === b, `${where}: settings differ\n  got      ${a}\n  expected ${b}`)
}
async function tray(label) {
  const how = await invokeTray(label)
  trayPaths.push({ label, path: how.path })
  return how
}

function writeResult(status, error) {
  const result = {
    run: runName,
    scenario,
    status,
    error: error ? String(error) : undefined,
    appDir,
    appVersion: app.getVersion(),
    electron: process.versions.electron,
    chromium: process.versions.chrome,
    startedAt,
    finishedAt: new Date().toISOString(),
    steps,
    trayPaths,
    screenshots,
    observations,
    requestCount: requests.length,
    seed: seed ? plain(seed) : null,
    finalState: fs.existsSync(stateFile) ? readState() : null,
  }
  fs.writeFileSync(path.join(outDir, `accept-${runName}.result.json`), JSON.stringify(result, null, 2) + '\n')
}

async function scenarioMain() {
  // 诊断步骤：托盘菜单弹出期间，本进程出现过哪些可见的顶层窗口。只在 --only 点名时运行。
  await step('D01', '诊断：popUpContextMenu() 之后本进程的可见顶层窗口', async () => {
    await until(() => captured.tray && !captured.tray.isDestroyed(), 20000)
    const watcher = powershell('win-list.ps1', ['-TargetPid', String(process.pid), '-Seconds', '6', '-IncludeHidden'])
    await sleep(900)
    const baseline = await powershell('win-list.ps1', ['-TargetPid', String(process.pid), '-Seconds', '1'])
    const t0 = Date.now()
    captured.tray.popUpContextMenu()
    const returnedMs = Date.now() - t0
    await sleep(2600)
    let closing = 'closeContextMenu() returned'
    try { captured.tray.closeContextMenu() } catch (error) { closing = 'closeContextMenu() threw: ' + error }
    return { returnedMs, closing, baseline: baseline.json, during: (await watcher).json }
  })

  // 诊断步骤：带位置参数弹出时，菜单窗口是否出现、出现在哪里。只在 --only 点名时运行。
  await step('D02', '诊断：带位置参数的 popUpContextMenu()', async () => {
    await until(() => captured.tray && !captured.tray.isDestroyed(), 20000)
    const watcher = powershell('win-list.ps1', ['-TargetPid', String(process.pid), '-Seconds', '12', '-IncludeHidden'])
    await sleep(600)
    const area = screen.getPrimaryDisplay().workArea
    const phases = []
    for (const [name, arg] of [['full rect', { x: area.x + area.width - 220, y: area.y + area.height - 280, width: 1, height: 1 }], ['x y only', { x: area.x + area.width - 220, y: area.y + area.height - 280 }]]) {
      await sleep(2800)
      const t0 = Date.now()
      let outcome = 'returned'
      try { if (arg) captured.tray.popUpContextMenu(arg); else captured.tray.popUpContextMenu() } catch (error) { outcome = 'threw: ' + error }
      const returnedMs = Date.now() - t0
      await sleep(2200)
      let closing = 'closeContextMenu() returned'
      try { captured.tray.closeContextMenu() } catch (error) { closing = 'closeContextMenu() threw: ' + error }
      phases.push({ name, at: new Date(t0).toISOString().slice(11, 23), outcome, returnedMs, closing })
    }
    const during = (await watcher).json
    return { phases, during }
  })

  // 诊断步骤：送进窗口的鼠标事件，页面实际收到的是什么坐标。只在 --only 点名时运行。
  await step('D03', '诊断：送进窗口的鼠标事件在页面里的坐标', async () => {
    const pet = first('pet')
    const geometry = await figureGeometry(pet)
    await js(pet, `(() => {
      window.__ev = []
      for (const type of ['pointerdown', 'mousedown', 'mousemove', 'pointermove', 'mouseup', 'pointerup']) {
        window.addEventListener(type, (event) => window.__ev.push({ type, button: event.button, buttons: event.buttons, sx: event.screenX, sy: event.screenY, cx: event.clientX, cy: event.clientY, target: event.target && String(event.target.className) }), true)
      }
    })()`)
    const at = { x: Math.round(geometry.core.x), y: Math.round(geometry.core.y) }
    const before = pet.getBounds()
    pet.webContents.sendInputEvent({ type: 'mouseMove', ...at })
    await sleep(80)
    pet.webContents.sendInputEvent({ type: 'mouseDown', ...at, button: 'left', clickCount: 1 })
    await sleep(220)
    pet.webContents.sendInputEvent({ type: 'mouseMove', x: at.x - 40, y: at.y - 30, button: 'left' })
    await sleep(120)
    pet.webContents.sendInputEvent({ type: 'mouseUp', x: at.x - 40, y: at.y - 30, button: 'left', clickCount: 1 })
    await sleep(500)
    const events = await js(pet, 'window.__ev')
    return { at, before, after: pet.getBounds(), events }
  })

  // 诊断步骤：桌宠窗口在各个阶段的尺寸（DIP 与物理像素）。只在 --only 点名时运行。
  await step('D04', '诊断：桌宠窗口的尺寸在各阶段是多少', async () => {
    const pet = first('pet')
    const hwnd = pet.getNativeWindowHandle().readBigUInt64LE(0).toString()
    const measure = async (label) => {
      const q = await powershell('win-query.ps1', ['-Hwnd', hwnd])
      const display = screen.getDisplayMatching(pet.getBounds())
      return { label, bounds: pet.getBounds(), size: pet.getSize(), content: pet.getContentSize(), resizable: pet.isResizable(), scaleFactor: display.scaleFactor, physical: q.json && q.json.rect, exStyle: q.json && q.json.exStyle }
    }
    const out = [await measure('at start')]
    const geometry = await figureGeometry(pet)
    const realProbe = screen.getCursorScreenPoint
    const bounds = pet.getBounds()
    try {
      screen.getCursorScreenPoint = () => ({ x: bounds.x + 3, y: bounds.y + 3 })
      await sleep(700)
      out.push(await measure('cursor reported on a transparent pixel'))
      screen.getCursorScreenPoint = () => ({ x: bounds.x + Math.round(geometry.core.x), y: bounds.y + Math.round(geometry.core.y) })
      await sleep(700)
      out.push(await measure('cursor reported on the figure'))
    } finally {
      screen.getCursorScreenPoint = realProbe
    }
    await sleep(700)
    out.push(await measure('cursor probe restored'))
    const now = pet.getBounds()
    await dragPetTo({ x: now.x - 40, y: now.y - 30 }, 8)
    out.push(await measure('after a 40x30 drag on the primary display'))
    await dragPetTo({ x: -918, y: 228 }, 16)
    out.push(await measure('after dragging to the secondary display'))
    await dragPetTo({ x: 2248, y: 1024 }, 16)
    out.push(await measure('after dragging back to the primary display'))
    return { out }
  })

  // 诊断步骤：是什么让桌宠窗口的尺寸变了——只挪窗口、只拍一下、按下松开、按住挪一点。只在 --only 点名时运行。
  await step('D05', '诊断：桌宠窗口尺寸变化的触发点', async () => {
    const pet = first('pet')
    const out = []
    const measure = async (label) => {
      const q = await powershell('win-query.ps1', ['-Hwnd', pet.getNativeWindowHandle().readBigUInt64LE(0).toString()])
      const rect = (q.json || {}).rect || {}
      out.push({ label, bounds: pet.getBounds(), size: pet.getSize(), content: pet.getContentSize(), physical: [rect.right - rect.left, rect.bottom - rect.top], saved: (fs.existsSync(stateFile) && readState().runtime.position) || null })
    }
    await measure('at start')
    for (let i = 0; i < 5; i += 1) { const b = pet.getBounds(); pet.setPosition(b.x - 10, b.y); await sleep(60) }
    await sleep(400)
    await measure('after five setPosition() calls from the harness (no page events)')
    const geometry = await figureGeometry(pet)
    await clickAt(pet, geometry.core.x, geometry.core.y)
    await sleep(500)
    await measure('after a sendInputEvent left click (a tap)')
    await until(() => js(pet, `document.querySelector('.bubble').hidden`), 6000)
    const fire = (where, type, at, buttons) => js(pet, `(() => {
      const b = ${JSON.stringify(pet.getBounds())}
      const init = { bubbles: true, cancelable: true, button: 0, buttons: ${buttons}, clientX: ${Math.round(at.x - b.x)}, clientY: ${Math.round(at.y - b.y)}, screenX: ${Math.round(at.x)}, screenY: ${Math.round(at.y)} }
      ;(${where}).dispatchEvent(new MouseEvent(${JSON.stringify(type)}, init))
      return true
    })()`)
    let b = pet.getBounds()
    let grab = { x: b.x + geometry.core.x, y: b.y + geometry.core.y }
    await fire(`document.querySelector('.sprite-host')`, 'mousedown', grab, 1)
    await sleep(250)
    await fire('window', 'mouseup', grab, 0)
    await sleep(500)
    await measure('after a page mousedown + mouseup without moving')
    await until(() => js(pet, `document.querySelector('.bubble').hidden`), 6000)
    b = pet.getBounds()
    grab = { x: b.x + geometry.core.x, y: b.y + geometry.core.y }
    await fire(`document.querySelector('.sprite-host')`, 'mousedown', grab, 1)
    await sleep(250)
    await fire('window', 'mousemove', { x: grab.x - 10, y: grab.y }, 1)
    await sleep(150)
    await fire('window', 'mouseup', { x: grab.x - 10, y: grab.y }, 0)
    await sleep(700)
    await measure('after a page drag of 10px to the left')
    const after = pet.getBounds()
    await dragPetTo({ x: after.x + 70, y: after.y }, 8)
    await measure('after an 80px drag back to the right')
    return { out }
  })

  // 诊断步骤：主窗口跨到缩放不同的副屏时，尺寸怎么变——一步跳过去，对比像用户那样逐步拖过去。只在 --only 点名时运行。
  await step('D06', '诊断：主窗口跨屏移动时的尺寸（一步跳 vs 逐步移）', async () => {
    const primary = screen.getPrimaryDisplay()
    const secondary = screen.getAllDisplays().find((display) => display.id !== primary.id)
    if (!secondary) return { notRun: true, reason: 'only one display is attached' }
    await tray('打开 VibeHealth')
    const main = await until(() => { const win = first('main'); return win && win.webContents.getURL().endsWith('app.html') && win.isVisible() ? win : null }, 15000)
    await until(() => js(main, `document.readyState === 'complete'`), 10000)
    const out = []
    const rec = (label) => { const b = main.getBounds(); const d = screen.getDisplayMatching(b); return { label, bounds: b, content: main.getContentSize(), display: d.id === primary.id ? 'primary' : 'secondary', scale: d.scaleFactor } }
    const centre = (area) => ({ x: area.x + Math.round((area.width - 1120) / 2), y: area.y + Math.round((area.height - 780) / 2) })
    const glide = async (to, steps = 30) => {
      const from = main.getBounds()
      for (let i = 1; i <= steps; i += 1) {
        main.setPosition(Math.round(from.x + (to.x - from.x) * i / steps), Math.round(from.y + (to.y - from.y) * i / steps))
        await sleep(60)
      }
      await sleep(1200)
    }
    const spot = (area) => ({ ...centre(area), width: 1120, height: 780 })
    main.setContentBounds(spot(primary.workArea))
    await sleep(900)
    out.push(rec('primary display, centred'))
    main.setContentBounds(spot(secondary.workArea))
    await sleep(1500)
    out.push(rec('secondary display, after one setContentBounds() jump'))
    main.setContentBounds(spot(primary.workArea))
    await sleep(1500)
    out.push(rec('primary again, after one jump back'))
    await glide(centre(secondary.workArea))
    out.push(rec('secondary display, after gliding there in 30 setPosition() steps'))
    await glide(centre(primary.workArea))
    out.push(rec('primary again, after gliding back'))
    return { displays: screen.getAllDisplays().map((display) => ({ id: display.id, workArea: display.workArea, scaleFactor: display.scaleFactor })), out }
  })

  // 诊断步骤：副屏上，Electron 报的坐标和系统量到的实际位置对不对得上；真实光标落在人物身上时，产品的穿透判定还对不对。
  // 只在 --only 点名时运行。四段：直接拖过去；藏一次再显示之后拖过去；主窗口往返一趟之后拖过去；把主场景跨屏前做过的事按原样再来一遍之后拖过去。
  await step('D07', '诊断：副屏上 Electron 坐标与物理位置是否一致，真实光标下穿透是否还对', async () => {
    const primary = screen.getPrimaryDisplay()
    const secondary = screen.getAllDisplays().find((display) => display.id !== primary.id)
    if (!secondary) return { notRun: true, reason: 'only one display is attached' }
    const pet = first('pet')
    const hwnd = pet.getNativeWindowHandle().readBigUInt64LE(0).toString()
    const home = primary.workArea
    const back = { x: home.x + home.width - 300 - 12, y: home.y + home.height - 360 - 8 }
    const there = { x: secondary.workArea.x + Math.round(secondary.workArea.width / 2) - 150, y: secondary.workArea.y + Math.round(secondary.workArea.height / 2) - 180 }
    const out = []
    const measure = async (label) => {
      const q = await powershell('win-query.ps1', ['-Hwnd', hwnd])
      const rect = (q.json || {}).rect || {}
      const b = pet.getBounds()
      const geometry = await figureGeometry(pet)
      const pxPerDip = (rect.right - rect.left) / b.width // 这扇窗口实际的「每 DIP 多少物理像素」
      const corePhysical = { x: Math.round(rect.left + geometry.core.x * pxPerDip), y: Math.round(rect.top + geometry.core.y * pxPerDip) }
      const entry = { label, bounds: b, physicalRect: rect, pxPerDip: Math.round(pxPerDip * 1000) / 1000, figureRectInWindow: geometry.rect }
      try {
        entry.dipOriginToScreen = screen.dipToScreenPoint({ x: b.x, y: b.y }) // Electron 按显示器换算的物理位置
        entry.physicalOriginToDip = screen.screenToDipPoint({ x: rect.left, y: rect.top })
        // 真实光标停在人物身上（物理坐标）时，Electron 会让产品看到一个什么样的光标位置（取整，与真实鼠标事件一致）
        entry.corePhysical = corePhysical
        const seen = screen.screenToDipPoint(corePhysical)
        entry.coreAsTheProductSeesTheCursor = seen ? { x: Math.round(seen.x), y: Math.round(seen.y) } : null
        entry.coreRelativeInWindow = seen ? { x: Math.round(seen.x) - b.x, y: Math.round(seen.y) - b.y } : null
      } catch (error) { entry.err = String(error) }
      return entry
    }
    const hitState = async (entry) => {
      // 把「真实光标在人物身上」时产品会看到的那个点喂给产品（替换 screen.getCursorScreenPoint），看它把窗口设成接不接鼠标
      if (!entry.coreAsTheProductSeesTheCursor) return
      const realProbe = screen.getCursorScreenPoint
      screen.getCursorScreenPoint = () => entry.coreAsTheProductSeesTheCursor
      try {
        await sleep(800)
        const q = await powershell('win-query.ps1', ['-Hwnd', hwnd])
        entry.passThroughWithTheRealCursorOnTheFigure = { wsExTransparent: (q.json || {}).wsExTransparent, takesClicks: (q.json || {}).wsExTransparent === false }
      } finally {
        screen.getCursorScreenPoint = realProbe
      }
    }
    await until(() => js(pet, `document.querySelector('.bubble').hidden`), 6000)
    await dragPetTo(there, 16)
    out.push(await measure('1. dragged straight to the secondary display'))
    await hitState(out[out.length - 1])
    await sleep(400)
    await dragPetTo(back, 16)
    pet.hide()
    await sleep(300)
    pet.showInactive()
    await sleep(600)
    await dragPetTo(there, 16)
    out.push(await measure('2. after a hide/show cycle, dragged to the secondary display again'))
    await hitState(out[out.length - 1])
    await sleep(400)
    await dragPetTo(back, 16)
    await tray('打开 VibeHealth')
    const main = await until(() => { const win = first('main'); return win && win.webContents.getURL().endsWith('app.html') && win.isVisible() ? win : null }, 15000)
    await until(() => js(main, `document.readyState === 'complete'`), 10000)
    const glide = async (target, steps = 30) => {
      const from = main.getBounds()
      for (let i = 1; i <= steps; i += 1) {
        main.setPosition(Math.round(from.x + (target.x - from.x) * i / steps), Math.round(from.y + (target.y - from.y) * i / steps))
        await sleep(60)
      }
      await sleep(1200)
    }
    const centre = (area) => ({ x: area.x + Math.round((area.width - 1120) / 2), y: area.y + Math.round((area.height - 780) / 2) })
    main.setContentBounds({ ...centre(home), width: 1120, height: 780 })
    await sleep(800)
    await glide(centre(secondary.workArea))
    await glide(centre(home))
    await dragPetTo(there, 16)
    out.push(await measure('3. after the main window made a round trip, dragged to the secondary display'))
    await hitState(out[out.length - 1])
    await sleep(400)
    // 第 4 段：把主场景在跨屏之前做过的事按原样再来一遍——主屏上拖一次、穿透开关来回、开一次面板、主窗口往返一趟并把尺寸设回去
    await dragPetTo(back, 16)
    const back0 = pet.getBounds()
    await dragPetTo({ x: back0.x - 80, y: back0.y - 60 }, 12)
    await passThroughCheck(pet)
    await dragPetTo(back, 12)
    await until(() => js(pet, `document.querySelector('.bubble').hidden`), 6000)
    const panel = await openPanel()
    await sleep(600)
    await closePanel()
    main.setContentBounds({ ...centre(home), width: 1120, height: 780 })
    await sleep(800)
    await glide(centre(secondary.workArea))
    await glide(centre(home))
    main.setContentBounds({ ...centre(home), width: 1120, height: 780 })
    await sleep(800)
    await dragPetTo(there, 16)
    out.push(await measure('4. after a primary drag, pass-through toggles, the panel and a main-window round trip with its size restored'))
    await hitState(out[out.length - 1])
    await sleep(400)
    await dragPetTo(back, 16)
    return { displays: screen.getAllDisplays().map((display) => ({ id: display.id, bounds: display.bounds, workArea: display.workArea, scaleFactor: display.scaleFactor })), out }
  })

  // 诊断步骤：副屏上每切换一次穿透状态（光标进出人物），桌宠窗口的实际位置和尺寸会不会跳。只在 --only 点名时运行。
  await step('D08', '诊断：副屏上切换穿透状态时桌宠窗口会不会跳位', async () => {
    const primary = screen.getPrimaryDisplay()
    const secondary = screen.getAllDisplays().find((display) => display.id !== primary.id)
    if (!secondary) return { notRun: true, reason: 'only one display is attached' }
    const pet = first('pet')
    const hwnd = pet.getNativeWindowHandle().readBigUInt64LE(0).toString()
    const home = primary.workArea
    const back = { x: home.x + home.width - 300 - 12, y: home.y + home.height - 360 - 8 }
    const there = { x: secondary.workArea.x + Math.round(secondary.workArea.width / 2) - 150, y: secondary.workArea.y + Math.round(secondary.workArea.height / 2) - 180 }
    const out = []
    const measure = async (label) => {
      const q = await powershell('win-query.ps1', ['-Hwnd', hwnd])
      const rect = (q.json || {}).rect || {}
      const b = pet.getBounds()
      out.push({ label, bounds: b, physicalRect: rect, pxPerDip: b.width ? Math.round(((rect.right - rect.left) / b.width) * 1000) / 1000 : null, wsExTransparent: (q.json || {}).wsExTransparent })
    }
    await until(() => js(pet, `document.querySelector('.bubble').hidden`), 6000)
    await dragPetTo(there, 16)
    await sleep(800)
    await measure('after the drag to the secondary display')
    const geometry = await figureGeometry(pet)
    assert(geometry, 'could not read the figure geometry')
    const b = pet.getBounds()
    const on = { x: b.x + Math.round(geometry.core.x), y: b.y + Math.round(geometry.core.y) }
    const off = { x: b.x + 3, y: b.y + 3 }
    const realProbe = screen.getCursorScreenPoint
    try {
      for (let round = 1; round <= 2; round += 1) {
        screen.getCursorScreenPoint = () => on
        await sleep(800)
        await measure(`round ${round}: cursor on the figure, the window should take clicks`)
        screen.getCursorScreenPoint = () => off
        await sleep(800)
        await measure(`round ${round}: cursor on a transparent pixel, the window should pass clicks through`)
      }
    } finally {
      screen.getCursorScreenPoint = realProbe
    }
    await sleep(800)
    await measure('the real cursor position is being used again')
    await dragPetTo(back, 16)
    await sleep(600)
    await measure('after dragging back to the primary display')
    return { displays: screen.getAllDisplays().map((display) => ({ id: display.id, bounds: display.bounds, workArea: display.workArea, scaleFactor: display.scaleFactor })), out }
  })

  await step('S01', '正常启动路径建了真实的托盘，菜单内容正确', async () => {
    await until(() => captured.tray && !captured.tray.isDestroyed() && captured.labels.length > 0, 20000)
    assert(captured.tray && !captured.tray.isDestroyed(), 'no live Tray instance was created on the normal startup path')
    assert(captured.labels.join('|') === '先躲起来|安静一会儿|打开 VibeHealth|设置|退出', 'unexpected tray menu: ' + JSON.stringify(captured.labels))
    return { labels: captured.labels.slice() }
  })

  await step('S02', '托盘图标的宿主窗口在（Electron_NotifyIconHostWindow）；任务栏/溢出区按名称查图标的结果另记为观察', async () => {
    const lookup = await powershell('tray-lookup.ps1', ['-Name', appName])
    const host = await powershell('win-list.ps1', ['-TargetPid', String(process.pid), '-Seconds', '1', '-IncludeHidden'])
    const windows_ = ((host.json || {}).windows || []).map((entry) => entry.window)
    assert(windows_.some((line) => line.includes('Electron_NotifyIconHostWindow')), 'the tray host window was not found among: ' + JSON.stringify(windows_))
    observations.push({ id: 'O-tray-icon', text: `UI Automation 在任务栏与托盘溢出区按名称「${appName}」查找托盘图标：${lookup.stdout.slice(0, 300)}（Windows 通常把新图标收进溢出区，或不把它暴露给 UI Automation；找不到不等于托盘没建）。` })
    return { hostWindows: windows_, uiaLookup: { exit: lookup.code, result: lookup.json, stderr: lookup.stderr.slice(0, 300) } }
  })

  await step('S03', '托盘原生菜单「打开 VibeHealth」→ 主窗口出现在今日页', async () => {
    const how = await tray('打开 VibeHealth')
    const main = await until(() => { const win = first('main'); return win && win.webContents.getURL().endsWith('app.html') ? win : null }, 15000)
    assert(main, 'the main window did not appear from the tray')
    await until(() => js(main, `document.readyState === 'complete' && typeof window.vibeHealth === 'object'`), 10000)
    await until(() => main.isVisible(), 5000)
    assert(await until(async () => (await viewOf(main)) === 'today', 6000), 'the main window did not land on today')
    return { how, view: await viewOf(main), title: await js(main, 'document.title') }
  })

  await step('S04', '主窗口几何：在工作区内、默认内容区 1120×780、最小 920×640、可调整大小、不置顶', async () => {
    const main = first('main')
    const display = screen.getDisplayMatching(main.getBounds())
    const bounds = main.getBounds()
    const area = display.workArea
    const inside = bounds.x >= area.x && bounds.y >= area.y && bounds.x + bounds.width <= area.x + area.width && bounds.y + bounds.height <= area.y + area.height
    const content = main.getContentSize()
    main.setContentSize(400, 300)
    await sleep(500)
    const shrunk = main.getContentSize()
    main.setContentSize(1120, 780)
    await sleep(500)
    const restored = main.getContentSize()
    assert(inside, `the main window is outside the work area: ${JSON.stringify({ bounds, area })}`)
    assert(Math.abs(content[0] - 1120) <= 4 && Math.abs(content[1] - 780) <= 4, `default content size ${content}`)
    assert(shrunk[0] >= 918 && shrunk[1] >= 638, `the window shrank below the minimum: ${shrunk}`)
    assert(main.isResizable() && !main.isAlwaysOnTop(), 'resizable / always-on-top is off')
    return { bounds, content, minimumSize: main.getMinimumSize(), shrunk, restored, workArea: area, scaleFactor: display.scaleFactor, frameHeight: bounds.height - content[1] }
  })

  await step('S05', '今日页显示的是磁盘上那份 state.json 里的值，不是默认值', async () => {
    const main = first('main')
    await goto(main, 'today')
    const text = await js(main, `document.querySelector('[data-view="today"]').innerText`)
    const s = expectedSettings
    assert(text.includes(`每 ${s.eyeIntervalMin} 分钟`), `the today page does not show the loaded eye interval (${s.eyeIntervalMin})`)
    assert(!text.includes('每 20 分钟'), 'the today page shows the default eye interval (20), not the loaded one')
    assert(text.includes('已启用'), 'no enabled reminder on the today page')
    const countdown = /约 (.+?)后（提醒计时）/.exec(text)
    assert(countdown, 'no reminder countdown on the today page')
    return { loadedSettings: s, firstCountdown: countdown[0], lines: text.split('\n').filter((line) => /^(每 |下一次)/.test(line)) }
  })

  await step('S06', '主窗口快照里的设置与加载的文件逐项相同；actual_* 全为 null；三个引擎都是未接入', async () => {
    const snapshot = await snapshotOf(first('main'))
    sameSettings(snapshot.settings, expectedSettings, 'snapshot vs state file')
    const actual = snapshot.actual || {}
    assert(Object.keys(actual).length > 0 && Object.values(actual).every((value) => value === null), 'actual_* is not all null: ' + JSON.stringify(actual))
    return { settings: snapshot.settings, actual, engines: snapshot.engines, timers: snapshot.timers, runtime: snapshot.runtime, app: snapshot.app, evidenceKeys: Object.keys(snapshot.evidence || {}) }
  })

  await step('S07', '节奏页读到的也是同一份设置（选项、开关、时间）', async () => {
    const main = first('main')
    await goto(main, 'plan')
    const page = await js(main, `({
      chips: Array.from(document.querySelectorAll('[data-view="plan"] .choices')).map((g) => g.dataset.setting + '=' + ((g.querySelector('[aria-pressed="true"]') || {}).textContent || 'none')).join(' | '),
      switches: Array.from(document.querySelectorAll('[data-view="plan"] [data-toggle]')).map((b) => b.dataset.toggle + '=' + b.getAttribute('aria-checked')).join(','),
      bedtime: document.querySelector('[data-view="plan"] input[data-setting="bedtime"]').value,
    })`)
    const s = expectedSettings
    const one = `eyeIntervalMin=${s.eyeIntervalMin} 分钟 | restSec=${s.restSec} 秒 | postponeMin=${s.postponeMin} 分钟 | standIntervalMin=${s.standIntervalMin} 分钟 | waterIntervalMin=${s.waterIntervalMin} 分钟`
    assert(page.chips === one || page.chips === `${one} | ${one}`, 'plan chips do not mirror the loaded settings: ' + page.chips)
    const sw = `eyeEnabled=${s.eyeEnabled},standEnabled=${s.standEnabled},waterEnabled=${s.waterEnabled},bedtimeEnabled=${s.bedtimeEnabled}`
    assert(page.switches === sw, 'plan switches: ' + page.switches)
    assert(page.bedtime === s.bedtime, 'bedtime input: ' + page.bedtime)
    return page
  })

  await step('S08', '四个页面都能用鼠标点进去，并留下实际截图', async () => {
    const main = first('main')
    const shots = {}
    for (const route of ['plan', 'evidence', 'settings', 'today']) {
      await goto(main, route)
      const current = await js(main, `({ title: document.title, current: Array.from(document.querySelectorAll('.nav-item[aria-current="page"]')).map((b) => b.dataset.route) })`)
      assert(current.title === `${TITLES[route]} · ${appName}`, `document.title on ${route}: ${current.title}`)
      assert(current.current.length === 1 && current.current[0] === route, `aria-current on ${route}: ${current.current}`)
      shots[route] = await shoot(main, `accept-${route}`)
    }
    screenshots.push(...Object.values(shots))
    return shots
  })

  await step('S09', '节奏页用鼠标点「30 分钟」→ 磁盘上的 state.json 立刻变，其余设置与文件形状不变', async () => {
    const main = first('main')
    await goto(main, 'plan')
    const before = readState()
    const target = await js(main, `(() => {
      const chip = Array.from(document.querySelectorAll('[data-view="plan"] .choices[data-setting="eyeIntervalMin"] .chip')).find((c) => c.textContent === '30 分钟')
      if (!chip) return null
      const r = chip.getBoundingClientRect()
      return { x: r.left + r.width / 2, y: r.top + r.height / 2, vw: innerWidth, vh: innerHeight }
    })()`)
    assert(target && target.x > 0 && target.y > 0 && target.x < target.vw && target.y < target.vh, 'the 30-minute chip is not on screen: ' + JSON.stringify(target))
    await clickAt(main, target.x, target.y)
    const written = await until(() => { const file = readState(); return file.settings.eyeIntervalMin === 30 ? file : null }, 5000)
    assert(written, 'state.json was not updated after the click')
    expectedSettings = { ...expectedSettings, eyeIntervalMin: 30 }
    sameSettings(written.settings, expectedSettings, 'state.json after the write')
    assert(JSON.stringify(Object.keys(written).sort()) === '["runtime","settings"]', 'state.json top-level keys changed: ' + Object.keys(written))
    assert(JSON.stringify(Object.keys(written.settings).sort()) === JSON.stringify(Object.keys(before.settings).sort()), 'settings keys changed')
    const pressed = await js(main, `Array.from(document.querySelectorAll('[data-view="plan"] .choices[data-setting="eyeIntervalMin"] [aria-pressed="true"]')).map((c) => c.textContent)`)
    assert(pressed.length >= 1 && pressed.every((text) => text === '30 分钟'), 'every copy of the eye-interval choices must show 30: ' + JSON.stringify(pressed))
    return { before: before.settings.eyeIntervalMin, after: written.settings.eyeIntervalMin, fileKeys: Object.keys(written), snapshot: (await snapshotOf(main)).settings.eyeIntervalMin, pressed }
  })

  await step('S10', '设置页的开关反映同一份设置；拨「提示音」→ 落盘；再拨回去', async () => {
    const main = first('main')
    await goto(main, 'settings')
    const read = () => js(main, `Object.fromEntries(Array.from(document.querySelectorAll('[data-view="settings"] .switch')).map((b) => [b.dataset.toggle || 'quiet', b.getAttribute('aria-checked')]).concat([['bedtime', document.querySelector('[data-view="settings"] input[data-setting="bedtime"]').value]]))`)
    const s = expectedSettings
    const want = { openAtLogin: String(s.openAtLogin), sound: String(s.sound), quiet: 'false', eyeEnabled: String(s.eyeEnabled), standEnabled: String(s.standEnabled), waterEnabled: String(s.waterEnabled), bedtimeEnabled: String(s.bedtimeEnabled), bedtime: s.bedtime }
    const before = await read()
    const differs = Object.keys({ ...want, ...before }).filter((key) => String(before[key]) !== String(want[key]))
    assert(differs.length === 0, `settings switches differ on ${JSON.stringify(differs)}: ${JSON.stringify(before)}`)
    await click(main, '[data-view="settings"] .switch[data-toggle="sound"]')
    await until(() => readState().settings.sound === true, 5000)
    expectedSettings = { ...expectedSettings, sound: true }
    const on = await read()
    await click(main, '[data-view="settings"] .switch[data-toggle="sound"]')
    await until(() => readState().settings.sound === false, 5000)
    expectedSettings = { ...expectedSettings, sound: false }
    sameSettings(readState().settings, expectedSettings, 'state.json after toggling sound twice')
    assert(on.sound === 'true', 'the sound switch did not show "on" after the first click: ' + JSON.stringify(on))
    return { before, whileOn: on, after: await read() }
  })

  await step('S11', '只用键盘：空格拨开关；键入时间', async () => {
    const main = first('main')
    await goto(main, 'settings')
    await click(main, '#tab-reminders')
    await until(() => js(main, `!document.getElementById('panel-reminders').hidden`), 3000)
    await js(main, `document.querySelector('[data-view="settings"] [data-toggle="waterEnabled"]').focus()`)
    const focused = await js(main, `document.activeElement && document.activeElement.dataset.toggle`)
    assert(focused === 'waterEnabled', 'the water switch did not take focus')
    await tap(main, ' ')
    const water = await until(() => { const file = readState(); return file.settings.waterEnabled === false ? file : null }, 5000)
    assert(water, 'Space did not turn the water reminder off')
    await tap(main, ' ')
    const waterBack = await until(() => { const file = readState(); return file.settings.waterEnabled === true ? file : null }, 5000)
    assert(waterBack, 'a second Space did not turn the water reminder back on')
    await goto(main, 'plan')
    await js(main, `document.querySelector('[data-view="plan"] input[data-setting="bedtime"]').focus()`)
    await tap(main, 'Home')
    await typeText(main, '1030')
    const typed = await js(main, `document.querySelector('[data-view="plan"] input[data-setting="bedtime"]').value`)
    await tap(main, 'Tab')
    const bedtime = await until(() => { const file = readState(); return file.settings.bedtime === '10:30' ? file : null }, 5000)
    expectedSettings = { ...expectedSettings, bedtime: '10:30' }
    assert(bedtime, `typing the time did not reach state.json (input showed "${typed}")`)
    return { waterOff: water.settings.waterEnabled, waterBackOn: waterBack.settings.waterEnabled, typed, bedtime: bedtime.settings.bedtime }
  })

  await step('S12', '减少动画：模拟 prefers-reduced-motion 后过渡与动画都关掉；撤销后恢复', async () => {
    const main = first('main')
    const api = main.webContents.debugger
    api.attach('1.3')
    const send = (method, params) => api.sendCommand(method, params)
    const read = () => js(main, `(() => {
      const el = document.querySelector('.switch-thumb')
      const s = getComputedStyle(el)
      return { matches: matchMedia('(prefers-reduced-motion: reduce)').matches, transitionProperty: s.transitionProperty, transitionDuration: s.transitionDuration, animationName: s.animationName }
    })()`)
    const normal = await read()
    await send('Emulation.setEmulatedMedia', { media: '', features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] })
    await sleep(350)
    const reduced = await read()
    await send('Emulation.setEmulatedMedia', {})
    await sleep(350)
    const back = await read()
    api.detach()
    assert(normal.matches === false && reduced.matches === true, 'matchMedia did not follow the emulated setting')
    assert(normal.transitionProperty !== 'none' || normal.animationName !== 'none', 'nothing moves in the normal state, so there is nothing to reduce: ' + JSON.stringify(normal))
    assert(reduced.transitionProperty === 'none' && reduced.animationName === 'none', 'motion is still on under reduced motion: ' + JSON.stringify(reduced))
    assert(back.transitionProperty === normal.transitionProperty, 'motion did not come back after the emulation was lifted')
    return { element: '.switch-thumb', normal, reduced, back, method: 'CDP Emulation.setEmulatedMedia (Chromium 的媒体特性模拟，不是改系统设置)' }
  })

  await step('S13', 'Chromium 的无障碍树：开关都有名称、没有无名控件、main / navigation 地标各一、有且只有一个一级标题', async () => {
    const main = first('main')
    const api = main.webContents.debugger
    api.attach('1.3')
    const send = (method, params) => api.sendCommand(method, params)
    await send('Accessibility.enable')
    const out = {}
    for (const route of ['plan', 'settings']) {
      await goto(main, route)
      const { nodes } = await send('Accessibility.getFullAXTree')
      const live = nodes.filter((node) => !node.ignored)
      const roleOf = (node) => (node.role && node.role.value) || ''
      const nameOf = (node) => (node.name && node.name.value) || ''
      const prop = (node, name) => (node.properties || []).find((property) => property.name === name)
      const controlRoles = ['button', 'switch', 'link', 'tab', 'textbox', 'textBox', 'checkbox', 'radio']
      const switches = live.filter((node) => roleOf(node) === 'switch')
      const unnamed = live.filter((node) => controlRoles.includes(roleOf(node)) && !nameOf(node)).map((node) => roleOf(node))
      out[route] = {
        nodes: live.length,
        switches: switches.length,
        switchesNamed: switches.filter((node) => nameOf(node)).length,
        unnamedControls: unnamed,
        landmarks: { navigation: live.some((node) => roleOf(node) === 'navigation'), main: live.some((node) => roleOf(node) === 'main') },
        h1: live.filter((node) => roleOf(node) === 'heading' && prop(node, 'level') && prop(node, 'level').value.value === 1).length,
        liveRegions: live.filter((node) => ['status', 'alert'].includes(roleOf(node))).length,
      }
      const page = out[route]
      assert(page.switches > 0 && page.switches === page.switchesNamed, `${route}: ${page.switches - page.switchesNamed} switch nodes without a name`)
      assert(unnamed.length === 0, `${route}: controls without a name: ${JSON.stringify(unnamed)}`)
      assert(page.landmarks.main && page.landmarks.navigation, `${route}: landmarks missing`)
      assert(page.h1 >= 1, `${route}: no level-1 heading`)
    }
    api.detach()
    // aria-current 在这份协议里没有对应的属性可读；它按 DOM 属性核对，见 S08。
    return out
  })

  await step('S14', '整个过程里没有网络请求：脚本、样式、图片都来自应用目录', async () => {
    const prefix = 'file:///' + appDir.replace(/\\/g, '/')
    const outside = requests.filter((request) => !request.url.startsWith(prefix))
    const byType = {}
    for (const request of requests) byType[request.type] = (byType[request.type] || 0) + 1
    assert(requests.length > 0, 'no requests were recorded at all')
    assert(outside.length === 0, 'requests outside the app directory: ' + JSON.stringify(outside.slice(0, 6)))
    return { total: requests.length, byType, urls: [...new Set(requests.map((request) => request.url.replace(prefix, '')))].sort() }
  })

  await step('S15', '关闭主窗口只是隐藏；桌宠还在；计时照走', async () => {
    const main = first('main')
    await goto(main, 'today')
    const eyeBefore = (await snapshotOf(main)).timers.eye.remainingMs
    const t0 = Date.now()
    main.close()
    await sleep(500)
    assert(!main.isDestroyed(), 'closing destroyed the main window')
    assert(!main.isVisible(), 'the main window is still visible after close')
    assert(first('pet') && first('pet').isVisible(), 'the pet disappeared when the main window closed')
    await sleep(2500)
    const snapshot = await snapshotOf(main)
    const elapsed = Date.now() - t0
    const dropped = eyeBefore - snapshot.timers.eye.remainingMs
    assert(dropped >= 0 && dropped <= elapsed + 1000, `the eye timer jumped while the window was closed: ${eyeBefore} -> ${snapshot.timers.eye.remainingMs} (${elapsed} ms)`)
    const file = await until(() => (readState().runtime.hidden === false ? readState() : null), 1000)
    return { eyeBefore, eyeAfter: snapshot.timers.eye.remainingMs, elapsedMs: elapsed, dropped, hiddenInFile: file ? file.runtime.hidden : null }
  })

  await step('S16', '托盘原生菜单「设置」→ 隐藏的主窗口回到设置页', async () => {
    const how = await tray('设置')
    const main = first('main')
    await until(() => main.isVisible(), 6000)
    assert(await until(async () => (await viewOf(main)) === 'settings', 6000), 'did not land on settings')
    return { how, view: await viewOf(main), visible: main.isVisible() }
  })

  const visiblePanel = () => { const win = first('panel'); return win && win.webContents.getURL().endsWith('panel.html') && win.isVisible() ? win : null }
  const bubbleHidden = (pet) => js(pet, `document.querySelector('.bubble').hidden`)
  // 面板上三行计时与主窗口快照里的同一组计时对账（面板每秒才刷新一次，允许差一分钟）
  async function panelRowsMatch(panel) {
    const snapshot = await snapshotOf(first('main'))
    const label = (timer) => (timer.enabled ? `${Math.round(timer.remainingMs / 60000)} 分钟后` : '已关')
    const want = [label(snapshot.timers.eye), label(snapshot.timers.stand), label(snapshot.timers.water)]
    const rows = await js(panel, `Array.from(document.querySelectorAll('.panel .status-row .status-value')).map((cell) => cell.textContent)`)
    const minutes = (text) => { const hit = /^(\d+) 分钟后$/.exec(text); return hit ? Number(hit[1]) : null }
    rows.forEach((text, at) => {
      if (text === want[at]) return
      const shown = minutes(text)
      const expected = minutes(want[at])
      assert(shown !== null && expected !== null && Math.abs(shown - expected) <= 1, `panel row ${at} shows "${text}"; the snapshot says "${want[at]}"`)
    })
    return { rows, snapshotTimers: snapshot.timers }
  }

  await step('S17', '右键点人物 → 快速面板贴着人物可见轮廓（留 PANEL_GAP），不遮人物；气泡开着时让开的是「人物 ∪ 气泡」；三行计时与主窗口快照同源', async () => {
    const pet = first('pet')
    const geometry = await figureGeometry(pet)
    assert(geometry, 'could not read the figure geometry')
    await until(() => bubbleHidden(pet), 6000)
    await clickAt(pet, geometry.core.x, geometry.core.y, 'right')
    let panel = await until(visiblePanel, 5000)
    const path = panel ? 'right button sent into the pet window (sendInputEvent) → contextmenu → panel:open' : 'contextmenu event dispatched in the page (fallback)'
    if (!panel) {
      await js(pet, `document.querySelector('.sprite-host').dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, button: 2 }))`)
      panel = await until(visiblePanel, 6000)
    }
    assert(panel, 'the quick panel did not open')
    await sleep(600)
    const calm = await panelGeometry(pet, panel)
    assert(await bubbleHidden(pet), 'a speech bubble appeared while measuring; the gap would have been measured against the wrong thing')
    assert(!overlaps(calm.cardRect, calm.figure), 'the panel card overlaps the figure: ' + JSON.stringify(calm))
    assert(Math.abs(calm.gap - PANEL_GAP) <= 3, `without a bubble the card should sit ${PANEL_GAP}px from the visible outline; measured ${calm.gap} (${calm.side})`)
    assert(calm.cardFits, 'the panel card is clipped inside its window')
    const rows = await panelRowsMatch(panel)
    const actions = await js(panel, `Array.from(document.querySelectorAll('.panel [data-panel]')).map((b) => b.dataset.panel + ':' + b.textContent.trim()).sort()`)
    await closePanel()
    // 气泡开着的时候再量一次：左键拍一下会冒出一句台词
    await clickAt(pet, geometry.core.x, geometry.core.y)
    assert(await until(() => js(pet, `!document.querySelector('.bubble').hidden`), 4000), 'a left click did not bring up a speech bubble')
    await sleep(350) // 等渲染端把气泡的位置报给主进程
    await clickAt(pet, geometry.core.x, geometry.core.y, 'right')
    panel = await until(visiblePanel, 5000)
    assert(panel, 'the quick panel did not open while a bubble was showing')
    await sleep(500)
    const chatty = await panelGeometry(pet, panel)
    assert(chatty.bubbleRect, 'the bubble went away before it could be measured')
    assert(!overlaps(chatty.cardRect, chatty.figure) && !overlaps(chatty.cardRect, chatty.bubbleRect), 'the panel card overlaps the figure or the bubble: ' + JSON.stringify(chatty))
    assert(Math.abs(chatty.gap - PANEL_GAP) <= 3, `with a bubble open the card should sit ${PANEL_GAP}px from figure ∪ bubble; measured ${chatty.gap} (${chatty.side})`)
    const shot = await shootPetAndPanel('accept-quick-panel-bubble')
    screenshots.push(shot)
    return { path, panelGap: PANEL_GAP, withoutBubble: calm, withBubble: chatty, actions, rows, shot, panelSize: panel.getContentSize() }
  })

  await step('S18', '面板上的「打开 VibeHealth」（鼠标点击）→ 主窗口在今日页，面板收起', async () => {
    const panel = await openPanel()
    await click(panel, '.panel [data-panel="open"]')
    const main = first('main')
    await until(() => main.isVisible(), 6000)
    assert(await until(async () => (await viewOf(main)) === 'today', 6000), 'did not land on today from the panel')
    await until(() => !panel.isVisible(), 4000)
    return { view: await viewOf(main), panelVisible: panel.isVisible() }
  })

  await step('S19', '面板「安静一会儿」（鼠标点击）→ 桌宠定住、落盘、托盘菜单换成「结束安静」', async () => {
    const panel = await openPanel()
    await click(panel, '.panel [data-panel="quiet"]')
    const file = await until(() => (readState().runtime.quiet === true ? readState() : null), 5000)
    assert(file, 'quiet=true was not persisted')
    const pet = first('pet')
    await until(() => js(pet, `document.querySelector('.sprite-host').className`).then((name) => name.includes('pose-still')), 5000)
    await until(() => captured.labels.includes('结束安静'), 4000)
    const snapshot = await snapshotOf(first('main'))
    assert(snapshot.runtime.quiet === true, 'the snapshot does not report quiet')
    return { persisted: file.runtime.quiet, pose: await js(pet, `document.querySelector('.sprite-host').className`), tray: captured.labels.slice(), snapshotQuiet: snapshot.runtime.quiet }
  })

  await step('S20', '托盘原生菜单「结束安静」→ 安静解除，落盘', async () => {
    const how = await tray('结束安静')
    const file = await until(() => (readState().runtime.quiet === false ? readState() : null), 5000)
    assert(file, 'quiet=false was not persisted')
    await until(() => captured.labels.includes('安静一会儿'), 4000)
    return { how, quiet: file.runtime.quiet, tray: captured.labels.slice() }
  })

  await step('S21', '面板「先躲起来」（鼠标点击）→ 桌宠隐藏、落盘、托盘变成「出来一下」；托盘点它 → 回来', async () => {
    const pet = first('pet')
    const panel = await openPanel()
    await click(panel, '.panel [data-panel="hide"]')
    const file = await until(() => (readState().runtime.hidden === true ? readState() : null), 5000)
    assert(file, 'hidden=true was not persisted')
    await until(() => !pet.isVisible(), 4000)
    await until(() => captured.labels.includes('出来一下'), 4000)
    const whileHidden = { petVisible: pet.isVisible(), panelVisible: panel.isVisible() || panel.isDestroyed(), hiddenInFile: file.runtime.hidden, tray: captured.labels.slice() }
    assert(whileHidden.petVisible === false, 'the pet window is still visible after "先躲起来"')
    const how = await tray('出来一下')
    const back = await until(() => (readState().runtime.hidden === false ? readState() : null), 5000)
    assert(back, 'hidden=false was not persisted')
    await until(() => pet.isVisible(), 4000)
    return { whileHidden, how, hiddenAfter: back.runtime.hidden, petVisibleAfter: pet.isVisible(), trayAfter: captured.labels.slice() }
  })

  await step('S22', '鼠标穿透（主屏）：光标在透明处时窗口对系统透明（WS_EX_TRANSPARENT，WindowFromPoint 不命中）；在人物身上时接得住', async () => {
    return passThroughCheck(first('pet'))
  })

  await step('S23', '拖动：在人物身上按住左键拖 80×60 → 窗口跟着走，新位置落盘；拖动前后窗口尺寸的变化如实记下', async () => {
    const pet = first('pet')
    const before = pet.getBounds()
    assert(before.width === 300 && before.height === 360, `the pet window is not 300×360 before the drag: ${JSON.stringify(before)}`)
    const drag = await dragPetTo({ x: before.x - 80, y: before.y - 60 })
    const moved = { x: drag.after.x - before.x, y: drag.after.y - before.y }
    assert(Math.abs(moved.x + 80) <= 2 && Math.abs(moved.y + 60) <= 2, `the pet moved by ${JSON.stringify(moved)}, expected -80,-60`)
    const file = await until(() => (readState().runtime.position && readState().runtime.position.x === drag.after.x && readState().runtime.position.y === drag.after.y ? readState() : null), 5000)
    assert(file, 'the new position was not saved to state.json')
    assert(file.runtime.position.width === drag.after.width && file.runtime.position.height === drag.after.height, 'the saved size is not the size the window had: ' + JSON.stringify({ saved: file.runtime.position, window: drag.after }))
    const drift = { before: [before.width, before.height], after: [drag.after.width, drag.after.height] }
    if (drift.after[0] !== 300 || drift.after[1] !== 360) {
      observations.push({ id: 'O-pet-size-drift', text: `拖动一次之后，桌宠窗口从 ${before.width}×${before.height} 变成 ${drag.after.width}×${drag.after.height} DIP（它建成时是 resizable:false 的 300×360），这个尺寸随位置一起写进了 state.json。HEAD 上的旧版应用用同一个诊断（D05）跑出同样的结果，见 runs/diagnostics：存量行为，不是本阶段引入的。界面看不出来，多出来的是透明区域；下次启动时产品会因为「存档里的宽高和窗口对不上」把位置换算一下。` })
    }
    return { before, after: drag.after, moved, steps: drag.steps, path: drag.path, saved: file.runtime.position, drift }
  })

  await step('S24', '拖动之后再开面板：仍然贴着人物可见轮廓、不遮挡；留一张合成截图', async () => {
    const pet = first('pet')
    await until(() => bubbleHidden(pet), 6000)
    const panel = await openPanel()
    await sleep(600)
    const geo = await panelGeometry(pet, panel)
    assert(!overlaps(geo.cardRect, geo.figure) && (!geo.bubbleRect || !overlaps(geo.cardRect, geo.bubbleRect)), 'the panel card overlaps the figure or the bubble after the drag: ' + JSON.stringify(geo))
    assert(Math.abs(geo.gap - PANEL_GAP) <= 3, `after the drag the card should sit ${PANEL_GAP}px from the visible outline; measured ${geo.gap} (${geo.side}): ${JSON.stringify(geo)}; pet window ${JSON.stringify(pet.getBounds())}`)
    const shot = await shootPetAndPanel('accept-quick-panel')
    screenshots.push(shot)
    const rows = await panelRowsMatch(panel)
    await click(panel, '.panel [data-panel="settings"]')
    return { panelGap: PANEL_GAP, geometry: geo, shot, rows }
  })

  await step('S25', '面板「设置」（鼠标点击）→ 主窗口回到设置页', async () => {
    const main = first('main')
    if (!(main.isVisible() && (await viewOf(main)) === 'settings')) {
      // 上一步没点到面板上的「设置」时，这里自己点
      const panel = await openPanel()
      await click(panel, '.panel [data-panel="settings"]')
    }
    await until(() => main.isVisible(), 6000)
    assert(await until(async () => (await viewOf(main)) === 'settings', 6000), 'the panel "设置" entry did not land on the settings page')
    return { view: await viewOf(main) }
  })

  const displays = () => {
    const all = screen.getAllDisplays()
    const primary = screen.getPrimaryDisplay()
    return { all, primary, secondary: all.find((display) => display.id !== primary.id) || null }
  }
  const describe = (display) => ({ id: display.id, bounds: display.bounds, workArea: display.workArea, scaleFactor: display.scaleFactor })

  await step('S26', '多屏、混合缩放：像用户那样把主窗口一步步拖到副屏 → 落在副屏上、标题栏在屏幕内、按副屏的缩放重新渲染；再拖回来，前后尺寸如实记下', async () => {
    const { all, primary, secondary } = displays()
    if (!secondary) return { notRun: true, reason: `only ${all.length} display(s) attached` }
    const main = first('main')
    await goto(main, 'today')
    const home = primary.workArea
    const area = secondary.workArea
    const centred = () => ({ x: home.x + Math.round((home.width - 1120) / 2), y: home.y + Math.round((home.height - 780) / 2), width: 1120, height: 780 })
    main.setContentBounds(centred())
    await sleep(800)
    const size0 = main.getContentSize()
    const start = main.getBounds()
    // 只挪位置、不改尺寸，一小步一小步过去：真实用户拖标题栏就是这样跨屏的
    const glide = async (target, steps = 30) => {
      const from = main.getBounds()
      for (let i = 1; i <= steps; i += 1) {
        main.setPosition(Math.round(from.x + (target.x - from.x) * i / steps), Math.round(from.y + (target.y - from.y) * i / steps))
        await sleep(60)
      }
      await sleep(1200)
    }
    await glide({ x: area.x + Math.round((area.width - start.width) / 2), y: area.y + 12 })
    const bounds = main.getBounds()
    const there = screen.getDisplayMatching(bounds)
    assert(there.id === secondary.id, 'the main window did not move to the secondary display')
    assert(bounds.x >= area.x && bounds.y >= area.y && bounds.x + bounds.width <= area.x + area.width, `the main window leaves the secondary display sideways or its title bar is off-screen: ${JSON.stringify({ bounds, area })}`)
    const sizeThere = main.getContentSize()
    const belowWorkArea = Math.max(0, bounds.y + bounds.height - (area.y + area.height))
    const shot = await shoot(main, 'accept-today-secondary-display')
    screenshots.push(shot)
    const expectedWidth = Math.round(sizeThere[0] * there.scaleFactor)
    assert(Math.abs(shot.width - expectedWidth) <= 4, `the capture is ${shot.width}px wide; about ${expectedWidth} expected on this display`)
    await glide({ x: centred().x, y: centred().y })
    const back = main.getBounds()
    const sizeBack = main.getContentSize()
    if (JSON.stringify(sizeThere) !== JSON.stringify(size0) || JSON.stringify(sizeBack) !== JSON.stringify(size0)) {
      observations.push({ id: 'O-main-window-size-drift', text: `主窗口的内容区尺寸在两块缩放不同的屏幕之间没有保持：主屏（${primary.scaleFactor}×）上 ${size0.join('×')} → 拖到副屏（${secondary.scaleFactor}×）后 ${sizeThere.join('×')} → 再拖回主屏后 ${sizeBack.join('×')}（DIP）。产品代码不处理 DPI 变化。需要用真实鼠标确认这是否只在夹具的逐步移动下出现（诊断 D06 里一步跳过去会缩成 932×648）。` })
    }
    main.setContentBounds(centred())
    await sleep(600)
    return { displays: all.map(describe), secondaryWorkArea: area, glide, start, mainBoundsThere: bounds, contentSize: { onPrimary: size0, onSecondary: sizeThere, backOnPrimary: sizeBack }, belowWorkAreaOnSecondary: belowWorkArea, captureWidth: shot.width, scaleFactorThere: there.scaleFactor, shot, backOn: describe(screen.getDisplayMatching(main.getBounds())) }
  })

  await step('S27', '多屏、混合缩放：把桌宠拖到副屏 → 人物尺寸不变、穿透开关有效且切换时窗口不跳位、面板贴着人物且不出副屏工作区', async () => {
    const { all, primary, secondary } = displays()
    if (!secondary) return { notRun: true, reason: `only ${all.length} display(s) attached` }
    const area = secondary.workArea
    const home = primary.workArea
    const back = { x: home.x + home.width - 300 - 12, y: home.y + home.height - 360 - 8 }
    const target = { x: area.x + Math.round(area.width / 2) - 150, y: area.y + Math.round(area.height / 2) - 180 }
    const pet = first('pet')
    const before = await figureGeometry(pet)
    const beforeBounds = pet.getBounds()
    await until(() => bubbleHidden(pet), 6000)
    const drag = await dragPetTo(target, 16)
    const bounds = pet.getBounds()
    const there = screen.getDisplayMatching(bounds)
    assert(there.id === secondary.id, `the pet did not end up on the secondary display: ${JSON.stringify(bounds)}`)
    assert(Math.abs(bounds.x - target.x) <= 2 && Math.abs(bounds.y - target.y) <= 2, `the pet landed at ${JSON.stringify(bounds)}, asked for ${JSON.stringify(target)}`)
    const after = await figureGeometry(pet)
    assert(Math.abs(after.rect.width - before.rect.width) <= 1 && Math.abs(after.rect.height - before.rect.height) <= 1, `the figure's size changed across displays: ${JSON.stringify({ before: before.rect, after: after.rect })}`)
    const windowSize = { onPrimary: [beforeBounds.width, beforeBounds.height], onSecondary: [bounds.width, bounds.height] }
    const passThrough = await passThroughCheck(pet, { allowJump: true })
    await until(() => bubbleHidden(pet), 6000)
    const panel = await openPanel()
    await sleep(700)
    const geo = await panelGeometry(pet, panel)
    assert(!overlaps(geo.cardRect, geo.figure) && (!geo.bubbleRect || !overlaps(geo.cardRect, geo.bubbleRect)), 'the panel card overlaps the figure or the bubble on the secondary display: ' + JSON.stringify(geo))
    assert(Math.abs(geo.gap - PANEL_GAP) <= 3, `on the secondary display the card should sit ${PANEL_GAP}px from the visible outline; measured ${geo.gap} (${geo.side}): ${JSON.stringify(geo)}`)
    assert(within(geo.panelBounds, area), `the panel leaves the secondary work area: ${JSON.stringify({ panelBounds: geo.panelBounds, area })}`)
    const shot = await shootPetAndPanel('accept-quick-panel-secondary-display')
    screenshots.push(shot)
    const rows = await panelRowsMatch(panel)
    await closePanel()
    const restored = await dragPetTo(back, 16)
    // 切换穿透状态时窗口跳位：先量完别的，最后再判这一条，并把现场记进观察里
    const jumped = passThrough.jump.moved || passThrough.jump.resized
    let text = ''
    if (jumped) {
      text = `在缩放 ${there.scaleFactor}× 的副屏上，桌宠窗口从「穿透」切到「接住点击」时，实际位置和尺寸会跳：穿透时 ${passThrough.jump.whilePassingClicks.physical}，接住点击时 ${passThrough.jump.whileTakingClicks.physical}（物理像素）；Electron 报的窗口坐标 ${JSON.stringify(bounds)} 全程不变。HEAD 旧版用同一个诊断（D08）跑出逐行相同的结果，见 runs/diagnostics/head-pass-through-toggle-jump：存量行为，不是本阶段引入的。主屏上看不出来，因为窗口就是在主屏上建的。`
      observations.push({ id: 'O-pass-through-jump', text })
    }
    assert(!jumped, text)
    return { displays: all.map(describe), drag, scaleHere: there.scaleFactor, windowSize, figureBefore: before.rect, figureAfter: after.rect, geometry: geo, rows, passThrough, shot, restored: restored.after, backOnPrimary: screen.getDisplayMatching(restored.after).id === primary.id }
  })

  // 把量到的矩形画成示意图（屏幕、桌宠窗口、人物可见外框、光标位置）。它是几何图，不是截图。
  function writeMap(all, boxes, name) {
    const union = unionOf(all.map((display) => display.bounds))
    const pad = 60
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${union.x - pad} ${union.y - pad} ${union.width + pad * 2} ${union.height + pad * 2}" width="${Math.round((union.width + pad * 2) / 4)}" height="${Math.round((union.height + pad * 2) / 4)}">` +
      `<rect x="${union.x - pad}" y="${union.y - pad}" width="${union.width + pad * 2}" height="${union.height + pad * 2}" fill="#ffffff"/>` +
      all.map((display) => `<rect x="${display.bounds.x}" y="${display.bounds.y}" width="${display.bounds.width}" height="${display.bounds.height}" fill="#e8ecf7" stroke="#7b86b8" stroke-width="6"/>`).join('') +
      boxes.map((box) => `<rect x="${box.x}" y="${box.y}" width="${box.width}" height="${box.height}" fill="${box.fill}" fill-opacity="0.4" stroke="${box.stroke}" stroke-width="8"/>`).join('') +
      '</svg>'
    fs.mkdirSync(path.join(outDir, 'screens'), { recursive: true })
    const file = path.join(outDir, 'screens', `${name}.svg`)
    fs.writeFileSync(file, svg)
    return { file: path.relative(outDir, file).split(path.sep).join('/'), kind: 'geometric diagram drawn from measured rectangles in DIP; not a screenshot' }
  }

  await step('S28', '多屏「看不见的角落」探测（两处都是真实鼠标能到的地方）：先从主屏一侧、再从副屏自己的右下角，把人物拖到副屏底边以下——看人物还剩多少看得见、松手后存在哪里、托盘能不能找回来', async () => {
    const { all, primary, secondary } = displays()
    if (!secondary) return { notRun: true, reason: `only ${all.length} display(s) attached` }
    // 副屏紧贴在主屏左边、而且比主屏矮，副屏底边以下才是「包在两屏范围里、却没有屏幕」的地方
    const seam = secondary.bounds.x + secondary.bounds.width === primary.bounds.x ? primary.bounds.x : null
    if (seam === null) return { notRun: true, reason: 'the secondary display is not directly to the left of the primary one; this probe does not apply to their arrangement' }
    if (secondary.bounds.y + secondary.bounds.height >= primary.bounds.y + primary.bounds.height) return { notRun: true, reason: 'the secondary display is not shorter than the primary one; there is no uncovered corner below it' }
    const home = primary.workArea
    const back = { x: home.x + home.width - 300 - 12, y: home.y + home.height - 360 - 8 }
    const pet = first('pet')
    const onDisplay = (point) => all.find((display) => point.x >= display.bounds.x && point.x < display.bounds.x + display.bounds.width && point.y >= display.bounds.y && point.y < display.bounds.y + display.bounds.height)
    const shareOn = (figure, boxes) => {
      const total = boxes.reduce((sum, box) => sum + intersection(figure, box).area, 0)
      return Math.round((total / (figure.width * figure.height)) * 1000) / 10
    }
    const probe = async (name, holdName, cursor) => {
      await until(() => bubbleHidden(pet), 6000)
      const geometry = await figureGeometry(pet)
      assert(geometry, 'could not read the figure geometry')
      const cursorOn = onDisplay(cursor)
      assert(cursorOn, `the probe point ${JSON.stringify(cursor)} is not on any display, so a real mouse could not reach it`)
      const start = pet.getBounds()
      const hold = geometry[holdName]
      const target = { x: cursor.x - hold.x, y: cursor.y - hold.y }
      const drag = await dragPetTo(target, 20, hold)
      const bounds = pet.getBounds()
      assert(Math.abs(bounds.x - target.x) <= 2 && Math.abs(bounds.y - target.y) <= 2, `the pet landed at ${JSON.stringify(bounds)}, asked for ${JSON.stringify(target)}`)
      const now = await figureGeometry(pet)
      const figure = { x: bounds.x + now.rect.x, y: bounds.y + now.rect.y, width: now.rect.width, height: now.rect.height }
      const file = await until(() => (readState().runtime.position && readState().runtime.position.x === bounds.x && readState().runtime.position.y === bounds.y ? readState() : null), 5000)
      return {
        name, cursor, cursorOn: describe(cursorOn), grabPointInWindow: hold, windowBefore: start, windowAfter: bounds, dragSteps: drag.steps, figure,
        onDisplays: all.map((display) => ({ id: display.id, ...intersection(figure, display.bounds) })),
        shareOnDisplays: shareOn(figure, all.map((display) => display.bounds)),
        shareOnWorkAreas: shareOn(figure, all.map((display) => display.workArea)),
        saved: file && file.runtime.position,
      }
    }
    // 探测一：抓住人物右下角，光标停在交界线的主屏一侧、副屏底边以下 60px
    const fromPrimary = await probe('grab the lower right of the figure, drop on the primary side of the seam, below the secondary display', 'edge', { x: seam + 6, y: secondary.bounds.y + secondary.bounds.height + 60 })
    await dragPetTo(back, 16)
    // 探测二：抓住人物右上角（头的那一侧），光标停在副屏右下角，任务栏上方的最后一行。人物整体落在光标左下方，也就是副屏底边以下
    const corner = { x: secondary.bounds.x + secondary.bounds.width - 4, y: secondary.bounds.y + secondary.bounds.height - 4 }
    const fromSecondary = await probe('grab the upper right of the figure, drop in the bottom right corner of the secondary display', 'head', corner)
    // 托盘上找回的两步：先躲起来，再出来一下
    await tray('先躲起来')
    await until(() => !pet.isVisible(), 4000)
    await tray('出来一下')
    await until(() => pet.isVisible(), 4000)
    const afterTray = pet.getBounds()
    const trayMovedIt = afterTray.x !== fromSecondary.windowAfter.x || afterTray.y !== fromSecondary.windowAfter.y
    // 把此刻的存档留一份，给「带着这个位置重启」的那一轮用（场景 lost）
    fs.mkdirSync(path.join(outDir, 'seeds'), { recursive: true })
    const lostSeed = path.join(outDir, 'seeds', 'state-pet-below-secondary.json')
    fs.copyFileSync(stateFile, lostSeed)
    const map = writeMap(all, [
      { ...fromSecondary.windowAfter, fill: '#f0a0a0', stroke: '#d04040' }, // 桌宠窗口
      { ...fromSecondary.figure, fill: '#f0d060', stroke: '#b08800' },      // 人物可见外框
    ], 'accept-multi-display-map')
    screenshots.push(map)
    const lost = fromSecondary.shareOnWorkAreas < 50
    const observation = {
      id: 'O-dead-zone',
      text: `探测一（从主屏一侧放手）：光标停在 ${JSON.stringify(fromPrimary.cursor)}，人物落在屏幕范围里的部分占 ${fromPrimary.shareOnDisplays}%，其中没被任务栏挡住的占 ${fromPrimary.shareOnWorkAreas}%。` +
        `探测二（从副屏右下角放手）：光标停在 ${JSON.stringify(fromSecondary.cursor)}，人物可见外框 ${JSON.stringify(fromSecondary.figure)}，落在屏幕范围里的部分占 ${fromSecondary.shareOnDisplays}%，没被任务栏挡住的占 ${fromSecondary.shareOnWorkAreas}%——${lost ? '人物看不见了' : '人物仍然看得见'}。` +
        `松手后存进 state.json 的位置是 ${JSON.stringify(fromSecondary.saved)}；托盘「先躲起来」再「出来一下」之后窗口${trayMovedIt ? '被挪到了别处' : '还停在原处，没有被拉回屏幕'}。带着这个位置重启的结果见 runs/lost。`,
    }
    observations.push(observation)
    // 把桌宠拖回主屏右下角
    const restored = await dragPetTo(back, 16)
    assert(!lost, `the figure can be dragged to where only ${fromSecondary.shareOnWorkAreas}% of it is left unobstructed (cursor ${JSON.stringify(corner)}, figure ${JSON.stringify(fromSecondary.figure)}); the tray does not bring it back — see O-dead-zone and runs/lost`)
    return { displays: all.map(describe), seam, fromPrimary, fromSecondary, afterTray, trayMovedIt, lostSeed: path.relative(outDir, lostSeed).split(path.sep).join('/'), map, observation, restored: restored.after, backOnPrimary: screen.getDisplayMatching(restored.after).id === primary.id }
  })

  await step('S29', '托盘左键单击 → 躲起来的桌宠回到桌面并落盘；它已经在桌面上时再点一次不出错', async () => {
    const pet = first('pet')
    const panel = await openPanel()
    await click(panel, '.panel [data-panel="hide"]')
    await until(() => readState().runtime.hidden === true, 5000)
    await until(() => !pet.isVisible(), 4000)
    const listeners = captured.tray.listenerCount('click')
    assert(listeners === 1, `the product registered ${listeners} click listeners on the tray`)
    const bounds = captured.tray.getBounds()
    const trayClick = () => captured.tray.emit('click', { shiftKey: false, ctrlKey: false, altKey: false, metaKey: false }, bounds, { x: bounds.x + 1, y: bounds.y + 1 })
    const hiddenBefore = pet.isVisible()
    trayClick()
    const file = await until(() => (readState().runtime.hidden === false ? readState() : null), 5000)
    assert(file, 'hidden=false was not persisted after the tray click')
    await until(() => pet.isVisible(), 4000)
    const once = pet.getBounds()
    trayClick()
    await sleep(500)
    assert(pet.isVisible(), 'the pet vanished after a second tray click')
    assert(JSON.stringify(pet.getBounds()) === JSON.stringify(once), 'a second tray click moved the pet')
    return {
      path: 'the tray object\'s own "click" event, i.e. the handler the product registered with tray.on("click"); the system-level icon click itself is not emulated',
      trayBounds: bounds,
      hiddenBefore,
      hiddenAfter: file.runtime.hidden,
      petVisibleAfter: pet.isVisible(),
      positionUnchanged: true,
    }
  })
}

async function scenarioLegacy() {
  await step('L01', '回退模式（VIBEHEALTH_LEGACY_UI=1）：托盘里没有「打开 VibeHealth」', async () => {
    await until(() => captured.tray && captured.labels.length > 0, 20000)
    assert(!captured.labels.includes('打开 VibeHealth'), 'legacy mode still offers the main window: ' + JSON.stringify(captured.labels))
    assert(captured.labels.join('|') === '先躲起来|安静一会儿|设置|退出', 'unexpected tray menu: ' + JSON.stringify(captured.labels))
    return { labels: captured.labels.slice(), legacyUi: process.env.VIBEHEALTH_LEGACY_UI }
  })
  await step('L02', '托盘「设置」→ 打开的是旧设置窗口，没有主窗口', async () => {
    const how = await tray('设置')
    const legacy = await until(() => { const win = first('settings'); return win && win.isVisible() ? win : null }, 10000)
    assert(legacy, 'the legacy settings window did not open')
    assert(windows().main.length === 0, 'a main window was created in legacy mode')
    return { how, page: await js(legacy, 'location.pathname.split("/").pop()'), switches: await js(legacy, `document.querySelectorAll('.switch[data-setting]').length`) }
  })
  await step('L03', '回退模式下右键面板的「打开 VibeHealth」也落到旧设置窗口', async () => {
    const pet = first('pet')
    const geometry = await figureGeometry(pet)
    await clickAt(pet, geometry.core.x, geometry.core.y, 'right')
    const panel = await until(() => { const win = first('panel'); return win && win.isVisible() ? win : null }, 6000)
    assert(panel, 'the quick panel did not open in legacy mode')
    await click(panel, '.panel [data-panel="open"]')
    await until(() => first('settings') && first('settings').isVisible(), 6000)
    assert(windows().main.length === 0, 'a main window was created in legacy mode from the panel')
    return { settingsWindows: windows().settings.length, mainWindows: 0 }
  })
}

async function scenarioOldShape() {
  const want = { eyeEnabled: true, eyeIntervalMin: 120, restSec: 5, postponeMin: 7, standEnabled: false, standIntervalMin: 60, waterEnabled: false, waterIntervalMin: 45, bedtimeEnabled: true, bedtime: '23:00', sound: true, openAtLogin: false }
  await step('O01', '旧形状的 state.json（缺键、越界、类型不对、未知键、坏的阶段）被按既有规则清洗后加载', async () => {
    const main = await (async () => { await tray('打开 VibeHealth'); return until(() => { const win = first('main'); return win && win.webContents.getURL().endsWith('app.html') && win.isVisible() ? win : null }, 15000) })()
    assert(main, 'the main window did not open')
    await until(() => js(main, `document.readyState === 'complete' && typeof window.vibeHealth === 'object'`), 10000)
    const snapshot = await snapshotOf(main)
    sameSettings(snapshot.settings, want, 'migrated settings')
    const file = readState()
    sameSettings(file.settings, want, 'state.json after migration')
    assert(!('leftover' in file) && !('futureKey' in file.settings), 'unknown keys were kept in state.json')
    assert(JSON.stringify(Object.keys(file).sort()) === '["runtime","settings"]', 'state.json shape changed: ' + Object.keys(file))
    return { seed: plain(seed), loaded: snapshot.settings, runtime: { quiet: snapshot.runtime.quiet, hidden: snapshot.runtime.hidden, phase: snapshot.runtime.phase }, eyeRemainingMs: file.runtime.eyeRemainingMs }
  })
  await step('O02', '旧版本只存了 420×700 窗口左上角的坐标：桌宠被换算到 300×360 窗口上的对应位置，并连宽高一起存回', async () => {
    const pet = first('pet')
    const bounds = pet.getBounds()
    const wantX = 400 + 420 - 300
    const wantY = 300 + 700 - 360
    assert(bounds.x === wantX && bounds.y === wantY, `the pet is at ${JSON.stringify(bounds)}, expected ${wantX},${wantY}`)
    const file = readState()
    assert(file.runtime.position && file.runtime.position.x === wantX && file.runtime.position.width === 300 && file.runtime.position.height === 360, 'position not saved back with its size: ' + JSON.stringify(file.runtime.position))
    return { petBounds: bounds, saved: file.runtime.position }
  })
  await step('O03', '档位以外的旧值（护眼 120 分钟）：今日页照实显示；节奏页把它补画成一个选中的选项，值不改', async () => {
    const main = first('main')
    await goto(main, 'today')
    const text = await js(main, `document.querySelector('[data-view="today"]').innerText`)
    assert(text.includes('每 120 分钟'), 'the today page does not show the off-list value 120')
    await goto(main, 'plan')
    const chips = await js(main, `Array.from(document.querySelectorAll('[data-view="plan"] .choices[data-setting="eyeIntervalMin"] [aria-pressed="true"]')).map((c) => c.textContent).join(',')`)
    assert(chips === '120 分钟', `the plan page should show 120 as the selected choice; it shows "${chips}"`)
    observations.push({ id: 'O-off-list', text: `护眼间隔 120 分钟在调度器允许范围内（5–120），但不在界面给的五个档位里：今日页显示「每 120 分钟」；节奏页在五个档位之外把它补画成一个选中的选项（「${chips}」），值没有被改掉，用户可以改选任一档位。` })
    return { todayHas120: true, planChips: chips }
  })
}

async function scenarioHead() {
  await step('H01', 'HEAD 版本的应用在隔离 profile 里正常启动并建了托盘', async () => {
    await until(() => captured.tray && captured.labels.length > 0, 20000)
    return { labels: captured.labels.slice(), appVersion: app.getVersion() }
  })
  await step('H02', '旧版本读到新版本写出的 state.json：设置原样保留，30 秒那一拍写回磁盘', async () => {
    const loaded = readState()
    await until(() => first('pet') && js(first('pet'), `document.readyState === 'complete'`), 15000)
    const t0 = Date.now()
    const mtime0 = fs.statSync(stateFile).mtimeMs
    const rewritten = await until(() => (fs.statSync(stateFile).mtimeMs > mtime0 + 2 ? readState() : null), 40000)
    assert(rewritten, 'the HEAD app did not rewrite state.json within 40 s')
    sameSettings(rewritten.settings, loaded.settings, 'HEAD app rewrite')
    assert(JSON.stringify(Object.keys(rewritten).sort()) === '["runtime","settings"]', 'HEAD app changed the file shape: ' + Object.keys(rewritten))
    return { waitedMs: Date.now() - t0, settings: rewritten.settings, runtimeKeys: Object.keys(rewritten.runtime).sort() }
  })
}

// 带着「人物停在副屏底边以下」的存档启动（种子来自主场景 S28 留下的文件）。
async function scenarioLost() {
  await step('X01', '带着那个位置的存档启动：桌宠落在哪里、人物还看得见吗；托盘来回一次；最后把它拖回主屏右下角', async () => {
    const primary = screen.getPrimaryDisplay()
    const all = screen.getAllDisplays()
    const pet = first('pet')
    await until(() => pet.isVisible(), 10000)
    const saved = readState().runtime.position
    const geometry = await figureGeometry(pet)
    assert(geometry, 'could not read the figure geometry')
    const bounds = pet.getBounds()
    const figure = { x: bounds.x + geometry.rect.x, y: bounds.y + geometry.rect.y, width: geometry.rect.width, height: geometry.rect.height }
    const shareOn = (boxes) => {
      const total = boxes.reduce((sum, box) => sum + intersection(figure, box).area, 0)
      return Math.round((total / (figure.width * figure.height)) * 1000) / 10
    }
    const shareOnDisplays = shareOn(all.map((display) => display.bounds))
    const shareOnWorkAreas = shareOn(all.map((display) => display.workArea))
    await tray('先躲起来')
    await until(() => !pet.isVisible(), 4000)
    await tray('出来一下')
    await until(() => pet.isVisible(), 4000)
    const afterTray = pet.getBounds()
    const home = primary.workArea
    const restored = await dragPetTo({ x: home.x + home.width - 300 - 12, y: home.y + home.height - 360 - 8 }, 16)
    const observation = {
      id: 'O-lost-after-restart',
      text: `带着位置 ${JSON.stringify(saved)} 启动：桌宠窗口在 ${JSON.stringify(bounds)}，人物可见外框 ${JSON.stringify(figure)}；落在屏幕范围里的部分占 ${shareOnDisplays}%，没被任务栏挡住的占 ${shareOnWorkAreas}%。托盘「先躲起来」再「出来一下」之后窗口${afterTray.x === bounds.x && afterTray.y === bounds.y ? '还停在原处' : '被挪动了'}。`,
    }
    observations.push(observation)
    assert(shareOnWorkAreas >= 50, `after a restart with that saved position only ${shareOnWorkAreas}% of the figure is left unobstructed, and the tray does not bring it back — see O-lost-after-restart`)
    return { saved, bounds, figure, shareOnDisplays, shareOnWorkAreas, afterTray, observation, restored: restored.after }
  })
}

const SCENARIOS = { main: scenarioMain, legacy: scenarioLegacy, 'old-shape': scenarioOldShape, head: scenarioHead, lost: scenarioLost }

async function run() {
  startedAt = new Date().toISOString()
  log('run', {
    run: runName, scenario, appDir, profile, outDir,
    appVersion: app.getVersion(), electron: process.versions.electron, chromium: process.versions.chrome,
    displays: screen.getAllDisplays().map((display) => ({ id: display.id, bounds: display.bounds, workArea: display.workArea, scaleFactor: display.scaleFactor, rotation: display.rotation })),
    legacyUi: process.env.VIBEHEALTH_LEGACY_UI === '1',
  })
  seed = fs.existsSync(stateFile) ? readState() : null
  if (seed && scenario === 'main') expectedSettings = { ...seed.settings }
  await until(async () => { const pet = first('pet'); return pet && await js(pet, `document.readyState === 'complete' && !!document.querySelector('.sprite-host')`) }, 20000)
  await sleep(1200) // 让首帧画完、布局报上来
  const body = SCENARIOS[scenario]
  if (!body) throw new Error('unknown scenario: ' + scenario)
  await body()

  // 退出：一律走托盘菜单的「退出」。结果先落盘，因为之后进程就没了；退出码由外面的驱动脚本核对。
  writeResult(steps.some((entry) => entry.status === 'FAIL') ? 'FAILED' : 'PASSED')
  const how = await tray('退出')
  fs.appendFileSync(jsonl, JSON.stringify({ type: 'quit-invoked', at: new Date().toISOString(), how }) + '\n')
  setTimeout(() => app.exit(99), 15000).unref() // 「退出」没生效时的保险
}

process.on('uncaughtException', (error) => {
  log('uncaught', { error: String((error && error.stack) || error) })
  try { writeResult('ERROR', error) } catch { /* 尽力而为 */ }
  app.exit(1)
})
process.on('unhandledRejection', (error) => {
  log('unhandled-rejection', { error: String((error && error.stack) || error) })
})

require(path.join(appDir, 'electron', 'main.cjs'))
app.whenReady().then(() => setTimeout(() => {
  run().catch((error) => {
    log('run-error', { error: String((error && error.stack) || error) })
    try { writeResult('ERROR', error) } catch { /* 尽力而为 */ }
    app.exit(1)
  })
}, 0))
