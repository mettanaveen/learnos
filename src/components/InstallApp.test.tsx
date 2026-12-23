// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeAll, expect, it, vi } from 'vitest'
import InstallApp from './InstallApp.tsx'
import { watchInstall } from '../pwa.ts'

const offer = () => {
  const e = Object.assign(new Event('beforeinstallprompt', { cancelable: true }), { prompt: vi.fn(async () => {}), userChoice: Promise.resolve({ outcome: 'dismissed' }) })
  act(() => { window.dispatchEvent(e) })
  return e
}
const button = () => screen.queryByRole('button', { name: 'Install LearnOS' })
beforeAll(watchInstall) // main.tsx does this at startup
afterEach(() => { act(() => { window.dispatchEvent(new Event('appinstalled')) }); cleanup() })

it('an offer made before Settings was opened still shows the button, and it installs', async () => {
  const e = offer()
  expect(e.defaultPrevented).toBe(true)
  render(<InstallApp />)
  fireEvent.click(button()!)
  expect(e.prompt).toHaveBeenCalledTimes(1)
  await waitFor(() => expect(button()).toBeNull()) // one answer per offer
})
it('an offer made while Settings is open shows the button', () => {
  render(<InstallApp />)
  expect(button()).toBeNull()
  offer()
  expect(button()).toBeTruthy()
})
it('installing from the browser menu drops the offer, also after Settings is opened again', () => {
  offer()
  const { unmount } = render(<InstallApp />)
  act(() => { window.dispatchEvent(new Event('appinstalled')) })
  expect(screen.getByText(/running as an installed app/)).toBeTruthy()
  unmount()
  render(<InstallApp />)
  expect(button()).toBeNull()
})
