// A practice exam like the real one (#109): several questions, a clock, a reload in the middle, one question that cannot be written.
import { expect, test, type Page } from '@playwright/test'
import { fake, setup } from './fake.ts'
import { answer, newCourse, openFirstLesson, shot } from './flow.ts'

const fits = (page: Page) => page.evaluate(() => { const m = document.querySelector('#main') ?? document.documentElement; return m.scrollWidth <= m.clientWidth && document.documentElement.scrollWidth <= innerWidth })
test.use({ viewport: { width: 390, height: 844 } })
test.afterEach(() => { fake.tweak = undefined }) // the next file shares this fake AI
test('five questions with a clock: a reload keeps answers and time, a failed question is left out, hints come afterwards', async ({ page }) => {
  test.slow()
  await setup(page)
  await newCourse(page)
  await openFirstLesson(page)
  await answer(page, 'right')
  await page.waitForTimeout(600)
  await page.getByRole('button', { name: /Course$/ }).first().click()
  const progress = await page.getByText(/concepts at your target so far/).textContent()
  let asked = 0
  fake.tweak = (kind, json) => { if (kind === 'concept') { const n = ++asked; for (const r of json.rungs) for (const i of r.items) i.prompt = `Case ${n}. ${i.prompt}` } return json }
  let calls = 0
  await page.route('**/api/concept', (r) => (++calls === 2 ? r.fulfill({ status: 500, contentType: 'application/json', body: '{"code":"UPSTREAM","error":"Busy"}' }) : r.fallback()))
  await page.locator('summary', { hasText: 'Independent practice exam' }).click()
  await page.getByRole('combobox', { name: 'Questions' }).selectOption('5')
  await page.getByRole('combobox', { name: 'Clock' }).selectOption('15')
  await page.getByRole('button', { name: 'Generate exam' }).scrollIntoViewIfNeeded()
  await shot(page, 'exam-choose'); expect(await fits(page)).toBe(true)
  await page.getByRole('button', { name: 'Generate exam' }).click()
  const right = page.getByRole('radio', { name: /^a larger / }), wrong = page.getByRole('radio', { name: /^a smaller / })
  await expect(right).toHaveCount(4, { timeout: 30_000 })
  await expect(page.getByText('1 of 5 questions could not be written and is left out.')).toBeVisible()
  await right.nth(0).check(); await wrong.nth(1).check()
  await expect(page.getByRole('timer')).toBeInViewport() // the clock stays in sight
  await shot(page, 'exam-running'); expect(await fits(page)).toBe(true)
  await page.setViewportSize({ width: 1280, height: 800 }); await shot(page, 'exam-running-wide'); await page.setViewportSize({ width: 390, height: 844 })
  await page.reload()
  await expect(right).toHaveCount(4)
  await expect(right.nth(0)).toBeChecked(); await expect(wrong.nth(1)).toBeChecked(); await expect(right.nth(2)).not.toBeChecked()
  await expect(page.getByRole('timer')).toHaveText(/1[45] minutes left/)
  await right.nth(2).check()
  await expect(page.getByText('1 question has no answer yet. It counts as missed.')).toBeVisible()
  await page.getByRole('button', { name: 'Submit all answers' }).scrollIntoViewIfNeeded()
  await shot(page, 'exam-submit')
  await page.getByRole('button', { name: 'Submit all answers' }).click()
  await expect(page.getByText('2 of 4 correct')).toBeVisible()
  await expect(page.getByText(/^Try it again with hints/)).toHaveCount(2)
  await page.getByText('2 of 4 correct').scrollIntoViewIfNeeded()
  await shot(page, 'exam-result'); expect(await fits(page)).toBe(true)
  await expect(page.getByText(/concepts at your target so far/)).toHaveText(progress!) // marks change no progress
  await page.getByRole('button', { name: /^Go over / }).click()
  await expect(page.getByText(/Question \d of/)).toBeVisible()
})
