import { describe, expect, it } from 'vitest'
import { buildPack, cleanUrl, instantiatePack, parsePack, validatePack } from './studypack.ts'
import { buildHtml } from './publish.ts'
import type { ConceptPack, Course } from './types.ts'

const course: Course = {
  id: 'c1', subject: 'Physics', query: 'q', title: 'Motion', createdAt: 1, lastActiveAt: 1, addedFromClass: {},
  intent: { level: 'high', stage: 'high', subject: 'Physics', region: 'general', place: 'Aachen', topic: 'motion', goal: 'pass' },
  concepts: [{ id: 'c1.1', title: 'Speed', oneLine: 'How fast', prereqs: [] }, { id: 'c1.2', title: 'Acceleration', oneLine: 'Change of speed', prereqs: ['c1.1'], links: [{ to: 'c1.1', kind: 'uses' }] }],
  basis: [{ title: 'Syllabus', url: 'https://example.org/s' }],
}
const pack: ConceptPack = {
  id: 'c1.1', title: 'Speed', context: 'ctx', needsFirst: [], misconceptions: [{ wrong: 'w', fix: 'f' }], wonder: 'w', readNext: [],
  grounding: [{ title: 'Wiki', url: 'https://en.wikipedia.org/wiki/Speed' }],
  rungs: [{ rung: 0, label: 'Idea', predict: 'hook', explanation: 'SPEED EXPLAINED', example: 'ex', items: [{ id: 'i1', keyId: 'KEY123', kind: 'core', type: 'mcq', prompt: 'PROMPT', options: ['a', 'b'], correctIndex: 1, answerNumber: 42, answerUnit: 'm', referenceAnswer: 'SECRETREF', hints: ['HINTX'], afterwards: 'AFTERWARDS' }],
    practical: { formula: 'v=d/t', symbols: [], why: 'y', derivation: [], factors: [], drill: { question: 'DRILLQ', expr: 'a+b', vars: {}, unit: 'm' } } }],
}
const opt = { includeNotes: false, includePlace: false }

describe('buildPack', () => {
  const text = JSON.stringify(buildPack(course, { 'c1.1': pack }, { 'c1.1': 'MY PRIVATE NOTE' }, opt))
  it('keeps lessons and drops every answer field', () => {
    expect(text).toContain('SPEED EXPLAINED')
    for (const s of ['KEY123', 'SECRETREF', 'HINTX', 'AFTERWARDS', 'PROMPT', 'correctIndex', 'answerNumber', 'keyId', 'referenceAnswer', 'DRILLQ', 'evidence', 'items']) expect(text).not.toContain(s)
  })
  it('omits notes and place unless ticked', () => {
    expect(text).not.toContain('MY PRIVATE NOTE'); expect(text).not.toContain('Aachen')
    const t2 = JSON.stringify(buildPack(course, { 'c1.1': pack }, { 'c1.1': 'MY PRIVATE NOTE' }, { includeNotes: true, includePlace: true }))
    expect(t2).toContain('MY PRIVATE NOTE'); expect(t2).toContain('Aachen')
  })
})

describe('buildPack privacy', () => {
  it('never carries syllabus, clarifications or pendingAsks', () => {
    const c = { ...course, syllabus: { name: 'SYLLABUSNAME-XYZ', topics: [], outcomes: [], books: [], sources: [] }, clarifications: [{ askId: 'level', step: 'outline', ask: 'CLARQ?', answer: 'CLARANS', assumed: false, at: 1 }], pendingAsks: [{ id: 'p', ask: 'PENDINGQ?', why: 'w', freeText: true, step: 'outline', source: 'model', blocking: true }] } as Course
    const t = JSON.stringify(buildPack(c, { 'c1.1': pack }, {}, opt))
    for (const s of ['syllabus', 'clarifications', 'pendingAsks', 'SYLLABUSNAME-XYZ', 'CLARANS', 'PENDINGQ']) expect(t).not.toContain(s)
  })
})

describe('import', () => {
  it('keeps a missing level and region empty (no guess)', () => {
    const g = JSON.parse(JSON.stringify(buildPack(course, { 'c1.1': pack }, {}, opt)))
    const p = validatePack({ ...g, intent: { ...g.intent, level: undefined, region: '' } })
    expect(p.intent.level).toBe(''); expect(p.intent.region).toBe('')
  })
  const good = JSON.parse(JSON.stringify(buildPack(course, { 'c1.1': pack }, {}, opt)))
  it('rejects bad packs', () => {
    expect(() => parsePack('nope')).toThrow()
    expect(() => validatePack({ app: 'other' })).toThrow()
    expect(() => validatePack({ ...good, version: 99 })).toThrow(/newer/)
    expect(() => validatePack({ ...good, concepts: [] })).toThrow()
    expect(() => validatePack({ ...good, intent: { ...good.intent, stage: 'nope' } })).toThrow(/stage/)
    expect(() => validatePack({ ...good, concepts: [good.concepts[0], good.concepts[0]] })).toThrow(/share an id/)
    expect(() => parsePack(' '.repeat(6 * 1024 * 1024))).toThrow(/too large/)
  })
  it('allows https links only and strips html and control characters', () => {
    expect(cleanUrl('http://a.org')).toBeNull(); expect(cleanUrl('javascript:alert(1)')).toBeNull(); expect(cleanUrl('https://u:p@a.org')).toBeNull()
    const evil = JSON.parse(JSON.stringify(good))
    evil.title = 'T<script>alert(1)</script>\u0007x'
    evil.lessons['c1.1'].grounding = [{ title: 'x', url: 'javascript:alert(1)' }, { title: 'ok', url: 'https://ok.org/a' }]
    const v = validatePack(evil)
    expect(v.title).toBe('Talert(1)x')
    expect(v.lessons['c1.1'].grounding).toEqual([{ title: 'ok', url: 'https://ok.org/a' }])
  })
  it('creates a new course with new ids and no questions', () => {
    const r = instantiatePack(validatePack(good), 1000)
    expect(r.course.id).not.toBe('c1')
    expect(r.course.concepts.every((k) => k.id.startsWith(r.course.id + '.'))).toBe(true)
    expect(r.course.concepts[1].prereqs).toEqual([r.course.concepts[0].id])
    expect(r.course.concepts[1].links?.[0].to).toBe(r.course.concepts[0].id)
    expect(r.packs[0].id).toBe(r.course.concepts[0].id)
    expect(r.packs[0].rungs.every((g) => g.items.length === 0)).toBe(true)
  })
})

describe('every teaching field', () => {
  const svg = { kind: 'svg', caption: 'A box', svg: '<svg viewBox="0 0 10 10"><rect x="1" y="1" width="8" height="8"/></svg>' } as const
  const plot = { kind: 'function', title: 'Line', x: { label: 'time' }, y: { label: 'way' }, curves: [{ expr: '2*x', label: 'way' }] }
  const x0 = { x: { label: 'time', min: 0, max: 5 } }
  const figure = { ...plot, ...x0 } as never
  const source = { id: 'S1', key: 'p:1', provider: 'openstax', kind: 'textbook' as const, title: 'Physics', authors: ['A'], url: 'https://openstax.org/p', licence: { code: 'CC BY' as const }, extract: 'COPIED TEXT', score: 1, fetched: '2026-01-01' }
  const full: ConceptPack = {
    ...pack, assumptions: ['ASSUMED'],
    sources: [source, { ...source, id: 'S2', key: 'p:2', title: 'NOT CITED' }, { ...source, id: 'S3', key: 'f:1', provider: 'your files', url: '', title: 'MY-FILE.pdf' }],
    cites: [{ part: 'r3.e0', ids: ['S1', 'S3'], how: 'writer', score: 1, quote: 'COPIED QUOTE' }], grounded: { parts: 9, cited: 1 },
    rungs: [{
      rung: 3, label: 'Formula', predict: 'hook', why: 'matters', situation: 'If you run, what happens?', explanation: 'EXPLAINED', example: 'ex', terms: [{ term: 'speed', plain: 'how fast' }], figure: svg, figures: [figure],
      worked: [{ problem: 'P', figure: svg, steps: [{ do: 'Divide', why: 'per second', expr: '10/2', result: 5, unit: 'm/s' }, { do: 'Guess', why: '', unchecked: true }], answer: '5 m/s', writeAs: 'v = 5 m/s', calc: '10/2', unit: 'm/s', unchecked: true }],
      practical: {
        formula: 'v=d/t', latex: 'v=\\frac{d}{t}', why: 'y', derivation: ['d'.repeat(3000)], symbols: [{ sym: 'v', meaning: 'speed', unit: 'm/s' }], factors: [{ name: 'd', effect: 'more' }], assumptions: ['even'], limits: ['fast'], consider: ['wind'],
        numerical: { problem: 'N', steps: [{ text: 'a', expr: '2*3', result: 6, unit: 'm', verified: true }, { text: 'b', expr: 's1+1', result: 7, unit: 'm', verified: true }], answer: 7, unit: 'm', sensitivity: [] },
        example: { problem: 'E', steps: ['one'], answer: 5, unit: 'm', calc: '10/2' },
      },
      items: pack.rungs[0].items,
    }],
  }
  const c: Course = { ...course, concepts: [{ ...course.concepts[0], stage: 'Start', visual: 'curve' }, { ...course.concepts[1], extra: true, motive: { from: 'c1.1', limit: 'cannot turn' } }] }
  const text = JSON.stringify(buildPack(c, { 'c1.1': full }, {}, opt))
  const back = instantiatePack(parsePack(text), 1000)
  it('comes back as it was', () => {
    const { items: _items, ...teaching } = full.rungs[0]
    expect(back.packs[0].rungs[0]).toEqual({ ...teaching, items: [] })
    expect(back.packs[0].assumptions).toEqual(['ASSUMED'])
    const [a, b] = back.course.concepts
    expect([a.stage, a.visual, b.extra, b.motive]).toEqual(['Start', 'curve', true, { from: a.id, limit: 'cannot turn' }])
  })
  it('sends only cited sources, without their text or the learner’s files', () => {
    for (const s of ['COPIED TEXT', 'COPIED QUOTE', 'NOT CITED', 'MY-FILE']) expect(text).not.toContain(s)
    expect(back.packs[0].sources?.map((s) => s.id)).toEqual(['S1'])
    expect(back.packs[0].cites).toEqual([{ part: 'r3.e0', ids: ['S1'], how: 'writer', score: 1 }])
    expect(back.packs[0].grounded?.cited).toBe(1)
    expect(back.packs[0].matchedAt).toBe(1000) // not matched again
  })
  it('still holds no question and no key', () => {
    for (const s of ['items', 'keyId', 'correctIndex', 'referenceAnswer', 'hints', 'KEY123', 'SECRETREF']) expect(text).not.toContain(s)
  })
  it('cleans a file from a stranger and leaves out what is not in order', () => {
    const evil = JSON.parse(text), r = evil.lessons['c1.1'].rungs[0]
    r.figure = { ...svg, svg: '<svg viewBox="0 0 10 10"><script>alert(1)</script></svg>' }
    r.figures = 'x'
    r.worked[0].steps[0].do = 'Divide<img src=x onerror=alert(1)>'
    r.practical.latex = '\\href{javascript:alert(1)}{x}'
    r.practical.example.calc = '1+1'
    r.practical.numerical = { problem: 'N' }
    evil.lessons['c1.1'].sources[0].url = 'javascript:alert(1)'
    evil.concepts[1].motive.from = 'nobody'
    const v = validatePack(evil), out = v.lessons['c1.1'].rungs[0]
    expect(JSON.stringify(v)).not.toMatch(/<script|<img|javascript:/)
    expect([out.figure, out.figures, out.practical?.latex, out.practical?.example, out.practical?.numerical, v.concepts[1].motive]).toEqual([undefined, undefined, undefined, undefined, undefined, undefined])
    expect(out.explanation).toBe('EXPLAINED')
    expect(out.worked?.[0].steps[0].do).toBe('Divide')
  })
})

describe('buildHtml', () => {
  const html = buildHtml('A <script>x</script>', 'sub & "q"', [{ heading: '<img src=x onerror=1>', paras: ['<script>alert(1)</script>'], sources: [{ title: 'ok', url: 'https://ok.org/?a=1&b="2"' }, { title: 'bad', url: 'javascript:alert(1)' }], sketches: [[{ w: 2, pts: [[0, 0], [1, 1]] }]] }])
  it('escapes text and has no script', () => {
    expect(html).not.toContain('<script'); expect(html).not.toContain('<img'); expect(html).toContain('&lt;script&gt;')
    expect(html).not.toContain('javascript:'); expect(html).toContain('<svg')
  })
  it('makes no external requests', () => { expect(html).not.toMatch(/<(img|link|iframe|script)\b/); expect(html).toContain("default-src 'none'") })
})
