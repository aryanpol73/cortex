const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs/promises')
const path = require('node:path')
const os = require('node:os')
const { createCore } = require('../desktop/core.cjs')
const { scan, entry, planMoves, moveOne } = require('../desktop/files.cjs')
const { askModel, localIntent } = require('../desktop/assistant.cjs')

async function setup(t) {
  const profile = await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(), 'cortex-')))
  const root = path.join(profile, 'Studio')
  await fs.mkdir(root)
  const opened = []
  let selected = root
  const services = {
    profile,
    pick: async () => selected,
    capture: async () => [],
    openPath: async (p) => opened.push(p),
    openLink: async (p) => opened.push(p),
  }
  const db = path.join(profile, 'state.db')
  let core = createCore(db, services)
  const call = (...args) => core.call(...args)
  t.after(async () => {
    core.close()
    await fs.rm(profile, { recursive: true, force: true })
  })
  const ws = await call('create')
  const write = (name, text = 'some content') => fs.writeFile(path.join(root, name), text)
  const apply = (plan, selected = plan.rows.map((_, i) => i)) =>
    call('confirm', { token: plan.token, selected })
  return {
    call,
    apply,
    write,
    ws,
    opened,
    root,
    profile,
    reopen() {
      core.close()
      core = createCore(db, services)
    },
    pick(name) {
      selected = name
    },
  }
}

test('persists tasks and selected workspaces across launches', async (t) => {
  const { call, ws, reopen } = await setup(t)
  await Promise.all(['one', 'two'].map((title) => call('addTask', { title, ws })))
  reopen()
  const s = await call('state')
  assert.equal(s.tasks.length, 2)
  assert.equal(s.active, ws)
  await call('toggleTask', { task: s.tasks[0].id })
  await call('disconnect', { ws })
  assert.equal((await call('state')).tasks.length, 0)
})
test('scans by type without moving or reading file contents', async (t) => {
  const { write, root } = await setup(t)
  await Promise.all(
    [
      'test.pdf',
      '.secret',
      'server.js',
      'notes.csv',
      'token.pem',
      'README.md',
      'setup.exe',
      'Desktop.ini',
    ].map((x) => write(x)),
  )
  await fs.mkdir(path.join(root, 'node_modules'))
  await write('node_modules/sample.png')
  const { files } = await scan(root)
  assert.equal(files.length, 5)
  assert.deepEqual(
    files
      .filter((f) => f.movable)
      .map((f) => f.name)
      .sort(),
    ['notes.csv', 'test.pdf'],
  )
  assert.equal(files.find((f) => f.name === 'server.js').openable, false)
  assert.equal(files.find((f) => f.name === 'setup.exe').openable, false)
  assert.equal(JSON.stringify(files).includes('some content'), false)
})
test('linked directories and traversal cannot escape the selected root', async (t) => {
  const { root, profile, write } = await setup(t)
  await write('a.pdf')
  await fs.symlink(profile, path.join(root, 'Documents'), 'junction')
  assert.equal((await planMoves(root)).moves.length, 0)
  await assert.rejects(entry(root, '../state.db'))
  await assert.rejects(entry(root, path.join('Documents', 'state.db')))
  await assert.rejects(entry(root, path.join(profile, 'state.db')))
})
test('organize and undo remap saved and live items', async (t) => {
  const { call, apply, write, ws, root, opened } = await setup(t)
  await write('logo.png')
  await call('attach', { ws, type: 'file', rel: 'logo.png' })
  await call('snapshot', { name: 'MVP', keys: ['file|logo.png'], windows: [] })
  const move = await call('prepare', { kind: 'organize' })
  assert.equal(await fs.readFile(path.join(root, 'logo.png'), 'utf8'), 'some content')
  await apply(move)
  const s = await call('state')
  const snap = s.workspaces[0].snapshots[0]
  assert.equal(snap.items[0].target, path.join('Images', 'logo.png'))
  await apply(await call('prepare', { kind: 'restore', snapshot: snap.id }))
  assert.deepEqual(opened, [path.join(root, 'Images', 'logo.png')])
  await apply(await call('prepare', { kind: 'undo', event: s.activity[0].id }))
  assert.equal((await call('state')).workspaces[0].items[0].target, 'logo.png')
  assert.equal(await fs.readFile(path.join(root, 'logo.png'), 'utf8'), 'some content')
})
test('no clobber on an existing destination, including races', async (t) => {
  const { write, root } = await setup(t)
  await write('x.pdf')
  const { moves } = await planMoves(root)
  await fs.mkdir(path.join(root, 'Documents'))
  await write('Documents/x.pdf', 'different')
  await assert.rejects(moveOne(root, moves[0]))
  assert.equal((await planMoves(root)).skipped.length, 1)
  assert.equal(await fs.readFile(path.join(root, 'Documents', 'x.pdf'), 'utf8'), 'different')
})
test('changed files are skipped at apply time and during undo', async (t) => {
  const { call, apply, write, ws } = await setup(t)
  await write('a.txt')
  await write('b.txt')
  const plan = await call('prepare', { kind: 'organize' })
  await write('a.txt', 'changed')
  assert.equal((await apply(plan)).failures.length, 1)
  await write('Documents/b.txt', 'edited since')
  const undo = await call('prepare', { kind: 'undo', ws, event: (await call('state')).activity[0].id })
  assert.equal(undo.rows.length, 0)
  assert.equal(undo.skipped.length, 1)
})
test('restore is selective, single-use, and cannot open arbitrary paths', async (t) => {
  const { call, apply, opened, write } = await setup(t)
  await write('test.exe')
  await call('attach', { type: 'link', target: 'https://example.org/docs' })
  await assert.rejects(call('attach', { type: 'link', target: 'file:///tmp/bad' }))
  await assert.rejects(call('attach', { type: 'link', target: 'javascript:alert(1)' }))
  await assert.rejects(call('attach', { type: 'file', rel: 'test.exe' }))
  const plan = await call('prepare', { kind: 'restore' })
  assert.equal(opened.length, 0)
  await apply(plan, [1])
  assert.deepEqual(opened, ['https://example.org/docs'])
  await assert.rejects(apply(plan))
  await assert.rejects(call('confirm', { token: 'invented', selected: [0], target: 'test.exe' }))
})
test('edits invalidate previews and missing files produce skipped rows', async (t) => {
  const { call, apply, write, root } = await setup(t)
  await write('draft.md')
  await call('attach', { type: 'file', rel: 'draft.md' })
  const plan = await call('prepare', { kind: 'restore' })
  await call('addTask', { title: 'Work' })
  await assert.rejects(apply(plan))
  await fs.unlink(path.join(root, 'draft.md'))
  const preview = await call('prepare', { kind: 'restore' })
  assert.equal(preview.skipped.length, 1)
})
test('natural language requests produce reviewable plans with no side effects', async (t) => {
  const { call, apply, opened, ws } = await setup(t)
  const ask = (query) => call('ask', { query })
  const { plan } = await ask('remind me to review notes in Studio')
  assert.equal((await call('state')).tasks.length, 0)
  await apply(plan)
  const { tasks } = await call('state')
  assert.equal(tasks[0].ws, ws)
  assert.equal(tasks[0].title, 'review notes')
  assert.match((await ask('Where did I leave off?')).text, /review notes/)
  assert.equal((await ask('resume my last workspace')).plan.kind, 'restore')
  assert.equal((await ask('restore unrelated')).kind, 'search')
  assert.equal((await ask('delete all files')).kind, 'search')
  assert.equal(opened.length, 0)
  await apply((await ask('complete review notes')).plan)
  assert.equal((await call('state')).tasks[0].done, true)
})
test('model has a restricted context and cannot return arbitrary commands', async () => {
  const state = {
    settings: { model: 'test' },
    workspaces: [
      {
        ...require('../desktop/store.cjs').makeWorkspace('Studio', '/not-sent'),
        id: 'w',
        items: [{ type: 'app', name: 'Editor', target: 'private' }],
      },
    ],
    tasks: [],
  }
  const mock = (kind) => async (endpoint, body) => {
    assert.equal(endpoint, 'chat')
    assert(!JSON.stringify(body).includes('/not-sent'))
    assert(!JSON.stringify(body).includes('private'))
    return { message: { content: JSON.stringify({ kind, workspace: 'Studio', text: 'hi' }) } }
  }
  await assert.rejects(askModel('run this', state, mock('exec')))
  assert.equal((await askModel('help', state, mock('answer'))).text, 'hi')
  assert.equal(localIntent('open studio', state).ws, 'w')
})
test('example projects are optional and disconnecting leaves actual files untouched', async (t) => {
  const { call, profile } = await setup(t)
  await call('sample')
  await call('sample')
  assert.equal((await call('state')).workspaces.length, 4)
  await call('clearExamples')
  assert.equal((await call('state')).workspaces.length, 1)
  await fs.access(path.join(profile, 'Examples', 'Atlas Studio', 'Design brief.md'))
})
test('open commands resolve approved apps, links and unambiguous local files only', async (t) => {
  const { call, apply, write, root, opened } = await setup(t)
  await write('a file.txt')
  await call('attach', { type: 'link', target: 'https://example.org/notes' })
  await apply((await call('ask', { query: 'open a file.txt' })).plan)
  await apply((await call('ask', { query: 'open example.org' })).plan)
  assert.deepEqual(opened, [path.join(root, 'a file.txt'), 'https://example.org/notes'])
  assert.equal((await call('ask', { query: 'open ../state.db' })).kind, 'search')
  assert.equal((await call('ask', { query: 'launch arbitrary.exe' })).kind, 'search')
})
test('app suggestions use saved file types and deduplicate targets', async (t) => {
  const { call, ws, pick, root, profile, write, opened } = await setup(t)
  await write('one.md')
  await call('attach', { type: 'file', rel: 'one.md' })
  const executable = path.join(root, process.platform === 'darwin' ? 'Editor.app' : 'Editor.exe')
  if (process.platform === 'darwin') await fs.mkdir(executable)
  else await fs.writeFile(executable, 'stub', { mode: 0o755 })
  pick(executable)
  await call('attach', { type: 'app', ws })
  const other = path.join(profile, 'Other')
  await fs.mkdir(other)
  pick(other)
  await call('create')
  assert.equal((await call('recommend')).length, 0)
  await fs.writeFile(path.join(other, 'plan.md'), '')
  const recommendations = await call('recommend')
  assert.equal(recommendations.length, 1)
  assert.match(recommendations[0].reason, /Studio.*\.md/)
  await call('attach', { type: 'suggestion', item: recommendations[0].item.id })
  assert.deepEqual(await call('recommend'), [])
  assert.deepEqual(opened, [])
  assert.equal((await call('ask', { query: 'launch Editor' })).plan.rows[0].type, 'app')
})
