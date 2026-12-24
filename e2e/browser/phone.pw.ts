// The whole first journey on a 390 px phone. Fake AI, no real key.
import path from 'node:path'
import { expect, test, type Locator, type Page } from '@playwright/test'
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

test('a question about the lesson stays one closed line, so each press shows the next part of the lesson', async ({ page }) => {
  await newCourse(page) // the fake AI finds no open source, so every lesson comes with the "no source" question
  await page.getByRole('button', { name: 'Start', exact: true }).last().tap()
  const line = page.getByText('No good open source was found. Add one?')
  const nothingOpen = async () => { await expect(line).toBeInViewport(); await expect(page.getByRole('radio', { name: 'I will paste a link' })).toHaveCount(0) }
  await expect(page.getByRole('heading', { level: 1 })).toBeInViewport(); await nothingOpen(); await shot(page, 'phone-about')
  await expect(page.getByRole('button', { name: 'Start the lesson' })).toBeInViewport({ ratio: 1 })
  await page.getByRole('button', { name: 'Start the lesson' }).tap()
  await expect(page.getByPlaceholder('Your best guess, in your own words')).toBeInViewport(); await nothingOpen(); await shot(page, 'phone-guess')
  await expect(page.getByRole('button', { name: 'Show me the idea' })).toBeInViewport({ ratio: 1 })
  await page.getByPlaceholder('Your best guess, in your own words').fill('I think it grows')
  await page.getByRole('button', { name: 'Show me the idea' }).tap()
  await expect(page.getByText('From your guess')).toBeInViewport(); await nothingOpen(); await shot(page, 'phone-idea')
  expect(await fits(page)).toEqual(ok); expect(await small(page)).toEqual([]); expect(await axe(page)).toEqual([])
  await line.tap() // still there for who wants it
  await expect(page.getByRole('radio', { name: 'I will paste a link' })).toBeInViewport()
  await page.getByText('Continue without').tap()
  await page.getByRole('button', { name: 'Continue', exact: true }).tap()
  await expect(line).toHaveCount(0)
})

test('only the pane scrolls: the page behind it is never taller than the screen', async ({ page }) => {
  const extra = () => page.evaluate(() => { window.scrollTo(0, 500); return { taller: document.documentElement.scrollHeight - innerHeight, moved: Math.round(scrollY) } })
  const still = { taller: 0, moved: 0 }
  await newCourse(page); expect(await extra(), 'course').toEqual(still)
  await page.getByRole('button', { name: 'Start', exact: true }).last().tap()
  await page.getByRole('button', { name: 'Start the lesson' }).tap()
  await page.getByPlaceholder('Your best guess, in your own words').fill('I think it grows'); expect(await extra(), 'guess').toEqual(still)
  await page.getByRole('button', { name: 'Show me the idea' }).tap()
  await expect(page.getByRole('button', { name: 'Got it, try questions' })).toBeAttached(); expect(await extra(), 'idea').toEqual(still)
  await page.getByRole('button', { name: 'Got it, try questions' }).tap()
  await expect(page.getByText(/Question 1 of/)).toBeVisible(); expect(await extra(), 'question').toEqual(still)
  await answer(page, 'wrong')
  await expect(page.getByText('Not quite yet.')).toBeVisible(); expect(await extra(), 'feedback').toEqual(still)
  await page.getByRole('button', { name: 'You', exact: true }).tap()
  await expect(page.getByLabel('Name')).toBeVisible(); expect(await extra(), 'You').toEqual(still)
  await expect(page.getByRole('button', { name: 'Home', exact: true })).toBeInViewport({ ratio: 1 })
})

test('after "Next" the new question is at the top of the screen, and after the last one the summary is', async ({ page }) => {
  await newCourse(page); await openFirstLesson(page)
  const top = async (what: string) => { await page.waitForTimeout(500); return page.evaluate((w) => { const pane = document.querySelector('#main')!.getBoundingClientRect(); const e = [...document.querySelectorAll('#main *')].find((x) => x.textContent!.startsWith(w) && x.getBoundingClientRect().height)!; return Math.round(e.getBoundingClientRect().top - pane.top) }, what) }
  const total = Number(/of (\d+)/.exec(await page.getByText(/Question 1 of/).innerText())![1])
  for (let n = 1; n <= total; n++) {
    await answer(page, 'right')
    await page.getByRole('button', { name: 'Next', exact: true }).tap()
    const what = n < total ? `Question ${n + 1} of` : 'Good work so far'
    await expect(page.getByText(what).first()).toBeInViewport({ ratio: 1 })
    const y = await top(what)
    expect(y, what).toBeGreaterThanOrEqual(0); expect(y, what).toBeLessThan(120)
    if (n === 1 || n === total) await shot(page, `phone-next-${n}`)
  }
  await page.getByRole('button', { name: /more questions/i }).first().tap() // new questions from the summary start at the top too
  await expect(page.getByText(/Question 1 of/)).toBeInViewport({ ratio: 1 })
})

test('each step of a lesson starts where the eye is: its heading is on the screen, focused for screen readers, with no focus ring after a tap', async ({ page }) => {
  await newCourse(page)
  await page.getByRole('button', { name: 'Start', exact: true }).last().tap()
  const at = async (what: Locator) => { await expect(what).toBeFocused(); await expect(what).toBeInViewport({ ratio: 1 }); expect(await what.evaluate((e) => e.matches(':focus-visible'))).toBe(false) }
  const title = page.locator('.work h1')
  await page.getByRole('button', { name: 'Start the lesson' }).tap(); await at(title)
  await page.getByPlaceholder('Your best guess, in your own words').fill('I think it grows')
  await page.getByRole('button', { name: 'Show me the idea' }).tap(); await at(title)
  await expect(page.getByText('From your guess')).toBeInViewport()
  await page.getByRole('button', { name: 'Got it, try questions' }).tap(); await at(page.getByText(/^Question 1 of/)) // from the very bottom of a long page
  expect(await page.evaluate(() => scrollY)).toBe(0)
})

test('Settings: every checkbox has a line of its own', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('button', { name: 'Settings' }).tap()
  const boxes = page.getByRole('dialog', { name: 'Settings' }).locator('label:has(> input[type="checkbox"])')
  await expect(boxes.filter({ hasText: 'Saver mode' })).toBeVisible()
  const at = await boxes.evaluateAll((els) => els.filter((e) => e.checkVisibility()).map((e) => { const r = e.getBoundingClientRect(); return { top: r.top, bottom: r.bottom, height: r.height, text: e.textContent } }))
  expect(at.length).toBeGreaterThan(3)
  for (let i = 1; i < at.length; i++) expect(at[i].top, `${at[i].text}`).toBeGreaterThanOrEqual(at[i - 1].bottom - 0.5)
  expect(at.filter((a) => a.height < 44).map((a) => a.text)).toEqual([]) // easy to tap
  await boxes.filter({ hasText: 'Saver mode' }).scrollIntoViewIfNeeded(); await shot(page, 'phone-settings')
})
