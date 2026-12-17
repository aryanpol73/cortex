import { useCallback, useEffect, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import {
  Activity,
  Boxes,
  CheckCheck,
  ChevronRight,
  CircleCheck,
  FolderOpen,
  House,
  KeyRound,
  LoaderCircle,
  PanelLeft,
  Plus,
  Search,
  Settings,
  Sparkles,
  Waypoints,
  X,
  Mic,
  Zap,
  VolumeX,
  type LucideIcon,
} from 'lucide-react'
import {
  type View,
  type State,
  type Actions,
  type Modal,
  type Plan,
  type Index,
  type Payload,
  api,
  errorMessage,
} from './model'
import { ProjectIcon } from './ui'
import { Views } from './Views'
import { Dialogs } from './Dialogs'
import './styles.css'

const nav: [View, LucideIcon][] = [
  ['Home', House],
  ['Workspaces', Boxes],
  ['Tasks', CircleCheck],
  ['Organizer', FolderOpen],
  ['Connections', Waypoints],
  ['Automations', Zap],
  ['Activity', Activity],
]
function StopVoice() {
  return (
    <button className="btn stop-voice" onClick={() => api('stopSpeech')}>
      <VolumeX size={16} />
      Stop speaking
    </button>
  )
}
function App() {
  const [state, setState] = useState<State>()
  const [view, setView] = useState<View>('Home')
  const [filter, setFilter] = useState('')
  const [taskWs, setTaskWs] = useState('')
  const [index, setIndex] = useState<Index | null>(null)
  const [reloadKey, setReload] = useState(0)
  const [issue, setIssue] = useState('')
  const [m, modal] = useState<Modal | null>(null)
  const [busy, setBusy] = useState(false)
  const [sidebar, showSide] = useState(true)
  const [note, setNote] = useState<{ text: string; bad: boolean } | null>(null)
  const [speaking, setSpeaking] = useState(false)
  const [fatal, setFatal] = useState('')
  const [, setTick] = useState(0)
  const timer = useRef<number>(0)
  const active = state?.active
  const main = useRef<HTMLElement>(null)
  const w = state?.workspaces.find((x) => x.id === active)
  const toast = (text: string, bad = false) => {
    window.clearTimeout(timer.current)
    setNote({ text, bad })
    timer.current = window.setTimeout(() => setNote(null), bad ? 6500 : 2800)
  }
  const refresh = useCallback(async () => setState(await api<State>('state')), [])
  useEffect(
    () =>
      window.cortex.onEvent((event) => {
        if (event.type === 'receipt') {
          void refresh()
          if (event.data) toast(event.data.name + ' · Check Automations')
        }
        if (event.type === 'inbox') {
          setView('Automations')
          modal(null)
          void refresh()
        }
        if (event.type === 'speaking' || event.type === 'silent') setSpeaking(event.type === 'speaking')
        if (event.type === 'speechError') toast('Could not read this reminder aloud.', true)
        if (event.type === 'schedulerError') toast('Check your automation schedules.', true)
      }),
    [refresh],
  )
  const reload = () => setReload((k) => k + 1)
  useEffect(() => {
    refresh().catch((e) => setFatal(errorMessage(e)))
    const interval = window.setInterval(() => setTick((n) => n + 1), 30000)
    window.addEventListener('focus', reload)
    return () => {
      window.clearInterval(interval)
      window.removeEventListener('focus', reload)
    }
  }, [refresh])
  useEffect(() => {
    let alive = true
    setIssue('')
    if (!active || !['Organizer', 'Home'].includes(view)) {
      setIndex(null)
      return
    }
    api<Index>('scan', { ws: active })
      .then((data) => {
        if (alive) setIndex(data)
      })
      .catch((err) => {
        if (alive) {
          setIssue(errorMessage(err))
          setIndex(null)
        }
      })
    return () => {
      alive = false
    }
  }, [active, reloadKey, view])
  useEffect(() => {
    main.current?.scrollTo(0, 0)
  }, [view, active])
  useEffect(() => {
    const keys = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey)) return
      const key = e.key.toLowerCase()
      if (key === ' ' && e.shiftKey && !m && !busy && state?.platform === 'win32') {
        e.preventDefault()
        modal({ type: 'command', voice: true })
      }
      if (key === 'k') {
        e.preventDefault()
        if (!busy) modal(m?.type === 'command' ? null : { type: 'command' })
      }
      if (key === 'b' && !m) {
        e.preventDefault()
        showSide((s) => !s)
      }
      if (key === 'n' && !m) {
        e.preventDefault()
        modal({ type: 'task', ws: active })
      }
    }
    document.addEventListener('keydown', keys)
    return () => document.removeEventListener('keydown', keys)
  }, [active, m, busy, state?.platform])
  async function run(work: () => Promise<void>) {
    if (busy) return
    setBusy(true)
    try {
      await work()
    } catch (e) {
      toast(errorMessage(e), true)
    } finally {
      setBusy(false)
    }
  }
  async function mutate(method: string, data?: Payload, success?: string) {
    let ok = false
    await run(async () => {
      const result = await api(method, data)
      if (result === null) return
      if (method !== 'reveal') {
        if (['select', 'create', 'disconnect', 'clearExamples', 'sample'].includes(method))
          setIndex(null)
        await refresh()
      }
      if (success) toast(success)
      ok = true
    })
    return ok
  }
  const go = (page: View, ws?: string, search = '') => {
    modal(null)
    setFilter(search)
    setTaskWs(page === 'Tasks' ? ws || '' : '')
    if (page === 'Organizer' && ws && ws !== active) void choose(ws)
    setView(page)
  }
  async function choose(id: string, detail = false) {
    if (id !== active && !(await mutate('select', { ws: id }))) return
    if (detail) go('Workspace')
  }
  const a: Actions = {
    modal,
    go,
    mutate,
    choose,
    toast,
    run,
    refresh: async () => {
      await refresh()
      reload()
    },
    preview: (data) => run(async () => modal({ type: 'plan', plan: await api<Plan>('prepare', data) })),
  }
  if (fatal || !state)
    return (
      <div className="boot">
        <img src="./cortex.png" />
        {fatal || 'Opening Cortex…'}
      </div>
    )
  const open = state.tasks.filter((t) => !t.done).length
  const pinned = state.workspaces.filter((p) => p.pinned)
  const mac = state.platform === 'darwin'
  const feedback = note && (
    <div role="status" className={'toast ' + (note.bad ? 'bad' : '')}>
      {note.bad ? <X size={17} /> : <CheckCheck size={17} />}
      <span>{note.text}</span>
      <button className="icon" aria-label="Dismiss" onClick={() => setNote(null)}>
        <X size={14} />
      </button>
    </div>
  )
  return (
    <div className={'shell' + (sidebar ? '' : ' compact') + (mac ? ' mac' : '')}>
      <header>
        <div className="brand">
          <img src="./cortex.png" alt="" />
          Cortex
        </div>
        <div className="top-tools">
          <button
            className="icon"
            title="Toggle sidebar"
            aria-label="Toggle sidebar"
            onClick={() => showSide((x) => !x)}
          >
            <PanelLeft size={17} />
          </button>
          <div className="search-dock">
            <button className="search-button" onClick={() => modal({ type: 'command' })}>
              <Search size={15} />
              <span>Ask Cortex or search…</span>
              <kbd>{mac ? '⌘ K' : 'Ctrl K'}</kbd>
            </button>
            {state.platform === 'win32' && (
              <button
                className="icon voice-top"
                title="Voice assistant · Ctrl+Shift+Space"
                aria-label="Voice assistant"
                onClick={() => modal({ type: 'command', voice: true })}
              >
                <Mic size={16} />
              </button>
            )}
          </div>
          <button className="local" title="Local settings" onClick={() => go('Settings')}>
            {busy ? <LoaderCircle className="spin" size={14} /> : <i />}
            {state.settings.model ? 'Ollama' : 'Local mode'}
          </button>
        </div>
      </header>
      <aside>
        <div className="nav-area">
          <nav>
            {nav.map(([page, Icon]) => (
              <button
                title={page}
                aria-label={page}
                key={page}
                className={'nav-item ' + (view === page ? 'selected' : '')}
                onClick={() => go(page)}
              >
                <Icon size={18} />
                <span>{page}</span>
                {page === 'Automations' && state.inbox.some((e) => !e.read) && (
                  <small>{state.inbox.filter((e) => !e.read).length}</small>
                )}
                {page === 'Tasks' && open > 0 && <small>{open}</small>}
              </button>
            ))}
          </nav>
          <div className="divider" />
          <div className="nav-label">
            <span>Pinned</span>
            <button
              className="icon"
              title="Connect folder"
              aria-label="Connect workspace"
              onClick={async () => {
                if (await mutate('create', {}, 'Workspace connected')) go('Workspace')
              }}
            >
              <Plus size={15} />
            </button>
          </div>
          {!pinned.length && <p className="nav-empty">Connect a folder to pin your first workspace.</p>}
          {pinned.map((p) => (
            <button
              key={p.id}
              title={p.name}
              className={
                'nav-item pinned ' + (active === p.id && view === 'Workspace' ? 'selected' : '')
              }
              onClick={() => choose(p.id, true)}
            >
              <ProjectIcon small w={p} />
              <span className="ellipsis">{p.name}</span>
              {active === p.id && <i />}
            </button>
          ))}
        </div>
        <div className="nav-bottom">
          <button title="Ask Cortex" className="nav-item" onClick={() => modal({ type: 'command' })}>
            <Sparkles size={18} />
            <span>Ask Cortex</span>
          </button>
          <button
            title="Settings"
            className={'nav-item ' + (view === 'Settings' ? 'selected' : '')}
            onClick={() => go('Settings')}
          >
            <Settings size={18} />
            <span>Settings</span>
          </button>
          <button className="profile" title="Profile settings" onClick={() => go('Settings')}>
            <span className="avatar">
              {state.settings.name ? (
                state.settings.name
                  .split(/\s+/)
                  .slice(0, 2)
                  .map((n) => n[0])
                  .join('')
                  .toUpperCase()
              ) : (
                <KeyRound size={16} />
              )}
            </span>
            <span className="row-main">
              <strong className="ellipsis">{state.settings.name || 'Local profile'}</strong>
              <small>On this device</small>
            </span>
            <ChevronRight size={14} />
          </button>
        </div>
      </aside>
      <main ref={main}>
        <div className="page" key={view}>
          <Views {...{ a, w, state, index, issue, view, filter, taskWs, reload, busy }} />
        </div>
      </main>
      {m && (
        <Dialogs
          key={m.type}
          m={m}
          a={a}
          state={state}
          busy={busy}
          feedback={
            <>
              {feedback}
              {speaking && <StopVoice />}
            </>
          }
        />
      )}
      {!m && (
        <>
          {feedback}
          {speaking && <StopVoice />}
        </>
      )}
    </div>
  )
}
createRoot(document.getElementById('root')!).render(<App />)
