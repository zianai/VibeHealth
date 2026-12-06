// 桌宠、右键面板和旧设置窗口一直在用的 IPC 通道：谁能调、参数怎么校验。
// 主窗口那条线的通道在 app/ipc-policy.cjs；这里是同一种做法，管另一半。
// 主进程在每个 handler 里先问这里（electron/main.cjs 的 guard）。
// 渲染端只能通过 preload 碰到固定的几个方法，传不进任意通道名。
const { senderRole } = require('../app/ipc-policy.cjs')
const { validateSettingsPatch } = require('../app/settings-policy.cjs')

// src/scheduler.cjs 的 applyAction 认的动作，加上设置页「试一次」的四个预览
const REMINDER_ACTIONS = Object.freeze([
  'start-rest', 'postpone', 'skip', 'end-rest', 'dismiss', 'dismiss-today',
  'preview-eye', 'preview-stand', 'preview-water', 'preview-bedtime',
])

// 可被渲染端 invoke 的通道。sender 是这扇窗口在应用里的身份，主进程拿 BrowserWindow 对照得出；
// 几扇窗口都用的通道，sender 写成数组。
const CHANNELS = Object.freeze({
  'state:get': Object.freeze({ sender: Object.freeze(['pet', 'panel', 'settings']), validate: nothing }),
  'reminder:action': Object.freeze({ sender: Object.freeze(['pet', 'settings']), validate: isAction }),
  'pet:status': Object.freeze({ sender: 'panel', validate: nothing }),
  'rest:start': Object.freeze({ sender: 'panel', validate: nothing }),
  'panel:open': Object.freeze({ sender: 'pet', validate: nothing }),
  'panel:hide': Object.freeze({ sender: 'panel', validate: nothing }),
  'quiet:set': Object.freeze({ sender: Object.freeze(['panel', 'settings']), validate: isBoolean }),
  'pet:hidden': Object.freeze({ sender: 'panel', validate: isBoolean }),
  'settings:open': Object.freeze({ sender: 'panel', validate: nothing }),
  'settings:update': Object.freeze({ sender: 'settings', validate: validateSettingsPatch }),
  'app:quit': Object.freeze({ sender: 'panel', validate: nothing }),
  'window:bounds': Object.freeze({ sender: 'pet', validate: nothing }),
  'window:setPos': Object.freeze({ sender: 'pet', validate: isPoint }),
  'window:savePos': Object.freeze({ sender: 'pet', validate: nothing }),
})

// 主进程单向推给页面的消息，以及只收不回的两个通道（pointer-held、pet:layout 由 main.cjs 自己核对发送方）。
// 渲染端只能订阅或 send，不能 invoke。
const PUSH_CHANNELS = Object.freeze(['state:update'])

function nothing() {
  return { ok: true, value: undefined }
}

function isBoolean(value) {
  return typeof value === 'boolean' ? { ok: true, value } : { ok: false, error: '开关应为布尔值' }
}

function isAction(value) {
  return typeof value === 'string' && REMINDER_ACTIONS.includes(value)
    ? { ok: true, value }
    : { ok: false, error: `不认识的提醒动作：${String(value)}` }
}

function isPoint(value) {
  return !!value && Number.isFinite(value.x) && Number.isFinite(value.y)
    ? { ok: true, value: { x: value.x, y: value.y } }
    : { ok: false, error: '位置应为 { x, y }' }
}

// 返回 { ok: true, value } 或 { ok: false, error }。sender 是数组时，在其中任何一扇窗口都算对。
function checkCall(channel, sender, payload) {
  const rule = Object.hasOwn(CHANNELS, channel) ? CHANNELS[channel] : null
  if (!rule) return { ok: false, error: `没有这个通道：${String(channel)}` }
  const allowed = Array.isArray(rule.sender) ? rule.sender : [rule.sender]
  if (!allowed.includes(sender)) return { ok: false, error: `${channel} 不接受来自 ${sender} 的调用` }
  const result = rule.validate(payload)
  return result.ok ? { ok: true, value: result.value !== undefined ? result.value : result.patch } : result
}

module.exports = { CHANNELS, PUSH_CHANNELS, REMINDER_ACTIONS, senderRole, checkCall }
