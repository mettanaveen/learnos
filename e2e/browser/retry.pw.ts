// A lesson that could not be written: "Try again" must show at once that it is working, also with a slow model.
import { expect, test } from '@playwright/test'
import { setup } from './fake.ts'
import { newCourse, shot } from './flow.ts'

test('"Try again" on a failed lesson takes the error away and says the lesson is being prepared', async ({ page }) => {
  await setup(page)
  await page.setViewportSize({ width: 390, height: 844 })
  let answer: 'fail' | 'wait' = 'fail', asked = 0
  let go = () => {}
  await page.route('**/api/concept', async (r) => {
    asked++
    if (answer === 'wait') { await new Promise<void>((ok) => { go = ok }); if (answer === 'wait') return r.fallback() }
    return r.fulfill({ status: 503, json: { error: 'The model is busy.' } })
  })
  await newCourse(page)
  await page.getByRole('button', { name: 'Start', exact: true }).last().click()
  const err = page.getByText('The model is busy.'), again = page.getByRole('button', { name: 'Try again' }), busy = page.getByText(/^Preparing a lesson on/)
  await expect(err).toBeVisible()
  const before = asked
  answer = 'wait'
  await again.click()
  await expect(busy).toBeVisible({ timeout: 1000 })
  await expect(err).toHaveCount(0); await expect(again).toHaveCount(0)
  await shot(page, 'retry-working')
  // leaving and coming back still shows it working, and asks no second time
  await page.getByRole('button', { name: 'Home', exact: true }).click()
  await page.getByRole('button', { name: 'Continue' }).click()
  await expect(busy).toBeVisible(); await expect(err).toHaveCount(0)
  expect(asked).toBe(before + 1)
  answer = 'fail'; go() // it fails again: the reason and the button come back
  await expect(err).toBeVisible()
  answer = 'wait'
  await again.click()
  await expect(busy).toBeVisible()
  await expect.poll(() => asked).toBe(before + 2)
  go()
  await expect(page.getByRole('button', { name: 'Start the lesson' })).toBeVisible()
})
