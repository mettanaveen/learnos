import type { Evidence } from '../types.ts'

// Separate the first response to an item from subsequent retries.
export function skillEvidence(events: Evidence[]) {
  const groups = new Map<string,{ rung: number; kind: Evidence['kind']; tries: number; independent: number; misses: number; latest: number }>()
  const seen = new Set<string>()
  for (const e of [...events].sort((a,b) => a.at-b.at)) {
    const key = e.rung + '/' + e.kind
    const id = key + '/' + e.itemId
    if (seen.has(id)) continue
    seen.add(id)
    const row = groups.get(key) ?? { rung:e.rung, kind:e.kind, tries:0, independent:0, misses:0, latest:0 }
    row.tries++
    row.latest = e.at
    if (!e.correct) row.misses++
    else if (!e.hintsUsed) row.independent++
    groups.set(key,row)
  }
  return [...groups.values()].sort((a,b) => b.latest-a.latest)
}

// Evidence after an explanation is observational. Do not infer a causal effect.
export function methodHistory(versions: {method:string; rung:number; at:number}[], events: Evidence[]) {
  const ordered = [...versions].sort((a,b) => a.at-b.at)
  const scores = new Map<string,number[]>()
  for (const e of events) {
    const v = ordered.filter(x => x.rung === e.rung && x.at < e.at).at(-1)
    if (!v?.method || e.source === 'testout') continue
    const a = scores.get(v.method) ?? [0,0]
    a[1]++
    if (e.correct && !e.hintsUsed) a[0]++
    scores.set(v.method,a)
  }
  return [...scores].filter(([,s]) => s[1]>=3).sort((a,b) => b[1][0]/b[1][1]-a[1][0]/a[1][1])
    .map(([method,[n,total]]) => method + ' ' + n + '/' + total + ' unassisted').slice(0,4)
}
