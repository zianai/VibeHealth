const stage = document.querySelector('.stage')
const host = document.querySelector('.sprite-host')
const bubble = document.querySelector('.bubble')
const bubbleText = document.querySelector('.bubble-text')
const countdown = document.querySelector('.countdown')
const actions = document.querySelector('.actions')

host.insertAdjacentHTML('afterbegin', window.spriteMarkup('pet'))
const sprite = host.querySelector('.sprite')

let state = null
let dragging = false
let pendingTap = false
let press = 0
let dragOffX = 0
let dragOffY = 0
let dragMoved = false
let downX = 0
let downY = 0
let heard = ''
let hopUntil = 0
let ambientPose = null
let ambientUntil = 0
let clickUntil = 0
let clickText = ''
let audioCtx = null

function cue(next) {
  return `${next.runtime.phase}:${next.runtime.promptKind}`
}

function poseName() {
  if (dragging) return 'drag'
  if (hopUntil > Date.now()) return 'hop'
  if (state && state.presentation.allowAmbient && ambientUntil > Date.now()) return ambientPose
  return state ? state.presentation.pose : 'idle'
}

function render() {
  if (!state) return
  const pose = poseName()
  const cls = `sprite-host pose-${pose}${state.presentation.quiet ? ' is-quiet' : ''}`
  if (host.className !== cls) host.className = cls

  const spoken = clickUntil > Date.now() && !state.presentation.bubble
    ? { text: clickText, countdown: null, actions: [] }
    : state.presentation.bubble

  stage.classList.toggle('has-bubble', !!spoken)
  bubble.hidden = !spoken
  if (spoken) {
    if (bubbleText.textContent !== spoken.text) bubbleText.textContent = spoken.text
    if (spoken.countdown == null) {
      countdown.hidden = true
    } else {
      countdown.hidden = false
      const label = String(spoken.countdown)
      if (countdown.textContent !== label) countdown.textContent = label
    }
    const markup = (spoken.actions || []).map((item) =>
      `<button type="button" data-action="${item.id}">${item.label}</button>`
    ).join('')
    if (actions.dataset.markup !== markup) {
      actions.dataset.markup = markup
      actions.innerHTML = markup
    }
  } else if (actions.dataset.markup) {
    actions.dataset.markup = ''
    actions.innerHTML = ''
  }
  reportLayout(pose)
}

// 把当前的姿态、人物图和气泡在窗口里的位置报给主进程：点击只落在看得见的人物像素上，
// 右键面板贴着人物轮廓摆（electron/figure.cjs）。布局没变就不重报。
let reportedLayout = ''

function layoutRect(el) {
  // offset* 不受拖动压扁、轻跳这些 transform 影响，报的是人物图原本的格子
  let x = el.offsetLeft
  let y = el.offsetTop
  for (let parent = el.offsetParent; parent; parent = parent.offsetParent) {
    x += parent.offsetLeft
    y += parent.offsetTop
  }
  return { x, y, width: el.offsetWidth, height: el.offsetHeight }
}

function reportLayout(pose) {
  const next = JSON.stringify({
    pose,
    sprite: layoutRect(sprite),
    bubble: bubble.hidden ? null : bubble.getBoundingClientRect(),
  })
  if (next === reportedLayout) return
  reportedLayout = next
  window.pet.setHitLayout(JSON.parse(next))
}

function chime() {
  try {
    audioCtx = audioCtx || new AudioContext()
    const ctx = audioCtx
    const start = ctx.currentTime
    const osc = ctx.createOscillator()
    const gain = ctx.createGain()
    osc.type = 'sine'
    osc.frequency.setValueAtTime(494, start)
    osc.frequency.exponentialRampToValueAtTime(659, start + 0.18)
    gain.gain.setValueAtTime(0.0001, start)
    gain.gain.exponentialRampToValueAtTime(0.03, start + 0.03)
    gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.55)
    osc.connect(gain).connect(ctx.destination)
    osc.start(start)
    osc.stop(start + 0.6)
    ctx.resume()
  } catch {
    /* the line on screen is the voice; the tone is optional */
  }
}

function onState(next) {
  const previous = heard
  state = next
  const nextCue = cue(next)
  if (previous && nextCue !== previous && next.settings.sound && next.runtime.phase === 'prompt') chime()
  heard = nextCue
  render()
}

// 偶尔的小动作各持续多久（毫秒）。没人碰她、也没有提醒的时候不会再有机会重画，
// 所以到点得自己安排一次；以前少了这一步，打盹和伸懒腰会一直保持到下一次点击或提醒。
const AMBIENT_MS = { stretch: 3200, doze: 7200 }

function startAmbient(pose = (Math.random() < 0.55 ? 'stretch' : 'doze')) {
  if (!state || !state.presentation.allowAmbient || dragging || hopUntil > Date.now()) return false
  ambientPose = pose
  ambientUntil = Date.now() + AMBIENT_MS[pose]
  render()
  setTimeout(() => {
    ambientUntil = 0
    render()
  }, AMBIENT_MS[pose])
  return true
}

function armAmbient() {
  const wait = 36000 + Math.random() * 52000
  setTimeout(() => {
    startAmbient()
    armAmbient()
  }, wait)
}

host.addEventListener('mousedown', (event) => {
  if (event.button !== 0 || event.target.closest('button')) return
  const id = ++press
  pendingTap = true
  dragMoved = false
  downX = event.screenX
  downY = event.screenY
  window.pet.getBounds().then((bounds) => {
    if (id !== press || !bounds) return
    dragging = true
    dragOffX = downX - bounds.x
    dragOffY = downY - bounds.y
    render()
  }).catch(() => {})
})

host.addEventListener('contextmenu', (event) => {
  event.preventDefault()
  if (!state) return
  window.pet.openPanel()
})

window.addEventListener('mousemove', (event) => {
  if (pendingTap || dragging) {
    if (Math.hypot(event.screenX - downX, event.screenY - downY) > 5) {
      dragMoved = true
      pendingTap = false
    }
    if (dragging) {
      window.pet.setPos(event.screenX - dragOffX, event.screenY - dragOffY)
      render()
    }
  }
})

window.addEventListener('mouseup', (event) => {
  if (event.button !== 0) return
  const tap = pendingTap && !dragMoved
  const dragged = dragging && dragMoved
  pendingTap = false
  dragging = false
  press += 1
  window.pet.setHeld(false)
  if (tap) onTap()
  else if (dragged) window.pet.savePos()
  render()
})

function onTap() {
  if (!state || state.presentation.bubble) return
  hopUntil = Date.now() + 480
  if (!state.runtime.quiet) {
    const lines = state.clickLines || []
    clickText = lines[Math.floor(Math.random() * lines.length)] || '我在。'
    clickUntil = Date.now() + 2200
  }
  render()
  setTimeout(render, 500)
  setTimeout(render, 2300)
}

document.addEventListener('click', (event) => {
  const action = event.target.closest('[data-action]')
  if (action) window.pet.action(action.dataset.action)
})

window.addEventListener('pointerdown', (event) => {
  if (event.button !== 0) return
  window.pet.setHeld(true)
  if (event.target && event.target.setPointerCapture && event.pointerId != null) {
    try { event.target.setPointerCapture(event.pointerId) } catch { /* already released */ }
  }
})

window.addEventListener('pointerup', (event) => {
  if (event.button !== 0) return
  window.pet.setHeld(false)
})

window.addEventListener('pointercancel', () => {
  window.pet.setHeld(false)
})

async function boot() {
  // 气泡藏着的时候不会去加载说话用的字体：先拉进来，免得第一句话先闪一下系统楷体
  document.fonts.load('500 19px "LXGW WenKai"', '护').catch(() => {})
  state = await window.pet.getState()
  heard = cue(state)
  render()
  window.pet.onState(onState)
  armAmbient()
}

boot()
