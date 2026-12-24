// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import { checkRows, damageText } from './checkrows.ts'
import { NOW, saved } from './checkrows.fixture.ts'
import { counting, isAside, backList } from './engine/aside.ts'
import { stickList } from './engine/stick.ts'
import { dueQueue, mixedReview, dueConcepts } from './engine/review.ts'
import { unmetPrereqs } from './engine/depth.ts'
import You from './components/You.tsx'
import Contents from './components/Contents.tsx'
import ConceptCard from './components/ConceptCard.tsx'
import CourseView from './components/CourseView.tsx'

const kept = (t: string, f: (d: any) => void) => { const d = saved(); f(d); const c = checkRows(d); return { rows: c.tables[t], changes: c.changes, text: damageText(c.changes), all: c.tables } }
it('rows in order are passed on untouched, the same objects', () => {
  const d = saved(), c = checkRows(d)
  expect(c.changes).toEqual([])
  for (const t of Object.keys(d)) d[t].forEach((r: unknown, i: number) => expect(c.tables[t][i]).toBe(r))
  expect(damageText([])).toBe('')
})
it('a field this version does not know is left alone', () => {
  const x = kept('courses', (d) => { d.courses[0].newThing = { a: [1] }; d.packs[0].pack.rungs[0].items[0].later = null })
  expect(x.changes).toEqual([]); expect(x.rows[0].newThing).toEqual({ a: [1] })
})
describe('what is only missing is filled in quietly, what is wrong is said', () => {
  it('an old course without intent or topic lists', () => {
    const x = kept('courses', (d) => { delete d.courses[0].intent; delete d.courses[0].concepts[1].prereqs })
    expect(x.rows[0]).toMatchObject({ intent: { level: '', region: 'general' }, concepts: [{}, { prereqs: [] }, {}] }); expect(x.text).toBe('')
  })
  it('a lost title, a nonsense exam day and a wrong depth', () => {
    const x = kept('courses', (d) => Object.assign(d.courses[0], { title: {}, examDate: 'soon', depth: 'huge' }))
    expect(x.rows[0].title).toBe('Untitled course'); expect(x.rows[0].examDate).toBeUndefined(); expect(x.rows[0].depth).toBeUndefined()
    expect(x.text).toBe('1 saved item was damaged. Repaired, with the damaged part left empty: 1 course.')
  })
  it('a course without topics, a lesson without steps, answers without question, time or result are set aside; the rest stays', () => {
    const x = kept('evidence', (d) => { delete d.courses[0].concepts; delete d.packs[0].pack.rungs; delete d.evidence[0].itemId; d.evidence[1].at = 'yesterday'; delete d.evidence[2].hintsUsed; d.progress[0].state = null })
    expect(x.rows).toHaveLength(2); expect(x.all.courses).toEqual([]); expect(x.all.packs).toHaveLength(1)
    expect(x.text).toBe('6 saved items were damaged. Set aside: 1 course, 3 answers, 1 lesson, 1 place in a lesson.')
    expect(x.changes.map((c) => c.row)).toContainEqual(expect.objectContaining({ at: 'yesterday' })) // the row as it was
  })
  it('a choice question with a lost option is dropped, for the places of the others matter', () => {
    const x = kept('packs', (d) => { d.packs[0].pack.rungs[0].items[0].options[0] = null })
    expect((x.rows[0].pack as any).rungs[0].items.map((i: any) => i.id)).toEqual(['c.1-r0-2', 'c.1-r0-3', 'c.1-r0-4'])
  })
  it('a wrong "tested out" or a second course with the same id opens nothing', () => {
    const x = kept('meta', (d) => { d.meta.push({ key: 'testout:c.3', value: 'yes' }, { key: 'tried:c.2' }); d.courses.push({ ...d.courses[0], title: 'Twin' }) })
    expect(x.rows.map((r) => r.key)).not.toContain('testout:c.3'); expect(x.rows.map((r) => r.key)).not.toContain('tried:c.2'); expect(x.all.courses.map((c) => c.title)).toEqual(['Forces'])
  })
})

// Random damage: any one field of any row removed or replaced. What comes out is in order, and every screen draws it.
const seeded = (a: number) => () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296 }
const JUNK = [undefined, null, 0, -1, 1.5, 1e300, '', 'junk', true, false, [], {}, [null], [[]], { a: 1 }, 'c.1', '__proto__']
const places = (v: any, at: [any, string][] = []): [any, string][] => { if (v && typeof v === 'object') for (const k of Object.keys(v)) { at.push([v, k]); places(v[k], at) } return at }
const nothing = () => {}, none = async () => 0 as any
const draw = (t: Record<string, any[]>, r: () => number) => {
  const all = t.evidence, evidence = counting(all), courses = t.courses, packs = t.packs.map((p) => p.pack), c = courses[0]
  stickList(courses, evidence, NOW); backList(courses, all, NOW); dueQueue(courses, evidence, packs, NOW); mixedReview(dueConcepts(courses, evidence, NOW), packs, evidence, 5, all.filter(isAside))
  renderToStaticMarkup(<You courses={courses} active={courses} evidence={evidence} aside={all.filter(isAside)} onAside={none} demo={false} onStick={nothing} name="" onName={nothing} onOpen={nothing} onHome={nothing} />)
  if (!c) return
  c.concepts.forEach((k: any) => unmetPrereqs(evidence, c, k.id))
  renderToStaticMarkup(<Contents course={c} evidence={evidence} demo={false} onOpen={nothing} onCourse={nothing} onBook={nothing} onChangeAssumption={nothing} />)
  if (r() < 0.3) renderToStaticMarkup(<CourseView course={c} courses={courses} evidence={evidence} demo={false} tab={(['learn', 'understand', 'transfer', 'apply'] as const)[Math.floor(r() * 4)]} onOpen={nothing} onNewCourse={nothing} onAddToCourse={nothing} onBook={nothing} onDepth={nothing} onExam={nothing} onDeepen={none} onTab={nothing} onAddMany={nothing} onAddMissing={none} onArchive={nothing} onDelete={nothing} />)
  const p = t.packs[0], k = p && c.concepts.find((x: any) => x.id === p.conceptId)
  if (k) renderToStaticMarkup(<ConceptCard intent={c.intent} conceptTitle={k.title} conceptId={k.id} pack={p.pack} loading={false} loadError={null} evidence={evidence} demo={false} onEvidence={nothing} onMore={none} onRetry={nothing} onRenew={none} initial={t.progress.find((x) => x.conceptId === k.id)?.state ?? null} onProgress={nothing} onHome={nothing} onCourse={nothing} ceiling={3} depth="basic" prereqs={[]} onGoTo={nothing} />)
}
const N = Number(process.env.LEARNOS_DAMAGE) || 400
it(`${N} random damages: the result is in order, and every screen draws`, () => {
  vi.spyOn(console, 'error').mockImplementation(nothing); vi.useFakeTimers({ toFake: ['Date'], now: NOW })
  const faults: string[] = []
  for (let i = 0; i < N; i++) {
    const r = seeded(i + 1), d = saved(), all = places(d).filter(([o]) => o !== d), [o, k] = all[Math.floor(r() * all.length)], j = JUNK[Math.floor(r() * JUNK.length)], was = JSON.stringify(o[k])
    if (j === undefined && r() < 0.5) delete o[k]; else o[k] = structuredClone(j)
    try { const c = checkRows(d); expect(checkRows(c.tables).changes).toEqual([]); draw(c.tables, r) } catch (e: any) { faults.push(`${i + 1}: ${k} was ${was?.slice(0, 60)}, now ${JSON.stringify(j)}: ${String(e?.message).slice(0, 160)}`) }
  }
  vi.useRealTimers(); vi.restoreAllMocks()
  expect(faults.slice(0, 30)).toEqual([])
}, 120_000)
