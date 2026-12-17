import { type ReactNode } from 'react'
import {
  AudioLines,
  Box,
  CalendarCheck,
  Check,
  PlayCircle,
  Circle,
  CircleCheck,
  Columns3,
  Diamond,
  FileCode2,
  FileImage,
  FileSpreadsheet,
  FileText,
  File,
  FileArchive,
  Files,
  Folder,
  FolderOpen,
  Globe,
  Hexagon,
  Image,
  Layers,
  Monitor,
  Orbit,
  Pin,
  PinOff,
  Shapes,
  SquareLibrary,
  SquarePen,
  Trash2,
} from 'lucide-react'
import {
  type Workspace,
  type FileInfo,
  type Item,
  type Task,
  type State,
  type Actions,
  when,
  fullTime,
  palette,
  size,
} from './model'

export function ProjectIcon({ w, small = false }: { w: Workspace; small?: boolean }) {
  const Icon = [Layers, Hexagon, Orbit, Box, Diamond, Shapes][w.tint]
  return (
    <span className={'project-icon' + (small ? ' small' : '')} style={{ color: palette[w.tint] }}>
      <Icon size={small ? 16 : 20} strokeWidth={1.8} />
    </span>
  )
}
export function ProjectTag({ w }: { w?: Workspace }) {
  return (
    <span className="project-tag">
      <i style={{ background: w ? palette[w.tint] : '#9397aa' }} />
      {w?.name || 'Personal'}
    </span>
  )
}
const fileTypes: Record<string, [typeof File, string]> = {
  Documents: [FileText, '#98abff'],
  Images: [FileImage, '#e594ce'],
  Media: [AudioLines, '#f4938c'],
  Data: [FileSpreadsheet, '#5ed5a8'],
  Code: [FileCode2, '#efb073'],
  Design: [Image, '#c092ff'],
  Archives: [FileArchive, '#f1c671'],
  Other: [File, '#a6aabc'],
  folder: [Folder, '#b9a3ff'],
  app: [Monitor, '#76ccff'],
  link: [Globe, '#7bd9b5'],
  file: [FileText, '#9badff'],
}
export function FileIcon({ group }: { group: string }) {
  const [Icon, color] = fileTypes[group] || fileTypes.Other
  return (
    <span className="file-icon" style={{ color }}>
      <Icon size={18} />
    </span>
  )
}
export function Empty({
  title,
  body,
  children,
  icon: Icon = Files,
}: {
  title: string
  body?: string
  children?: ReactNode
  icon?: typeof Files
}) {
  return (
    <div className="empty">
      <Icon />
      <strong>{title}</strong>
      {body && <p>{body}</p>}
      {children}
    </div>
  )
}
export function Heading({
  title,
  subtitle,
  children,
}: {
  title: string
  subtitle?: string
  children?: ReactNode
}) {
  return (
    <div className="heading">
      <div className="grow">
        <h1>{title}</h1>
        {subtitle && <p>{subtitle}</p>}
      </div>
      {children}
    </div>
  )
}
export function Panel({
  title,
  children,
  action,
  icon: Icon,
  extra = '',
}: {
  title: string
  children: ReactNode
  action?: ReactNode
  icon?: typeof Files
  extra?: string
}) {
  return (
    <section className={'panel ' + extra}>
      <div className="section-title">
        {Icon && <Icon size={18} />}
        <h2>{title}</h2>
        {action}
      </div>
      {children}
    </section>
  )
}
export function TaskList({
  tasks,
  state,
  a,
  mini = false,
}: {
  tasks: Task[]
  state: State
  a: Actions
  mini?: boolean
}) {
  if (!tasks.length)
    return (
      <Empty title="You're all caught up" icon={CalendarCheck} body="New tasks will appear here." />
    )
  return (
    <div className="rows">
      {tasks.map((t) => {
        const w = state.workspaces.find((w) => w.id === t.ws)
        return (
          <div className={'row task-row' + (t.done ? ' done' : '')} key={t.id}>
            <button
              className="icon complete"
              aria-label={(t.done ? 'Reopen ' : 'Complete ') + t.title}
              onClick={() =>
                a.mutate('toggleTask', { task: t.id }, t.done ? 'Reopened' : 'Task completed')
              }
            >
              {t.done ? <CircleCheck size={19} /> : <Circle size={19} />}
            </button>
            <button
              className="row-main"
              title="Edit task"
              onClick={() => a.modal({ type: 'task', task: t })}
            >
              <span className="ellipsis">{t.title}</span>
              {mini && <ProjectTag w={w} />}
            </button>
            {!mini && <ProjectTag w={w} />}
            {!mini && (
              <button
                className="icon"
                aria-label="Edit task"
                onClick={() => a.modal({ type: 'task', task: t })}
              >
                <SquarePen size={15} />
              </button>
            )}
            {!mini && (
              <button
                className="icon"
                aria-label="Remove task"
                onClick={() =>
                  a.modal({
                    type: 'confirm',
                    title: 'Remove task?',
                    message: t.title,
                    method: 'removeTask',
                    data: { task: t.id },
                    button: 'Remove',
                  })
                }
              >
                <Trash2 size={15} />
              </button>
            )}
          </div>
        )
      })}
    </div>
  )
}
export function FileList({
  files,
  w,
  a,
  mini = false,
}: {
  files: FileInfo[]
  w: Workspace
  a: Actions
  mini?: boolean
}) {
  const pinned = new Map(w.items.filter((i) => i.type === 'file').map((i) => [i.target, i.id]))
  return (
    <div className="rows">
      {files.map((f) => {
        const reveal = () => a.mutate('reveal', { ws: w.id, rel: f.rel })
        const item = pinned.get(f.rel)
        return (
          <div key={f.rel} className="row file-row">
            <FileIcon group={f.group} />
            <button
              className="row-main"
              title={f.openable ? 'Preview opening ' + f.rel : 'Show in folder · ' + f.rel}
              onClick={() =>
                f.openable ? a.preview({ kind: 'open', rel: f.rel, ws: w.id }) : reveal()
              }
            >
              <span className="ellipsis">{f.name}</span>
              <small className="ellipsis">
                {mini ? f.group + '  ·  ' + size(f.size) : f.rel === f.name ? f.group : f.rel}
              </small>
            </button>
            {!mini && <small className="size">{size(f.size)}</small>}
            <small title={fullTime(f.time)}>{when(f.time)}</small>
            {!mini && (
              <>
                {f.openable ? (
                  <button
                    className={'icon ' + (item ? 'accent' : '')}
                    title={item ? 'Unpin from workspace' : 'Pin to workspace'}
                    aria-label={item ? 'Unpin ' + f.name : 'Pin ' + f.name}
                    onClick={() =>
                      item
                        ? a.mutate('detach', { ws: w.id, item }, 'Unpinned')
                        : a.mutate(
                            'attach',
                            { ws: w.id, type: 'file', rel: f.rel },
                            'Pinned to workspace',
                          )
                    }
                  >
                    {item ? <PinOff size={16} /> : <Pin size={16} />}
                  </button>
                ) : (
                  <span className="icon-space" />
                )}
                <button
                  className="icon"
                  title="Show in folder"
                  aria-label={'Show ' + f.name + ' in folder'}
                  onClick={reveal}
                >
                  <FolderOpen size={16} />
                </button>
              </>
            )}
          </div>
        )
      })}
    </div>
  )
}
export function ItemList({ items, w, a }: { items: Item[]; w: Workspace; a: Actions }) {
  return (
    <div className="rows">
      {items.map((i) => (
        <div key={i.id} className="row">
          <FileIcon group={i.type} />
          <button
            className="row-main"
            onClick={() =>
              a.preview({
                kind: 'open',
                ws: w.id,
                item: i.id,
                ...(i.type === 'file' ? { rel: i.target } : {}),
              })
            }
          >
            <span className="ellipsis">{i.name}</span>
            <small className="ellipsis" title={i.target}>
              {i.id.startsWith('recent-') ? 'Recent · ' : ''}
              {i.target}
            </small>
          </button>
          {i.type !== 'folder' && (
            <button
              className="icon"
              title="Remove from working set"
              aria-label={'Remove ' + i.name}
              onClick={() =>
                a.mutate('detach', { ws: w.id, item: i.id, rel: i.target }, 'Removed from working set')
              }
            >
              <Trash2 size={15} />
            </button>
          )}
        </div>
      ))}
    </div>
  )
}
export function CheckBox({ checked }: { checked: boolean }) {
  return (
    <span className={'checkbox ' + (checked ? 'checked' : '')}>
      {checked && <Check size={13} strokeWidth={3} />}
    </span>
  )
}
export function IntroSteps() {
  return (
    <div className="steps">
      {[
        [
          Columns3,
          'Build your workspace',
          'Connect a folder. Pin the files, links, and apps that belong together.',
        ],
        [
          SquareLibrary,
          'Save a snapshot',
          'Keep a set of items and a short note for the next time you sit down.',
        ],
        [
          PlayCircle,
          'Pick up where you left off',
          'Review a restore, check your remaining tasks, and get back to work.',
        ],
      ].map(([Icon, title, body], i) => {
        const Symbol = Icon as typeof Files
        return (
          <div key={i}>
            <Symbol />
            <h3>{String(title)}</h3>
            <p>{String(body)}</p>
          </div>
        )
      })}
    </div>
  )
}
