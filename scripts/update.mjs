// Replaces the program files of an installed learnos with a newly downloaded copy.
// The installers run it from the new copy: node <new>/scripts/update.mjs <new> <installed>
// It only touches names that the new copy brings, plus the built app (dist). Learning data, keys, settings and every
// file it does not know stay as they are. If a step fails, or the last run was cut off, the old files are put back.
import fs from 'node:fs'
import http from 'node:http'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

// The learner's own files, and what the launcher makes on this computer. Never replaced, even if a download contains them.
export const isKept = (name) => {
  const n = name.toLowerCase()
  if (n === '.env.example') return false
  return n === 'data' || n === 'node_modules' || n === '.git' || n === '.desktop-shortcut-made' || n === PREVIOUS || n.startsWith('.env') || n.startsWith('.learnos')
}

const INCOMING = '.learnos-update-new' // the new files, copied next to the old ones first, so that a full disk stops us before anything changed
const SWAPPING = '.learnos-updating' // the old files during the swap. If it exists at the start, the last update was cut off
const PREVIOUS = 'previous-version' // the old files afterwards, kept until the next update

const nap = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms)
// a virus scanner on Windows can hold a file for a moment
const move = (from, to) => {
  for (let i = 0; ; i++) {
    try { return fs.renameSync(from, to) } catch (e) {
      if (i >= 9 || !['EPERM', 'EACCES', 'EBUSY'].includes(e.code)) throw e
      nap(200)
    }
  }
}
const remove = (p) => fs.rmSync(p, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 })

function putBack(dest) {
  const old = path.join(dest, SWAPPING)
  if (!fs.existsSync(old)) return false
  for (const name of fs.readdirSync(old)) {
    if (name.endsWith('.part')) continue // a copy that was cut off: the original was not touched yet
    const target = path.join(dest, name)
    if (fs.statSync(path.join(old, name)).isDirectory()) remove(target)
    move(path.join(old, name), target)
  }
  remove(old)
  return true
}

export function update(from, dest, { move: mv = move } = {}) {
  for (const p of ['package.json', 'start-windows.bat', 'start-mac-linux.sh', 'server/main.ts', 'src']) {
    if (!fs.existsSync(path.join(from, p))) throw new Error('The download is not complete.')
  }
  putBack(dest)
  const incoming = path.join(dest, INCOMING)
  const old = path.join(dest, SWAPPING)
  remove(incoming)
  try {
    const names = fs.readdirSync(from).filter((n) => !isKept(n))
    fs.mkdirSync(incoming)
    for (const n of names) fs.cpSync(path.join(from, n), path.join(incoming, n), { recursive: true })
    fs.mkdirSync(old)
    // Without dist the next start builds the app again. The dates inside a ZIP cannot be trusted for that.
    if (fs.existsSync(path.join(dest, 'dist'))) mv(path.join(dest, 'dist'), path.join(old, 'dist'))
    for (const n of names) {
      const target = path.join(dest, n)
      if (fs.existsSync(target)) {
        if (fs.statSync(target).isDirectory()) mv(target, path.join(old, n))
        else { // a file is there at every moment, so the launcher can always be found
          fs.copyFileSync(target, path.join(old, n + '.part'))
          mv(path.join(old, n + '.part'), path.join(old, n))
        }
      }
      mv(path.join(incoming, n), target)
    }
    for (const n of ['start-mac-linux.sh', 'start-mac.command']) if (fs.existsSync(path.join(dest, n))) fs.chmodSync(path.join(dest, n), 0o755)
    remove(path.join(dest, PREVIOUS))
    mv(old, path.join(dest, PREVIOUS))
  } catch (e) {
    putBack(dest)
    throw e
  } finally {
    try { remove(incoming) } catch { /* left over, and removed by the next update */ }
  }
}

// Is this learnos open right now? Then its files must not change under it.
export function isRunning(dest) {
  let port = process.env.PORT
  try { port ||= /^\s*PORT\s*=\s*["']?(\d+)/m.exec(fs.readFileSync(path.join(dest, '.env.local'), 'utf8'))?.[1] } catch { /* no settings file */ }
  port = Number(port) || 8787
  return new Promise((resolve) => {
    // by the name localhost: server/main.ts answers 127.0.0.1 with a redirect
    const req = http.get({ host: '127.0.0.1', port, path: '/', headers: { host: `localhost:${port}` }, timeout: 3000 }, (res) => {
      let body = ''
      res.setEncoding('utf8')
      res.on('data', (c) => { if (body.length < 20_000) body += c })
      res.on('end', () => resolve(/learnos/i.test(body)))
      res.on('error', () => resolve(false))
    })
    req.on('timeout', () => req.destroy())
    req.on('error', () => resolve(false))
  })
}

if (process.argv[1] && fs.realpathSync(process.argv[1]) === fs.realpathSync(fileURLToPath(import.meta.url))) {
  const [from, dest] = process.argv.slice(2).map((p) => path.resolve(p))
  if (await isRunning(dest)) {
    console.error('learnos is open, so it was not updated. Close its window, then run this file again.')
    process.exitCode = 1
  } else {
    try {
      update(from, dest)
      console.log('learnos is updated. Your courses, notes and keys were not changed.')
    } catch (e) {
      console.error(`The update did not work: ${e.message}\nYour courses, notes and keys were not changed. The version you had is still there.`)
      process.exitCode = 1
    }
  }
}
