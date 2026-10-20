import { expect, test } from '@playwright/test';
import { mockUsageLogsGet, OUTLIER_ROWS } from './helpers';

test('leaderboard shows a median and flags an outlier entry', async ({ page }) => {
  await mockUsageLogsGet(page, OUTLIER_ROWS);
  await page.goto('/');

  await expect(page.getByRole('heading', { name: /Leaderboard/ })).toBeVisible();

  const leaderboardTable = page.locator('table').first();
  await expect(leaderboardTable.getByRole('cell', { name: 'Claude Pro' })).toBeVisible();
  // n should reflect all 5 mocked rows for Claude Pro.
  await expect(leaderboardTable.getByRole('cell', { name: '5', exact: true })).toBeVisible();

  await expect(page.getByText('outlier', { exact: true })).toBeVisible();
});
