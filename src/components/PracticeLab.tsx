import { useState } from 'react'
import {exercises,evaluateExercise} from '../engine/practiceExercises.ts'
export default function PracticeLab({subject}:{subject:string}) {
  const [index,select] = useState(/rail|transport/i.test(subject)?1:/electro|circuit|power/i.test(subject)?0:2)
  const [expr,write] = useState('')
  const [submitted,set] = useState(false)
  const [d,duty] = useState(50)
  const [v,voltage] = useState(24)
  const task = exercises[index]
  const run = submitted ? evaluateExercise(index,expr) : null
  return <details className="about"><summary>Practice lab · expressions and circuits</summary>
    <label>Exercise <select value={index} onChange={e=>{select(Number(e.target.value));write('');set(false)}}>
      {exercises.map((x,i)=><option value={i} key={i}>{x.title}</option>)}
    </select></label>
    <p>{task.task}</p>
    <label>Return expression <input maxLength={120} value={expr} onChange={e=>{write(e.target.value);set(false)}}/></label>
    <p className="small">Use * for multiplication and ^ for powers. Only arithmetic expressions run here.</p>
    <button disabled={!expr.trim()} onClick={()=>set(true)}>Run three tests</button>
    {run && <div role="status"><p>Unit check · {run.dimensions}</p>
      {run.rows.map((r,i)=><p key={i}>{Object.entries(r.args).map(([k,n])=>k+' = '+n).join(', ')} → {r.actual??'Invalid expression'} · {r.pass?'Passed':r.actual===null?'Not passed':r.actual>r.expected?'Too large':'Too small'}</p>)}</div>}
    {index===0 && <details><summary>Experiment with the ideal converter</summary>
      <label>Input voltage · {v} V<input type="range" min="1" max="60" value={v} onChange={e=>voltage(+e.target.value)}/></label>
      <label>Duty ratio · {d}%<input type="range" min="5" max="95" value={d} onChange={e=>duty(+e.target.value)}/></label>
      <p><output>Average output · {(v*d/100).toFixed(2)} V</output></p>
      <meter aria-label="Average voltage relative to input" min={0} max={v} value={v*d/100}/>
      <p>The switch node alternates between input voltage and zero. The inductor’s average voltage is zero in steady state, so the output equals the time average of the switch node.</p>
    </details>}
  </details>
}
