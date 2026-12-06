// 主窗口与快速面板用到的 IPC 通道：谁能调、参数怎么校验。主进程在每个 handler 里先问这里。
// 渲染端只能通过各自的 preload 碰到固定的几个方法，传不进任意通道名。
const { parseRoute } = require('./routes.cjs')
const { validateSettingsPatch } = require('./settings-policy.cjs')

// 可被渲染端 invoke 的通道。sender 是这扇窗口在应用里的身份，主进程拿 BrowserWindow 对照得出。
const CHANNELS = Object.freeze({
  'app:get-snapshot': Object.freeze({ sender: 'main', validate: () => ({ ok: true, value: undefined }) }),
  'app:settings:update': Object.freeze({ sender: 'main', validate: validateSettingsPatch }),
  'app:quiet:set': Object.freeze({
    sender: 'main',
    validate: (value) => (typeof value === 'boolean' ? { ok: true, value } : { ok: false, error: '安静开关应为布尔值' }),
  }),
  'main-window:open': Object.freeze({
    sender: 'panel',
    validate: (value) => {
      const route = parseRoute(value)
      return route ? { ok: true, value: route } : { ok: false, error: `不认识的路由：${String(value)}` }
    },
  }),
})

// 主进程单向推给主窗口的消息。渲染端只能订阅，不能 invoke。
const PUSH_CHANNELS = Object.freeze(['app:snapshot', 'app:navigate'])

// 一扇窗口的身份：对不上任何一扇已知的窗口就是 other。
function senderRole(window, windows) {
  for (const [role, known] of Object.entries(windows)) {
    if (known && window === known) return role
  }
  return 'other'
}

// 返回 { ok: true, value } 或 { ok: false, error }。
function checkCall(channel, sender, payload) {
  const rule = Object.hasOwn(CHANNELS, channel) ? CHANNELS[channel] : null
  if (!rule) return { ok: false, error: `没有这个通道：${String(channel)}` }
  if (sender !== rule.sender) return { ok: false, error: `${channel} 不接受来自 ${sender} 的调用` }
  const result = rule.validate(payload)
  return result.ok ? { ok: true, value: result.value !== undefined ? result.value : result.patch } : result
}

module.exports = { CHANNELS, PUSH_CHANNELS, senderRole, checkCall }
