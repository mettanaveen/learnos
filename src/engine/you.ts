import type { Course, Evidence } from '../types.ts'
import { classify, type Row } from './profile.ts'

// "You": what the learner can do, taken only from their own answers. No points, streaks, ranks or followers.
export interface You {
  can: [field: string, rows: Row[]][] // understood, grouped by field, newest first
  turned: Row[] // answered wrong at first, understood now
  now: Row[] // started, not there yet
}

export function youOf(courses: Course[], evidence: Evidence[]): You {
  const rows = classify(courses, evidence).sort((a, b) => b.last - a.last)
  const understood = rows.filter((r) => r.standing === 'understood')
  const missed = new Set(evidence.filter((e) => !e.correct).map((e) => e.conceptId))
  const by = new Map<string, Row[]>()
  for (const r of understood) by.set(r.field, [...(by.get(r.field) ?? []), r])
  return { can: [...by], turned: understood.filter((r) => missed.has(r.conceptId)), now: rows.filter((r) => r.standing === 'progress' || r.standing === 'struggling') }
}

/** The card as plain text, for the learner to paste wherever they choose. Titles only: no answers, scores or places. */
export function cardText(name: string, aim: string, y: You): string {
  const out = [name.trim() ? `${name.trim()}: what I can do` : 'What I can do']
  if (aim.trim()) out.push(`Working toward: ${aim.trim()}`)
  for (const [field, rows] of y.can) out.push('', field, ...rows.slice(0, 12).map((r) => `- ${r.title}`))
  if (y.turned.length) out.push('', 'Got wrong at first, understand now', ...y.turned.slice(0, 5).map((r) => `- ${r.title}`))
  return out.join('\n')
}
