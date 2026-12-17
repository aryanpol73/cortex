// End-to-end checks with an isolated local profile and a real Electron renderer.
// Intercept only native dialogs and external launches so the test is non-interactive.
const assert = require('node:assert/strict')
const fs = require('node:fs/promises')
const os = require('node:os')
const path = require('node:path')
const { _electron: electron, expect } = require('@playwright/test')

async function main() {
  const tmp = await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(), 'cortex-desktop-')))
  const folder = path.join(tmp, 'Atlas Work')
  const profile = path.join(tmp, 'profile')
  await Promise.all([fs.mkdir(folder), fs.mkdir(profile)])
  await fs.writeFile(path.join(folder, 'Notes.txt'), 'safe to move')
  await fs.writeFile(path.join(folder, 'README.md'), 'do not move')
  await fs.writeFile(path.join(folder, 'private.key'), 'must stay hidden')
  await fs.writeFile(path.join(folder, 'hello.ts'), 'const one = 1')
  const errors = []
  let app
  async function launch() {
    const headless = process.platform === 'linux' && !process.env.DISPLAY
    const flags = headless ? ['--ozone-platform=headless', '--disable-gpu'] : []
    if (process.env.CORTEX_CI_NO_SANDBOX === '1') flags.push('--no-sandbox')
    app = await electron.launch({
      args: [...flags, '.'],
      env: { ...process.env, CORTEX_TEST_PROFILE: profile },
      timeout: 30000,
    })
    await app.evaluate(({ dialog, shell }, dir) => {
      global.cortexOpened = []
      dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [dir] })
      shell.openPath = async (p) => {
        global.cortexOpened.push(p)
        return ''
      }
      shell.openExternal = async (p) => {
        global.cortexOpened.push(p)
      }
    }, folder)
    const page = await app.firstWindow()
    page.on('pageerror', (e) => errors.push(e.message))
    page.setDefaultTimeout(7500)
    await page.getByRole('heading', { level: 1 }).first().waitFor()
    return page
  }
  try {
    let page = await launch()
    const click = (name, scope = page) => scope.getByRole('button', { name, exact: true }).click()
    const nav = (name) => click(name, page.locator('aside'))
    const dialog = () => page.getByRole('dialog')
    const heading = (name) =>
      expect(page.getByRole('heading', { name, exact: true }).first()).toBeVisible()
    const command = async (text) => {
      await expect(dialog()).toHaveCount(0)
      await page.keyboard.press('Control+k')
      await page.locator('dialog input').fill(text)
      await page.keyboard.press('Enter')
    }
    const opened = () => app.evaluate(() => global.cortexOpened)
    await heading('Welcome to Cortex')
    assert.equal(await page.evaluate(() => typeof window.require), 'undefined')
    await click('Connect folder')
    await heading('Working set')
    await click('Pin files')
    await heading('File organizer')
    await click('Pin Notes.txt')
    await expect(page.getByLabel('Unpin Notes.txt', { exact: true })).toBeVisible()
    await expect(page.getByText('private.key')).toHaveCount(0)
    await nav('Atlas Work')
    await click('Add link')
    await dialog().getByLabel('Web address').fill('https://example.org/design')
    await click('Add link', dialog())
    await expect(page.getByText('example.org', { exact: true })).toBeVisible()
    console.log('✓ Connect, index, pin and save a URL')
    await click('Save snapshot')
    await dialog().getByLabel('Name', { exact: true }).fill('Design review')
    await dialog().getByPlaceholder('Next time, start with…').fill('Check the palette')
    await click('Save snapshot', dialog())
    await expect(page.getByText('Design review', { exact: true })).toBeVisible()
    await click('Review and restore')
    await expect(dialog().getByRole('checkbox')).toHaveCount(3)
    assert.deepEqual(await opened(), [])
    await click('Deselect all · 3 selected', dialog())
    await dialog()
      .getByRole('checkbox', { name: /example.org/ })
      .click()
    await click('Resume (1)', dialog())
    await expect(dialog()).toHaveCount(0)
    assert.deepEqual(await opened(), ['https://example.org/design'])
    console.log('✓ Save snapshot, select and restore only the approved item')
    await command('remind me to send the brief')
    await click('Add task', dialog())
    await expect(page.getByText('send the brief', { exact: true })).toBeVisible()
    await command('What was I working on?')
    await expect(dialog()).toContainText('Check the palette')
    await expect(dialog()).toContainText('send the brief')
    await page.keyboard.press('Escape')
    await command('Organize my files')
    await expect(dialog().getByRole('checkbox')).toHaveCount(1)
    await click('Move files (1)', dialog())
    await expect(dialog()).toHaveCount(0)
    assert.equal(await fs.readFile(path.join(folder, 'Documents', 'Notes.txt'), 'utf8'), 'safe to move')
    await nav('Activity')
    await click('Undo moves')
    await click('Undo moves (1)', dialog())
    await expect(dialog()).toHaveCount(0)
    assert.equal(await fs.readFile(path.join(folder, 'Notes.txt'), 'utf8'), 'safe to move')
    console.log('✓ Offline task entry, recap, real file move and undo')
    await app.close()
    app = null
    page = await launch()
    await expect(page.getByText('send the brief', { exact: true })).toBeVisible()
    await click('Complete send the brief')
    await nav('Tasks')
    await click('Completed')
    await expect(page.getByText('send the brief', { exact: true })).toBeVisible()
    await nav('Settings')
    await click('Try examples')
    await expect(page.getByText('Continue working')).toBeVisible()
    await nav('Connections')
    await expect(page.getByText('2 neighbors shown', { exact: false })).toBeVisible()
    await page.locator('.graph-node').filter({ hasText: 'Field Notes' }).click()
    await expect(page.locator('.graph-node.center')).toContainText('Field Notes')
    await nav('Home')
    await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setContentSize(900, 670))
    assert.equal(
      await page.evaluate(
        () => document.querySelector('main').scrollWidth <= document.querySelector('main').clientWidth,
      ),
      true,
    )
    await nav('Automations')
    await page.getByText('Morning focus', { exact: true }).click()
    await click('Save automation', dialog())
    await command('run morning focus')
    await click('Review restore')
    await expect(dialog()).toBeVisible()
    await page.keyboard.press('Escape')
    assert.deepEqual(await opened(), [])
    await command('Remind me to take a break in ten minutes')
    await expect(dialog().getByLabel('Automation name')).toHaveValue('take a break')
    await click('Save automation', dialog())
    await expect(dialog()).toHaveCount(0)
    await page.getByRole('switch', { name: 'Pause Morning focus' }).click()
    await expect(page.getByRole('switch', { name: 'Enable Morning focus' })).toBeVisible()
    console.log('✓ Automation editor, manual command, restore approval, reminder and pause')
    if (process.platform === 'win32') {
      const results = await page.evaluate(() => window.cortex.call('capture'))
      assert.ok(Array.isArray(results))
      console.log('✓ Windows process discovery')
      if (process.env.GITHUB_ACTIONS === 'true') {
        // Observe the test Electron window from this Node process, then move only that app.
        const { capture, place } = require('../desktop/windows.cjs')
        const electronPath = await fs.realpath(require('electron'))
        const targetInfo = await app.evaluate(({ BrowserWindow, screen }) => {
          const win = BrowserWindow.getAllWindows()[0]
          if (win.isMinimized()) win.restore()
          win.show()
          win.focus()
          return {
            visible: win.isVisible(),
            pid: process.pid,
            bounds: win.getBounds(),
            workArea: screen.getPrimaryDisplay().workArea,
          }
        })
        const discovered = await capture()
        console.log('Native test window', targetInfo, 'Windows returned', discovered.length, 'apps')
        const window = discovered.find((row) => row.target.toLowerCase() === electronPath.toLowerCase())
        assert.ok(window, 'The test window should be visible to the capture helper')
        const { workArea } = targetInfo
        const x = workArea.x + Math.max(0, Math.min(40, workArea.width - window.bounds.width))
        const y = workArea.y + Math.max(0, Math.min(45, workArea.height - window.bounds.height))
        const placed = await place({ ...window, bounds: { ...window.bounds, x, y, maximized: false } })
        assert.equal(placed, true)
        const after = (await capture()).find((row) => row.target === window.target)
        console.log('Saved location', x, y, 'actual', after?.bounds)
        assert.ok(
          after && Math.abs(after.bounds.x - x) < 10 && Math.abs(after.bounds.y - y) < 10,
          'The test window should move to its saved position',
        )
        console.log('✓ Captured and repositioned the Windows test window')
      }
    }
    assert.deepEqual(errors, [])
    console.log('✓ Restart persistence, task completion, examples, graph navigation and small window')
  } finally {
    if (app) await app.close()
    await fs.rm(tmp, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 })
  }
}
main().catch((err) => {
  console.error(err)
  process.exitCode = 1
})
