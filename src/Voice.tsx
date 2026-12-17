import { useEffect, useRef, useState } from 'react'
import { Mic, Square, Volume2 } from 'lucide-react'
import { api, errorMessage, type Actions, type Answer, type State } from './model'

type Capture = { text: string; language: string; confidence: number; dictation: boolean }
export function useVoice(
  state: State,
  a: Actions,
  begin: boolean,
  send: (text: string) => void,
  edit: (text: string) => void,
) {
  const [phase, setPhase] = useState<'off' | 'starting' | 'listening'>('off')
  const [note, setNote] = useState('')
  const [spoken, setSpoken] = useState(false)
  const epoch = useRef(0)
  const live = useRef(false)
  function stop() {
    epoch.current++
    if (live.current) void api('stopSpeech')
    live.current = false
    setPhase('off')
  }
  async function listen() {
    if (live.current) {
      stop()
      return
    }
    const current = ++epoch.current
    live.current = true
    setNote('')
    setPhase('starting')
    try {
      const result = await api<Capture | null>('listen')
      if (current !== epoch.current || !result) return
      const text = result.text
        .trim()
        .replace(/^(hey )?cortex[, ]+/i, '')
        .replace(/[.!?]+$/, '')
        .slice(0, 600)
      if (!text) {
        setNote('Try saying a complete command.')
        return
      }
      setSpoken(true)
      edit(text)
      if (state.voice.auto && result.confidence >= 0.8) send(text)
      else
        setNote(
          (result.confidence < 0.8 ? 'Check the wording' : 'Ready to send') +
            ' · ' +
            result.language +
            (result.dictation ? '' : ' · Commands only'),
        )
    } catch (e) {
      if (current === epoch.current) setNote(errorMessage(e))
    } finally {
      if (current === epoch.current) {
        live.current = false
        setPhase('off')
      }
    }
  }
  useEffect(() => {
    const unsubscribe = window.cortex.onEvent((e) => {
      if (e.type === 'listening' && live.current) setPhase('listening')
    })
    window.addEventListener('blur', stop)
    if (begin) void listen()
    return () => {
      unsubscribe()
      window.removeEventListener('blur', stop)
      stop()
    }
  }, [])
  function reply(answer: Answer, fromMic: boolean) {
    if (!fromMic || !state.voice.reply) return
    const replies: Record<string, string> = {
      answer: answer.text || 'No answer.',
      plan: 'Please review the proposed action.',
      draft: 'Check the time and save your reminder.',
      routine: 'Running ' + answer.rule?.name,
      workspace: 'Opening workspace.',
      tasks: 'Here are your tasks.',
      map: 'Here are your connections.',
      automations: 'Here are your automations.',
    }
    void api('speak', { text: replies[answer.kind] || 'Here are the results.' }).catch((e) =>
      a.toast(errorMessage(e)),
    )
  }
  return { listen, phase, note, spoken, reply }
}
export function VoiceButton({
  phase,
  listen,
  disabled,
}: {
  phase: string
  listen: () => void
  disabled: boolean
}) {
  return (
    <button
      disabled={disabled}
      className={'icon voice-button ' + phase}
      type="button"
      onClick={listen}
      aria-label={phase === 'off' ? 'Speak a command' : 'Cancel listening'}
      title={phase === 'off' ? 'Speak a command' : 'Cancel listening'}
    >
      {phase === 'off' ? <Mic size={18} /> : <Square size={14} fill="currentColor" />}
    </button>
  )
}
export function ReadAloud({ text, a }: { text: string; a: Actions }) {
  return (
    <button
      className="text-btn"
      onClick={() => api('speak', { text }).catch((e) => a.toast(errorMessage(e)))}
    >
      <Volume2 size={16} />
      Read aloud
    </button>
  )
}
