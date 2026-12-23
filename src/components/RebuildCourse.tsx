import { useEffect, useRef, useState } from 'react'
import type { ConceptPack, Course } from '../types.ts'
import { listPacks } from '../db.ts'

// Errors that every further lesson would meet too: a passing limit, then those whose own message says what to do.
const LIMIT = new Set(['RATE', 'RATE_LIMIT', 'RETRY'])
const STOP = new Set(['QUOTA', 'KEY_REFUSED', 'NO_CREDIT', 'DAILY_CAP', 'TOKEN_LIMIT', 'COST_CAP', 'NO_KEY', 'NO_MODEL', 'OFFLINE', 'UNREACHABLE'])

// Before p24 the app could overwrite a right worked answer with a wrong one; the original text is gone, so only a refresh repairs it.
const oldWorked = (p: ConceptPack) => !(Number(/^p(\d+)$/.exec(p.meta?.promptVersion ?? '')?.[1]) >= 24) && p.rungs?.some((r) => r.worked?.some((w) => w.calc))

// Rebuilds every opened lesson of a course, one at a time, through the single-lesson rebuild (which restores the old lesson on failure).
export default function RebuildCourse({ course, rebuildOne, repair }: { course: Course; rebuildOne: (conceptId: string) => Promise<void>; repair?: (keep: Set<string>) => Promise<void> }) {
  const [n, setN] = useState<number | null>(null)
  const [old, setOld] = useState(0)
  const [asking, setAsking] = useState(false)
  const [running, setRunning] = useState(false)
  const [status, setStatus] = useState('')
  const [failed, setFailed] = useState<string[]>([])
  const stop = useRef(false)
  const alive = useRef(true)
  useEffect(() => { alive.current = true; return () => { alive.current = false; stop.current = true } }, [])
  const withPack = async () => { const packs = new Map((await listPacks().catch(() => [])).map((p) => [p.id, p])); const list = course.concepts.filter((k) => packs.has(k.id)); if (alive.current) setOld(list.filter((k) => oldWorked(packs.get(k.id)!)).length); return list }
  useEffect(() => { withPack().then((l) => alive.current && setN(l.length)) }, [course.id, running]) // eslint-disable-line react-hooks/exhaustive-deps
  const say = (s: string) => { if (alive.current) setStatus(s) }

  async function run() {
    setAsking(false)
    const list = await withPack()
    await repair?.(new Set(list.map((k) => k.id))).catch(() => {}) // the plan itself is tidied here and only here: no open concepts, no context lines
    stop.current = false
    setRunning(true)
    setFailed([])
    const bad: string[] = []
    let done = 0
    let i = 0
    let end = ''
    for (const k of list) {
      if (stop.current) { end = `Stopped after ${i} of ${list.length}.`; break }
      say(`Rebuilding ${i + 1} of ${list.length}: ${k.title}`)
      try { await rebuildOne(k.id); done++ } catch (e: any) {
        bad.push(k.title)
        if (LIMIT.has(e?.code)) { end = `Your AI key hit its limit. Try again later; ${done} of ${list.length} done.`; break }
        if (STOP.has(e?.code)) { end = `${e.message} ${done} of ${list.length} done.`; break }
      }
      i++
    }
    if (!end && stop.current) end = `Stopped after ${i} of ${list.length}.`
    if (alive.current) { setFailed(bad); setRunning(false) }
    say(end || `Rebuilt ${done} of ${list.length}. ${bad.length} failed.`)
  }

  return (
    <>
      <button className="link" disabled={running || !n} title={n ? undefined : 'Open a lesson first'} onClick={() => setAsking(true)}>Refresh opened lessons{n ? ` (${n})` : ''}</button>
      {old > 0 && !running && !asking && <span className="small" role="note"> {old} opened lesson{old === 1 ? '' : 's'} may show a wrong worked answer from an older version. Refresh to fix {old === 1 ? 'it' : 'them'}.</span>}
      {asking && n ? (
        <form className="inputrow confirmdel" role="group" aria-label="Refresh opened lessons" onSubmit={(e) => { e.preventDefault(); void run() }} onKeyDown={(e) => { if (e.key === 'Escape') setAsking(false) }}>
          <p className="small">This rebuilds the {n} lesson{n === 1 ? '' : 's'} you have already opened, using your AI key. Lessons you have not opened are untouched and will be written new when you open them. Your progress, answers and the old versions stay (the old lesson is kept under Versions). It uses roughly {n} lesson request{n === 1 ? '' : 's'} of your key’s quota and may take a while. You can stop at any time.</p>
          <button type="submit" autoFocus>Refresh {n} lesson{n === 1 ? '' : 's'}</button>
          <button type="button" onClick={() => setAsking(false)}>Cancel</button>
        </form>
      ) : null}
      <span className="small" role="status" aria-live="polite">{status}</span>
      {running && <button type="button" className="link" onClick={() => { stop.current = true }}>Stop</button>}
      {failed.length > 0 && !running && <span className="small muted"> Failed: {failed.join(', ')}</span>}
    </>
  )
}
