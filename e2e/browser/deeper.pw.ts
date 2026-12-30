// The deeper steps of a topic are written in the background: what the learner sees when that fails, and when the writer leaves steps out on purpose.
import { expect, test, type Page } from '@playwright/test'
import { fake, setup } from './fake.ts'
import { answer, newCourse, openFirstLesson, shot } from './flow.ts'

// The fake AI's deeper steps never say what the topic's own word means, so the server drops their questions.
const explained = (json: any) => { for (const r of json.rungs ?? []) r.terms?.push({ term: 'foundations', plain: 'the foundations are the first ideas everything else rests on.' }); return json }
test.beforeEach(async ({ page }) => { fake.tweak = (kind, json) => (kind === 'concept' ? explained(json) : json); page.setDefaultTimeout(8000); await setup(page) })
test.afterEach(() => { fake.tweak = undefined })

const WHY = 'The daily limit of this key is used up. Try again tomorrow.'
const asked: string[] = []
// Requests for deeper steps of the first topic are refused until the returned function is called.
const refuse = async (page: Page) => {
  asked.length = 0
  let on = true
  await page.route('**/api/concept', async (r) => {
    const b = r.request().postDataJSON()
    if (b.rungs.includes(0) || b.alreadyAsked?.length) return r.fallback()
    asked.push(b.rungs.join())
    return on ? r.fulfill({ status: 429, json: { code: 'QUOTA', error: WHY } }) : r.fallback()
  })
  return () => { on = false }
}
const steps = (page: Page, text: string) => expect(page.getByRole('group', { name: text, exact: true })).toBeVisible()
const passStep = async (page: Page) => {
  for (let n = 0; n < 4; n++) {
    await answer(page, 'right')
    await expect(page.getByText('Yes, that works.')).toBeVisible()
    await page.getByRole('button', { name: 'Next', exact: true }).click()
  }
}
const editMeta = (page: Page, change: string) => page.evaluate((c) => new Promise<void>((ok) => {
  const o = indexedDB.open('learnos')
  o.onsuccess = () => { const t = o.result.transaction('meta', 'readwrite'), s = t.objectStore('meta'), g = s.getAll(); g.onsuccess = () => { for (const r of g.result) if (r.key.startsWith(c)) s.delete(r.key) }; t.oncomplete = () => { o.result.close(); ok() } }
}), change)

test('steps that could not be written still count, with the reason and a way to try again', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  const allow = await refuse(page)
  await newCourse(page)
  await openFirstLesson(page)
  await steps(page, '0 of 7 steps passed')
  await passStep(page)
  await steps(page, '1 of 7 steps passed')
  await expect(page.getByText(WHY)).toBeVisible()
  await expect(page.getByRole('button', { name: /^Next topic/ })).toHaveCount(0)
  expect(await page.evaluate(() => { const m = document.querySelector('#main')!; return m.scrollWidth <= m.clientWidth })).toBe(true)
  await page.getByText(WHY).scrollIntoViewIfNeeded(); await shot(page, 'deeper-failed')
  await page.waitForTimeout(600) // the place is saved a moment later
  await page.reload() // still so after closing the app
  await steps(page, '1 of 7 steps passed')
  await expect(page.getByText(WHY)).toBeVisible()
  expect(new Set(asked)).toEqual(new Set(['1,2'])) // never a later step while an earlier one is missing
  const refused = page.waitForResponse((r) => r.url().includes('/api/concept') && r.status() === 429)
  await page.getByRole('button', { name: 'Try again' }).click() // refused once more: the reason comes back
  await refused // the app tries twice by itself: after allow() its own second try would succeed, and take the button away
  await expect(page.getByText(WHY)).toBeVisible()
  allow()
  await page.getByRole('button', { name: 'Try again' }).click()
  await expect(page.getByRole('button', { name: /^Next step: / })).toBeVisible()
  await expect(page.getByText(WHY)).toHaveCount(0)
  await steps(page, '1 of 7 steps passed')
})

test('a topic finished in an older version stays finished', async ({ page }) => {
  await refuse(page)
  await newCourse(page)
  await openFirstLesson(page)
  await passStep(page)
  await page.waitForTimeout(500)
  await editMeta(page, 'steps:') // as an older version left it
  await page.reload()
  await steps(page, '1 of 1 steps passed')
  await expect(page.getByRole('button', { name: /^Next topic/ })).toBeVisible()
})

test('a theory-only topic finishes, and steps left out on purpose are asked for once', async ({ page }) => {
  const allow = await refuse(page); allow()
  fake.tweak = (kind, json) => { if (kind !== 'concept') return json; json.rungs = json.rungs.filter((r: any) => r.rung <= 2); return explained(json) }
  await newCourse(page)
  await openFirstLesson(page)
  await steps(page, '0 of 3 steps passed')
  await expect.poll(() => asked).toEqual(['1,2', '3,4', '5,6'])
  await page.waitForTimeout(500)
  await page.reload()
  await steps(page, '0 of 3 steps passed')
  await page.waitForTimeout(500)
  expect(asked).toHaveLength(3)
  await passStep(page)
  for (const name of [/^Next step: /, /^Next step: /]) { await page.getByRole('button', { name }).click(); await page.getByPlaceholder('Your best guess, in your own words').fill('I think it grows'); await page.getByRole('button', { name: 'Show me the idea' }).click(); await page.getByRole('button', { name: 'Got it, try questions' }).click(); await passStep(page) }
  await steps(page, '3 of 3 steps passed')
  await expect(page.getByRole('button', { name: /^Next topic/ })).toBeVisible()
})

test('the later steps show the questions the AI wrote when they use a word the topic has already explained', async ({ page }) => {
  // step 1 explains the topic's own word; the later steps use it without explaining it again
  const Q = 'Which foundations does the harder case rest on?'
  fake.tweak = (kind, json) => {
    if (kind !== 'concept') return json
    for (const r of json.rungs) {
      if (r.rung === 1) { r.terms.push({ term: 'foundations', plain: 'the first ideas that everything else rests on' }); r.explanation += ' The foundations are the first ideas that everything else rests on.' }
      if (r.rung >= 3) r.items = r.items.map((i: any) => (i.type === 'mcq' ? { ...i, prompt: `${i.prompt} ${Q}` } : i))
    }
    return json
  }
  await newCourse(page)
  await openFirstLesson(page)
  const written = () => page.evaluate(() => new Promise<Record<string, string[]>>((ok) => { const o = indexedDB.open('learnos'); o.onsuccess = () => { const g = o.result.transaction('packs').objectStore('packs').getAll(); g.onsuccess = () => { o.result.close(); ok(Object.fromEntries(g.result.flatMap((x: any) => x.pack.rungs.filter((r: any) => r.rung >= 3).map((r: any) => [r.rung, r.items.map((i: any) => i.prompt)])))) } } }))
  await expect.poll(async () => Object.keys(await written())).toEqual(['3', '4', '5', '6'])
  const w = await written()
  for (const n of ['3', '4']) expect(w[n].filter((p) => p.endsWith(Q)).length).toBeGreaterThan(1)
})
