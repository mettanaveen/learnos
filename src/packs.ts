// Pure: one lesson saved twice (two devices, two tabs, or a save that was refused and is tried again later). Copies of the same lesson are put together: every step and every
// question of both stays. When the lesson was rewritten in between, the later one stays, whatever small thing was saved to the older one afterwards.
import { syncNow } from './clock.ts'
import { groundedOf, mergeGrounding } from './engine/grounding.ts'
import type { ConceptPack, Item, Rung } from './types.ts'

type Rec = Record<string, any>
export interface PackRow { conceptId: string; courseId: string; pack: ConceptPack; fetchedAt: number; updatedAt?: number } // updatedAt: when a backup brought it back
const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : 0)
const stepsOf = (p: Rec): Rung[] => (Array.isArray(p?.rungs) ? p.rungs.filter((r: any) => r && typeof r === 'object') : [])
const writtenAt = (r: Rec) => Math.max(num(r.pack?.meta?.at), num(r.updatedAt)) // when this lesson was written, or brought back from a backup
const savedAt = (r: Rec) => Math.max(num(r.updatedAt), num(r.fetchedAt))

// The later steps of one lesson can be written on two devices at the same moment, so for them the time of the lesson decides.
export function sameLesson(a: Rec, b: Rec): boolean {
  const x = num(a.pack?.meta?.at), y = num(b.pack?.meta?.at)
  if (x && y) return x === y
  const other = new Map(stepsOf(b.pack).map((r) => [r.rung, r])), shared = stepsOf(a.pack).filter((r) => other.has(r.rung))
  return shared.length > 0 && shared.every((r) => r.explanation === other.get(r.rung)!.explanation)
}

const madeAt = (i: Item) => { const t = parseInt(String(i?.id ?? '').split('.').at(-2) ?? '', 36); return t > 1e12 && t < 1e14 ? t : 0 } // a question's id holds the time it was written (see getConcept)
const stepAt = (r: Rung) => Math.min(...(r.items ?? []).map(madeAt), Infinity)
// The same step written twice: the one that was there first, so every device takes the same.
const firstOf = (a: Rung, b: Rung) => { const d = stepAt(a) - stepAt(b); return (d || (a.explanation < b.explanation ? -1 : 1)) <= 0 ? a : b }
function questions(a: Item[], b: Item[]): Item[] {
  const have = new Set(a.map((i) => i.id)), more = b.filter((i) => !have.has(i.id))
  return more.length ? [...a, ...more].map((i, n) => ({ i, n })).sort((x, y) => madeAt(x.i) - madeAt(y.i) || x.n - y.n).map((x) => x.i) : a
}

export function mergePack<R extends Rec>(a: R, b: R, now = syncNow(), slack = 0): R {
  const time = (t: number) => Math.min(t, now + slack)
  const d = time(savedAt(b)) - time(savedAt(a)), win = d > 0 ? b : a, lose = win === a ? b : a
  if (!stepsOf(lose.pack).length) return win
  if (!stepsOf(win.pack).length) return lose
  if (!sameLesson(a, b)) { const w = time(writtenAt(lose)) - time(writtenAt(win)); return w > 0 ? lose : win }
  const base = num(lose.pack.matchedAt) > num(win.pack.matchedAt) ? lose.pack : win.pack, other = base === win.pack ? lose.pack : win.pack
  const by = new Map<number, Rung>(stepsOf(base).map((r) => [r.rung, r])), taken: number[] = []
  for (const r of stepsOf(other)) {
    const have = by.get(r.rung)
    if (have && have.explanation === r.explanation) { const items = questions(have.items ?? [], r.items ?? []); if (items !== have.items) by.set(r.rung, { ...have, items }) }
    else if (!have || firstOf(have, r) === r) { by.set(r.rung, r); taken.push(r.rung) }
  }
  const pack: ConceptPack = { ...win.pack, rungs: [...by.values()].sort((x, y) => x.rung - y.rung) }
  if (win.pack.sources || lose.pack.sources || win.pack.cites || lose.pack.cites) Object.assign(pack, mergeGrounding({ ...base, cites: (base.cites ?? []).filter((c: { part: string }) => !taken.some((n) => c.part.startsWith(`r${n}.`))) }, other, taken))
  const matched = Math.max(num(win.pack.matchedAt), num(lose.pack.matchedAt))
  if (matched) pack.matchedAt = matched
  if (win.pack.grounded || lose.pack.grounded) pack.grounded = groundedOf(pack)
  const back = Math.max(num(a.updatedAt), num(b.updatedAt))
  return { ...win, pack, fetchedAt: Math.max(num(a.fetchedAt), num(b.fetchedAt)), ...(back ? { updatedAt: back } : {}) }
}
