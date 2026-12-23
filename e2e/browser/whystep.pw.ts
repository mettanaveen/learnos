// A worked solution asks for the reason of one step before it shows it, on a phone-sized screen.
import path from 'node:path'
import { expect, test } from '@playwright/test'
import { fake, setup } from './fake.ts'
import { newCourse, shot } from './flow.ts'

test.afterEach(() => { fake.tweak = undefined })

test('one step of a worked solution asks why before it shows the reason', async ({ page }) => {
  fake.tweak = (kind, json) => {
    if (kind === 'concept') for (const r of json.rungs) r.worked = [{ problem: 'A garden is 3 m by 4 m and seed costs 5 euros per square metre. What does the seed cost?', steps: [{ do: 'Find the area.', why: 'The seed covers the whole ground, so the area counts.', expr: '3*4', result: 12 }, { do: 'Multiply by the price.', why: 'Every square metre costs the same.', expr: 's1*5', result: 60 }], answer: '60', unit: 'euros', writeAs: 'Cost = 60 euros' }]
    return json
  }
  await setup(page)
  await page.setViewportSize({ width: 390, height: 844 })
  await newCourse(page)
  await page.getByRole('button', { name: 'Start', exact: true }).last().click()
  await page.getByRole('button', { name: 'Start the lesson' }).click()
  await page.getByRole('button', { name: 'I don’t know yet' }).click()
  const box = page.getByLabel('Why does this step work?'), show = page.getByRole('button', { name: 'Show the reason' }), reason = page.getByText('The seed covers the whole ground')
  await expect(box).toHaveCount(1)
  await expect(reason).toHaveCount(0)
  await expect(page.getByText('Every square metre costs the same.')).toBeVisible()
  await box.scrollIntoViewIfNeeded(); await page.waitForTimeout(300); await shot(page, 'whystep-asked')
  expect((await show.boundingBox())!.height).toBeGreaterThanOrEqual(44)
  await box.fill('Seed is needed everywhere.')
  await page.addScriptTag({ path: path.resolve('node_modules/axe-core/axe.min.js') })
  expect(await page.evaluate(async () => (await (window as any).axe.run('.worked', { resultTypes: ['violations'] })).violations.filter((v: any) => /critical|serious/.test(v.impact)).map((v: any) => v.id))).toEqual([])
  await show.click()
  await expect(reason).toBeVisible(); await expect(show).toHaveCount(0)
  await expect(box).toHaveValue('Seed is needed everywhere.')
  expect(await page.evaluate(() => { const m = document.querySelector('#main')!; return m.scrollWidth <= m.clientWidth })).toBe(true)
  await shot(page, 'whystep-shown')
})
