import type { Course, Evidence } from '../types.ts'
import { classify, type Row } from './profile.ts'
import { stepsOf } from './complete.ts'
import { topMastered } from './depth.ts'
import { levelName } from './levels.ts'
import { PROOF } from './shown.ts'
import { firstWrong, lastStick, type Stick } from './stick.ts'

// "You": what the learner can do, taken only from their own answers. No points, streaks, ranks or followers.
// It says how far each topic was shown, never the whole topic, and a later miss takes it off the list until it is right again.
export interface Skill extends Row { top: number; step: number; steps: number; right: number; stick: Stick | null; before: string } // stick: the latest week-later check; before: their own first wrong answer; top: highest step understood (-1 none); right: when it was last answered right (0 never)
export interface You {
  can: [field: string, rows: Skill[]][] // understood and still answered right, grouped by field, newest first
  again: Skill[] // understood before, but the latest answer was wrong
  turned: Skill[] // answered wrong at first, understood now
  now: Skill[] // started, not there yet
}

export function youOf(courses: Course[], evidence: Evidence[]): You {
  const by = new Map<string, Evidence[]>()
  for (const e of evidence) if (!e.itemId.startsWith('f:')) by.set(e.conceptId, [...(by.get(e.conceptId) ?? []), e]) // formula cards are recall, not understanding
  const steps = new Map(courses.flatMap((c) => c.concepts.map((k) => [k.id, stepsOf(c, k.id)] as const)))
  const latest = (id: string) => (by.get(id) ?? []).reduce<Evidence | undefined>((m, e) => (!m || e.at >= m.at ? e : m), undefined)
  const rows = classify(courses, evidence).sort((a, b) => b.last - a.last).map((r): Skill => {
    const ev = by.get(r.conceptId) ?? [], top = topMastered(ev, r.conceptId, [0, 1, 2, 3, 4, 5, 6, 7])
    const all = [...new Set([...(steps.get(r.conceptId) ?? []), ...(top >= 0 ? [top] : [])])].sort((a, b) => a - b)
    return { ...r, top, step: all.indexOf(top) + 1, steps: all.length, right: ev.reduce((m, e) => (e.correct ? Math.max(m, e.at) : m), 0), stick: lastStick(ev, r.conceptId), before: firstWrong(ev, r.conceptId) }
  })
  const understood = rows.filter((r) => r.standing === 'understood')
  const holds = understood.filter((r) => latest(r.conceptId)?.correct)
  const missed = new Set([...by.values()].flat().filter((e) => !e.correct).map((e) => e.conceptId))
  const fields = new Map<string, Skill[]>()
  for (const r of holds) fields.set(r.field, [...(fields.get(r.field) ?? []), r])
  return {
    can: [...fields],
    again: understood.filter((r) => !latest(r.conceptId)?.correct),
    turned: holds.filter((r) => missed.has(r.conceptId)),
    now: rows.filter((r) => r.standing === 'progress' || r.standing === 'struggling'),
  }
}

/** The card as plain text, for the learner to paste wherever they choose. Titles, the step reached and the day: no answers or scores. */
export function cardText(name: string, aim: string, y: You): string {
  const day = (t: number) => new Date(t).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })
  const out = [name.trim() ? `${name.trim()}: what I can do` : 'What I can do']
  if (aim.trim()) out.push(`Working toward: ${aim.trim()}`)
  for (const [field, rows] of y.can) out.push('', field, ...rows.slice(0, 12).map((r) => `- ${r.title} (${levelName(r.top)}, step ${r.step} of ${r.steps}; ${r.stick?.ok ? `held up ${r.stick.days} days later, ${day(r.stick.at)}` : `last right ${day(r.right)}`})`))
  if (y.turned.length) out.push('', 'Got wrong at first, understand now', ...y.turned.slice(0, 5).map((r) => `- ${r.title} (${levelName(r.top)}, step ${r.step} of ${r.steps})`))
  if (out.length > 1 && y.can.length) out.push('', PROOF)
  return out.join('\n')
}
