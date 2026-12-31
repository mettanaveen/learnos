// Journeys for #95: from the first visit to deleting a course forever, with the keyboard alone. No click, fill or check is used.
import { expect, test, type Locator, type Page } from '@playwright/test'
import { FAKE_KEY_TEXT, setup } from './fake.ts'
import { TOPIC } from './flow.ts'

// Tabs on (or back) until the control has the focus, and checks that the learner can see where they are.
async function tabTo(page: Page, target: Locator, back = false) {
  await expect(target).toBeVisible({ timeout: 30_000 })
  const here = () => target.evaluate((e) => e === document.activeElement)
  for (let n = 0; n < 250 && !(await here()); n++) await page.keyboard.press(back ? 'Shift+Tab' : 'Tab')
  await expect(target).toBeFocused()
  await expect(target).toBeInViewport()
  expect(await target.evaluate((e) => [e, e.closest('label'), e.parentElement].some((x) => x && getComputedStyle(x).outlineStyle !== 'none')), `no focus ring on ${target}`).toBe(true)
}
const press = async (page: Page, target: Locator, key = 'Enter') => { await tabTo(page, target); await page.keyboard.press(key) }
const type = async (page: Page, target: Locator, text: string) => { await tabTo(page, target); await page.keyboard.type(text) }
const button = (page: Page, name: string | RegExp) => page.getByRole('button', { name, exact: typeof name === 'string' })

for (const [size, viewport] of [['phone', { width: 390, height: 844 }], ['desktop', { width: 1280, height: 800 }]] as const) {
  test(`first visit, a key, a course, a lesson with a miss, the archive and delete forever, by keyboard alone, ${size}`, async ({ page }) => {
    test.setTimeout(120_000)
    await page.setViewportSize(viewport)
    await setup(page, {}, { keyed: false })
    await page.goto('/')
    const provider = page.getByLabel('Provider')
    await tabTo(page, provider)
    await page.keyboard.type('OpenRouter')
    await expect(provider).toHaveValue('openrouter')
    await type(page, page.getByLabel('API key'), FAKE_KEY_TEXT)
    await press(page, button(page, 'Save key'))
    await press(page, button(page, 'Start learning'))
    await type(page, page.getByPlaceholder('Say it in your own words: level, subject, place, topic'), TOPIC)
    await page.keyboard.press('Enter')
    await expect(page.getByText('Manage this course')).toBeVisible({ timeout: 30_000 })
    await press(page, button(page, 'Start').last())
    await press(page, button(page, 'Start the lesson'))
    await type(page, page.getByPlaceholder('Your best guess, in your own words'), 'I think it grows')
    await press(page, button(page, 'Show me the idea'))
    await press(page, button(page, 'Got it, try questions'))

    // picks an option with Tab into the group and the arrows, as a browser does for radio buttons
    const pick = async (which: RegExp) => {
      const radios = page.locator('main input[type=radio]')
      if (!(await radios.count())) { await type(page, page.locator('main textarea').first(), 'Because a larger rate leads to a larger change.'); return }
      const target = page.getByRole('radio', { name: which })
      for (let n = 0; n < 250 && !(await page.evaluate(() => (document.activeElement as HTMLInputElement)?.type === 'radio')); n++) await page.keyboard.press('Tab')
      await page.keyboard.press('Space')
      for (let n = 0; n < 6 && !(await target.isChecked()); n++) await page.keyboard.press('ArrowDown')
      await expect(target).toBeChecked()
    }
    await expect(page.getByText(/Question 1 of 4/)).toBeVisible()
    await pick(/^a smaller /)
    await press(page, button(page, 'Check'))
    await expect(page.locator('.result')).toBeFocused()
    await expect(page.locator('main')).not.toContainText('Because a larger') // a miss never gives the answer
    await pick(/^a larger /)
    await press(page, button(page, 'Check'))
    await expect(page.getByText('Yes, that works.')).toBeVisible()
    await press(page, button(page, 'Next'))
    for (let q = 2; q <= 4; q++) {
      await expect(page.getByText(new RegExp(`Question ${q} of 4`))).toBeFocused()
      await pick(/^a larger /)
      await press(page, button(page, 'Check'))
      await expect(page.locator('.result')).toBeFocused()
      await press(page, button(page, 'Next'))
    }
    await expect(page.getByRole('heading', { name: 'Good work so far' })).toBeFocused()

    // Settings keeps the keyboard inside, and Escape puts it back where it was
    const settings = button(page, 'Settings')
    await press(page, settings)
    const dialog = page.getByRole('dialog', { name: 'Settings' })
    await expect(dialog).toBeVisible()
    for (let n = 0; n < 60; n++) {
      await page.keyboard.press('Tab')
      expect(await page.evaluate(() => document.activeElement === document.body || !!document.activeElement?.closest('dialog'))).toBe(true)
    }
    await page.keyboard.press('Escape')
    await expect(dialog).toBeHidden()
    await expect(settings).toBeFocused()

    await press(page, button(page, 'Home').first())
    await press(page, button(page, /^Archive Calculus/))
    await press(page, button(page, 'Archive (1)'))
    await press(page, button(page, /^Delete .* forever$/))
    await page.keyboard.type('delete') // the box for the word has the focus already
    await page.keyboard.press('Enter')
    await expect(page.getByText('Nothing is archived.')).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(page.getByRole('dialog')).toHaveCount(0)
  })
}
