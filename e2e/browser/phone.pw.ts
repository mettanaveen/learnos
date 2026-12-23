// The whole first journey on a 390 px phone. Fake AI, no real key.
import path from 'node:path'
import { expect, test, type Page } from '@playwright/test'
import { setup } from './fake.ts'
import { answer, newCourse, openFirstLesson, shot } from './flow.ts'

test.beforeEach(async ({ page }) => { await setup(page) })
const fits = (page: Page) => page.evaluate(() => { const m = document.querySelector('#main')!; return { page: document.documentElement.scrollWidth <= innerWidth, pane: m.scrollWidth <= m.clientWidth } })
const ok = { page: true, pane: true }
const small = (page: Page) => page.evaluate(() => [...document.querySelectorAll<HTMLElement>('button')].filter((e) => e.offsetParent && !e.classList.contains('link') && e.getBoundingClientRect().height < 44).map((e) => e.textContent))
const axe = async (page: Page) => {
  await page.addScriptTag({ path: path.resolve('node_modules/axe-core/axe.min.js') })
  return page.evaluate(async () => (await (window as any).axe.run(document, { resultTypes: ['violations'] })).violations.filter((v: any) => /critical|serious/.test(v.impact)).map((v: any) => `${v.id}: ${v.nodes[0].target.join(' ')}`))
}

test('home, course, lesson and You fit a phone, and the main action is on the first screen', async ({ page }) => {
  await page.goto('/')
  await expect(page.getByRole('button', { name: 'Start', exact: true })).toBeInViewport()
  expect(await fits(page)).toEqual(ok); expect(await axe(page)).toEqual([]); await shot(page, 'phone-home')
  await newCourse(page)
  await expect(page.getByRole('button', { name: 'Start', exact: true })).toBeInViewport({ ratio: 1 })
  expect(await fits(page)).toEqual(ok); expect(await small(page)).toEqual([]); expect(await axe(page)).toEqual([]); await shot(page, 'phone-course')
  await openFirstLesson(page)
  expect(await fits(page)).toEqual(ok); expect(await small(page)).toEqual([]); expect(await axe(page)).toEqual([]); await shot(page, 'phone-lesson')
  await answer(page, 'wrong')
  await expect(page.getByText('Not quite yet.')).toBeInViewport(); await page.waitForTimeout(500); await shot(page, 'phone-wrong')
  await page.getByRole('button', { name: 'Try again' }).tap() // the choices are one tap away, not a scroll hunt
  await expect(page.getByText(/^a larger /).first()).toBeInViewport()
  await page.getByRole('button', { name: 'You', exact: true }).tap()
  await page.getByLabel('Name').fill('Asha')
  await expect(page.getByRole('heading', { name: 'Asha' })).toBeVisible()
  expect(await fits(page)).toEqual(ok); expect(await axe(page)).toEqual([]); await shot(page, 'phone-you')
})

test('the first-start form fits a phone for every provider', async ({ page }) => {
  await setup(page, {}, { keyed: false })
  await page.goto('/')
  const provider = page.getByLabel('Provider', { exact: true })
  for (const v of ['gemini', 'openrouter', 'nvidia', 'groq', 'custom']) {
    await provider.selectOption(v)
    expect(await fits(page), v).toEqual(ok); expect(await small(page), v).toEqual([])
    const over = await page.evaluate(() => { const r = document.querySelector('.panel')!.getBoundingClientRect(); return [...document.querySelectorAll('.panel *')].filter((e) => e.getBoundingClientRect().right > r.right).map((e) => e.tagName) })
    expect(over, v).toEqual([])
  }
  expect(await axe(page)).toEqual([]); await shot(page, 'phone-first-start')
})
