const { app, BrowserWindow, ipcMain, dialog, shell, session, Menu, Notification } = require('electron')
const path = require('node:path')
const { pathToFileURL } = require('node:url')
const { createCore } = require('./core.cjs')
const { capture, place } = require('./windows.cjs')

const page = path.join(__dirname, '..', 'dist', 'index.html')
const smoke = !app.isPackaged && process.env.CORTEX_TEST_PROFILE
if (smoke) app.setPath('userData', path.resolve(smoke))
let win, core, timer
const send = (type, data) => {
  if (win && !win.isDestroyed()) win.webContents.send('cortex:event', { type, data })
}
const speech = require('./speech.cjs').createSpeech({ ready: () => send('listening') })
let speechId = 0,
  listenEpoch = 0
function stopVoice() {
  listenEpoch++
  speech.stop()
}
async function speak(text, automatic = false) {
  if (automatic && speech.active()) return
  const id = ++speechId
  send('speaking')
  try {
    return await speech.speak(text)
  } finally {
    if (id === speechId) send('silent')
  }
}
function deliver(event, readAloud) {
  send('receipt', event)
  if (readAloud) speak(event.message, true).catch(() => send('speechError'))
  if (!smoke && Notification.isSupported()) {
    const notification = new Notification({
      title: event.name,
      body: event.message.slice(0, 200),
      silent: !!readAloud,
    })
    notification.on('click', () => {
      if (win?.isMinimized()) win.restore()
      win?.show()
      win?.focus()
      send('inbox')
    })
    notification.show()
  }
}

function createWindow() {
  const mac = process.platform === 'darwin'
  win = new BrowserWindow({
    title: 'Cortex',
    width: 1380,
    height: 920,
    minWidth: 880,
    minHeight: 650,
    show: false,
    backgroundColor: '#0e0f13',
    icon: path.join(__dirname, '..', 'dist', 'cortex.png'),
    titleBarStyle: 'hidden',
    ...(!mac && { titleBarOverlay: { color: '#101115', symbolColor: '#acaeb9', height: 50 } }),
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      nodeIntegration: false,
      contextIsolation: true,
      sandbox: true,
      webSecurity: true,
      webviewTag: false,
    },
  })
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
  win.webContents.on('will-navigate', (event) => event.preventDefault())
  win.webContents.on('will-attach-webview', (event) => event.preventDefault())
  win.once('ready-to-show', () => win.show())
  win.webContents.on('did-start-navigation', () => stopVoice())
  win.on('closed', () => {
    stopVoice()
    win = null
  })
  win.loadFile(page)
  if (!app.isPackaged && process.argv.includes('--devtools'))
    win.webContents.openDevTools({ mode: 'detach' })
}

if (!smoke && !app.requestSingleInstanceLock()) app.quit()
else {
  app.on('second-instance', () => {
    if (win?.isMinimized()) win.restore()
    win?.focus()
  })
  app
    .whenReady()
    .then(() => {
      if (process.platform !== 'darwin') Menu.setApplicationMenu(null)
      session.defaultSession.setPermissionRequestHandler((_web, _permission, callback) =>
        callback(false),
      )
      session.defaultSession.setPermissionCheckHandler(() => false)
      session.defaultSession.on('will-download', (event) => event.preventDefault())
      const profile = app.getPath('userData')
      core = createCore(path.join(profile, 'cortex.sqlite'), {
        profile,
        deliver,
        version: app.getVersion(),
        capture,
        place,
        async pick(kind) {
          const folder = kind === 'folder'
          const options = {
            title: folder ? 'Connect a workspace folder' : 'Choose a trusted application',
            properties: [folder ? 'openDirectory' : 'openFile', 'dontAddToRecent'],
            ...(!folder &&
              process.platform !== 'linux' && {
                filters: [
                  { name: 'Applications', extensions: [process.platform === 'win32' ? 'exe' : 'app'] },
                ],
              }),
          }
          const result = await dialog.showOpenDialog(win, options)
          return result.canceled ? null : result.filePaths[0]
        },
        openLink: (target) => shell.openExternal(target),
        async openApp(target) {
          if (process.platform === 'linux') {
            const { spawn } = require('node:child_process')
            await new Promise((resolve, reject) => {
              const child = spawn(target, [], { shell: false, detached: true, stdio: 'ignore' })
              child.once('error', reject)
              child.once('spawn', () => {
                child.unref()
                resolve()
              })
            })
            return
          }
          const message = await shell.openPath(target)
          if (message) throw new Error(message)
        },
        async openPath(target) {
          const message = await shell.openPath(target)
          if (message) throw new Error(message)
        },
        reveal: (target) => shell.showItemInFolder(target),
      })
      ipcMain.handle('cortex:invoke', async (event, method, payload) => {
        const frame = event.senderFrame
        if (
          !win ||
          event.sender !== win.webContents ||
          frame !== win.webContents.mainFrame ||
          frame.url !== pathToFileURL(page).href
        )
          throw new Error('Untrusted sender')
        try {
          if (method === 'stopSpeech') {
            stopVoice()
            return { value: true }
          }
          if (method === 'speak') return { value: await speak(payload?.text) }
          if (method === 'listen') {
            const ticket = ++listenEpoch
            const state = await core.call('state')
            if (ticket !== listenEpoch) return { value: null }
            if (!win?.isFocused()) throw new Error('Bring Cortex to the foreground before listening.')
            return { value: await speech.listen(state) }
          }
          return { value: await core.call(method, payload) }
        } catch (err) {
          return { error: err.message || 'Operation failed' }
        }
      })
      createWindow()
      const tick = (startup = false) =>
        core.tick(Date.now(), startup).catch(() => send('schedulerError'))
      tick(true)
      timer = setInterval(() => tick(), 15000)
      app.on('activate', () => {
        if (!win) createWindow()
      })
    })
    .catch((err) => {
      dialog.showErrorBox('Cortex could not start', err.message)
      app.quit()
    })
  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') app.quit()
  })
  app.on('will-quit', () => {
    clearInterval(timer)
    stopVoice()
    core?.close()
  })
}
