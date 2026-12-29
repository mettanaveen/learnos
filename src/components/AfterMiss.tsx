import { useEffect, useId, useRef, useState, type ReactNode } from 'react'
import { gradeItem } from '../api.ts'
import { parseNumber, unitProblem } from '../engine/grade.ts'
import { solutionOf } from '../engine/solution.ts'
import type { Item } from '../types.ts'
import MathText from './MathText.tsx'

type Graded = Awaited<ReturnType<typeof gradeItem>>

// After a miss that is already counted (a review, "Did it stick?", the practice exam): the full answer when it is due, else one more try first.
// When it is due is the same rule as in the lesson (see solution.ts). Nothing here is recorded. `first` is null when no answer was given.
// `contest`: "I think this is marked wrong", shown with the full answer.
// `next` draws the buttons that go on: never blocked, and the main ones once there is no try left.
export default function AfterMiss({ item, first, given = '', next, contest }: { contest?: ReactNode; item: Item; first: Graded | null; given?: string; next?: (done: boolean) => ReactNode }) {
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
  const full = last ? solutionOf(item, last, misses) : { reference: '', afterwards: '' }
  const shown = !!(full.reference || full.afterwards)
  const done = shown || gone || !!last?.ok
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
        {again && last && <p><b>{last.ok ? 'Yes, that works.' : shown ? 'Not this time.' : 'Not quite yet.'}</b> {note ? <MathText text={note} /> : null}</p>}
        {shown && <div className="after">{full.reference && <p><b>Full answer: </b><MathText text={full.reference} /></p>}{full.afterwards && <p><MathText text={full.afterwards} /></p>}</div>}
        {again && done && !gone && <p className="muted small">Your first answer is the one that counts.</p>}
        {gone ? <p>This question was retired, so its answer can no longer be shown. The lesson explains the idea.</p>
          : !done && <p>{misses ? 'Try once more, then the right answer is shown. This try does not count.' : 'The right answer is shown after two tries, or as soon as you get it. They do not count.'}</p>}
      </div>
      {!done && (item.type === 'mcq'
        ? <fieldset className="opts" disabled={busy}><legend className="sr">Choose again</legend>
            {item.options?.map((o, k) => <label key={k} className={`opt ${choice === k ? 'sel' : ''}`}><input type="radio" name={`${uid}-o`} checked={choice === k} onChange={() => setChoice(k)} /><span><MathText text={o} /></span></label>)}
          </fieldset>
        : <><label className="lbl" htmlFor={`${uid}-a`}>Your answer{item.answerUnit ? ` (${item.answerUnit})` : ''}</label>
            <textarea id={`${uid}-a`} rows={item.type === 'text' ? 3 : 1} maxLength={1500} value={answer} disabled={busy} onChange={(e) => setAnswer(e.target.value)} /></>)}
      {err && <p className="err" role="alert">{err}</p>}
      {done && first && contest}
      <div className="row">
        {!done && <button className="primary" onClick={() => void check()} disabled={busy || (item.type === 'mcq' ? choice === null : !answer.trim())}>{busy ? 'Checking…' : 'Check again'}</button>}
        {next?.(done)}
      </div>
    </div>
  )
}
