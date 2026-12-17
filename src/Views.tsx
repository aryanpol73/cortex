import { Automations, VoiceSettings } from './Automations'
import { useEffect, useState } from 'react'
import {
  Activity,
  ArrowRight,
  ArrowUpRight,
  Camera,
  Check,
  ChevronRight,
  CircleCheck,
  Clock3,
  Copy,
  CornerUpLeft,
  Fingerprint,
  Folder,
  FolderOpen,
  FolderPlus,
  History,
  Layers3,
  Link2,
  ListChecks,
  Monitor,
  PackageOpen,
  Pencil,
  Play,
  Plus,
  RefreshCw,
  Search,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  WandSparkles,
} from 'lucide-react'
import {
  type Actions,
  type Item,
  type State,
  type Workspace,
  type Index,
  type View,
  api,
  when,
  count,
  fullTime,
  firstName,
  greeting,
  workingSet,
} from './model'
import {
  Heading,
  Empty,
  FileIcon,
  FileList,
  TaskList,
  ItemList,
  ProjectIcon,
  Panel,
  IntroSteps,
} from './ui'
import { Wave } from './Wave'
import { Connections } from './Connections'

type Props = {
  state: State
  a: Actions
  w?: Workspace
  index: Index | null
  issue: string
  reload: () => void
  view: View
  filter: string
  taskWs: string
  busy: boolean
}
const folder = (a: Actions) =>
  a.mutate('create', {}, 'Workspace connected').then((ok) => {
    if (ok) a.go('Workspace')
  })
const examples = (a: Actions) =>
  a.mutate('sample', {}, 'Examples added').then((ok) => {
    if (ok) a.go('Home')
  })
function NewWorkspace({ a }: { a: Actions }) {
  return (
    <button className="btn new" onClick={() => folder(a)}>
      <Plus size={16} />
      New workspace
    </button>
  )
}
function Welcome({ a }: { a: Actions }) {
  return (
    <>
      <div className="heading">
        <div className="grow">
          <div className="date">{today()}</div>
          <h1>Welcome to Cortex</h1>
        </div>
      </div>
      <div className="hero welcome">
        <Wave />
        <div className="hero-copy">
          <div className="eyebrow">
            <Sparkles size={15} />
            Get started
          </div>
          <h2>Pick up where you left off.</h2>
          <p>Bring your files, apps, and tasks together in a workspace that stays on this device.</p>
          <div className="hero-actions">
            <button className="btn primary" onClick={() => folder(a)}>
              <FolderPlus size={17} />
              Connect folder
            </button>
            <button className="btn glass" onClick={() => examples(a)}>
              Try examples <ArrowRight size={15} />
            </button>
          </div>
        </div>
      </div>
      <div className="subheading">
        <h2>How it works</h2>
      </div>
      <IntroSteps />
      <div className="hint">
        <ShieldCheck size={17} />
        You choose which folders Cortex can index. No account or API key required.
      </div>
    </>
  )
}
const today = () =>
  new Date().toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' })
function Home({ state, w, a, index, issue, reload }: Props & { w: Workspace }) {
  const open = state.tasks.filter((t) => !t.done)
  const files = index?.files.slice(0, 4) || []
  const items = workingSet(w)
  const apps = items.filter((i) => i.type === 'app').length
  const snap = w.snapshots[0]
  return (
    <>
      <div className="heading">
        <div className="grow">
          <div className="date">{today()}</div>
          <h1>
            {greeting()}
            {firstName(state) ? ', ' + firstName(state) : ''}
          </h1>
        </div>
        <NewWorkspace a={a} />
      </div>
      <div className="hero">
        <Wave />
        <div className="hero-copy">
          <div className="eyebrow">
            <History size={15} />
            Continue working
          </div>
          <button className="hero-title" onClick={() => a.go('Workspace')} title="Open workspace">
            <h2 className="ellipsis">{w.name}</h2>
            <ArrowUpRight size={21} />
          </button>
          <div className="hero-meta">
            <span>{count(items.length, 'item')}</span>
            <i />
            {apps > 0 && (
              <>
                <span>{count(apps, 'app')}</span>
                <i />
              </>
            )}
            <span>{count(open.filter((t) => t.ws === w.id).length, 'open task')}</span>
            <i />
            <span>{when(w.last)}</span>
          </div>
          <div className="hero-actions">
            <button className="btn primary" onClick={() => a.preview({ kind: 'restore', ws: w.id })}>
              <Play size={15} fill="currentColor" />
              Resume workspace
            </button>
            <button className="btn glass" onClick={() => a.modal({ type: 'snapshot', w })}>
              <Camera size={16} />
              Save snapshot
            </button>
          </div>
        </div>
        {w.example && <span className="demo">Example</span>}
      </div>
      <div className="columns home-columns">
        <Panel
          title="Open tasks"
          icon={ListChecks}
          action={
            <button
              className="icon"
              title="New task"
              aria-label="New task"
              onClick={() => a.modal({ type: 'task', ws: w.id })}
            >
              <Plus size={18} />
            </button>
          }
        >
          <TaskList tasks={open.slice(0, 4)} state={state} a={a} mini />
          <button className="panel-footer" onClick={() => a.go('Tasks')}>
            View all tasks <ArrowRight size={15} />
          </button>
        </Panel>
        <Panel
          title="Recent files"
          icon={Clock3}
          action={
            <button
              className="icon"
              title="Refresh folder"
              aria-label="Refresh folder"
              onClick={reload}
            >
              <RefreshCw size={15} />
            </button>
          }
        >
          {files.length ? (
            <FileList mini a={a} w={w} files={files} />
          ) : (
            <Empty
              title={
                issue ? 'Folder unavailable' : index ? 'No files in this workspace' : 'Reading folder…'
              }
              body={issue}
            />
          )}
          <button className="panel-footer" onClick={() => a.go('Organizer')}>
            Open organizer <ArrowRight size={15} />
          </button>
        </Panel>
      </div>
      {snap && (
        <button
          className="last-snap"
          onClick={() => a.preview({ kind: 'restore', ws: w.id, snapshot: snap.id })}
        >
          <span className="snap-icon">
            <Camera size={18} />
          </span>
          <span className="row-main">
            <span className="ellipsis">Latest snapshot · {snap.name}</span>
            <small className="ellipsis">{snap.note || count(snap.items.length, 'item')}</small>
          </span>
          <small>{when(snap.time)}</small>
          <ChevronRight size={16} />
        </button>
      )}
    </>
  )
}
function Workspaces({ state, a }: Props) {
  return (
    <>
      <Heading
        title="Workspaces"
        subtitle="Connect a project folder to collect its files, apps, and tasks."
      >
        <NewWorkspace a={a} />
      </Heading>
      <div className="cards">
        {state.workspaces.map((w) => (
          <div className="workspace-card panel" key={w.id}>
            <div className="line">
              <ProjectIcon w={w} />
              <h2 className="grow ellipsis">{w.name}</h2>
              <button
                className="icon"
                aria-label={'Edit ' + w.name}
                onClick={() => a.modal({ type: 'edit', w })}
              >
                <Pencil size={16} />
              </button>
            </div>
            <p className="ellipsis" title={w.root}>
              {w.root}
            </p>
            <div className="line tags">
              {w.id === state.active && <span className="active-tag">Active</span>}
              {w.example && <span>Example</span>}
              {w.tags.map((t) => (
                <span key={t}>{t}</span>
              ))}
            </div>
            <small>
              {count(workingSet(w).length, 'item')} · {count(w.snapshots.length, 'snapshot')} ·{' '}
              {count(state.tasks.filter((t) => t.ws === w.id && !t.done).length, 'open task')}
            </small>
            <div className="line card-actions">
              <button className="btn" onClick={() => a.choose(w.id, true)}>
                View workspace <ArrowRight size={15} />
              </button>
              <button className="text-btn" onClick={() => a.preview({ kind: 'restore', ws: w.id })}>
                Resume
              </button>
            </div>
          </div>
        ))}
      </div>
    </>
  )
}
function AppSuggestions({ w, a }: { w: Workspace; a: Actions }) {
  const [items, update] = useState<{ item: Item; reason: string }[]>([])
  useEffect(() => {
    let alive = true
    api<{ item: Item; reason: string }[]>('recommend', { ws: w.id })
      .then((data) => {
        if (alive) update(data)
      })
      .catch(() => {
        if (alive) update([])
      })
    return () => {
      alive = false
    }
  }, [w])
  if (!items.length) return null
  return (
    <Panel title="Suggested apps" icon={Sparkles}>
      <p className="inside">From snapshots and projects with similar tags or file types.</p>
      <div className="rows">
        {items.map(({ item, reason }) => (
          <div key={item.id} className="row">
            <FileIcon group="app" />
            <span className="row-main" title={item.target}>
              <span className="ellipsis">{item.name}</span>
              <small className="ellipsis">{reason}</small>
            </span>
            <button
              className="btn"
              onClick={() =>
                a.mutate('attach', { type: 'suggestion', item: item.id, ws: w.id }, 'App pinned')
              }
            >
              <Plus size={14} />
              Pin
            </button>
          </div>
        ))}
      </div>
    </Panel>
  )
}
function WorkspaceView({ w, a, state }: Props & { w: Workspace }) {
  const open = state.tasks.filter((t) => !t.done && t.ws === w.id)
  return (
    <>
      <div className="heading project-heading">
        <ProjectIcon w={w} />
        <div className="grow">
          <h1 className="ellipsis">{w.name}</h1>
          <p className="ellipsis" title={w.root}>
            {w.root}
          </p>
        </div>
        <button className="btn" onClick={() => a.modal({ type: 'edit', w })}>
          <Pencil size={15} />
          Edit
        </button>
        <button className="btn primary" onClick={() => a.preview({ kind: 'restore', ws: w.id })}>
          <Play size={14} fill="currentColor" />
          Resume workspace
        </button>
      </div>
      <div className="columns detail">
        <div className="stack">
          <Panel title="Working set" icon={Layers3}>
            <p className="inside">
              The folder, pinned items, and up to five files you recently opened through Cortex.
            </p>
            <ItemList items={workingSet(w)} w={w} a={a} />
            <div className="line inside actions">
              <button className="btn" onClick={() => a.go('Organizer')}>
                <FolderOpen size={15} />
                Pin files
              </button>
              <button
                className="btn"
                onClick={() => a.mutate('attach', { type: 'app', ws: w.id }, 'App saved')}
              >
                <Monitor size={15} />
                Add app
              </button>
              <button className="btn" onClick={() => a.modal({ type: 'link', w })}>
                <Link2 size={15} />
                Add link
              </button>
            </div>
          </Panel>
          <Panel
            title="Open tasks"
            icon={ListChecks}
            action={
              <button
                className="icon"
                aria-label="New task"
                onClick={() => a.modal({ type: 'task', ws: w.id })}
              >
                <Plus size={18} />
              </button>
            }
          >
            <TaskList tasks={open} state={state} a={a} mini />
            <button className="panel-footer" onClick={() => a.go('Tasks', w.id)}>
              All project tasks <ArrowRight size={15} />
            </button>
          </Panel>
        </div>
        <div className="stack">
          <Panel
            title="Snapshots"
            icon={Camera}
            action={
              <button className="text-btn" onClick={() => a.modal({ type: 'snapshot', w })}>
                <Plus size={16} />
                Save snapshot
              </button>
            }
          >
            {!w.snapshots.length ? (
              <Empty
                title="No snapshots yet"
                icon={Camera}
                body="Save this working set so you can restore it later."
              />
            ) : (
              <div className="rows">
                {w.snapshots.map((snap) => (
                  <div className="snapshot-row" key={snap.id}>
                    <div className="line">
                      <strong className="grow ellipsis">{snap.name}</strong>
                      <button
                        className="icon"
                        title="Remove snapshot"
                        onClick={() =>
                          a.modal({
                            type: 'confirm',
                            title: 'Remove snapshot?',
                            message:
                              'This removes the saved set from Cortex. Files on disk stay in place.',
                            button: 'Remove',
                            method: 'removeSnapshot',
                            data: { ws: w.id, snapshot: snap.id },
                          })
                        }
                      >
                        <Trash2 size={15} />
                      </button>
                    </div>
                    <small title={fullTime(snap.time)}>
                      {count(snap.items.length, 'item')} · {when(snap.time)}
                    </small>
                    {snap.note && <p className="wrap">{snap.note}</p>}
                    <button
                      className="text-btn"
                      onClick={() => a.preview({ kind: 'restore', ws: w.id, snapshot: snap.id })}
                    >
                      Review and restore <ArrowRight size={15} />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </Panel>
          <AppSuggestions key={w.id} w={w} a={a} />
          <button
            className="last-snap"
            onClick={() => a.modal({ type: 'command', query: 'What was I working on?' })}
          >
            <Sparkles size={18} />
            Get a workspace recap <ArrowUpRight size={16} />
          </button>
        </div>
      </div>
    </>
  )
}
function Tasks({ a, state, w, taskWs }: Props) {
  const [filter, setFilter] = useState('Open')
  const [project, setProject] = useState(taskWs)
  const tasks = state.tasks.filter(
    (t) =>
      (!project || project === (t.ws || 'personal')) &&
      (filter === 'All' || t.done === (filter === 'Completed')),
  )
  return (
    <>
      <Heading title="Tasks" subtitle="Keep unfinished work in view across sessions.">
        <button
          className="btn primary"
          onClick={() =>
            a.modal({ type: 'task', ws: project === 'personal' ? null : project || w?.id })
          }
        >
          <Plus size={16} />
          New task
        </button>
      </Heading>
      <div className="toolbar">
        <div className="tabs">
          {['Open', 'Completed', 'All'].map((x) => (
            <button key={x} className={x === filter ? 'active' : ''} onClick={() => setFilter(x)}>
              {x}
            </button>
          ))}
        </div>
        <select aria-label="Filter tasks" value={project} onChange={(e) => setProject(e.target.value)}>
          <option value="">All workspaces</option>
          <option value="personal">Personal</option>
          {state.workspaces.map((x) => (
            <option key={x.id} value={x.id}>
              {x.name}
            </option>
          ))}
        </select>
      </div>
      <Panel title={count(tasks.length, 'task')} icon={CircleCheck}>
        {tasks.length ? (
          <TaskList tasks={tasks} state={state} a={a} />
        ) : (
          <Empty
            icon={CircleCheck}
            title={'No ' + (filter === 'All' ? '' : filter.toLowerCase() + ' ') + 'tasks here'}
            body="Change your filters or add a new task."
          />
        )}
      </Panel>
    </>
  )
}
function Organizer({ a, index, issue, reload, state, w, filter }: Props & { w: Workspace }) {
  const [query, setQuery] = useState(filter)
  const [category, setCategory] = useState('All')
  const [limit, setLimit] = useState(60)
  const files = index?.files || []
  const groups = ['All', ...new Set(files.map((x) => x.group).sort())]
  const filtered = files.filter(
    (f) =>
      (category === 'All' || category === f.group) &&
      f.rel.toLowerCase().includes(query.trim().toLowerCase()),
  )
  useEffect(() => setLimit(60), [query, category])
  return (
    <>
      <Heading
        title="File organizer"
        subtitle="Automatic groups are views. Moving files requires your approval."
      >
        <button
          className="btn primary"
          disabled={!index}
          onClick={() => a.preview({ kind: 'organize', ws: w.id })}
        >
          <WandSparkles size={16} />
          Review moves
        </button>
      </Heading>
      <div className="toolbar">
        <select aria-label="Active folder" value={w.id} onChange={(e) => a.choose(e.target.value)}>
          {state.workspaces.map((x) => (
            <option key={x.id} value={x.id}>
              {x.name}
            </option>
          ))}
        </select>
        <div className="input-search">
          <Search size={16} />
          <input
            value={query}
            placeholder="Filter by file name or path"
            onChange={(e) => setQuery(e.target.value)}
            type="search"
          />
        </div>
        <button className="btn" title="Refresh folder" onClick={reload}>
          <RefreshCw size={16} />
        </button>
      </div>
      <div className="pills">
        {groups.map((g) => (
          <button key={g} className={g === category ? 'active' : ''} onClick={() => setCategory(g)}>
            {g} <small>{g === 'All' ? files.length : files.filter((f) => f.group === g).length}</small>
          </button>
        ))}
      </div>
      {index && (index.limited || index.skipped > 0) && (
        <p className="warn">
          Partial scan. Some folders exceeded scan limits or could not be accessed.
        </p>
      )}
      <Panel
        title={count(filtered.length, 'file')}
        icon={Folder}
        action={<small>{count(files.filter((f) => f.movable).length, 'candidate')} for sorting</small>}
      >
        {filtered.length ? (
          <FileList files={filtered.slice(0, limit)} w={w} a={a} />
        ) : (
          <Empty
            icon={PackageOpen}
            title={issue ? 'Folder unavailable' : index ? 'No matching files' : 'Reading folder…'}
            body={issue || 'Choose another group or refresh the folder.'}
          />
        )}
        {filtered.length > limit && (
          <button className="panel-footer" onClick={() => setLimit(limit + 60)}>
            Show more <ChevronRight size={15} />
          </button>
        )}
      </Panel>
    </>
  )
}
function ActivityView({ a, state }: Props) {
  return (
    <>
      <Heading
        title="Activity"
        subtitle="The latest 200 events on this device, including reversible file moves."
      />
      <Panel title="Recent activity" icon={Activity}>
        {!state.activity.length ? (
          <Empty title="No activity yet" icon={History} />
        ) : (
          <div className="rows">
            {state.activity.map((e) => (
              <div className="row" key={e.id}>
                <Clock3 size={16} />
                <div className="row-main">
                  <span className="ellipsis">{e.title}</span>
                  <small>
                    {state.workspaces.find((w) => w.id === e.ws)?.name || 'Cortex'} · {fullTime(e.time)}
                  </small>
                </div>
                {!!e.moves?.length && (
                  <button
                    className="btn"
                    onClick={() => a.preview({ kind: 'undo', ws: e.ws, event: e.id })}
                  >
                    <CornerUpLeft size={15} />
                    Undo moves
                  </button>
                )}
              </div>
            ))}
          </div>
        )}
      </Panel>
    </>
  )
}
function Settings({ a, state, busy }: Props) {
  const [name, setName] = useState(state.settings.name)
  const [model, setModel] = useState(state.settings.model)
  const [models, setModels] = useState<string[]>(model ? [model] : [])
  const detect = () =>
    a.run(async () => {
      const found = await api<string[]>('models')
      setModels([...new Set([...found, ...(model ? [model] : [])])])
      a.toast(
        found.length ? count(found.length, 'local model') + ' found' : 'No local models installed',
      )
    })
  return (
    <>
      <Heading title="Settings" subtitle={'Cortex ' + state.versionName + ' · On this device'}>
        <button
          className="btn primary"
          disabled={busy}
          onClick={() => a.mutate('settings', { name, model }, 'Settings saved')}
        >
          <Check size={16} />
          Save changes
        </button>
      </Heading>
      <div className="stack settings">
        <Panel title="Profile" icon={Fingerprint}>
          <div className="inside">
            <label>
              Display name
              <input
                placeholder="Your name"
                maxLength={40}
                value={name}
                onChange={(e) => setName(e.target.value)}
              />
            </label>
          </div>
        </Panel>
        <VoiceSettings {...{ state, a, busy }} />
        <Panel title="Local assistant" icon={Sparkles}>
          <div className="inside stack">
            <p>
              Built-in commands work offline. For more flexible questions, start Ollama with a local
              model, detect it here, then save changes.
            </p>
            <div className="line">
              <select
                aria-label="Local assistant model"
                value={model}
                onChange={(e) => setModel(e.target.value)}
              >
                <option value="">Built-in commands only</option>
                {models.map((m) => (
                  <option key={m}>{m}</option>
                ))}
              </select>
              <button className="btn" disabled={busy} onClick={detect}>
                <Search size={15} />
                Detect models
              </button>
            </div>
            <p>
              With a model selected, unmatched prompts, workspace names, and up to 50 open task titles
              go to 127.0.0.1:11434. Use a trusted local installation with cloud features disabled. File
              contents stay out of prompts.
            </p>
          </div>
        </Panel>
        <Panel title="Local storage" icon={ShieldCheck}>
          <div className="inside stack">
            <p>
              Workspaces, tasks, links, snapshots and activity are stored in a local SQLite database.
              Disconnecting a workspace removes its records from the app.
            </p>
            <div className="line">
              <code className="wrap">{state.profile}</code>
              <button
                className="icon"
                aria-label="Copy path"
                onClick={() =>
                  a.run(async () => {
                    await navigator.clipboard.writeText(state.profile)
                    a.toast('Copied profile path')
                  })
                }
              >
                <Copy size={15} />
              </button>
            </div>
          </div>
        </Panel>
        <Panel title="Example projects" icon={SlidersHorizontal}>
          <div className="inside stack">
            <p>
              Create three workspaces with editable files under the Examples folder in your local
              profile.
            </p>
            {state.workspaces.some((w) => w.example) ? (
              <button
                className="btn"
                onClick={() =>
                  a.modal({
                    type: 'confirm',
                    title: 'Disconnect examples?',
                    message:
                      'This removes the example workspaces and their tasks, snapshots and undo history. Example files stay on disk.',
                    button: 'Disconnect examples',
                    method: 'clearExamples',
                  })
                }
              >
                Disconnect examples
              </button>
            ) : (
              <button className="btn" onClick={() => examples(a)}>
                Try examples
              </button>
            )}
          </div>
        </Panel>
      </div>
    </>
  )
}
export function Views(props: Props) {
  const { view, w, a } = props
  if (view === 'Tasks') return <Tasks key={'tasks-' + props.taskWs} {...props} />
  if (view === 'Automations') return <Automations {...props} />
  if (view === 'Settings') return <Settings {...props} />
  if (view === 'Activity') return <ActivityView {...props} />
  if (!w)
    return view === 'Home' ? (
      <Welcome a={a} />
    ) : (
      <>
        <Heading title={view} />
        <section className="panel">
          <Empty icon={FolderPlus} title="Connect a workspace" body="Choose a folder to get started.">
            <NewWorkspace a={a} />
          </Empty>
        </section>
      </>
    )
  if (view === 'Workspaces') return <Workspaces {...props} />
  if (view === 'Workspace') return <WorkspaceView {...props} w={w} />
  if (view === 'Organizer') return <Organizer key={w.id + props.filter} {...props} w={w} />
  if (view === 'Connections') return <Connections state={props.state} a={a} />
  return <Home {...props} w={w} />
}
