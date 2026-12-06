// 主窗口专用的 preload：只暴露主窗口真会用到的四个方法。
// 没有 fs、没有 ipcRenderer、没有任意通道；桌面 Companion 的动作、退出、窗口位置一概不在这扇窗口里。
const { contextBridge, ipcRenderer } = require('electron')

function subscribe(channel, callback) {
  const listener = (_event, payload) => callback(payload)
  ipcRenderer.on(channel, listener)
  return () => ipcRenderer.removeListener(channel, listener)
}

contextBridge.exposeInMainWorld('vibeHealth', {
  getSnapshot: () => ipcRenderer.invoke('app:get-snapshot'),
  onSnapshot: (callback) => subscribe('app:snapshot', callback),
  onNavigate: (callback) => subscribe('app:navigate', callback),
  updateSettings: (patch) => ipcRenderer.invoke('app:settings:update', patch),
  setQuiet: (value) => ipcRenderer.invoke('app:quiet:set', !!value),
})
