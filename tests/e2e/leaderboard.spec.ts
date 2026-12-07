import { expect, test } from '@playwright/test';
import { mockUsageLogsGet, OUTLIER_ROWS } from './helpers';

test('leaderboard shows a median and flags an outlier entry', async ({ page }) => {
  await mockUsageLogsGet(page, OUTLIER_ROWS);
  await page.goto('/');

  await expect(page.getByRole('heading', { name: /Leaderboard/ })).toBeVisible();

  const leaderboardTable = page.locator('table').first();
  await expect(leaderboardTable.getByRole('cell', { name: 'Claude Pro' })).toBeVisible();
  // n counts the entries the median is built from: 5 mocked rows minus the 1 outlier
  // (left out by default), so 4, which is below 5 and marked low sample.
  await expect(leaderboardTable.getByRole('cell', { name: /^4 low sample$/ })).toBeVisible();

  await expect(page.getByText('outlier', { exact: true })).toBeVisible();
});
