import { useCallback, useEffect, useLayoutEffect, useRef, useState, type RefObject, type UIEvent } from 'react'

// Going back lands on the exact spot the learner left: the same page, scrolled to the same line.
// Every page change is a real browser history entry ({ n }), so the phone's back gesture, the browser's Back and the app's own Back all do the same thing.
type Tops = Record<string, number>
export interface Place<V> { v: V; top: Tops }
const STORE = 'learnos.places' // sessionStorage: this tab only, so it is never part of a backup
const SCROLLERS = ['.shelves', '.side', '.contents'] // parts of a page that scroll on their own
const KEEP = 60 // how many places are remembered
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b)

/** The nearest place that still exists, stepping in the direction of travel (a deleted course is skipped); 0 (Home) when there is none. */
export function reachable<V>(places: Record<number, Place<V>>, n: number, dir: 1 | -1, exists: (v: V) => boolean): number {
  let m = n
  while (places[m] && !exists(places[m].v)) m += dir
  return places[m] ? m : 0
}

const readPlaces = <V,>(): Record<number, Place<V>> => { try { return JSON.parse(sessionStorage.getItem(STORE) ?? '{}') ?? {} } catch { return {} } }

export function useNav<V>(o: { view: V; home: V; ready: boolean; shown: boolean; pane: RefObject<HTMLElement | null>; open: (v: V) => void; exists: (v: V) => boolean }) {
  const { view, ready, shown, pane } = o
  const live = useRef(o)
  live.current = o
  const places = useRef<Record<number, Place<V>>>({})
  const at = useRef(0)
  const going = useRef<number | null>(null) // the place a Back or Forward is on its way to
  const last = useRef<V | null>(null)
  const restoring = useRef<(() => void) | null>(null)
  const [canBack, setCanBack] = useState(false)

  const save = useCallback(() => { try { sessionStorage.setItem(STORE, JSON.stringify(places.current)) } catch { /* private mode: Back still works until a reload */ } }, [])
  const find = useCallback((key: string) => (key === 'pane' ? pane.current : pane.current?.querySelector<HTMLElement>(key)), [pane])

  // Pages load in parts (saved lesson, maths, pictures), so keep setting the position until the page is tall enough and has settled. Any touch, key or wheel hands control back at once.
  const restore = useCallback((tops: Tops) => {
    restoring.current?.()
    const t0 = Date.now()
    const events = ['wheel', 'touchstart', 'pointerdown', 'keydown'] as const
    let timer = 0
    const stop = () => { window.clearTimeout(timer); events.forEach((e) => window.removeEventListener(e, stop, true)); restoring.current = null }
    const step = () => {
      let there = true
      for (const [key, top] of Object.entries(tops)) {
        const el = find(key)
        if (el && Math.abs(el.scrollTop - top) > 1) el.scrollTop = top
        if (!el || Math.abs(el.scrollTop - top) > 1) there = false
      }
      const ms = Date.now() - t0
      if ((there && ms > 500) || ms > 3000) stop()
      else timer = window.setTimeout(step, 30)
    }
    restoring.current = stop
    events.forEach((e) => window.addEventListener(e, stop, true))
    step()
  }, [find])

  const toTop = useCallback(() => { restoring.current?.(); pane.current?.scrollTo?.(0, 0) }, [pane])

  // Runs before the browser reports any scroll caused by the page change, so the old page keeps its true position.
  useLayoutEffect(() => {
    if (!ready || last.current === view) return
    const boot = last.current === null
    last.current = view
    if (boot) {
      const n = history.state?.n
      const old = readPlaces<V>()
      if (typeof n === 'number' && same(old[n]?.v, view)) { places.current = old; at.current = n; restore(old[n].top) } // a reload
      else {
        places.current = { 0: { v: live.current.home, top: {} } }
        at.current = 0
        history.replaceState({ n: 0 }, '')
        if (!same(view, live.current.home)) { places.current[1] = { v: view, top: {} }; at.current = 1; history.pushState({ n: 1 }, '') }
      }
    } else {
      const target = going.current
      going.current = null
      if (target !== null) at.current = target
      if (target !== null && same(places.current[target]?.v, view)) restore(places.current[target].top)
      else if (same(places.current[at.current]?.v, view)) { if (!restoring.current) toTop() } // Home pressed on Home: back to the top (a press ends any restoring first)
      else {
        const n = at.current + 1
        for (const k of Object.keys(places.current).map(Number)) if (k >= n || (k > 0 && k < n - KEEP)) delete places.current[k]
        places.current[n] = { v: view, top: {} }
        at.current = n
        history.pushState({ n }, '')
        toTop()
      }
    }
    save()
    setCanBack(at.current > 0)
  }, [view, ready, restore, save, toTop])

  // The page was replaced for a moment (the privacy notice): put it back where it was.
  const wasShown = useRef(shown)
  useEffect(() => {
    if (shown && !wasShown.current && ready) restore(places.current[at.current]?.top ?? {})
    wasShown.current = shown
  }, [shown, ready, restore])

  const goTo = useCallback((n: number, dir: 1 | -1) => {
    const m = reachable(places.current, n, dir, live.current.exists)
    if (m !== n) history.replaceState({ n: m }, '')
    const p = places.current[m] ?? { v: live.current.home, top: {} }
    if (same(p.v, live.current.view)) { at.current = m; setCanBack(m > 0); return }
    going.current = m
    live.current.open(p.v)
  }, [])

  useEffect(() => {
    const onPop = (e: PopStateEvent) => {
      const n = e.state?.n
      if (typeof n !== 'number' || n === at.current) return // a #/privacy style address, handled by hashchange
      const dialog = document.querySelector<HTMLDialogElement>('dialog[open]')
      if (dialog) { history.pushState({ n: at.current }, ''); dialog.close(); return } // Back closes what is on top first, and stays on the page
      goTo(n, n < at.current ? -1 : 1)
    }
    window.addEventListener('popstate', onPop)
    window.addEventListener('pagehide', save)
    return () => { window.removeEventListener('popstate', onPop); window.removeEventListener('pagehide', save); restoring.current?.() }
  }, [goTo, save])

  const back = useCallback(() => {
    if (at.current <= 0) return
    if (history.state?.n === at.current) return history.back()
    const n = at.current - 1 // the address was changed by a link in between: step back by hand
    history.pushState({ n }, '')
    goTo(n, -1)
  }, [goTo])

  const onScrollCapture = useCallback((e: UIEvent<HTMLElement>) => {
    const p = places.current[at.current]
    if (restoring.current || going.current !== null || !p) return
    const el = e.target as HTMLElement
    const key = el === pane.current ? 'pane' : SCROLLERS.find((s) => el.matches?.(s))
    if (key) p.top[key] = Math.round(el.scrollTop)
  }, [pane])

  return { canBack, back, onScrollCapture }
}
