// A course with an exam date says what today holds, on the course page and on Home (#96).
import { expect, test } from '@playwright/test'
import { setup } from './fake.ts'
import { newCourse, shot } from './flow.ts'

test.use({ viewport: { width: 390, height: 844 } })
test('the today line follows the exam date', async ({ page }) => {
  await setup(page)
  await newCourse(page)
  const date = (days: number) => page.evaluate((n) => { const t = new Date(); t.setDate(t.getDate() + n); return `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, '0')}-${String(t.getDate()).padStart(2, '0')}` }, days)
  await page.getByLabel('Exam date').fill(await date(4))
  await expect(page.getByText('Exam in 4 days, 6 topics left: 2 new topics today')).toBeVisible() // 3 days for new topics, 1 kept for review
  await shot(page, 'today-course')
  await page.getByRole('button', { name: 'Home', exact: true }).click()
  const line = page.getByText(/: Exam in 4 days, 6 topics left: 2 new topics today$/)
  await line.scrollIntoViewIfNeeded()
  await expect(line).toBeVisible()
  await shot(page, 'today-home')
  await page.goBack()
  await page.getByLabel('Exam date').fill(await date(1))
  await expect(page.getByText('Exam tomorrow, 6 topics left: 1 new topic today')).toBeVisible()
  await page.getByLabel('Exam date').fill(await date(-1))
  await expect(page.getByText(/^\s*Exam (in|tomorrow|today)/)).toHaveCount(0)
})
