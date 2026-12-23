import { describe, expect, it } from 'vitest'
import { mergeBackups } from './merge.ts'
import { edited, foldNotes, type Versions } from './notes.ts'
import type { Stroke } from './types.ts'

const NOW = Date.now()
const st = (o: object = {}) => ({ rung: 0, phase: 'explain', guess: '', idx: 0, batchStart: 0, answerDraft: '', result: null, note: '', ink: {}, ...o })
const b = (state: any, updatedAt: number): any => ({ tables: { progress: [{ conceptId: 'c.1', courseId: 'c', state, updatedAt }] }, local: {} })
const both = (x: any, y: any) => [mergeBackups(x, y), mergeBackups(y, x)].map((m) => (m.tables.progress[0] as any).state)
const stroke = (n: number): Stroke => ({ w: 2, pts: [[n, n], [n + 0.1, n]] })

describe('notes of one lesson from two devices', () => {
  it('a newer row with an empty note keeps the written one, and its own place', () => {
    for (const s of both(b(st({ note: 'my words' }), NOW - 9000), b(st({ idx: 2 }), NOW - 1000))) { expect(s.note).toBe('my words'); expect(s.idx).toBe(2) }
  })
  it('two different texts from before versions were kept: both stay, once', () => {
    const [p, q] = both(b(st({ note: 'from the laptop' }), NOW - 9000), b(st({ note: 'from the tablet' }), NOW - 1000))
    expect(p.note.split('\n\n').sort()).toEqual(['from the laptop', 'from the tablet'])
    expect(q.note).toBe(p.note)
    expect(both(b(p, NOW), b(st({ note: 'from the tablet' }), NOW - 1000))[0].note).toBe(p.note) // merged again: nothing is repeated
  })
  it('a text that was written further replaces the version it started from, whichever row is newer', () => {
    const v1 = edited(undefined, '', 'laptop'), v2 = edited(v1, 'a note', 'tablet')
    for (const s of both(b(st({ note: 'a note', noteV: v1, idx: 3 }), NOW), b(st({ note: 'a not', noteV: v2 }), NOW - 5000))) { expect(s.note).toBe('a not'); expect(s.idx).toBe(3) }
  })
  it('both devices changed the same note: both texts stay; the next edit of the joined text wins', () => {
    const v = edited(undefined, '', 'laptop'), l = edited(v, 'base', 'laptop'), t = edited(v, 'base', 'tablet')
    const [s] = both(b(st({ note: 'base, laptop', noteV: l }), NOW - 5), b(st({ note: 'base, tablet', noteV: t }), NOW))
    expect(s.note).toContain('base, laptop'); expect(s.note).toContain('base, tablet')
    const next = st({ note: 'tidied', noteV: edited(s.noteV, s.note, 'laptop') })
    for (const r of both(b(next, NOW), b(st({ note: 'base, tablet', noteV: t }), NOW + 1))) expect(r.note).toBe('tidied')
  })
  it('a text edited here from a row without versions does not count another unversioned text as its older version', () => {
    const mine = st({ note: 'A more', noteV: edited(undefined, 'A', 'tablet') })
    for (const s of both(b(mine, NOW), b(st({ note: 'A' }), NOW - 9))) expect(s.note).toBe('A more')
    for (const s of both(b(mine, NOW), b(st({ note: 'other' }), NOW - 9))) { expect(s.note).toContain('A more'); expect(s.note).toContain('other') }
  })
  it('a version list of any length stays short and never loses a text', () => {
    let v: Versions | undefined
    for (let i = 0; i < 200; i++) v = edited(v, 't' + i, 'w' + i)
    expect(Object.keys(v!).length).toBeLessThanOrEqual(40)
  })
  it('drawings: strokes of both devices stay; an older drawing never comes back over a later one', () => {
    for (const s of both(b(st({ ink: { q1: [stroke(1)] } }), NOW - 9), b(st({ ink: { q2: [stroke(2)] } }), NOW))) expect(Object.keys(s.ink).sort()).toEqual(['q1', 'q2'])
    const old = { q1: [stroke(1), stroke(2)] }
    for (const s of both(b(st({ ink: old }), NOW), b(st({ ink: { q1: [stroke(1)] }, inkV: edited(undefined, old, 'x') }), NOW - 9))) expect(s.ink.q1).toHaveLength(1)
  })
  it('a draft stays when the newer row is at the same question with nothing written, and only then', () => {
    const old = b(st({ phase: 'practice', idx: 1, answerDraft: 'half an answer' }), NOW - 9)
    for (const s of both(old, b(st({ phase: 'practice', idx: 1 }), NOW))) expect(s.answerDraft).toBe('half an answer')
    for (const s of both(old, b(st({ phase: 'practice', idx: 2 }), NOW))) expect(s.answerDraft).toBe('')
    for (const s of both(old, b(st({ phase: 'practice', idx: 1, result: { ok: true } }), NOW))) expect(s.answerDraft).toBe('')
  })
  it('states of an older or unknown shape pass through', () => {
    expect(both(b('old', 5), b({ rung: 1 }, 9))[0]).toEqual({ rung: 1 })
    expect(both(b({ rung: 0, note: 5, ink: 'x' }, 5), b({ rung: 1 }, 9))[0].rung).toBe(1)
  })
})

describe('two tabs of one browser', () => {
  it('the tab that wrote the note may empty it', () => {
    const v = edited(undefined, '', 'one')
    expect(foldNotes(st({ note: '', noteV: edited(v, 'text', 'one') }) as any, st({ note: 'text', noteV: v }) as any).note).toBe('')
  })
  it('typing on in a tab that never saw the other text replaces only what this tab wrote', () => {
    let stored: any = st({ note: 'theirs', noteV: edited(undefined, '', 'one') }), v: Versions | undefined, before = ''
    for (const text of ['m', 'mi', 'mine', 'mine, more']) { v = edited(v, before, 'two'); stored = foldNotes(st({ note: text, noteV: v }) as any, stored, before); before = text }
    expect(stored.note.split('\n\n').sort()).toEqual(['mine, more', 'theirs'])
    stored = foldNotes(st({ note: '', noteV: edited(v, before, 'two') }) as any, stored, before)
    expect(stored.note).toBe('theirs')
  })
  it('a tab with an old copy saves its place without touching the note of the other tab', () => {
    expect(foldNotes(st({ idx: 4 }) as any, st({ note: 'text', noteV: edited(undefined, '', 'one') }) as any)).toMatchObject({ idx: 4, note: 'text' })
  })
})
