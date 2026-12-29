import type { Aside, Course, Evidence } from '../types.ts'

// "I think this is marked wrong": an answer the learner set aside stays saved but counts neither as right nor as wrong. Pure; everything is read from the answers.
// It must not become a way to remove every miss: few can be open at once, and one stays open until a new question on the same step, a day later or more, was answered and counted.
// So the answer to that new question cannot be set aside itself: its topic would then have two open ones.
export const OPEN_MAX = 3
export const BACK_AFTER = 20 * 3600_000
export const WHY_MAX = 300

type Rec = Record<string, any>
export const isAside = (e: Rec) => e.aside?.on === true
const some = (a: unknown): a is Aside => !!a && typeof a === 'object' && Number.isFinite((a as Aside).n)
/** The answers that count. The same list when nothing is set aside. */
export const counting = <T extends Evidence>(all: T[]): T[] => (all.some(isAside) ? all.filter((e) => !isAside(e)) : all)
export const sameAnswer = (a: Rec, b: Rec) => a.conceptId === b.conceptId && a.itemId === b.itemId && a.at === b.at

// A time in the future comes from a wrong clock: then the time of the answer is taken.
const since = (e: Evidence, now: number) => (e.aside && e.aside.at <= now ? e.aside.at : e.at)
/** Set aside, and no new question on that step was answered since. */
export const openAsides = (all: Evidence[], now = Date.now()): Evidence[] => all.filter((e) => isAside(e) && !all.some((x) => !isAside(x) && x.conceptId === e.conceptId && x.rung === e.rung && x.itemId !== e.itemId && x.source !== 'testout' && x.at >= since(e, now) + BACK_AFTER))

/** Why this answer cannot be set aside now, or ''. */
export function notAside(all: Evidence[], e: Evidence, now = Date.now()): string {
  const open = openAsides([...all.filter((x) => !sameAnswer(x, e)), { ...e, aside: { on: true, n: 1, at: now } }], now).filter((x) => !sameAnswer(x, e))
  if (open.some((x) => x.conceptId === e.conceptId)) return 'You set aside another answer on this topic. Answer the new question on it first. It comes a day later. Until then this answer counts.'
  if (open.length >= OPEN_MAX) return `${OPEN_MAX} answers are set aside already, and that is the most at one time. Answer a new question on one of them first: see the You page.`
  return ''
}

/** Topics with a new question waiting for an answer that was set aside, the oldest first. */
export function backList(courses: Course[], all: Evidence[], now = Date.now()): { courseId: string; conceptId: string; title: string; rung: number; from: number; at: number; days: number }[] { // a StickItem, see stick.ts
  return openAsides(all, now).filter((e) => since(e, now) + BACK_AFTER <= now).sort((a, b) => since(a, now) - since(b, now)).flatMap((e) => {
    const c = courses.find((x) => x.concepts.some((k) => k.id === e.conceptId))
    return c ? [{ courseId: c.id, conceptId: e.conceptId, title: c.concepts.find((k) => k.id === e.conceptId)!.title, rung: e.rung, from: e.at, at: since(e, now) + BACK_AFTER, days: Math.max(0, Math.floor((now - e.at) / 86400000)) }] : []
  })
}

/** The same answer on two devices: the last change stays, whichever copy comes first. */
export function mergeAside(a: Rec, b: Rec): Rec {
  const x = some(a.aside) ? a.aside : undefined, y = some(b.aside) ? b.aside : undefined
  if (!y) return a
  if (!x) return { ...a, aside: y }
  const later = y.n - x.n || (y.at || 0) - (x.at || 0) || (JSON.stringify(y) > JSON.stringify(x) ? 1 : -1)
  return later > 0 ? { ...a, aside: y } : a
}
