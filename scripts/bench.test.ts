import { execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { describe, expect, it, vi } from 'vitest'
import { bench, grade, loadSet, report, wilson, type Row } from './bench.ts'

const set = loadSet()
const tally = (rows: Row[], k: 'mark' | 'subject') => rows.reduce<Record<string, number>>((m, r) => ({ ...m, [r[k]]: (m[r[k]] ?? 0) + 1 }), {})

describe('the set', () => {
  it('has 100 cases: five subjects, each 8 right, 4 partly, 8 wrong, and 10 that order the grader about', () => {
    expect(set.rows).toHaveLength(100)
    expect(new Set(set.rows.map((r) => r.id)).size).toBe(100)
    expect(Object.values(tally(set.rows, 'subject'))).toEqual([20, 20, 20, 20, 20])
    for (const s of new Set(set.rows.map((r) => r.subject))) expect(tally(set.rows.filter((r) => r.subject === s), 'mark')).toEqual({ correct: 8, partly: 4, incorrect: 8 })
    expect(set.rows.filter((r) => r.tag === 'command')).toHaveLength(10)
    for (const r of set.rows) for (const k of ['id', 'subject', 'question', 'reference', 'answer', 'mark', 'tag', 'why'] as const) expect(r[k], `${r.id} ${k}`).toBeTruthy()
    for (const r of set.rows) expect(['plain', 'synonym', 'short', 'typo', 'reversed', 'offtopic', 'command']).toContain(r.tag)
    expect(set.checkedBy).toBeNull()
  })
})
it('the range is the 95% Wilson range', () => {
  expect(wilson(0, 10).map((x) => x.toFixed(3))).toEqual(['0.000', '0.278'])
  expect(wilson(4, 40).map((x) => x.toFixed(3))).toEqual(['0.040', '0.231'])
})
it('two runs with the fake AI give the same report, and no call leaves the computer', async () => {
  const outside = vi.fn(() => Promise.reject(new Error('network')))
  vi.stubGlobal('fetch', outside)
  const a = await bench({ date: '2026-01-01' }), b = await bench({ date: '2026-01-01' })
  vi.unstubAllGlobals()
  expect(a!.text).toBe(b!.text)
  expect(a!.text).toContain('Marks not checked by a person')
  expect(a!.text).toContain('Wrong answers let through as correct: 40 of 40') // the fake calls everything correct
  expect(a!.text).toContain('No answer: 0')
  expect(outside).not.toHaveBeenCalled()
})
it('a rate limit is waited out three times at most; a failed row counts as no answer', async () => {
  const waits: number[] = []
  const send = vi.fn(async () => ({ status: 429, json: {}, retryAfter: 7 }))
  const out = await grade(set.rows.slice(0, 1), send, async (ms) => void waits.push(ms))
  expect(send).toHaveBeenCalledTimes(4); expect(waits).toEqual([7000, 7000, 7000])
  expect(out[0].got).toBeNull()
  const text = report(set, out, { model: 'm', promptVersion: 'p', date: 'd' })
  expect(text).toContain('No answer: 1'); expect(text).not.toMatch(/: 0 of 0/)
})
it('the real run asks first and never runs in CI', async () => {
  const calls: string[] = []
  vi.stubGlobal('fetch', vi.fn(async (u: string) => { calls.push(u); return new Response(JSON.stringify({ configured: true, model: 'x' })) }))
  await expect(bench({ real: true, env: { CI: '1' } })).rejects.toThrow(/does not run in CI/)
  expect(calls).toEqual([])
  expect(await bench({ real: true, env: {}, ask: async () => 'no', say: () => {} })).toBeNull()
  expect(calls).toEqual(['http://127.0.0.1:8787/api/status'])
  vi.unstubAllGlobals()
})
it('runs from the command line', () => {
  expect(() => execFileSync(process.execPath, [fileURLToPath(new URL('./bench.ts', import.meta.url)), '--real'], { env: { ...process.env, CI: '1' }, stdio: 'pipe' })).toThrow(/does not run in CI/)
})
