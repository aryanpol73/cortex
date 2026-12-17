const path = require('node:path')
const routines = require('./routines.cjs')
const clock = Symbol('clock')
const fs = require('node:fs/promises')
const { scan, entry, directory, canOpen, planMoves, moveOne, check } = require('./files.cjs')
const {
  openStore,
  makeWorkspace,
  fileItem,
  live,
  clean,
  id,
  log,
  now,
  unique,
  remap,
} = require('./store.cjs')
const { application } = require('./windows.cjs')
const assistant = require('./assistant.cjs')
const { recommendations } = require('./recommend.cjs')
const { sample } = require('./sample.cjs')

function resolveWorkspace(s, key = s.active) {
  const w = s.workspaces.find((x) => x.id === key)
  check(w, 'Connect a workspace first.')
  return w
}
function urlItem(input) {
  const u = new URL(clean(input, 2048))
  check(
    ['http:', 'https:'].includes(u.protocol) && !u.username && !u.password,
    'Use a web link without credentials.',
  )
  return { id: id(), name: u.hostname, type: 'link', target: u.href }
}
async function validate(w, item) {
  if (item.type === 'folder') return directory(w.root)
  if (item.type === 'file') {
    check(canOpen(item.target), 'Use Show in folder for this file type.')
    await entry(w.root, item.target)
    return path.join(w.root, item.target)
  }
  if (item.type === 'link') return urlItem(item.target).target
  check(item.type === 'app')
  const current = await application(item.target)
  check(
    current.stamp === item.stamp && current.target === item.target,
    'App changed. Remove it and attach the current version.',
  )
  return item.target
}

function createCore(filename, platform) {
  const store = openStore(filename)
  const plans = new Map()
  function persist(s, events = []) {
    if (
      s.active &&
      s.active !== store.data.active &&
      s.workspaces.some((w) => w.id === store.data.active)
    )
      events.push(...routines.processEvent(s, 'switch', now(), s.active))
    store.save(s)
    for (const event of events) {
      try {
        platform.deliver?.(event, s.routines.find((r) => r.id === event.rule)?.speak)
      } catch {
        /* Saved in inbox even if desktop notifications are unavailable. */
      }
    }
  }
  let windows = []
  const task = (s, key) => {
    const t = s.tasks.find((t) => t.id === key)
    check(t, 'Task not found')
    return t
  }
  function createPlan(info, rows, skipped, privateData) {
    const token = id()
    while (plans.size >= 15) plans.delete(plans.keys().next().value)
    plans.set(token, { ...privateData, expires: now() + 300000, state: store.data, count: rows.length })
    return { ...info, token, rows, skipped }
  }
  async function prepare(s, p) {
    if (p.kind === 'add' || p.kind === 'complete') {
      const t =
        p.kind === 'add'
          ? {
              id: id(),
              title: clean(p.title, 220),
              ws: p.ws ? resolveWorkspace(s, p.ws).id : null,
              done: false,
              created: now(),
            }
          : task(s, p.task)
      return createPlan(
        { title: p.kind === 'add' ? 'Add task' : 'Complete task', kind: p.kind },
        [{ label: t.title, detail: s.workspaces.find((w) => w.id === t.ws)?.name || 'Personal' }],
        [],
        { kind: p.kind, task: t },
      )
    }
    const w = resolveWorkspace(s, p.ws)
    if (p.kind === 'organize' || p.kind === 'undo') {
      let undo
      if (p.kind === 'undo') {
        undo = s.activity.find((e) => e.id === p.event && e.ws === w.id && e.moves?.length)
        check(undo, 'There are no more moves to undo.')
      }
      const { moves, skipped } = await planMoves(w.root, undo?.moves)
      return createPlan(
        { title: undo ? 'Undo file moves' : 'Organize files', kind: p.kind, workspace: w.name },
        moves.map((m) => ({ label: m.from, detail: m.to })),
        skipped,
        { kind: p.kind, ws: w.id, moves, event: undo?.id },
      )
    }
    let items, snap
    if (p.kind === 'restore') {
      if (p.snapshot) {
        snap = w.snapshots.find((x) => x.id === p.snapshot)
        check(snap, 'Snapshot not found.')
      }
      items = snap?.items || live(w)
    } else if (p.kind === 'open') {
      const item = p.rel ? fileItem(clean(p.rel, 2000)) : live(w).find((i) => i.id === p.item)
      check(item, 'Shortcut not found')
      items = [item]
    } else throw new Error('Unknown action')
    const ready = [],
      skipped = []
    for (const item of items) {
      try {
        ready.push({ item, target: await validate(w, item) })
      } catch (error) {
        skipped.push({ name: item.name, reason: error.message })
      }
    }
    return createPlan(
      {
        title: p.kind === 'restore' ? 'Resume workspace' : 'Open item',
        kind: p.kind,
        workspace: w.name,
        subtitle: snap?.name,
      },
      ready.map(({ item, target }) => ({
        label: item.name,
        detail: target,
        type: item.type,
        positioned: !!item.bounds,
      })),
      skipped,
      { kind: p.kind, ws: w.id, ready },
    )
  }
  async function confirm(s, p) {
    const plan = plans.get(p.token)
    plans.delete(p.token)
    check(
      plan && plan.expires >= now() && plan.state === store.data,
      'This preview expired. Review the action again.',
    )
    check(
      Array.isArray(p.selected) && p.selected.length && p.selected.length <= plan.count,
      'Select an item.',
    )
    const selected = [...new Set(p.selected)]
    check(selected.every((i) => Number.isInteger(i) && i >= 0 && i < plan.count))
    const failures = []
    if (plan.kind === 'add' || plan.kind === 'complete') {
      const t = plan.task
      if (plan.kind === 'add') s.tasks.unshift(t)
      else task(s, t.id).done = true
      log(
        s,
        plan.kind === 'add' ? 'Added a task' : 'Completed a task',
        s.workspaces.find((w) => w.id === t.ws),
      )
      store.save(s)
      return { message: 'Task ' + (plan.kind === 'add' ? 'added' : 'completed'), failures }
    }
    const w = resolveWorkspace(s, plan.ws)
    let count = 0
    if (plan.moves) {
      const original = s.activity.find((e) => e.id === plan.event)
      let event
      for (const i of selected) {
        const m = plan.moves[i]
        try {
          await moveOne(w.root, m)
        } catch (e) {
          failures.push(m.from + ' · ' + e.message)
          continue
        }
        remap(w, m.from, m.to)
        if (!event) event = log(s, '', w, { moves: [] })
        if (original) original.moves = original.moves.filter((x) => x.to !== m.from)
        else event.moves.push(m)
        count++
        event.title =
          (original ? 'Undid moves for ' : 'Organized ') + count + ' file' + (count === 1 ? '' : 's')
        // Persist the undo trail after every completed move, even within partial batches.
        store.save(structuredClone(s))
      }
      return { message: count + ' file' + (count === 1 ? '' : 's') + ' moved', failures }
    }
    const positioning = []
    for (const i of selected) {
      const { item } = plan.ready[i]
      try {
        const target = await validate(w, item)
        if (item.type === 'link') await platform.openLink(target)
        else if (item.type === 'app' && platform.openApp) await platform.openApp(target)
        else await platform.openPath(target)
        if (item.bounds) positioning.push(item)
        if (item.type === 'file')
          w.recent = [item.target, ...w.recent.filter((x) => x !== item.target)].slice(0, 12)
        count++
      } catch (err) {
        failures.push(item.name + ' · ' + err.message)
      }
    }
    if (count) {
      w.last = now()
      s.active = w.id
      log(
        s,
        plan.kind === 'restore'
          ? 'Resumed ' + count + ' item' + (count === 1 ? '' : 's')
          : 'Opened ' + plan.ready[selected[0]].item.name,
        w,
      )
      persist(s)
    }
    for (const item of positioning) {
      if (!(await platform.place(item)))
        failures.push(item.name + ' opened, but window placement was unavailable.')
    }
    return { message: count + ' item' + (count === 1 ? '' : 's') + ' opened', failures }
  }
  async function dispatch(method, p = {}) {
    const s = structuredClone(store.data)
    s.routines ??= []
    s.inbox ??= []
    const workspace = () => resolveWorkspace(s, p.ws)
    switch (method) {
      case clock: {
        const events = routines.processEvent(s, p.startup ? 'startup' : 'tick', p.time)
        if (events.length) persist(s, events)
        return events
      }
      case 'saveRoutine':
      case 'readReceipt':
      case 'runRoutine':
      case 'toggleRoutine':
      case 'removeRoutine': {
        const events = routines.update(s, method, p, now())
        persist(s, events)
        return events[0] || true
      }
      case 'voiceSettings': {
        s.voice = { reply: p.reply === true, auto: p.auto === true }
        break
      }
      case 'state':
        return {
          voice: { reply: true, auto: false },
          ...s,
          platform: process.platform,
          profile: platform.profile,
          versionName: platform.version,
        }
      case 'scan':
        return scan(workspace().root)
      case 'recommend': {
        const w = workspace()
        const { files } = await scan(w.root).catch(() => ({ files: [] }))
        return recommendations(s, w, files).map(({ item, reason }) => ({ item, reason }))
      }
      case 'prepare':
        return prepare(s, p)
      case 'confirm':
        return confirm(s, p)
      case 'capture':
        windows = await platform.capture()
        return windows
      case 'models':
        return assistant.models()
      case 'ask': {
        const q = clean(p.query, 600)
        const routine = routines.interpret(q, s, now())
        if (routine) return routine
        let intent = assistant.localIntent(q, s)
        if (!intent && s.settings.model) {
          try {
            intent = await assistant.askModel(q, s)
          } catch {
            return {
              kind: 'answer',
              text: 'The local model could not answer. Check Ollama in Settings, or try “What was I working on?”',
            }
          }
        }
        if (!intent) return { kind: 'search', text: q }
        if (intent.kind === 'brief') {
          const w = s.workspaces.find((w) => w.id === intent.ws)
          const results = w ? await scan(w.root).catch(() => null) : null
          return {
            kind: 'answer',
            text:
              assistant.brief(w, s, results?.files || []) +
              (w && !results ? '\n\nFolder unavailable.' : ''),
          }
        }
        if (intent.kind === 'lookup') {
          const w = resolveWorkspace(s, intent.ws)
          const { files } = await scan(w.root)
          const key = intent.text.toLowerCase()
          const matches = files.filter((f) => [f.name, f.rel].some((x) => x.toLowerCase() === key))
          if (matches.length !== 1 || !matches[0].openable) return { kind: 'search', text: intent.text }
          intent = { kind: 'open', ws: w.id, rel: matches[0].rel }
        }
        if (['open', 'add', 'complete', 'organize', 'restore'].includes(intent.kind))
          return { kind: 'plan', plan: await prepare(s, intent) }
        return intent
      }
      case 'reveal': {
        const w = workspace()
        await entry(w.root, p.rel)
        return platform.reveal(path.join(w.root, p.rel))
      }
      case 'create': {
        const selected = await platform.pick('folder')
        if (!selected) return null
        const root = await fs.realpath(selected)
        await directory(root)
        check(root !== path.parse(root).root, 'Choose a project folder instead of a whole drive.')
        check(!s.workspaces.some((w) => w.root === root), 'This folder is already connected.')
        let name = path.basename(root).slice(0, 90),
          suffix = 1
        while (s.workspaces.some((w) => w.name.toLowerCase() === name.toLowerCase()))
          name = path.basename(root).slice(0, 90) + ' ' + ++suffix
        const w = makeWorkspace(name, root, s.workspaces.length)
        s.workspaces.unshift(w)
        s.active = w.id
        log(s, 'Connected workspace', w)
        break
      }
      case 'select': {
        const w = workspace()
        s.active = w.id
        w.last = now()
        break
      }
      case 'edit': {
        const w = workspace()
        const name = clean(p.name)
        check(
          !s.workspaces.some((t) => t.id !== w.id && t.name.toLowerCase() === name.toLowerCase()),
          'Workspace name already exists.',
        )
        check(
          Array.isArray(p.tags) &&
            p.tags.length <= 10 &&
            Number.isInteger(p.tint) &&
            p.tint >= 0 &&
            p.tint < 6,
        )
        Object.assign(w, {
          name,
          tags: [...new Set(p.tags.map((x) => clean(x, 32)))],
          tint: p.tint,
          pinned: !!p.pinned,
        })
        break
      }
      case 'disconnect':
      case 'clearExamples': {
        const removed =
          method === 'clearExamples'
            ? s.workspaces.filter((w) => w.example).map((w) => w.id)
            : [workspace().id]
        s.workspaces = s.workspaces.filter((w) => !removed.includes(w.id))
        s.tasks = s.tasks.filter((t) => !removed.includes(t.ws))
        s.routines = s.routines.filter((r) => !removed.includes(r.ws))
        s.inbox = s.inbox.filter((r) => !removed.includes(r.ws))
        s.activity = s.activity.filter((t) => !removed.includes(t.ws))
        if (removed.includes(s.active)) s.active = s.workspaces[0]?.id || null
        break
      }
      case 'sample':
        await sample(s, platform.profile)
        break
      case 'attach': {
        const w = workspace()
        let item
        if (p.type === 'link') item = urlItem(p.target)
        else if (p.type === 'file') {
          item = fileItem(clean(p.rel, 2000))
          await validate(w, item)
        } else if (p.type === 'suggestion') {
          const { files } = await scan(w.root).catch(() => ({ files: [] }))
          const match = recommendations(s, w, files).find((r) => r.item.id === p.item)
          check(match, 'Refresh the suggested apps.')
          await validate(w, match.item)
          item = await application(match.item.target)
        } else {
          check(p.type === 'app')
          const picked = await platform.pick('app')
          if (!picked) return null
          item = await application(picked)
        }
        check(w.items.length < 60, 'This workspace already has 60 shortcuts.')
        check(unique([...w.items, item]).length > w.items.length, 'This shortcut is already saved.')
        w.items.push(item)
        log(s, 'Saved ' + item.name, w)
        break
      }
      case 'detach': {
        const w = workspace()
        w.items = w.items.filter((i) => i.id !== p.item)
        w.recent = w.recent.filter((r) => r !== p.rel)
        break
      }
      case 'snapshot': {
        const w = workspace()
        check(Array.isArray(p.windows) && Array.isArray(p.keys))
        const apps = windows.filter((i) => p.windows.includes(i.id))
        check(apps.length === p.windows.length, 'Refresh the running apps list.')
        const selected = live(w).filter((i) => p.keys.includes(i.type + '|' + i.target))
        const items = unique([...apps, ...selected])
        check(items.length && items.length <= 80, 'Select between 1 and 80 items.')
        check(w.snapshots.length < 50, 'Remove an older snapshot to free up space.')
        const snap = {
          id: id(),
          name: clean(p.name),
          note: p.note ? clean(p.note, 360) : '',
          items,
          time: now(),
        }
        w.snapshots.unshift(snap)
        w.last = now()
        log(s, 'Saved snapshot · ' + snap.name, w)
        windows = []
        break
      }
      case 'removeSnapshot': {
        const w = workspace()
        w.snapshots = w.snapshots.filter((x) => x.id !== p.snapshot)
        break
      }
      case 'addTask':
      case 'editTask': {
        const fields = { title: clean(p.title, 220), ws: p.ws ? workspace().id : null }
        if (method === 'addTask') s.tasks.unshift({ id: id(), created: now(), done: false, ...fields })
        else Object.assign(task(s, p.task), fields)
        log(s, method === 'addTask' ? 'Added a task' : 'Edited a task', p.ws ? workspace() : null)
        break
      }
      case 'toggleTask': {
        const t = task(s, p.task)
        t.done = !t.done
        log(
          s,
          t.done ? 'Completed a task' : 'Reopened a task',
          s.workspaces.find((w) => w.id === t.ws),
        )
        break
      }
      case 'removeTask':
        s.tasks = s.tasks.filter((t) => t.id !== p.task)
        break
      case 'settings': {
        const model = p.model ? clean(p.model, 140) : ''
        if (model && model !== s.settings.model)
          check((await assistant.models()).includes(model), 'Choose an installed local model.')
        s.settings = { name: p.name ? clean(p.name, 40) : '', model }
        break
      }
      default:
        throw new Error('Unsupported request')
    }
    persist(s)
    return s.active || true
  }
  // Wait for each write before accepting the next operation. Avoid losing edits during native dialogs.
  let queue = Promise.resolve()
  return {
    call(method, p) {
      const work = queue.then(() => dispatch(method, p))
      queue = work.catch(() => {})
      return work
    },
    tick(time = now(), startup = false) {
      return this.call(clock, { time, startup })
    },
    close() {
      store.close()
    },
  }
}
module.exports = { createCore }
