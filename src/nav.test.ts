import { expect, it } from 'vitest'
import { reachable } from './nav.ts'

const places = { 0: { v: 'home', top: {} }, 1: { v: 'gone', top: {} }, 2: { v: 'course', top: {} } }
const exists = (v: string) => v !== 'gone'
it('skips a deleted place in the direction of travel, and falls back to Home', () => {
  expect(reachable(places, 2, -1, exists)).toBe(2)
  expect(reachable(places, 1, -1, exists)).toBe(0)
  expect(reachable(places, 1, 1, exists)).toBe(2)
  expect(reachable(places, 9, 1, exists)).toBe(0)
})
