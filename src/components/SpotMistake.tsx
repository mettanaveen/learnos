import { useEffect, useId, useRef, useState } from 'react'
import type { Line, Planted } from '../engine/plant.ts'
import { formatNumber, type Numerical } from '../engine/numerical.ts'
import { unitMath } from '../engine/latex.ts'
import MathText from './MathText.tsx'

// One optional extra after a mixed review: nothing is stored or counted. A miss brings a hint, the same with and without a mistake, never the answer.
const SPOT_HINTS = ['Work out each line yourself, from the top.', 'Compare each result with a rough estimate.', 'Look at the signs, at times and divided, and at the powers of ten.']

function Calc({ line, text }: { line: Line; text: string }) {
  return <>{text && !/\d/.test(text) && <><MathText text={text} />: </>}{line.expr.replace(/\*/g, ' × ')} = <b>{formatNumber(line.result)}</b>{line.unit && <> <MathText text={unitMath(line.unit)} /></>}</> // a step's words may hold the right number
}

export default function SpotMistake({ numerical, planted }: { numerical: Numerical; planted: Planted }) {
  const [pick, setPick] = useState<number | 'none' | null>(null)
  const [misses, setMisses] = useState(0)
  const [state, setState] = useState<'open' | 'solved' | 'skipped'>('open')
  const name = useId()
  const said = useRef<HTMLDivElement>(null)
  useEffect(() => { if (state === 'solved') said.current?.focus() }, [state]) // the button that was pressed is gone
  if (state === 'skipped') return null
  const { lines, right, wrong } = planted
  const check = () => { if (pick === (wrong ?? 'none')) setState('solved'); else setMisses((m) => m + 1) }
  const choose = (v: number | 'none') => <input type="radio" name={name} checked={pick === v} onChange={() => setPick(v)} />
  return (
    <section className="testout" aria-labelledby={`${name}-h`}>
      <h3 id={`${name}-h`}>One more: is this answer right?</h3>
      <p className="muted small">Optional. It does not count. One line may be wrong.</p>
      <p><MathText text={numerical.problem} /></p>
      {state === 'solved' ? (
        <div className="result good" role="status" ref={said} tabIndex={-1}>
          {wrong === null ? <b>Yes, there is no mistake.</b> : <><b>Yes, this line is wrong.</b> <p>Line {wrong + 1}, done right: <Calc line={right[wrong]} text={numerical.steps[wrong].text} /></p><p>Every later line follows from it.</p></>}
        </div>
      ) : (
        <>
          <fieldset><legend>Which line is wrong?</legend>
            {lines.map((l, i) => (<label key={i} className="opt">{choose(i)} <span>Line {i + 1}. <Calc line={l} text={numerical.steps[i].text} /></span></label>))}
            <label className="opt">{choose('none')} No mistake</label>
          </fieldset>
          {misses > 0 && (
            <div className="result bad" role="status">
              <b>Not quite yet.</b>
              <ul className="plain">{SPOT_HINTS.slice(0, misses).map((h) => (<li key={h}>Hint: {h}</li>))}</ul>
            </div>
          )}
          <div className="row">
            <button type="button" onClick={check} disabled={pick === null}>Check</button>
            <button type="button" className="link" onClick={() => setState('skipped')}>Skip</button>
          </div>
        </>
      )}
    </section>
  )
}
