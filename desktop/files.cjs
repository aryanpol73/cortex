const fs = require('node:fs/promises')
const path = require('node:path')

const types = {
  Documents: 'pdf txt md doc docx rtf odt ppt pptx xls xlsx odp ods epub',
  Images: 'png jpg jpeg webp gif avif heic tiff tif bmp ico svg',
  Media: 'mp4 webm mov mkv avi wav mp3 ogg flac m4a aac',
  Design: 'fig sketch psd ai xd blend cdr',
  Data: 'csv tsv parquet json jsonl xml sql db sqlite yaml yml',
  Code: 'ts js tsx jsx mjs cjs py rs c cpp h cs java rb go swift kt html css scss php ipynb vue svelte dart',
  Archives: 'zip 7z tar gz rar bz2 xz',
}
const kinds = new Map(
  Object.entries(types).flatMap(([group, ext]) => ext.split(' ').map((x) => [x, group])),
)
const skipDirs = new Set([
  'node_modules',
  'target',
  'dist',
  'out',
  'build',
  'coverage',
  'vendor',
  'venv',
  '__pycache__',
  'appdata',
  '$recycle.bin',
  'system volume information',
])
const sensitive =
  /^(?:\.|~\$|desktop\.ini$|thumbs\.db$|id_(?:rsa|ed25519|ecdsa)|credentials\b|secrets?\b)|\.(?:pem|key|kdbx|pfx|p12|lnk|url|desktop)$/i
const safeOpen = new Set(
  'pdf txt md docx xlsx pptx odt ods rtf csv tsv jpg jpeg webp png avif bmp gif ico tif tiff heic mp4 webm mov mkv avi wav mp3 ogg flac m4a aac zip 7z rar gz'.split(
    ' ',
  ),
)
const groupable = new Set(['Documents', 'Images', 'Media', 'Design', 'Archives'])
const reserved =
  /^(readme|contributing|code_of_conduct|authors|security|license|changelog|requirements|notice|changes|robots|sitemap|favicon|manifest)(\.|$)/i
const extension = (name) => path.extname(name).slice(1).toLowerCase()
const category = (name) => kinds.get(extension(name)) || 'Other'
const canMove = (name) =>
  (groupable.has(category(name)) || ['csv', 'tsv'].includes(extension(name))) &&
  !reserved.test(name) &&
  !sensitive.test(name)
const canOpen = (name) => safeOpen.has(extension(name))

function check(value, message = 'Invalid request') {
  if (!value) throw new Error(message)
}
function validRelative(relative) {
  check(
    typeof relative === 'string' && relative && !path.isAbsolute(relative) && !relative.includes('\0'),
  )
  const parts = relative.split(path.sep)
  check(
    parts.every(
      (p) => p && p !== '..' && p !== '.' && !sensitive.test(p) && !skipDirs.has(p.toLowerCase()),
    ),
  )
  if (process.platform === 'win32') check(parts.every((p) => !/[/:]|[ .]$/.test(p)))
  return parts
}
async function directory(root) {
  const canonical = await fs.realpath(root)
  check(
    canonical === root && (await fs.lstat(root)).isDirectory(),
    'Workspace folder moved or replaced. Reconnect it to continue.',
  )
  return root
}
async function entry(root, relative) {
  const parts = validRelative(relative)
  let cursor = await directory(root)
  for (let i = 0; i < parts.length; i++) {
    cursor = path.join(cursor, parts[i])
    const info = await fs.lstat(cursor)
    check(!info.isSymbolicLink(), 'Linked files and folders are skipped')
    if (i === parts.length - 1) {
      check(info.isFile(), 'A regular file is required')
      return info
    }
    check(info.isDirectory())
  }
}
function fingerprint(s) {
  return [s.dev, s.ino, s.size, s.mtimeMs].join('/')
}
async function scan(root) {
  const result = { files: [], limited: false, skipped: 0 }
  await directory(root)
  const queue = ['']
  let dirs = 0,
    visited = 0
  while (queue.length) {
    if (++dirs > 250) {
      result.limited = true
      break
    }
    const sub = queue.shift()
    let handle
    try {
      const dir = path.join(root, sub)
      if ((await fs.realpath(dir)) !== dir) continue
      handle = await fs.opendir(dir)
    } catch {
      result.skipped++
      continue
    }
    for await (const d of handle) {
      if (++visited > 6000 || result.files.length >= 1500) {
        result.limited = true
        queue.length = 0
        break
      }
      if (sensitive.test(d.name) || d.isSymbolicLink()) continue
      const rel = path.join(sub, d.name)
      if (d.isDirectory() && !skipDirs.has(d.name.toLowerCase())) {
        if (rel.split(path.sep).length <= 5 && queue.length < 250) queue.push(rel)
        else result.limited = true
        continue
      }
      if (!d.isFile()) continue
      try {
        const stat = await fs.lstat(path.join(root, rel))
        if (!stat.isFile()) continue
        result.files.push({
          name: d.name,
          rel,
          size: stat.size,
          time: stat.mtimeMs,
          group: category(d.name),
          openable: canOpen(d.name),
          movable: !sub && canMove(d.name),
        })
      } catch {
        result.skipped++
      }
    }
  }
  result.files.sort((a, b) => b.time - a.time || a.rel.localeCompare(b.rel))
  return result
}

async function absent(target) {
  try {
    await fs.lstat(target)
    return false
  } catch (e) {
    if (e.code === 'ENOENT') return true
    throw e
  }
}
async function targetDirectory(root, dest, create) {
  const parts = validRelative(dest)
  check(parts.length <= 2)
  if (parts.length === 1) return
  check(Object.hasOwn(types, parts[0]))
  const parent = path.join(root, parts[0])
  if (await absent(parent)) {
    if (!create) return
    await fs.mkdir(parent)
  }
  check(
    (await fs.lstat(parent)).isDirectory() && (await fs.realpath(parent)) === parent,
    'Destination folder is linked or unavailable',
  )
}

async function planMoves(root, previous = null) {
  const moves = [],
    skipped = []
  const candidates = previous
    ? previous.map((m) => ({ from: m.to, to: m.from, stamp: m.stamp }))
    : (await scan(root)).files
        .filter((f) => f.movable)
        .map((f) => ({ from: f.rel, to: path.join(f.group, f.name) }))
  for (const m of candidates.slice(0, 200)) {
    try {
      const stamp = fingerprint(await entry(root, m.from))
      check(!m.stamp || stamp === m.stamp, 'File changed since the move')
      await targetDirectory(root, m.to, false)
      check(await absent(path.join(root, m.to)), 'Destination exists')
      moves.push({ ...m, stamp })
    } catch (err) {
      skipped.push({ name: m.from, reason: err.message })
    }
  }
  if (candidates.length > 200)
    skipped.push({ name: 'Batch limit', reason: 'Review remaining files in another batch.' })
  return { moves, skipped }
}

// link() creates the destination exclusively. Never overwrite a name that appeared after preview.
// If unlink fails (e.g. a Windows file lock), leave both links and report the error.
async function moveOne(root, m) {
  check(fingerprint(await entry(root, m.from)) === m.stamp, 'Source changed. Review a new plan.')
  await targetDirectory(root, m.to, true)
  const source = path.join(root, m.from)
  const destination = path.join(root, m.to)
  await fs.link(source, destination)
  check(
    fingerprint(await entry(root, m.to)) === m.stamp &&
      fingerprint(await entry(root, m.from)) === m.stamp,
    'File changed. Check both paths.',
  )
  try {
    await fs.unlink(source)
  } catch {
    throw new Error('Both names remain. The original could not be removed.')
  }
}
module.exports = { scan, entry, check, directory, fingerprint, planMoves, moveOne, canOpen }
