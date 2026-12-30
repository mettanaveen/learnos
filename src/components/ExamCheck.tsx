import { useEffect, useRef, useState } from 'react'
import { parseNumber, unitProblem } from '../engine/grade.ts'
import { getConcept, gradeItem } from '../api.ts'
import { masteryProb } from '../engine/mastery.ts'
import { addExam, clearExam, getExam, getPack } from '../db.ts'
import type { Course, Evidence, Item } from '../types.ts'
import AfterMiss from './AfterMiss.tsx'
import Figure from './Figure.tsx'
import MathText from './MathText.tsx'

type Entry = { conceptId:string; item:Item; rung:number; outcomes:string[]; choice?:number; answer?:string }
import { type Mark, examPlan, freshTransfer, examSummary } from '../engine/examEvidence.ts'
type Grade = Awaited<ReturnType<typeof gradeItem>>
// The exam being taken, or its result: kept for this tab only, so a reload loses neither the answers nor the time.
type Run = { batch:Entry[]; endsAt?:number; note:string; result:Mark[]; missed:{ n:number; q:Entry; g:Grade|null }[] }
const NONE:Run = { batch:[], note:'', result:[], missed:[] }
const readRun = (key:string):Run => {
  try {
    const r = JSON.parse(sessionStorage.getItem(key) ?? 'null')
    const q = (x:Entry) => typeof x?.item?.prompt==='string' && typeof x.item.id==='string'
    return r.batch.every(q) && r.missed.every((m:{q:Entry}) => q(m.q)) && r.result.every((m:Mark) => typeof m?.conceptId==='string' && typeof m.ok==='boolean') ? { ...NONE, ...r } : NONE
  } catch { return NONE }
}
const storeRun = (key:string,run:Run) => { try { if(run.batch.length || run.result.length) sessionStorage.setItem(key,JSON.stringify(run)); else sessionStorage.removeItem(key) } catch { /* no storage: a reload loses this exam */ } }
const marking = new Map<string,Promise<void>>() // exams being marked, also after the learner left the page
const some = (n:number, one:string, many:string) => n===1 ? `1 question ${one}` : `${n} questions ${many}`
export default function ExamCheck({course,evidence,onOpen}:{course:Course;evidence:Evidence[];onOpen?:(conceptId:string)=>void}) {
  const [openedAt] = useState(()=>Date.now())
  const [past,save] = useState<Mark[]>([])
  useEffect(()=>{ let on=true; getExam(course.id).then(rows=>{ if(on) save(rows) }).catch(()=>{ /* no database: starts empty */ }); return ()=>{ on=false } },[course.id])
  const [ids,select] = useState<string[]>([])
  const key = `learnos.exam:${course.id}`
  const [run,setRun] = useState(()=>readRun(key))
  const {batch,result,missed,endsAt} = run
  const [unfolded] = useState(batch.length>0 || result.length>0) // after a reload the exam is in sight again
  useEffect(()=>storeRun(key,run),[key,run])
  const [count,setCount] = useState(5)
  const [minutes,setMinutes] = useState(0)
  const [now,tick] = useState(()=>Date.now())
  const timed = !!endsAt && batch.length>0
  useEffect(()=>{ if(!timed) return; const t = setInterval(()=>tick(Date.now()),1000); return ()=>clearInterval(t) },[timed])
  const over = timed && now>=endsAt
  const minutesLeft = timed ? Math.ceil((endsAt-now)/60_000) : 0
  const blank = batch.filter(q => q.choice===undefined&&!q.answer?.trim()).length
  const graded = useRef(new Map<string,Grade>()) // marks already given, should a later one fail
  const here = useRef(true)
  useEffect(()=>{ here.current=true; return ()=>{ here.current=false } },[])
  const [busy,wait] = useState(()=>marking.has(key))
  const [writing,setWriting] = useState(0)
  useEffect(()=>{ // back while it is still being marked: wait for that result, never mark it twice
    const m = marking.get(key)
    if (!m) return
    let on = true
    void m.then(()=>{ if(!on) return; setRun(readRun(key)); wait(false); getExam(course.id).then(rows=>{ if(on) save(rows) }).catch(()=>{ /* as above */ }) })
    return ()=>{ on=false }
  },[key,course.id])
  const [error,warn] = useState('')
  const outcomes = course.syllabus?.outcomes ?? []
  const mapped = (id:string) => outcomes.filter(o => o.conceptIds.includes(id) || course.concepts.find(c => c.id===id)?.outcomes?.includes(o.id))
  const lastAttempt = (id:string) => Math.max(0,...past.filter(m=>m.conceptId===id).map(m=>m.at),...evidence.filter(e=>e.conceptId===id).map(e=>e.at))
  const title = (id:string) => course.concepts.find(c => c.id===id)?.title
  const started = course.concepts.filter(c => lastAttempt(c.id) > 0) // an exam on a topic never studied tests nothing the app taught
  async function start() {
    wait(true); warn('')
    try {
      const chosen = started.filter(c => !ids.length || ids.includes(c.id))
      const plan = examPlan(chosen.map(c => ({id:c.id,known:masteryProb(evidence,c.id),last:lastAttempt(c.id)})),count)
      const questions:Entry[] = []
      const spare = new Map<string,Item[]>(), fails = new Map<string,number>()
      let row = 0, why:unknown // failures in a row; what the last one said
      for (const [i,id] of plan.entries()) {
        if (row>=3 || (fails.get(id) ?? 0)>=2) continue // nothing comes back: go on with what there is
        setWriting(i+1)
        const index = course.concepts.findIndex(c => c.id===id)
        const topic = course.concepts[index]
        try {
          const old = await getPack(id)
          const prior = [...(old?.rungs.flatMap(r => r.items.map(i => i.prompt)) ?? []), ...past.filter(m => m.conceptId===id).map(m => m.prompt), ...questions.filter(q => q.conceptId===id).map(q => q.item.prompt)]
          const rung = Math.max(0,...evidence.filter(e => e.conceptId===id).map(e => e.rung))
          let item = freshTransfer(spare.get(id) ?? [],prior)
          if (!item) {
            const pack = await getConcept(course.intent,course.title,topic,course.concepts.slice(0,index),[rung],prior,3,undefined,undefined,course.depth,undefined,undefined,{assessment:true,outcomes:mapped(id).map(o=>o.text)})
            if (!here.current) return // the learner left: nothing more is written
            spare.set(id,pack.rungs.find(r=>r.rung===rung)?.items ?? [])
            item = freshTransfer(spare.get(id)!,prior)
          }
          if (!item) throw Error('No new question came back for '+topic.title+'. Try again or choose other topics.')
          questions.push({conceptId:id,item,rung,outcomes:mapped(id).map(o=>o.id)})
          row = 0
        } catch(e) { if (!here.current) return; why = e; row++; fails.set(id,(fails.get(id) ?? 0)+1) }
      }
      if (!questions.length) throw why
      const at = Date.now(), lost = plan.length-questions.length
      tick(at); graded.current.clear()
      setRun({...NONE,batch:questions,note:lost ? `${lost} of ${plan.length} questions could not be written and ${lost===1?'is':'are'} left out.` : '',...(minutes ? {endsAt:at+minutes*60_000} : {})})
    } catch(e) { warn(e instanceof Error ? e.message : 'Could not prepare this check.') }
    finally { wait(false) }
  }
  function submit() {
    if (marking.has(key)) return
    const m = mark().finally(()=>{ marking.delete(key) })
    marking.set(key,m)
  }
  async function mark() {
    const unit = !over && batch.map(q => q.item.type==='number' && unitProblem(q.item,q.answer??'')).find(Boolean) // asked before anything is graded
    if (unit) { warn(unit); return }
    if (!over && batch.some(q => q.item.type==='number' && q.answer?.trim() && parseNumber(q.answer)===null)) { warn('One answer is not a number the app can read. Type a plain number, for example 1200 or 1.2e3.'); return }
    wait(true); warn('')
    try {
      const marks:Mark[] = []
      const wrong:Run['missed'] = []
      let gone = 0
      for (const [i,q] of batch.entries()) {
        const id = JSON.stringify([q.item.id,q.choice,q.answer])
        let g = graded.current.get(id) ?? null
        const answered = q.choice!==undefined || (!!q.answer?.trim() && (q.item.type!=='number' || parseNumber(q.answer)!==null))
        if (!g && answered) {
          try { g = await gradeItem(q.item,{choice:q.choice,answer:q.answer}) } catch(e) { if ((e as {code?:string})?.code!=='KEY_GONE') throw e; gone++; continue }
          graded.current.set(id,g)
        }
        const ok = !!g?.ok
        if (!ok) wrong.push({n:i+1,q,g})
        const last=lastAttempt(q.conceptId)
        const prior=evidence.some(e=>e.conceptId===q.conceptId)?masteryProb(evidence,q.conceptId):undefined
        marks.push({prior,delayed:!!last && Date.now()-last>=7*86400000,conceptId:q.conceptId,at:Date.now(),rung:q.rung,kind:q.item.kind,format:q.item.type,ok,prompt:q.item.prompt,outcomes:q.outcomes})
      }
      const done:Run = {...NONE,result:marks,missed:wrong,note:gone ? `${some(gone,'could no longer be marked and is','could no longer be marked and are')} left out.` : ''}
      storeRun(key,done); setRun(done) // stored at once: the learner may have left the page, and must not hand it in twice
      if (!marks.length) { warn('These questions can no longer be marked. Generate a new exam.'); return }
      try { save(await addExam(course.id,marks)) } catch { save([...past,...marks]); warn('Results are available in this tab only.') }
    } catch { warn('Grading failed. Your answers are still here. Retry or discard the check.') }
    finally { wait(false) }
  }
  const byTopic = [...new Set(result.map(m=>m.conceptId))].map(id => { const all = result.filter(m=>m.conceptId===id); return { id, all:all.length, ok:all.filter(m=>m.ok).length } })
  return <details className="about" open={unfolded || undefined}>
    <summary>Independent practice exam</summary>
    <p className="small">Test yourself on the topics you have started: 5 to 15 new questions, no hints, a clock if you want one, and hints for what you missed afterwards. Your lesson progress does not change. Your AI provider sees the topic and earlier questions. Results are saved with your courses.</p>
    {!!outcomes.length && <details><summary>Syllabus coverage</summary>{outcomes.map(o=><p key={o.id}>{o.text} — {course.concepts.filter(c=>mapped(c.id).includes(o)).map(c=>c.title).join(', ') || 'Unmapped'} · {past.filter(m=>m.outcomes.includes(o.id)).length} checks on linked topics</p>)}</details>}
    {!batch.length && !result.length && !started.length && <p>Finish a step in a topic first. Then you can test yourself on it here.</p>}
    {!batch.length && !result.length && !!started.length && <fieldset disabled={busy}><legend>Topics</legend>
      <p className="small muted">Choose some, or none for all of them.</p>
      {started.map(c => {
        const last = lastAttempt(c.id)
        return <div key={c.id}><label><input type="checkbox" checked={ids.includes(c.id)} onChange={e=>select(e.target.checked?[...ids,c.id]:ids.filter(x=>x!==c.id))}/> {c.title}{!!last && openedAt-last>=7*86400000 && ' · Recheck after 7+ days'}</label></div>
      })}
      <div className="row">
        <label>Questions <select value={count} onChange={e=>setCount(Number(e.target.value))}>{[5,10,15].map(n=><option key={n}>{n}</option>)}</select></label>
        <label>Clock <select value={minutes} onChange={e=>setMinutes(Number(e.target.value))}><option value={0}>None</option>{[15,30,45,60,90].map(n=><option key={n} value={n}>{n} minutes</option>)}</select></label>
      </div>
      <button onClick={start}>{busy?'Preparing…':'Generate exam'}</button>
      {busy && <p className="small" role="status">Writing question {writing} of {count}. Stay on this page until they are ready.</p>}
    </fieldset>}
    {run.note && <p className="small">{run.note}</p>}
    {timed && <p className="examclock"><span role="timer">{over ? 'Time is up. Your answers are closed: submit them to see the result.' : minutesLeft===1 ? 'Less than 1 minute left' : `${minutesLeft} minutes left`}</span></p>}
    {batch.map((q,i) => {
      const update = (patch:Partial<Entry>) => setRun({...run,batch:batch.map((x,j)=>i===j?{...x,...patch}:x)})
      return <fieldset key={q.item.id} disabled={busy||over}><legend>{i+1}. {title(q.conceptId)}</legend>
        {q.item.figure && <Figure figure={q.item.figure} stems={[q.item.prompt]}/>}
        <MathText text={q.item.prompt}/>
        {q.item.type==='mcq' ? q.item.options?.map((o,j)=><div key={j}><label><input type="radio" name={'exam'+i} checked={q.choice===j} onChange={()=>update({choice:j})}/> <MathText text={o}/></label></div>) : <label>Your answer {q.item.answerUnit}<textarea value={q.answer??''} maxLength={1500} onChange={e=>update({answer:e.target.value})}/></label>}
      </fieldset>
    })}
    {blank>0 && !busy && <p className="small">{some(blank,'has no answer yet. It counts','have no answer yet. They count')} as missed.</p>}
    {!!batch.length && <div className="row"><button disabled={busy || (blank===batch.length && !over)} onClick={submit}>{busy?'Grading…':'Submit all answers'}</button><button disabled={busy} onClick={()=>{setRun(NONE);warn('')}}>Discard check</button></div>}
    {!!result.length && <div role="status"><b>{result.filter(m=>m.ok).length} of {result.length} correct</b>
      {byTopic.map(t => <p key={t.id}>{title(t.id)} · {t.ok} of {t.all}</p>)}</div>}
    {onOpen && byTopic.filter(t=>t.ok<t.all && title(t.id)).map(t => <p key={t.id}><button className="link" onClick={()=>onOpen(t.id)}>Go over {title(t.id)}</button></p>)}
    {!!result.length && missed.map(({n,q,g}) => <details key={q.item.id}><summary>{missed.length>1 ? `Try it again with hints: ${n}. ${title(q.conceptId)}` : 'Try it again with hints'}</summary>
      {q.item.figure && <Figure figure={q.item.figure} stems={[q.item.prompt]}/>}
      <p><MathText text={q.item.prompt}/></p>
      <AfterMiss item={q.item} first={g} given={q.item.type==='mcq' ? q.item.options?.[q.choice??-1] : q.answer} later="Another practice exam asks something new on this topic."/>
    </details>)}
    {!!result.length && <button onClick={()=>setRun(NONE)}>Another check</button>}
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
