import type { Item, Practical } from '../types.ts'
import { fmtNumber } from './grade.ts'
import { leaks, overlapsReference } from './leak.ts'

// The full answer to a graded question: only after a right answer. After a miss, however many there were, both texts are empty and the learner gets hints.
// A sealed question leaves that to the server. An older saved lesson still holds its key and follows the same rule here.
export function solutionOf(item: Item, g: { ok: boolean; afterwards: string; reference?: string }): { reference: string; afterwards: string } {
  if (!g.ok) return { reference: '', afterwards: '' }
  if (item.keyId) return { reference: g.reference ?? '', afterwards: g.afterwards }
  const reference = item.type === 'mcq' ? item.options?.[item.correctIndex ?? -1] ?? '' : item.type === 'number' ? `${typeof item.answerNumber === 'number' ? fmtNumber(item.answerNumber) : ''}${item.answerUnit ? ' ' + item.answerUnit : ''}` : item.referenceAnswer
  return { reference, afterwards: item.afterwards }
}
// The hints of a question that may be shown after `misses` misses: one more each time. Never one that holds the answer.
export const HINTS_MAX = 3
export const hintsAfter = (item: Item, misses: number): string[] => (item.hints ?? []).slice(0, Math.min(HINTS_MAX, Math.max(1, misses))).filter((h) => h?.trim() && !leaks(h, item) && !(item.type === 'text' && overlapsReference(h, item.referenceAnswer)))
// Hints for a formula that was not recalled: what its letters mean, then what each factor does. Never a line that holds the formula.
export function formulaHints(p: Pick<Practical, 'formula' | 'symbols' | 'factors'>, misses: number): string[] {
  const tight = (t: string) => t.toLowerCase().replace(/[\s*·×⋅()]/g, ''), right = tight(p.formula.split('=').at(-1) ?? '')
  const all = [
    p.symbols.length ? `It uses ${p.symbols.map((x) => `${x.sym}${x.meaning ? ` (${x.meaning})` : ''}`).join(', ')}.` : '',
    ...p.factors.map((f) => `${f.name}. ${f.effect}`),
  ]
  return all.filter((h) => h.trim().length > 2 && !h.includes('=') && !(right.length >= 2 && tight(h).includes(right))).slice(0, Math.min(HINTS_MAX, Math.max(1, misses)))
}
