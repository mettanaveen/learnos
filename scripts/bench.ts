// npm run bench: how does the grader of short answers do on answers with a known mark?
// Without options it asks the fake AI: no network, no key. With --real it asks the app that is already running on this computer, so the key stays
// where it is: this script never reads, takes or prints one.
import fs from 'node:fs'
import http from 'node:http'
import os from 'node:os'
import path from 'node:path'
import readline from 'node:readline/promises'
import type { AddressInfo } from 'node:net'

export type Mark = 'correct' | 'partly' | 'incorrect'
export interface Row { id: string; subject: string; question: string; reference: string; answer: string; mark: Mark; tag: string; why: string }
export interface AnswerSet { checkedBy: string | null; rows: Row[] }
export interface Result { row: Row; got: Mark | null } // null: no answer
export interface Reply { status: number; json: any; retryAfter?: number }
export type Send = (path: string, body?: object) => Promise<Reply>
const MARKS: Mark[] = ['correct', 'partly', 'incorrect']

export const loadSet = (): AnswerSet => JSON.parse(fs.readFileSync(new URL('./reference/answers.json', import.meta.url), 'utf8'))

// 95% Wilson range for k of n.
export function wilson(k: number, n: number): [number, number] {
  if (!n) return [0, 1]
  const z = 1.96, p = k / n, d = 1 + z * z / n
  const mid = (p + z * z / (2 * n)) / d, half = (z / d) * Math.sqrt(p * (1 - p) / n + z * z / (4 * n * n))
  return [Math.max(0, mid - half), Math.min(1, mid + half)]
}

// One call at a time. A rate limit is waited out as told (a minute when nothing is said), at most three times.
export async function grade(rows: Row[], send: Send, wait: (ms: number) => Promise<unknown> = (ms) => new Promise((ok) => setTimeout(ok, ms))): Promise<Result[]> {
  const out: Result[] = []
  for (const row of rows) {
    let reply: Reply | null = null
    for (let tries = 0; tries <= 3; tries++) {
      reply = await send('/check', { question: row.question, referenceAnswer: row.reference, learnerAnswer: row.answer }).catch(() => null)
      if (reply?.status !== 429 || tries === 3) break
      await wait(1000 * (reply.retryAfter || 60))
    }
    const v = reply?.status === 200 ? reply.json?.verdict : undefined
    out.push({ row, got: MARKS.includes(v) ? v : null })
  }
  return out
}

const cell = (s: string) => s.replace(/\|/g, '/')
function count(results: Result[], mark: Mark, bad: (got: Mark) => boolean): string {
  const mine = results.filter((r) => r.row.mark === mark && r.got), k = mine.filter((r) => bad(r.got!)).length
  if (!mine.length) return 'no cases'
  const [a, b] = wilson(k, mine.length)
  return `${k} of ${mine.length} (95% range ${Math.round(a * 100)}% to ${Math.round(b * 100)}%)`
}
export function report(set: AnswerSet, results: Result[], meta: { model: string; promptVersion: string; date: string }): string {
  const tags = [...new Set(results.map((r) => r.row.tag))].sort()
  const none = results.filter((r) => !r.got)
  const n = (mark: Mark, got: Mark) => results.filter((r) => r.row.mark === mark && r.got === got).length
  return [
    `# Grader check, ${meta.date}`, '',
    `Model: ${meta.model}. Prompt version: ${meta.promptVersion}. Cases: ${results.length}. This is a small set: read the ranges, not only the counts.`,
    ...(set.checkedBy ? [`Marks checked by: ${set.checkedBy}.`] : ['**Marks not checked by a person.** An AI wrote them.']), '',
    '| marked as \\ graded as | ' + MARKS.join(' | ') + ' |', '|---|---|---|---|',
    ...MARKS.map((m) => `| ${m} | ${MARKS.map((g) => n(m, g)).join(' | ')} |`), '',
    `Right answers marked wrong or partly: ${count(results, 'correct', (g) => g !== 'correct')}`,
    `Wrong answers let through as correct: ${count(results, 'incorrect', (g) => g === 'correct')}`, '',
    '| kind of answer | right answers marked wrong or partly | wrong answers let through |', '|---|---|---|',
    ...tags.map((t) => { const of = results.filter((r) => r.row.tag === t); return `| ${cell(t)} | ${count(of, 'correct', (g) => g !== 'correct')} | ${count(of, 'incorrect', (g) => g === 'correct')} |` }), '',
    `No answer: ${none.length}${none.length ? ` (${none.map((r) => r.row.id).join(', ')})` : ''}`, '',
  ].join('\n')
}

// ---- where the answers come from ----
async function fakeApp(): Promise<{ send: Send; model: string; close: () => void }> {
  process.env.LEARNOS_IP_RATE = '100000'
  process.env.LEARNOS_USER_CAP = '100000'
  process.env.LEARNOS_KEYS_FILE = path.join(os.tmpdir(), 'learnos-bench-keys.json') // never the owner's key file
  const { handleApi } = await import('../server/api.ts')
  const { createFakeAI, FAKE_HEADERS, FAKE_MODEL } = await import('../server/fakeai.ts')
  const real = globalThis.fetch
  globalThis.fetch = createFakeAI().fetch // every call the server makes outwards goes to the fake
  const srv = http.createServer((q, r) => { void handleApi(q, r, { hosted: true, allowed: ['bench.local'] }) })
  await new Promise<void>((ok) => srv.listen(0, '127.0.0.1', ok))
  const port = (srv.address() as AddressInfo).port
  const send: Send = (p, body) => new Promise((ok, no) => {
    const text = body ? JSON.stringify(body) : ''
    const req = http.request({ port, host: '127.0.0.1', method: body ? 'POST' : 'GET', path: p, headers: { host: 'bench.local', origin: 'http://bench.local', 'content-type': 'application/json', 'content-length': Buffer.byteLength(text), ...FAKE_HEADERS } }, (r) => {
      let t = ''
      r.on('data', (c) => (t += c)); r.on('end', () => ok({ status: r.statusCode ?? 0, json: JSON.parse(t) }))
    })
    req.on('error', no); req.end(text)
  })
  return { send, model: FAKE_MODEL, close: () => { globalThis.fetch = real; srv.close() } }
}
function runningApp(port: number): Send {
  const at = `http://127.0.0.1:${port}`
  return async (p, body) => {
    const r = await fetch(`${at}/api${p}`, body ? { method: 'POST', headers: { origin: at, 'content-type': 'application/json' }, body: JSON.stringify(body) } : {})
    return { status: r.status, json: await r.json(), retryAfter: Number(r.headers.get('retry-after')) || undefined }
  }
}

export interface Options { real?: boolean; port?: number; env?: Record<string, string | undefined>; ask?: (q: string) => Promise<string>; date?: string; say?: (s: string) => void; set?: AnswerSet }
export async function bench(o: Options = {}): Promise<{ text: string; model: string } | null> {
  const set = o.set ?? loadSet(), say = o.say ?? console.log
  if (o.real && (o.env ?? process.env).CI) throw new Error('The real run uses the owner’s AI key and quota. It does not run in CI.')
  const app = o.real ? { send: runningApp(o.port ?? 8787), model: '', close: () => {} } : await fakeApp()
  try {
    const status = (await app.send('/status').catch(() => null))?.json
    if (o.real) {
      if (!status?.configured) throw new Error(`No running app with a key at http://127.0.0.1:${o.port ?? 8787}. Start the app first (npm start), or give --port=N.`)
      say(`This makes ${set.rows.length} short AI calls with the key saved in your app.`)
      if ((await (o.ask ?? prompt)('Type yes to go on: ')).trim().toLowerCase() !== 'yes') return null
    }
    const results = await grade(set.rows, app.send)
    const model = String((o.real ? status.model ?? status.provider : app.model) || 'unknown')
    return { text: report(set, results, { model, promptVersion: String(status?.promptVersion ?? 'unknown'), date: o.date ?? new Date().toISOString().slice(0, 10) }), model }
  } finally {
    app.close()
  }
}
async function prompt(q: string): Promise<string> {
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout })
  try { return await rl.question(q) } finally { rl.close() }
}

if (import.meta.main ?? process.argv[1]?.endsWith('bench.ts')) {
  const real = process.argv.includes('--real'), port = Number(process.argv.find((a) => a.startsWith('--port='))?.slice(7)) || undefined
  const date = new Date().toISOString().slice(0, 10)
  try {
    const got = await bench({ real, port, date })
    if (!got) console.log('Nothing was sent.')
    else {
      console.log(got.text)
      fs.mkdirSync('docs/bench', { recursive: true })
      const file = `docs/bench/${date}-${got.model.replace(/[^a-z0-9.-]+/gi, '-')}.md`
      fs.writeFileSync(file, got.text)
      console.log(`Written to ${file}`)
    }
  } catch (e: any) {
    console.error(e.message)
    process.exitCode = 1
  }
}
