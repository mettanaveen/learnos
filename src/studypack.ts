import { Tokenizer } from 'htmlparser2'
import { calcMatches } from './engine/calc.ts'
import { cleanFigure } from './engine/figure.ts'
import { groundedOf } from './engine/grounding.ts'
import { cleanLatex } from './engine/latex.ts'
import { withNeeds } from './engine/needs.ts'
import { cleanNumerical } from './engine/numerical.ts'
import { cleanCites, cleanSources } from './engine/sourceclean.ts'
import { cleanWorkedSteps } from './engine/workedcarry.ts'
import type { ConceptPack, Course, Figure, Intent, LinkKind, OutlineConcept, Practical, Rung, Stage, Worked } from './types.ts'
import { LINK_KINDS } from './types.ts'

// A study pack is a plain JSON file one learner hands to another. It carries the course outline and the lessons
// that were already written. It never carries questions, answers, answer keys, evidence, mastery, names or keys.
export const PACK_APP = 'learnos-pack'
export const PACK_VERSION = 1
export const PACK_MAX_BYTES = 5 * 1024 * 1024
const MAX_CONCEPTS = 200
const TEXT = 12000 // the same cap the app puts on a teaching text when a lesson is written
const VISUALS = ['curve', 'waveform', 'schematic'] as const
const STAGES: Stage[] = ['primary', 'middle', 'high', 'undergrad', 'postgrad', 'professional']

type Rec = Record<string, unknown>
export interface PackRung extends Pick<Rung, 'rung' | 'label' | 'predict' | 'why' | 'situation' | 'explanation' | 'example' | 'terms' | 'worked' | 'figure' | 'figures'> { practical?: Omit<Practical, 'drill'> }
export interface PackLesson {
  context: string; needsFirst: string[]; buildsOn?: string[]; rungs: PackRung[]; misconceptions: { wrong: string; fix: string }[]
  meetAgain?: string[]; wonder: string; readNext: string[]; grounding?: { title: string; url: string }[]; web?: { title: string; url: string; fetched: string }[]
  assumptions?: string[]; sources?: ConceptPack['sources']; cites?: ConceptPack['cites']; grounded?: ConceptPack['grounded']
}
export interface StudyPack {
  app: typeof PACK_APP; version: number; createdAt: string; title: string
  intent: { level: string; stage: Stage; subject: string; field?: string; region: string; place?: string; topic: string; goal: string }
  basis?: { title: string; url: string }[]
  concepts: OutlineConcept[]
  lessons: Record<string, PackLesson>
  notes?: Record<string, string>
}
export interface PackOptions { includeNotes: boolean; includePlace: boolean }

// Tags are found by htmlparser2's tokenizer, which reads a text once. What is left here is telling maths from markup.
// Where the maths in $…$, $$…$$, \(…\) and \[…\] starts and ends. One pass: a closer that is missing once is not searched for again.
function mathSpans(t: string): [number, number][] {
  const out: [number, number][] = [], found = new Map<string, number>()
  // "from" only grows, so what was found further on is still the next one: no stretch is searched twice
  const find = (end: string, from: number) => {
    let j = found.get(end)
    if (j === undefined || (j >= 0 && j < from)) {
      j = t.indexOf(end, from)
      while (j >= 0 && end[0] === '$' && t[j - 1] === '\\') j = t.indexOf(end, j + 1)
      found.set(end, j)
    }
    return j
  }
  for (let i = 0; i < t.length; i++) {
    const c = t[i], next = t[i + 1]
    if (c === '\\' && next !== '(' && next !== '[') { i++; continue } // \$ is a dollar sign, not the start of maths
    const open = c === '\\' ? c + next : c === '$' ? (next === '$' ? '$$' : '$') : ''
    if (!open) continue
    const end = open === '\\(' ? '\\)' : open === '\\[' ? '\\]' : open, j = find(end, i + open.length)
    // inline dollar maths has no space inside its signs and stays on one line, so that "$5 and $10" is not maths
    const oneLine = () => { const n = find('\n', i); return n < 0 || n > j }
    if (j < 0 || (open === '$' && (/\s/.test(next ?? ' ') || /\s/.test(t[j - 1]) || !oneLine()))) continue
    out.push([i, j + end.length])
    i = j + end.length - 1
  }
  return out
}
// Inside maths "<b>" is "less than b". It is markup only if it names an element that loads or runs something, or carries an attribute of a tag.
const MARKUP = /^<(?:[!?]|(?:script|style|iframe|frame|img|image|svg|math|object|embed|video|audio|source|input|button|form|meta|link|base|body|details|marquee|template|textarea|noscript|xmp|plaintext)(?=[\s/>]|$)|[a-z][^\s<>/]*[\s/][^<>]*?(?:=\s*["']|\b(?:on[a-z]+|href|src|style)\s*=))/i
const HIDDEN = '\u0001' // stands for a "<" of maths while the tags are taken out; control characters are gone before this
function hideMaths(t: string): string {
  let out = '', done = 0
  for (const [from, to] of mathSpans(t)) {
    const maths = t.slice(from, to)
    if (/<\/[a-z]/i.test(maths)) continue // a closing tag: these are not maths signs
    out += t.slice(done, from) + maths.replace(/</g, (lt, at: number) => {
      const rest = maths.indexOf('<', at + 1)
      return MARKUP.test(maths.slice(at, rest < 0 ? undefined : rest + 1)) ? lt : HIDDEN
    })
    done = to
  }
  return out + t.slice(done)
}
// Cuts out every tag and comment and leaves all other characters as they were.
function cutTags(t: string): string {
  let out = '', done = 0, open = 0
  const cut = (from: number, end: number) => {
    if (end < from || from < done || t[end] !== '>') return // never closed: it is text
    out += t.slice(done, from)
    done = end + 1
  }
  const other = (start: number, end: number) => cut(t.lastIndexOf('<', start - 1), end)
  const none = () => {}
  const tokens = new Tokenizer({ decodeEntities: false }, {
    onopentagname: (start) => { open = start - 1 },
    onopentagend: (end) => cut(open, end),
    onselfclosingtag: (end) => cut(open, end),
    onclosetag: (start, end) => cut(start - 2, t.indexOf('>', end)),
    oncomment: other, ondeclaration: other, onprocessinginstruction: other, oncdata: other,
    onattribdata: none, onattribentity: none, onattribend: none, onattribname: none, onend: none, ontext: none, ontextentity: none,
  })
  tokens.write(t)
  tokens.end()
  return out + t.slice(done)
}
// An attribute that runs, loads or restyles something
const ACTIVE = /[\s/"'](?:on[a-z]+|href|src|srcdoc|action|formaction|style)\s*=/gi
// What is left may still be read as a tag, for example "<<b>script>" without its "<b>": a space after "<" ends that.
// A "<" of maths gets the space too when such an attribute comes later, as in "$a<b$ onclick=go() $>c$": it looks the same as maths.
function noTags(t: string): string {
  const left = cutTags(hideMaths(t)), last = left.lastIndexOf('>')
  let active = -1
  for (const m of left.matchAll(ACTIVE)) active = m.index
  const risky = Math.min(last, active)
  return left.replace(/[<\u0001](?=[a-z!/?])/gi, (lt, at: number) => (lt === '<' ? (at < last ? '< ' : lt) : at < risky ? '< ' : lt)).replaceAll(HIDDEN, '<')
}
// Text from outside is data: no tags, no control characters, bounded.
export function cleanText(v: unknown, max: number): string {
  if (typeof v !== 'string') return ''
  return noTags(v.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f-\u009f‪-‮⁦-⁩]/g, '')).trim().slice(0, max)
}
export function cleanUrl(v: unknown): string | null {
  if (typeof v !== 'string' || v.length > 500) return null
  try {
    const u = new URL(v.trim())
    if (u.protocol !== 'https:' || u.username || u.password || !u.hostname.includes('.')) return null
    return u.href
  } catch { return null }
}

// ---- export ----
const links = (a?: { title: string; url: string }[]) => (a ?? []).filter((x) => cleanUrl(x.url)).map((x) => ({ title: x.title, url: x.url }))

// Only the sources a part of the lesson cites, without the text taken from them, and never the learner's own files.
function citedSources(p: ConceptPack): Pick<PackLesson, 'sources' | 'cites' | 'grounded'> {
  if (!p.grounded && !p.sources) return {}
  const named = new Set((p.cites ?? []).flatMap((c) => c.ids))
  const sources = cleanSources((p.sources ?? []).filter((s) => s.provider !== 'your files' && named.has(s.id))).map(({ extract: _extract, ...s }) => s)
  const cites = cleanCites(p.cites, sources).map(({ quote: _quote, ...c }) => c)
  return { sources, cites, grounded: groundedOf({ rungs: p.rungs, cites }) }
}

export function buildPack(course: Course, packs: Record<string, ConceptPack | undefined>, notes: Record<string, string | undefined>, opt: PackOptions): StudyPack {
  const i = course.intent
  const intent: StudyPack['intent'] = { level: i.level, stage: i.stage, subject: i.subject, region: i.region, topic: i.topic, goal: i.goal }
  if (i.field) intent.field = i.field
  if (opt.includePlace && i.place) intent.place = i.place
  const lessons: Record<string, PackLesson> = {}
  for (const k of course.concepts) {
    const p = packs[k.id]
    if (!p) continue
    lessons[k.id] = {
      context: p.context, needsFirst: p.needsFirst ?? [], ...(p.buildsOn ? { buildsOn: p.buildsOn } : {}),
      rungs: p.rungs.map((r) => {
        const out: PackRung = { rung: r.rung, label: r.label, predict: r.predict, explanation: r.explanation, example: r.example }
        if (r.why) out.why = r.why
        if (r.situation) out.situation = r.situation
        if (r.terms) out.terms = r.terms
        if (r.worked) out.worked = r.worked
        if (r.figure) out.figure = r.figure
        if (r.figures) out.figures = r.figures
        if (r.practical) { const { drill: _drill, ...rest } = r.practical; out.practical = rest }
        return out // items, hints, answers and afterwards-text are deliberately left out
      }),
      misconceptions: p.misconceptions ?? [], ...(p.meetAgain ? { meetAgain: p.meetAgain } : {}), wonder: p.wonder, readNext: p.readNext ?? [],
      ...(p.assumptions ? { assumptions: p.assumptions } : {}), ...citedSources(p),
      ...(p.grounding ? { grounding: links(p.grounding) } : {}), ...(p.web ? { web: p.web.filter((w) => cleanUrl(w.url)).map((w) => ({ title: w.title, url: w.url, fetched: w.fetched })) } : {}),
    }
  }
  const pack: StudyPack = {
    app: PACK_APP, version: PACK_VERSION, createdAt: new Date().toISOString().slice(0, 10), title: course.title, intent,
    ...(course.basis ? { basis: links(course.basis) } : {}),
    concepts: withNeeds(course.concepts).map((k) => ({ id: k.id, title: k.title, oneLine: k.oneLine, ...(k.term ? { term: k.term } : {}), prereqs: k.prereqs, ...(k.links ? { links: k.links } : {}), ...(k.extra ? { extra: true } : {}), ...(k.motive ? { motive: k.motive } : {}), ...(k.visual ? { visual: k.visual } : {}), ...(k.stage ? { stage: k.stage } : {}) })),
    lessons,
  }
  if (opt.includeNotes) {
    const n: Record<string, string> = {}
    for (const k of course.concepts) if (notes[k.id]?.trim()) n[k.id] = notes[k.id]!
    if (Object.keys(n).length) pack.notes = n
  }
  const text = JSON.stringify(pack)
  if (text.length > PACK_MAX_BYTES) throw new Error('This course is too large for one study pack (limit 5 MB).')
  return pack
}

// ---- import ----
const isObj = (v: unknown): v is Rec => typeof v === 'object' && v !== null && !Array.isArray(v)
const arr = (v: unknown, max: number): unknown[] => (Array.isArray(v) ? v.slice(0, max) : [])
const strs = (v: unknown, n: number, len: number) => arr(v, n).map((s) => cleanText(s, len)).filter(Boolean)
const linkList = (v: unknown, n = 20) => arr(v, n).flatMap((x) => {
  if (!isObj(x)) return []
  const url = cleanUrl(x.url)
  return url ? [{ title: cleanText(x.title, 200) || url, url }] : []
})
const bad = (m: string): never => { throw new Error(`This is not a usable study pack: ${m}`) }

// A lesson in a pack is a stranger's text: every teaching field is checked again, and one that is not in order is left out.
const listOf = (v: unknown, n: number) => strs(v, n, TEXT)
function figures(r: Rec): { figure?: Figure; figures?: Figure[] } {
  const figure = cleanFigure(r.figure), list = arr(r.figures, 3).map(cleanFigure).filter((f): f is Figure => !!f)
  return { ...(figure ? { figure } : {}), ...(list.length ? { figures: list } : {}) }
}
const workedList = (v: unknown): Worked[] => arr(v, 4).flatMap((w) => {
  if (!isObj(w)) return []
  const raw = arr(w.steps, 40).filter((x): x is Rec => isObj(x) && !!cleanText(x.do, 600))
  const steps = cleanWorkedSteps(raw.map((x) => ({ ...x, do: cleanText(x.do, 600), why: cleanText(x.why, 600), unit: cleanText(x.unit, 30) })))
    .map((s, i) => (raw[i].unchecked === true ? { ...s, unchecked: true } : s)) // the mark stays, though the calculation behind it is gone
  if (!steps.length) return []
  const figure = cleanFigure(w.figure), unit = cleanText(w.unit, 60), calc = cleanText(w.calc, 400)
  return [{ problem: cleanText(w.problem, TEXT), steps, answer: cleanText(w.answer, TEXT), writeAs: cleanText(w.writeAs, TEXT), ...(figure ? { figure } : {}), ...(unit ? { unit } : {}), ...(calc ? { calc } : {}), ...(w.unchecked === true ? { unchecked: true } : {}) }]
})
function numericalOf(v: unknown): Practical['numerical'] {
  const n = cleanNumerical(v)
  if (!n) return undefined
  const t = (x: string) => cleanText(x, 600)
  return { ...n, problem: t(n.problem), unit: t(n.unit), steps: n.steps.map((s) => ({ ...s, text: t(s.text), unit: t(s.unit) })), sensitivity: n.sensitivity.map((s) => ({ ...s, sym: t(s.sym), meaning: t(s.meaning), text: t(s.text) })) }
}
function exampleOf(v: unknown): Practical['example'] {
  if (!isObj(v)) return undefined
  const problem = cleanText(v.problem, TEXT), calc = cleanText(v.calc, 400), answer = v.answer
  if (!problem || typeof answer !== 'number' || !Number.isFinite(answer) || !calcMatches(calc, answer)) return undefined // as when it was written: the arithmetic must check out
  return { problem, steps: listOf(v.steps, 40), answer, unit: cleanText(v.unit, 60), calc }
}
function practicalOf(p: Rec): Omit<Practical, 'drill'> {
  const latex = cleanLatex(p.latex, 1500), numerical = numericalOf(p.numerical), example = exampleOf(p.example)
  const extra: Partial<Practical> = {}
  for (const k of ['assumptions', 'limits', 'consider'] as const) { const l = listOf(p[k], 20); if (l.length) extra[k] = l }
  return {
    formula: cleanText(p.formula, 400), ...(latex ? { latex } : {}), why: cleanText(p.why, TEXT), derivation: listOf(p.derivation, 40),
    symbols: arr(p.symbols, 30).flatMap((s) => (isObj(s) ? [{ sym: cleanText(s.sym, 40), meaning: cleanText(s.meaning, 1000), unit: cleanText(s.unit, 40) }] : [])),
    factors: arr(p.factors, 20).flatMap((s) => (isObj(s) ? [{ name: cleanText(s.name, 300), effect: cleanText(s.effect, TEXT) }] : [])),
    ...extra, ...(numerical ? { numerical } : {}), ...(example ? { example } : {}),
  }
}
function sourcesOf(l: Rec, rungs: PackRung[]): Pick<PackLesson, 'sources' | 'cites' | 'grounded'> {
  if (l.sources === undefined && l.grounded === undefined) return {}
  const sources = cleanSources(arr(l.sources, 40), 40).filter((s) => s.provider !== 'your files' && cleanUrl(s.url)).map(({ extract: _extract, pdfUrl, licence, ...s }) => ({
    ...s, title: cleanText(s.title, 200), authors: s.authors.map((a) => cleanText(a, 80)), ...(cleanUrl(pdfUrl) ? { pdfUrl } : {}), licence: { code: licence.code, ...(cleanUrl(licence.url) ? { url: licence.url } : {}) },
  }))
  const cites = cleanCites(l.cites, sources).map(({ quote: _quote, ...c }) => c)
  return { sources, cites, grounded: groundedOf({ rungs: rungs.map((r) => ({ ...r, items: [] })), cites }) }
}

export function parsePack(text: string): StudyPack {
  if (text.length > PACK_MAX_BYTES) throw new Error('This file is too large to be a study pack (limit 5 MB).')
  let raw: unknown
  try { raw = JSON.parse(text) } catch { throw new Error('This file is not readable as a study pack.') }
  return validatePack(raw)
}

export function validatePack(raw: unknown): StudyPack {
  if (!isObj(raw) || raw.app !== PACK_APP) return bad('wrong file type.')
  if (typeof raw.version !== 'number' || !Number.isInteger(raw.version) || raw.version < 1) return bad('no valid version.')
  if (raw.version > PACK_VERSION) throw new Error('This study pack was made by a newer version of LearnOS. Update the app first.')
  const title = cleanText(raw.title, 200)
  if (!title) return bad('no title.')
  if (!isObj(raw.intent)) return bad('no subject information.')
  const it = raw.intent
  const subject = cleanText(it.subject, 120)
  if (!subject) return bad('no subject.')
  if (!STAGES.includes(it.stage as Stage)) return bad('no valid learner stage, so the pack cannot guess one.') // never default silently
  const intent: StudyPack['intent'] = {
    level: cleanText(it.level, 120), stage: it.stage as Stage, subject,
    region: cleanText(it.region, 80), topic: cleanText(it.topic, 200) || title, goal: cleanText(it.goal, 300),
  }
  const field = cleanText(it.field, 120); if (field) intent.field = field
  const place = cleanText(it.place, 200); if (place) intent.place = place
  if (!Array.isArray(raw.concepts) || raw.concepts.length === 0) return bad('no concepts.')
  if (raw.concepts.length > MAX_CONCEPTS) return bad(`more than ${MAX_CONCEPTS} concepts.`)
  const ids = new Set<string>()
  const concepts: OutlineConcept[] = []
  for (const c of raw.concepts) {
    if (!isObj(c)) return bad('a concept is damaged.')
    const id = cleanText(c.id, 80)
    const t = cleanText(c.title, 200)
    if (!id || !t) return bad('a concept has no id or title.')
    if (ids.has(id)) return bad('two concepts share an id.')
    ids.add(id)
    const visual = VISUALS.find((v) => v === c.visual), stage = cleanText(c.stage, 80)
    const from = isObj(c.motive) ? cleanText(c.motive.from, 80) : '', limit = isObj(c.motive) ? cleanText(c.motive.limit, 200) : ''
    concepts.push({ id, title: t, oneLine: cleanText(c.oneLine, 400), ...(cleanText(c.term, 120) ? { term: cleanText(c.term, 120) } : {}), prereqs: strs(c.prereqs, 20, 80), ...(c.extra === true ? { extra: true } : {}), ...(visual ? { visual } : {}), ...(stage ? { stage } : {}), ...(from && limit ? { motive: { from, limit } } : {}) })
    const ln = arr(c.links, 20).flatMap((l) => (isObj(l) && LINK_KINDS.includes(l.kind as LinkKind) ? [{ to: cleanText(l.to, 80), kind: l.kind as LinkKind }] : []))
    if (ln.length) concepts[concepts.length - 1].links = ln
  }
  for (const c of concepts) {
    c.prereqs = c.prereqs.filter((p) => ids.has(p) && p !== c.id)
    if (c.motive && (!ids.has(c.motive.from) || c.motive.from === c.id)) delete c.motive
    if (c.links) { c.links = c.links.filter((l) => ids.has(l.to) && l.to !== c.id); if (!c.links.length) delete c.links }
  }
  const lessons: Record<string, PackLesson> = {}
  if (raw.lessons !== undefined && !isObj(raw.lessons)) return bad('the lessons are damaged.')
  for (const [id, l] of Object.entries((raw.lessons as Rec | undefined) ?? {})) {
    if (!ids.has(id)) continue
    if (!isObj(l)) return bad('a lesson is damaged.')
    const rungs: PackRung[] = []
    for (const r of arr(l.rungs, 8)) {
      if (!isObj(r)) return bad('a lesson step is damaged.')
      const explanation = cleanText(r.explanation, TEXT)
      if (!explanation || typeof r.rung !== 'number' || !Number.isInteger(r.rung) || r.rung < 0 || r.rung > 20) return bad('a lesson step is incomplete.')
      const out: PackRung = { rung: r.rung, label: cleanText(r.label, 120), predict: cleanText(r.predict, 1000), explanation, example: cleanText(r.example, TEXT), ...figures(r) }
      const why = cleanText(r.why, TEXT); if (why) out.why = why
      const situation = cleanText(r.situation, 240); if (situation) out.situation = situation
      const terms = arr(r.terms, 20).flatMap((t) => (isObj(t) && cleanText(t.term, 300) && cleanText(t.plain, TEXT) ? [{ term: cleanText(t.term, 300), plain: cleanText(t.plain, TEXT) }] : []))
      if (terms.length) out.terms = terms
      const worked = workedList(r.worked); if (worked.length) out.worked = worked
      if (isObj(r.practical)) out.practical = practicalOf(r.practical)
      rungs.push(out)
    }
    lessons[id] = {
      context: cleanText(l.context, 2000), needsFirst: strs(l.needsFirst, 20, 200), ...(l.buildsOn ? { buildsOn: strs(l.buildsOn, 20, 200) } : {}), rungs,
      misconceptions: arr(l.misconceptions, 20).flatMap((m) => (isObj(m) ? [{ wrong: cleanText(m.wrong, 600), fix: cleanText(m.fix, 800) }] : [])),
      ...(l.meetAgain ? { meetAgain: strs(l.meetAgain, 20, 200) } : {}), wonder: cleanText(l.wonder, 800), readNext: strs(l.readNext, 20, 200),
      grounding: linkList(l.grounding), ...(strs(l.assumptions, 5, 200).length ? { assumptions: strs(l.assumptions, 5, 200) } : {}), ...sourcesOf(l, rungs),
      web: arr(l.web, 20).flatMap((w) => { const u = isObj(w) ? cleanUrl(w.url) : null; return isObj(w) && u ? [{ title: cleanText(w.title, 200) || u, url: u, fetched: /^\d{4}-\d{2}-\d{2}$/.test(String(w.fetched)) ? String(w.fetched) : '' }] : [] }),
    }
  }
  const notes: Record<string, string> = {}
  if (isObj(raw.notes)) for (const [id, n] of Object.entries(raw.notes)) if (ids.has(id) && cleanText(n, 20000)) notes[id] = cleanText(n, 20000)
  return { app: PACK_APP, version: PACK_VERSION, createdAt: cleanText(raw.createdAt, 20), title, intent, basis: linkList(raw.basis), concepts, lessons, ...(Object.keys(notes).length ? { notes } : {}) }
}

// Turns a validated pack into a brand-new course with new ids. Lessons carry no questions: the receiver's own model writes those on demand.
export function instantiatePack(p: StudyPack, now = Date.now()): { course: Course; packs: ConceptPack[]; notes: Record<string, string> } {
  const cid = `p${now.toString(36)}${Math.random().toString(36).slice(2, 6)}`
  const map = new Map(p.concepts.map((k, i) => [k.id, `${cid}.${i + 1}`]))
  const concepts: OutlineConcept[] = p.concepts.map((k) => ({
    id: map.get(k.id)!, title: k.title, oneLine: k.oneLine, ...(k.term ? { term: k.term } : {}), prereqs: k.prereqs.map((x) => map.get(x)!), ...(k.extra ? { extra: true } : {}), ...(k.visual ? { visual: k.visual } : {}), ...(k.stage ? { stage: k.stage } : {}), ...(k.motive ? { motive: { from: map.get(k.motive.from)!, limit: k.motive.limit } } : {}),
    ...(k.links ? { links: k.links.map((l) => ({ to: map.get(l.to)!, kind: l.kind })) } : {}),
  }))
  const intent: Intent = { ...p.intent }
  const course: Course = { id: cid, subject: p.intent.subject, ...(p.intent.field ? { field: p.intent.field } : {}), query: p.title, title: p.title, intent, concepts, addedFromClass: {}, createdAt: now, lastActiveAt: now, ...(p.basis?.length ? { basis: p.basis } : {}) }
  const packs: ConceptPack[] = []
  const notes: Record<string, string> = {}
  for (const k of p.concepts) {
    const l = p.lessons[k.id]
    const id = map.get(k.id)!
    if (l) packs.push({ id, title: k.title, context: l.context, needsFirst: l.needsFirst, ...(l.buildsOn ? { buildsOn: l.buildsOn } : {}), rungs: l.rungs.map((r) => ({ ...r, items: [] })), misconceptions: l.misconceptions, ...(l.meetAgain ? { meetAgain: l.meetAgain } : {}), wonder: l.wonder, readNext: l.readNext, ...(l.grounding?.length ? { grounding: l.grounding } : {}), ...(l.web?.length ? { web: l.web } : {}), ...(l.assumptions ? { assumptions: l.assumptions } : {}), ...(l.grounded ? { sources: l.sources, cites: l.cites, grounded: l.grounded, matchedAt: now } : {}), meta: { promptVersion: 'imported-pack', at: now } })
    if (p.notes?.[k.id]) notes[id] = p.notes[k.id]
  }
  return { course, packs, notes }
}
