// For tests only: every table and every field the learner's data has, so a new one cannot be forgotten when two devices are combined. A field added to a type
// must be added here too (the type check fails otherwise), and tests check that each one listed here comes through a merge (merge.fields.test.ts, server/devices.test.ts).
import type { CardState, ConceptPack, Course, Evidence, Project } from './types.ts'

// A value for each field: `merge.fields.test.ts` puts it on one device only and expects it on both.
type All<T> = Record<keyof Required<T>, unknown>
const topic = (id: string) => ({ id, title: id, oneLine: '', prereqs: [] })
export const COURSE: All<Course> & { archivedAt: unknown } = {
  id: 'c', subject: 'S', query: 'q', title: 'T', intent: { level: 'l' }, concepts: [topic('c.1'), topic('c.t2')], addedFromClass: { 'c.t2': '1 Dec' }, createdAt: 5, lastActiveAt: 7, lastConceptId: 'c.1',
  sources: [{ id: 'S1' }], syllabus: { topics: [] }, clarifications: [{ askId: 'a', ask: 'a', answer: 'x', at: 6 }], pendingAsks: [{ id: 'b', ask: 'b' }], basis: [{ url: 'u' }], field: 'F', previous: { at: 1, query: '', concepts: [] }, rebuiltAt: 4,
  updatedAt: 9, at: { '': 9 }, archived: true, archivedAt: 8, plannedDepth: 'basic', examDate: '2027-02-01', depth: 'basic', stages: [{ title: 's' }],
}
export const PACK: All<ConceptPack> = {
  id: 'c.1', title: 'T', context: 'x', needsFirst: ['n'], buildsOn: ['b'], links: [{ course: 'c' }], rungs: [{ rung: 0, explanation: 'E', items: [] }], misconceptions: [{ wrong: 'w', fix: 'f' }], meetAgain: ['m'], wonder: 'w', readNext: ['r'], assumptions: ['a'],
  asks: [{ id: 'q' }], grounding: [{ title: 'g', url: 'u' }], web: [{ title: 'g', url: 'u', fetched: 'd' }], meta: { at: 3 }, sources: [{ id: 'S1', key: 'k' }], cites: [{ part: 'r0.e0', ids: ['S1'], how: 'writer', score: 1 }], grounded: { parts: 1, cited: 1 }, matchedAt: 6,
}
export const PROJECT: All<Project> = {
  id: 'p', courseId: 'c', title: 'T', kind: 'technical', pitch: 'x', uses: ['u'], needsToLearn: ['n'], steps: [{ text: 's', done: true }], deliverable: 'd', notes: 'N', plan: 'P', how: 'H', why: 'W', ink: [{ w: 1, pts: [[0, 0]] }], status: 'done',
  createdAt: 2, updatedAt: 9, at: { '': 2 }, v: { notes: { w: 5 } }, parts: undefined,
}
export const STATE: All<CardState> = {
  rung: 1, phase: 'practice', guess: 'g', explainShown: { style: 's', text: 't' }, tried: ['x'], idx: 1, batchStart: 1, hints: 1, lookedIds: ['i1'], hintsKept: { i2: 1 }, answerDraft: 'd', choice: 1, result: { ok: true }, wrongs: 1, dismissed: [1], note: 'n', noteV: { w: 5 }, noteParts: undefined, ink: { q: [{ w: 1, pts: [[0, 0]] }] }, inkV: { w: 5 },
  diag: { pattern: 'p', reteach: '', focus: [] }, bridge: { text: 'b', from: 'pack' },
}
export const EVIDENCE: All<Evidence> & { courseId: unknown } = { format: 'mcq', itemId: 'i', conceptId: 'c.1', rung: 0, kind: 'core', correct: true, hintsUsed: 0, session: 's', at: 4, ms: 5, answer: 'a', source: 'stick', demo: true, aside: { on: true, n: 1, at: 6, q: 'q', why: 'w' }, courseId: 'c' }

// The rows of each table, and the kinds of meta rows (the part before the colon) the app keeps. `one`: a single value, where the later one stays.
export const ROWS: Record<string, string[]> = {
  courses: Object.keys(COURSE), evidence: Object.keys(EVIDENCE), projects: Object.keys(PROJECT), meta: ['key', 'value', 'updatedAt'], tombstones: ['kind', 'id', 'deletedAt'],
  packs: ['conceptId', 'courseId', 'pack', 'fetchedAt', 'updatedAt'], progress: ['conceptId', 'courseId', 'state', 'updatedAt'],
}
export const META = { set: ['cleared:', 'testout:', 'testout-tried:', 'steps:'], together: ['tried:', 'teach:', 'exam:'], one: ['ideas:', 'renewfail:', 'skipped:', 'resume', 'cursor', 'aim', 'migrated-v1'], here: ['backup-folder-handle'] }
