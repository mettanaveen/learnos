import { useState } from 'react'
import type { Course } from '../types.ts'
import { compareCourse } from '../api.ts'
import type { Comparison, Missing } from '../api.ts'

const CAP = 8000 // the server reads this much of an outline

// Paste another course outline or syllabus, or load it from a file (read in the browser; only the text in the box is sent). See what is already covered and what is missing, then add the missing topics where they fit.
export default function CompareCourse({ course, onAdd, initialText = '' }: { course: Course; onAdd: (picks: Missing[]) => Promise<void>; initialText?: string }) {
  const [text, setText] = useState(initialText)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const [res, setRes] = useState<Comparison | null>(null)
  const [pick, setPick] = useState<Set<string>>(new Set())
  const [done, setDone] = useState('')
  const [reading, setReading] = useState(false)
  const [note, setNote] = useState('')
  const title = (id: string) => course.concepts.find((c) => c.id === id)?.title ?? ''
  async function load(f: File) {
    setErr(''); setNote(''); setDone('')
    const ext = /\.(txt|md|pdf|pptx)$/i.exec(f.name)?.[1].toLowerCase()
    if (!ext) return setErr('Use a .txt, .md, .pdf or .pptx file, or paste the text.')
    setReading(true)
    try {
      const m = await import('../material.ts')
      if (f.size > m.MAX_FILE) return setErr('Use a file under 20 MB, or paste the text.')
      const r = ext === 'pdf' ? await m.readPdf(f) : ext === 'pptx' ? await m.readPptx(f) : { text: m.cleanMaterial(await f.text()), note: '' }
      if (!r.text) return setErr('No text was found in that file. A scanned file has no text to read; paste the text instead.')
      setText(r.text.slice(0, CAP)); setRes(null)
      setNote(r.text.length > CAP ? 'Only the first part of the file fits. Check that the topic list is in the box, or paste just that part.' : r.note || 'Check the text, then compare.')
    } catch { setErr('That file could not be read. Paste the text instead.') } finally { setReading(false) }
  }
  async function run() {
    setBusy(true); setErr(''); setRes(null); setDone('')
    try {
      const r = await compareCourse(course, text)
      setRes(r)
      setPick(new Set(r.missing.map((m) => m.title)))
    } catch (e: any) { setErr(e.message) } finally { setBusy(false) }
  }
  async function add() {
    const picks = res!.missing.filter((m) => pick.has(m.title))
    setBusy(true); setErr('')
    try { await onAdd(picks); setDone(`Added ${picks.length} topic${picks.length === 1 ? '' : 's'} where they fit. They are listed in the contents.`); setRes(null); setText('') } catch (e: any) { setErr(e.message) } finally { setBusy(false) }
  }
  return (
    <div className="compare">
      <p className="muted small">Paste the topics of another course, a syllabus or a book’s contents, or load a .txt, .md, .pdf or .pptx file. The app shows what you already cover and what is missing, and adds the missing topics in a sensible place.</p>
      <label className="sr" htmlFor="cmp">Other course outline</label>
      <textarea id="cmp" rows={5} maxLength={CAP} placeholder="Paste the other outline here" value={text} onChange={(e) => setText(e.target.value)} />
      <input type="file" accept=".txt,.md,.pdf,.pptx,text/plain,text/markdown,application/pdf" aria-label="Load the other outline from a file" disabled={busy || reading} onChange={(e) => {
        const f = e.target.files?.[0]
        e.target.value = ''
        if (f) load(f)
      }} />
      {reading && <p className="small muted" role="status">Reading the file…</p>}
      {note && <p className="small muted" role="status">{note}</p>}
      <div className="row"><button className="primary" onClick={run} disabled={busy || reading || text.trim().length < 20}>{busy ? 'Comparing…' : 'Compare'}</button></div>
      {err && <p className="err" role="alert">{err}</p>}
      {done && <p className="notice" role="status">{done}</p>}
      {res && (
        <>
          <p><b>{res.covered.length}</b> topics are already covered{res.covered.length ? ':' : '.'}</p>
          {res.covered.length > 0 && <ul className="plain small muted">{res.covered.map((c, i) => (<li key={i}>{c.theirs} → {title(c.ours)}</li>))}</ul>}
          {res.missing.length === 0 ? <p>Nothing is missing.</p> : (
            <>
              <p><b>{res.missing.length}</b> missing:</p>
              <ul className="plain">
                {res.missing.map((m) => (
                  <li key={m.title}>
                    <label className="between">
                      <span><b>{m.title}</b> <span className="muted small">after {title(m.afterId)}. {m.oneLine}</span></span>
                      <input type="checkbox" className="tick" checked={pick.has(m.title)} onChange={(e) => setPick((s) => { const n = new Set(s); if (e.target.checked) n.add(m.title); else n.delete(m.title); return n })} />
                    </label>
                  </li>
                ))}
              </ul>
              <div className="row"><button className="primary" onClick={add} disabled={busy || pick.size === 0}>Add the ticked topics</button></div>
            </>
          )}
        </>
      )}
    </div>
  )
}
