// The next day, Home offers one question from the last lesson, on a phone-sized screen.
import { expect, test } from '@playwright/test'
import { setup } from './fake.ts'
import { answer, newCourse, openFirstLesson, shot } from './flow.ts'

test('the day after a lesson, Home offers one question from it, once', async ({ page }) => {
  await setup(page)
  await page.setViewportSize({ width: 390, height: 844 })
  await newCourse(page)
  await openFirstLesson(page)
  for (let n = 0; n < 4; n++) {
    await answer(page, 'right')
    await expect(page.getByText('Yes, that works.')).toBeVisible()
    await page.getByRole('button', { name: 'Next', exact: true }).click()
  }
  const start = Date.now(), offer = page.getByRole('button', { name: /^One question from last time/ })
  const home = async (hours: number) => { await page.waitForTimeout(600); await page.clock.setSystemTime(start + hours * 3600_000); await page.reload(); await page.getByRole('button', { name: 'Home', exact: true }).click(); await expect(page.getByText('Due for a look')).toBeVisible() }
  await home(19)
  await expect(page.getByText('Nothing is fading yet.')).toBeVisible()
  await expect(offer).toHaveCount(0)
  await home(21)
  await expect(offer).toBeVisible()
  await expect(page.getByText('Nothing is fading yet.')).toHaveCount(0)
  await offer.scrollIntoViewIfNeeded(); await shot(page, 'nextday-home')
  expect(await page.evaluate(() => { const m = document.querySelector('#main')!; return m.scrollWidth <= m.clientWidth })).toBe(true)
  await offer.click()
  await expect(page.getByText(/^Question 1 of 1\./)).toBeVisible(); await shot(page, 'nextday-question')
  await page.getByRole('radio', { name: /^a larger / }).check()
  await page.getByRole('button', { name: 'Check' }).click()
  await expect(page.getByText('Yes, that works.')).toBeVisible()
  await page.getByRole('button', { name: 'Finish' }).click()
  await page.getByRole('button', { name: 'Back to Home' }).click()
  await expect(offer).toHaveCount(0)
  await home(22) // the answer was kept: not offered again the same day
  await expect(offer).toHaveCount(0)
})
