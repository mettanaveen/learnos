// For tests only: a small but complete set of saved rows, as the app writes them.
import type { Course, ConceptPack, Evidence, Item } from './types.ts'

const DAY = 86400_000
export const NOW = 1_800_000_000_000
const item = (c: string, r: number, n: number, more: Partial<Item> = {}): Item => ({ id: `${c}-r${r}-${n}`, keyId: `k${c}${r}${n}`, kind: n === 1 ? 'why' : n === 2 ? 'transfer' : 'core', type: 'mcq', prompt: `Question ${n} of ${c}?`, options: ['one', 'two'], hints: ['think'], referenceAnswer: '', afterwards: '', ...more })
const pack = (id: string): ConceptPack => ({
  id, title: `About ${id}`, context: 'ctx', needsFirst: ['x'], misconceptions: [{ wrong: 'w', fix: 'f' }], wonder: 'why?', readNext: ['book'], meta: { promptVersion: '1', model: 'm', at: NOW - 9 * DAY },
  rungs: [0, 1, 2].map((r) => ({ rung: r, label: `L${r}`, predict: 'guess', explanation: 'First part.\n\nSecond part with $x^2$.', terms: [{ term: 't', plain: 'p' }], example: 'ex', items: [1, 2, 3, 4].map((n) => item(id, r, n, n === 4 ? { type: 'text', options: undefined } : {})),
    figures: [{ kind: 'function', x: { label: 'x', min: 0, max: 1 }, y: { label: 'y' }, curves: [{ expr: 'x^2', label: 'c' }], at: 0 }],
    worked: [{ problem: 'P', steps: [{ do: 'd', why: 'w' }], answer: '4', writeAs: 'x = 4' }],
    ...(r === 2 ? { practical: { formula: 'F = m*a', symbols: [{ sym: 'F', meaning: 'force', unit: 'N' }], why: 'w', derivation: ['d'], factors: [{ name: 'm', effect: 'up' }], drill: { question: 'F?', expr: 'm*a', vars: { m: { min: 1, max: 5, step: 1 }, a: { min: 1, max: 5, step: 1 } }, unit: 'N' }, example: { problem: 'p', steps: ['s'], answer: 6, unit: 'N', calc: '2*3' } } } : {}) })),
  sources: [{ id: 'S1', key: 'p:1', provider: 'p', kind: 'textbook', title: 'Book', authors: ['A'], url: 'https://example.org/b', licence: { code: 'CC BY' }, score: 1, fetched: '2026-01-01' }], cites: [{ part: 'r0.e0', ids: ['S1'], how: 'writer', score: 1 }], grounded: { parts: 2, cited: 1 },
})
const course: Course = {
  id: 'c', title: 'Forces', subject: 'Physics', field: 'Physics', query: 'forces', intent: { level: 'class 9', stage: 'high', subject: 'Physics', region: 'general', topic: 'forces', goal: 'exam' }, createdAt: NOW - 30 * DAY, lastActiveAt: NOW - DAY, updatedAt: NOW - DAY, at: { '': NOW - DAY },
  concepts: ['c.1', 'c.2', 'c.3'].map((id, i, all) => ({ id, title: `Topic ${id}`, oneLine: 'line', prereqs: i ? [all[i - 1]] : [], outcomes: ['o1'] })), addedFromClass: { 'c.2': '2026-12-01' }, examDate: '2027-02-01', depth: 'basic', lastConceptId: 'c.1',
  syllabus: { topics: [{ title: 'T' }], outcomes: [{ id: 'o1', text: 'Can do', conceptIds: ['c.1'] }], books: [{ title: 'B' }], sources: [{ url: 'https://example.org', confirmed: true }] }, basis: [{ title: 'b', url: 'https://example.org' }],
  clarifications: [{ askId: 'a', step: 'outline', ask: 'Which?', answer: 'this', assumed: true, at: NOW - 30 * DAY }], pendingAsks: [{ id: 'q', ask: 'And?', why: 'w', options: ['1', '2'], freeText: true, step: 'outline', source: 'model', blocking: false }],
}
const right = (c: string, r: number, n: number, ago: number): Evidence => ({ itemId: `${c}-r${r}-${n}`, conceptId: c, rung: r, kind: n === 1 ? 'why' : n === 2 ? 'transfer' : 'core', correct: true, hintsUsed: 0, session: `s${ago}`, at: NOW - ago * DAY + n * 1000, ms: 9000, answer: 'one', format: 'mcq' })
/** A new copy each time. The course is understood in its first topic, started in the second. */
export const saved = (): Record<string, any[]> => structuredClone({
  courses: [course],
  evidence: [right('c.1', 0, 1, 9), right('c.1', 0, 2, 9), right('c.1', 0, 3, 8), { ...right('c.2', 0, 1, 3), correct: false }, { ...right('c.2', 0, 2, 3), correct: false, aside: { on: true, n: 1, at: NOW - 2 * DAY, q: 'Question 2 of c.2?' } }].map((e) => ({ ...e, courseId: 'c' })),
  meta: [{ key: 'tried:c.1', value: [0, 1, 2], updatedAt: NOW }, { key: 'cursor', value: { courseId: 'c', conceptId: 'c.1' }, updatedAt: NOW }, { key: 'aim', value: 'an exam', updatedAt: NOW }, { key: 'resume', value: { view: 'home', at: NOW }, updatedAt: NOW }, { key: 'cleared:c.1', value: true, updatedAt: NOW },
    { key: 'exam:c', value: { marks: [], clearedAt: 0 }, updatedAt: NOW }, { key: 'ideas:c', value: [{ id: 'i', title: 'Idea', kind: 'technical', pitch: 'p', uses: ['c.1'], needsToLearn: [], steps: ['s'], deliverable: 'd' }], updatedAt: NOW }],
  packs: ['c.1', 'c.2'].map((id) => ({ conceptId: id, courseId: 'c', pack: pack(id), fetchedAt: NOW - 9 * DAY })),
  progress: [{ conceptId: 'c.1', courseId: 'c', updatedAt: NOW, state: { rung: 0, phase: 'practice', guess: 'g', explainShown: { style: 'plain', text: 't' }, tried: ['plain'], idx: 1, batchStart: 0, hints: 1, answerDraft: 'draft', choice: 0, result: { ok: false, feedback: 'no' }, wrongs: 1, dismissed: [1], note: 'my note', noteV: { a: 1 }, ink: { q: [{ w: 2, pts: [[0, 0], [1, 1]] }] }, inkV: { a: 1 }, diag: { pattern: 'p', reteach: 'r', focus: ['f'] }, bridge: { text: 'b', from: 'ai' } } }],
  projects: [{ id: 'p', courseId: 'c', title: 'Bridge', kind: 'technical', pitch: 'p', uses: ['Topic c.1'], needsToLearn: [], steps: [{ text: 's', done: true }], deliverable: 'd', notes: '', ink: [{ w: 2, pts: [[0, 0], [1, 1]] }], status: 'done', createdAt: NOW - DAY, updatedAt: NOW - DAY }],
  tombstones: [{ kind: 'course', id: 'old', deletedAt: NOW - DAY }],
})
