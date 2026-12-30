import Figure from './Figure.tsx'
import MathText from './MathText.tsx'
import { useEffect, useId, useRef, useState } from 'react'
import type { ConceptPack, Course, Evidence } from '../types.ts'
import { gradeItem } from '../api.ts'
import { solutionOf } from '../engine/solution.ts'
import AfterMiss from './AfterMiss.tsx'
import Contest, { type SetAside } from './Contest.tsx'
import { sameAnswer } from '../engine/aside.ts'
import { parseNumber, unitProblem } from '../engine/grade.ts'
import { dueQueue, mixedReview, stageMixDue, withPartners, type MixedItem } from '../engine/review.ts'
import { rungPassed } from '../engine/depth.ts'
import { plant } from '../engine/plant.ts'
import SpotMistake from './SpotMistake.tsx'
import { sessionId } from '../store.ts'
import { listPacks } from '../db.ts'

// The optional extra after the last question: a checked calculation from a passed step of a topic in this round.
function extraFrom(items: MixedItem[], packs: ConceptPack[], evidence: Evidence[]) {
  const all = items.flatMap((m) => (packs.find((p) => p.id === m.conceptId)?.rungs ?? []).flatMap((r) => (r.practical?.numerical && rungPassed(evidence.filter((e) => e.conceptId === m.conceptId), m.conceptId, r.rung) ? [r.practical.numerical] : [])))
  const numerical = all[Math.floor(Math.random() * all.length)]
  const planted = numerical && plant(numerical)
  return planted ? { numerical, planted } : null
}

// One question from each of a few due ideas, interleaved. No hints, the first answer counts, and each answer is evidence on its own idea.
export default function MixedReview({ aside = [], onAside, courses, evidence, demo, onEvidence, onHome, onlyIds, backLabel = 'Back to Home' }: { aside?: Evidence[]; onAside?: SetAside; courses: Course[]; evidence: Evidence[]; demo: boolean; onEvidence: (e: Evidence) => void; onHome: () => void; onlyIds?: string[]; backLabel?: string }) {
  const [items, setItems] = useState<MixedItem[] | null>(null) // fixed at the start: answering changes what is due, but not this round
  const [i, setI] = useState(0)
  const [answer, setAnswer] = useState('')
  const [choice, setChoice] = useState<number | null>(null)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const [gone, setGone] = useState(false) // the server no longer has this question's key: it is skipped, not counted
  const [result, setResult] = useState<{ g: Awaited<ReturnType<typeof gradeItem>>; given: string; row: Evidence } | null>(null)
  const [right, setRight] = useState(0)
  const [missedRows, setMissedRows] = useState<Evidence[]>([])
  const [skipped, setSkipped] = useState(0)
  const uid = useId()
  const head = useRef<HTMLHeadingElement>(null)
  const said = useRef<HTMLDivElement>(null)
  const shownAt = useRef(Date.now())
  const loaded = useRef<ConceptPack[]>([])
  const [extra, setExtra] = useState<ReturnType<typeof extraFrom>>(null)

  useEffect(() => {
    let on = true
    listPacks().then((packs: ConceptPack[]) => {
      if (!on) return
      const due = onlyIds ? stageMixDue(courses[0], onlyIds, evidence) : dueQueue(courses, evidence, packs, Date.now(), demo).filter((d) => !('formula' in d && d.formula))
      const paired = withPartners(due, courses, evidence).filter((d) => !onlyIds || onlyIds.includes(d.conceptId)) // a stage round stays in its stage
      loaded.current = packs
      setItems(mixedReview(paired, packs, evidence, undefined, aside))
    }).catch(() => { if (on) setItems([]) })
    return () => { on = false }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  useEffect(() => { head.current?.focus(); shownAt.current = Date.now() }, [i, items])
  useEffect(() => { if (result) said.current?.focus() }, [result]) // the button that was pressed is gone

  async function submit() {
    const m = items![i]
    const item = m.item
    if (item.type === 'mcq' && choice === null) return
    if (item.type === 'number' && parseNumber(answer) === null) { setErr('Type a number.'); return }
    const unit = item.type === 'number' && unitProblem(item, answer)
    if (unit) { setErr(unit); return }
    if (item.type === 'text' && !answer.trim()) return
    setBusy(true); setErr('')
    let g: Awaited<ReturnType<typeof gradeItem>>
    try { g = await gradeItem(item, { choice, answer }) } catch (e: any) { if (e?.code === 'KEY_GONE') { setGone(true); setSkipped((n) => n + 1); setErr('This question was retired, so it does not count.') } else setErr(e.message); setBusy(false); return }
    setBusy(false)
    const ok = g.ok, given = (item.type === 'mcq' ? item.options?.[choice ?? -1] ?? '' : answer).slice(0, 400)
    const row: Evidence = { itemId: item.id, conceptId: m.conceptId, rung: m.rung, kind: item.kind, correct: ok, hintsUsed: 0, answer: given, session: sessionId(), at: Date.now(), ms: Date.now() - shownAt.current }
    onEvidence(row)
    if (ok) setRight((r) => r + 1); else setMissedRows((l) => [...l, row])
    setResult({ g, given, row })
  }
  function next() { if (i + 1 >= items!.length) setExtra(extraFrom(items!, loaded.current, evidence)); setResult(null); setAnswer(''); setChoice(null); setErr(''); setGone(false); setI(i + 1) }

  if (!items) return <p className="muted" role="status">Picking questions…</p>
  if (items.length === 0) return (
    <div><p>Nothing to mix right now.</p><button className="primary" onClick={onHome}>{backLabel}</button></div>
  )
  const set = missedRows.filter((r) => aside.some((x) => sameAnswer(x, r))).length
  if (i >= items.length) return (
    <div>
      <h2 ref={head} tabIndex={-1} role="status">Done — {right} of {items.length - skipped - set} right{set > 0 && `, ${set} set aside`}</h2>
      {extra && <SpotMistake numerical={extra.numerical} planted={extra.planted} />}
      <button className="primary" onClick={onHome}>{backLabel}</button>
    </div>
  )
  const m = items[i]
  const item = m.item
  const missed = !!result && !result.g.ok
  const hint = result && missed ? (result.g.belief ? `A common reason for this choice: ${result.g.belief}` : result.g.feedback) : ''
  const after = result && !missed ? solutionOf(item, result.g).afterwards : ''
  const go = (main: boolean) => <button className={main ? 'primary' : ''} onClick={next}>{i + 1 >= items.length ? 'Finish' : 'Next'}</button>
  return (
    <div className="testout">
      <h2 ref={head} tabIndex={-1}>{m.title}</h2>
      <p className="muted small">Question {i + 1} of {items.length}. No hints here, and the first answer counts.</p>
      {item.figure && <Figure key={item.id} figure={item.figure} stems={[item.prompt]} />}
      <p id={`${uid}-q`}><MathText text={item.prompt} /></p>
      {item.type === 'mcq' && !missed && (
        <fieldset aria-labelledby={`${uid}-q`} disabled={!!result}><legend className="sr">Choose one</legend>
          {item.options?.map((o, k) => (<label key={k} className="opt"><input type="radio" name={`${uid}-${i}`} checked={choice === k} onChange={() => setChoice(k)} /> <MathText text={o} /></label>))}
        </fieldset>
      )}
      {item.type !== 'mcq' && !missed && <><label className="sr" htmlFor={`${uid}-a`}>Your answer</label><textarea id={`${uid}-a`} rows={item.type === 'text' ? 3 : 1} value={answer} disabled={!!result} onChange={(e) => setAnswer(e.target.value)} /></>}
      {err && <p className="err" role="alert">{err}</p>}
      {result ? (
        <>
          <div className={`result ${missed ? 'bad' : 'good'}`} ref={said} tabIndex={-1} role="status">
            <b>{missed ? 'Not quite yet.' : 'Yes, that works.'}</b> {hint && <MathText text={hint} />}
            {after && <div className="after"><MathText text={after} /></div>}
          </div>
          {m.pairWith && <p>These two are easy to mix up: {m.pairWith} and {m.title}. What told you which one to use?</p>}
          {missed ? <AfterMiss key={item.id} item={item} first={result.g} given={result.given} next={go} contest={onAside && <Contest answer={result.row} question={item.prompt} evidence={evidence} aside={aside} onAside={onAside} />} /> : go(true)}
        </>
      ) : gone ? go(true) : <button className="primary" onClick={submit} disabled={busy}>{busy ? 'Checking…' : 'Check'}</button>}
    </div>
  )
}
