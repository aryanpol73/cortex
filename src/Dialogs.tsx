import { RoutineForm } from './Automations'
import { useVoice, VoiceButton, ReadAloud } from './Voice'
import {
  useEffect,
  useRef,
  useState,
  createContext,
  useContext,
  type FormEvent,
  type ReactNode,
} from 'react'
import {
  ArrowRight,
  ArrowUp,
  Camera,
  Check,
  ChevronRight,
  CircleCheck,
  Clock3,
  FolderOpen,
  ListTodo,
  Monitor,
  RotateCcw,
  Search,
  Sparkles,
  Waypoints,
  X,
} from 'lucide-react'
import {
  type State,
  type Actions,
  type Modal,
  type Workspace,
  type Plan,
  type Item,
  type Answer,
  type Payload,
  api,
  workingSet,
  keyFor,
  palette,
  count,
} from './model'
import { CheckBox, FileIcon, ProjectIcon } from './ui'

const Feedback = createContext<ReactNode>(null)
type Props = { state: State; a: Actions; busy: boolean }
function Shell({
  children,
  a,
  title,
  wide = false,
}: {
  children: ReactNode
  a: Actions
  title: string
  wide?: boolean
}) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const dialog = ref.current!
    dialog.showModal()
    const focus = dialog.querySelector<HTMLElement>('[data-focus]')
    focus?.focus()
    return () => dialog.close()
  }, [])
  return (
    <dialog
      ref={ref}
      className={wide ? 'wide' : ''}
      aria-label={title}
      onClick={(e) => {
        if (e.target === ref.current) a.modal(null)
      }}
      onCancel={(e) => {
        e.preventDefault()
        a.modal(null)
      }}
    >
      <div className="dialog-content">
        <div className="dialog-header">
          <h2>{title}</h2>
          <button className="icon" aria-label="Close dialog" onClick={() => a.modal(null)}>
            <X size={19} />
          </button>
        </div>
        {children}
        {useContext(Feedback)}
      </div>
    </dialog>
  )
}
function Footer({
  a,
  busy,
  submit,
  danger,
  disabled = false,
}: {
  a: Actions
  busy: boolean
  submit: string
  danger?: boolean
  disabled?: boolean
}) {
  return (
    <div className="dialog-footer">
      <button type="button" className="btn" onClick={() => a.modal(null)}>
        Cancel
      </button>
      <button
        type="submit"
        className={'btn ' + (danger ? 'danger' : 'primary')}
        disabled={busy || disabled}
      >
        {busy ? 'Working…' : submit}
      </button>
    </div>
  )
}
const submit = (callback: () => void) => (e: FormEvent) => {
  e.preventDefault()
  callback()
}
function PlanDialog({ a, busy, plan }: Props & { plan: Plan }) {
  const [selection, set] = useState(plan.rows.map((_, i) => i))
  const moving = ['organize', 'undo'].includes(plan.kind)
  const isTask = ['add', 'complete'].includes(plan.kind)
  const labels: Record<string, string> = {
    add: 'Add task',
    complete: 'Complete task',
    open: 'Open',
    restore: 'Resume',
    organize: 'Move files',
    undo: 'Undo moves',
  }
  const approve = () =>
    a.run(async () => {
      const result = await api<{ message: string; failures: string[] }>('confirm', {
        token: plan.token,
        selected: selection,
      })
      await a.refresh()
      if (result.failures.length)
        a.modal({ type: 'result', title: result.message, message: result.failures.join('\n') })
      else {
        a.modal(null)
        a.toast(result.message)
      }
    })
  return (
    <Shell a={a} title={plan.title} wide>
      <form onSubmit={submit(approve)}>
        <div className="dialog-body">
          <p>{[plan.workspace, plan.subtitle].filter(Boolean).join('  /  ')}</p>
          {moving && (
            <p>
              {plan.kind === 'undo'
                ? 'Move these files back to their original paths.'
                : 'Move loose files into category folders here. Check for project references before moving. You can undo unchanged files from Activity.'}
            </p>
          )}
          {plan.rows.some((r) => r.type === 'app') && (
            <p>
              Only launch apps you trust. Captured window positions will be applied where available.
            </p>
          )}
          {plan.rows.length > 1 && (
            <button
              type="button"
              className="text-btn"
              onClick={() =>
                set(selection.length === plan.rows.length ? [] : plan.rows.map((_, i) => i))
              }
            >
              {selection.length === plan.rows.length ? 'Deselect all' : 'Select all'} ·{' '}
              {selection.length} selected
            </button>
          )}
          <div className="pick-list">
            {plan.rows.map((row, i) => (
              <button
                type="button"
                className="row"
                key={i}
                role="checkbox"
                aria-checked={selection.includes(i)}
                onClick={() =>
                  set(selection.includes(i) ? selection.filter((x) => x !== i) : [...selection, i])
                }
              >
                <CheckBox checked={selection.includes(i)} />
                {row.type && <FileIcon group={row.type} />}
                <span className="row-main wrap">
                  <span>
                    {row.label}
                    {row.positioned ? ' · Saved position' : ''}
                  </span>
                  <small>
                    {moving ? '→ ' : ''}
                    {row.detail}
                  </small>
                </span>
              </button>
            ))}
          </div>
          {!plan.rows.length && <p>{moving ? 'No eligible files to move.' : 'No available items.'}</p>}
          {plan.skipped.length > 0 && (
            <details className="skipped">
              <summary>Skipped {count(plan.skipped.length, 'item')}</summary>
              {plan.skipped.map((r, i) => (
                <p key={i}>
                  {r.name} · {r.reason}
                </p>
              ))}
            </details>
          )}
        </div>
        <Footer
          a={a}
          busy={busy}
          submit={
            labels[plan.kind] + (isTask || plan.kind === 'open' ? '' : ' (' + selection.length + ')')
          }
          disabled={!selection.length}
        />
      </form>
    </Shell>
  )
}
function SnapshotDialog({ a, busy, state, w }: Props & { w: Workspace }) {
  const items = workingSet(w)
  const [name, setName] = useState(
    'Session ' +
      new Date().toLocaleString('en-US', {
        month: 'short',
        day: 'numeric',
        hour: 'numeric',
        minute: '2-digit',
      }),
  )
  const [note, setNote] = useState('')
  const [keys, setKeys] = useState(items.map(keyFor))
  const [running, setRunning] = useState<Item[] | null>(null)
  const [windows, setWindows] = useState<string[]>([])
  const capture = () =>
    a.run(async () => {
      setRunning(await api<Item[]>('capture'))
      setWindows([])
    })
  const save = async () => {
    if (await a.mutate('snapshot', { name, note, ws: w.id, windows, keys }, 'Snapshot saved'))
      a.modal(null)
  }
  const choice = (item: Item, isApp = false) => {
    const key = isApp ? item.id : keyFor(item),
      list = isApp ? windows : keys,
      set = isApp ? setWindows : setKeys
    return (
      <button
        type="button"
        role="checkbox"
        aria-checked={list.includes(key)}
        className="row"
        key={key}
        onClick={() => set(list.includes(key) ? list.filter((x) => x !== key) : [...list, key])}
      >
        <CheckBox checked={list.includes(key)} />
        <FileIcon group={item.type} />
        <span className="row-main">
          <span>{item.name}</span>
          <small className="ellipsis" title={item.target}>
            {item.target}
          </small>
        </span>
        {item.bounds && (
          <small>
            {item.bounds.width} × {item.bounds.height}
          </small>
        )}
      </button>
    )
  }
  return (
    <Shell a={a} title="Save snapshot" wide>
      <form onSubmit={submit(save)}>
        <div className="dialog-body">
          <label>
            Name
            <input
              data-focus
              required
              maxLength={100}
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
          </label>
          <label>
            Where did you leave off?
            <input
              placeholder="Next time, start with…"
              maxLength={360}
              value={note}
              onChange={(e) => setNote(e.target.value)}
            />
          </label>
          <h3>Working set</h3>
          <div className="pick-list">{items.map((i) => choice(i))}</div>
          {state.platform === 'win32' && (
            <>
              <button type="button" className="btn" disabled={busy} onClick={capture}>
                <Monitor size={16} /> {running ? 'Refresh running apps' : 'Choose running apps'}
              </button>
              {running && (
                <div className="pick-list">
                  {running.length ? (
                    running.map((i) => choice(i, true))
                  ) : (
                    <p>No available windows found.</p>
                  )}
                </div>
              )}
            </>
          )}
          <p>Saves references to selected items. Save your work in each app before closing it.</p>
        </div>
        <Footer
          a={a}
          busy={busy}
          submit="Save snapshot"
          disabled={!name.trim() || (!windows.length && !keys.length)}
        />
      </form>
    </Shell>
  )
}
function Command({ state, a, busy, initial, begin }: { initial?: string; begin?: boolean } & Props) {
  const [q, set] = useState(initial || '')
  const needle = q.toLowerCase().trim()
  const workspaces = state.workspaces
    .filter((w) => [w.name, ...w.tags].some((x) => x.toLowerCase().includes(needle)))
    .slice(0, 4)
  const tasks = state.tasks.filter((t) => !t.done && t.title.toLowerCase().includes(needle)).slice(0, 3)
  const voice = useVoice(state, a, !!begin, (text) => ask(text, true), set)
  const ask = (query: string, fromMic = voice.spoken) =>
    a.run(async () => {
      const answer = await api<Answer>('ask', { query })
      voice.reply(answer, fromMic)
      if (answer.kind === 'automations') return a.go('Automations')
      if (answer.kind === 'draft') return a.modal({ type: 'routine', rule: answer.rule })
      if (answer.kind === 'routine' && answer.rule) {
        if (!answer.rule.enabled)
          return a.modal({
            type: 'result',
            title: 'Automation paused',
            message: 'Enable this automation before running it.',
          })
        await api('runRoutine', { id: answer.rule.id })
        await a.refresh()
        return a.go('Automations')
      }
      if (answer.kind === 'plan' && answer.plan) return a.modal({ type: 'plan', plan: answer.plan })
      if (answer.kind === 'answer')
        return a.modal({ type: 'result', title: 'Cortex', message: answer.text || 'No answer.' })
      if (answer.kind === 'tasks') return a.go('Tasks', answer.ws)
      if (answer.kind === 'workspace' && answer.ws) return a.choose(answer.ws, true)
      if (answer.kind === 'map') return a.go('Connections')
      if (answer.kind === 'files') return a.go('Organizer', answer.ws)
      if (answer.kind === 'search') {
        const name = state.workspaces.find((w) => w.name.toLowerCase() === answer.text?.toLowerCase())
        if (name) return a.choose(name.id, true)
        return a.go('Organizer', undefined, answer.text)
      }
    })
  const prompts: [typeof Clock3, string][] = [
    [Clock3, 'What was I working on?'],
    [RotateCcw, 'Resume my last workspace'],
    [ListTodo, 'Show unfinished tasks'],
    [Waypoints, 'Show connections'],
    [FolderOpen, 'Organize my files'],
  ]
  return (
    <Shell title="Ask Cortex" wide a={a}>
      <div className="dialog-body command">
        <form
          className="ask"
          onSubmit={submit(() => {
            if (needle && !busy && voice.phase === 'off') ask(q)
          })}
        >
          <Sparkles size={20} />
          <input
            data-focus
            maxLength={600}
            value={q}
            onChange={(e) => set(e.target.value)}
            placeholder="Ask a question, find a file, or add a task…"
          />
          {state.platform === 'win32' && (
            <VoiceButton phase={voice.phase} listen={voice.listen} disabled={busy} />
          )}
          <button
            disabled={!needle || busy || voice.phase !== 'off'}
            className="send"
            aria-label="Send"
          >
            <ArrowUp size={18} />
          </button>
        </form>
        {voice.note && (
          <p className="speech-note" role="status">
            {voice.note}
          </p>
        )}
        {voice.phase !== 'off' ? (
          <div className="listening" role="status">
            <div className="voice-bars">
              {Array.from({ length: 19 }, (_, i) => (
                <i key={i} style={{ animationDelay: -i * 0.19 + 's' }} />
              ))}
            </div>
            <h2>{voice.phase === 'starting' ? 'Starting Windows speech…' : 'Listening…'}</h2>
            <p>Say one command. Press Escape to cancel.</p>
          </div>
        ) : busy ? (
          <p className="pulse">Working locally…</p>
        ) : !needle ? (
          <>
            <div className="eyebrow">Try a command</div>
            {prompts.map(([Icon, prompt]) => (
              <button className="cmd" key={prompt} onClick={() => ask(prompt)}>
                <Icon />
                {prompt}
                <ChevronRight />
              </button>
            ))}
            <button className="cmd" onClick={() => a.modal({ type: 'task', ws: state.active })}>
              <CircleCheck />
              Add a task
              <ChevronRight />
            </button>
            <button
              className="cmd"
              onClick={() =>
                a.modal(
                  state.active
                    ? { type: 'snapshot', w: state.workspaces.find((w) => w.id === state.active)! }
                    : null,
                )
              }
              disabled={!state.active}
            >
              <Camera />
              Save a snapshot
              <ChevronRight />
            </button>
          </>
        ) : (
          <>
            <button className="cmd highlight" onClick={() => ask(q)}>
              <Sparkles />
              Ask Cortex
              <ArrowRight />
            </button>
            <button className="cmd" onClick={() => a.go('Organizer', undefined, q)}>
              <Search />
              Search active folder
              <ChevronRight />
            </button>
            {workspaces.map((w) => (
              <button className="cmd" key={w.id} onClick={() => a.choose(w.id, true)}>
                <ProjectIcon w={w} small />
                {w.name}
                <ChevronRight />
              </button>
            ))}
            {tasks.map((t) => (
              <button key={t.id} className="cmd" onClick={() => a.modal({ type: 'task', task: t })}>
                <CircleCheck />
                {t.title}
                <ChevronRight />
              </button>
            ))}
          </>
        )}
        <small>
          {state.settings.model
            ? 'Ollama · ' + state.settings.model
            : 'Offline commands · Try “Remind me to review designs”'}
        </small>
      </div>
    </Shell>
  )
}
export function Dialogs({ feedback, ...props }: Props & { m: Modal; feedback: ReactNode }) {
  return (
    <Feedback.Provider value={feedback}>
      <ModalBody {...props} />
    </Feedback.Provider>
  )
}
function ModalBody(props: Props & { m: Modal }) {
  const { m, a, busy, state } = props
  const [value, setValue] = useState(
    m.type === 'task' ? m.task?.title || '' : m.type === 'edit' ? m.w.name : '',
  )
  const [ws, setWs] = useState(m.type === 'task' ? (m.task ? m.task.ws : m.ws) || '' : '')
  const [tags, setTags] = useState(m.type === 'edit' ? m.w.tags.join(', ') : '')
  const [tint, setTint] = useState(m.type === 'edit' ? m.w.tint : 0)
  const [pinned, setPinned] = useState(m.type === 'edit' ? m.w.pinned : true)
  async function save(method: string, data?: Payload, msg?: string) {
    if (await a.mutate(method, data, msg)) {
      a.modal(null)
      if (['disconnect', 'clearExamples'].includes(method)) a.go('Home')
    }
  }
  switch (m.type) {
    case 'command':
      return <Command {...props} initial={m.query} begin={m.voice} />
    case 'routine':
      return (
        <Shell a={a} title={m.rule?.id ? 'Edit automation' : 'New automation'} wide>
          <RoutineForm {...props} rule={m.rule} />
        </Shell>
      )
    case 'plan':
      return <PlanDialog {...props} plan={m.plan} />
    case 'snapshot':
      return <SnapshotDialog {...props} w={m.w} />
    case 'result':
      return (
        <Shell title={m.title} a={a}>
          <div className="dialog-body">
            <p className="answer">{m.message}</p>
            {state.platform === 'win32' && <ReadAloud a={a} text={m.message} />}
            <button className="btn primary" onClick={() => a.modal(null)}>
              Done
            </button>
          </div>
        </Shell>
      )
    case 'confirm':
      return (
        <Shell a={a} title={m.title}>
          <form onSubmit={submit(() => save(m.method, m.data))}>
            <div className="dialog-body">
              <p>{m.message}</p>
            </div>
            <Footer a={a} busy={busy} submit={m.button} danger />
          </form>
        </Shell>
      )
    case 'link':
      return (
        <Shell a={a} title="Add web link">
          <form
            onSubmit={submit(() =>
              save('attach', { ws: m.w.id, type: 'link', target: value }, 'Link saved'),
            )}
          >
            <div className="dialog-body">
              <label>
                Web address
                <input
                  data-focus
                  type="url"
                  required
                  value={value}
                  maxLength={2048}
                  onChange={(e) => setValue(e.target.value)}
                  placeholder="https://…"
                />
              </label>
              <p>Links open in your default browser when approved.</p>
            </div>
            <Footer a={a} busy={busy} submit="Add link" />
          </form>
        </Shell>
      )
    case 'task':
      return (
        <Shell a={a} title={m.task ? 'Edit task' : 'New task'}>
          <form
            onSubmit={submit(() =>
              save(
                m.task ? 'editTask' : 'addTask',
                { title: value, task: m.task?.id, ws: ws || null },
                m.task ? 'Task saved' : 'Task added',
              ),
            )}
          >
            <div className="dialog-body">
              <label>
                Task
                <input
                  data-focus
                  required
                  value={value}
                  maxLength={220}
                  onChange={(e) => setValue(e.target.value)}
                  placeholder="What needs doing?"
                />
              </label>
              <label>
                Workspace
                <select value={ws} onChange={(e) => setWs(e.target.value)}>
                  <option value="">Personal</option>
                  {state.workspaces.map((w) => (
                    <option value={w.id} key={w.id}>
                      {w.name}
                    </option>
                  ))}
                </select>
              </label>
            </div>
            <Footer
              a={a}
              busy={busy}
              submit={m.task ? 'Save changes' : 'Add task'}
              disabled={!value.trim()}
            />
          </form>
        </Shell>
      )
    case 'edit':
      return (
        <Shell a={a} title="Edit workspace">
          <form
            onSubmit={submit(() =>
              save(
                'edit',
                {
                  ws: m.w.id,
                  name: value,
                  tags: tags
                    .split(',')
                    .map((x) => x.trim())
                    .filter(Boolean),
                  pinned,
                  tint,
                },
                'Workspace saved',
              ),
            )}
          >
            <div className="dialog-body">
              <label>
                Name
                <input
                  data-focus
                  required
                  maxLength={100}
                  value={value}
                  onChange={(e) => setValue(e.target.value)}
                />
              </label>
              <label>
                Tags
                <input
                  value={tags}
                  onChange={(e) => setTags(e.target.value)}
                  placeholder="Design, Frontend"
                />
              </label>
              <p>Use a comma between tags. Shared tags connect workspaces on the map.</p>
              <div className="color-picker">
                {palette.map((color, i) => (
                  <button
                    type="button"
                    aria-label={'Accent ' + (i + 1)}
                    style={{ background: color }}
                    key={color}
                    onClick={() => setTint(i)}
                  >
                    {tint === i && <Check size={17} />}
                  </button>
                ))}
              </div>
              <button
                type="button"
                className="line"
                role="checkbox"
                aria-checked={pinned}
                onClick={() => setPinned(!pinned)}
              >
                <CheckBox checked={pinned} />
                Pin to sidebar
              </button>
              <button
                className="text-btn red"
                type="button"
                onClick={() =>
                  a.modal({
                    type: 'confirm',
                    title: 'Disconnect ' + m.w.name + '?',
                    message:
                      'This removes its tasks, snapshots, automations, and undo history from Cortex. Files on disk stay where they are.',
                    method: 'disconnect',
                    data: { ws: m.w.id },
                    button: 'Disconnect',
                  })
                }
              >
                Disconnect workspace
              </button>
            </div>
            <Footer a={a} busy={busy} submit="Save changes" />
          </form>
        </Shell>
      )
  }
}
