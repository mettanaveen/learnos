import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { fieldOf } from './types.ts'
import { buildStages } from './engine/stages.ts'
import type { Ask, CardState, Clarification, ConceptPack, Course, Evidence, Outline, OutlineConcept, Depth } from './types.ts'
import { loadProfile } from './profile.ts'
import { lazyNow } from './lazyNow.ts'
import { OPEN_CONCEPT_EVENT, getConcept, getStatus, extendOutline, readUrl, type Status } from './api.ts'
import { NO_SOURCE_ASK_ID } from './engine/nosourceAsk.ts'
import { takePickedFile, LINK_PREFIX, FILE_PREFIX } from './components/AskPanel.tsx'
import { compactForPlan } from './engine/compact.ts'
import { courseConcepts } from './courseConcepts.ts'
import { debugOn, loadDemo, saveDemo } from './store.ts'
import {
  addEvidence, setAside, askPersist, engineReady, getResume, type Resume, putResume, courseIdOf, getCursor, getPack, getProgress, listCourses, loadAllEvidence, listArchived, deleteCourse, deletedCourses,
  countSteps, markSkipped, migrateOnce, markTried, putCourse, replacePack, saveCourse as storeCourse, savePack, saveProgress, openedLesson,
} from './db.ts'
import { ceilingOf, depthOf } from './engine/levels.ts'
import { withNeeds } from './engine/needs.ts'
import { DEFAULT_CONFIG, DEMO_CONFIG, started, onwardFrom, unmetPrereqs as gate } from './engine/depth.ts'
import { backList, counting, isAside, sameAnswer } from './engine/aside.ts'
import type { SetAside } from './components/Contest.tsx'
import { isSettled, wasTried } from './engine/complete.ts'
const Overview = lazy(() => import('./components/Overview.tsx'))
import DiskNotice from './components/DiskNotice.tsx'
import ErrorBoundary from './components/ErrorBoundary.tsx'
import { stickList } from './engine/stick.ts'
import SharedView, { GuestBar } from './components/SharedView.tsx'
const MixedReview = lazy(() => import('./components/MixedReview.tsx'))
const Stick = lazy(() => import('./components/Stick.tsx'))
import type { Missing, Reteach, Weak } from './api.ts'
import { getTeach, putTeach } from './db.ts'
import { markRenewFailed, rebuildLesson, renewFailedAt, staleLesson } from './rebuild.ts'
const ConceptCard = lazyNow(() => import('./components/ConceptCard.tsx')) // the biggest screen: fetched right after the first one shows
const CourseView = lazy(() => import('./components/CourseView.tsx'))
import Home from './components/Home.tsx'
const Book = lazy(() => import('./components/Book.tsx'))
const DevLog = lazy(() => import('./components/DevLog.tsx'))
import QuickSwitch from './components/QuickSwitch.tsx'
import Contents from './components/Contents.tsx'
import { OnlineBadge, ServerBanner, UpdateNotice } from './components/NetStatus.tsx'
import Dock from './components/Dock.tsx'
import type { Recent } from './components/Dock.tsx'
const Setup = lazy(() => import('./components/Setup.tsx'))
const Settings = lazy(() => import('./components/Settings.tsx'))
import ArchiveDialog from './components/ArchiveDialog.tsx'
import { AgeGate } from './components/AgeGate.tsx'
const Legal = lazy(() => import('./components/Legal.tsx'))
const FieldView = lazy(() => import('./components/FieldView.tsx'))
import { setCrashView } from './crash.ts'
import NotFound from './components/NotFound.tsx'
import { pageNotFound, resolveView } from './route.ts'
import { useNav } from './nav.ts'
const You = lazy(() => import('./components/You.tsx'))
import { changedOutside, notePatch, checkSaved, restoreFromDisk, startAutosave, syncOnStart } from './localdata.ts'
import { EXAM_DATE_ASK_ID } from './engine/intakeasks.ts'
import { parseDate } from './engine/intake.ts'
import { mergeGrounding, wantsBookAsk, bookAsk, BOOK_ASK_ID, groundedOf } from './engine/grounding.ts'
import type { ConceptPack as Pack, PartCite, Source } from './types.ts'
import { cardLoaded, newerRow, pendingAsksOf, pickResume, prepareResume } from './resume.ts'
import { replanCourse } from './replan.ts'
import { answersOf, mergeClarifications, toClarifications } from './engine/syllabusmap.ts'
import { stripMath } from './engine/latex.ts'
import { buildTaught, knownBefore } from './engine/taught.ts'
import { syncNow } from './clock.ts'
import { beforeReload, onWaiting, retryNow } from './saving.ts'
import { UnusedAnswer } from './components/CheckThese.tsx'
import { followErase } from './erase.ts'
import { deleteCourseDocs, eraseDeletedDocs } from './engine/docstore.ts'
import { normTitle, repairCourse } from '../server/outline.ts'
import { matchShelf } from './engine/shelfmatch.ts'

type View = { name: 'home' } | { name: 'you' } | { name: 'mixed'; next?: { courseId: string; conceptId: string } } | { name: 'stick'; conceptId?: string; back?: true } | { name: 'field'; field: string } | { name: 'course'; courseId: string } | { name: 'book'; courseId: string } | { name: 'card'; courseId: string; conceptId: string }

const loading = <p className="muted" role="status">Loading…</p>

// Nothing is read or stored before the learner has said that they are old enough: the app itself starts after that.
export default function App() {
  const [adult, setAdult] = useState(() => localStorage.getItem('learnos.age13') === '1')
  const [hash, setHash] = useState(location.hash)
  useEffect(() => {
    const f = () => setHash(location.hash)
    window.addEventListener('hashchange', f)
    return () => window.removeEventListener('hashchange', f)
  }, [])
  if (adult) return <Main />
  if (hash === '#/privacy') return <Suspense fallback={loading}><Legal /></Suspense>
  if (hash === '#/shared') return <SharedView />
  return <AgeGate onYes={() => { localStorage.setItem('learnos.age13', '1'); setAdult(true) }} />
}

const STEP = ['Notice', 'Name', 'Explain']
class LeftOut extends Error { constructor(steps: number[]) { super(`The AI left out ${steps.map((r) => `“${STEP[r]}”`).join(' and ')}.`) } }

function Main() {
  const [status, setStatus] = useState<Status | null>(null)
  const [ready, setReady] = useState(false)
  const [courses, setCourses] = useState<Course[]>([])
  const [answers, setAnswers] = useState<Evidence[]>([]) // every answer given
  const evidence = useMemo(() => counting(answers), [answers]) // the ones that count
  const aside = useMemo(() => answers.filter(isAside), [answers]) // the ones the learner set aside: kept, shown, and left out of everything that judges
  const [demo, setDemo] = useState(loadDemo())
  const [view, setView] = useState<View>({ name: 'home' })
  const shown = useRef(view) // the page on screen: every press makes a new one
  useEffect(() => { shown.current = view }, [view])
  const [packs, setPacks] = useState<Record<string, ConceptPack>>({})
  const [initial, setInitial] = useState<Record<string, CardState | null>>({})
  const [cursor, setCur] = useState<{ courseId: string; conceptId: string } | null>(null)
  const [cursorState, setCursorState] = useState<CardState | null>(null)
  const [loadingId, setLoadingId] = useState<string | null>(null)
  const [loadErr, setLoadErr] = useState<Record<string, string>>({})
  const [unusedAnswer, setUnusedAnswer] = useState<Record<string, string>>({}) // a course or topic whose plan or lesson could not be written again with an answer: why, or '' while it is tried again
  const [stepsErr, setStepsErr] = useState<Record<string, string>>({}) // the next steps of a topic: '' while they are written, else why they could not be
  const [showLog, setShowLog] = useState(location.hash === '#/log')
  const [showLegal, setShowLegal] = useState(location.hash === '#/privacy')
  const [showShared, setShowShared] = useState(location.hash === '#/shared')
  const [dbOk, setDbOk] = useState(true)
  const [unsavedText, setUnsavedText] = useState(false) // a note, draft or drawing waits for another try
  useEffect(() => onWaiting(setUnsavedText), [])
  useEffect(followErase, [])
  const [lost, setLost] = useState(() => pageNotFound(location.pathname, location.hash))
  const coursesRef = useRef<Course[]>([])
  coursesRef.current = courses
  // The one way to change the course list: the ref moves first, so a following read in the same tick sees it.
  const commitCourses = (next: Course[] | ((cs: Course[]) => Course[])) => { coursesRef.current = typeof next === 'function' ? next(coursesRef.current) : next; setCourses(coursesRef.current) }
  // Shows and stores a changed course. `base` is the one it was made from: only the difference is written, and what another tab added meanwhile then shows here too.
  const saveCourse = async (next: Course, base: Course) => {
    commitCourses((cs) => cs.map((x) => (x.id === next.id ? next : x)))
    await storeCourse(next, base, (got) => commitCourses((cs) => cs.map((x) => (x === next ? got : x)))) // changed again meanwhile: that write brings it
  }
  const paneRef = useRef<HTMLElement>(null)
  const [searchOpen, setSearchOpen] = useState(false)
  const [archiveOpen, setArchiveOpen] = useState(false)
  const [tabs, setTabs] = useState<Record<string, 'learn' | 'understand' | 'transfer' | 'apply'>>({})
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [settingsSeen, setSettingsSeen] = useState(false) // Settings is loaded the first time it is opened, then kept
  useEffect(() => { if (settingsOpen) setSettingsSeen(true) }, [settingsOpen])
  const [recentOpen, setRecentOpen] = useState(false)
  const [name, setName] = useState(() => localStorage.getItem('learnos.name') ?? '')
  const [recent, setRecent] = useState<{ courseId: string; conceptId?: string; field?: string }[]>(() => { try { const l = JSON.parse(localStorage.getItem('learnos.recent') ?? '[]'); return Array.isArray(l) ? l.filter((r) => typeof r?.courseId === 'string') : [] } catch { return [] } })
  useEffect(() => {
    if ((localStorage.getItem('learnos.name') ?? '') === name) return
    localStorage.setItem('learnos.name', name)
    changedOutside()
  }, [name])
  useEffect(() => {
    // where we have been, for Recents (Back is in nav.ts)
    if (view.name === 'home' || view.name === 'you' || view.name === 'mixed' || view.name === 'stick') return
    const e = view.name === 'field' ? { courseId: '', field: view.field } : view.name === 'card' ? { courseId: view.courseId, conceptId: view.conceptId } : { courseId: view.courseId }
    setRecent((r) => {
      const next = [e, ...r.filter((x) => !(x.courseId === e.courseId && x.conceptId === e.conceptId && x.field === e.field))].slice(0, 8)
      localStorage.setItem('learnos.recent', JSON.stringify(next))
      return next
    })
  }, [view])
  useEffect(() => {
    // Save the exact view on every change, Home included: reload reopens here. Not before boot has restored the saved view, or it would overwrite it with Home.
    if (!ready) return
    const e: Omit<Resume, 'at'> = view.name === 'home' || view.name === 'mixed' ? { view: 'home' } : view.name === 'you' || view.name === 'stick' ? { view: 'you' } : view.name === 'field' ? { field: view.field } : view.name === 'book' ? { view: 'book', courseId: view.courseId } : view.name === 'card' ? { courseId: view.courseId, conceptId: view.conceptId } : { courseId: view.courseId, ...(tabs[view.courseId] ? { tab: tabs[view.courseId] } : {}) }
    if (settingsOpen) e.settings = true
    const at = Date.now()
    try { localStorage.setItem('learnos.resume', JSON.stringify({ ...e, at })) } catch { /* ignore */ }
    putResume({ ...e, at }).then((rec) => notePatch({ resume: rec })).catch(() => {})
  }, [view, tabs, settingsOpen, ready])
  const [focus, setFocus] = useState(false) // full screen cannot survive a reload, so neither does focus
  useEffect(() => {
    localStorage.setItem('learnos.focus', focus ? '1' : '0')
  }, [focus])
  // Focus is real full screen (like F11). Browsers only allow it from a click, so it is entered by the button, never on reload.
  const toggleFocus = () => {
    const next = !focus
    setFocus(next)
    if (next) document.documentElement.requestFullscreen?.().catch(() => {}) // still a calm one-column page if the browser refuses
    else if (document.fullscreenElement) document.exitFullscreen().catch(() => {})
  }
  useEffect(() => {
    const f = () => { if (!document.fullscreenElement) setFocus(false) } // Esc or F11 leaves focus too
    document.addEventListener('fullscreenchange', f)
    return () => document.removeEventListener('fullscreenchange', f)
  }, [])
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); setSearchOpen(true) }
      // Esc leaves focus, but an open dialog gets the key first
      if (e.key === 'Escape' && !document.querySelector('dialog[open]')) { setFocus(false); if (document.fullscreenElement) document.exitFullscreen().catch(() => {}) }
    }
    window.addEventListener('keydown', k)
    return () => window.removeEventListener('keydown', k)
  }, [])
  const inflight = useRef(new Set<string>())
  const mergeQ = useRef(new Map<string, Promise<unknown>>())
  const serial = (id: string, fn: () => Promise<void>) => { const run = (mergeQ.current.get(id) ?? Promise.resolve()).catch(() => {}).then(fn); mergeQ.current.set(id, run); return run.finally(() => { if (mergeQ.current.get(id) === run) mergeQ.current.delete(id) }) }
  const attempted = useRef(new Set<string>()) // next-topic first steps already prepared this session
  const retries = useRef(new Map<string, number>()) // failed writes per concept:step, capped at 2 a session
  const leftOut = useRef(new Set<string>()) // concept:step the writer left out although every topic has it (Name, Explain): asked for by itself next
  const [steppedBack, setSteppedBack] = useState<{ conceptId: string; from: string; title: string } | null>(null) // sent to a prerequisite by the 3-strike breaker
  // Fundamentals cannot be skipped: no way past the lock. A topic already started stays open, also when its only answer was set aside.
  const unmetPrereqs: typeof gate = (all, c, id, cfg, assume) => (started(aside, id) ? [] : gate(all, c, id, cfg, assume))
  const timer = useRef<number | null>(null)
  const latest = useRef<{ id: string; s: CardState } | null>(null)

  const refreshStatus = useCallback(() => getStatus().then((s) => { try { localStorage.setItem('learnos.status', JSON.stringify(s)) } catch { /* ignore */ } setStatus(s) }).catch(() => {
    // Any failure (offline, server error, odd reply): keep the last good setup so saved lessons open instead of the setup screen. A failed reply is never saved.
    let last: Status | null = null
    try { last = JSON.parse(localStorage.getItem('learnos.status') ?? 'null') } catch { /* ignore */ }
    setStatus(last?.configured === true ? last : { configured: false, provider: null, model: null })
  }), [])
  useEffect(() => {
    refreshStatus()
  }, [refreshStatus])
  useEffect(() => {
    const f = () => { setShowLog(location.hash === '#/log'); setShowLegal(location.hash === '#/privacy'); setShowShared(location.hash === '#/shared'); setLost(pageNotFound(location.pathname, location.hash)) }
    window.addEventListener('hashchange', f)
    return () => window.removeEventListener('hashchange', f)
  }, [])

  // Boot: open the on-device database, migrate older data once, load everything.
  useEffect(() => {
    let stopSave = () => {}
    let gone = false
    ;(async () => {
      try {
        await checkSaved()
        if (await restoreFromDisk()) return // a saved copy on this computer is being restored; the page reloads
        if (await syncOnStart()) return // the other device saved newer progress: it was taken or merged, and the page reloads at that position
        await migrateOnce()
        const [cs, ev, cur] = await Promise.all([listCourses(), loadAllEvidence(), getCursor(), engineReady()])
        commitCourses(cs)
        // Pick up where the learner left off: the most recent course, lesson or field.
        let local: Resume | undefined
        try { local = JSON.parse(localStorage.getItem('learnos.resume') ?? 'null') ?? undefined } catch { /* ignore */ }
        const r0 = pickResume(newerRow(await getResume(), local), recent) // the position saved in the database (it travels to the other device), else this browser's list
        let home = false // the error page asked for Home, not for the place that could not be drawn
        try { home = !!sessionStorage.getItem('learnos.starthome'); sessionStorage.removeItem('learnos.starthome') } catch { /* as usual */ }
        if (r0 && !home && location.hash !== '#/log' && location.hash !== '#/privacy') {
          const t = await prepareResume(r0, cs, getProgress) // a lesson's saved rung, guess and draft are loaded BEFORE its card is drawn
          if (shown.current !== view) { /* something was pressed meanwhile: the learner is left where they are */ }
          else if (t) { const ini = t.initial; if (ini) setInitial((m) => ({ ...m, [ini[0]]: ini[1] })); setView(t.view); if (r0.tab && t.view.name === 'course' && /^[a-z]+$/.test(r0.tab)) { const cid = t.view.courseId; setTabs((m) => ({ ...m, [cid]: r0.tab as 'learn' })) }; if (r0.settings) setSettingsOpen(true) }
          else setRecent((r) => { const next = r.slice(1); try { localStorage.setItem('learnos.recent', JSON.stringify(next)) } catch { /* ignore */ } return next }) // stale: drop it and stay on Home
        }
        listArchived().then(setArchived).catch(() => {})
        setAnswers(ev)
        setCur(cur)
        if (cur) setCursorState(await getProgress(cur.conceptId))
        deletedCourses().then(eraseDeletedDocs).catch(() => {}) // tried again at the next start
        askPersist()
        stopSave = startAutosave()
      } catch {
        setDbOk(false)
      }
      if (gone) stopSave()
      setReady(true)
    })()
    return () => { gone = true; stopSave() }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const flush = useCallback(() => {
    if (timer.current) window.clearTimeout(timer.current)
    timer.current = null
    const l = latest.current
    if (l) {
      latest.current = null
      const stored = saveProgress(l.id, l.s, (rec) => notePatch({ progress: rec }))
      notePatch({ progress: { conceptId: l.id, courseId: courseIdOf(l.id), state: l.s, updatedAt: syncNow() } as { conceptId: string } })
      return stored
    }
  }, [])
  useEffect(() => beforeReload(flush), [flush])
  useEffect(() => {
    const f = () => { void retryNow(); flush() }
    window.addEventListener('pagehide', f)
    document.addEventListener('visibilitychange', f)
    return () => {
      window.removeEventListener('pagehide', f)
      document.removeEventListener('visibilitychange', f)
    }
  }, [flush])

  const onProgress = useCallback(
    (conceptId: string, s: CardState) => {
      latest.current = { id: conceptId, s }
      setCursorState(s)
      if (timer.current) window.clearTimeout(timer.current)
      timer.current = window.setTimeout(flush, 350)
    },
    [flush],
  )

  const [archived, setArchived] = useState<Course[]>([])
  const findCourse = (id: string) => courses.find((c) => c.id === id)

  // Fetch (or extend) a concept's lesson and keep it on the device. Returns how many practice items were added.
  const ensure = useCallback(
    async (course: Course, c: OutlineConcept, rungs: number[], force = false, asked: string[] = [], itemCount?: number, weak?: Weak, reteach?: Reteach): Promise<number> => {
      const key = `${c.id}:${rungs.join(',')}`
      if (rungs.includes(0)) setLoadErr(({ [c.id]: _old, ...rest }) => rest) // working on it again: the old error goes at once
      if (!force && inflight.current.has(key)) return 0
      inflight.current.add(key)
      try {
        const idx = course.concepts.findIndex((x) => x.id === c.id)
        // More questions: send what the learner read on this rung, so new items are checked against it (no answers inside).
        const held = reteach ? null : await getPack(c.id).catch(() => null)
        const read = (asked.length > 0 || force) && rungs.length === 1 ? held?.rungs.find((r) => r.rung === rungs[0]) : undefined // also a step with no questions yet (from a study pack)
        const taught = held && read ? buildTaught(read, held, weak?.wrong.map((w) => w.learnerAnswer).filter(Boolean)) : undefined
        // Teach-before-ask: the server drops questions that use a later concept's term, or one an earlier concept did not teach (it never sends these lists to the model).
        const later = course.concepts.slice(idx + 1).flatMap((x) => [x.title, x.term ?? '']).filter(Boolean)
        const known = knownBefore(held, Math.min(...rungs), await Promise.all(course.concepts.slice(0, idx).map((x) => getPack(x.id).catch(() => null))))
        const outcomes = (course.syllabus?.outcomes ?? []).filter((o) => c.outcomes?.includes(o.id)).map((o) => o.text)
        const answers = answersOf(course.clarifications)
        const profile = await loadProfile(c.id)
        const write = (steps: number[]) => getConcept(course.intent, course.title, c, course.concepts.slice(0, idx), steps, asked, itemCount, weak, profile, depthOf(course), reteach, taught, { later, earlierTerms: known.terms, ...(asked.length ? {} : { read: known.read }), outcomes, answers })
        const fresh = await write(rungs)
        if (rungs.includes(0) && !asked.length && !taught && !fresh.rungs.some((r) => r.rung === 0)) { // no lesson without its first step: once more by itself, before anything is stored
          const first = (await write([0])).rungs.filter((r) => r.rung === 0)
          if (!first.length) throw new Error('The AI left out the first step.')
          fresh.rungs = [...first, ...fresh.rungs]
        }
        if (fresh.asks?.length) { // the lesson is here anyway; its questions wait in "Check these" and survive a reload
          const cur = coursesRef.current.find((x) => x.id === course.id)
          const known = new Set([...(cur?.pendingAsks ?? []).map((a) => a.id + (a.conceptId ?? '')), ...(cur?.clarifications ?? []).map((x) => x.askId + (x.conceptId ?? ''))])
          const add = fresh.asks.filter((a) => !known.has(a.id + (a.conceptId ?? '')))
          if (cur && add.length) { const nx: Course = { ...cur, pendingAsks: [...(cur.pendingAsks ?? []), ...add].slice(0, 9) }; await saveCourse(nx, cur) }
        }
        delete fresh.asks
        const wanted = fresh.rungs.filter((r) => rungs.includes(r.rung))
        const added = wanted.reduce((n, r) => n + r.items.length, 0)
        let missing: number[] = [] // steps every topic has that the writer left out: they stay open, and are asked for once more (see stepsToWrite)
        await serial(c.id, async () => { // read-merge-write per concept in turn, so two lessons finishing together never overwrite each other
          const old = reteach ? null : (await getPack(c.id)) ?? null // a rewrite stands alone: it replaces the stored lesson
          let merged: ConceptPack
          if (!old) merged = { ...fresh, rungs: wanted }
          else {
            const by = new Map(old.rungs.map((r) => [r.rung, r]))
            for (const r of wanted) {
              const have = by.get(r.rung)
              by.set(r.rung, have ? { ...have, items: [...have.items, ...r.items] } : r)
            }
            merged = { ...old, rungs: [...by.values()].sort((a, b) => a.rung - b.rung), buildsOn: [...new Set([...(old.buildsOn ?? []), ...(fresh.buildsOn ?? [])])].slice(0, 3), ...(old.assumptions || fresh.assumptions ? { assumptions: old.assumptions ?? fresh.assumptions } : {}), ...(fresh.grounded ? { ...mergeGrounding(old, fresh, wanted.map((r) => r.rung)), grounded: old.grounded ?? fresh.grounded } : {}) }
            if (merged.grounded) merged.grounded = groundedOf(merged)
          }
          missing = asked.length ? [] : rungs.filter((r) => r < 3 && !merged.rungs.some((x) => x.rung === r))
          const done = rungs.filter((r) => !missing.includes(r))
          for (const r of rungs) { const k = `${c.id}:${r}`; if (!missing.includes(r)) { leftOut.current.delete(k); retries.current.delete(k) } else { retries.current.set(k, leftOut.current.has(k) ? 2 : 1); leftOut.current.add(k) } }
          await (reteach ? replacePack(merged, done) : savePack(merged))
          if (!force && wanted.length) await countSteps(c.id)
          if (!reteach) await markTried(c.id, done, merged.meta?.at) // asked once: a formula step the writer left out is not asked for again
          setPacks((prev) => ({ ...prev, [c.id]: merged })) // last: the next steps to write are chosen from here
        })
        if (missing.length && !force) throw new LeftOut(missing)
        return added
      } catch (e: any) {
        if (rungs.includes(0) && !force) setLoadErr((prev) => ({ ...prev, [c.id]: e.message }))
        throw e
      } finally {
        inflight.current.delete(key)
      }
    },
    [],
  )

  // The background source match finished for a lesson: keep it, and (in code, once per course) ask for a course book when few parts could be matched.
  const saveGrounding = useCallback(async (course: Course, conceptId: string, got: { cites: PartCite[]; sources: Source[] } | null) => {
    await serial(conceptId, async () => {
      const old = await getPack(conceptId)
      if (!old) return
      const merged: Pack = { ...old, ...(got ? { cites: got.cites, sources: got.sources } : {}), matchedAt: Date.now() }
      if (merged.grounded) merged.grounded = groundedOf(merged)
      await savePack(merged)
      setPacks((prev) => ({ ...prev, [conceptId]: merged }))
      const cur = coursesRef.current.find((x) => x.id === course.id)
      if (cur && wantsBookAsk(merged) && ![...(cur.pendingAsks ?? []), ...(cur.clarifications ?? []).map((x) => ({ id: x.askId }))].some((a) => a.id === BOOK_ASK_ID)) {
        const nx: Course = { ...cur, pendingAsks: [...(cur.pendingAsks ?? []), bookAsk(conceptId)].slice(0, 9) }
        await saveCourse(nx, cur)
      }
    })
  }, [])

  // Answers to "Check these": stored on the course, then the step is run again with them (the plan for outline questions, the lesson for lesson questions).
  async function answerAsks(c0: Course, asks: Ask[], answers: Record<string, string>) {
    const c = coursesRef.current.find((x) => x.id === c0.id) ?? c0
    const cl = toClarifications(asks, answers)
    let next: Course = { ...c, clarifications: mergeClarifications(c.clarifications, cl), pendingAsks: (c.pendingAsks ?? []).filter((a) => !asks.some((x) => x.id === a.id && (x.conceptId ?? '') === (a.conceptId ?? ''))) }
    if (!next.pendingAsks?.length) delete next.pendingAsks
    let base = c
    const put = async (n: Course) => { const from = base; base = n; await saveCourse(n, from) }
    // "I will paste a link" / "I will upload a file": the source is added to the course first (an error leaves the question open); "Continue without" rebuilds nothing.
    const ns = answers[NO_SOURCE_ASK_ID] ?? ''
    let gotSource = false
    if (asks.some((a) => a.id === NO_SOURCE_ASK_ID)) {
      if (ns.startsWith(LINK_PREFIX)) {
        const url = ns.slice(LINK_PREFIX.length).trim()
        const page = await readUrl(url).catch(() => { throw new Error('That link could not be read. Check it, or upload a file instead.') })
        if (page.blocked) throw new Error('That site does not allow reading. Upload a file instead.')
        const b = { title: (page.title || page.host || url).slice(0, 120), url: url.slice(0, 2000) }
        const basis = [...(next.basis ?? []).filter((x) => x.url !== b.url), b].slice(-10)
        const syllabus = next.syllabus ? { ...next.syllabus, sources: [...next.syllabus.sources.filter((x) => x.url !== b.url), { url: b.url, confirmed: true }].slice(-10) } : undefined
        next = { ...next, basis, ...(syllabus ? { syllabus } : {}) }
        gotSource = true
      } else if (ns.startsWith(FILE_PREFIX)) {
        const f = takePickedFile(NO_SOURCE_ASK_ID)
        if (!f) throw new Error('Choose the file again.')
        const r = await compactForPlan([f], { courseId: next.id }).catch(() => null)
        if (!r || !r.text) throw new Error('No text was found in that file. Try another file or a link.')
        gotSource = true
      }
    }
    await put(next)
    const dateAns = answers[EXAM_DATE_ASK_ID] && parseDate(answers[EXAM_DATE_ASK_ID]) // an unparseable answer stays as text only
    if (dateAns) { next = { ...next, examDate: dateAns }; await put(next) }
    if (asks.some((a) => a.step !== 'lesson' && a.id !== EXAM_DATE_ASK_ID)) {
      const got = await replanWithAnswer(next)
      if (!got) return
      next = got
    }
    for (const id of new Set(asks.filter((a) => a.step === 'lesson' && a.conceptId && (a.id !== NO_SOURCE_ASK_ID || gotSource)).map((a) => a.conceptId!))) await renewWithAnswer(next, id)
  }
  // The answer is stored by now. A new plan or a rewrite that fails is told above the course or the lesson, with a way to try again.
  const clearUnused = (id: string) => setUnusedAnswer((m) => { const { [id]: _old, ...rest } = m; return id in m ? rest : m })
  const tryAnswer = async <T,>(id: string, work: () => Promise<T>): Promise<T | undefined> => {
    setUnusedAnswer((m) => (id in m ? { ...m, [id]: '' } : m))
    try { const r = await work(); clearUnused(id); return r } catch (e: any) { setUnusedAnswer((m) => ({ ...m, [id]: e?.message || 'Something went wrong.' })) }
  }
  const replanWithAnswer = (c: Course) => tryAnswer(c.id, async () => {
    const r = await replanCourse(c, evidence, c.query)
    if ('error' in r) throw new Error(r.error)
    if (!('course' in r)) return c
    await saveCourse(r.course, c)
    return r.course
  })
  async function renewWithAnswer(c: Course, id: string) {
    const k = c.concepts.find((x) => x.id === id)
    if (!k) return
    await tryAnswer(id, () => renewConcept(c, k))
  }
  const changeAssumption = (c: Course, cl: Clarification, answer: string) =>
    answerAsks(c, [{ id: cl.askId, ask: cl.ask, why: '', freeText: true, step: cl.step, source: 'model', blocking: false, ...(cl.conceptId ? { conceptId: cl.conceptId } : {}) }], { [cl.askId]: answer }).catch(() => {})

  // One lesson rebuilt in place (used by the card and by Rebuild this course). The old lesson stays stored until the new one replaces it, and is shown again if the rewrite fails.
  const renewing = useRef(new Map<string, Promise<void>>())
  const renewConcept = (course: Course, k: OutlineConcept) => {
    const id = k.id
    const running = renewing.current.get(id)
    if (running) return running // left and opened again meanwhile: one request is enough
    const run = (async () => rebuildLesson({
      id, evidence, getTeach, putTeach,
      old: packs[id] ?? (await getPack(id)) ?? null,
      drop: async () => { setPacks((m) => { const { [id]: _x, ...rest } = m; return rest }) },
      write: (rungs, reteach) => ensure(course, k, rungs, true, [], undefined, undefined, reteach),
      restore: async (o) => { setPacks((m) => ({ ...m, [id]: o })) },
      read: () => getPack(id),
    }).then(() => clearUnused(id)))().finally(() => { renewing.current.delete(id) })
    renewing.current.set(id, run)
    return run
  }

  const navSeq = useRef(0)
  async function openConcept(courseId: string, conceptId: string, back?: { id: string; title: string }) {
    flush()
    navSeq.current++
    const course = findCourse(courseId)
    const concept = course?.concepts.find((k) => k.id === conceptId)
    if (!course || !concept) return
    setSteppedBack(back ? { conceptId, from: back.id, title: back.title } : null)
    if (unmetPrereqs(evidence, course, conceptId, demo ? DEMO_CONFIG : DEFAULT_CONFIG).length > 0) { setView({ name: 'card', courseId, conceptId }); return } // locked: show the overview, write no lesson
    const seq = ++navSeq.current, from = shown.current
    const prog = await getProgress(conceptId)
    if (seq !== navSeq.current || shown.current !== from) return // the learner went somewhere else meanwhile
    setInitial((m) => ({ ...m, [conceptId]: prog }))
    setView({ name: 'card', courseId, conceptId })
    setCur({ courseId, conceptId })
    setCursorState(prog)
    openedLesson(courseId, conceptId).catch(() => {})
    commitCourses((cs) => cs.map((c) => (c.id === courseId ? { ...c, lastActiveAt: Date.now(), lastConceptId: conceptId } : c)))
    const stored = packs[conceptId] ?? (await getPack(conceptId))
    if (stored) {
      const running = renewing.current.has(conceptId)
      if (!running) setPacks((p) => ({ ...p, [conceptId]: stored }))
      if (running || staleLesson(course, concept, stored, await renewFailedAt(conceptId))) { // written before the re-plan: rewrite it now; renewConcept shows the old lesson again if that fails
        setLoadingId(conceptId)
        try { await renewConcept(course, concept) } catch { if (course.rebuiltAt && !running) void markRenewFailed(conceptId, course.rebuiltAt) /* the old lesson is back on screen; not retried on every open */ } finally { setLoadingId(null) }
      }
      return
    }
    setLoadingId(conceptId)
    try {
      await ensure(course, concept, [0])
    } catch {
      /* shown through loadErr */
    } finally {
      setLoadingId(null)
    }
  }

  // The overview's "From earlier" buttons ask to open a concept of another course.
  useEffect(() => {
    const f = (e: Event) => { const d = (e as CustomEvent).detail; if (d && typeof d.courseId === 'string' && typeof d.conceptId === 'string') void openConcept(d.courseId, d.conceptId) }
    window.addEventListener(OPEN_CONCEPT_EVENT, f)
    return () => window.removeEventListener(OPEN_CONCEPT_EVENT, f)
  })

  // A test-out can unlock the open concept while its overview is on screen: load the lesson then.
  useEffect(() => {
    if (view.name !== 'card') return
    const c = findCourse(view.courseId)
    if (!c || packs[view.conceptId] || loadErr[view.conceptId] || loadingId === view.conceptId || unmetPrereqs(evidence, c, view.conceptId, demo ? DEMO_CONFIG : DEFAULT_CONFIG).length > 0) return
    openConcept(view.courseId, view.conceptId)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [evidence, view])

  // The lesson page: at once when a course or lesson is open, otherwise as soon as the first screen has had its turn.
  const near = view.name === 'card' || view.name === 'course'
  useEffect(() => {
    if (near) return ConceptCard.preload()
    if (!ready) return
    const t = setTimeout(ConceptCard.preload, 300)
    return () => clearTimeout(t)
  }, [near, ready])

  // The next steps to write, two at a time: up to the stage ceiling, not written yet and not left out by the writer.
  const stepsToWrite = (course: Course, pack: ConceptPack) => {
    const have = new Set(pack.rungs.map((r) => r.rung))
    const open = Array.from({ length: ceilingOf(course) }, (_, i) => i + 1).filter((r) => !have.has(r) && !wasTried(pack.id, r))
    return open.slice(0, leftOut.current.has(`${pack.id}:${open[0]}`) ? 1 : 2)
  }
  const writeSteps = (course: Course, c: OutlineConcept, want: number[]) => {
    if (inflight.current.has(`${c.id}:${want.join(',')}`)) return
    const show = (text?: string) => setStepsErr(({ [c.id]: _old, ...rest }) => (text === undefined ? rest : { ...rest, [c.id]: text }))
    show('')
    ensure(course, c, want).then(() => { if (![...inflight.current].some((k) => k.startsWith(`${c.id}:`))) show() }, (e) => { // the pair after it may be under way
      if (!(e instanceof LeftOut)) want.forEach((r) => retries.current.set(`${c.id}:${r}`, (retries.current.get(`${c.id}:${r}`) ?? 0) + 1))
      const empty = (e.code === 'BAD_JSON' || e.code === 'BAD_SHAPE') && want.length === 1 && leftOut.current.has(`${c.id}:${want[0]}`) // asked for by itself, the reply had nothing in it
      show(empty ? new LeftOut(want).message : e.message)
    })
  }
  // Background: deeper levels up to the stage ceiling, then the next concept's first level.
  useEffect(() => {
    if (view.name !== 'card') return
    const course = findCourse(view.courseId)
    const pack = packs[view.conceptId]
    if (!course || !pack) return
    const c = course.concepts.find((x) => x.id === view.conceptId)
    if (!c) return
    if (unmetPrereqs(evidence, course, c.id, demo ? DEMO_CONFIG : DEFAULT_CONFIG).length > 0) return // no paid writing for a concept that cannot be opened
    const want = stepsToWrite(course, pack)
    if (want.length && !isSettled(c.id)) void countSteps(c.id)
    if (want.length && want.every((r) => (retries.current.get(`${c.id}:${r}`) ?? 0) < 2)) writeSteps(course, c, want) // no later step while an earlier one is missing
    const i = course.concepts.findIndex((x) => x.id === view.conceptId)
    const nx = course.concepts[i + 1]
    if (nx && !attempted.current.has(`${nx.id}:0`) && unmetPrereqs(evidence, course, nx.id, demo ? DEMO_CONFIG : DEFAULT_CONFIG).length === 0) {
      attempted.current.add(`${nx.id}:0`)
      getPack(nx.id).then((p) => {
        if (!p) ensure(course, nx, [0]).catch(() => {})
      })
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [view, packs, courses])

  async function newCourse(query: string, o: Outline, depth?: Depth, extra?: { clarifications?: Clarification[] }) {
    const id = courseIdOf(o.concepts[0].id)
    const course: Course = {
      id,
      subject: o.intent.subject || 'General',
      ...(o.intent.field ? { field: matchShelf(o.intent.field, coursesRef.current.map(fieldOf)) ?? o.intent.field } : {}),
      query,
      title: o.title,
      intent: o.intent,
      concepts: o.concepts,
      ...(o.basis?.length ? { basis: o.basis } : {}),
      ...(o.syllabus ? { syllabus: o.syllabus } : {}),
      ...(o.syllabus && o.examDate ? { examDate: o.examDate } : {}),
      ...(extra?.clarifications?.length ? { clarifications: extra.clarifications } : {}),
      ...(o.asks?.length ? { pendingAsks: o.asks.slice(0, 3).map((a) => ({ ...a, blocking: false })) } : {}),
      ...(depth ? { depth } : {}),
      plannedDepth: depth ?? depthOf({ intent: o.intent }),
      addedFromClass: {},
      createdAt: Date.now(),
      lastActiveAt: Date.now(),
    }
    commitCourses((cs) => [course, ...cs]) // in the ref before anything is awaited
    await putCourse(course).catch(() => setDbOk(false))
    setView({ name: 'course', courseId: id })
  }

  async function addMany(c0: Course, titles: string[]) {
    const course = coursesRef.current.find((x) => x.id === c0.id) ?? c0 // the latest copy
    const stamp = Date.now().toString(36)
    const day = new Date().toLocaleDateString(undefined, { day: 'numeric', month: 'short' })
    const fresh: OutlineConcept[] = titles.filter((t, i) => !sameTitle(course, t) && titles.findIndex((u) => sameKey(u) === sameKey(t)) === i).slice(0, 60).map((t, i) => ({ id: `${course.id}.t${stamp}${i}`, title: t.slice(0, 120), oneLine: 'Added by you', prereqs: ((prev) => (prev ? [prev] : []))(i ? `${course.id}.t${stamp}${i - 1}` : course.concepts[course.concepts.length - 1]?.id) }))
    const updated: Course = { ...course, concepts: [...course.concepts, ...fresh], addedFromClass: { ...course.addedFromClass, ...Object.fromEntries(fresh.map((c) => [c.id, day])) }, lastActiveAt: Date.now() }
    await saveCourse(updated, course)
  }
  const sameKey = (t: string) => normTitle(t) || t.trim().toLowerCase() // plural-insensitive: "Derivative" is "Derivatives"
  const sameTitle = (course: Course, title: string) => course.concepts.find((k) => sameKey(k.title) === sameKey(title))
  async function addToCourse(c0: Course, title: string) {
    const course = coursesRef.current.find((x) => x.id === c0.id) ?? c0 // the latest copy: another add or a compare may have changed it meanwhile
    const dup = sameTitle(course, title)
    if (dup) return openConcept(course.id, dup.id) // already in the course: go through its lock, never a fresh unlocked copy
    const id = `${course.id}.t${Date.now().toString(36)}`
    const concept: OutlineConcept = { id, title: title.slice(0, 120), oneLine: 'Added by you', prereqs: course.concepts.length ? [course.concepts[course.concepts.length - 1].id] : [] } // always behind the one before it
    const updated: Course = {
      ...course,
      concepts: [...course.concepts, concept],
      addedFromClass: { ...course.addedFromClass, [id]: new Date().toLocaleDateString(undefined, { day: 'numeric', month: 'short' }) },
      lastActiveAt: Date.now(),
    }
    await saveCourse(updated, course) // in the ref at once: visible to the next add before the next render
    // open it straight away: the first level is generated while the learner reads the heading
    setInitial((m) => ({ ...m, [id]: null }))
    setView({ name: 'card', courseId: course.id, conceptId: id })
    setLoadingId(id)
    try {
      await ensure(updated, concept, [0])
    } catch {
      /* shown through loadErr */
    } finally {
      setLoadingId(null)
    }
  }

  const deepen = async (c0: Course) => {
    const depth = depthOf(c0)
    const more = await extendOutline(c0, depth)
    const c = coursesRef.current.find((x) => x.id === c0.id) ?? c0 // the latest copy: a compare may have added topics meanwhile
    const next: Course = { ...c, concepts: ((all: OutlineConcept[]) => { more.forEach((m) => { const ok = m.prereqs.filter((p) => all.some((k) => k.id === p)); all.push({ ...m, prereqs: ok.length || !all.length ? ok : [all[all.length - 1].id] }) }); return all })([...c.concepts]), plannedDepth: depth }
    await saveCourse(next, c)
    return more.length
  }
  // Only from Rebuild this course: saved plans are never changed on load.
  const repairPlan = async (c0: Course, keep: Set<string>) => {
    const c = coursesRef.current.find((x) => x.id === c0.id) ?? c0
    const concepts = repairCourse(c.concepts, c.title, keep)
    const stages = buildStages(concepts) // Rebuild course is the only place stages are stored
    if (JSON.stringify(concepts) === JSON.stringify(c.concepts) && JSON.stringify(stages) === JSON.stringify(c.stages)) return
    const next: Course = { ...c, concepts, stages }
    await saveCourse(next, c)
  }
  const addMissing = async (c0: Course, picks: Missing[]) => {
    const c = coursesRef.current.find((x) => x.id === c0.id) ?? c0
    const stamp = Date.now().toString(36)
    const concepts = [...c.concepts]
    const added = new Set<string>()
    picks.forEach((m, i) => {
      const at = concepts.findIndex((k) => k.id === m.afterId)
      let pos = (at < 0 ? concepts.length - 1 : at) + 1
      while (pos < concepts.length && added.has(concepts[pos].id)) pos++ // keep several picks after the same concept in order
      const id = `${c.id}.m${stamp}${i}`
      added.add(id)
      concepts.splice(pos, 0, { id, title: m.title, oneLine: m.oneLine || 'Added from another course', ...(m.term ? { term: m.term } : {}), prereqs: ((ok) => (ok.length || pos <= 0 ? ok : [concepts[pos - 1].id]))(m.prereqs.filter((p) => concepts.findIndex((k) => k.id === p) >= 0 && concepts.findIndex((k) => k.id === p) < pos)) })
    })
    const next: Course = { ...c, concepts, lastActiveAt: Date.now() }
    await saveCourse(next, c)
  }
  const setDepth = async (c: Course, depth: Depth) => {
    const next = { ...c, depth }
    await saveCourse(next, c)
  }
  const setExam = async (c: Course, date: string | null) => {
    const { examDate: _x, ...rest } = c
    const next: Course = date ? { ...rest, examDate: date } : rest
    await saveCourse(next, c)
  }
  const rename = async (field: string, to: string) => {
    if (courses.some((c) => fieldOf(c).toLowerCase() === to.toLowerCase() && fieldOf(c) !== field) && !confirm(`There is already a shelf called “${to}”. Put these courses on it?`)) return
    await Promise.all(coursesRef.current.filter((c) => fieldOf(c) === field).map((c) => saveCourse({ ...c, field: to }, c)))
  }
  const archive = async (id: string) => {
    commitCourses((cs) => cs.filter((c) => c.id !== id))
    const c = findCourse(id)
    if (c) {
      const a = { ...c, archived: true, archivedAt: Date.now() } as Course
      setArchived((x) => [a, ...x])
      await putCourse(a, c).catch(() => setDbOk(false))
    }
  }
  const restore = async (id: string) => {
    const c = archived.find((x) => x.id === id)
    if (!c) return
    const { archivedAt: _a, ...rest } = c as Course & { archivedAt?: number }
    const back = { ...rest, archived: false } as Course
    setArchived((x) => x.filter((y) => y.id !== id))
    commitCourses((cs) => [back, ...cs])
    await putCourse(back, c).catch(() => setDbOk(false))
  }
  const removeForever = async (id: string) => {
    await deleteCourse(id).catch(() => setDbOk(false))
    void deleteCourseDocs(id).catch(() => {}) // uploaded files read for this course (local only); what is left goes at the next start
    setArchived((x) => x.filter((y) => y.id !== id))
    commitCourses((cs) => cs.filter((y) => y.id !== id))
    setAnswers((ev) => ev.filter((e) => courseIdOf(e.conceptId) !== id))
    setRecent((r) => r.filter((e) => e.courseId !== id))
    if (cursor?.courseId === id) { setCur(null); setCursorState(null) }
    setView({ name: 'home' })
  }
  // Questions for a test-out: the saved first level of that concept, written now if it was never opened.
  const loadRung0 = async (c: Course, id: string) => {
    const k = c.concepts.find((x) => x.id === id)
    if (!k) return []
    let pack: ConceptPack | null | undefined = packs[id] ?? (await getPack(id))
    if (!pack) { await ensure(c, k, [0]); pack = await getPack(id) }
    return pack?.rungs.find((r) => r.rung === 0)?.items ?? []
  }
  const onAside: SetAside = async (e, on, note) => {
    const row = await setAside(e, on, note)
    setAnswers((p) => p.map((x) => (sameAnswer(x, e) ? row : x)))
  }
  const onEvidence = (given: Evidence) => {
    const e: Evidence = demo ? { ...given, demo: true } : given
    setAnswers((p) => [...p, e])
    addEvidence(e).catch(() => setDbOk(false))
  }

  useEffect(() => {
    const c = 'courseId' in view ? courses.find((x) => x.id === view.courseId) : undefined
    const k = view.name === 'card' ? c?.concepts.find((x) => x.id === view.conceptId) : undefined
    const t = lost || ('courseId' in view && !c) ? 'Page not found' : settingsOpen ? 'Settings' : k ? k.title : view.name === 'you' ? 'You' : view.name === 'stick' ? (view.back ? 'A new question' : 'Did it stick?') : view.name === 'field' ? view.field : view.name === 'book' ? `My book, ${c?.title}` : c ? c.title : ''
    document.title = t ? `${stripMath(t)} - learnos` : 'learnos'
  }, [view, courses, lost, settingsOpen])
  const nav = useNav<View>({
    view, home: { name: 'home' }, ready, shown: !showLog && !showLegal && !showShared && !lost, pane: paneRef,
    open: (v) => { flush(); if (v.name === 'card') void openConcept(v.courseId, v.conceptId); else setView(v) }, // openConcept loads the lesson if it was locked when we left
    exists: (v) => v.name === 'mixed' || v.name === 'stick' || resolveView(v, coursesRef.current).ok,
  })
  if (showLog && debugOn()) return <Suspense fallback={loading}><DevLog /></Suspense>
  if (showLegal) return <Suspense fallback={loading}><Legal /></Suspense>
  if (showShared) return <SharedView />
  if (lost) return <div className="shell"><main className="wrap"><NotFound onHome={() => { history.replaceState(null, '', '/'); setLost(false) }} /></main></div>
  if (!status || !ready) return <div className="shell"><p className="muted" role="status">Starting…</p></div>

  const course = 'courseId' in view ? findCourse(view.courseId) : undefined
  const cfgNow = demo ? DEMO_CONFIG : DEFAULT_CONFIG
  const lockedIds = new Set((course?.concepts ?? []).filter((k) => unmetPrereqs(evidence, course!, k.id, cfgNow).length > 0).map((k) => k.id))
  const onward = (c: Course, id: string) => {
    const to = onwardFrom(c.concepts.map((k) => k.id), id, (x) => unmetPrereqs(evidence, c, x, cfgNow)), title = (x: string) => c.concepts.find((k) => k.id === x)?.title ?? ''
    return to.next ? { onNext: () => openConcept(c.id, to.next!), nextTitle: title(to.next) } : to.shut ? { shut: { title: title(to.shut), needs: to.needs!.map(title), onLook: () => openConcept(c.id, to.shut!) } } : {}
  }
  const lockedNow = view.name === 'card' && course ? unmetPrereqs(evidence, course, view.conceptId, cfgNow) : []
  const needs = course ? withNeeds(course.concepts) : []
  const cardConcept = view.name === 'card' && course ? course.concepts.find((k) => k.id === view.conceptId) : undefined

  setCrashView(view.name) // for the crash screen's bug report
  const gone = view.name === 'mixed' || view.name === 'stick' ? { ok: true as const } : resolveView(view, courses)
  const go = (v: View) => { flush(); setView(v) }
  const recents: Recent[] = recent.flatMap((r): Recent[] => {
    if (r.field) return courses.some((c) => fieldOf(c) === r.field) ? [{ key: `f:${r.field}`, label: r.field, sub: 'Field', go: () => go({ name: 'field', field: r.field! }) }] : []
    const c = findCourse(r.courseId)
    if (!c) return []
    const k = r.conceptId ? c.concepts.find((x) => x.id === r.conceptId) : undefined
    if (r.conceptId && !k) return []
    return [{ key: `${r.courseId}/${r.conceptId ?? ''}`, label: k ? k.title : c.title, sub: k ? c.title : 'Course', go: () => (k ? openConcept(c.id, k.id) : go({ name: 'course', courseId: c.id })) }]
  })
  return (
    <div className={`shell desk ${focus ? 'focus' : ''}`}>
      <a className="skip" href="#main" onClick={(e) => { e.preventDefault(); paneRef.current?.focus() }}>Skip to content</a>
      <header className="top">
        <div className="topl">
          <button className="brand" onClick={() => go({ name: 'home' })}>learnos</button>
          <OnlineBadge />
        </div>
        <nav aria-label="App">
          <button onClick={() => setSearchOpen(true)} aria-keyshortcuts="Control+K Meta+K">Search <kbd>Ctrl K</kbd></button>
          <button onClick={() => setArchiveOpen(true)}>Archive{archived.length > 0 ? ` (${archived.length})` : ''}</button>
          <button className="fsbtn" aria-pressed={focus} onClick={toggleFocus} title="Full screen, one column, no reminders. Esc to leave.">{focus ? 'Leave focus' : 'Focus'}</button>
        </nav>
      </header>

      <main className="pane" id="main" tabIndex={-1} ref={paneRef} onScrollCapture={nav.onScrollCapture}>
      <UpdateNotice />
      <ServerBanner />
      <DiskNotice />
      <GuestBar />
      {(!dbOk || unsavedText) && <p className="notice" role="status">Saving is off in this browser, so progress lasts only for this visit.</p>}
      {!status.configured && <Suspense fallback={null}><Setup onDone={refreshStatus} /></Suspense>}

      <ErrorBoundary at={JSON.stringify(view)} onHome={() => go({ name: 'home' })} onSettings={() => setSettingsOpen(true)}>
      {status.configured && view.name === 'home' && (
        <Home
          courses={courses}
          evidence={evidence}
          onEvidence={onEvidence}
          back={backList(courses, answers).length}
          onBack={() => go({ name: 'stick', back: true })}
          demo={demo}
          cursor={cursor}
          cursorState={cursorState}
          onContinue={() => cursor && openConcept(cursor.courseId, cursor.conceptId)}
          name={name}
          onOpenField={(f) => go({ name: 'field', field: f })}
          onMixed={() => go({ name: 'mixed' })}
          onNextDay={(courseId, conceptId) => go({ name: 'mixed', next: { courseId, conceptId } })}
          onStick={() => go({ name: 'stick' })}
          onOpenCourse={(id) => go({ name: 'course', courseId: id })}
          onOpenConcept={openConcept}
          onNewCourse={newCourse}
          onAddToCourse={addToCourse}
          onRename={rename}
          onArchive={archive}
          archived={archived}
          onRestore={restore}
          onDelete={removeForever}
        />
      )}

      {status.configured && view.name === 'you' && <Suspense fallback={loading}><You courses={[...courses, ...archived]} active={courses} demo={demo} onStick={(id) => go({ name: 'stick', ...(id ? { conceptId: id } : {}) })} evidence={evidence} aside={aside} onAside={onAside} onBack={(id) => go({ name: 'stick', conceptId: id, back: true })} name={name} onName={setName} onOpen={(cid, kid) => { if (findCourse(cid)) void openConcept(cid, kid); else setArchiveOpen(true) }} onHome={() => go({ name: 'home' })} /></Suspense>}

      {status.configured && view.name === 'stick' && (
        <Suspense fallback={loading}><Stick key={view.back ? 'back' : 'week'} back={view.back} aside={aside} onAside={onAside} list={(view.back ? backList(courses, answers) : stickList(courses, evidence, Date.now(), demo).ready).filter((x) => !view.conceptId || x.conceptId === view.conceptId)} courses={courses} evidence={evidence} onEvidence={onEvidence} onOpen={(cid, kid) => void openConcept(cid, kid)} onDone={() => go({ name: 'you' })} /></Suspense>
      )}

      {status.configured && view.name === 'mixed' && (
        <Suspense fallback={loading}><MixedReview courses={view.next ? courses.filter((c) => c.id === view.next!.courseId) : courses} onlyIds={view.next && findCourse(view.next.courseId) ? [view.next.conceptId] : undefined} evidence={evidence} aside={aside} onAside={onAside} demo={demo} onEvidence={onEvidence} onHome={() => go({ name: 'home' })} /></Suspense>
      )}

      {status.configured && !gone.ok && <NotFound gone courseId={gone.courseId} onHome={() => go({ name: 'home' })} onCourse={(id) => go({ name: 'course', courseId: id })} />}

      {status.configured && gone.ok && view.name === 'field' && (
        <div className="wrap">
          <Suspense fallback={loading}><FieldView field={view.field} courses={courses.filter((c) => fieldOf(c) === view.field)} evidence={evidence} demo={demo} onOpenCourse={(id) => go({ name: 'course', courseId: id })} /></Suspense>
        </div>
      )}

      {status.configured && 'courseId' in view && course && (
        <div className="wrap docs">
          <Contents course={course} evidence={evidence} demo={demo} current={view.name === 'card' ? view.conceptId : undefined} book={view.name === 'book'} locked={lockedIds}
            onChangeAssumption={(cl, ans) => void changeAssumption(course, cl, ans)}
            onOpen={(cid) => openConcept(course.id, cid)} onCourse={() => go({ name: 'course', courseId: course.id })} onBook={() => go({ name: 'book', courseId: course.id })} />
          <div className="doc">
          {[course.id, ...(view.name === 'card' ? [view.conceptId] : [])].filter((id) => id in unusedAnswer).map((id) => (
            <UnusedAnswer key={id} what={id === course.id ? 'plan could not be changed' : 'lesson could not be rewritten'} why={unusedAnswer[id]} onAgain={() => void (id === course.id ? replanWithAnswer(course) : renewWithAnswer(course, id))} />
          ))}
      {status.configured && view.name === 'course' && course && (
        <Suspense fallback={loading}><CourseView
          key={course.id}
          tab={tabs[course.id] ?? 'learn'}
          onTab={(t) => setTabs((m) => ({ ...m, [course.id]: t }))}
          course={course}
          courses={courses}
          evidence={evidence}
          demo={demo}
          onOpen={(cid) => openConcept(course.id, cid)}
          onNewCourse={newCourse}
          onAddToCourse={addToCourse}
          onAddMany={addMany}
          onAnswerAsks={(asks, ans) => answerAsks(course, asks, ans)}
          onChangeAssumption={(cl, ans) => void changeAssumption(course, cl, ans)}
          onDepth={(d) => setDepth(course, d)}
          onExam={(d) => setExam(course, d)}
          onDeepen={() => deepen(course)}
          onAddMissing={(picks) => addMissing(course, picks)}
          onBook={() => setView({ name: 'book', courseId: course.id })}
          onArchive={async () => { await archive(course.id); setView({ name: 'home' }) }}
          onDelete={() => removeForever(course.id)}
          onRepairOutline={(keep) => repairPlan(course, keep)}
          onRebuildConcept={(id) => renewConcept(course, course.concepts.find((k) => k.id === id)!)}
          onCourseChanged={(next) => { clearUnused(next.id); commitCourses((cs) => cs.map((x) => (x.id === next.id ? next : x))) }}
          placement={{ loadItems: (id) => loadRung0(course, id), onEvidence, aside, onAside }}
        /></Suspense>
      )}

      {status.configured && view.name === 'book' && course && (
        <Suspense fallback={loading}><Book course={course} evidence={evidence} demo={demo} onBack={() => setView({ name: 'course', courseId: course.id })} onOpen={(cid) => openConcept(course.id, cid)} /></Suspense>
      )}

      {status.configured && view.name === 'card' && course && cardConcept && (
        <>
          {lockedNow.length > 0 ? (
            <Suspense fallback={loading}><Overview course={course} conceptId={cardConcept.id} unmet={lockedNow} evidence={evidence} onEvidence={onEvidence} canTest={(id) => !lockedIds.has(id)} loadItems={(id) => loadRung0(course, id)} onGo={(id) => openConcept(course.id, id)} onCourse={() => go({ name: 'course', courseId: course.id })} /></Suspense>
          ) : !cardLoaded(initial, cardConcept.id) ? loading : (
          <Suspense fallback={loading}><ConceptCard
            key={cardConcept.id}
            intent={course.intent}
            conceptId={cardConcept.id}
            conceptTitle={cardConcept.title}
            pack={packs[cardConcept.id] ?? null}
            loading={loadingId === cardConcept.id}
            loadError={loadErr[cardConcept.id] ?? null}
            evidence={evidence}
            demo={demo}
            initial={initial[cardConcept.id] ?? null}
            fromClass={course.addedFromClass[cardConcept.id]}
            sourceTerm={cardConcept.term}
            basis={course.basis}
            step={cardConcept.extra ? undefined : { n: courseConcepts(course).findIndex((k) => k.id === cardConcept.id) + 1, of: courseConcepts(course).length }}
            ceiling={ceilingOf(course)}
            depth={depthOf(course)}
            oneLine={cardConcept.oneLine}
            courseConcepts={needs}
            prereqs={(needs.find((k) => k.id === cardConcept.id) ?? cardConcept).prereqs.map((id) => ({ id, title: course.concepts.find((k) => k.id === id)?.title ?? '' })).filter((x) => x.title)}
            onGoTo={(cid, back) => openConcept(course.id, cid, back)}
            cameFrom={steppedBack?.conceptId === cardConcept.id ? { id: steppedBack.from, title: steppedBack.title } : undefined}
            onEvidence={onEvidence}
            aside={aside}
            onAside={onAside}
            onProgress={(s) => onProgress(cardConcept.id, s)}
            onMore={(rung, asked, count, weak) => ensure(course, cardConcept, [rung], true, asked, count, weak)}
            asks={pendingAsksOf(course, cardConcept.id)}
            assumed={(course.clarifications ?? []).filter((x) => x.assumed && x.step === 'lesson' && x.conceptId === cardConcept.id)}
            onAnswerAsks={(asks, ans) => answerAsks(course, asks, ans)}
            onGrounding={(got) => void saveGrounding(course, cardConcept.id, got)}
            onChangeAssumption={(cl, ans) => void changeAssumption(course, cl, ans)}
            onRetry={() => openConcept(course.id, cardConcept.id)}
            onSkip={() => void markSkipped(cardConcept.id)}
            stepsError={stepsErr[cardConcept.id]}
            onRetrySteps={() => writeSteps(course, cardConcept, stepsToWrite(course, packs[cardConcept.id]))}
            {...onward(course, cardConcept.id)}
            onRenew={() => renewConcept(course, cardConcept)}
            onHome={() => { flush(); setView({ name: 'home' }) }}
            onCourse={() => { flush(); setView({ name: 'course', courseId: course.id }) }}
          /></Suspense>
          )}
        </>
      )}
          </div>
        </div>
      )}
      </ErrorBoundary>
      </main>

      {status.configured && (
        <Dock canBack={nav.canBack} onBack={nav.back} onYou={() => go({ name: 'you' })} here={view.name} onHome={() => go({ name: 'home' })} recents={recents} open={recentOpen} onOpen={() => setRecentOpen(true)} onClose={() => setRecentOpen(false)} onSettings={() => setSettingsOpen(true)} />
      )}
      {settingsSeen && <Suspense fallback={null}><Settings open={settingsOpen} onClose={() => setSettingsOpen(false)} demo={demo} onDemo={(v) => { setDemo(v); saveDemo(v) }} name={name} onName={setName} onKeysChanged={refreshStatus}
        aiLine={status.configured ? `AI: ${status.provider}${status.models && status.models.length > 1 ? `, ${status.models.length} models with fallback` : status.model ? `, ${status.model}` : ''}.` : 'No key yet.'} /></Suspense>}
      <ArchiveDialog open={archiveOpen} onClose={() => setArchiveOpen(false)} archived={archived} onRestore={restore} onDelete={removeForever} />
      <QuickSwitch courses={courses} open={searchOpen} onClose={() => setSearchOpen(false)} onCourse={(id) => go({ name: 'course', courseId: id })} onConcept={(cid, kid) => { openConcept(cid, kid) }} />
    </div>
  )
}
