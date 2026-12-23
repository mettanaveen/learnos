// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react'
import { Suspense } from 'react'
import { afterEach, expect, it, vi } from 'vitest'
import { lazyNow } from './lazyNow.ts'

afterEach(cleanup)
const Page = ({ name }: { name: string }) => <p>{name}</p>
const show = (C: ReturnType<typeof lazyNow<{ name: string }>>) => render(<Suspense fallback={<p>Loading…</p>}><C name="lesson" /></Suspense>)

it('a screen that was fetched ahead shows at once, without the fallback', async () => {
  const load = vi.fn(async () => ({ default: Page })), C = lazyNow(load)
  C.preload(); C.preload(); await Promise.resolve(); await Promise.resolve()
  show(C)
  expect(screen.queryByText('Loading…')).toBeNull(); expect(screen.getByText('lesson')).toBeTruthy(); expect(load).toHaveBeenCalledTimes(1)
})
it('without that it waits like any other lazy screen, and is fetched once', async () => {
  const load = vi.fn(async () => ({ default: Page })), C = lazyNow(load)
  show(C); expect(screen.getByText('Loading…')).toBeTruthy(); expect(await screen.findByText('lesson')).toBeTruthy(); expect(load).toHaveBeenCalledTimes(1)
})
it('an early download that failed is tried again when the screen opens', async () => {
  const load = vi.fn(async () => ({ default: Page })).mockRejectedValueOnce(new Error('offline')), C = lazyNow(load)
  C.preload(); await new Promise((r) => setTimeout(r)); show(C)
  expect(await screen.findByText('lesson')).toBeTruthy(); expect(load).toHaveBeenCalledTimes(2)
})
