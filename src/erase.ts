// "Erase all my data": the copy on the computer first (its answer decides whether anything is erased at all), then both databases and every setting in this browser.
// Other open tabs are told before it starts: they stop saving and let go of the databases, and load again when it is over. Never reports success when a part is left.
import { HOSTED } from './keys.ts'
import { db } from './db.ts'
import { haltSaving, resumeSaving } from './localdata.ts'
import { dropUnsaved } from './saving.ts'
import { eraseDocs, pauseDocs } from './engine/docstore.ts'

let tabs: BroadcastChannel | undefined // one for this tab: it hears the other tabs, not itself
const channel = () => (tabs ??= typeof BroadcastChannel === 'undefined' ? undefined : new BroadcastChannel('learnos-erase'))
const clearSettings = () => { for (const s of [localStorage, sessionStorage]) for (const k of Object.keys(s)) if (k.startsWith('learnos.')) s.removeItem(k) }
const within = <T>(ms: number, p: PromiseLike<T>) => Promise.race([p, new Promise<never>((_ok, no) => setTimeout(() => no(new Error('no answer')), ms))])
// A closing page still notes its place, so the settings are cleared once more after that.
const startAgain = (erased: boolean) => { if (erased) window.addEventListener('pagehide', () => { try { clearSettings() } catch { /* told before the reload */ } }); location.reload() }

export function followErase(): () => void {
  const c = channel()
  if (!c) return () => {}
  let t: ReturnType<typeof setTimeout> | undefined
  c.onmessage = ({ data }) => {
    if (data === 'erased' || data === 'left') return startAgain(data === 'erased')
    clearTimeout(t)
    if (data === 'kept') { db.open().catch(() => {}); pauseDocs(false); return resumeSaving() }
    void haltSaving()
    db.close()
    pauseDocs(true)
    t = setTimeout(() => startAgain(false), 60_000) // the other tab was closed halfway
  }
  return () => { clearTimeout(t); c.onmessage = null }
}

// Throws when nothing, or not everything, was erased; the text is for the learner. `onlyHere`: the copy on the computer was already erased from another device.
export async function wipeEverything({ onlyHere = false } = {}): Promise<void> {
  const tell = (how: 'start' | 'kept' | 'left' | 'erased') => channel()?.postMessage(how)
  tell('start')
  try { await within(5000, haltSaving()) } catch { /* a save on its way is refused by the computer once the copy is erased */ }
  if (!HOSTED && !onlyHere) {
    const r = await fetch('/api/dataerase', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ confirm: 'erase' }) }).catch(() => null)
    const j = r && !r.ok ? await r.json().catch(() => null) : null
    if (j?.code === 'ERASE_FAILED') { tell('left'); throw new Error(`Not everything was erased. ${j.error} Close other programs that use this folder, then try again.`) }
    if (!r?.ok && r?.status !== 404) { tell('kept'); resumeSaving(); throw new Error('Nothing was erased, because the copy on your computer could not be reached. Check that learnos is running there, then try again.') } // 404: a server that keeps no copy
  }
  dropUnsaved(() => true)
  const left: string[] = []
  for (const [what, gone] of [['your courses and progress', () => within(8000, db.delete())], ['the text of your files', () => within(8000, eraseDocs())], ['your settings', async () => clearSettings()]] as const) try { await gone() } catch { left.push(what) }
  tell(left.length ? 'left' : 'erased')
  if (left.length) throw new Error(`Not everything was erased. Still in this browser: ${left.join(', ')}. Close all other learnos tabs, then try again.`)
  startAgain(true)
}
