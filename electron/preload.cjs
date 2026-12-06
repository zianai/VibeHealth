const { contextBridge, ipcRenderer } = require('electron')

contextBridge.exposeInMainWorld('pet', {
  getState: () => ipcRenderer.invoke('state:get'),
  onState: (callback) => {
    const listener = (_event, state) => callback(state)
    ipcRenderer.on('state:update', listener)
    return () => ipcRenderer.removeListener('state:update', listener)
  },
  action: (name) => ipcRenderer.invoke('reminder:action', name),
  getStatus: () => ipcRenderer.invoke('pet:status'),
  startRest: () => ipcRenderer.invoke('rest:start'),
  setQuiet: (value) => ipcRenderer.invoke('quiet:set', !!value),
  setHidden: (value) => ipcRenderer.invoke('pet:hidden', !!value),
  openSettings: () => ipcRenderer.invoke('settings:open'),
  openMain: (route) => ipcRenderer.invoke('main-window:open', route),
  openPanel: () => ipcRenderer.invoke('panel:open'),
  hidePanel: () => ipcRenderer.invoke('panel:hide'),
  quit: () => ipcRenderer.invoke('app:quit'),
  updateSettings: (patch) => ipcRenderer.invoke('settings:update', patch),
  getBounds: () => ipcRenderer.invoke('window:bounds'),
  setPos: (x, y) => ipcRenderer.invoke('window:setPos', { x, y }),
  savePos: () => ipcRenderer.invoke('window:savePos'),
  setHeld: (held) => ipcRenderer.send('pointer-held', !!held),
  setHitLayout: (layout) => ipcRenderer.send('pet:layout', layout),
})
