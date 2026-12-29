// After a miss in a review: the note, one more try, then the full answer. The key never travels before it is due. Fake AI, no real key.
import { expect, test, type Page } from '@playwright/test'
import { bodies, setup } from './fake.ts'
import { answer, newCourse, openFirstLesson, shot } from './flow.ts'

const fits = (page: Page) => page.evaluate(() => { const m = document.querySelector('#main') ?? document.documentElement; return m.scrollWidth <= m.clientWidth && document.documentElement.scrollWidth <= innerWidth })
const both = async (page: Page, name: string) => { // phone and wide; the phone is left on
  await page.setViewportSize({ width: 1280, height: 800 }); await page.waitForTimeout(200); await shot(page, `${name}-wide`); expect(await fits(page)).toBe(true)
  await page.setViewportSize({ width: 390, height: 844 }); await page.waitForTimeout(200); await shot(page, `${name}-phone`); expect(await fits(page)).toBe(true)
}
const learnt = async (page: Page) => {
  await setup(page)
  await page.setViewportSize({ width: 390, height: 844 })
  await newCourse(page); await openFirstLesson(page)
  for (let n = 0; n < 4; n++) { await answer(page, 'right'); await expect(page.getByText('Yes, that works.')).toBeVisible(); await page.getByRole('button', { name: 'Next', exact: true }).click() }
  await page.waitForTimeout(600)
}
const later = async (page: Page, days: number) => { await page.clock.setSystemTime(Date.now() + days * 864e5); await page.reload(); await page.getByRole('button', { name: 'Home', exact: true }).click() }
const retry = async (page: Page, option: RegExp) => { await page.getByRole('radio', { name: option }).check(); await page.getByRole('button', { name: 'Check again' }).click() }

test('mixed review: a miss leads to the right answer and why', async ({ page }) => {
  await learnt(page); await later(page, 1)
  await page.getByRole('button', { name: /^One question from last time/ }).click()
  await page.getByRole('radio', { name: /^a smaller / }).check()
  await page.getByRole('button', { name: 'Check' }).click()
  await expect(page.getByText(/^Try once more/)).toBeVisible()
  expect(await page.evaluate(() => document.activeElement?.className)).toContain('result') // the keyboard stays in place
  await expect(page.getByText(/Full answer/)).toHaveCount(0)
  await both(page, 'right-mixed-miss')
  await retry(page, /^no change/)
  await expect(page.getByText(/Full answer/)).toBeVisible(); await expect(page.getByText(/Because a larger/)).toBeVisible()
  await both(page, 'right-mixed-shown')
  await page.getByRole('button', { name: 'Finish' }).click()
  await expect(page.getByText('Done — 0 of 1 right')).toBeVisible()
})
test('did it stick: “I don’t remember” needs two tries, and only the first answer is kept', async ({ page }) => {
  await learnt(page); await later(page, 8)
  await page.getByRole('button', { name: /Did it stick\?/ }).click()
  await page.getByRole('button', { name: 'I don’t remember' }).click({ timeout: 15_000 })
  await both(page, 'right-stick-miss')
  bodies.length = 0
  await retry(page, /^a smaller /)
  await expect(page.getByText(/^Try once more/)).toBeVisible()
  expect(bodies.filter((b) => b.includes('"verdict"')).join()).not.toMatch(/a larger|Because/)
  await retry(page, /^a smaller /)
  await expect(page.getByText(/Full answer/)).toBeVisible()
  await both(page, 'right-stick-shown')
})
test('practice exam: missed questions can be gone over after the result', async ({ page }) => {
  await learnt(page)
  await page.getByRole('button', { name: /Course$/ }).first().click()
  await page.getByText('Independent practice exam').click()
  await page.getByRole('group', { name: 'Topics' }).getByRole('checkbox').first().check()
  await page.getByRole('button', { name: 'Generate exam' }).click()
  await page.getByRole('radio', { name: /^a smaller / }).check({ timeout: 15_000 })
  await page.getByRole('button', { name: 'Submit all answers' }).click()
  await expect(page.getByText('0 of 1 correct')).toBeVisible()
  await page.getByText('See the right answer').click()
  await page.getByText('See the right answer').scrollIntoViewIfNeeded()
  await both(page, 'right-exam-miss')
  await retry(page, /^no change/)
  await expect(page.getByText(/Full answer/)).toBeVisible()
  await both(page, 'right-exam-shown')
  await expect(page.getByText('0 of 1 correct')).toBeVisible()
})
