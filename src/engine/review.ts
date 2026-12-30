import { withNeeds } from './needs.ts'
import type { ConceptPack, Course, Evidence, Item } from '../types.ts'
import { interleave } from './habits.ts'
import { isTestOut, rungPassed, started, topMastered } from './depth.ts'
import { isCleared } from './stages.ts'
import { courseConcepts } from '../courseConcepts.ts'
import { dueAt, next, replay, retrievability, type Grade, type Mem, type Review } from './fsrs.ts'

// Revisit schedule without streaks: a concept comes back after growing gaps (in days).
export const GAPS_DAYS = [1, 3, 7, 16, 35]
const DAY = 24 * 3600 * 1000

// One review per day of practice: how that day went decides the grade. Right without help is "good". Right with help or partly right is "hard".
// Never "easy": that is for a learner who says so, and it makes the gaps grow almost three times faster (280 days after three right answers).
// The first day is the learning day: it starts the memory. A later day is graded only from items on steps
// the learner had already passed before that day (errors on a brand-new step are learning, not forgetting); with none, that day is not a review.
export function reviewsOf(ev: Evidence[]): Review[] {
  const startOf = (t: number) => { const d = new Date(t); d.setHours(0, 0, 0, 0); return d.getTime() }
  const byDay = new Map<number, Evidence[]>()
  for (const e of ev) { const k = startOf(e.at); byDay.set(k, [...(byDay.get(k) ?? []), e]) }
  const days = [...byDay.entries()].sort((x, y) => x[0] - y[0])
  const out: Review[] = []
  days.forEach(([start, all], i) => {
    const learning = i === 0
    const passed = new Map<string, boolean>()
    const d = learning || all.every((e) => e.conceptId.startsWith('f:')) ? all : all.filter((e) => {
      const k = `${e.conceptId}|${e.rung}`
      if (!passed.has(k)) passed.set(k, rungPassed(ev.filter((x) => x.at < start), e.conceptId, e.rung))
      return passed.get(k)!
    })
    if (d.length === 0) return
    const right = d.filter((e) => e.correct).length / d.length
    const help = d.reduce((n, e) => n + e.hintsUsed, 0) / d.length
    const grade: Grade = right < 0.5 ? 1 : right < 1 || help >= 1 ? 2 : 3
    out.push({ at: Math.max(...d.map((e) => e.at)), grade })
  })
  return out
}

// Implicit credit: a right answer on a concept also exercises what it builds on. Direct prerequisites weigh 0.5, then 0.25, 0.125 (depth 3).
// Pure: ancestors of a concept with their weights (the strongest path wins).
export function ancestors(course: Pick<Course, 'concepts'>, conceptId: string, maxDepth = 3): Map<string, number> {
  const byId = new Map(withNeeds(course.concepts).map((k) => [k.id, k]))
  const out = new Map<string, number>()
  let layer = [conceptId]
  for (let depth = 1; depth <= maxDepth && layer.length; depth++) {
    const w = Math.pow(0.5, depth), nextLayer: string[] = []
    for (const id of layer) for (const p of byId.get(id)?.prereqs ?? []) if (p !== conceptId && byId.has(p) && !out.has(p)) { out.set(p, w); nextLayer.push(p) }
    layer = nextLayer
  }
  return out
}
export interface Credit { conceptId: string; at: number; weight: number }
// Derived from the evidence log (nothing extra is stored): one credit per prerequisite per day, the largest weight of that day. A credit only ever moves a schedule.
export function creditsFrom(course: Pick<Course, 'concepts'>, evidence: Evidence[]): Credit[] {
  const best = new Map<string, Credit>()
  for (const e of evidence) {
    if (!e.correct || e.hintsUsed >= 3) continue
    for (const [id, weight] of ancestors(course, e.conceptId)) {
      const k = `${id}|${new Date(e.at).toDateString()}`
      const old = best.get(k)
      if (!old || weight > old.weight || (weight === old.weight && e.at > old.at)) best.set(k, { conceptId: id, at: e.at, weight })
    }
  }
  return [...best.values()]
}
// A credit is a partial "good" review: stability moves part of the way toward what a real good review would give. Never lowers it, never creates a memory.
export function applyCredits(mem: Mem, credits: Credit[]): Mem {
  let m = mem
  for (const c of [...credits].sort((a, b) => a.at - b.at)) {
    if (c.at <= m.at) continue
    const full = next(m, 3, c.at)
    m = { s: Math.max(m.s, m.s + c.weight * (full.s - m.s)), d: m.d, at: c.at }
  }
  return m
}

// Exam mode: while an exam date is ahead, no interval may be longer than a fraction of the days left, so everything comes round before the date.
export const EXAM_FRACTION = 0.4
export const examAtOf = (c: Pick<Course, 'examDate'>): number | null => {
  const t = c.examDate ? new Date(`${c.examDate}T23:59:59`).getTime() : NaN
  return Number.isFinite(t) ? t : null
}
export function examDays(c: Pick<Course, 'examDate'>, now = Date.now()): number | null {
  const t = examAtOf(c)
  return t === null || t < now ? null : Math.round((new Date(t).setHours(0, 0, 0, 0) - new Date(now).setHours(0, 0, 0, 0)) / DAY) // nights, not hours: tomorrow is 1
}
// What today holds in a course with an exam date. New topics are spread evenly, and the last days (at most 3) are kept for review.
// Worked out new every day from what is left, so a missed day needs no message. Topics started today are taken off today's number.
export interface TodayPlan { days: number; left: number; fresh: number; reviews: number; begun: boolean }
export function todayPlan(c: Course, evidence: Evidence[], now = Date.now(), demo = false): TodayPlan | null {
  const days = examDays(c, now), core = courseConcepts(c)
  if (days === null || core.length === 0) return null
  const day0 = new Date(now).setHours(0, 0, 0, 0)
  const open = core.filter((k) => !isCleared(evidence, k.id))
  const unseen = open.filter((k) => !started(evidence, k.id)).length
  const first = core.filter((k) => started(evidence, k.id)).map((k) => evidence.reduce((m, e) => (e.conceptId === k.id ? Math.min(m, e.at) : m), Infinity))
  const today = first.filter((t) => t >= day0).length
  const teach = days - Math.min(3, Math.ceil(days / 5)) // days for new topics, today included
  const goal = teach > 0 ? Math.ceil((unseen + today) / teach) : first.length === today ? 1 : 0 // nothing learned before today: there is nothing to review yet
  return { days, left: open.length, fresh: Math.min(unseen, Math.max(0, goal - today)), reviews: dueConcepts([c], evidence, now, demo, 999).length, begun: open.length > unseen }
}
export function todayLine(p: TodayPlan): string {
  const n = (k: number, one: string) => `${k} ${one}${k === 1 ? '' : 's'}`
  const jobs = [p.fresh && n(p.fresh, 'new topic'), p.reviews && n(p.reviews, 'review')].filter(Boolean)
  const what = jobs.length ? `${jobs.join(' and ')} today` : p.begun ? 'finish what you started' : 'nothing more planned today'
  return `Exam ${p.days === 0 ? 'today' : p.days === 1 ? 'tomorrow' : `in ${p.days} days`}, ${p.left ? n(p.left, 'topic') : 'no topics'} left: ${what}`
}
export function examDue(mem: Mem, examAt: number | null, now: number): number {
  const due = dueAt(mem)
  if (examAt === null || examAt <= now) return due
  return Math.min(due, mem.at + Math.max(1, (examAt - mem.at) / DAY * EXAM_FRACTION) * DAY)
}

export interface Due {
  courseId: string
  conceptId: string
  title: string
  overdueDays: number
  r?: number // recall probability now (FSRS retrievability); the due list is sorted by it, lowest first
  pairWith?: { id: string; title: string } // set on a topic placed behind one that is easy to mix up with it
}

// Topics that look alike are mixed on purpose (a contrast link, on either of the two): the first due one that has a partner gets it directly behind.
// Only where both have a passed step, one pair a round, and never in a language course, where mixing words did harm.
const LANGUAGE = /\b(languages?|vocabulary|linguistics|german|english|french|spanish)\b/i
export function withPartners(due: Due[], courses: Course[], evidence: Evidence[]): Due[] {
  const passed = (id: string) => { const mine = evidence.filter((e) => e.conceptId === id); return [...new Set(mine.map((e) => e.rung))].some((r) => rungPassed(mine, id, r)) }
  for (const d of due.slice(0, 4)) { // a round has five questions: both must fit
    const c = courses.find((x) => x.id === d.courseId)
    if (!c || LANGUAGE.test(`${c.subject} ${c.field ?? ''}`)) continue
    const me = c.concepts.find((k) => k.id === d.conceptId)
    const partner = c.concepts.find((k) => k.id !== d.conceptId && [...(me?.links ?? []).map((l) => (l.kind === 'contrast' ? l.to : '')), ...(k.links ?? []).map((l) => (l.kind === 'contrast' && l.to === d.conceptId ? k.id : ''))].includes(k.id))
    if (!partner || !passed(d.conceptId) || !passed(partner.id)) continue
    const rest = due.filter((x) => x.conceptId !== partner.id)
    const at = rest.indexOf(d)
    const next = due.find((x) => x.conceptId === partner.id && !x.hasOwnProperty('formula')) ?? { courseId: c.id, conceptId: partner.id, title: partner.title, overdueDays: 0 }
    return [...rest.slice(0, at + 1), { ...next, pairWith: { id: d.conceptId, title: d.title } }, ...rest.slice(at + 1)]
  }
  return due
}

// Most likely forgotten first: lowest recall probability, then the longest overdue.
const byForgetting = (a: Due, b: Due) => (a.r ?? 1) - (b.r ?? 1) || b.overdueDays - a.overdueDays

export function dueConcepts(courses: Course[], evidence: Evidence[], now = Date.now(), demo = false, max = 3): Due[] {
  const out: Due[] = []
  for (const c of courses) {
    const credits = creditsFrom(c, evidence)
    const examAt = examAtOf(c)
    for (const k of c.concepts) {
      const ev = evidence.filter((e) => e.conceptId === k.id)
      if (ev.length === 0) continue
      if (!ev.some((e) => e.correct && e.hintsUsed < 3)) continue
      const base = replay(reviewsOf(ev))
      if (!base) continue
      const mem = applyCredits(base, credits.filter((x) => x.conceptId === k.id))
      const due = demo ? mem.at : examDue(mem, examAt, now)
      if (now >= due) out.push({ courseId: c.id, conceptId: k.id, title: k.title, overdueDays: Math.max(0, Math.floor((now - due) / DAY)), r: retrievability(mem, now) })
    }
  }
  return out.sort(byForgetting).slice(0, max)
}

// One queue item: a concept to revisit, or the formula card of one rung (id f:conceptId:rung, scheduled from its own evidence).
export interface QItem extends Due { formula?: { id: string; rung: number } }
// The due list without the formula card now open (only formula items match; concept items have no formula id and always stay).
export const withoutOpen = (due: QItem[], open: QItem | null) => due.filter((d) => !(open?.formula && d.formula?.id === open.formula.id))
export const formulaId = (conceptId: string, rung: number) => `f:${conceptId}:${rung}`

// Everything due across courses, most overdue first, then mixed so the same course is not side by side when avoidable.
export function dueQueue(courses: Course[], evidence: Evidence[], packs: ConceptPack[], now = Date.now(), demo = false): QItem[] {
  const out: QItem[] = dueConcepts(courses, evidence, now, demo, 999)
  for (const pk of packs) {
    const c = courses.find((x) => x.id === pk.id.split('.')[0])
    if (!c) continue
    const examAt = examAtOf(c)
    for (const r of pk.rungs) {
      if (!r.practical?.formula) continue
      if (!evidence.some((e) => e.conceptId === pk.id && e.rung === r.rung && e.correct && e.hintsUsed < 3)) continue
      const id = formulaId(pk.id, r.rung)
      const base = replay(reviewsOf(evidence.filter((e) => e.conceptId === id)))
      const due = !base ? now : demo ? base.at : examDue(base, examAt, now)
      if (now >= due) out.push({ courseId: c.id, conceptId: pk.id, title: `${pk.title}: formula`, overdueDays: Math.max(0, Math.floor((now - due) / DAY)), r: base ? retrievability(base, now) : 0.9, formula: { id, rung: r.rung } })
    }
  }
  out.sort(byForgetting)
  return interleave(out.map((x) => ({ x, conceptId: x.courseId }))).map((m) => m.x)
}

export function agoText(t: number, now = Date.now()): string {
  const d = Math.floor((now - t) / DAY)
  if (d <= 0) return 'today'
  if (d === 1) return 'yesterday'
  if (d < 14) return `${d} days ago`
  if (d < 60) return `${Math.floor(d / 7)} weeks ago`
  return `${Math.floor(d / 30)} months ago`
}

// Mixed review: one fresh question from a step already passed, from each of up to `max` due concepts, in due order (most likely forgotten
// first). Each item belongs to a different concept, so no two neighbours share one. Each answer is evidence on its own concept, so each
// concept still gets its own FSRS review. A question whose answer was set aside is not asked again. When every question on the passed steps was already answered, the one answered longest ago comes back.
export interface MixedItem { courseId: string; conceptId: string; title: string; rung: number; item: Item; pairWith?: string }
export function mixedReview(due: Due[], packs: ConceptPack[], evidence: Evidence[], max = 5, aside: Evidence[] = []): MixedItem[] {
  const out: MixedItem[] = []
  const used = new Set<string>()
  for (const d of due) {
    if (out.length >= max) break
    if (used.has(d.conceptId)) continue
    const pk = packs.find((x) => x.id === d.conceptId)
    if (!pk) continue
    const contested = new Set(aside.filter((e) => e.conceptId === d.conceptId).map((e) => e.itemId))
    const seen = new Set([...evidence.filter((e) => e.conceptId === d.conceptId).map((e) => e.itemId), ...contested])
    const mine = evidence.filter((e) => e.conceptId === d.conceptId)
    let pick: MixedItem | null = null
    for (const r of [...pk.rungs].sort((a, b) => b.rung - a.rung)) { // latest passed step first: the hardest thing they have shown
      if (!rungPassed(mine, d.conceptId, r.rung)) continue
      // Do not repeat a prompt just because regeneration gave it a different id.
      const norm = (s:string) => (s ?? '').toLowerCase().replace(/\s+/g,' ').trim()
      const asked = new Set(pk.rungs.flatMap(step => step.items ?? []).filter(i => seen.has(i.id)).map(i => norm(i.prompt)).filter(Boolean))
      const fresh = (r.items ?? []).filter(it => !seen.has(it.id) && !asked.has(norm(it.prompt)))
      const needsTransfer = !mine.some(e => e.rung === r.rung && e.kind === 'transfer' && e.correct && !e.hintsUsed)
      const item = (needsTransfer ? fresh.find(i=>i.kind==='transfer') : undefined) ?? fresh[0]
      if (item) { pick = { courseId: d.courseId, conceptId: d.conceptId, title: d.title, rung: r.rung, item }; break }
    }
    if (!pick) {
      const lastAt = (id: string) => mine.reduce((m, e) => (e.itemId === id ? Math.max(m, e.at) : m), 0)
      const old = pk.rungs.filter((r) => rungPassed(mine, d.conceptId, r.rung)).flatMap((r) => (r.items ?? []).filter((it) => seen.has(it.id) && !contested.has(it.id)).map((item) => ({ rung: r.rung, item })))
        .sort((a, b) => lastAt(a.item.id) - lastAt(b.item.id))[0]
      if (old) pick = { courseId: d.courseId, conceptId: d.conceptId, title: d.title, ...old }
    }
    if (pick) { used.add(d.conceptId); out.push(d.pairWith && out.at(-1)?.conceptId === d.pairWith.id ? { ...pick, pairWith: d.pairWith.title } : pick) }
  }
  return out
}

// Mixed review for one stage: the stage's concepts the learner has really started (a test-out or placement answer alone does not count),
// whether or not they are due yet, most likely forgotten first. The questions are then picked by the same mixedReview as the whole-course round.
export function stageMixDue(course: Course, conceptIds: string[], evidence: Evidence[], now = Date.now()): Due[] {
  const ids = new Set(conceptIds)
  const real = evidence.filter((e) => ids.has(e.conceptId) && !isTestOut(evidence, e))
  return dueConcepts([course], real, now, true, 999).filter((d) => ids.has(d.conceptId) && started(evidence, d.conceptId))
}
export const stageHasStarted = (conceptIds: string[], evidence: Evidence[]) => conceptIds.some((id) => started(evidence, id) && evidence.some((e) => e.conceptId === id && e.correct && e.hintsUsed < 3 && !isTestOut(evidence, e)))

// "One question from last time": the topic worked on last, once it has rested for 20 hours, while it has a step passed and is not mastered yet.
// Only a topic a stage round would take too (see stageMixDue), because that round asks the question. It changes no review date.
const REST = 20 * 3600_000
export function nextDay(courses: Course[], evidence: Evidence[], now = Date.now()): { courseId: string; conceptId: string; title: string } | null {
  const by = new Map<string, Evidence[]>()
  for (const e of evidence) { const l = by.get(e.conceptId); if (l) l.push(e); else by.set(e.conceptId, [e]) }
  const rungs = [0, 1, 2, 3, 4, 5, 6, 7]
  let best: { courseId: string; conceptId: string; title: string } | null = null, bestAt = 0
  for (const c of courses) for (const k of c.concepts) {
    const mine = by.get(k.id)
    if (!mine) continue
    const last = Math.max(...mine.map((e) => e.at))
    if (last <= bestAt || now - last < REST || !stageHasStarted([k.id], mine) || !rungs.some((r) => rungPassed(mine, k.id, r)) || topMastered(mine, k.id, rungs) >= 0) continue
    best = { courseId: c.id, conceptId: k.id, title: k.title }; bestAt = last
  }
  return best
}
