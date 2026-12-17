const path = require('node:path')
const fs = require('node:fs/promises')
const { makeWorkspace, log, fileItem, live, id, now } = require('./store.cjs')

// Create real, editable files in a dedicated directory. Never reset a user's edits.
async function sample(s, profile) {
  const base = path.join(profile, 'Examples')
  const projects = [
    [
      'Orbit Mobile',
      2,
      ['Product', 'Mobile'],
      {
        'Launch notes.md': '# Orbit Mobile\n\nValidate offline reading on a slow network.\n',
        'Research.csv': 'Topic,Interviews\nBookmarks,12\nNavigation,9\n',
      },
    ],
    [
      'Field Notes',
      3,
      ['Research', 'Editorial'],
      {
        'Interview guide.txt': 'What was the last thing you saved to read later?\n',
        'Reading list.md': '# Reading list\n\nLocal-first software\nInformation retrieval\n',
      },
    ],
    [
      'Atlas Studio',
      0,
      ['Product', 'Research'],
      {
        'Design brief.md': '# Atlas Studio\n\nA tool for teams to collect and share references.\n',
        'Color palette.csv': 'Token,Hex\nIris,#9F93FF\nMint,#71DCC3\n',
        'Research notes.txt': 'Faster navigation and a consistent reading experience.\n',
        'Release checklist.md': '# Release\n\n- Test contrast\n- Test keyboard navigation\n',
      },
    ],
  ]
  const created = []
  for (const [name, tint, tags, files] of projects) {
    const root = path.join(base, name)
    await fs.mkdir(root, { recursive: true })
    const canonical = await fs.realpath(root)
    if (s.workspaces.some((w) => w.root === canonical)) continue
    const w = makeWorkspace(name, canonical, tint)
    if (s.workspaces.some((other) => other.name.toLowerCase() === name.toLowerCase()))
      w.name += ' (example ' + w.id.slice(0, 4) + ')'
    w.tags = tags
    w.example = true
    for (const [file, text] of Object.entries(files)) {
      try {
        await fs.writeFile(path.join(root, file), text, { flag: 'wx' })
      } catch (e) {
        if (e.code !== 'EEXIST') throw e
      }
    }
    w.items = Object.keys(files).slice(0, 2).map(fileItem)
    w.snapshots = [
      {
        id: id(),
        name: 'Starting point',
        note: 'Check the brief and review the open tasks.',
        time: now(),
        items: live(w),
      },
    ]
    s.workspaces.unshift(w)
    s.active = w.id
    created.push(w)
  }
  for (const [index, title] of [
    [0, 'Review the onboarding flow'],
    [3, 'Prepare the interview questions'],
    [2, 'Test offline reading'],
    [0, 'Update the design tokens'],
  ]) {
    const w = created.find((w) => w.tint === index)
    if (w) s.tasks.push({ id: id(), title, ws: w.id, done: false, created: now() })
  }
  if (created.length) log(s, 'Added example workspaces')
}
module.exports = { sample }
