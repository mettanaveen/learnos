// A study pack from somebody else: it opens with its lessons, and the learner's own model writes the questions.
import { expect, test } from '@playwright/test'
import { setup } from './fake.ts'
import { answer } from './flow.ts'

const PACK = {
  app: 'learnos-pack', version: 1, title: 'Shared derivatives', intent: { stage: 'undergrad', subject: 'Calculus', level: 'undergraduate', region: 'general', topic: 'derivatives', goal: 'understand' },
  concepts: [{ id: 'a.1', title: 'Slopes', oneLine: 'How steep', prereqs: [] }],
  lessons: { 'a.1': { context: 'x', needsFirst: [], misconceptions: [], wonder: 'w', readNext: [], rungs: [{ rung: 0, label: 'Idea', predict: 'What is steep?', example: 'A hill.', explanation: 'A slope says how steep a line is. A larger rate leads to a larger change.', terms: [{ term: 'rate', plain: 'the rate is how fast something changes.' }] }] } },
}

test('an opened study pack gets its questions written', async ({ page }) => {
  await setup(page)
  await page.goto('/')
  await page.getByText('Open a study pack', { exact: false }).first().click()
  await page.getByLabel('Open a study pack').setInputFiles({ name: 'x.learnos-pack.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(PACK)) })
  await expect(page.getByText('Shared derivatives').first()).toBeVisible()
  await page.waitForTimeout(1500) // the app reloads after opening a pack
  await page.getByText('Shared derivatives').first().click()
  await page.getByRole('button', { name: 'Start', exact: true }).last().click()
  await page.getByRole('button', { name: 'Start the lesson' }).click()
  await page.getByRole('button', { name: 'I don’t know yet' }).click()
  await page.getByRole('button', { name: 'Write my questions' }).click()
  await expect(page.getByText(/Question 1 of/)).toBeVisible()
  await answer(page, 'right')
  await expect(page.getByText('Yes, that works.')).toBeVisible()
})
