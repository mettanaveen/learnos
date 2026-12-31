import MathText from './MathText.tsx'
import { useId, useMemo, useState } from 'react'
import type { Evidence, Practical } from '../types.ts'
import { drawVars, evalWith, fillDrill } from '../engine/calc.ts'
import { gradeNumber, parseNumber, unitProblem } from '../engine/grade.ts'
import { leaks } from '../engine/leak.ts'
import PlotIt from './PlotIt.tsx'
import { sessionId } from '../store.ts'

const hash = (s: string) => { let h = 0; for (const c of s) h = (h * 31 + c.charCodeAt(0)) | 0; return (h >>> 0).toString(36) }

// Change one factor and predict the result. The numbers are drawn here and the answer is computed here, never by the model.
export default function NumericDrill({ drill, conceptId, rung, evidence, onEvidence }: { drill: NonNullable<Practical['drill']>; conceptId: string; rung: number; evidence: Evidence[]; onEvidence: (e: Evidence) => void }) {
  const [round, setRound] = useState(0)
  const uid = useId()
  const [typed, setTyped] = useState('')
  const [plot, setPlot] = useState(false)
  const [state, setState] = useState<'ask' | 'wrong' | 'right'>('ask')
  const [ask, setAsk] = useState('') // a typo or an unknown unit: asked again, never counted
  const itemId = `num:${conceptId}:${rung}:${hash(drill.expr)}`
  const q = useMemo(() => {
    for (let t = 0; t < 10; t++) {
      const vals = drawVars(drill.vars)
      const answer = evalWith(drill.expr, vals)
      if (answer === null) continue
      const text = fillDrill(drill.question, vals)
      const item = { id: itemId, kind: 'core' as const, type: 'number' as const, skill: 'calc' as const, prompt: text, answerNumber: Number(answer.toPrecision(6)), answerUnit: drill.unit || null, referenceAnswer: '', hints: [], afterwards: '' }
      if (!leaks(text, item)) return { text, answer: item.answerNumber, item, vals }
    }
    return null
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [drill, round])
  if (!q) return null
  function check() {
    if (!typed.trim()) return
    const again = parseNumber(typed) === null ? 'Type a number (units are optional).' : unitProblem(q!.item, typed) // a typo is not a wrong answer
    if (again) { setState('ask'); setAsk(again); return }
    const ok = gradeNumber(q!.item, typed)
    if (!evidence.some((e) => e.itemId === itemId)) onEvidence({ itemId, conceptId, rung, kind: 'core', correct: ok, format: 'drill', hintsUsed: 0, session: sessionId(), at: Date.now() })
    setState(ok ? 'right' : 'wrong')
  }
  return (
    <div className="drill">
      <h4>Try the numbers</h4>
      <p><MathText text={q.text} /></p>
      <label className="sr" htmlFor={`${uid}-${round}`}>Your answer{drill.unit ? ` in ${drill.unit}` : ''}</label>
      <div className="row">
        <input id={`${uid}-${round}`} inputMode="decimal" value={typed} disabled={state === 'right'} onChange={(e) => { setTyped(e.target.value); setState('ask'); setAsk('') }} onKeyDown={(e) => e.key === 'Enter' && check()} />
        {drill.unit && <span className="muted">{drill.unit}</span>}
        {drill.unitCheck !== 'ok' && <span className="muted small">units not checked</span>}
        <button className="primary" onClick={check} disabled={state === 'right'}>Check</button>
      </div>
      {ask && <p className="err" role="alert">{ask}</p>}
      {state === 'wrong' && <p role="status">Not quite. Look at the formula above: which way should each number push the result? Try again, or ask for new numbers.</p>}
      {state === 'right' && <p role="status">Right. It works out to {q.answer} {drill.unit}.</p>}
      {/* The plot marks this question's numbers, which would give the answer away, so it waits for a right answer. */}
      {state === 'right' && <button type="button" className="link" aria-expanded={plot} onClick={() => setPlot(!plot)}>{plot ? 'Hide the plot' : 'Plot it'}</button>}
      {state === 'right' && plot && <PlotIt key={round} drill={drill} start={q.vals} />}
      <button className="link" onClick={() => { setRound((r) => r + 1); setTyped(''); setState('ask'); setAsk('') }}>New numbers</button>
    </div>
  )
}
