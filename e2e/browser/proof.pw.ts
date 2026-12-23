import { expect, test } from '@playwright/test'
test('deliberate failure', async ({ page }) => { await page.goto('/'); await expect(page.getByText('this text does not exist')).toBeVisible({ timeout: 2000 }) })
