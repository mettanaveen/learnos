import { useEffect, useId, useRef, useState, type ReactNode } from 'react'
import { gradeItem } from '../api.ts'
import { parseNumber, unitProblem } from '../engine/grade.ts'
import { hintsAfter, HINTS_MAX, solutionOf } from '../engine/solution.ts'
import type { Item } from '../types.ts'
import MathText from './MathText.tsx'

type Graded = Awaited<ReturnType<typeof gradeItem>>

// After a miss that is already counted (a review, "Did it stick?", the practice exam): hints, one more after each try, and never the answer.
// The answer and why follow only a right try (see solution.ts). Nothing here is recorded. `first` is null when no answer was given.
// `contest`: "I think this is marked wrong", from the second miss on. `later`: how this idea comes back for somebody who goes on without it.
// `next` draws the buttons that go on: never blocked, and the main ones after a right try or two misses.
export default function AfterMiss({ item, first, given = '', next, contest, later = 'This topic comes back later with another question.' }: { later?: string; contest?: ReactNode; item: Item; first: Graded | null; given?: string; next?: (done: boolean) => ReactNode }) {
  const [last, setLast] = useState<Graded | null>(first)
  const [misses, setMisses] = useState(first ? 1 : 0)
  const [choice, setChoice] = useState<number | null>(null)
  const [answer, setAnswer] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const [gone, setGone] = useState(false) // the server no longer has the key
  const uid = useId()
  const said = useRef<HTMLDivElement>(null)
  const again = last !== first
  const full = last ? solutionOf(item, last) : { reference: '', afterwards: '' }
  const shown = !!(full.reference || full.afterwards)
  const done = gone || !!last?.ok
  const free = done || misses >= 2 // going on is as good a choice as another try
  const hints = done ? [] : hintsAfter(item, misses)
  useEffect(() => { if (again || gone) said.current?.focus() }, [again, last, gone])

  async function check() {
    if (item.type === 'number' && parseNumber(answer) === null) { setErr('Type a number (units are optional).'); return }
    const unit = item.type === 'number' && unitProblem(item, answer)
    if (unit) { setErr(unit); return }
    setBusy(true); setErr('')
    try {
      const g = await gradeItem(item, { choice, answer })
      if (!g.ok) setMisses((n) => n + 1)
      setLast(g); setChoice(null); setAnswer('')
    } catch (e: any) { if (e?.code === 'KEY_GONE') setGone(true); else setErr(e.message) } finally { setBusy(false) }
  }

  const note = again && last && !last.ok ? (last.belief ? `A common reason for this answer: ${last.belief}` : last.feedback) : ''
  return (
    <div className="aftermiss">
      {given && !done && <p className="muted small">Your first answer: “<MathText text={given} />”</p>}
      <div ref={said} tabIndex={-1} role="status">
        {again && last && <p><b>{last.ok ? 'Yes, that works.' : 'Not quite yet.'}</b> {note ? <MathText text={note} /> : null}</p>}
        {shown && <div className="after">{full.reference && <p><b>Full answer: </b><MathText text={full.reference} /></p>}{full.afterwards && <p><MathText text={full.afterwards} /></p>}</div>}
        {again && done && !gone && <p className="muted small">Your first answer is the one that counts.</p>}
        {hints.map((h, i) => <p key={i} className="hint"><b>Hint{hints.length > 1 ? ` ${i + 1}` : ''}: </b><MathText text={h} /></p>)}
        {gone ? <p>This question was retired, so it can no longer be checked. The lesson explains the idea.</p>
          : !done && <p>{free ? `${misses >= HINTS_MAX ? 'Those are all the hints. ' : ''}Try again, or go on. ${later}` : `Try again${hints.length ? ' with the hint' : ''}. This try does not count.`}</p>}
      </div>
      {!done && (item.type === 'mcq'
        ? <fieldset className="opts" disabled={busy}><legend className="sr">Choose again</legend>
            {item.options?.map((o, k) => <label key={k} className={`opt ${choice === k ? 'sel' : ''}`}><input type="radio" name={`${uid}-o`} checked={choice === k} onChange={() => setChoice(k)} /><span><MathText text={o} /></span></label>)}
          </fieldset>
        : <><label className="lbl" htmlFor={`${uid}-a`}>Your answer{item.answerUnit ? ` (${item.answerUnit})` : ''}</label>
            <textarea id={`${uid}-a`} rows={item.type === 'text' ? 3 : 1} maxLength={1500} value={answer} disabled={busy} onChange={(e) => setAnswer(e.target.value)} /></>)}
      {err && <p className="err" role="alert">{err}</p>}
      {free && first && contest}
      <div className="row">
        {!done && <button className="primary" onClick={() => void check()} disabled={busy || (item.type === 'mcq' ? choice === null : !answer.trim())}>{busy ? 'Checking…' : 'Check again'}</button>}
        {next?.(free)}
      </div>
    </div>
  )
}
