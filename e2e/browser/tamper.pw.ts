import { expect, test, type Page } from '@playwright/test'
import fs from 'node:fs'
import { setup } from './fake.ts'
import { answer, newCourse, openFirstLesson } from './flow.ts'
const BASE = '/tmp/lbsim/base.json'
const DAY = 864e5
async function dump(page: Page) {
  return page.evaluate(async () => {
    const d: IDBDatabase = await new Promise((ok) => { const r = indexedDB.open('learnos'); r.onsuccess = () => ok(r.result) })
    const tables: any = {}
    for (const t of ['courses','evidence','meta','packs','progress','projects','tombstones']) tables[t] = await new Promise((ok) => { const r = d.transaction(t).objectStore(t).getAll(); r.onsuccess = () => ok(r.result) })
    d.close(); return { app: 'learnos', schema: 0, exportedAt: '', tables, local: {} }
  })
}
async function restore(page: Page, b: any) {
  await page.goto('/')
  await page.getByRole('button', { name: 'Settings' }).first().click()
  const f = page.locator('dialog input[type=file]').first()
  await f.setInputFiles({ name: 'b.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(b)) })
  await page.waitForTimeout(300)
  const err = await page.locator('dialog .err').allInnerTexts()
  if (err.length) return 'refused: ' + err.join(' ')
  await page.locator('#rt').fill('restore')
  await page.locator('#rt').press('Tab')
  const btn = page.locator('dialog button', { hasText: /^(Restore|Replace)/ }).first()
  if (await btn.isDisabled()) return 'button stays disabled'
  await btn.click()
  await page.waitForTimeout(1500)
  return 'restored'
}
const crashed = async (page: Page) => (await page.getByText('Something went wrong on this screen').count()) > 0

const C = (b: any) => b.tables.courses[0], id = (b: any) => C(b).concepts[0].id
const load = () => { const b = JSON.parse(fs.readFileSync(BASE, 'utf8')); b.schema = 2; b.local = { 'learnos.age13': '1' }; return b }
const ev = (b: any, n: number, over: any = {}, at = Date.now()) => ({ ...b.tables.evidence[0], id: undefined, itemId: 'x' + n + Math.floor(at / DAY), at, ...over })
const cases: Record<string, (b: any) => void> = {
  'control, unchanged': () => {},
  'course without a topic list': (b) => { delete C(b).concepts },
  'course without intent': (b) => { delete C(b).intent },
  'course title is a number': (b) => { C(b).title = 7 },
  'topic without prereqs': (b) => { delete C(b).concepts[1].prereqs },
  'topic is null': (b) => { C(b).concepts[1] = null },
  'answer without topic id': (b) => { delete b.tables.evidence[0].conceptId },
  'answer without question id': (b) => { delete b.tables.evidence[0].itemId },
  'answer time is text': (b) => { b.tables.evidence[0].at = 'yesterday' },
  'answer time far in the future': (b) => { b.tables.evidence.forEach((e: any) => { e.at = Date.now() + 3650 * DAY }) },
  'answer text is an object': (b) => { b.tables.evidence[0].answer = {}; b.tables.evidence[0].correct = false },
  'lesson without steps': (b) => { delete b.tables.packs[0].pack.rungs },
  'lesson row without a lesson': (b) => { delete b.tables.packs[0].pack },
  'step without questions list': (b) => { delete b.tables.packs[0].pack.rungs[0].items },
  'explanation is null': (b) => { b.tables.packs[0].pack.rungs[0].explanation = null },
  'place is null': (b) => { b.tables.progress[0].state = null },
  'place on a step that does not exist': (b) => { b.tables.progress[0].state.rung = 99 },
  'place text is a number': (b) => { b.tables.progress[0].state.answerDraft = 5; b.tables.progress[0].state.guess = 5 },
  'project without steps': (b) => { b.tables.projects.push({ id: 'p1', courseId: C(b).id, title: 'P', status: 'done', updatedAt: 1 }) },
  'exam date is nonsense': (b) => { C(b).examDate = 'soon' },
  'exam results are text': (b) => { b.tables.meta.push({ key: 'exam:' + C(b).id, value: 'all right', updatedAt: 1 }) },
}
const shows = async (page: Page) => ({ crash: await crashed(page), empty: (await page.locator('body').innerText()).trim().length < 40 })
for (const [name, f] of Object.entries(cases)) test('damage: ' + name, async ({ page }) => {
  const errs: string[] = []; page.on('pageerror', (e) => errs.push(e.message.slice(0, 90)))
  await setup(page); const b = load(); f(b)
  const how = await restore(page, b)
  const out: string[] = [how]
  if (how === 'restored') {
    const note = async (w: string) => { await page.waitForTimeout(500); const s = await shows(page); out.push(w + '=' + (s.crash ? 'CRASH' : s.empty ? 'BLANK' : 'ok')) }
    await page.goto('/'); await note('start'); if (name.startsWith('control')) console.log('CONTROL', (await page.locator('body').innerText()).replace(/\s+/g,' ').slice(0,300), await page.getByRole('button').allInnerTexts())
    const press = async (n: string) => { const x = page.getByRole('button', { name: n, exact: true }).first(); if (await x.count()) await x.click({ timeout: 2000 }).catch(() => {}); else out.push('no "' + n + '" button') }
    await press('Home'); await note('home')
    await press('You'); await note('you')
    await press('Home'); const t = page.locator('.spinebtn').first(); if (await t.count()) { await t.click().catch(() => {}); await note('course') } else out.push('course not on the shelf')
    await page.goto('/'); await note('again'); out.push('settings reachable=' + ((await page.getByRole('button', { name: 'Settings' }).count()) > 0))
  }
  console.log('RESULT', name, '|', out.join(' '), '|', [...new Set(errs)].join(' ; '))
})
test('skip and finish', async ({ page }) => {
  await setup(page); await newCourse(page); await openFirstLesson(page)
  const txt = async (n = 900) => (await page.locator('main').innerText()).replace(/\s+/g, ' ').slice(0, n)
  for (let n = 0; n < 4; n++) { const o = await page.getByText(/^a smaller /).count(); await answer(page, 'wrong'); await page.waitForTimeout(300); if (!(await page.getByRole('button', { name: 'Next', exact: true }).count())) { await answer(page, 'wrong').catch(() => {}); await page.waitForTimeout(300) } await page.getByRole('button', { name: 'Next', exact: true }).click({ timeout: 4000 }).catch(() => {}); void o }
  console.log('SKIP end of step:', (await txt()).slice(-420))
  const sk = page.getByRole('button', { name: /Skip to next topic/ }).first()
  console.log('SKIP button there:', await sk.count())
  if (await sk.count()) { await sk.click(); await page.waitForTimeout(1500); console.log('SKIP after:', await txt(500)) }
  await page.goto('/'); await page.waitForTimeout(800)
  await page.getByRole('button', { name: 'Home', exact: true }).first().click(); await page.waitForTimeout(500)
  console.log('SKIP home dots:', await page.locator('.dots').first().getAttribute('aria-label'))
})
const claims: Record<string, (b: any) => void> = {
  'flag "tested out" on every topic, no answers': (b) => { b.tables.evidence = []; for (const k of C(b).concepts) b.tables.meta.push({ key: 'testout:' + k.id, value: true, updatedAt: 1 }, { key: 'cleared:' + k.id, value: true, updatedAt: 1 }) },
  'made-up right answers on two days': (b) => { b.tables.evidence = C(b).concepts.flatMap((k: any) => [0, 1].flatMap((d) => ['core', 'transfer', 'why'].map((kind, n) => ev(b, n, { conceptId: k.id, kind, session: 's' + d }, Date.now() - (3 - d) * DAY + n)))) },
}
for (const [name, f] of Object.entries(claims)) test('claim: ' + name, async ({ page }) => {
  await setup(page); const b = load(); f(b)
  const how = await restore(page, b); await page.goto('/')
  console.log('CLAIMTXT', (await page.locator('body').innerText()).replace(/\s+/g, ' ').slice(0, 500)); await page.getByRole('button', { name: 'Home', exact: true }).first().click({ timeout: 5000 }).catch(() => {}); await page.waitForTimeout(400)
  const home = await page.locator('.spinebtn .dots').first().getAttribute('aria-label', { timeout: 3000 }).catch(() => '')
  await page.locator('.spinebtn').first().click({ timeout: 3000 }).catch(() => {}); await page.waitForTimeout(500)
  const course = (await page.locator('main').innerText()).replace(/\s+/g, ' ').slice(0, 700)
  await page.getByRole('button', { name: 'You', exact: true }).first().click({ timeout: 3000 }).catch(() => {}); await page.waitForTimeout(400)
  console.log('CLAIM', name, '|', how, '| home:', home, '| course:', course, '| you:', (await page.locator('main').innerText()).replace(/\s+/g, ' ').slice(0, 700))
})

test('flagonly', async ({ page }) => {
  await setup(page); const b = load(); claims['flag "tested out" on every topic, no answers'](b)
  b.tables.meta = b.tables.meta.filter((m: any) => !['resume', 'cursor'].includes(m.key)); b.tables.progress = []
  console.log('F', await restore(page, b)); await page.goto('/'); await page.waitForTimeout(2500)
  await page.getByRole('button', { name: 'Home', exact: true }).first().click({ timeout: 4000 }).catch(() => console.log('F no home button')); await page.waitForTimeout(800)
  console.log('F home', (await page.locator('body').innerText()).replace(/\s+/g, ' ').slice(0, 1200))
  console.log('F dots', await page.locator('.dots').evaluateAll((a) => a.map((x) => x.getAttribute('aria-label'))))
  await page.locator('.spinebtn').first().click({ timeout: 3000 }).catch((e) => console.log('F no shelf')); await page.waitForTimeout(800)
  console.log('F course', (await page.locator('body').innerText()).replace(/\s+/g, ' ').slice(0, 900))
})