import { expect, test } from '@playwright/test';
import { mockUsageLogsGet } from './helpers';

test('shows a friendly empty state when there are no entries', async ({ page }) => {
  await mockUsageLogsGet(page, []);
  await page.goto('/');

  await expect(page.getByRole('heading', { name: /No sessions logged yet/ })).toBeVisible();
  await expect(page.locator('.empty-state').getByRole('link', { name: 'Log a session' })).toBeVisible();
  await expect(page.locator('.empty-state').getByRole('button', { name: /Show example data/ })).toBeVisible();
});
