const { id, log, live, clean } = require('./store.cjs')
const { check } = require('./files.cjs')
const triggers = ['manual', 'once', 'daily', 'weekdays', 'startup', 'switch']
const actions = ['task', 'snapshot', 'brief', 'restore', 'organize']
const recurring = (trigger) => ['daily', 'weekdays'].includes(trigger)

function nextTime(rule, at) {
  if (rule.trigger === 'once') return rule.at
  if (!recurring(rule.trigger)) return null
  const [hour, minute] = rule.time.split(':').map(Number)
  const d = new Date(at)
  // Advance through local calendar dates, including daylight-saving transitions.
  for (let i = 0; i < 8; i++) {
    const slot = new Date(d.getFullYear(), d.getMonth(), d.getDate() + i, hour, minute)
    if (slot.getTime() > at && (rule.trigger === 'daily' || (slot.getDay() > 0 && slot.getDay() < 6)))
      return slot.getTime()
  }
  throw new Error('Invalid schedule')
}
function lookup(s, key) {
  const rule = s.routines.find((r) => r.id === key)
  check(rule, 'Automation no longer exists.')
  return rule
}
function save(s, p, now) {
  const old = p.id ? lookup(s, p.id) : null
  check(old || s.routines.length < 50, 'Keep up to 50 automations.')
  const name = clean(p.name, 80)
  check(
    !s.routines.some((r) => r.id !== old?.id && r.name.toLowerCase() === name.toLowerCase()),
    'Choose a unique automation name.',
  )
  check(triggers.includes(p.trigger), 'Choose a trigger.')
  check(
    Array.isArray(p.steps) && p.steps.every((step) => actions.includes(step)),
    'Unsupported action.',
  )
  const steps = [...new Set(p.steps)]
  const message = p.message?.trim() ? clean(p.message, 220) : ''
  check(steps.length || message, 'Enter a reminder or choose an action.')
  check(!steps.includes('task') || message, 'Enter a task title.')
  check(!p.ws || s.workspaces.some((w) => w.id === p.ws), 'Workspace not found.')
  check(
    p.ws || (!steps.some((x) => x !== 'task') && p.trigger !== 'switch'),
    'Choose a workspace first.',
  )
  if (recurring(p.trigger))
    check(
      typeof p.time === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(p.time),
      'Choose a valid local time.',
    )
  if (p.trigger === 'once')
    check(Number.isSafeInteger(p.at) && p.at > now && p.at < 8640000000000000, 'Choose a future time.')
  const rule = {
    id: old?.id || id(),
    name,
    ws: p.ws || null,
    message,
    trigger: p.trigger,
    steps,
    time: recurring(p.trigger) ? p.time : '',
    at: p.trigger === 'once' ? p.at : null,
    speak: p.speak === true,
    enabled: old?.enabled ?? true,
    last: old?.last || null,
  }
  if (old?.trigger === 'once' && old.last && old.at <= now) rule.enabled = true
  rule.next = rule.enabled ? nextTime(rule, now) : null
  if (old) s.routines[s.routines.indexOf(old)] = rule
  else s.routines.unshift(rule)
  return rule
}
function fire(s, r, now, reason) {
  const w = s.workspaces.find((w) => w.id === r.ws)
  const lines = r.message ? [r.message] : []
  const review = []
  if (r.steps.includes('task')) {
    if (s.tasks.some((t) => !t.done && t.ws === r.ws && t.title === r.message))
      lines.push('This task is already open.')
    else {
      s.tasks.unshift({ id: id(), title: r.message, ws: r.ws, done: false, created: now })
      lines.push('Task added.')
    }
  }
  if (w && r.steps.includes('snapshot')) {
    if (w.snapshots.length >= 50) lines.push('Snapshot skipped. Remove an old snapshot to make room.')
    else {
      const snap = {
        id: id(),
        name: r.name + ' · ' + new Date(now).toLocaleString(),
        time: now,
        note: r.message,
        items: live(w),
      }
      w.snapshots.unshift(snap)
      lines.push('Saved a snapshot of ' + w.name + '.')
    }
  }
  if (w && r.steps.includes('brief')) {
    const tasks = s.tasks.filter((t) => !t.done && t.ws === w.id)
    lines.push(w.name + ' · ' + tasks.length + ' open task' + (tasks.length === 1 ? '' : 's') + '.')
    lines.push(...tasks.slice(0, 4).map((t) => '• ' + t.title))
  }
  for (const action of ['restore', 'organize']) if (w && r.steps.includes(action)) review.push(action)
  if (review.length) lines.push('Waiting for your review in Automations.')
  const receipt = {
    id: id(),
    rule: r.id,
    name: r.name,
    ws: r.ws,
    time: now,
    message: lines.join('\n'),
    review,
    read: false,
    reason,
  }
  s.inbox.unshift(receipt)
  s.inbox = s.inbox.slice(0, 100)
  r.last = now
  if (reason === 'schedule') {
    if (r.trigger === 'once') {
      r.enabled = false
      r.next = null
    } else r.next = nextTime(r, now)
  }
  log(s, 'Automation · ' + r.name, w)
  return receipt
}
function processEvent(s, kind, now, ws = null) {
  const out = []
  for (const r of s.routines) {
    if (!r.enabled) continue
    if (kind === 'switch' && r.trigger === 'switch' && ws === r.ws) out.push(fire(s, r, now, kind))
    if (kind === 'startup' && r.trigger === 'startup') out.push(fire(s, r, now, kind))
    if ((kind === 'tick' || kind === 'startup') && r.next != null && r.next <= now)
      out.push(fire(s, r, now, 'schedule'))
  }
  return out
}
function update(s, method, p, now) {
  if (method === 'saveRoutine') {
    save(s, p, now)
    return []
  }
  if (method === 'readReceipt') {
    const item = s.inbox.find((e) => e.id === p.id)
    check(item, 'Notification no longer available.')
    item.read = true
    return []
  }
  const r = lookup(s, p.id)
  if (method === 'runRoutine') {
    check(r.enabled, 'Enable this automation before running it.')
    return [fire(s, r, now, 'manual')]
  }
  if (method === 'removeRoutine') {
    s.routines = s.routines.filter((x) => x !== r)
    s.inbox = s.inbox.filter((e) => e.rule !== r.id)
  } else if (method === 'toggleRoutine') {
    check(
      r.enabled || r.trigger !== 'once' || r.at > now,
      'Edit the date to schedule this reminder again.',
    )
    r.enabled = !r.enabled
    r.next = r.enabled ? nextTime(r, now) : null
  } else throw new Error('Unsupported automation action')
  return []
}
const words = [
  'zero',
  'one',
  'two',
  'three',
  'four',
  'five',
  'six',
  'seven',
  'eight',
  'nine',
  'ten',
  'eleven',
  'twelve',
  'thirteen',
  'fourteen',
  'fifteen',
  'sixteen',
  'seventeen',
  'eighteen',
  'nineteen',
  'twenty',
]
function number(x) {
  return /^\d+$/.test(x)
    ? Number(x)
    : ({ thirty: 30, forty: 40, fifty: 50, sixty: 60, an: 1, a: 1 }[x] ?? words.indexOf(x))
}
function interpret(q, s, now) {
  const text = q
    .trim()
    .replace(/^(?:(?:hey )?cortex[, ]+|please )/i, '')
    .replace(/[.!?]+$/, '')
  if (/^(?:show |open |list )?(?:my )?(?:routines|automations)$/i.test(text))
    return { kind: 'automations' }
  const run = text.match(/^(?:run|start|trigger) (?:automation |routine )?(.+)$/i)
  if (run) {
    const found = s.routines.find((r) => r.name.toLowerCase() === run[1].toLowerCase())
    if (found) return { kind: 'routine', rule: found }
    const spoken = (t) =>
      t
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, ' ')
        .trim()
    const matches = s.routines.filter((r) => spoken(r.name) && spoken(r.name) === spoken(run[1]))
    if (matches.length === 1) return { kind: 'routine', rule: matches[0] }
    if (matches.length > 1)
      return { kind: 'answer', text: 'Several automations sound alike. Choose one in Automations.' }
    if (/^run |^trigger /i.test(text))
      return { kind: 'answer', text: 'No matching automation. Open Automations to create one.' }
  }
  if (!/^remind me /i.test(text)) return null
  const query = text.replace(
    /^remind me in (\w+ (?:minutes?|hours?)) to (.+)$/i,
    'remind me to $2 in $1',
  )
  const match = query.match(
    /^remind me to (.+?) (?:in (\w+) (minutes?|hours?)|every (day|weekday) at (\w+)(?::(\d\d))?\s*([ap]\.?m)?)$/i,
  )
  if (!match) return null
  const [, message, amount, unit, day, hour, minute, period] = match.map((x) => x?.toLowerCase())
  const rule = {
    name: match[1].slice(0, 80),
    message: match[1],
    ws: s.active,
    steps: ['task'],
    speak: false,
  }
  if (amount) {
    const n = number(amount)
    if (!Number.isInteger(n) || n <= 0 || n > 10000)
      return { kind: 'answer', text: 'Use a positive number of minutes or hours.' }
    return {
      kind: 'draft',
      rule: { ...rule, trigger: 'once', at: now + n * (unit.startsWith('hour') ? 3600000 : 60000) },
    }
  }
  let h = number(hour)
  if (!Number.isInteger(h) || h < 0 || h > 23 || (period && (h < 1 || h > 12)) || Number(minute) > 59)
    return { kind: 'answer', text: 'Choose a valid time, such as 9 am or 18:30.' }
  if (period) h = (h % 12) + (period.startsWith('p') ? 12 : 0)
  return {
    kind: 'draft',
    rule: {
      ...rule,
      trigger: day === 'day' ? 'daily' : 'weekdays',
      time: String(h).padStart(2, '0') + ':' + (minute || '00'),
    },
  }
}
module.exports = { update, processEvent, interpret, nextTime }
