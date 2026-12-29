import type { ConceptPack, Rung } from '../types.ts'

// What the learner actually read on one rung, built from the stored lesson. Sent with "More questions" so the writer sees it and the server can check terms against it.
// No answer fields: only explanation, terms, figure titles, formulas, misconceptions and the kinds of item already asked.
export interface Taught { rung: number; explanation: string; terms: { term: string; plain: string }[]; figures: { title: string }[]; formulas: string[]; misconceptions: string[]; itemTypes: string[] }

export function buildTaught(rung: Rung, concept: Pick<ConceptPack, 'misconceptions'>, beliefs: string[] = []): Taught {
  const figs = [...(rung.figures ?? []), ...(rung.figure ? [rung.figure] : [])]
  const p = rung.practical
  const formulas = [p?.latex, p?.formula].filter((x): x is string => typeof x === 'string' && !!x.trim())
  const wrong = [...(concept.misconceptions ?? []).map((m) => m.wrong), ...beliefs].filter((x) => typeof x === 'string' && x.trim()).map((x) => x.slice(0, 200))
  return {
    rung: rung.rung,
    explanation: rung.explanation.slice(0, 3000),
    terms: (rung.terms ?? []).slice(0, 12).map((t) => ({ term: t.term, plain: t.plain })),
    figures: figs.flatMap((f) => (f.title ? [{ title: f.title }] : [])).slice(0, 6),
    formulas: formulas.slice(0, 4).map((x) => x.slice(0, 200)),
    misconceptions: [...new Set(wrong)].slice(0, 8),
    itemTypes: [...new Set(rung.items.map((i) => i.type))],
  }
}

// What the learner has read before a step, for the server's check that questions use only taught words; it never goes to the AI. The words of this topic's earlier steps
// come first, then those of the nearest topic, then further back: whatever has to be left out is the furthest away. `before` is in course order.
type Read = Pick<ConceptPack, 'rungs'> | null | undefined
export const WORDS_MAX = 40, READ_MAX = 12_000
export function knownBefore(topic: Read, step: number, before: Read[]): { terms: string[]; read: string } {
  const own = (topic?.rungs ?? []).filter((r) => r.rung < step), seen = new Set<string>()
  const terms = [...own, ...before.toReversed().flatMap((p) => p?.rungs ?? [])].flatMap((r) => (r.terms ?? []).map((t) => t.term)).filter((t) => !seen.has(t.toLowerCase()) && !!seen.add(t.toLowerCase()))
  return { terms: terms.slice(0, WORDS_MAX), read: own.map((r) => r.explanation.slice(0, READ_MAX / own.length)).join('\n') }
}
