// 把快照画到页面上。只改文字和状态属性，不重建控件，所以每秒来一次也不会打断键盘焦点。
// 仓库里的数据一律用 textContent 写进去，不拼 HTML。
(function () {
  const RULES = [
    { kind: 'eye', title: '眼睛休息', on: 'eyeEnabled' },
    { kind: 'stand', title: '身体活动', on: 'standEnabled' },
    { kind: 'water', title: '饮水提醒', on: 'waterEnabled' },
    { kind: 'bedtime', title: '睡前收尾', on: 'bedtimeEnabled' },
  ]

  // 来源类型只是登记表里的分类名，不是对证据强度的评价
  const EVIDENCE_TYPES = {
    professional_patient_guidance: '专业机构的公众指引',
    experimental_study: '实验研究',
    before_after_intervention: '前后对照的干预研究',
    formal_guideline: '正式指南',
    randomized_crossover_trial: '随机交叉试验',
    occupational_guidance: '职业健康指引',
    dietary_guideline: '膳食指南',
    public_health_guidance: '公共卫生指引',
  }
  const SOURCE_CHECK = { source_checked: '来源已核查' }
  const CLINICAL_REVIEW = { pending: '临床审核待完成' }

  const MINUTE = 60 * 1000
  // 顶栏的页面标题与 document.title 共用这一份
  const TITLES = { today: '今天的节奏', plan: '你的日常节奏', evidence: '科学依据', settings: '设置' }

  function el(tag, className, text) {
    const node = document.createElement(tag)
    if (className) node.className = className
    if (text !== undefined) node.textContent = text
    return node
  }

  function setText(node, value) {
    const next = String(value)
    if (node && node.textContent !== next) node.textContent = next
  }

  // 还剩多久，按分钟说；不说秒，也不把「快到了」说成一个确定的时刻
  function formatRemaining(ms) {
    if (!(ms > 45 * 1000)) return '不到 1 分钟'
    const minutes = Math.round(ms / MINUTE)
    if (minutes < 60) return `${minutes} 分钟`
    const hours = Math.floor(minutes / 60)
    const rest = minutes % 60
    return rest ? `${hours} 小时 ${rest} 分钟` : `${hours} 小时`
  }

  function greeting(date) {
    const hour = date.getHours()
    const part = hour < 5 ? '夜深了' : hour < 12 ? '早上好' : hour < 18 ? '下午好' : '晚上好'
    return `${part}，欢迎回来。`
  }

  function modeName(runtime) {
    if (runtime.quiet) return '安静中'
    if (runtime.hidden) return '桌宠躲起来了'
    return '基础桌宠提醒'
  }

  function companionState(runtime) {
    if (runtime.hidden) return '已躲起来'
    if (runtime.quiet) return '安静中'
    if (runtime.phase === 'prompt') return '正在提醒你'
    if (runtime.phase === 'resting') return '陪你休息'
    return '安静陪伴中'
  }

  // 现行 scheduler 只在「待机、没安静、没躲起来」时才扣减计时；别的时候计时是停的，不做插值
  function counting(snapshot) {
    return snapshot.runtime.phase === 'idle' && !snapshot.runtime.quiet && !snapshot.runtime.hidden
  }

  function timerCard(kind, snapshot, elapsed) {
    const title = RULES.find((rule) => rule.kind === kind).title
    const timer = snapshot.timers[kind]
    const runtime = snapshot.runtime
    if (!timer.enabled) {
      return { pill: '未启用', off: true, line: '需要时再开启', note: `在「节奏」里打开${title}` }
    }
    if (runtime.phase === 'prompt' && runtime.promptKind === kind) {
      return { pill: '已启用', off: false, line: '正在提醒', note: '桌宠的气泡里有一句话，等你回应' }
    }
    let note
    if (runtime.quiet) note = '安静中 · 计时暂停'
    else if (runtime.hidden) note = '桌宠躲起来了 · 计时暂停'
    else if (runtime.phase === 'resting') note = '休息中 · 计时暂停'
    else if (runtime.phase === 'afterglow') note = '稍后接着计时'
    else if (timer.remainingMs === null) note = '下一次 · 暂时读不到计时'
    else note = `下一次 · 约 ${formatRemaining(timer.remainingMs - elapsed)}后（提醒计时）`
    return { pill: '已启用', off: false, line: `每 ${timer.intervalMin} 分钟`, note }
  }

  function promptCard(snapshot) {
    const runtime = snapshot.runtime
    const bubble = snapshot.presentation.bubble
    if (runtime.quiet) return { title: '安静中', note: '安静期间桌宠不出声，提醒计时是停着的。结束安静之后接着计时。' }
    if (runtime.hidden) return { title: '桌宠躲起来了', note: '躲起来期间桌宠不出声，提醒计时是停着的。让她出来之后接着计时。' }
    if (runtime.phase === 'prompt' && bubble) {
      return { title: bubble.text, note: '这是你的提醒设置到点了。请在桌宠的气泡里回应。' }
    }
    if (runtime.phase === 'resting' && bubble) {
      return { title: bubble.text, note: `休息计时还剩 ${bubble.countdown} 秒。` }
    }
    if (runtime.phase === 'afterglow' && bubble) {
      return { title: bubble.text, note: '这是一句回执，不代表完成了什么，也不会被记下来。' }
    }
    return { title: '现在没有提醒', note: '到了你设置的间隔，桌宠会在气泡里提醒你。' }
  }

  function ruleNote(kind, settings) {
    if (kind === 'eye') return `已启用 · 每 ${settings.eyeIntervalMin} 分钟提醒，看远处 ${settings.restSec} 秒`
    if (kind === 'stand') return `已启用 · 每 ${settings.standIntervalMin} 分钟提醒一次`
    if (kind === 'water') return `已启用 · 每 ${settings.waterIntervalMin} 分钟提醒一次`
    return `已启用 · ${settings.bedtime} 之后的两个小时内提醒一次`
  }

  // —— 初始化：收齐要改的节点，把提醒清单实例化两份（节奏页一份，设置的「提醒」一份） ——
  function init(doc) {
    const template = doc.getElementById('reminder-template')
    const reminders = [...doc.querySelectorAll('[data-reminders]')].map((container, index) => {
      const scope = `reminders-${index + 1}`
      const fragment = template.content.cloneNode(true)
      for (const node of fragment.querySelectorAll('[data-id]')) node.id = `${scope}-${node.dataset.id}`
      for (const node of fragment.querySelectorAll('[data-labelledby]')) {
        node.setAttribute('aria-labelledby', `${scope}-${node.getAttribute('data-labelledby')}`)
      }
      for (const group of fragment.querySelectorAll('.choices')) buildChoices(group)
      container.appendChild(fragment)
      return [...container.querySelectorAll('.rhythm-row')].map((row) => ({
        kind: row.dataset.rule,
        toggle: row.querySelector('[data-toggle]'),
        params: row.querySelector('[data-params]'),
        note: row.querySelector('[data-bind="rule-note"]'),
        choices: [...row.querySelectorAll('.choices')],
        time: row.querySelector('input[type="time"]'),
      }))
    })

    const bind = (name) => doc.querySelectorAll(`[data-bind="${name}"]`)

    return {
      doc,
      scroller: doc.querySelector('.main-area'),
      pageTitle: doc.getElementById('page-title'),
      navButtons: [...doc.querySelectorAll('.nav-item[data-route]')],
      views: [...doc.querySelectorAll('.view[data-view]')],
      reminders,
      greeting: bind('greeting')[0],
      modeTag: bind('mode-tag')[0],
      companionState: bind('companion-state')[0],
      sound: bind('sound')[0],
      version: bind('version'),
      timers: Object.fromEntries([...doc.querySelectorAll('.status-card[data-timer]')].map((card) => [card.dataset.timer, {
        pill: card.querySelector('[data-bind="pill"]'),
        line: card.querySelector('[data-bind="line"]'),
        note: card.querySelector('[data-bind="note"]'),
      }])),
      promptTitle: bind('prompt-title')[0],
      promptNote: bind('prompt-note')[0],
      toggles: [...doc.querySelectorAll('.switch[data-toggle]')],
      quietSwitch: doc.querySelector('.switch[data-quiet]'),
      evidenceList: doc.querySelector('[data-evidence-list]'),
      evidenceDetail: doc.querySelector('[data-evidence-detail]'),
      evidence: {
        title: bind('ev-title')[0],
        review: bind('ev-review')[0],
        publisher: bind('ev-publisher')[0],
        year: bind('ev-year')[0],
        type: bind('ev-type')[0],
        check: bind('ev-check')[0],
        id: bind('ev-id')[0],
        signature: '',
        selectedId: null,
        items: [],
      },
      tabs: [...doc.querySelectorAll('[role="tab"]')],
      tabpanels: [...doc.querySelectorAll('[role="tabpanel"]')],
      status: doc.getElementById('live-status'),
      alert: doc.getElementById('live-alert'),
    }
  }

  function buildChoices(group) {
    for (const value of group.dataset.options.split(',')) {
      const chip = el('button', 'chip', `${value}${group.dataset.unit}`)
      chip.type = 'button'
      chip.dataset.value = value
      chip.setAttribute('aria-pressed', 'false')
      group.appendChild(chip)
    }
  }

  // —— 提醒清单 ——
  function renderReminders(list, snapshot) {
    for (const item of list) {
      const rule = RULES.find((candidate) => candidate.kind === item.kind)
      const on = !!snapshot.settings[rule.on]
      item.toggle.setAttribute('aria-checked', String(on))
      item.params.hidden = !on
      setText(item.note, on ? ruleNote(item.kind, snapshot.settings) : '未启用')
      for (const group of item.choices) {
        const current = snapshot.settings[group.dataset.setting]
        let selected = [...group.children].find((chip) => Number(chip.dataset.value) === current)
        // 旧版本存下的值可能不在备选里（比如旧界面给过的别的数）：照样把它画成一个选项，不丢
        if (!selected) {
          selected = el('button', 'chip', `${current}${group.dataset.unit}`)
          selected.type = 'button'
          selected.dataset.value = String(current)
          group.appendChild(selected)
        }
        for (const chip of group.children) chip.setAttribute('aria-pressed', String(chip === selected))
      }
      // 正在输入的时间框不去覆盖，否则打字会被刷新冲掉
      if (item.time && item.time.ownerDocument.activeElement !== item.time && item.time.value !== snapshot.settings.bedtime) {
        item.time.value = snapshot.settings.bedtime
      }
    }
  }

  // —— 科学依据 ——
  function evidenceSignature(evidence) {
    return `${evidence.registryVersion}|${evidence.reviewStatus}|${evidence.records.map((record) => record.id).join(',')}`
  }

  function renderEvidence(ui, evidence) {
    const state = ui.evidence
    const signature = evidence ? evidenceSignature(evidence) : ''
    if (signature !== state.signature) {
      state.signature = signature
      state.items = []
      ui.evidenceList.textContent = ''
      if (!evidence || !evidence.records.length) {
        ui.evidenceList.appendChild(el('p', 'evidence-empty', '来源登记暂时读不到。这不代表审核状态有变化；稍后再打开这一页看看。'))
      }
      for (const record of (evidence && evidence.records) || []) {
        const row = el('div')
        row.setAttribute('role', 'listitem')
        const button = el('button', 'evidence-item')
        button.type = 'button'
        button.dataset.evidenceId = record.id
        const copy = el('span')
        copy.appendChild(el('span', 'evidence-kind', EVIDENCE_TYPES[record.evidenceType] || record.evidenceType || '来源类型未登记'))
        copy.appendChild(el('span', 'evidence-title', record.title || '（标题未登记）'))
        copy.appendChild(el('span', 'evidence-pub', [record.publisher, record.publicationYear].filter(Boolean).join(' · ')))
        button.appendChild(copy)
        const arrow = el('span', 'arrow', '→')
        arrow.setAttribute('aria-hidden', 'true')
        button.appendChild(arrow)
        row.appendChild(button)
        ui.evidenceList.appendChild(row)
        state.items.push({ id: record.id, button })
      }
      state.selectedId = state.items.length ? state.items[0].id : null
    }
    const selected = (evidence && evidence.records.find((record) => record.id === state.selectedId)) || null
    for (const item of state.items) {
      if (item.button.hasAttribute('aria-current') !== (item.id === state.selectedId)) {
        if (item.id === state.selectedId) item.button.setAttribute('aria-current', 'true')
        else item.button.removeAttribute('aria-current')
      }
    }
    setText(state.title, selected ? selected.title : '来源详情')
    setText(state.review, CLINICAL_REVIEW[selected && selected.clinicalReviewStatus] || '审核状态未登记')
    setText(state.publisher, (selected && selected.publisher) || '—')
    setText(state.year, (selected && selected.publicationYear) || '—')
    setText(state.type, (selected && (EVIDENCE_TYPES[selected.evidenceType] || selected.evidenceType)) || '—')
    setText(state.check, (selected && (SOURCE_CHECK[selected.sourceCheckStatus] || '未核查')) || '—')
    setText(state.id, (selected && selected.id) || '—')
  }

  // —— 设置里的页签 ——
  function selectTab(ui, tab, focus) {
    for (const other of ui.tabs) {
      const on = other === tab
      other.setAttribute('aria-selected', String(on))
      other.tabIndex = on ? 0 : -1
    }
    // 每个页签用 aria-controls 指着自己的面板：选中的那块显示，其余藏起
    for (const panel of ui.tabpanels) panel.hidden = panel.id !== tab.getAttribute('aria-controls')
    if (focus) tab.focus()
  }

  // —— 整页 ——
  function render(ui, snapshot, model) {
    if (!snapshot) return
    const route = model.route
    const runtime = snapshot.runtime
    const elapsed = counting(snapshot) ? Math.max(0, model.now - snapshot.now) : 0

    for (const button of ui.navButtons) {
      const on = button.dataset.route === route
      button.classList.toggle('active', on)
      if (on) button.setAttribute('aria-current', 'page')
      else button.removeAttribute('aria-current')
    }
    for (const view of ui.views) view.hidden = view.dataset.view !== route
    setText(ui.pageTitle, TITLES[route])

    setText(ui.greeting, greeting(new Date(model.now)))
    setText(ui.modeTag, `当前模式 · ${modeName(runtime)}`)
    setText(ui.companionState, companionState(runtime))
    setText(ui.sound, snapshot.settings.sound ? '已开启' : '已关闭')
    const version = snapshot.app && snapshot.app.version
    for (const node of ui.version) setText(node, version ? `VibeHealth ${version}` : 'VibeHealth')

    for (const [kind, nodes] of Object.entries(ui.timers)) {
      const card = timerCard(kind, snapshot, elapsed)
      setText(nodes.pill, card.pill)
      nodes.pill.classList.toggle('muted-label', card.off)
      setText(nodes.line, card.line)
      setText(nodes.note, card.note)
    }
    const prompt = promptCard(snapshot)
    setText(ui.promptTitle, prompt.title)
    setText(ui.promptNote, prompt.note)

    for (const list of ui.reminders) renderReminders(list, snapshot)
    for (const toggle of ui.toggles) {
      toggle.setAttribute('aria-checked', String(!!snapshot.settings[toggle.dataset.toggle]))
      const label = toggle.querySelector('.switch-text')
      if (label) setText(label, snapshot.settings[toggle.dataset.toggle] ? '开' : '关')
    }
    ui.quietSwitch.setAttribute('aria-checked', String(runtime.quiet))
    setText(ui.quietSwitch.querySelector('.switch-text'), runtime.quiet ? '开' : '关')

    renderEvidence(ui, snapshot.evidence)
  }

  window.VibeViews = { init, render, selectTab, formatRemaining, TITLES }
})()
