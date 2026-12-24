import { describe, expect, it } from 'vitest'
import { onwardFrom, unmetPrereqs } from './depth.ts'
import { rememberTestedOut } from './complete.ts'

const from = (c: { concepts: { id: string; prereqs: string[] }[] }, id: string) => onwardFrom(c.concepts.map((x) => x.id), id, (x) => unmetPrereqs([], c, x))
const k = (id: string, ...prereqs: string[]) => ({ id, prereqs })
describe('where "Skip to next topic" leads', () => {
  it('is the next topic when it is open', () => {
    rememberTestedOut('a.1')
    expect(from({ concepts: [k('a.1'), k('a.2', 'a.1'), k('a.3', 'a.2')] }, 'a.1')).toEqual({ next: 'a.2' })
  })
  it('passes over a closed topic to the first later one that is open', () => {
    rememberTestedOut('b.1')
    expect(from({ concepts: [k('b.1'), k('b.2', 'b.1'), k('b.3', 'b.2'), k('b.4', 'b.1')] }, 'b.2')).toEqual({ next: 'b.4' })
  })
  it('names what opens the next topic when all later ones are closed', () => {
    expect(from({ concepts: [k('c.1'), k('c.2', 'c.1'), k('c.3', 'c.2')] }, 'c.1')).toEqual({ shut: 'c.2', needs: ['c.1'] })
  })
  it('is nothing after the last topic', () => { expect(from({ concepts: [k('d.1')] }, 'd.1')).toEqual({}) })
})
