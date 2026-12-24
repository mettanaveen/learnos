// Issue 94: a keyboard and screen reader learner goes from step to step without being dropped at the top of the page. Fake AI, no real key.
import { expect, test, type Page } from '@playwright/test'
import { setup } from './fake.ts'
import { answer, newCourse } from './flow.ts'

test.beforeEach(async ({ page }) => { await setup(page) })
const press = (page: Page, name: string) => page.getByRole('button', { name, exact: true }).last().press('Enter')

test('the keyboard goes on to the heading of each new part of a lesson', async ({ page }) => {
  await newCourse(page)
  await press(page, 'Start')
  const about = page.getByRole('heading', { name: /^Overview: / })
  await expect(about).toBeVisible()
  await expect(about).not.toBeFocused() // opening a lesson is not a step inside it
  await press(page, 'Start the lesson')
  const title = page.locator('.work h1')
  await expect(title).toBeFocused(); await expect(title).toBeInViewport()
  await page.keyboard.press('Tab') // and on from there, not from the top of the page
  expect(await page.evaluate(() => !!document.activeElement?.closest('.work'))).toBe(true)
  await page.getByPlaceholder('Your best guess, in your own words').fill('I think it grows')
  await press(page, 'Show me the idea')
  await expect(page.getByText('From your guess')).toBeVisible()
  await expect(title).toBeFocused(); await expect(title).toBeInViewport()
  await press(page, 'Pause')
  await expect(page.getByRole('heading', { name: 'Good place to stop' })).toBeFocused()
  await press(page, 'Keep going')
  await expect(title).toBeFocused()
  await press(page, 'Explain another way') // the button is off while the AI writes, which drops the focus too
  await expect(page.getByRole('heading', { name: 'A different way to see it' })).toBeFocused()
  await press(page, 'Got it, try questions')
  const line = page.getByText(/^Question 1 of/)
  await expect(line).toBeFocused(); await expect(line).toBeInViewport()
  const group = page.locator('fieldset.opts')
  await expect(group.getByRole('radio').first()).toBeVisible()
  const q = (await group.locator('legend').innerText()).trim()
  expect(q.length).toBeGreaterThan(5)
  await expect(page.getByRole('group', { name: q })).toBeVisible()
  const total = Number(/of (\d+)/.exec(await line.innerText())![1])
  for (let n = 1; n <= total; n++) { await answer(page, 'right', false); await press(page, 'Check'); await expect(page.locator('.result')).toBeFocused(); await press(page, 'Next') }
  await expect(page.getByRole('heading', { name: /^(Good work so far|You’ve got)/ })).toBeFocused()
})
