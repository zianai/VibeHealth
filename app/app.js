// 主窗口的行为：向主进程要快照、换页、把设置改动交回去。
// 这里没有任何计时器——快照由主进程推过来（它本来就有一拍一秒的时钟），页面只负责画。
(function () {
  const views = window.VibeViews
  const bridge = window.vibeHealth
  if (!views || !bridge) return

  const ROUTE_IDS = ['today', 'plan', 'evidence', 'settings']
  const ui = views.init(document)
  const TITLES = views.TITLES

  let snapshot = null
  let route = 'today'

  // 读屏播报：先把区域清空，下一帧再写，同一句话连着来两次也能被念出来
  function speak(node, message) {
    node.textContent = ''
    requestAnimationFrame(() => { node.textContent = message })
  }

  function paint() {
    views.render(ui, snapshot, { route, now: Date.now() })
  }

  function apply(next) {
    if (!next || typeof next !== 'object' || !next.runtime) return
    const before = snapshot ? snapshot.runtime.phase : ''
    snapshot = next
    paint()
    const phase = snapshot.runtime.phase
    if (phase === before) return
    const bubble = snapshot.presentation.bubble
    if (phase === 'prompt' && bubble) speak(ui.status, bubble.text)
    else if (phase === 'resting' && bubble) speak(ui.status, `开始休息，${bubble.countdown} 秒`)
    else if (before === 'resting') speak(ui.status, '计时结束')
  }

  function setRoute(next) {
    route = ROUTE_IDS.includes(next) ? next : 'today'
    paint()
    ui.pageTitle.focus({ preventScroll: true })
    document.title = `${TITLES[route]} · VibeHealth`
    ui.scroller.scrollTop = 0
  }

  async function commit(patch, message) {
    try {
      apply(await bridge.updateSettings(patch))
      speak(ui.status, message)
    } catch (error) {
      speak(ui.alert, `没有保存：${error && error.message ? error.message : '主进程拒绝了这次改动'}`)
    }
  }

  async function commitQuiet(value) {
    try {
      apply(await bridge.setQuiet(value))
    } catch (error) {
      speak(ui.alert, `安静模式没有切换：${error && error.message ? error.message : '主进程拒绝了这次改动'}`)
    }
  }

  document.addEventListener('click', (event) => {
    const target = event.target instanceof Element ? event.target : null
    if (!target) return
    const goTo = target.closest('[data-route]')
    if (goTo) {
      setRoute(goTo.dataset.route)
      return
    }
    const evidence = target.closest('[data-evidence-id]')
    if (evidence) {
      ui.evidence.selectedId = evidence.dataset.evidenceId
      paint()
      return
    }
    const chip = target.closest('.choices .chip')
    if (chip && snapshot) {
      commit({ [chip.parentElement.dataset.setting]: Number(chip.dataset.value) }, `已改为 ${chip.textContent}`)
      return
    }
    const toggle = target.closest('.switch[data-toggle]')
    if (toggle && snapshot) {
      const key = toggle.dataset.toggle
      const next = !snapshot.settings[key]
      commit({ [key]: next }, next ? '已打开' : '已关闭')
      return
    }
    if (target.closest('.switch[data-quiet]') && snapshot) {
      commitQuiet(!snapshot.runtime.quiet)
    }
  })

  document.addEventListener('change', (event) => {
    const input = event.target instanceof HTMLInputElement ? event.target : null
    if (!input || !input.matches('input[type="time"][data-setting]') || !input.value) return
    commit({ [input.dataset.setting]: input.value }, `睡前提醒改为 ${input.value}`)
  })

  // 设置里的页签：方向键在页签之间移动并直接选中，Home / End 跳到两头
  const tablist = document.querySelector('[role="tablist"]')
  if (tablist) {
    tablist.addEventListener('click', (event) => {
      const tab = event.target instanceof Element ? event.target.closest('[role="tab"]') : null
      if (tab) views.selectTab(ui, tab, false)
    })
    tablist.addEventListener('keydown', (event) => {
      const tabs = ui.tabs
      const at = tabs.indexOf(document.activeElement)
      if (at < 0) return
      let next = null
      if (event.key === 'ArrowDown' || event.key === 'ArrowRight') next = tabs[(at + 1) % tabs.length]
      else if (event.key === 'ArrowUp' || event.key === 'ArrowLeft') next = tabs[(at - 1 + tabs.length) % tabs.length]
      else if (event.key === 'Home') next = tabs[0]
      else if (event.key === 'End') next = tabs[tabs.length - 1]
      if (!next) return
      event.preventDefault()
      views.selectTab(ui, next, true)
    })
  }

  bridge.onSnapshot(apply)
  bridge.onNavigate((next) => setRoute(next))
  bridge.getSnapshot().then(apply, (error) => {
    speak(ui.alert, `没有读到当前状态：${error && error.message ? error.message : '未知原因'}`)
  })
  setRoute('today')
})()
