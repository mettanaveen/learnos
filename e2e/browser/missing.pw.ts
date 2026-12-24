// What the learner sees when the AI leaves out a step that every topic has, and when a lesson could not be rewritten with an answer.
import { expect, test, type Page } from '@playwright/test'
import { fake, setup } from './fake.ts'
import { answer, newCourse, openFirstLesson, shot } from './flow.ts'

const explained = (json: any) => { for (const r of json.rungs ?? []) r.terms?.push({ term: 'foundations', plain: 'the foundations are the first ideas everything else rests on.' }); return json }
const leaveOut = (...steps: number[]) => { fake.tweak = (kind, json) => { if (kind !== 'concept') return json; json.rungs = json.rungs.filter((r: any) => !steps.includes(r.rung)); return explained(json) } }
let asked: string[] = []
test.beforeEach(async ({ page }) => {
  asked = []; page.setDefaultTimeout(8000); await setup(page); await page.setViewportSize({ width: 390, height: 844 })
  await page.route('**/api/concept', (r) => { const b = r.request().postDataJSON(); if (!b.alreadyAsked?.length && !b.earlier.length) asked.push(b.rungs.join()); return r.fallback() })
})
test.afterEach(() => { fake.tweak = undefined })
const steps = (page: Page, text: string) => expect(page.getByRole('group', { name: text, exact: true })).toBeVisible()
const passStep = async (page: Page) => {
  for (let n = 0; n < 4; n++) {
    await answer(page, 'right')
    await expect(page.getByText('Yes, that works.')).toBeVisible()
    await page.getByRole('button', { name: 'Next', exact: true }).click()
  }
}
const nextStep = async (page: Page) => { await page.getByRole('button', { name: /^Next step: / }).click(); await page.getByPlaceholder('Your best guess, in your own words').fill('I think it grows'); await page.getByRole('button', { name: 'Show me the idea' }).click(); await page.getByRole('button', { name: 'Got it, try questions' }).click() }
const GONE = (page: Page) => page.getByText('The next steps of this topic could not be written.')

test('a core step the AI left out is asked for once more by itself, then shown, and the topic is not complete', async ({ page }) => {
  leaveOut(2)
  await newCourse(page)
  await openFirstLesson(page)
  await expect.poll(() => asked).toEqual(['0', '1,2', '2'])
  await passStep(page); await nextStep(page); await passStep(page)
  await expect(GONE(page)).toContainText('The AI left out “Explain”.')
  await expect(page.getByRole('button', { name: /^Next topic/ })).toHaveCount(0)
  await steps(page, '2 of 7 steps passed')
  await GONE(page).scrollIntoViewIfNeeded(); await shot(page, 'core-step-missing')
  expect(asked).toEqual(['0', '1,2', '2']) // not again and again
  leaveOut()
  await page.getByRole('button', { name: 'Try again' }).click()
  await expect(page.getByRole('button', { name: /^Next step: / })).toBeVisible()
  await expect(GONE(page)).toHaveCount(0)
  await expect.poll(() => asked).toEqual(['0', '1,2', '2', '2', '3,4', '5,6'])
})

test('a rewrite without its first step never takes the place of the lesson', async ({ page }) => {
  leaveOut()
  await newCourse(page)
  await openFirstLesson(page)
  await expect.poll(() => asked.at(-1), { timeout: 15_000 }).toBe('5,6')
  await page.waitForTimeout(800)
  leaveOut(0); asked = []
  await page.locator('summary', { hasText: 'Something wrong with this lesson?' }).click()
  await page.getByRole('button', { name: 'Rebuild this lesson' }).click()
  await page.getByRole('button', { name: 'Rebuild', exact: true }).click()
  await expect(page.getByRole('main').getByRole('alert')).toBeVisible() // why it failed
  expect(asked).toHaveLength(2); expect(asked[0]).toMatch(/^0,1,2/); expect(asked[1]).toBe('0')
  await expect(page.getByText(/Question 1 of/)).toBeVisible()
  await steps(page, '0 of 7 steps passed')
})

// The lesson comes with an optional question.
const Q = 'Which notation does your course use?'
const withQuestion = () => { fake.tweak = (kind, json) => { if (kind === 'concept') json.questions = [{ id: 'notation', ask: Q, why: 'Books differ', options: ['dy/dx', 'f prime'], freeText: false }]; return json } }
const course = (page: Page) => page.evaluate(() => new Promise<any>((ok) => { const o = indexedDB.open('learnos'); o.onsuccess = () => { const g = o.result.transaction('courses').objectStore('courses').getAll(); g.onsuccess = () => { o.result.close(); ok(g.result[0]) } } }))
const FAILED = 'Your answer is saved, but the lesson could not be rewritten with it.'

test('a rewrite that fails after "Check these" is told, the answer stays, and "Try again" works', async ({ page }) => {
  withQuestion()
  await newCourse(page)
  await page.getByRole('button', { name: 'Start', exact: true }).last().click()
  await page.getByRole('button', { name: 'Start the lesson' }).click()
  await expect.poll(() => asked.at(-1), { timeout: 15_000 }).toBe('5,6')
  await page.waitForTimeout(800)
  let busy = true
  await page.route('**/api/concept', (r) => (busy ? r.fulfill({ status: 503, json: { error: 'The model is busy.' } }) : r.fallback()))
  await page.locator('details.checkthese summary').click()
  await expect(async () => { // the app may ask about sources too, also a little later
    for (const x of await page.getByText('Not sure, use your best judgement').all()) await x.click()
    await page.getByText('f prime').click()
    await page.getByRole('button', { name: 'Continue' }).click({ timeout: 500 })
  }).toPass()
  const told = page.getByText(FAILED)
  await expect(told).toBeVisible(); await expect(told).toContainText('The model is busy.')
  await expect(told).toBeInViewport(); await shot(page, 'rewrite-failed')
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true)
  await expect(page.getByPlaceholder('Your best guess, in your own words')).toBeVisible() // the old lesson
  expect((await course(page)).clarifications).toContainEqual(expect.objectContaining({ askId: 'notation', answer: 'f prime' }))
  const n = asked.length
  await page.getByRole('button', { name: 'Try again' }).click() // busy once more
  await expect(told).toBeVisible()
  busy = false
  fake.tweak = (kind, json) => { if (kind === 'concept') for (const r of json.rungs) r.explanation = 'Rewritten. ' + r.explanation; return json }
  await page.getByRole('button', { name: 'Try again' }).click()
  await expect(told).toHaveCount(0)
  await page.getByPlaceholder('Your best guess, in your own words').fill('I think it grows'); await page.getByRole('button', { name: 'Show me the idea' }).click()
  await expect(page.getByText(/^Rewritten\./).first()).toBeVisible()
  expect(asked.length).toBeGreaterThan(n)
})

test('a plan that could not be changed with an answer is told, the answer stays, and "Try again" works', async ({ page }) => {
  let outlines = 0, busy = false
  fake.tweak = (kind, json) => (kind !== 'outline' ? json : outlines++ ? { ...json, title: 'A new plan' } : { ...json, assumed: [{ id: 'level', choice: 'First-year university' }], questions: [{ id: 'focus', ask: 'Which part matters most?', why: 'It sets the order', options: ['Proofs', 'Uses'], freeText: false }] })
  await page.route('**/api/outline', (r) => (busy ? r.fulfill({ status: 503, json: { error: 'The model is busy.' } }) : r.fallback()))
  await newCourse(page)
  busy = true
  const check = page.getByRole('region', { name: 'Check these' })
  await check.getByText('Uses', { exact: true }).click()
  await check.getByRole('button', { name: 'Continue' }).click()
  const told = page.getByText('Your answer is saved, but the plan could not be changed with it.')
  await expect(told).toContainText('The model is busy.'); await expect(told).toBeInViewport()
  await shot(page, 'plan-failed')
  expect((await course(page)).clarifications).toMatchObject([{ askId: 'focus', answer: 'Uses' }])
  busy = false
  await page.getByRole('button', { name: 'Try again' }).click()
  await expect(told).toHaveCount(0)
  await expect.poll(async () => (await course(page)).title).toBe('A new plan')
})
