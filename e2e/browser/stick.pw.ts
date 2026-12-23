// "Did it stick?" from the first lesson to the check a week later, on a phone-sized screen. Fake AI, no real key.
import { expect, test } from '@playwright/test'
import { setup } from './fake.ts'
import { answer, newCourse, openFirstLesson, shot } from './flow.ts'

test('a week after a lesson, one new question shows whether it lasted', async ({ page }) => {
  await setup(page)
  await page.setViewportSize({ width: 390, height: 844 })
  await newCourse(page)
  await openFirstLesson(page)
  await answer(page, 'wrong')
  for (let n = 0; n < 4; n++) {
    await answer(page, 'right')
    await expect(page.getByText('Yes, that works.')).toBeVisible()
    await page.getByRole('button', { name: 'Next', exact: true }).click()
  }
  const you = () => page.getByRole('button', { name: 'You', exact: true }).click()
  await you()
  await expect(page.getByText(/^Next: .+, in 7 days\.$/)).toBeVisible() // not ready on the day
  await page.clock.setSystemTime(Date.now() + 8 * 864e5)
  await page.reload()
  await page.getByRole('button', { name: 'Home', exact: true }).click()
  await expect(page.getByRole('button', { name: /Did it stick\? 1 topic is ready/ })).toBeVisible()
  await you()
  await shot(page, 'stick-ready')
  await page.getByRole('button', { name: 'Check it now' }).click()
  await expect(page.getByText(/You last worked on this 8 days ago/)).toBeVisible()
  await expect(page.getByText(/^a larger /).first()).toBeVisible({ timeout: 15_000 })
  await expect(page.getByRole('button', { name: /hint/i })).toHaveCount(0)
  await answer(page, 'right')
  await expect(page.getByText('It stuck.')).toBeVisible()
  await expect(page.getByText(/At first you answered/)).toContainText('a smaller')
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
  await page.waitForTimeout(300); await shot(page, 'stick-held')
  await page.getByRole('button', { name: 'See your page' }).click()
  await expect(page.getByText(/Next: .+, in 30 days/)).toBeVisible()
  await shot(page, 'stick-you')
})
