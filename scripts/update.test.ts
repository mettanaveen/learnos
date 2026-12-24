// Updating an installed copy: the real installer of this system, with an old folder and a small download from a local server.
// Runs on Linux in the normal tests and on Windows in the CI job "windows-installer".
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { spawn } from 'node:child_process'
import fs from 'node:fs'
import http from 'node:http'
import type { AddressInfo } from 'node:net'
import os from 'node:os'
import path from 'node:path'
import zlib from 'node:zlib'
// @ts-expect-error plain JS on purpose: the installer runs it before anything is installed
import { isKept, update } from './update.mjs'

const repo = path.resolve(import.meta.dirname, '..')
const win = process.platform === 'win32'
const INSTALLER = win ? 'get-learnos-windows.bat' : 'get-learnos.sh'

let home: string, dest: string, servers: http.Server[]
beforeEach(() => {
  // a space, a bracket and an apostrophe, as in real user names
  home = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'learnos-up-')), "Ann O'Neil (work)")
  dest = path.join(home, 'learnos')
  servers = []
  fs.mkdirSync(path.join(home, 'tmp'), { recursive: true })
})
afterEach(() => {
  for (const s of servers) { s.closeAllConnections(); s.close() }
  fs.rmSync(path.dirname(home), { recursive: true, force: true, maxRetries: 5, retryDelay: 200 })
})

type Tree = Record<string, string | Buffer>
const write = (dir: string, t: Tree) => { for (const [f, b] of Object.entries(t)) { fs.mkdirSync(path.dirname(path.join(dir, f)), { recursive: true }); fs.writeFileSync(path.join(dir, f), b) } }
const read = (dir: string, prefix = ''): Record<string, string> => Object.assign({}, ...fs.readdirSync(path.join(dir, prefix), { withFileTypes: true }).map((e) => {
  const f = prefix ? `${prefix}/${e.name}` : e.name
  return e.isDirectory() ? read(dir, f) : { [f]: fs.readFileSync(path.join(dir, f), 'hex') }
}))
const text = (f: string) => fs.readFileSync(path.join(dest, f), 'utf8')
const real = (f: string) => fs.readFileSync(path.join(repo, f))

// The launchers only say which version started; the installer and the update script are the real ones.
const program = (v: string): Tree => ({
  'package.json': JSON.stringify({ version: v }),
  'package-lock.json': v,
  'start-windows.bat': `@echo off\r\necho STARTED ${v}\r\n`,
  'start-mac-linux.sh': `echo STARTED ${v}\n`,
  'start-mac.command': v,
  'server/main.ts': v,
  'src/App.tsx': v,
  '.env.example': v,
})
const newest = (): Tree => ({ ...program('2.0.0'), 'src/new/File.tsx': '2.0.0', [INSTALLER]: real(INSTALLER), 'scripts/update.mjs': real('scripts/update.mjs') })
const own: Tree = {
  'data/learnos-data.json': Buffer.from([0, 255, 13, 10, 1]),
  'data/backups/learnos-data-1.json': '{"courses":1}\r\n',
  '.env.local': 'GEMINI_API_KEY=mine\n',
  '.learnos-keys.json': '{"sealed":true}',
  '.learnos-keys.json.bak': 'backup',
  'node_modules/express/package.json': '{}',
  'my own notes.txt': 'mine',
}
const installOld = () => write(dest, { ...program('1.0.0'), 'src/Gone.tsx': '1.0.0', 'dist/index.html': '1.0.0', ...own })
const expectOwnKept = () => { const now = read(dest); for (const [f, b] of Object.entries(own)) expect(now[f], f).toBe(Buffer.from(b as string).toString('hex')) }

// A ZIP as GitHub sends it: everything inside one folder, stored without compression.
function zip(t: Tree) {
  const parts: Buffer[] = [], dir: Buffer[] = []
  let at = 0
  for (const [f, b] of Object.entries(t)) {
    const name = Buffer.from(`learnos-main/${f}`), body = Buffer.from(b as string), h = Buffer.alloc(26)
    h.writeUInt16LE(20, 0); h.writeUInt16LE(0x5a21, 8) // a day in 2025: older than anything built here
    h.writeUInt32LE(zlib.crc32(body), 10); h.writeUInt32LE(body.length, 14); h.writeUInt32LE(body.length, 18); h.writeUInt16LE(name.length, 22)
    const local = Buffer.concat([Buffer.from('PK\x03\x04'), h, name, body])
    const tail = Buffer.alloc(14); tail.writeUInt32LE(at, 10)
    dir.push(Buffer.concat([Buffer.from('PK\x01\x02'), Buffer.from([20, 0]), h, tail, name]))
    parts.push(local); at += local.length
  }
  const d = Buffer.concat(dir), end = Buffer.alloc(22)
  end.write('PK\x05\x06', 'latin1'); end.writeUInt16LE(dir.length, 8); end.writeUInt16LE(dir.length, 10); end.writeUInt32LE(d.length, 12); end.writeUInt32LE(at, 16)
  return Buffer.concat([...parts, d, end])
}
async function serve(body: Buffer | null, host: (h: string) => boolean = () => true) {
  const s = http.createServer((q, r) => { if (!host(q.headers.host ?? '')) { r.statusCode = 308; r.end() } else if (body) r.end(body); else { r.statusCode = 503; r.end() } })
  servers.push(s)
  await new Promise<void>((ok) => s.listen(0, '127.0.0.1', ok))
  return (s.address() as AddressInfo).port
}
// Like server/main.ts: the page only under the name localhost, a redirect under 127.0.0.1.
const openApp = () => serve(Buffer.from('<title>learnos</title>'), (host) => host.startsWith('localhost:'))
async function run(answer: string, download: Buffer | null, opts: { port?: number; file?: string } = {}) {
  const url = `http://127.0.0.1:${await serve(download)}/main.zip`
  const file = opts.file ?? path.join(repo, INSTALLER)
  const tmp = path.join(home, 'tmp')
  const env = { ...process.env, HOME: home, USERPROFILE: home, TMPDIR: tmp, TEMP: tmp, TMP: tmp, LEARNOS_ZIP: url, PORT: String(opts.port ?? 1), NO_PROXY: '127.0.0.1', no_proxy: '127.0.0.1' }
  const p = win ? spawn('cmd.exe', ['/d', '/s', '/c', `""${file}""`], { env, windowsVerbatimArguments: true }) : spawn('sh', [file], { env })
  let out = ''
  p.stdout.on('data', (c) => { out += c }); p.stderr.on('data', (c) => { out += c })
  p.stdin.on('error', () => {}); p.stdin.end(answer)
  const code = await new Promise<number | null>((ok) => p.on('close', ok))
  return { out, code }
}

describe('the installer', { timeout: 60_000 }, () => {
  it('installs into an empty home folder', async () => {
    const r = await run('', zip(newest()))
    expect(r.out).toContain('STARTED 2.0.0')
    expect(text('src/App.tsx')).toBe('2.0.0')
  })

  it('run again: updates the program and leaves the learner\'s own files byte for byte', async () => {
    installOld()
    const r = await run('y\n', zip(newest()))
    expect(r.out).toContain('STARTED 2.0.0')
    expect(r.out).toContain('learnos is updated')
    expect(JSON.parse(text('package.json')).version).toBe('2.0.0')
    expect(text('src/new/File.tsx')).toBe('2.0.0')
    expect(fs.existsSync(path.join(dest, 'src/Gone.tsx'))).toBe(false)
    expect(fs.existsSync(path.join(dest, 'dist'))).toBe(false) // so the next start builds the new version
    expect(text('previous-version/src/Gone.tsx')).toBe('1.0.0')
    expect(fs.readdirSync(path.join(home, 'tmp'))).toEqual([])
    expectOwnKept()
  })

  it.each(['n\n', '\n', ''])('answer %j: starts the version that is there and changes nothing', async (answer) => {
    installOld()
    const before = read(dest)
    const r = await run(answer, zip(newest()))
    expect(r.out).toContain('STARTED 1.0.0')
    expect(read(dest)).toEqual(before)
  })

  it('a failed download starts the version that is there', async () => {
    installOld()
    const before = read(dest)
    const r = await run('y\n', null)
    expect(r.out).toContain('not updated')
    expect(r.out).toContain('STARTED 1.0.0')
    expect(read(dest)).toEqual(before)
  })

  it('does not change the files of a learnos that is open', async () => {
    installOld()
    const before = read(dest)
    const r = await run('y\n', zip(newest()), { port: await openApp() })
    expect(r.out).toContain('Close its window')
    expect(read(dest)).toEqual(before)
  })

  it('works when it is started from inside the folder it replaces', async () => {
    // much longer than the new one, so a shell that reads on in the file would show it
    installOld()
    write(dest, { [INSTALLER]: Buffer.concat([real(INSTALLER), Buffer.from(win ? '\r\nrem x'.repeat(500) : '\n# x'.repeat(500))]) })
    const r = await run('y\n', zip(newest()), { file: path.join(dest, INSTALLER) })
    expect(r.out.match(/STARTED/g)).toHaveLength(1)
    expect(r.out).toContain('STARTED 2.0.0')
    expect(r.code).toBe(0)
  })

  it('leaves a copy made with git alone', async () => {
    installOld()
    write(dest, { '.git/HEAD': 'x' })
    const before = read(dest)
    const r = await run('y\n', zip(newest()))
    expect(r.out).toContain('git pull')
    expect(r.out).toContain('STARTED 1.0.0')
    expect(read(dest)).toEqual(before)
  })

  it('finishes an update that was cut off, without asking', async () => {
    installOld()
    fs.mkdirSync(path.join(dest, '.learnos-updating'))
    fs.renameSync(path.join(dest, 'src'), path.join(dest, '.learnos-updating', 'src'))
    const r = await run('', zip(newest()))
    expect(r.out).toContain('STARTED 2.0.0')
    expect(fs.existsSync(path.join(dest, '.learnos-updating'))).toBe(false)
    expect(text('previous-version/src/Gone.tsx')).toBe('1.0.0')
    expectOwnKept()
  })
})

describe('update', () => {
  const from = () => path.join(home, 'new')
  const counted = (failAt: number) => {
    let n = 0
    return (a: string, b: string) => { if (++n === failAt) throw new Error('disk full'); fs.renameSync(a, b) }
  }
  it('puts the old version back, wherever it fails', () => {
    write(from(), newest())
    let failed = 0
    for (let at = 1; ; at++) {
      fs.rmSync(dest, { recursive: true, force: true })
      installOld()
      const before = read(dest)
      try { update(from(), dest, { move: counted(at) }) } catch {
        failed++
        const now = read(dest)
        for (const [f, b] of Object.entries(before)) expect(now[f], `${f}, failed at move ${at}`).toBe(b)
        continue
      }
      break
    }
    expect(failed).toBeGreaterThan(10)
    expect(text('package.json')).toContain('2.0.0')
  })
  it('never replaces own files, even when a download contains them', () => {
    installOld()
    write(from(), { ...newest(), 'data/learnos-data.json': 'bad', '.env.local': 'bad', '.learnos-keys.json': 'bad', 'node_modules/express/package.json': 'bad' })
    update(from(), dest)
    expectOwnKept()
    expect(text('.env.example')).toBe('2.0.0')
  })
  it('refuses a download that is not complete', () => {
    installOld()
    const before = read(dest)
    write(from(), { 'package.json': '{}' })
    expect(() => update(from(), dest)).toThrow('not complete')
    expect(read(dest)).toEqual(before)
  })
  it('two updates in a row keep only the last version', () => {
    installOld()
    write(from(), newest())
    update(from(), dest); update(from(), dest)
    expect(text('previous-version/package.json')).toContain('2.0.0')
    expectOwnKept()
  })
  it('knows every private file that git ignores', () => {
    for (const n of ['data', 'Data', '.env', '.env.local', '.env.production.local', '.learnos-keys.json', '.learnos-keys.json.bak', 'node_modules', '.desktop-shortcut-made']) expect(isKept(n), n).toBe(true)
    for (const n of ['src', 'server', '.env.example', 'package.json', 'scripts']) expect(isKept(n), n).toBe(false)
  })
})

it('the Windows files have Windows line ends', () => {
  for (const f of ['get-learnos-windows.bat', 'start-windows.bat']) expect(real(f).toString('latin1').replaceAll('\r\n', '')).not.toMatch(/[\r\n]/)
})
