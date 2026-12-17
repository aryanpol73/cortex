const path = require('node:path')

// Content-based nearest neighbors. Derive the training examples from shortcuts
// and snapshots already saved by the user. No file contents or background watchers.
function features(tags, files) {
  const v = new Map()
  for (const tag of tags) v.set('#' + tag.toLowerCase(), 2)
  const counts = new Map()
  for (const file of files) {
    const ext = path.extname(file).toLowerCase()
    if (ext) counts.set(ext, (counts.get(ext) || 0) + 1)
  }
  for (const [ext, n] of counts) v.set(ext, Math.min(2, 1 + Math.log10(n)))
  return v
}
const length = (v) => Math.hypot(...v.values())
function recommendations(s, w, files) {
  const existing = new Set(w.items.filter((i) => i.type === 'app').map((i) => i.target))
  const query = features(
    w.tags,
    files.map((f) => f.name),
  )
  const result = new Map()
  for (const other of s.workspaces) {
    const saved = [...other.items, ...other.snapshots.flatMap((snap) => snap.items)]
    const apps = new Map()
    for (const item of saved)
      if (item.type === 'app' && !existing.has(item.target) && !apps.has(item.target))
        apps.set(item.target, item)
    if (!apps.size) continue
    const v = features(other.tags, new Set(saved.filter((i) => i.type === 'file').map((i) => i.target)))
    const common = [...v.keys()].filter((k) => query.has(k))
    const same = other.id === w.id
    if (!same && !common.length) continue
    const score = same
      ? 1.1
      : common.reduce((a, k) => a + query.get(k) * v.get(k), 0) / (length(query) * length(v))
    if (score < 0.16) continue
    for (const item of apps.values()) {
      if ((result.get(item.target)?.score || 0) >= score) continue
      result.set(item.target, {
        item,
        reason: same ? 'From a saved snapshot' : other.name + ' · ' + common.slice(0, 3).join(', '),
        score,
      })
    }
  }
  return [...result.values()].sort((a, b) => b.score - a.score).slice(0, 4)
}
module.exports = { recommendations }
