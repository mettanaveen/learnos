// A theory-only topic: the writer may leave every requested step after Explain out. That is an answer, not a failure.
import http from 'node:http'
import type { AddressInfo } from 'node:net'
import { afterAll, afterEach, beforeAll, beforeEach, expect, it, vi } from 'vitest'
process.env.LEARNOS_IP_RATE = '100000'
process.env.LEARNOS_USER_CAP = '100000'
const { handleApi, resetModelCache } = await import('./api.ts')
const { createFakeAI, FAKE_HEADERS } = await import('./fakeai.ts')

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
const api = (path: string, body: unknown) => new Promise<{ status: number; json: any }>((ok, no) => {
  const data = JSON.stringify(body)
  const req = http.request({ port, host: '127.0.0.1', method: 'POST', path, headers: { host: HOST, origin: `http://${HOST}`, 'content-type': 'application/json', 'content-length': Buffer.byteLength(data), ...FAKE_HEADERS } }, (res) => { let s = ''; res.on('data', (c) => (s += c)); res.on('end', () => ok({ status: res.statusCode ?? 0, json: s ? JSON.parse(s) : {} })) })
  req.on('error', no); req.end(data)
})
const lesson = (rungs: number[]) => api('/concept', { title: 'Rhetoric', intent: { stage: 'high' }, concept: { id: 'c1.a', title: 'Irony', oneLine: 'Saying the opposite.' }, earlier: [], rungs, alreadyAsked: [] })

it('no numbers or formulas to teach: an empty list comes back after one call', async () => {
  fake.tweak = (kind, json) => (kind === 'concept' ? { ...json, rungs: [] } : json)
  const r = await lesson([3, 4])
  expect(r.status).toBe(200)
  expect(r.json.rungs).toEqual([])
  expect(fake.calls).toHaveLength(1)
})
it('the first three steps always exist: an empty list is still an error', async () => {
  fake.tweak = (kind, json) => (kind === 'concept' ? { ...json, rungs: [] } : json)
  for (const rungs of [[0], [1, 2], [2, 3]]) expect((await lesson(rungs)).status).toBe(502)
})
it('a deeper step that came back broken is an error, not left out', async () => {
  fake.tweak = (kind, json) => (kind === 'concept' ? { ...json, rungs: [{ rung: 3 }] } : json)
  expect((await lesson([3, 4])).status).toBe(502)
})
