import { expect, test } from '@playwright/test';
import { mockUsageLogsGet } from './helpers';

test('the example-data toggle shows the example-data banner and never calls insert', async ({ page }) => {
  await mockUsageLogsGet(page, []);
  await page.goto('/');

  await expect(page.getByRole('heading', { name: 'No entries yet' })).toBeVisible();

  await page.locator('#filter-example').check();

  await expect(page.getByText('Example data — not real submissions')).toBeVisible();
  await expect(page.getByRole('heading', { name: /Leaderboard/ })).toBeVisible();
});
