import { expect, test } from '@playwright/test';
import { mockUsageLogsInsert } from './helpers';

test('shows a friendly message when the server rate-limits the submission', async ({ page }) => {
  await mockUsageLogsInsert(page, { rateLimited: true });

  await page.goto('/#/log');
  await page.waitForTimeout(3200);

  // The menus start blank, so pick them or the form stops at validation.
  await page.locator('#input-plan').selectOption('claude_pro');
  await page.locator('#input-taskType').selectOption('feature');
  await page.locator('#input-limitWindow').selectOption('5h');
  await page.locator('#input-filesChanged').fill('5');
  await page.locator('#input-limitPct').fill('10');
  await page.getByRole('button', { name: 'Save session' }).click();

  // Save messages show beside the Save button.
  await expect(page.locator('#save-status')).toContainText(/hit the submission limit/i);
});
