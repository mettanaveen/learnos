// What may be said about a topic: only as far as it was shown. "Understood" stands alone only when every step the course aims for was. Pure.
import type { Course, Evidence } from '../types.ts'
import { isTestedOut, skippedAt, stepsOf } from './complete.ts'
import { DEFAULT_CONFIG, rungMastered, type DepthConfig } from './depth.ts'
import { levelName } from './levels.ts'

export interface Shown { mark: 'full' | 'part' | 'tested' | 'skipped' | 'started' | 'none'; text: string }
type C = Pick<Course, 'depth' | 'intent'>
export const PROOF = 'Own practice on my own computer, not supervised.' // goes with everything that leaves the app and says something about the learner

export function shownOf(all: Evidence[], course: C, id: string, cfg: DepthConfig = DEFAULT_CONFIG): Shown {
  const mine = all.filter((e) => e.conceptId === id), top = [0, 1, 2, 3, 4, 5, 6, 7].filter((r) => rungMastered(mine, id, r, cfg)), steps = stepsOf(course, id), high = top.at(-1)
  if (high !== undefined && steps.every((r) => top.includes(r))) return { mark: 'full', text: steps.length > 1 ? `Understood, all ${steps.length} steps` : 'Understood' }
  const skipped = skippedAt(id) > mine.reduce((m, e) => Math.max(m, e.at), 0)
  if (high !== undefined) { const list = [...new Set([...steps, high])].sort((a, b) => a - b); return { mark: 'part', text: `Understood to ${levelName(high)}, step ${list.indexOf(high) + 1} of ${list.length}${skipped ? ', then skipped' : ''}` } }
  if (isTestedOut(id)) return { mark: 'tested', text: 'Tested out' }
  if (skipped) return { mark: 'skipped', text: 'Skipped' }
  return mine.length ? { mark: 'started', text: 'Started' } : { mark: 'none', text: 'Not started' }
}
export const dotOf = (s: Shown) => (s.mark === 'full' ? 'k' : s.mark === 'none' ? 'n' : 'p') // filled, half, empty
export function countText(l: Shown[]): string {
  const full = l.filter((s) => s.mark === 'full').length, part = l.filter((s) => s.mark === 'part').length
  return `${full} of ${l.length} topic${l.length === 1 ? '' : 's'} understood${part ? `, ${part} in part` : ''}`
}
export const countShown = (all: Evidence[], course: C, topics: { id: string }[], cfg?: DepthConfig) => countText(topics.map((k) => shownOf(all, course, k.id, cfg)))
export const projectState = (p: { status: string; kind: string; notes?: string }) => `${p.kind}, ${p.status !== 'done' ? 'in progress' : p.notes?.trim() ? 'finished' : 'finished, no notes yet'}`
