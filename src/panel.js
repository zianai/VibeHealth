const badge = document.querySelector('.panel-badge')
const quietButton = document.querySelector('[data-panel="quiet"]')
const cells = {}
for (const row of document.querySelectorAll('.status-row')) {
  cells[row.dataset.kind] = row.querySelector('.status-value')
}

let state = null

function fmtRemaining(ms) {
  if (typeof ms !== 'number' || !Number.isFinite(ms) || ms < 0) return '—'
  const sec = Math.round(ms / 1000)
  if (sec < 60) return `${sec} 秒后`
  return `${Math.round(sec / 60)} 分钟后`
}

async function refreshStatus() {
  if (document.hidden) return
  const status = await window.pet.getStatus().catch(() => null)
  if (!status) return
  for (const kind of ['eye', 'stand', 'water']) {
    const cell = cells[kind]
    const info = status[kind]
    if (!cell || !info) continue
    const row = cell.closest('.status-row')
    if (!info.enabled) {
      cell.textContent = '已关'
      row.classList.add('off')
    } else {
      cell.textContent = fmtRemaining(info.remainingMs)
      row.classList.remove('off')
    }
  }
}

function renderQuiet() {
  const quiet = !!(state && state.runtime.quiet)
  badge.hidden = !quiet
  quietButton.textContent = quiet ? '结束安静' : '安静一会儿'
}

window.pet.getState().then((s) => {
  state = s
  renderQuiet()
})
window.pet.onState((s) => {
  state = s
  renderQuiet()
})

refreshStatus()
setInterval(refreshStatus, 1000)

document.addEventListener('click', (event) => {
  const item = event.target.closest('[data-panel]')
  if (!item) return
  const name = item.dataset.panel
  // rest / open / settings / hide / quit 由主进程收面板；quiet 留在原地翻面。
  if (name === 'rest') window.pet.startRest()
  else if (name === 'quiet' && state) window.pet.setQuiet(!state.runtime.quiet)
  else if (name === 'open') window.pet.openMain()
  else if (name === 'settings') window.pet.openSettings()
  else if (name === 'hide') window.pet.setHidden(true)
  else if (name === 'quit') window.pet.quit()
})

window.addEventListener('keydown', (event) => {
  if (event.key === 'Escape') window.pet.hidePanel()
})
