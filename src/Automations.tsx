import { useState } from 'react'
import {
  AlarmClock,
  Archive,
  Bell,
  CalendarDays,
  Camera,
  Check,
  CircleCheck,
  FolderOpen,
  ListChecks,
  Mic,
  Pencil,
  Play,
  Plus,
  Radio,
  Sparkles,
  Sun,
  Trash2,
  Volume2,
  WandSparkles,
  Zap,
} from 'lucide-react'
import {
  type Actions,
  type Routine,
  type State,
  type Trigger,
  type Step,
  when,
  fullTime,
  api,
  errorMessage,
} from './model'
import { CheckBox, Empty, Heading, Panel, ProjectTag } from './ui'
type Props = { a: Actions; state: State; busy: boolean }
const times: Record<Trigger, string> = {
  manual: 'By voice or button',
  once: 'Once',
  daily: 'Every day',
  weekdays: 'Every weekday',
  startup: 'When Cortex starts',
  switch: 'When I switch to this workspace',
}
const choices: [Step, string, typeof Zap][] = [
  ['task', 'Add a task', CircleCheck],
  ['snapshot', 'Save a snapshot', Camera],
  ['brief', 'Summarize open tasks', ListChecks],
  ['restore', 'Review workspace restore', FolderOpen],
  ['organize', 'Review file moves', WandSparkles],
]
const dateInput = (t: number) => {
  const d = new Date(t)
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 19)
}
export function RoutineForm({ a, state, busy, rule }: Props & { rule?: Partial<Routine> }) {
  const [name, setName] = useState(rule?.name || '')
  const [ws, setWs] = useState((rule?.ws === undefined ? state.active : rule.ws) || '')
  const [trigger, setTrigger] = useState<Trigger>(rule?.trigger || 'manual')
  const [time, setTime] = useState(rule?.time || '09:00')
  const [at, setAt] = useState(dateInput(rule?.at || Date.now() + 3600000))
  const [steps, setSteps] = useState<Step[]>(rule?.steps || [])
  const [message, setMessage] = useState(rule?.message || '')
  const [speak, setSpeak] = useState(rule?.speak || false)
  const submit = async () => {
    if (
      await a.mutate(
        'saveRoutine',
        {
          id: rule?.id,
          name,
          ws: ws || null,
          trigger,
          time,
          at: new Date(at).getTime(),
          steps,
          message,
          speak,
        },
        'Automation saved',
      )
    )
      a.go('Automations')
  }
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault()
        void submit()
      }}
    >
      <div className="dialog-body routine-form">
        <label>
          Automation name
          <input
            required
            maxLength={80}
            data-focus
            value={name}
            placeholder="Morning focus"
            onChange={(e) => setName(e.target.value)}
          />
        </label>
        <small>Say “Run {name.trim() || 'morning focus'}” in Ask Cortex.</small>
        <label>
          Workspace
          <select
            value={ws}
            onChange={(e) => {
              setWs(e.target.value)
              if (!e.target.value) {
                setSteps(steps.filter((x) => x === 'task'))
                if (trigger === 'switch') setTrigger('manual')
              }
            }}
          >
            <option value="">Personal</option>
            {state.workspaces.map((w) => (
              <option key={w.id} value={w.id}>
                {w.name}
              </option>
            ))}
          </select>
        </label>
        <div className="line">
          <label className="grow">
            When
            <select value={trigger} onChange={(e) => setTrigger(e.target.value as Trigger)}>
              {Object.entries(times).map(([k, v]) => (
                <option disabled={k === 'switch' && !ws} value={k} key={k}>
                  {v}
                </option>
              ))}
            </select>
          </label>
          {trigger === 'once' ? (
            <label>
              Local date and time
              <input
                type="datetime-local"
                step="1"
                required
                value={at}
                onChange={(e) => setAt(e.target.value)}
              />
            </label>
          ) : (
            ['daily', 'weekdays'].includes(trigger) && (
              <label>
                Local time
                <input type="time" required value={time} onChange={(e) => setTime(e.target.value)} />
              </label>
            )
          )}
        </div>
        <label>
          {steps.includes('task') ? 'Task title' : 'Reminder message'}
          <input
            required={steps.includes('task') || !steps.length}
            maxLength={220}
            value={message}
            placeholder="Review the project brief"
            onChange={(e) => setMessage(e.target.value)}
          />
        </label>
        <div className="eyebrow">Actions</div>
        <div className="step-grid">
          {choices.map(([key, title, Icon]) => (
            <button
              key={key}
              type="button"
              role="checkbox"
              aria-checked={steps.includes(key)}
              disabled={!ws && key !== 'task'}
              onClick={() =>
                setSteps(steps.includes(key) ? steps.filter((x) => x !== key) : [...steps, key])
              }
            >
              <Icon size={16} />
              {title}
              <CheckBox checked={steps.includes(key)} />
            </button>
          ))}
          {state.platform === 'win32' && (
            <button type="button" role="checkbox" aria-checked={speak} onClick={() => setSpeak(!speak)}>
              <Volume2 size={16} />
              Read aloud
              <CheckBox checked={speak} />
            </button>
          )}
        </div>
        <p>
          {ws
            ? 'Every run leaves a notification. Restores and file moves require approval.'
            : 'Choose a workspace to unlock project actions. Personal reminders also work without a folder.'}{' '}
          {speak ? 'Spoken reminders may be heard by others.' : ''}
        </p>
      </div>
      <div className="dialog-footer">
        <button type="button" className="btn" onClick={() => a.modal(null)}>
          Cancel
        </button>
        <button className="btn primary" disabled={busy || !name.trim()}>
          Save automation
        </button>
      </div>
    </form>
  )
}
export function VoiceSettings({ state, a, busy }: Props) {
  const [testing, setTesting] = useState(false)
  if (state.platform !== 'win32')
    return (
      <Panel title="Voice assistant" icon={Mic}>
        <p className="inside">
          Voice input and spoken replies use Windows speech services. Typed commands and scheduled
          automations are available here.
        </p>
      </Panel>
    )
  const toggle = (key: 'reply' | 'auto') =>
    a.mutate('voiceSettings', { ...state.voice, [key]: !state.voice[key] }, 'Voice preference saved')
  return (
    <Panel title="Voice assistant" icon={Mic}>
      <div className="inside stack">
        <p>
          Press Ctrl+Shift+Space while Cortex is open. Say one command after the listening indicator
          appears. Escape cancels. Install an English Windows speech pack and allow microphone access
          for desktop apps.
        </p>
        {(
          [
            ['reply', 'Speak replies to voice commands'],
            ['auto', 'Send high-confidence transcripts automatically'],
          ] as const
        ).map(([key, title]) => (
          <button
            key={key}
            className="line"
            role="checkbox"
            aria-checked={state.voice[key]}
            disabled={busy}
            onClick={() => toggle(key)}
          >
            <CheckBox checked={state.voice[key]} />
            {title}
          </button>
        ))}
        <p>
          These preferences save immediately. Audio stays on this PC. Sent transcripts follow the
          assistant settings below.
        </p>
        <button
          className="btn"
          onClick={async () => {
            if (testing) {
              await api('stopSpeech')
              return
            }
            setTesting(true)
            try {
              await api('speak', { text: 'Hi, I am Cortex. Your voice assistant is ready.' })
            } catch (e) {
              a.toast(errorMessage(e))
            } finally {
              setTesting(false)
            }
          }}
        >
          <Volume2 size={16} />
          {testing ? 'Stop' : 'Test voice'}
        </button>
      </div>
    </Panel>
  )
}
export function Automations({ state, a, busy }: Props) {
  const [history, setHistory] = useState(false)
  const unread = state.inbox.filter((e) => !e.read).length
  const templates: [typeof Sun, Partial<Routine>, string][] = [
    [
      Sun,
      { name: 'Morning focus', trigger: 'weekdays', time: '09:00', steps: ['brief', 'restore'] },
      'Weekdays at 9 am · Briefing and restore review',
    ],
    [
      Archive,
      { name: 'Wrap up', trigger: 'daily', time: '18:00', steps: ['snapshot', 'organize'] },
      'Daily at 6 pm · Snapshot and file review',
    ],
    [
      AlarmClock,
      {
        name: 'Take a break',
        trigger: 'once',
        at: Date.now() + 25 * 60000,
        message: 'Time to stretch and rest your eyes.',
        steps: [],
        ws: null,
      },
      'In 25 minutes · Personal reminder',
    ],
  ]
  return (
    <>
      <Heading title="Automations" subtitle="Use your voice, a schedule, or a workspace switch.">
        <button className="btn primary" onClick={() => a.modal({ type: 'routine' })}>
          <Plus size={16} />
          New automation
        </button>
      </Heading>
      <div className="routine-banner">
        <div className="line">
          <span className="snap-icon">
            <Radio size={19} />
          </span>
          <div className="grow">
            <h2>Try a reminder</h2>
            <p>“Remind me to review my notes in ten minutes”</p>
          </div>
          <button
            className="btn glass"
            onClick={() => a.modal({ type: 'command', voice: state.platform === 'win32' })}
          >
            <Mic size={16} />
            {state.platform === 'win32' ? 'Speak' : 'Ask Cortex'}
          </button>
        </div>
        <div className="templates">
          {templates.map(([Icon, rule, detail]) => (
            <button key={rule.name} onClick={() => a.modal({ type: 'routine', rule })}>
              <Icon size={18} />
              <strong>{rule.name}</strong>
              <small>{detail}</small>
            </button>
          ))}
        </div>
      </div>
      <div className="hint schedule-hint">
        <CalendarDays size={16} />
        Schedules run while Cortex is open. Missed reminders run once when you return.
      </div>
      <div className="columns auto-columns">
        <Panel icon={Zap} title="My automations">
          {!state.routines.length ? (
            <Empty
              title="Create your first automation"
              body="Pick a template above or combine actions in a new automation."
              icon={Zap}
            />
          ) : (
            state.routines.map((r) => {
              const w = state.workspaces.find((w) => w.id === r.ws)
              const finished = r.trigger === 'once' && !r.enabled && !!r.at && r.at <= Date.now()
              return (
                <div key={r.id} className="routine-row">
                  <div className="line">
                    <h3 className="grow ellipsis" title={r.name}>
                      {r.name}
                    </h3>
                    {finished ? (
                      <small>Ended</small>
                    ) : (
                      <button
                        role="switch"
                        aria-checked={r.enabled}
                        className="switch"
                        aria-label={(r.enabled ? 'Pause ' : 'Enable ') + r.name}
                        disabled={busy}
                        onClick={() => a.mutate('toggleRoutine', { id: r.id })}
                      >
                        <i />
                      </button>
                    )}
                  </div>
                  <ProjectTag w={w} />
                  <p>
                    {times[r.trigger]}
                    {r.time ? ' · ' + r.time : ''}
                  </p>
                  {r.message && <p className="wrap">{r.message}</p>}
                  <small>
                    {choices
                      .filter(([k]) => r.steps.includes(k))
                      .map(([, v]) => v)
                      .join(' · ') || 'Notify'}
                    {r.speak ? ' · Read aloud' : ''}
                  </small>
                  {r.next && <small>Next · {fullTime(r.next)}</small>}
                  {r.last && <small>Last run · {when(r.last)}</small>}
                  <div className="line">
                    <button
                      className="text-btn"
                      disabled={!r.enabled || busy}
                      onClick={() => a.mutate('runRoutine', { id: r.id }, 'Automation ran')}
                    >
                      <Play size={14} />
                      Run now
                    </button>
                    <div className="grow" />
                    <button
                      className="icon"
                      aria-label={'Edit ' + r.name}
                      onClick={() => a.modal({ type: 'routine', rule: r })}
                    >
                      <Pencil size={15} />
                    </button>
                    <button
                      className="icon"
                      aria-label={'Delete ' + r.name}
                      onClick={() =>
                        a.modal({
                          type: 'confirm',
                          title: 'Delete automation?',
                          message:
                            'Remove ' +
                            r.name +
                            ' and its notifications? Existing tasks and snapshots stay in place.',
                          method: 'removeRoutine',
                          data: { id: r.id },
                          button: 'Delete',
                        })
                      }
                    >
                      <Trash2 size={15} />
                    </button>
                  </div>
                </div>
              )
            })
          )}
        </Panel>
        <Panel
          icon={Bell}
          title={'Inbox' + (unread ? ' · ' + unread : '')}
          action={
            <button className="text-btn" onClick={() => setHistory(!history)}>
              {history ? 'Unread' : 'History'}
            </button>
          }
        >
          {(!history && !unread) || !state.inbox.length ? (
            <Empty
              title="No pending reminders"
              body="Results and actions awaiting approval appear here."
              icon={Sparkles}
            />
          ) : (
            state.inbox
              .filter((e) => history || !e.read)
              .map((e) => (
                <div className="routine-row" key={e.id}>
                  <div className="line">
                    <h3 className="grow ellipsis">{e.name}</h3>
                    <small title={fullTime(e.time)}>{when(e.time)}</small>
                  </div>
                  <p className="wrap receipt">{e.message}</p>
                  <div className="line receipt-actions">
                    {e.review.map((kind) => (
                      <button className="btn" key={kind} onClick={() => a.preview({ kind, ws: e.ws })}>
                        {kind === 'restore' ? 'Review restore' : 'Review moves'}
                      </button>
                    ))}
                    {!e.read && (
                      <button
                        className="text-btn"
                        onClick={() => a.mutate('readReceipt', { id: e.id })}
                      >
                        <Check size={15} />
                        Mark read
                      </button>
                    )}
                  </div>
                </div>
              ))
          )}
        </Panel>
      </div>
    </>
  )
}
