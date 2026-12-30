// Random work on two devices, one with two tabs, with failing saves, no network and reloads in the middle. Afterwards everything typed must be there once and all devices must agree.
// The same seed gives the same steps. LEARNOS_SEEDS=200 runs more of them, LEARNOS_SEED=17 runs one. A failure prints the shortest steps that still fail.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, expect, it, vi } from 'vitest'
process.env.LEARNOS_DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'learnos-dev-'))
import { mergeBackups } from '../src/merge.ts'
import { groundedOf } from '../src/engine/grounding.ts'
import { COURSE, EVIDENCE, META, PACK, PROJECT, ROWS, STATE } from '../src/fields.fixture.ts'
import { loadSnapshot } from './datafile.ts'
import { closeTab, emptyDisk, newBrowser, openTab, reopen, front, type Browser, type Tab } from './devices.ts'

type Rec = Record<string, any>
const START = 1_800_000_000_000
const random = (seed: number) => { let a = seed >>> 0; return () => { a = (a + 0x6d2b79f5) >>> 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296 } }
const same = (x: unknown, y: unknown) => JSON.stringify(x) === JSON.stringify(y)
const tidy = (v: any): any => (Array.isArray(v) ? v.map(tidy) : v && typeof v === 'object' ? Object.fromEntries(Object.keys(v).sort().filter((k) => v[k] !== undefined).map((k) => [k, tidy(v[k])])) : v)

export interface Step { what: string; tab: number; n: number } // n: the seed of the choices inside this step, so leaving steps out changes no other step
const WHAT: [string, number][] = [['note', 14], ['draw', 6], ['place', 5], ['answer', 12], ['aside', 12], ['topic', 5], ['course', 5], ['ask', 3], ['plan', 1], ['lesson', 8], ['steps', 7], ['more', 9], ['match', 4], ['rewrite', 3], ['explain', 3], ['project', 14], ['aim', 2], ['exam', 3], ['ideas', 1], ['report', 2],
  ['delete course', 1], ['delete project', 1], ['backup', 2], ['restore', 1], ['full', 5], ['room', 8], ['retry', 8], ['offline', 4], ['online', 7], ['save', 12], ['sync', 12], ['save and type', 4], ['close', 5]]
export function stepsFor(seed: number, count: number): Step[] {
  const r = random(seed), bag = WHAT.flatMap(([w, n]) => Array<string>(n).fill(w))
  return Array.from({ length: count }, () => ({ what: bag[Math.floor(r() * bag.length)], tab: Math.floor(r() * 3), n: Math.floor(r() * 2 ** 31) }))
}

// ---- where typed texts end up ----
const strokes = (list: any) => (Array.isArray(list) ? list : []).map((s: Rec) => `ink${s.pts[0][0]}.`)
export function typedIn(tables: Rec, local: Rec): string[] {
  const reports = (() => { try { return JSON.parse(local['learnos.reports'] ?? '[]') } catch { return [] } })()
  return [
    ...tables.progress.flatMap((r: Rec) => [r.state.note ?? '', ...Object.values(r.state.ink ?? {}).flatMap(strokes)]),
    ...tables.projects.flatMap((p: Rec) => [p.title, p.notes, p.plan ?? '', p.how ?? '', p.why ?? '', ...strokes(p.ink)]),
    ...tables.evidence.map((e: Rec) => e.answer ?? ''), ...tables.meta.filter((m: Rec) => m.key.startsWith('exam:')).flatMap((m: Rec) => m.value.marks.map((x: Rec) => x.prompt)),
    ...tables.courses.flatMap((c: Rec) => [...c.concepts.map((k: Rec) => k.title), ...(c.clarifications ?? []).map((x: Rec) => x.answer)]), ...reports.map((r: Rec) => r.text),
  ]
}

const BLANK = { rung: 0, phase: 'practice', guess: '', explainShown: null, tried: [], idx: 0, batchStart: 0, hints: 0, answerDraft: '', choice: null, result: null, wrongs: 0, dismissed: [] }
const counted = (p: Rec): any => (p.grounded ? { ...p, grounded: groundedOf(p as any) } : p)
class World {
  browsers = [newBrowser('laptop'), newBrowser('tablet')]
  tabs: Tab[] = []
  now = START
  count = 0
  twice = new Set<string>() // the beginning that two texts written side by side share: each keeps it, so it is there twice
  backups: Rec[] = []
  gone = new Set<string>() // texts someone changed or deleted who had them in view, or whose refused save was lost with its tab (the app says so)
  typed = new Map<string, string>() // every text, and what it belongs to
  waiting = new Map<Tab, Set<string>>() // typed, and the save was refused
  unsure = new Map<Tab, Set<string>>()
  last = new Map<string, any>() // single values: the last one chosen; undefined: not known any more
  questions = new Map<string, { id: string; lesson: number; step: string }>()
  aside = new Map<string, Rec | null>() // the last change of each answer set aside or counted again; null: not known any more, its course was deleted
  asked = new Map<string, Set<number>>() // the steps asked for, per written lesson
  async begin() {
    emptyDisk()
    vi.setSystemTime(this.now)
    const first = await openTab(this.browsers[0])
    front(first)
    for (const c of ['c1', 'c2']) await first.app.putCourse({ id: c, subject: 'S', query: '', title: c, intent: { stage: 'high', level: '', region: '', topic: '', goal: '', subject: 'S' }, concepts: [1, 2].map((k) => ({ id: `${c}.k${k}`, title: `${c}.k${k}`, oneLine: '', prereqs: [] })), addedFromClass: {}, createdAt: this.now, lastActiveAt: this.now } as any)
    await first.disk.saveToDisk()
    this.tabs = [first, await openTab(this.browsers[0]), await openTab(this.browsers[1])]
  }
  word(owner: string) { const w = `t${++this.count}.`; this.typed.set(w, owner); return w }
  wordsIn = (s: string) => s.match(/(?:t|ink)\d+\./g) ?? []
  // Words in two texts of one note, neither of which was written with the other in view.
  shared(parts: { t: string; v: Rec }[] = []) {
    const knows = (a: Rec, b: Rec) => Object.entries(b).every(([k, t]) => (a[k] ?? 0) >= (t as number))
    return parts.flatMap((p, i) => parts.slice(i + 1).flatMap((q) => (knows(p.v, q.v) || knows(q.v, p.v) ? [] : this.wordsIn(p.t).filter((w) => q.t.includes(w)))))
  }
  remove(words: string[]) { words.forEach((w) => this.gone.add(w)) }
  // What was typed or chosen; when the save was refused (`ok` false) it waits, with the time it was made. `again`: the app tries it again by itself.
  kept(tab: Tab, ok: boolean, words: string[], value?: [string, unknown], again = true) {
    if (!ok) { const w = this.waiting.get(tab) ?? new Set(); words.forEach((x) => w.add(x)); this.waiting.set(tab, w) }
    if (value) { this.last.set(value[0], ok || again ? value[1] : undefined); const k = this.unsure.get(tab) ?? new Set(); if (ok) k.delete(value[0]); else k.add(value[0]); this.unsure.set(tab, k) }
  }
  forget(prefix: string) { for (const k of this.last.keys()) if (k.startsWith(prefix)) this.last.set(k, undefined) }
  tables = (b: Browser): Rec => Object.fromEntries(Object.entries(b.tables).filter(([t]) => t !== 'kept').map(([t, m]) => [t, [...m.values()]]))
  // The tab is closed or loaded again: what only it remembered is lost, and known to be.
  settle(tab: Tab) {
    const here = typedIn(this.tables(tab.browser), tab.browser.local).join('\n')
    for (const w of this.waiting.get(tab) ?? []) if (!here.includes(w)) this.gone.add(w)
    this.waiting.delete(tab)
    for (const k of this.unsure.get(tab) ?? []) if (/^p/.test(k) || tab.saving.unsaved(k.endsWith(' place') ? `progress:${k.split(' ')[0]}` : `course:${k.split(' ')[0]}`)) this.last.set(k, undefined) // refused to the end; what was stored after all has the time it was chosen at
    this.unsure.delete(tab)
    for (const [q, at] of this.questions) if (at.id && (tab.seen.lost as Set<string> | undefined)?.has(q) && !JSON.stringify(this.tables(tab.browser).packs).includes(`"${q}"`)) this.questions.delete(q)
  }
  async reload(i: number) { const t = this.tabs[i]; this.settle(t); this.tabs[i] = await reopen(t) }

  async step(s: Step, inside = false): Promise<void> {
    const r = random(s.n), pick = <T,>(a: T[]): T => a[Math.floor(r() * a.length)], tab = this.tabs[s.tab], { app, db, seen } = tab
    if (!inside) vi.setSystemTime((this.now += 1000 + Math.floor(r() * 60_000)))
    const now = Date.now()
    front(tab)
    seen.courses ??= await app.listCourses()
    const often = (a: Rec[], id: string) => (r() < 0.6 ? a.find((x) => x.id === id) : undefined) ?? pick(a) // often the same place, so the tabs meet there
    const course = seen.courses.length ? often(seen.courses, 'c1') : undefined, concept = course && often(course.concepts, `${course.id}.k1`)
    const save = async (c: Rec, from: Rec) => {
      let stored: Rec | undefined
      seen.courses = seen.courses.map((x: Rec) => (x.id === c.id ? c : x))
      const ok = await app.saveCourse(c as any, from as any, (x) => { stored = x; seen.courses = seen.courses.map((y: Rec) => (y === c ? x : y)) })
      return { ok, here: !ok || !!stored } // here: false when the course was deleted in another tab
    }
    const place = async () => (seen[`at:${concept!.id}`] ??= structuredClone((await app.getProgress(concept!.id)) ?? BLANK))
    const lesson = async (rungs: number[], at: number, tag: string) => rungs.map((n) => {
      const items = [0, 1].map((i) => ({ id: `${concept!.id}.${n}.${now.toString(36)}.${i}`, type: 'text', kind: 'core', hints: [], referenceAnswer: '', afterwards: '', prompt: `${tag} ${n} ${i}` }))
      items.forEach((q) => this.questions.set(q.id, { id: concept!.id, lesson: at, step: `${tag} ${n}` }))
      return { rung: n, label: '', predict: '', explanation: `${tag} ${n}`, example: '', items }
    })
    const lose = (ok: boolean, rungs: Rec[]) => { if (!ok) { seen.lost ??= new Set(); rungs.forEach((x) => x.items.forEach((q: Rec) => seen.lost.add(q.id))) } }

    switch (s.what) {
      case 'note': case 'draw': case 'place': {
        if (!concept) return
        const st = await place(), next = { ...st }, words: string[] = []
        if (s.what === 'place') Object.assign(next, { idx: Math.floor(r() * 4), rung: Math.floor(r() * 3) })
        else if (s.what === 'note') {
          const way = r(), old = st.note ?? ''
          this.shared(st.noteParts).forEach((w) => this.twice.add(w))
          if (way < 0.12) next.note = ''
          else { const w = this.word(concept.id); words.push(w); next.note = way < 0.3 || !old ? w : `${old} ${w}` }
          if (!next.note.startsWith(old)) this.remove(this.wordsIn(old))
          if (next.note !== old) { delete next.noteParts; next.noteV = tab.notes.edited(st.noteV, old) }
        } else {
          const old = st.ink ?? {}, q = pick(['q1', 'q2'])
          if (r() < 0.2 && old[q]?.length) { this.remove(strokes(old[q].slice(-1))); next.ink = { ...old, [q]: old[q].slice(0, -1) } }
          else { const n = ++this.count, w = `ink${n}.`; this.typed.set(w, concept.id); words.push(w); next.ink = { ...old, [q]: [...(old[q] ?? []), { w: 1, pts: [[n, 1]] }] } }
          next.inkV = tab.notes.edited(st.inkV, old)
        }
        seen[`at:${concept.id}`] = next
        const ok = await app.saveProgress(concept.id, next as any, (rec) => tab.disk.notePatch({ progress: rec }))
        tab.disk.notePatch({ progress: { conceptId: concept.id, courseId: course!.id, state: next, updatedAt: now } as any })
        return this.kept(tab, ok, words, [`${concept.id} place`, `${next.rung},${next.idx}`])
      }
      case 'answer': {
        if (!concept) return
        const w = this.word(concept.id)
        const id = await app.addEvidence({ itemId: r() < 0.2 ? 'again' : `i${this.count}`, conceptId: concept.id, rung: 0, kind: 'core', correct: r() < 0.4, hintsUsed: 0, session: 's', at: now, answer: w }).catch(() => undefined)
        if (id === undefined) this.gone.add(w) // refused with a message, or only the first answer counts
        return
      }
      case 'aside': {
        const all = (await app.loadAllEvidence()).filter((e) => !e.correct), e = all.length ? pick(all) : undefined
        if (!e) return
        const row = await app.setAside(e, !e.aside?.on || r() < 0.3, { why: `why${now}` }).catch(() => undefined) // refused: no room, or too many are open
        const k = `${e.conceptId} ${e.itemId} ${e.at}`, old = this.aside.get(k)
        if (old !== null && row && (!old || row.aside!.n > old.n || (row.aside!.n === old.n && (row.aside!.at > old.at || (row.aside!.at === old.at && JSON.stringify(row.aside) > JSON.stringify(old)))))) this.aside.set(k, row.aside!)
        return
      }
      case 'topic': case 'course': case 'ask': case 'plan': {
        if (!course) return
        const words: string[] = [], old = structuredClone(course), next = structuredClone(course)
        let value: [string, unknown] | undefined
        if (s.what === 'topic') { const w = this.word(course.id), id = `${course.id}.t${now.toString(36)}`; words.push(w); next.concepts.push({ id, title: w, oneLine: 'Added by you', prereqs: [next.concepts.at(-1).id] }); next.addedFromClass[id] = '1 Dec'; next.lastActiveAt = now }
        else if (s.what === 'course') { const f = pick(['examDate', 'subject', 'field']), v = f === 'examDate' && r() < 0.3 ? undefined : f === 'examDate' ? new Date((now / 1000 - 1_800_000_000) * 86400_000).toISOString().slice(0, 10) : `${f}${now}`; // a day of its own for each edit
          if (v === undefined) delete next[f]; else next[f] = v; value = [`${course.id} ${f}`, v] }
        else if (s.what === 'ask') { const w = this.word(course.id); words.push(w); next.clarifications = [...(next.clarifications ?? []), { askId: w, step: 'outline', ask: w, answer: w, assumed: false, at: now }] }
        else { const mine = old.concepts.filter((k: Rec) => old.addedFromClass[k.id]); next.previous = { at: now, query: '', concepts: old.concepts }; next.rebuiltAt = now; next.concepts = [{ id: `${course.id}.r${now.toString(36)}`, title: 'new', oneLine: '', prereqs: [] }, ...old.concepts.filter((k: Rec) => /\.k1$/.test(k.id)), ...mine] }
        const { ok, here } = await save(next, course)
        if (!here) return this.remove(words)
        return this.kept(tab, ok, words, value)
      }
      case 'lesson': {
        if (!concept || (await app.getPack(concept.id))) return
        const rungs = await lesson([0], now, `E${now}`)
        this.asked.set(`${concept.id} ${now}`, new Set([0]))
        const ok = await app.savePack({ id: concept.id, title: 'T', context: '', needsFirst: [], misconceptions: [], wonder: '', readNext: [], meta: { at: now }, rungs } as any)
        lose(ok, rungs); await app.countSteps(concept.id); await app.markTried(concept.id, [0], now)
        return
      }
      case 'steps': case 'more': case 'match': case 'rewrite': case 'explain': {
        const old: Rec | null = concept ? await app.getPack(concept.id) : null
        if (!concept || !old) return
        const at = old.meta.at, key = `${concept.id} ${at}`
        if (s.what === 'match') return void (await app.savePack(counted({ ...old, matchedAt: now, grounded: { parts: 1, cited: 1 }, sources: [{ id: 'S1', key: `k${now}`, provider: 'p', kind: 'paper', title: 'S', authors: [], url: '', licence: { code: 'unknown' }, score: 1 }], cites: [{ part: 'r0.e0', ids: ['S1'], how: 'matched', score: 1 }] })))
        if (s.what === 'explain') { const t = await app.getTeach(concept.id); await app.putTeach(concept.id, tab.teach.addVersion(t, { rung: 0, method: 'm', text: `X${now}`, at: now, why: '', from: 'another' })); return }
        if (s.what === 'more') { const q = pick(old.rungs as Rec[]), add = { id: `${concept.id}.${q.rung}.${now.toString(36)}.0`, prompt: 'more', type: 'text', kind: 'core', hints: [], referenceAnswer: '', afterwards: '' }; this.questions.set(add.id, { id: concept.id, lesson: at, step: q.explanation }); const ok = await app.savePack({ ...old, rungs: old.rungs.map((x: Rec) => (x === q ? { ...x, items: [...x.items, add] } : x)) } as any); return lose(ok, [{ items: [add] }]) }
        if (s.what === 'rewrite') { const rungs = await lesson(old.rungs.map((x: Rec) => x.rung), now, `R${now}`); this.asked.set(`${concept.id} ${now}`, new Set(rungs.map((x) => x.rung))); return lose(await app.replacePack({ ...old, meta: { at: now }, rungs, sources: undefined, cites: undefined, grounded: undefined, matchedAt: undefined } as any, rungs.map((x) => x.rung)), rungs) }
        const from = Math.max(...old.rungs.map((x: Rec) => x.rung)) + 1
        if (from > 6) return
        const rungs = await lesson([from, from + 1].slice(0, 1 + Math.floor(r() * 2)), at, `E${now}`)
        lose(await app.savePack(counted({ ...old, rungs: [...old.rungs, ...rungs] })), rungs)
        const asked = this.asked.get(key); asked?.add(from); asked?.add(from + 1)
        await app.markTried(concept.id, [from, from + 1], at)
        return
      }
      case 'project': case 'delete project': {
        if (!course) return
        const list: Rec[] = (seen[`p:${course.id}`] ??= await app.listProjects(course.id)), p = list.length ? pick(list) : undefined
        if (s.what === 'delete project') {
          if (!p) return
          seen[`p:${course.id}`] = list.filter((x) => x !== p)
          if (await app.deleteProject(p.id).then(() => true, () => false)) { this.remove([...this.typed].filter(([, o]) => o === p.id).map(([w]) => w)); this.forget(p.id); this.deleted.add(p.id) }
          return
        }
        if (!p || r() < 0.1) {
          const id = `p${now.toString(36)}.${course.id}`, w = this.word(id)
          const made = { id, courseId: course.id, title: w, kind: 'technical', pitch: '', uses: [], needsToLearn: [], steps: ['a', 'b', 'c'].map((text) => ({ text, done: false })), deliverable: '', notes: '', ink: [], status: 'active', createdAt: now, updatedAt: now }
          try { await app.putProject(made as any); seen[`p:${course.id}`] = [made, ...list] } catch { this.gone.add(w) }
          return
        }
        const way = r(), words: string[] = [], patch: Rec = {}
        let value: [string, unknown] | undefined
        if (way < 0.55) { const f = pick(['notes', 'plan', 'how', 'why']), old = p[f] ?? '', w = this.word(p.id); words.push(w); this.shared(p.parts?.[f]).forEach((x) => this.twice.add(x)); patch[f] = r() < 0.75 && old ? `${old} ${w}` : w; if (!patch[f].startsWith(old)) this.remove(this.wordsIn(old)) }
        else if (way < 0.8) { const i = Math.floor(r() * 3); patch.steps = p.steps.map((x: Rec, j: number) => (j === i ? { ...x, done: !x.done } : x)); value = [`${p.id} step${i}`, !p.steps[i].done] }
        else if (way < 0.9) { patch.status = p.status === 'active' ? 'done' : 'active'; value = [`${p.id} status`, patch.status] }
        else { const n = ++this.count, w = `ink${n}.`; this.typed.set(w, p.id); words.push(w); patch.ink = [...p.ink, { w: 1, pts: [[n, 1]] }] }
        const next = tab.projects.editProject(p as any, patch as any)
        seen[`p:${course.id}`] = list.map((x) => (x === p ? next : x))
        const ok = await app.putProject(next).then(() => true, () => false)
        return this.kept(tab, ok, words, value, false)
      }
      case 'aim': return app.setAim(`aim${now}`).then(() => this.kept(tab, true, [], ['aim', `aim${now}`]), () => {})
      case 'exam': {
        if (!course) return
        if (r() < 0.15) { const marks = await app.getExam(course.id); if (await app.clearExam(course.id).then(() => true, () => false)) this.remove([...this.typed].filter(([, o]) => o === `exam ${course.id}`).map(([w]) => w)); return void marks }
        const w = this.word(`exam ${course.id}`)
        return void (await app.addExam(course.id, [{ conceptId: concept!.id, at: now, rung: 0, kind: 'core', format: 'mcq', ok: true, prompt: w, outcomes: [] }] as any).catch(() => this.gone.add(w)))
      }
      case 'ideas': return void (course && (await app.setIdeas(course.id, [{ id: `i${now}`, title: 'idea', kind: 'technical', pitch: '', uses: [], needsToLearn: [], steps: [], deliverable: '' }] as any).catch(() => {})))
      case 'report': return tab.reports.saveReport({ conceptId: 'c1.k1', courseTitle: '', conceptTitle: '', part: '', text: this.word('report'), promptVersion: '', model: '' })
      case 'delete course': {
        if (!course || seen.courses.length < 2) return
        const mine = [...this.typed].filter(([, o]) => o.split(/[ .]/).includes(course.id)).map(([w]) => w)
        const answers = this.browsers.flatMap((b) => [...b.tables.evidence.values()])
        if (!(await app.deleteCourse(course.id).then(() => true, () => false))) return
        this.remove(mine); this.forget(course.id); for (const p of new Set([...this.typed.values()])) if (/^p/.test(p)) this.forget(p)
        this.deleted.add(course.id); for (const x of answers) if (x.conceptId.startsWith(`${course.id}.`)) this.aside.set(`${x.conceptId} ${x.itemId} ${x.at}`, null)
        seen.courses = seen.courses.filter((c: Rec) => c.id !== course.id)
        return
      }
      case 'backup': return void this.backups.push(await app.exportAll())
      case 'restore': {
        const b = this.backups.length ? pick(this.backups) : undefined
        if (!b) return
        const before = typedIn(this.tables(tab.browser), tab.browser.local).join('\n')
        if (!(await app.importAll(structuredClone(b)).then(() => true, () => false))) return
        const after = typedIn(this.tables(tab.browser), tab.browser.local).join('\n')
        this.remove(this.wordsIn(before).filter((w) => !after.includes(w)))
        for (const k of this.last.keys()) this.last.set(k, undefined)
        this.questions.clear(); this.aside.clear(); this.restored = true
        return this.reload(s.tab)
      }
      case 'full': tab.browser.full = true; return
      case 'room': tab.browser.full = false; return // what waits is tried again up to a minute later: meanwhile another tab can save
      case 'retry': await tab.saving.retryNow(); return
      case 'offline': tab.browser.online = false; return
      case 'online': tab.browser.online = true; return
      case 'save and type': case 'save': case 'sync':
        if (s.what === 'save and type') tab.during = async () => { tab.during = undefined; await this.step({ what: 'note', tab: s.tab, n: s.n }, true); front(tab) }
        await (s.what === 'sync' ? tab.disk.syncNow() : tab.disk.saveToDisk())
        tab.during = undefined
        if (tab.reload) await this.reload(s.tab)
        return
      case 'close': tab.disk.sendPatch(); await tab.saving.retryNow(); return this.reload(s.tab)
    }
    void db
  }
  deleted = new Set<string>()
  restored = false

  // Everyone has room and network again, and every device syncs until nothing changes any more.
  async finish(): Promise<string | undefined> {
    vi.setSystemTime((this.now += 60_000))
    for (const b of this.browsers) { b.full = false; b.online = true }
    for (let i = 0; i < 3; i++) { const t = this.tabs[i]; front(t); await t.saving.retryNow(); this.settle(t) }
    const parts = this.browsers.map((b) => ({ app: 'learnos', schema: 2, exportedAt: '', tables: this.tables(b), local: { ...b.local } }) as any)
    const disk = loadSnapshot()?.snapshot as any
    const order = (list: any[]) => list.reduce((d, m) => (d ? mergeBackups(structuredClone(m), structuredClone(d)) : structuredClone(m)), disk && structuredClone(disk))
    const plain = (x: any) => tidy(Object.fromEntries(Object.entries(x.tables as Rec).map(([t, rows]) => [t, (rows as Rec[]).map(({ id, ...r }) => (t === 'evidence' ? r : { id, ...r })).map(tidy).sort((p, q) => (JSON.stringify(p) < JSON.stringify(q) ? -1 : 1))])))
    const differ = (x: any, y: any) => { for (const t of new Set([...Object.keys(x), ...Object.keys(y)])) if (!same(x[t] ?? [], y[t] ?? [])) return `${t}: ${JSON.stringify((x[t] ?? []).filter((r: any) => !(y[t] ?? []).some((q: any) => same(r, q)))).slice(0, 1500)} / ${JSON.stringify((y[t] ?? []).filter((r: any) => !(x[t] ?? []).some((q: any) => same(r, q)))).slice(0, 1500)}`; return '' }
    // A stroke that was taken back on one device while another drew on may stay or go, depending on the order: drawings have one version each, not one per stroke. The order of the strokes does not show, nor does a drawing without strokes.
    const undrawn = (x: any) => { for (const q of [...x.tables.progress.map((p: Rec) => p.state), ...x.tables.projects]) for (const ink of [q.ink, ...(q.ink && !Array.isArray(q.ink) ? Object.values(q.ink) : [])]) if (Array.isArray(ink)) ink.splice(0, ink.length, ...ink.filter((l: Rec) => !this.gone.has(strokes([l])[0])).sort((l: Rec, m: Rec) => l.pts[0][0] - m.pts[0][0])); for (const p of x.tables.progress) if (p.state.ink) for (const q of Object.keys(p.state.ink)) if (!p.state.ink[q].length) delete p.state.ink[q]; return x }
    const one = plain(undrawn(order(parts))), two = plain(undrawn(order([...parts].reverse()))), again = this.deleted.size ? plain(undrawn(mergeBackups(order(parts), order(parts)))) : plain(undrawn(order([...parts, ...parts])))
    // Work on a course after another device deleted it brings the course back, with the rows that are still there at that moment: this may depend on the order.
    const d1 = this.deleted.size ? '' : differ(one, two); if (d1) return `the order of syncing makes a difference: ${d1}`
    const d2 = differ(one, again); if (d2) return `syncing again changes something: ${d2}`

    let quiet = 0
    for (const i of [0, 1, 2]) { front(this.tabs[i]); await this.reopenLesson(i) }
    for (let round = 0; round < 12 && quiet < 3; round++) for (let i = 0; i < 3 && quiet < 3; i++) {
      vi.setSystemTime((this.now += 1000))
      const before = loadSnapshot()?.savedAt, t = this.tabs[i]
      front(t); await (t.browser.local['learnos.dirty'] ? t.disk.saveToDisk() : t.disk.syncNow())
      if (t.reload) { await this.reload(i); await this.reopenLesson(i); quiet = 0 } else quiet = loadSnapshot()?.savedAt === before && !t.browser.local['learnos.dirty'] ? quiet + 1 : 0
    }
    if (quiet < 3) return 'the devices never stop syncing'
    for (const x of this.browsers) if (x.tables.kept.has('apart')) return `a good row was set aside: ${JSON.stringify(x.tables.kept.get('apart')).slice(0, 600)}`
    const [a, b] = this.browsers.map((x) => ({ tables: this.tables(x), local: x.local }))
    const d3 = differ(plain(a), plain(b)); if (d3) return `the devices differ: ${d3}`
    const d4 = differ(plain(a), plain(loadSnapshot()!.snapshot)); if (d4) return `the copy on the computer differs: ${d4}`
    return this.check(a.tables, a.local)
  }
  // As the app does after every reload. All devices have the same lesson open.
  async reopenLesson(i: number) { const { app } = this.tabs[i], [c] = (await app.listCourses()).sort((x, y) => (x.id < y.id ? -1 : 1)); if (c) await app.openedLesson(c.id, c.concepts[0].id) }
  check(tables: Rec, local: Rec): string | undefined {
    const all = typedIn(tables, local).join('\n'), found = new Map<string, number>()
    for (const w of this.wordsIn(all)) found.set(w, (found.get(w) ?? 0) + 1)
    for (const p of [...tables.progress.map((x: Rec) => x.state.noteParts), ...tables.projects.flatMap((x: Rec) => Object.values(x.parts ?? {}))]) this.shared(p).forEach((w) => this.twice.add(w))
    for (const [w, owner] of this.typed) {
      if ((found.get(w) ?? 0) > 1 && !this.twice.has(w)) return `typed once, there ${found.get(w)} times: ${w} (${owner})`
      if (!found.has(w) && !this.gone.has(w)) return `typed text lost: ${w} (${owner})`
    }
    const course = new Map(tables.courses.map((c: Rec) => [c.id, c])) as Map<string, Rec>, project = new Map(tables.projects.map((p: Rec) => [p.id, p])) as Map<string, Rec>
    const aim = tables.meta.find((m: Rec) => m.key === 'aim')?.value
    for (const [k, want] of this.last) {
      if (want === undefined) continue
      const [id, f] = k.split(' '), at = f === 'place' ? tables.progress.find((p: Rec) => p.conceptId === id) : undefined, row = f === 'place' ? at && { place: `${at.state.rung},${at.state.idx}` } : k === 'aim' ? { aim } : (course.get(id) ?? project.get(id)) as Rec | undefined
      if (!row) { if (!this.deleted.size) return `gone: ${k}`; continue }
      const got = k === 'aim' ? aim : f.startsWith('step') ? row.steps[Number(f[4])].done : row[f]
      if (got !== want) return `an older choice came back: ${k} is ${got}, not ${want}`
    }
    for (const e of tables.evidence) {
      const k = `${e.conceptId} ${e.itemId} ${e.at}`, want = this.aside.get(k)
      if (tables.evidence.filter((x: Rec) => `${x.conceptId} ${x.itemId} ${x.at}` === k).length !== 1) return `an answer is there twice: ${k}`
      if (want === null) continue
      if (this.restored ? want && !e.aside : !same(tidy(e.aside), tidy(want))) return `an answer set aside is lost, or came back: ${k} is ${JSON.stringify(e.aside)}, not ${JSON.stringify(want)}`
    }
    for (const [q, at] of this.questions) {
      if (this.deleted.has(at.id.split('.')[0]) || (this.restored && [...this.asked.keys()].filter((k) => k.startsWith(`${at.id} `)).length > 1)) continue // a rewrite takes them away, and a backup can bring the older lesson back
      const pack = tables.packs.find((p: Rec) => p.conceptId === at.id)?.pack
      const step = pack?.meta.at === at.lesson && pack.rungs.find((x: Rec) => x.explanation === at.step)
      if (step && step.items.filter((i: Rec) => i.id === q).length !== 1) return `a question of this lesson is lost or doubled: ${q}`
    }
    for (const p of tables.packs) {
      const asked = this.asked.get(`${p.conceptId} ${p.pack.meta.at}`), tried = tables.meta.find((m: Rec) => m.key === `tried:${p.conceptId}`)?.value ?? []
      if (asked && tried.some((n: number) => !asked.has(n))) return `steps count as asked for that this lesson never had: ${p.conceptId} ${tried}`
    }
    const known: Record<string, string[]> = { ...ROWS, evidence: Object.keys(EVIDENCE).concat('id') }
    for (const [t, rows] of Object.entries(tables)) for (const r of rows as Rec[]) {
      const more = [...Object.keys(r).filter((f) => !known[t]?.includes(f)), ...(t === 'packs' ? Object.keys(r.pack).filter((f) => !(f in PACK)) : t === 'progress' ? Object.keys(r.state).filter((f) => !(f in STATE)) : []), ...(t === 'meta' && !Object.values(META).flat().some((k) => r.key.startsWith(k)) ? [r.key] : [])]
      if (more.length) return `unknown field in ${t}: ${more}`
    }
    void COURSE; void PROJECT
  }
}

export async function run(steps: Step[]): Promise<string | undefined> {
  const w = new World(), chance = random(7)
  vi.spyOn(Math, 'random').mockImplementation(chance)
  try {
    await w.begin()
    for (const s of steps) await w.step(s)
    return await w.finish()
  } catch (e: any) { return `error: ${e?.stack ?? e}` } finally { w.tabs.forEach(closeTab) }
}
const kind = (m: string | undefined) => m?.split(':')[0]
async function shortest(steps: Step[], fault: string): Promise<{ steps: Step[]; fault: string }> {
  for (let size = Math.ceil(steps.length / 2); size >= 1; size = size === 1 ? 0 : Math.ceil(size / 2)) for (let i = 0; i < steps.length;) {
    const less = [...steps.slice(0, i), ...steps.slice(i + size)], f = await run(less)
    if (f && kind(f) === kind(fault)) { steps = less; fault = f } else i += size
  }
  return { steps, fault }
}

beforeAll(() => { vi.useFakeTimers({ toFake: ['Date', 'setTimeout', 'clearTimeout'] }) })
afterAll(() => { vi.useRealTimers(); vi.restoreAllMocks(); fs.rmSync(process.env.LEARNOS_DATA_DIR!, { recursive: true, force: true }) })

const one = Number(process.env.LEARNOS_SEED) || 0, seeds = one ? [one] : Array.from({ length: Number(process.env.LEARNOS_SEEDS) || 12 }, (_, i) => i + 1)
it.each(seeds)('random work on several devices, seed %i', async (seed) => {
  const steps = stepsFor(seed, Number(process.env.LEARNOS_STEPS) || 120), fault = await run(steps)
  if (!fault) return
  const s = process.env.LEARNOS_LONG ? { steps, fault } : await shortest(steps, fault)
  expect.fail(`seed ${seed}: ${s.fault}\nshortest steps:\n${s.steps.map((x) => `  ${JSON.stringify(x)}`).join('\n')}`)
}, 600_000)
