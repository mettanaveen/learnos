import type { ConceptPack, Course, Evidence, Item } from '../types.ts'
import { rungPassed } from './depth.ts'

// "Did it stick?": one new question on a topic the learner has left alone for a week, answered without help. Pure; everything is read from the answers.
const DAY = 86400000
export const WAIT = 7 * DAY // after the last work on the topic
export const WAIT_LONG = 30 * DAY // after it already held up once
const RUNGS = [0, 1, 2, 3, 4, 5, 6, 7]
const norm = (s: string) => (s ?? '').trim().toLowerCase().replace(/\s+/g, ' ')

export interface Stick { ok: boolean; at: number; days: number } // days: how long the topic had been left alone
export interface StickItem { courseId: string; conceptId: string; title: string; rung: number; from: number; at: number; days: number } // from: last worked on; at: ready from; days: left alone so far

const mineOf = (all: Evidence[], id: string) => all.filter((e) => e.conceptId === id).sort((a, b) => a.at - b.at)

/** The latest week-later check of a topic, or null. */
export function lastStick(evidence: Evidence[], conceptId: string): Stick | null {
  const mine = mineOf(evidence, conceptId)
  for (let i = mine.length - 1; i > 0; i--) if (mine[i].source === 'stick') return { ok: mine[i].correct, at: mine[i].at, days: Math.floor((mine[i].at - mine[i - 1].at) / DAY) }
  return null
}

/** What the learner first answered when they got it wrong, in their own words. Only a topic answered in the lesson; '' when nothing readable was kept. */
export function firstWrong(evidence: Evidence[], conceptId: string): string {
  const e = mineOf(evidence, conceptId).find((x) => !x.correct && x.source !== 'stick' && x.answer?.trim())
  return e ? e.answer!.replace(/\s+/g, ' ').trim().slice(0, 160) : ''
}

/** Topics with a step passed whose latest answer was right: ready ones first (longest wait first), then the ones still waiting (soonest first). A missed topic is gone over first. */
export function stickList(courses: Course[], evidence: Evidence[], now = Date.now(), demo = false): { ready: StickItem[]; waiting: StickItem[] } {
  const by = new Map<string, Evidence[]>()
  for (const e of evidence) { const a = by.get(e.conceptId); if (a) a.push(e); else by.set(e.conceptId, [e]) }
  const all: StickItem[] = []
  for (const c of courses) for (const k of c.concepts) {
    const mine = by.get(k.id)
    if (!mine) continue
    const last = mine.reduce((m, e) => (e.at >= m.at ? e : m))
    if (!last.correct) continue
    const rung = RUNGS.filter((r) => rungPassed(mine, k.id, r)).at(-1)
    if (rung === undefined) continue
    const wait = demo ? 0 : last.source === 'stick' ? WAIT_LONG : WAIT
    all.push({ courseId: c.id, conceptId: k.id, title: k.title, rung, from: last.at, at: last.at + wait, days: Math.max(0, Math.floor((now - last.at) / DAY)) })
  }
  return { ready: all.filter((x) => x.at <= now).sort((a, b) => a.from - b.from), waiting: all.filter((x) => x.at > now).sort((a, b) => a.at - b.at) }
}

/** Every prompt the learner may have met on this topic. */
export const promptsOf = (pack: ConceptPack | null | undefined): string[] => (pack?.rungs ?? []).flatMap((r) => (r.items ?? []).map((i) => i.prompt))

/** A saved question never answered, on the step they passed. A fixed answer before a written one, so the result cannot be argued with; then a new situation. */
export function freshFor(pack: ConceptPack | null | undefined, evidence: Evidence[], conceptId: string, rung: number): Item | null {
  const items = pack?.rungs.find((r) => r.rung === rung)?.items ?? []
  const answered = new Set(evidence.filter((e) => e.conceptId === conceptId).map((e) => e.itemId))
  const asked = new Set((pack?.rungs ?? []).flatMap((r) => r.items ?? []).filter((i) => answered.has(i.id)).map((i) => norm(i.prompt)))
  return best(items.filter((i) => !answered.has(i.id) && !asked.has(norm(i.prompt))))
}
/** The same choice among questions just written, minus any the learner has met before. */
export const freshAmong = (items: Item[], met: string[]): Item | null => { const seen = new Set(met.map(norm)); return best(items.filter((i) => !seen.has(norm(i.prompt)))) }

const score = (i: Item) => (i.type !== 'text' ? 2 : 0) + (i.kind === 'transfer' ? 1 : 0)
const best = (items: Item[]): Item | null => items.filter((i) => i.prompt?.trim()).reduce<Item | null>((m, i) => (!m || score(i) > score(m) ? i : m), null)
