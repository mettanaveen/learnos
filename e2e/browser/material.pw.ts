// Course files added with the large button feed the lessons, like files added with "Attach course files".
import { expect, test } from '@playwright/test'
import { fake, setup } from './fake.ts'

test.afterEach(() => { fake.tweak = undefined })

test('a file added with "Bring my course material" reaches the first lesson request', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await setup(page)
  const lessons: any[] = []
  await page.route('**/api/concept', (r) => { lessons.push(r.request().postDataJSON()); return r.fallback() })
  await page.goto('/')
  const picker = page.waitForEvent('filechooser', { timeout: 5000 })
  await page.getByRole('button', { name: 'Bring my course material' }).click()
  const text = Array.from({ length: 30 }, (_, i) => `Week ${i + 1}. Foundations of the derivative: the tangent of a curve is the limit of its secants. ZEBRA${i}.`).join('\n\n')
  await (await picker).setFiles({ name: 'slides.md', mimeType: 'text/markdown', buffer: Buffer.from(`# Foundations\n\n${text}`) })
  await page.getByRole('button', { name: 'Plan it' }).click({ timeout: 10_000 })
  await expect(page.getByRole('button', { name: 'Start', exact: true }).last()).toBeVisible({ timeout: 15_000 })
  await page.getByRole('button', { name: 'Start', exact: true }).last().click()
  await expect.poll(() => lessons.length).toBeGreaterThan(0)
  expect(JSON.stringify(lessons[0].localExtracts ?? null)).toContain('ZEBRA')
  expect(lessons[0].localExtracts[0].file).toBe('slides.md')
})
