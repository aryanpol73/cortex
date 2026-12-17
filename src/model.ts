export interface Item {
  id: string
  name: string
  target: string
  type: 'app' | 'link' | 'file' | 'folder'
  bounds?: { width: number; height: number }
}
export type Snapshot = { id: string; name: string; time: number; note: string; items: Item[] }
export type Workspace = {
  id: string
  name: string
  root: string
  pinned: boolean
  example?: boolean
  tint: number
  tags: string[]
  items: Item[]
  recent: string[]
  snapshots: Snapshot[]
  last: number
  created: number
}
export type FileInfo = {
  name: string
  rel: string
  size: number
  time: number
  group: string
  openable: boolean
  movable: boolean
}
export type Index = { files: FileInfo[]; limited: boolean; skipped: number }
export type Task = { id: string; ws: string | null; title: string; done: boolean; created: number }
export type Log = {
  id: string
  ws?: string
  title: string
  time: number
  moves?: { from: string; to: string }[]
}
export type Trigger = 'once' | 'daily' | 'weekdays' | 'switch' | 'manual' | 'startup'
export type Step = 'task' | 'snapshot' | 'brief' | 'organize' | 'restore'
export interface Routine {
  id: string
  name: string
  ws: string | null
  enabled: boolean
  trigger: Trigger
  time: string
  at: number | null
  next: number | null
  last: number | null
  steps: Step[]
  message: string
  speak: boolean
}
export interface Receipt {
  id: string
  rule: string
  name: string
  ws: string | null
  time: number
  message: string
  read: boolean
  review: Step[]
  reason: string
}
export interface State {
  routines: Routine[]
  inbox: Receipt[]
  voice: { reply: boolean; auto: boolean }
  active: string | null
  platform: string
  profile: string
  versionName: string
  workspaces: Workspace[]
  tasks: Task[]
  activity: Log[]
  settings: { name: string; model: string }
}
export type Plan = {
  title: string
  token: string
  workspace?: string
  subtitle?: string
  kind: string
  rows: { label: string; detail: string; type?: Item['type']; positioned?: boolean }[]
  skipped: { name: string; reason: string }[]
}
export type View =
  | 'Automations'
  | 'Home'
  | 'Workspaces'
  | 'Tasks'
  | 'Organizer'
  | 'Connections'
  | 'Activity'
  | 'Settings'
  | 'Workspace'
export type Modal =
  | { type: 'command'; query?: string; voice?: boolean }
  | { type: 'routine'; rule?: Partial<Routine> }
  | { type: 'task'; task?: Task; ws?: string | null }
  | { type: 'snapshot' | 'edit' | 'link'; w: Workspace }
  | { type: 'plan'; plan: Plan }
  | { type: 'result'; title: string; message: string }
  | { type: 'confirm'; title: string; message: string; button: string; method: string; data?: Payload }
export type Payload = Record<string, unknown>
export type Answer = { kind: string; rule?: Routine; plan?: Plan; ws?: string; text?: string }
declare global {
  interface Window {
    cortex: {
      onEvent: (cb: (e: { type: string; data?: Receipt }) => void) => () => void
      call: (method: string, payload?: Payload) => Promise<unknown>
    }
  }
}
export function api<T>(method: string, data?: Payload): Promise<T> {
  return window.cortex.call(method, data) as Promise<T>
}
export type Actions = {
  modal: (m: Modal | null) => void
  go: (page: View, ws?: string, filter?: string) => void
  mutate: (method: string, data?: Payload, success?: string) => Promise<boolean>
  run: (action: () => Promise<void>) => Promise<void>
  preview: (data: Payload) => void
  choose: (id: string, detail?: boolean) => void
  toast: (text: string) => void
  refresh: () => Promise<void>
}
export function workingSet(w: Workspace): Item[] {
  const recent = w.recent
    .slice(0, 5)
    .filter((f) => !w.items.some((i) => i.type === 'file' && i.target === f))
  return [
    { id: 'root', type: 'folder', name: w.name, target: w.root },
    ...w.items,
    ...recent.map((target): Item => ({
      id: 'recent-' + target,
      type: 'file',
      name: target.split(/[\\/]/).pop()!,
      target,
    })),
  ]
}
export function when(time: number) {
  const delta = Math.max(0, Date.now() - time)
  if (delta < 60000) return 'Just now'
  if (delta < 3600000) return Math.floor(delta / 60000) + 'm ago'
  if (delta < 86400000) return Math.floor(delta / 3600000) + 'h ago'
  if (delta < 7 * 86400000) return Math.floor(delta / 86400000) + 'd ago'
  return new Date(time).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
}
export const fullTime = (time: number) => new Date(time).toLocaleString()
export function size(bytes: number) {
  if (bytes < 1024) return bytes + ' B'
  if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + ' KB'
  return (bytes / 1024 / 1024).toFixed(1) + ' MB'
}
export const palette = ['#aa97ff', '#73c9ff', '#ffac78', '#5cdbb8', '#eb91bd', '#f2cc6f']
export const keyFor = (item: Item) => item.type + '|' + item.target
export const count = (n: number, label: string) => n + ' ' + label + (n === 1 ? '' : 's')
export const errorMessage = (e: unknown) => (e instanceof Error ? e.message : String(e))
export const firstName = (s: State) => s.settings.name.trim().split(' ')[0]
export const greeting = () => {
  const hour = new Date().getHours()
  return hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening'
}
