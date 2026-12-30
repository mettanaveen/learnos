import MathText from './MathText.tsx'
import { useMemo, useState } from 'react'
import type { ConceptPack, Evidence } from '../types.ts'
import { fillDrill, gradeTyped } from '../engine/calc.ts'
import { formulaHints } from '../engine/solution.ts'
import { formulaId } from '../engine/review.ts'
import { sessionId } from '../store.ts'
import Formula from './Formula.tsx'

// A review card for one rung's formula. With a drill, the learner writes the formula and code grades it; without, they write it on paper and compare.
// The first answer counts. A miss brings hints and never the formula; it comes back in a later review.
export default function FormulaCard({ pack, rung, onEvidence, onDone }: { pack: ConceptPack; rung: number; onEvidence: (e: Evidence) => void; onDone: () => void }) {
  const pr = pack.rungs.find((r) => r.rung === rung)?.practical
  const [text, setText] = useState('')
  const [shown, setShown] = useState(false)
  const [bad, setBad] = useState(false)
  const [misses, setMisses] = useState(0)
  const [right, setRight] = useState(false)
  const t0 = useMemo(() => Date.now(), [])
  if (!pr) return null
  const id = formulaId(pack.id, rung)
  const mark = (correct: boolean, self = false) => {
    if (!misses) onEvidence({ itemId: id, conceptId: id, rung, kind: 'core', correct, hintsUsed: 0, session: sessionId(), at: Date.now(), ms: Date.now() - t0, answer: self ? 'self-marked' : text.slice(0, 400) })
    if (correct) setRight(true); else { setMisses((n) => n + 1); setShown(false) }
  }
  const d = pr.drill
  const hints = misses > 0 && !right && (
    <div role="status">
      <p>Not the same yet. This formula comes back in a later review.</p>
      {formulaHints(pr, misses).map((h, i) => <p key={i} className="hint"><b>Hint{i ? ` ${i + 1}` : ''}: </b><MathText text={h} /></p>)}
    </div>
  )
  return (
    <div className="card">
      <p className="small muted">{pack.title}</p>
      {right ? (
        <>
          <p>{misses ? 'Right now. Your first answer is the one that counts.' : 'Right.'}</p>
          <Formula p={pr} />
          <button className="primary" onClick={onDone}>Done</button>
        </>
      ) : d ? (
        <form onSubmit={(e) => { e.preventDefault(); if (!text.trim()) return; const g = gradeTyped(text, d.expr, d.vars); setBad(g === 'unreadable'); if (g !== 'unreadable') mark(g === 'right') }}>
          <p><MathText text={fillDrill(d.question, Object.fromEntries(Object.keys(d.vars).map((k) => [k, k])))} /></p>
          {hints}
          <label className="small" htmlFor="fc-in">Write it with {Object.keys(d.vars).join(' and ')}</label>
          <input id="fc-in" value={text} onChange={(e) => { setText(e.target.value); setBad(false) }} autoComplete="off" autoFocus />
          {bad && <p role="alert" className="small">I could not read that. Use letters like {Object.keys(d.vars).join(' and ')}, and * for times.</p>}
          <button className="primary" disabled={!text.trim()}>{misses ? 'Check again' : 'Check'}</button>{' '}
          {misses > 0 && <button type="button" onClick={onDone}>Go on</button>}
        </form>
      ) : shown ? (
        <>
          <Formula p={pr} />
          <p className="small muted">Is yours the same? You mark this yourself.</p>
          <button onClick={() => mark(true, true)}>The same</button> <button onClick={() => mark(false, true)}>Different</button>
        </>
      ) : misses > 0 ? (
        <>
          {hints}
          <button className="primary" onClick={onDone}>Go on</button>
        </>
      ) : (
        <>
          <p>Recall the formula for this step, and write it on paper.</p>
          <button className="primary" onClick={() => setShown(true)}>I wrote it: compare</button> <button onClick={() => mark(false, true)}>I can’t recall it</button>
        </>
      )}
    </div>
  )
}
