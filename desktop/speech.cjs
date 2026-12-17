const { execFile } = require('node:child_process')
const path = require('node:path')
const fs = require('node:fs')
const program = fs.readFileSync(path.join(__dirname, 'speech.ps1'), 'utf8')
const exe = path.join(
  process.env.SystemRoot || 'C:\\Windows',
  'System32',
  'WindowsPowerShell',
  'v1.0',
  'powershell.exe',
)
function phrases(s) {
  const names = s.workspaces.slice(0, 25).map((w) => w.name)
  const rules = s.routines.filter((r) => r.enabled).map((r) => 'run ' + r.name)
  const choices = [
    'show my tasks',
    'show unfinished tasks',
    'show automations',
    'show connections',
    'open files',
    'resume my last workspace',
    'restore my last snapshot',
    'what was I working on',
    'organize my files',
    'open folder',
    ...names.flatMap((n) => ['open ' + n, 'resume ' + n]),
    ...rules,
  ]
  return [
    ...new Set(
      choices
        .map((t) =>
          t
            .replace(/[^a-z0-9 ]/gi, ' ')
            .replace(/\s+/g, ' ')
            .trim(),
        )
        .filter(Boolean),
    ),
  ]
}
function createSpeech({ launch = execFile, system = process.platform, ready = () => {} } = {}) {
  let current
  function stop() {
    const previous = current
    current = null
    if (previous) {
      previous.child.kill()
      previous.resolve(null)
    }
  }
  function invoke(mode, data = {}) {
    if (system !== 'win32')
      return Promise.reject(new Error('Voice is available on Windows. You can type commands here.'))
    stop()
    return new Promise((resolve, reject) => {
      const payload = JSON.stringify({ ...data, mode })
      const child = launch(
        exe,
        ['-NoProfile', '-NonInteractive', '-Command', program],
        {
          windowsHide: true,
          timeout: mode === 'speak' ? 120000 : 21000,
          maxBuffer: 32768,
          env: { ...process.env, CORTEX_SPEECH_INPUT: payload },
        },
        (err, output) => {
          if (current?.child !== child) return
          current = null
          try {
            if (err) throw err
            const result = JSON.parse(output.trim().split(/\r?\n/).at(-1))
            if (result.error) reject(new Error(result.error))
            else resolve(result)
          } catch {
            reject(new Error('Speech stopped. Check Windows speech settings and try again.'))
          }
        },
      )
      current = { child, resolve, mode }
      let sent = false,
        line = ''
      if (mode === 'listen')
        child.stdout.on('data', (chunk) => {
          if (sent || current?.child !== child) return
          line += chunk
          if (line.includes('READY')) {
            sent = true
            ready()
          }
        })
    })
  }
  return {
    stop,
    active: () => !!current,
    listen: (s) => invoke('listen', { phrases: phrases(s) }),
    speak: (text, automatic = false) => {
      if (automatic && current) return Promise.resolve(null)
      if (typeof text !== 'string' || !text.trim())
        return Promise.reject(new Error('Nothing to speak.'))
      return invoke('speak', { text: text.slice(0, 1100) })
    },
    probe: () => invoke('probe'),
  }
}
module.exports = { createSpeech, phrases }
