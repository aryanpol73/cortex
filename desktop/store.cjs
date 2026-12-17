const { DatabaseSync } = require('node:sqlite')
const { randomUUID } = require('node:crypto')
const { check } = require('./files.cjs')

const id = () => randomUUID()
const now = () => Date.now()
function clean(value, max = 100) {
  check(
    typeof value === 'string' &&
      value.trim() &&
      value.length <= max &&
      !/[\u0000-\u001f\u007f]/.test(value),
    'Enter a valid value up to ' + max + ' characters.',
  )
  return value.trim()
}
const initial = () => ({
  version: 1,
  workspaces: [],
  tasks: [],
  active: null,
  activity: [],
  settings: { name: '', model: '' },
})
function openStore(filename) {
  const db = new DatabaseSync(filename)
  db.exec('CREATE TABLE IF NOT EXISTS profile (id INTEGER PRIMARY KEY CHECK(id=1), data TEXT NOT NULL)')
  const read = db.prepare('SELECT data FROM profile WHERE id=1')
  const write = db.prepare('INSERT OR REPLACE INTO profile(id, data) VALUES (1, ?)')
  const row = read.get()
  let data = row ? JSON.parse(row.data) : initial()
  check(data.version === 1, 'Unsupported profile version')
  return {
    get data() {
      return data
    },
    save(next) {
      write.run(JSON.stringify(next))
      data = next
    },
    close() {
      db.close()
    },
  }
}
function log(s, title, workspace, details = {}) {
  const event = { id: id(), title, ws: workspace?.id, time: now(), ...details }
  s.activity.unshift(event)
  s.activity = s.activity.slice(0, 200)
  return event
}
function makeWorkspace(name, root, index = 0) {
  return {
    id: id(),
    name: clean(name),
    root,
    tint: index % 6,
    tags: [],
    created: now(),
    last: now(),
    items: [],
    recent: [],
    snapshots: [],
    pinned: true,
  }
}
function fileItem(rel) {
  return { id: id(), type: 'file', name: require('node:path').basename(rel), target: rel }
}
function unique(items) {
  const seen = new Set()
  return items.filter((i) => {
    const key = i.type + '\0' + i.target
    if (seen.has(key)) return false
    seen.add(key)
    return true
  })
}
function live(w) {
  return unique([
    { id: 'root', type: 'folder', name: w.name, target: w.root },
    ...w.items,
    ...w.recent.slice(0, 5).map(fileItem),
  ])
}
function remap(w, from, to) {
  w.recent = w.recent.map((x) => (x === from ? to : x))
  for (const item of [...w.items, ...w.snapshots.flatMap((s) => s.items)]) {
    if (item.type === 'file' && item.target === from) item.target = to
  }
}
module.exports = { id, now, log, clean, openStore, makeWorkspace, fileItem, live, unique, remap }
