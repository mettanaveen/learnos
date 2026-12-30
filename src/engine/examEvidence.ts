import type { Item } from '../types.ts'
export type Mark = { prior?:number; delayed?:boolean; conceptId:string; at:number; rung:number; kind:Item['kind']; format:Item['type']; ok:boolean; prompt:string; outcomes:string[] }
const norm = (s:string) => s.trim().toLowerCase().replace(/\s+/g,' ')
export function freshTransfer(items:Item[], prior:string[]) {
  const seen = new Set(prior.map(norm))
  return items.find(i => i.keyId && i.kind === 'transfer' && !seen.has(norm(i.prompt)) && i.prompt.trim())
}
// Which topic each question of an exam is about: every topic in turn, the weakest first, then the one seen longest ago.
export function examPlan(topics:{ id:string; known:number; last:number }[], count:number):string[] {
  const order = [...topics].sort((a,b) => a.known-b.known || a.last-b.last)
  return order.length ? Array.from({length:count},(_,i) => order[i%order.length].id) : []
}
export function examSummary(marks:Pick<Mark,'prior'|'ok'|'delayed'>[]) {
  return [0,0.5,0.8].map((lower,i)=>{
    const upper = [0.5,0.8,1.01][i]
    const rows = marks.filter(m=>m.prior!=null && m.prior>=lower && m.prior<upper)
    const delayed=rows.filter(m=>m.delayed)
    return {range:['Below 50%','50 to under 80%','80% and higher'][i], count:rows.length,correct:rows.filter(m=>m.ok).length,delayed:delayed.length,retained:delayed.filter(m=>m.ok).length}
  }).filter(b=>b.count)
}

// Saved results of one course's practice exams. `clearedAt` is the time of the newest result the learner cleared, so another device's copy cannot bring those back.
export type ExamLog = { marks:Mark[]; clearedAt?:number }
export const EXAM_KEEP = 100
export function parseExam(v:unknown):ExamLog {
  const o = (v && typeof v === 'object' ? v : {}) as Partial<ExamLog>
  const clearedAt = typeof o.clearedAt === 'number' && Number.isFinite(o.clearedAt) ? o.clearedAt : 0
  const marks = (Array.isArray(o.marks) ? o.marks : []).filter(m => typeof m?.prompt === 'string' && Array.isArray(m.outcomes) && typeof m.ok === 'boolean' && Number.isFinite(m.at) && m.at > clearedAt)
  return clearedAt ? { marks, clearedAt } : { marks }
}
// Both copies' results, oldest first, each once.
export function mergeExam(a:unknown, b:unknown):ExamLog {
  const x = parseExam(a), y = parseExam(b)
  const by = new Map([...x.marks,...y.marks].map(m => [m.conceptId+'\u0001'+m.at+'\u0001'+m.prompt, m]))
  const all = parseExam({ marks:[...by.values()], clearedAt:Math.max(x.clearedAt ?? 0, y.clearedAt ?? 0) })
  return { ...all, marks:all.marks.sort((m,n) => m.at-n.at).slice(-EXAM_KEEP) }
}
