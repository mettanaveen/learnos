import type { Ask, Clarification } from '../types.ts'
import AskPanel from './AskPanel.tsx'
import { NO_SOURCE_ASK_ID } from '../engine/nosourceAsk.ts'
import { useEffect, useRef, useState } from 'react'

// "Check these": questions that did not block the plan or lesson. Answering stores them on the course and re-runs the step with the answers.
// fold: inside a lesson they are one closed line until the learner opens it, so they never stand between the learner and the lesson.
export default function CheckThese({ asks, onAnswer, fold }: { fold?: boolean; asks: Ask[]; onAnswer: (asks: Ask[], answers: Record<string, string>) => Promise<void> | void }) {
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const [open, setOpen] = useState(false)
  if (!asks.length) return null
  const body = (
    <>
      <AskPanel
        title={fold ? undefined : 'Check these'}
        busy={busy}
        items={asks.slice(0, 3).map((a) => ({ id: a.id, question: a.ask, why: a.why, ...(a.options?.length ? { options: a.options } : {}) }))}
        onDone={async (ans) => { setBusy(true); setErr(''); try { await onAnswer(asks.slice(0, 3), ans) } catch (e: any) { setErr(e?.message || 'Could not apply your answers. They are saved.') } finally { setBusy(false) } }}
      />
      <p className="small muted">The {fold ? 'lesson' : 'plan'} used its best guess until you answer.</p>
      {err && <p className="err" role="alert">{err}</p>}
    </>
  )
  if (!fold) return <section className="notice checkthese" aria-label="Check these">{body}</section>
  return (
    <details className="checkthese small" onToggle={(e) => setOpen(e.currentTarget.open)}>
      <summary>{asks.length > 1 ? `${Math.min(asks.length, 3)} optional questions about this lesson` : asks[0].id === NO_SOURCE_ASK_ID ? 'No good open source was found. Add one?' : 'An optional question about this lesson'}</summary>
      {open && body}
    </details>
  )
}

// What was assumed, shown as a muted line the learner can change.
export function Assumptions({ items, notes = [], onChange }: { items: Clarification[]; notes?: string[]; onChange?: (c: Clarification, answer: string) => void }) {
  const [open, setOpen] = useState<string | null>(null)
  const [text, setText] = useState('')
  if (!items.length && !notes.length) return null
  return (
    <div className="assumptions small muted">
      {items.map((c) => (
        <p key={c.askId}>
          Assumption: {c.answer ? `${c.ask} ${c.answer}` : `${c.ask} (left to best judgement)`}.{' '}
          {onChange && <button type="button" className="link" aria-expanded={open === c.askId} onClick={() => { setOpen(open === c.askId ? null : c.askId); setText('') }}>Change</button>}
          {open === c.askId && onChange && (
            <span className="row">
              <label className="sr" htmlFor={`as-${c.askId}`}>{c.ask}</label>
              <input id={`as-${c.askId}`} type="text" maxLength={300} value={text} onChange={(e) => setText(e.target.value)} />
              <button type="button" disabled={!text.trim()} onClick={() => { onChange(c, text.trim()); setOpen(null) }}>Save</button>
            </span>
          )}
        </p>
      ))}
      {notes.map((n, i) => <p key={i}>Assumption: {n}</p>)}
    </div>
  )
}

// The answer is stored, but what should use it could not be written again. It scrolls into view: the question that was answered is gone. why '': it is being tried again.
export function UnusedAnswer({ what, why, onAgain }: { what: string; why: string; onAgain: () => void }) {
  const box = useRef<HTMLDivElement>(null)
  useEffect(() => { if (why) box.current?.scrollIntoView?.({ block: 'nearest' }) }, [why])
  if (!why) return <p className="muted small" role="status">Trying again with your answer…</p>
  return (
    <div className="invite" role="alert" ref={box}>
      <p>Your answer is saved, but the {what} with it. {why}</p>
      <button type="button" onClick={onAgain}>Try again</button>
    </div>
  )
}
