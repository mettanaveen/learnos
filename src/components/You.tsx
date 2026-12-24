import { useEffect, useMemo, useRef, useState } from 'react'
import { getAim, setAim as storeAim } from '../db.ts'
import type { Course, Evidence } from '../types.ts'
import { cardText, youOf, type Skill } from '../engine/you.ts'
import { agoText } from '../engine/review.ts'
import { levelName } from '../engine/levels.ts'
import { stickList } from '../engine/stick.ts'
import { BACK_AFTER, backList, OPEN_MAX, openAsides } from '../engine/aside.ts'
import type { SetAside } from './Contest.tsx'
import MathText from './MathText.tsx'

interface Props { aside?: Evidence[]; onAside?: SetAside; onBack?: (conceptId: string) => void; courses: Course[]; active: Course[]; demo: boolean; onStick: (conceptId?: string) => void; evidence: Evidence[]; name: string; onName: (v: string) => void; onOpen: (courseId: string, conceptId: string) => void; onHome: () => void }

// The learner's own page: a name, what they are working toward, and what their answers show. It is saved with the rest of the learning data, not published.
export default function You({ aside = [], onAside, onBack, courses, active, demo, onStick, evidence, name, onName, onOpen, onHome }: Props) {
  const y = useMemo(() => youOf(courses, evidence), [courses, evidence])
  const [now] = useState(() => Date.now())
  const st = useMemo(() => stickList(active, evidence, now, demo), [active, evidence, now, demo])
  const inDays = (at: number) => { const d = Math.max(1, Math.ceil((at - now) / 86400000)); return d === 1 ? 'tomorrow' : `in ${d} days` }
  const [aim, setAim] = useState('')
  const typed = useRef(false) // typing before the saved text has loaded wins
  useEffect(() => { getAim().then((v) => { if (!typed.current) setAim(v) }).catch(() => { /* no database: starts empty */ }) }, [])
  const [msg, setMsg] = useState('')
  const saveAim = (v: string) => { typed.current = true; setAim(v); void storeAim(v).catch(() => { /* kept for this visit */ }) }
  const copy = async () => {
    try { await navigator.clipboard.writeText(cardText(name, aim, y)); setMsg('Copied. Paste it wherever you like.') } catch { setMsg('This browser did not allow copying.') }
  }
  const list = (rows: Skill[]) => (
    <ul className="plain youlist">
      {rows.map((r) => <li key={r.conceptId}><button className="link" onClick={() => onOpen(r.conceptId.split('.')[0], r.conceptId)}>{r.title}</button> <span className="muted small">{r.top >= 0 ? `Reached ${levelName(r.top)}, step ${r.step} of ${r.steps}. ` : ''}{r.right ? `Last right ${agoText(r.right)}.` : r.course}{r.stick && (r.stick.ok ? <> <b>Held up {r.stick.days} days later.</b></> : ` Slipped after ${r.stick.days} days.`)}</span></li>)}
    </ul>
  )
  return (
    <div className="wrap you">
      <h1>{name.trim() || 'You'}</h1>
      <div className="youme">
        <div><label className="lbl" htmlFor="you-name">Name</label><input id="you-name" value={name} maxLength={60} autoComplete="given-name" onChange={(e) => onName(e.target.value)} /></div>
        <div><label className="lbl" htmlFor="you-aim">Working toward</label><input id="you-aim" value={aim} maxLength={120} placeholder="An exam, a project, or just curious" onChange={(e) => saveAim(e.target.value)} /></div>
      </div>
      <p className="muted small">Filled only from your own answers. There is no public page: it is shared only if you copy it.</p>

      {(st.ready.length > 0 || st.waiting.length > 0) && (
        <section aria-labelledby="stick-h">
          <h2 id="stick-h">Did it stick?</h2>
          <p className="muted small">A week after you last worked on a topic, one new question without hints shows whether it lasted.</p>
          {st.ready.length > 0 && <>
            <ul className="plain youlist">{st.ready.slice(0, 5).map((r) => <li key={r.conceptId}><button className="link" onClick={() => onStick(r.conceptId)}>{r.title}</button>{r.days > 0 && <span className="muted small"> Left alone for {r.days} days.</span>}</li>)}</ul>
            <button className="primary" onClick={() => onStick()}>Check {st.ready.length === 1 ? 'it' : st.ready.length > 3 ? '3 topics' : `${st.ready.length} topics`} now</button>
          </>}
          {!st.ready.length && <p className="small">Next: {st.waiting[0].title}, {inDays(st.waiting[0].at)}.</p>}
        </section>
      )}

      <section aria-labelledby="can-h">
        <h2 id="can-h">What you can do</h2>
        {y.can.length ? y.can.map(([field, rows]) => <div key={field}><h3 className="shelfh">{field}</h3>{list(rows)}</div>)
          : <p className="muted">Nothing here yet. Answer the questions in a lesson and what you understand appears here.</p>}
      </section>
      {y.again.length > 0 && (
        <section aria-labelledby="again-h">
          <h2 id="again-h">Check again</h2>
          <p className="muted small">You had these, but your latest answer missed. One right answer moves it back up.</p>
          {list(y.again)}
        </section>
      )}
      {y.turned.length > 0 && (
        <section aria-labelledby="turn-h">
          <h2 id="turn-h">You changed your mind</h2>
          <p className="muted small">You got these wrong at first. You understand them now.</p>
          <ul className="plain youlist">
            {y.turned.map((r) => <li key={r.conceptId}><button className="link" onClick={() => onOpen(r.conceptId.split('.')[0], r.conceptId)}>{r.title}</button>{r.before && <span className="muted small"> At first you answered “<MathText text={r.before} />”.</span>}{r.stick?.ok && <span className="small"> <b>Still right {r.stick.days} days later.</b></span>}</li>)}
          </ul>
        </section>
      )}
      {aside.length > 0 && onAside && <SetAsideList {...{ aside, onAside, onBack, courses, active, evidence, now }} />}
      {y.now.length > 0 && <section aria-labelledby="now-h"><h2 id="now-h">Working on now</h2>{list(y.now)}</section>}
      <div className="row">
        {y.can.length > 0 ? <button className="primary" onClick={() => void copy()}>Copy as text</button> : <button className="primary" onClick={onHome}>Find something to learn</button>}
        {msg && <span className="small" role="status">{msg}</span>}
      </div>
    </div>
  )
}

// Answers the learner set aside, newest first: what was asked, what they said, and what happens next.
function SetAsideList({ aside, onAside, onBack, courses, active, evidence, now }: { aside: Evidence[]; onAside: SetAside; onBack?: (conceptId: string) => void; courses: Course[]; active: Course[]; evidence: Evidence[]; now: number }) {
  const [err, setErr] = useState('')
  const all = [...evidence, ...aside], open = new Set(openAsides(all, now)), ready = new Set(backList(active, all, now).map((r) => r.conceptId))
  const rows = [...aside].sort((a, b) => b.aside!.at - a.aside!.at)
  const line = (e: Evidence) => {
    const c = courses.find((x) => x.concepts.some((k) => k.id === e.conceptId)), left = e.aside!.at + BACK_AFTER - now
    return (
      <li key={`${e.conceptId} ${e.itemId} ${e.at}`}>
        <b>{c?.concepts.find((k) => k.id === e.conceptId)?.title ?? 'A topic'}</b>
        {e.aside!.q && <p><MathText text={e.aside!.q} /></p>}
        <p className="muted small">{e.answer && <>Your answer: “<MathText text={e.answer} />”. </>}{e.aside!.why && <>Your note: “{e.aside!.why}”. </>}{!open.has(e) ? 'You have answered a new question on this since.' : ready.has(e.conceptId) ? 'A new question is ready.' : left > 0 ? 'A new question comes tomorrow.' : 'Its course is in the archive. Restore it to get a new question.'}</p>
        <div className="row">
          {open.has(e) && ready.has(e.conceptId) && onBack && <button onClick={() => onBack(e.conceptId)}>Answer the new question</button>}
          <button className="link small" onClick={() => { setErr(''); onAside(e, false).catch((x) => setErr(x.message)) }}>Count it after all</button>
        </div>
      </li>
    )
  }
  const done = rows.filter((e) => !open.has(e))
  return (
    <section aria-labelledby="aside-h">
      <h2 id="aside-h">Set aside</h2>
      <p className="muted small">You think these were marked wrong. They count neither as right nor as wrong. At most {OPEN_MAX} can wait for a new question.</p>
      <ul className="plain asidelist">{rows.filter((e) => open.has(e)).map(line)}</ul>
      {done.length > 0 && <details className="fold"><summary>Answered again since ({done.length})</summary><ul className="plain asidelist">{done.map(line)}</ul></details>}
      {err && <p className="err" role="alert">{err}</p>}
    </section>
  )
}
