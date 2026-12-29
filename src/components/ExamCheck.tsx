import { useEffect, useState } from 'react'
import { parseNumber, unitProblem } from '../engine/grade.ts'
import { getConcept, gradeItem } from '../api.ts'
import { masteryProb } from '../engine/mastery.ts'
import { addExam, clearExam, getExam, getPack } from '../db.ts'
import type { Course, Evidence, Item } from '../types.ts'
import AfterMiss from './AfterMiss.tsx'
import Figure from './Figure.tsx'
import MathText from './MathText.tsx'

type Entry = { conceptId:string; item:Item; rung:number; outcomes:string[]; choice?:number; answer?:string }
import { type Mark, freshTransfer, examSummary } from '../engine/examEvidence.ts'
export default function ExamCheck({course,evidence}:{course:Course;evidence:Evidence[]}) {
  const [openedAt] = useState(()=>Date.now())
  const [past,save] = useState<Mark[]>([])
  useEffect(()=>{ let on=true; getExam(course.id).then(rows=>{ if(on) save(rows) }).catch(()=>{ /* no database: starts empty */ }); return ()=>{ on=false } },[course.id])
  const [ids,select] = useState<string[]>([])
  const [batch,set] = useState<Entry[]>([])
  const [result,finish] = useState<Mark[]>([])
  const [missed,keep] = useState<{ q:Entry; g:Awaited<ReturnType<typeof gradeItem>> }[]>([]) // to go over after the marks are in; not saved
  const [busy,wait] = useState(false)
  const [error,warn] = useState('')
  const outcomes = course.syllabus?.outcomes ?? []
  const mapped = (id:string) => outcomes.filter(o => o.conceptIds.includes(id) || course.concepts.find(c => c.id===id)?.outcomes?.includes(o.id))
  const lastAttempt = (id:string) => Math.max(0,...past.filter(m=>m.conceptId===id).map(m=>m.at),...evidence.filter(e=>e.conceptId===id).map(e=>e.at))
  const title = (id:string) => course.concepts.find(c => c.id===id)?.title
  const started = course.concepts.filter(c => lastAttempt(c.id) > 0) // an exam on a topic never studied tests nothing the app taught
  async function start() {
    wait(true); warn('')
    try {
      const questions:Entry[] = []
      for (const id of ids) {
        const index = course.concepts.findIndex(c => c.id===id)
        const topic = course.concepts[index]
        const old = await getPack(id)
        const prior = [...(old?.rungs.flatMap(r => r.items.map(i => i.prompt)) ?? []), ...past.filter(m => m.conceptId===id).map(m => m.prompt)]
        const rung = Math.max(0,...evidence.filter(e => e.conceptId===id).map(e => e.rung))
        const pack = await getConcept(course.intent,course.title,topic,course.concepts.slice(0,index),[rung],prior,3,undefined,undefined,course.depth,undefined,undefined,{assessment:true,outcomes:mapped(id).map(o=>o.text)})
        const item = freshTransfer(pack.rungs.find(r=>r.rung===rung)?.items ?? [],prior)
        if (!item) throw Error('No fresh transfer question for '+topic.title+'. Try again or change your selection.')
        questions.push({conceptId:id,item,rung,outcomes:mapped(id).map(o=>o.id)})
      }
      set(questions)
    } catch(e) { warn(e instanceof Error ? e.message : 'Could not prepare this check.') }
    finally { wait(false) }
  }
  async function submit() {
    const unit = batch.map(q => q.item.type==='number' && unitProblem(q.item,q.answer??'')).find(Boolean) // asked before anything is graded
    if (unit) { warn(unit); return }
    if (batch.some(q => q.item.type==='number' && q.answer?.trim() && parseNumber(q.answer)===null)) { warn('One answer is not a number the app can read. Type a plain number, for example 1200 or 1.2e3.'); return }
    wait(true); warn('')
    try {
      const marks:Mark[] = []
      const wrong:typeof missed = []
      for (const q of batch) {
        const g = await gradeItem(q.item,{choice:q.choice,answer:q.answer})
        const ok = g.ok
        if (!ok) wrong.push({q,g})
        const last=lastAttempt(q.conceptId)
        const prior=evidence.some(e=>e.conceptId===q.conceptId)?masteryProb(evidence,q.conceptId):undefined
        marks.push({prior,delayed:!!last && Date.now()-last>=7*86400000,conceptId:q.conceptId,at:Date.now(),rung:q.rung,kind:q.item.kind,format:q.item.type,ok,prompt:q.item.prompt,outcomes:q.outcomes})
      }
      keep(wrong); finish(marks); set([])
      try { save(await addExam(course.id,marks)) } catch { save([...past,...marks]); warn('Results are available in this tab only.') }
    } catch { warn('Grading failed. Your answers are still here. Retry or discard the check.') }
    finally { wait(false) }
  }
  return <details className="about">
    <summary>Independent practice exam</summary>
    <p className="small">Test yourself on up to three topics you have started: new questions, no hints, and your lesson progress does not change. Your AI provider sees the topic and earlier questions. Results are saved with your courses.</p>
    {!!outcomes.length && <details><summary>Syllabus coverage</summary>{outcomes.map(o=><p key={o.id}>{o.text} — {course.concepts.filter(c=>mapped(c.id).includes(o)).map(c=>c.title).join(', ') || 'Unmapped'} · {past.filter(m=>m.outcomes.includes(o.id)).length} checks on linked topics</p>)}</details>}
    {!batch.length && !result.length && !started.length && <p>Finish a step in a topic first. Then you can test yourself on it here.</p>}
    {!batch.length && !result.length && !!started.length && <fieldset disabled={busy}><legend>Topics</legend>
      {started.map(c => {
        const last = lastAttempt(c.id)
        return <div key={c.id}><label><input type="checkbox" checked={ids.includes(c.id)} disabled={ids.length>=3&&!ids.includes(c.id)} onChange={e=>select(e.target.checked?[...ids,c.id]:ids.filter(x=>x!==c.id))}/> {c.title}{!!last && openedAt-last>=7*86400000 && ' · Recheck after 7+ days'}</label></div>
      })}
      <button disabled={!ids.length} onClick={start}>{busy?'Preparing…':'Generate exam'}</button>
    </fieldset>}
    {batch.map((q,i) => {
      const update = (patch:Partial<Entry>) => set(batch.map((x,j)=>i===j?{...x,...patch}:x))
      return <fieldset key={q.conceptId} disabled={busy}><legend>{i+1}. {title(q.conceptId)}</legend>
        {q.item.figure && <Figure figure={q.item.figure} stems={[q.item.prompt]}/>}
        <MathText text={q.item.prompt}/>
        {q.item.type==='mcq' ? q.item.options?.map((o,j)=><div key={j}><label><input type="radio" name={'exam'+i} checked={q.choice===j} onChange={()=>update({choice:j})}/> <MathText text={o}/></label></div>) : <label>Your answer {q.item.answerUnit}<textarea value={q.answer??''} maxLength={1500} onChange={e=>update({answer:e.target.value})}/></label>}
      </fieldset>
    })}
    {!!batch.length && <div className="row"><button disabled={busy || batch.some(q => q.choice===undefined&&!q.answer?.trim())} onClick={submit}>{busy?'Grading…':'Submit all answers'}</button><button disabled={busy} onClick={()=>{set([]);warn('')}}>Discard check</button></div>}
    {!!result.length && <div role="status"><b>{result.filter(m=>m.ok).length} of {result.length} correct</b>
      {result.map(m => <p key={m.conceptId}>{title(m.conceptId)} · {m.ok?'Correct':'Review this topic'} · {m.format}</p>)}</div>}
    {!!result.length && missed.map(({q,g}) => <details key={q.item.id}><summary>{missed.length>1 ? `See the right answer: ${title(q.conceptId)}` : 'See the right answer'}</summary>
      {q.item.figure && <Figure figure={q.item.figure} stems={[q.item.prompt]}/>}
      <p><MathText text={q.item.prompt}/></p>
      <AfterMiss item={q.item} first={g} given={q.item.type==='mcq' ? q.item.options?.[q.choice??-1] : q.answer}/>
    </details>)}
    {!!result.length && <button onClick={()=>finish([])}>Another check</button>}
    {!!past.length && <details><summary>Past results · last {past.length} questions</summary>
      {examSummary(past).length>0 && <>
        <p>Earlier knowledge estimate compared with unaided exam results</p>
        {examSummary(past).map(b=><p key={b.range}>{b.range} · {b.correct}/{b.count} correct{b.delayed>0 && ' · '+b.retained+'/'+b.delayed+' correct after 7+ days'}</p>)}
        <p className="small">Only topics with prior lesson evidence are grouped. A different question, outside study or a small sample can change these results.</p>
      </>}
      {[...past].reverse().map((m,i)=><p key={i}>{new Date(m.at).toLocaleDateString()} · {title(m.conceptId)} · Step {m.rung+1} · {m.ok?'Correct':'Missed'} · {m.prompt}</p>)}
      <button disabled={busy} onClick={async()=>{ try { save(await clearExam(course.id)) } catch { warn('The results could not be cleared.') } }}>Clear exam results</button></details>}
    {error && <p role="alert">{error}</p>}
  </details>
}
