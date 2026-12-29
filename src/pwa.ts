import { storeThen } from './saving.ts'
// Service worker registration (production, secure contexts only) and the "new version" signal.
export const UPDATE_EVENT = 'learnos-update'
export let pendingUpdate: (() => void) | null = null
export const applyUpdate = () => pendingUpdate?.()

// The browser offers installation once, soon after the page loads, long before Settings is opened: keep the offer until the button needs it.
export type InstallPrompt = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: string }> }
export const INSTALL_EVENT = 'learnos-install'
export let installPrompt: InstallPrompt | null = null
const setInstall = (p: InstallPrompt | null) => { installPrompt = p; window.dispatchEvent(new Event(INSTALL_EVENT)) }
export function watchInstall() {
  window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); setInstall(e as InstallPrompt) })
  window.addEventListener('appinstalled', () => setInstall(null))
}
// The browser accepts one answer per offer, so it is spent either way.
export async function install(): Promise<void> {
  const p = installPrompt
  if (!p) return
  try { await p.prompt(); await p.userChoice } finally { setInstall(null) }
}

export function registerSw() {
  const onWaiting = (activate: () => void) => { pendingUpdate = activate; window.dispatchEvent(new Event(UPDATE_EVENT)) }
  if (!import.meta.env.PROD || !('serviceWorker' in navigator) || !window.isSecureContext) return
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').then((reg) => {
      // first visit: hand the worker the /assets files this page already loaded, so it works offline next time
      const assets = () => performance.getEntriesByType('resource').map((r) => { try { const u = new URL(r.name); return u.origin === location.origin && u.pathname.startsWith('/assets/') ? u.pathname : '' } catch { return '' } }).filter(Boolean)
      navigator.serviceWorker.ready.then((r) => r.active?.postMessage({ type: 'CACHE_URLS', urls: assets() })).catch(() => {})
      const offer = (w: ServiceWorker) => onWaiting(() => w.postMessage('SKIP_WAITING'))
      if (reg.waiting && navigator.serviceWorker.controller) offer(reg.waiting)
      reg.addEventListener('updatefound', () => {
        const w = reg.installing
        w?.addEventListener('statechange', () => { if (w.state === 'installed' && navigator.serviceWorker.controller) offer(w) })
      })
    }).catch(() => {})
    let reloading = false
    const had = !!navigator.serviceWorker.controller
    navigator.serviceWorker.addEventListener('controllerchange', () => { if (had && !reloading) { reloading = true; storeThen(() => location.reload()) } })
  })
}
