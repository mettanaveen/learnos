// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, expect, it, vi } from 'vitest'
import { storeThen } from '../saving.ts'
import { Workspace } from './Projects.tsx'

;(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true
afterEach(() => { document.body.innerHTML = '' })

it('a project text typed just before the app reloads itself is stored first', async () => {
  const el = document.body.appendChild(document.createElement('div')), root = createRoot(el), order: string[] = []
  const p = { id: 'p', courseId: 'c', title: 'T', kind: 'conceptual', pitch: '', uses: [], steps: [], notes: '', status: 'active', updatedAt: 1 } as any
  await act(async () => { root.render(<Workspace p={p} onChange={async (x) => { await Promise.resolve(); order.push(x.notes) }} onDelete={() => {}} />) })
  const box = el.querySelector<HTMLTextAreaElement>('#p-notes')!
  await act(async () => { Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!.call(box, 'It bends'); box.dispatchEvent(new Event('input', { bubbles: true })) })
  await new Promise<void>((ok) => storeThen(() => { order.push('reload'); ok() }))
  expect(order).toEqual(['It bends', 'reload'])
  await act(async () => { root.unmount() })
  const reload = vi.fn(); storeThen(reload); expect(reload).toHaveBeenCalled()
})
