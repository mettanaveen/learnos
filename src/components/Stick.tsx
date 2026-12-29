import { useEffect, useId, useRef, useState } from 'react'
import { getConcept, gradeItem } from '../api.ts'
import { sessionId } from '../store.ts'
import { getPack } from '../db.ts'
import { parseNumber, unitProblem } from '../engine/grade.ts'
import { firstWrong, freshAmong, freshFor, promptsOf, type StickItem } from '../engine/stick.ts'
import { solutionOf } from '../engine/solution.ts'
import type { Course, Evidence, Item } from '../types.ts'
import AfterMiss from './AfterMiss.tsx'
import Contest, { type SetAside } from './Contest.tsx'
import Figure from './Figure.tsx'
import MathText from './MathText.tsx'

interface Props { aside?: Evidence[]; onAside?: SetAside; back?: boolean; list: StickItem[]; courses: Course[]; evidence: Evidence[]; onEvidence: (e: Evidence) => void; onOpen: (courseId: string, conceptId: string) => void; onDone: () => void }
const days = (n: number) => `${n} day${n === 1 ? '' : 's'}`

// "Did it stick?": one new question per topic, no hints, first answer counts. A saved question nobody has answered is used first; only then is one written.
// `back`: the same page asks the new question for an answer that was set aside. It is no week-later check, so its answer is an ordinary one.
export default function Stick({ aside = [], onAside, back, list, courses, evidence, onEvidence, onOpen, onDone }: Props) {
  const [round] = useState(() => list.slice(0, 3)) // fixed at the start: answering takes a topic off the list
  const [met] = useState(() => [...evidence, ...aside]) // and the answers as they were before this round
  const [i, setI] = useState(0)
  const [item, setItem] = useState<Item | null>(null)
  const [choice, setChoice] = useState<number | null>(null)
  const [answer, setAnswer] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const [writing, setWriting] = useState(false)
  const [tries, setTries] = useState(0)
  const [result, setResult] = useState<{ g: Awaited<ReturnType<typeof gradeItem>> | null; given: string; row: Evidence } | null>(null) // g is null after "I don’t remember"
  const uid = useId()
  const head = useRef<HTMLHeadingElement>(null)
  const said = useRef<HTMLDivElement>(null)
  const shownAt = useRef(0)
  const gone = useRef(new Set<string>()) // questions the server retired during this round: never offered again
  const t = round[i] as StickItem | undefined

  useEffect(() => {
    if (!t) return
    let on = true
    const course = courses.find((c) => c.id === t.courseId), at = course?.concepts.findIndex((k) => k.id === t.conceptId) ?? -1
    ;(async () => {
      const pack = await getPack(t.conceptId).catch(() => null)
      const live = pack && { ...pack, rungs: pack.rungs.map((r) => ({ ...r, items: r.items.filter((x) => !gone.current.has(x.id)) })) }
      const contested = aside.flatMap((e) => (e.conceptId === t.conceptId && e.aside?.q ? [e.aside.q] : []))
      const saved = freshFor(live, met, t.conceptId, t.rung)
      let q = saved && freshAmong([saved], contested)
      if (!q) {
        if (!course || at < 0) throw new Error('This topic is no longer in a course.')
        if (on) setWriting(true)
        const asked = [...promptsOf(pack), ...contested]
        const made = await getConcept(course.intent, course.title, course.concepts[at], course.concepts.slice(0, at), [t.rung], asked, 3, undefined, undefined, course.depth, undefined, undefined, { assessment: true })
        q = freshAmong(made.rungs.find((r) => r.rung === t.rung)?.items ?? [], asked)
        if (!q) throw new Error('No new question came back. Try again in a moment.')
      }
      if (on) { setWriting(false); setItem(q); shownAt.current = Date.now() }
    })().catch((e) => { if (on) setErr(e?.message ?? 'Could not prepare a question.') })
    return () => { on = false }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [i, tries])
  useEffect(() => { head.current?.focus() }, [i])
  useEffect(() => { if (result) said.current?.focus() }, [result])

  const record = (ok: boolean, text: string) => {
    const row: Evidence = { format: item!.type, itemId: item!.id, conceptId: t!.conceptId, rung: t!.rung, kind: item!.kind, correct: ok, hintsUsed: 0, answer: text.slice(0, 400), session: sessionId(), at: Date.now(), ms: Date.now() - shownAt.current, ...(back ? {} : { source: 'stick' as const }) }
    onEvidence(row)
    return row
  }
  async function submit() {
    if (!item) return
    if (item.type === 'number' && parseNumber(answer) === null) { setErr('Type a number (units are optional).'); return }
    const unit = item.type === 'number' && unitProblem(item, answer)
    if (unit) { setErr(unit); return }
    setBusy(true); setErr('')
    try {
      const g = await gradeItem(item, { choice, answer })
      const given = item.type === 'mcq' ? item.options?.[choice ?? -1] ?? '' : answer
      setResult({ g, given, row: record(g.ok, given) })
    } catch (e: any) {
      if (e?.code === 'KEY_GONE') { gone.current.add(item.id); onceMore(); setErr('That question was retired, so it does not count. Here is another.') } else setErr(e.message)
    } finally { setBusy(false) }
  }
  function onceMore() { setErr(''); setItem(null); setChoice(null); setAnswer(''); setTries((n) => n + 1) }
  function next() { setResult(null); setItem(null); setChoice(null); setAnswer(''); setErr(''); setI(i + 1) }

  if (!t) return (
    <div className="wrap you">
      <h1 ref={head} tabIndex={-1}>{round.length ? 'That’s all for now' : 'Nothing to check yet'}</h1>
      <p>{back ? 'Your You page lists what you set aside.' : round.length ? 'Your You page shows what held up.' : 'A topic is ready a week after you last worked on it.'}</p>
      <button className="primary" onClick={onDone}>See your page</button>
    </div>
  )
  const before = firstWrong(met, t.conceptId)
  const ok = !!result?.g?.ok, missed = !!result && !ok
  const note = !missed ? '' : result.g?.belief ? `A common reason for this answer: ${result.g.belief}` : result.g?.feedback ?? ''
  const after = ok && item ? solutionOf(item, result!.g!, 0).afterwards : ''
  const buttons = (done: boolean) => <>
    {missed && <button className={done ? 'primary' : ''} onClick={() => onOpen(t.courseId, t.conceptId)}>Go over it</button>}
    <button className={ok ? 'primary' : ''} onClick={i + 1 < round.length ? next : onDone}>{i + 1 < round.length ? 'Next topic' : 'See your page'}</button>
  </>
  return (
    <div className="wrap you stick">
      <p className="lbl">{back ? 'A new question for an answer you set aside' : 'Did it stick?'}{round.length > 1 && ` ${i + 1} of ${round.length}`}</p>
      <h1 ref={head} tabIndex={-1}>{t.title}</h1>
      <p className="muted small">{t.days && !back ? `You last worked on this ${days(t.days)} ago. ` : ''}One new question, no hints. Your first answer counts.</p>
      {!item && !err && <p className="muted" role="status">{writing ? 'Writing a new question. This can take up to a minute…' : 'Finding a new question…'}</p>}
      {item && (
        <>
          {item.figure && <Figure figure={item.figure} stems={[item.prompt]} />}
          <p className="lead" id={`${uid}-q`}><MathText text={item.prompt} /></p>
          {missed ? null : item.type === 'mcq'
            ? <fieldset className="opts" aria-labelledby={`${uid}-q`} disabled={!!result || busy}><legend className="sr">Choose one</legend>
                {item.options?.map((o, k) => <label key={k} className={`opt ${choice === k ? 'sel' : ''}`}><input type="radio" name={`${uid}-${i}`} checked={choice === k} onChange={() => setChoice(k)} /><span><MathText text={o} /></span></label>)}
              </fieldset>
            : <><label className="lbl" htmlFor={`${uid}-a`}>Your answer{item.answerUnit ? ` (${item.answerUnit})` : ''}</label>
                <textarea id={`${uid}-a`} rows={item.type === 'text' ? 3 : 1} value={answer} disabled={!!result || busy} onChange={(e) => setAnswer(e.target.value)} /></>}
        </>
      )}
      {err && <p className="err" role="alert">{err}</p>}
      {!item && err && <div className="row"><button className="primary" onClick={onceMore}>Try again</button><button onClick={onDone}>Not now</button></div>}
      {item && !result && (
        <div className="row">
          <button className="primary" onClick={() => void submit()} disabled={busy || (item.type === 'mcq' ? choice === null : !answer.trim())}>{busy ? 'Checking…' : 'Check'}</button>
          <button disabled={busy} onClick={() => { setErr(''); setResult({ g: null, given: '', row: record(false, '') }) }}>I don’t remember</button>
        </div>
      )}
      {result && (
        <>
          <div className={`result ${ok ? 'good' : 'bad'}`} ref={said} tabIndex={-1} role="status">
            <b>{back ? (ok ? 'Yes, that works.' : 'Not quite yet.') : ok ? 'It stuck.' : 'It slipped.'}</b>{' '}
            {back ? null : ok ? (t.days ? `Right without help, ${days(t.days)} later.` : 'Right without help.') : 'That is normal, and now you know what to go over.'}
            {note && <p><MathText text={note} /></p>}
            {ok && before && !back && <p>At first you answered: “<MathText text={before} />”</p>}
            {after && <div className="after"><MathText text={after} /></div>}
          </div>
          {missed && item ? <AfterMiss key={item.id} item={item} first={result.g} given={result.given} next={buttons} contest={onAside && <Contest answer={result.row} question={item.prompt} evidence={evidence} aside={aside} onAside={onAside} />} /> : <div className="row">{buttons(true)}</div>}
        </>
      )}
    </div>
  )
}
