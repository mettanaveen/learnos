import { lazy, type ComponentType } from 'react'

// Like lazy(), and it can be fetched ahead of time. What is already here renders at once: plain lazy() would show the fallback for a moment even then.
export function lazyNow<P extends object>(load: () => Promise<{ default: ComponentType<P> }>) {
  let got: { default: ComponentType<P> } | null = null, on: Promise<{ default: ComponentType<P> }> | null = null
  const fetch = () => (on ??= load().then((m) => (got = m), (e) => { on = null; throw e })) // an early download that failed is tried again when the screen opens
  const now = (m: { default: ComponentType<P> }) => ({ then: (ok: (m: { default: ComponentType<P> }) => void) => ok(m) }) as unknown as Promise<{ default: ComponentType<P> }>
  return Object.assign(lazy(() => (got ? now(got) : fetch())), { preload: () => { void fetch().catch(() => {}) } })
}
