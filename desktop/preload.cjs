const { contextBridge, ipcRenderer } = require('electron')
contextBridge.exposeInMainWorld('cortex', {
  onEvent(callback) {
    const handler = (_event, data) => callback(data)
    ipcRenderer.on('cortex:event', handler)
    return () => ipcRenderer.removeListener('cortex:event', handler)
  },
  async call(method, payload) {
    const result = await ipcRenderer.invoke('cortex:invoke', method, payload)
    if (result.error) throw new Error(result.error)
    return result.value
  },
})
