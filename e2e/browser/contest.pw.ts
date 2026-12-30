// "I think this is marked wrong": set aside in the lesson, seen on the You page, asked again the next day in another form. Fake AI, no real key.
import { expect, test, type Page } from '@playwright/test'
import { setup } from './fake.ts'
import { answer, newCourse, openFirstLesson, shot } from './flow.ts'

const fits = (page: Page) => page.evaluate(() => { const m = document.querySelector('#main') ?? document.documentElement; return m.scrollWidth <= m.clientWidth && document.documentElement.scrollWidth <= innerWidth })
const both = async (page: Page, name: string, at: string) => { // phone and wide; the phone is left on
  for (const [kind, width, height] of [['wide', 1280, 800], ['phone', 390, 844]] as const) { await page.setViewportSize({ width, height }); await page.waitForTimeout(200); await page.getByText(at).first().scrollIntoViewIfNeeded(); await shot(page, `${name}-${kind}`); expect(await fits(page)).toBe(true) }
}
const link = (page: Page) => page.getByRole('button', { name: 'I think this is marked wrong' })
const you = (page: Page) => page.getByRole('button', { name: 'You', exact: true }).click()

test('a contested miss does not count, is listed, and comes back as a new question', async ({ page }) => {
  await setup(page)
  await page.setViewportSize({ width: 390, height: 844 })
  await newCourse(page); await openFirstLesson(page)
  const first = await page.getByText(/In Calculus.*\(set 0\)/).first().textContent()
  await answer(page, 'wrong'); await expect(link(page)).toHaveCount(0)
  await page.getByRole('button', { name: 'Check' }).click()
  await expect(link(page)).toBeVisible(); await expect(page.getByText(/Full answer/)).toHaveCount(0)
  await link(page).click()
  await expect(page.getByText('Set aside. It does not count.')).toBeVisible()
  await page.getByLabel(/What is wrong with it/).fill('My answer means the same')
  await both(page, 'contest-lesson', 'Set aside. It does not count.')
  await page.getByRole('button', { name: 'Save the note' }).click(); await expect(page.getByText(/Your note: “My answer means the same”/)).toBeVisible()
  await page.getByRole('button', { name: 'Next', exact: true }).click()
  await answer(page, 'wrong'); await page.getByRole('button', { name: 'Check' }).click()
  await link(page).click()
  await expect(page.getByText(/You set aside another answer on this topic/)).toBeVisible() // not every miss can go
  await both(page, 'contest-refused', 'You set aside another answer on this topic')
  await page.getByRole('button', { name: 'Next', exact: true }).click()
  await page.waitForTimeout(600); await page.reload()
  await you(page)
  const list = page.getByRole('region', { name: 'Set aside' })
  await expect(list).toContainText('My answer means the same'); await expect(list).toContainText('a smaller'); await expect(list).toContainText('comes tomorrow')
  await both(page, 'contest-you', 'You think these were marked wrong')
  await page.clock.setSystemTime(Date.now() + 25 * 3600_000); await page.reload()
  await page.getByRole('button', { name: 'Home', exact: true }).click()
  const offer = page.getByRole('button', { name: 'A new question for an answer you set aside' })
  await both(page, 'contest-home', 'A new question for an answer you set aside')
  await offer.click()
  await expect(page.getByText(/One new question, no hints/)).toBeVisible()
  await expect(page.locator('main textarea, main input[type=radio]').first()).toBeVisible({ timeout: 15_000 })
  expect(await page.locator('main').textContent()).not.toContain(first)
  await both(page, 'contest-back', 'One new question, no hints')
  await answer(page, 'right')
  await expect(page.getByText('Yes, that works.')).toBeVisible()
  await page.getByRole('button', { name: 'See your page' }).click()
  await expect(list).toContainText('Answered again since (1)')
  await page.getByText('Answered again since (1)').click()
  await list.getByRole('button', { name: 'Count it after all' }).click()
  await expect(list).toHaveCount(0)
  await page.getByRole('button', { name: 'Home', exact: true }).click(); await expect(offer).toHaveCount(0)
})
