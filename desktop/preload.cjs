const { contextBridge, ipcRenderer } = require('electron')
contextBridge.exposeInMainWorld('cortex', {
  async call(method, payload) {
    const result = await ipcRenderer.invoke('cortex:invoke', method, payload)
    if (result.error) throw new Error(result.error)
    return result.value
  },
})
