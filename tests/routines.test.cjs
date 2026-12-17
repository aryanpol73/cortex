const test = require('node:test')
const assert = require('node:assert/strict')
const { EventEmitter } = require('node:events')
const fs = require('node:fs')
const path = require('node:path')
const os = require('node:os')
const { createCore } = require('../desktop/core.cjs')
const { createSpeech } = require('../desktop/speech.cjs')
const { nextTime, interpret } = require('../desktop/routines.cjs')

test('spoken reminders are local drafts, with local weekday scheduling', () => {
  const s = { active: 'project', routines: [] }
  const ask = (q) => interpret(q, s, 1000)
  assert.equal(ask('Hey Cortex, remind me in ten minutes to review Notes.').rule.at, 601000)
  assert.equal(ask('Remind me to rest in an hour').rule.at, 3601000)
  assert.equal(ask('Remind me to rest in zero minutes').kind, 'answer')
  const r = ask('Remind me to review notes every weekday at 9 a.m.').rule
  assert.equal(r.time, '09:00')
  assert.equal(nextTime(r, +new Date(2026, 11, 18, 9)), +new Date(2026, 11, 21, 9))
  assert.equal(s.routines.length, 0)
})
test('restart catches up once, persists receipts and shares no pending actions with the shell', async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cortex-clock-'))
  const delivered = []
  const open = () =>
    createCore(path.join(dir, 'state.db'), {
      deliver: (event, voice) => delivered.push([event.name, voice]),
    })
  let c = open()
  t.after(() => {
    c.close()
    fs.rmSync(dir, { recursive: true, force: true })
  })
  const { rule } = await c.call('ask', { query: 'Remind me to stretch in ten minutes' })
  assert.equal((await c.call('state')).routines.length, 0)
  await c.call('saveRoutine', { ...rule, speak: true })
  c.close()
  c = open()
  await c.tick(rule.at - 1)
  assert.equal(delivered.length, 0)
  await Promise.all([c.tick(rule.at, true), c.tick(rule.at)])
  const s = await c.call('state')
  assert.deepEqual(delivered, [['stretch', true]])
  assert.equal(s.tasks.length, 1)
  assert.equal(s.routines[0].enabled, false)
  await c.call('readReceipt', { id: s.inbox[0].id })
  c.close()
  c = open()
  await c.tick(rule.at + 999999, true)
  assert.equal((await c.call('state')).inbox[0].read, true)
  assert.equal(delivered.length, 1)
})
test('switch and startup routines only queue moves and launches, and never duplicate open tasks', async (t) => {
  const folders = [process.cwd(), path.resolve('src')]
  const calls = []
  const c = createCore(':memory:', { pick: () => folders.shift(), openPath: () => calls.push('open') })
  t.after(() => c.close())
  const ws = await c.call('create')
  await c.call('create')
  const rule = {
    ws,
    name: 'Wrap-up',
    message: 'Review notes',
    trigger: 'switch',
    steps: ['task', 'snapshot', 'brief', 'restore', 'organize'],
  }
  await assert.rejects(c.call('saveRoutine', { ...rule, steps: ['shell'] }))
  await c.call('saveRoutine', rule)
  await c.call('select', { ws })
  await c.call('select', { ws })
  const s = await c.call('state')
  assert.equal(s.inbox.length, 1)
  assert.equal(s.workspaces.find((w) => w.id === ws).snapshots.length, 1)
  assert.deepEqual(s.inbox[0].review, ['restore', 'organize'])
  const { id } = (await c.call('ask', { query: 'Run wrap up' })).rule
  await c.call('toggleRoutine', { id })
  await assert.rejects(c.call('runRoutine', { id }))
  await c.call('saveRoutine', { ...rule, name: 'Start', trigger: 'startup' })
  await c.tick(Date.now(), true)
  assert.equal((await c.call('state')).tasks.length, 1)
  assert.equal((await c.call('state')).inbox.length, 2)
  assert.deepEqual(calls, [])
  await c.call('disconnect', { ws })
  assert.deepEqual((await c.call('state')).inbox, [])
  assert.deepEqual((await c.call('state')).routines, [])
})
test('speech cancellation drops late responses and treats user text as data', async () => {
  let ready = 0,
    killed = 0
  const children = []
  const speech = createSpeech({
    system: 'win32',
    ready: () => ready++,
    launch: (exe, args, options, cb) => {
      const child = {
        stdout: new EventEmitter(),
        kill() {
          killed++
        },
        cb,
        args,
        payload: JSON.parse(options.env.CORTEX_SPEECH_INPUT),
      }
      children.push(child)
      return child
    },
  })
  const first = speech.listen({ workspaces: [], routines: [{ name: 'Morning focus', enabled: true }] })
  assert.ok(children[0].payload.phrases.includes('run Morning focus'))
  children[0].stdout.emit('data', 'READY\n')
  assert.equal(ready, 1)
  assert.equal(await speech.speak('background', true), null)
  speech.stop()
  assert.equal(await first, null)
  assert.equal(killed, 1)
  const value = "review 'notes' $env:TEMP"
  const next = speech.speak(value)
  children[0].cb(null, '{"text":"late"}')
  assert.equal(children[1].payload.text, value)
  assert.ok(!children[1].args.join(' ').includes(value))
  children[1].cb(null, '{"ok":true}')
  assert.deepEqual(await next, { ok: true })
  await assert.rejects(
    createSpeech({ system: 'linux' }).listen({ workspaces: [], routines: [] }),
    /Windows/,
  )
})
if (process.platform === 'win32')
  test('native offline speech synthesis to memory', async () => {
    const result = await createSpeech().probe()
    assert.ok(result.bytes > 44)
    console.log('Windows speech', result)
  })
