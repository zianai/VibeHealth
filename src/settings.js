const mark = document.getElementById('mark')
mark.innerHTML = window.spriteMarkup('mark')

let state = null

function paint() {
  if (!state) return
  const settings = state.settings
  document.getElementById('quiet').classList.toggle('on', state.runtime.quiet)
  for (const section of document.querySelectorAll('section[data-feature]')) {
    section.classList.toggle('off', !settings[section.dataset.feature])
  }
  for (const button of document.querySelectorAll('.switch[data-setting]')) {
    button.classList.toggle('on', !!settings[button.dataset.setting])
  }
  for (const group of document.querySelectorAll('.choices')) {
    const key = group.dataset.setting
    const suffix = group.dataset.suffix || ''
    const options = group.dataset.options.split(',').map(Number)
    const current = settings[key]
    if (!options.includes(current)) options.push(current)
    const markup = options.map((value) =>
      `<button type="button" data-value="${value}" class="${value === current ? 'on' : ''}">${value}${suffix}</button>`
    ).join('')
    if (group.dataset.markup !== markup) {
      group.dataset.markup = markup
      group.innerHTML = markup
    }
  }
  const time = document.getElementById('bedtime')
  if (document.activeElement !== time) time.value = settings.bedtime
}

document.body.addEventListener('click', (event) => {
  const preview = event.target.closest('[data-preview]')
  if (preview) {
    window.pet.action(`preview-${preview.dataset.preview}`)
    return
  }
  const choice = event.target.closest('.choices button')
  if (choice) {
    const key = choice.parentElement.dataset.setting
    window.pet.updateSettings({ [key]: Number(choice.dataset.value) })
    return
  }
  const toggle = event.target.closest('.switch[data-setting]')
  if (toggle) {
    const key = toggle.dataset.setting
    window.pet.updateSettings({ [key]: !state.settings[key] })
    return
  }
  if (event.target.closest('#quiet')) {
    window.pet.setQuiet(!state.runtime.quiet)
  }
})

document.getElementById('bedtime').addEventListener('change', (event) => {
  if (event.target.value) window.pet.updateSettings({ bedtime: event.target.value })
})

async function boot() {
  state = await window.pet.getState()
  paint()
  window.pet.onState((next) => {
    state = next
    paint()
  })
}

boot()
