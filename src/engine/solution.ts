import type { Item } from '../types.ts'
import { fmtNumber } from './grade.ts'

// The full answer to a graded question, or two empty texts while it is not due: after a right answer or the second miss.
// A sealed question leaves that to the server, which counts the misses itself. An older saved lesson still holds its key and follows the same rule here.
export function solutionOf(item: Item, g: { ok: boolean; afterwards: string; reference?: string }, misses: number): { reference: string; afterwards: string } {
  if (item.keyId) return { reference: g.reference ?? '', afterwards: g.afterwards }
  if (!g.ok && misses < 2) return { reference: '', afterwards: '' }
  const reference = item.type === 'mcq' ? item.options?.[item.correctIndex ?? -1] ?? '' : item.type === 'number' ? `${typeof item.answerNumber === 'number' ? fmtNumber(item.answerNumber) : ''}${item.answerUnit ? ' ' + item.answerUnit : ''}` : item.referenceAnswer
  return { reference, afterwards: item.afterwards }
}
