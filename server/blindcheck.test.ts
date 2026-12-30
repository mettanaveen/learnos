// A second look at new questions (#108): a second call answers the choice questions without the key.
import http from 'node:http'
import type { AddressInfo } from 'node:net'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
process.env.LEARNOS_IP_RATE = '100000'
process.env.LEARNOS_USER_CAP = '100000'
const { handleApi, resetModelCache } = await import('./api.ts')
const { createFakeAI, FAKE_HEADERS } = await import('./fakeai.ts')
const { blindCheck } = await import('./blindcheck.ts')

const OPTS = ['a', 'b', 'c', 'd']
const mcq = (id: string, extra: object = {}) => ({ keyId: id, type: 'mcq', prompt: `P ${id}`, options: OPTS, hints: ['HINT'], ...extra })
const lessonOut = (...rungs: any[][]) => ({ rungs: rungs.map((items, i) => ({ rung: i, explanation: `Text ${i}`, items })) })
const run = async (out: any, reply: unknown) => {
  const sent: string[] = [], gone: string[] = []
  const got = await blindCheck(out, { ask: async (u) => { sent.push(u); if (reply instanceof Error) throw reply; return reply }, keyOf: () => 0, drop: (k) => gone.push(k), fence: (t) => t })
  return { got, sent, gone, ids: out.rungs.map((r: any) => r.items.map((i: any) => i.keyId)) }
}
const picks = (...p: unknown[]) => ({ answers: p.map((pick, q) => ({ q, pick })) })

describe('blindCheck', () => {
  it('drops only a question answered differently; "cannot tell" and strange picks keep it', async () => {
    const r = await run(lessonOut([mcq('1'), mcq('2'), mcq('3'), mcq('4'), mcq('5'), mcq('6')]), picks(0, 2, null, 9, '1', 1.5))
    expect(r.gone).toEqual(['2'])
    expect(r.ids).toEqual([['1', '3', '4', '5', '6']])
    expect(r.got).toEqual({ asked: 6, dropped: 1 })
  })
  it('a missing or strange reply, or a failed call, keeps everything', async () => {
    for (const reply of [{}, { answers: 'no' }, { answers: [null, { q: 7, pick: 1 }] }, null]) expect((await run(lessonOut([mcq('1'), mcq('2')]), reply)).gone).toEqual([])
    await expect(run(lessonOut([mcq('1')]), new Error('429'))).rejects.toThrow() // the caller opens the lesson unchanged
  })
  it('never takes the last question of a step, and asks for that step to be written again', async () => {
    const out: any = lessonOut([mcq('1')], [mcq('2'), mcq('3'), mcq('4'), mcq('5')])
    const r = await run(out, picks(1, 1, 0, 0, 0))
    expect(r.ids[0]).toEqual(['1'])
    expect(r.ids[1]).toEqual(['3', '4', '5'])
    expect(out.rungs[0].needsRetry).toBeUndefined() // nothing was taken from it
    const two: any = lessonOut([mcq('1'), mcq('2')], [mcq('3'), mcq('4')])
    await run(two, picks(1, 0, 0, 0))
    expect(two.rungs[0].needsRetry).toBe(true)
    expect(two.rungs[0].retryNotes).toHaveLength(1)
    expect(two.rungs[1].needsRetry).toBeUndefined()
  })
  it('more than half answered differently: nothing is dropped', async () => {
    expect((await run(lessonOut([mcq('1'), mcq('2'), mcq('3')]), picks(1, 1, 0))).gone).toEqual([])
  })
  it('sends the question, the options and the step text, never a key or a hint; figures and other types are left out, at most 12', async () => {
    const items = [mcq('f', { figure: {} }), { keyId: 'n', type: 'number', prompt: 'NUM' }, ...Array.from({ length: 14 }, (_, i) => mcq(`m${i}`, { afterwards: 'AFTER', referenceAnswer: 'REF' }))]
    const out: any = lessonOut(items)
    out.rungs[0].explanation = 'x'.repeat(5000)
    const r = await run(out, picks())
    expect(r.got.asked).toBe(12)
    expect(r.sent[0]).not.toMatch(/HINT|AFTER|REF|NUM|P f|keyId|correctIndex/)
    expect(r.sent[0]).not.toContain('x'.repeat(3001))
  })
  it('a lesson without choice questions costs no call', async () => {
    expect((await run(lessonOut([{ keyId: 'n', type: 'number' }]), {})).sent).toEqual([])
  })
})

describe('in the lesson', () => {
  const HOST = 'localhost:5173'
  let srv: http.Server, port = 0
  let fake: ReturnType<typeof createFakeAI>
  beforeAll(async () => { srv = http.createServer((q, r) => { void handleApi(q, r, { hosted: true, allowed: [HOST] }) }); await new Promise<void>((ok) => srv.listen(0, '127.0.0.1', ok)); port = (srv.address() as AddressInfo).port })
  afterAll(() => { srv.close() })
  beforeEach(() => {
    fake = createFakeAI()
    vi.stubGlobal('fetch', ((url: any, init: any) => fake.fetch(String(url), init)) as typeof fetch)
    resetModelCache()
    for (const m of ['log', 'error', 'warn'] as const) vi.spyOn(console, m).mockImplementation(() => {})
  })
  afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks() })
  const lesson = (headers: Record<string, string>) => new Promise<{ status: number; json: any }>((ok, no) => {
    const data = JSON.stringify({ title: 'Rhetoric', intent: { stage: 'high' }, concept: { id: 'c1.a', title: 'Irony', oneLine: 'x' }, earlier: [], rungs: [1], alreadyAsked: [] })
    const req = http.request({ port, host: '127.0.0.1', method: 'POST', path: '/concept', headers: { host: HOST, origin: `http://${HOST}`, 'content-type': 'application/json', 'content-length': Buffer.byteLength(data), ...FAKE_HEADERS, ...headers } }, (res) => { let s = ''; res.on('data', (c) => (s += c)); res.on('end', () => ok({ status: res.statusCode ?? 0, json: JSON.parse(s) })) })
    req.on('error', no); req.end(data)
  })
  const ON = { 'x-learnos-blind': '1', 'x-learnos-saver': '0' }
  // three different choice questions; `wrong` marks the first one's key wrong
  const three = (wrong: boolean) => (kind: string, json: any) => {
    if (kind !== 'concept') return json
    json.rungs[0].items = ['What follows when the rate grows in an ironic remark?', 'A speaker praises bad weather: which outcome matches the level?', 'Compare two jokes. Which effect has the wider width?'].map((prompt, i) => ({
      kind: i === 2 ? 'transfer' : 'core', type: 'mcq', skill: ['predict', 'apply', 'compare'][i], prompt, basedOn: 'What it is', hints: ['Think.'], afterwards: 'Because it grows.',
      options: ['a larger effect', 'a smaller effect', 'no effect at all', 'an effect by luck'], correctIndex: wrong && i === 0 ? 1 : 0, optionWhy: ['', 'x', 'y', 'z'],
    }))
    return json
  }
  const checks = () => fake.calls.filter((c) => c.kind === 'blind')

  it('a planted wrong key is dropped; the reply says nothing about the check', async () => {
    fake.tweak = three(true)
    const r = await lesson(ON)
    expect(r.status).toBe(200)
    expect(checks()).toHaveLength(1)
    expect(r.json.rungs[0].items).toHaveLength(2)
    expect(checks()[0].user).not.toMatch(/correctIndex|keyId|hints|afterwards|referenceAnswer|Because a larger/)
    expect(JSON.stringify(r.json)).not.toMatch(/blind|dropped/i)
  })
  it('no call with the switch off, or with saver on', async () => {
    await lesson({ 'x-learnos-saver': '0' })
    await lesson({ 'x-learnos-blind': '1' })
    expect(checks()).toEqual([])
  })
  it('a broken, refused or timed-out check leaves the lesson as it was', async () => {
    for (const bad of ['notjson', '429', 'timeout'] as const) {
      fake.tweak = three(true)
      fake.rule = (c) => (c.kind === 'blind' ? bad : undefined)
      const r = await lesson(ON)
      expect(r.status, bad).toBe(200)
      expect(r.json.rungs[0].items, bad).toHaveLength(3)
    }
  })
})

it('the switch is off until the learner turns it on, and travels as a header', async () => {
  const kept = new Map<string, string>()
  vi.stubGlobal('localStorage', { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => void kept.set(k, v) })
  const { apiHeaders, loadTokenPrefs, saveTokenPrefs } = await import('../src/keys.ts')
  expect(apiHeaders()['x-learnos-blind']).toBe('0')
  saveTokenPrefs({ ...loadTokenPrefs(), blind: true })
  expect(apiHeaders()['x-learnos-blind']).toBe('1')
  vi.unstubAllGlobals()
})
