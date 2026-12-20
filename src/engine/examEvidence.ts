import type { Item } from '../types.ts'
export type Mark = { prior?:number; delayed?:boolean; conceptId:string; at:number; rung:number; kind:Item['kind']; format:Item['type']; ok:boolean; prompt:string; outcomes:string[] }
const norm = (s:string) => s.trim().toLowerCase().replace(/\s+/g,' ')
export function freshTransfer(items:Item[], prior:string[]) {
  const seen = new Set(prior.map(norm))
  return items.find(i => i.keyId && i.kind === 'transfer' && !seen.has(norm(i.prompt)) && i.prompt.trim())
}
export function examSummary(marks:Pick<Mark,'prior'|'ok'|'delayed'>[]) {
  return [0,0.5,0.8].map((lower,i)=>{
    const upper = [0.5,0.8,1.01][i]
    const rows = marks.filter(m=>m.prior!=null && m.prior>=lower && m.prior<upper)
    const delayed=rows.filter(m=>m.delayed)
    return {range:['Below 50%','50 to under 80%','80% and higher'][i], count:rows.length,correct:rows.filter(m=>m.ok).length,delayed:delayed.length,retained:delayed.filter(m=>m.ok).length}
  }).filter(b=>b.count)
}
