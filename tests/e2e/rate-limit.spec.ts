import { expect, test } from '@playwright/test';
import { mockUsageLogsInsert } from './helpers';

test('shows a friendly message when the server rate-limits the submission', async ({ page }) => {
  await mockUsageLogsInsert(page, { rateLimited: true });

  await page.goto('/#/log');
  await page.waitForTimeout(3200);

  await page.locator('#input-filesChanged').fill('5');
  await page.locator('#input-limitPct').fill('10');
  await page.getByRole('button', { name: 'Save session' }).click();

  await expect(page.locator('#form-status')).toContainText(/hit the submission limit/i);
});
