// Writes the browser may refuse (storage full). The newest one for each key is kept until it is stored: it is tried again, the app shows a notice while one is
// waiting, and a screen opened again reads it from here instead of the older stored text. Pure: no database access.
interface Job { value: unknown; write: () => Promise<unknown> }
const FIRST = 5000, LONGEST = 60_000
const open = new Map<string, Job>() // begun and not yet stored
const failed = new Set<string>()
const listeners = new Set<(waiting: boolean) => void>()
let timer: ReturnType<typeof setTimeout> | undefined
let wait = FIRST
let told = false

const tell = () => { const w = failed.size > 0; if (w !== told) { told = w; listeners.forEach((f) => f(w)) } }
export const onWaiting = (f: (waiting: boolean) => void) => { listeners.add(f); f(told); return () => { listeners.delete(f) } }

const done = (key: string) => { open.delete(key); failed.delete(key); if (!failed.size) { clearTimeout(timer); timer = undefined; wait = FIRST } tell() }
async function run(key: string, job: Job): Promise<boolean> {
  let ok = true
  try { await job.write() } catch { ok = false }
  if (open.get(key) !== job) return ok // a newer text took over meanwhile
  if (ok) done(key)
  else { failed.add(key); tell(); later() }
  return ok
}
function later() {
  if (timer !== undefined) return
  timer = setTimeout(() => { timer = undefined; wait = Math.min(LONGEST, wait * 2); void retryNow() }, wait)
}
export const retryNow = () => Promise.all([...failed].map((k) => run(k, open.get(k)!)))
// Never rejects. False when the write failed and is waiting for another try.
export function keepTrying(key: string, value: unknown, write: () => Promise<unknown>): Promise<boolean> {
  const job = { value, write }
  open.set(key, job)
  return run(key, job)
}
export const unsaved = <T>(key: string) => open.get(key)?.value as T | undefined
// What was deleted must not be written again.
export const dropUnsaved = (which: (key: string) => boolean) => { for (const k of [...open.keys()]) if (which(k)) done(k) }

// Typed text is stored a moment after the last key. When the app reloads the page by itself, that text is stored first: a write that starts while the page closes may be cut off.
// Each screen that waits like this says how to store at once: undefined when nothing waits.
const typing = new Set<() => Promise<unknown> | undefined>()
export const beforeReload = (store: () => Promise<unknown> | undefined) => { typing.add(store); return () => { typing.delete(store) } }
export function storeThen(reload: () => void): void {
  const work = [...typing].map((f) => f()).filter(Boolean)
  if (!work.length) return reload()
  void Promise.race([Promise.allSettled(work), new Promise((ok) => setTimeout(ok, 3000))]).then(() => storeThen(reload)) // once more: typed meanwhile
}
