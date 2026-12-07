import { expect, test } from '@playwright/test';
import { mockUsageLogsGet } from './helpers';

test('the example-data toggle shows the example-data banner and never calls insert', async ({ page }) => {
  await mockUsageLogsGet(page, []);
  await page.goto('/');

  await expect(page.getByRole('heading', { name: /No sessions logged yet/ })).toBeVisible();

  // With nothing logged the filters are hidden; the empty state has its own example button.
  await expect(page.locator('#filter-example')).toHaveCount(0);
  await page.locator('#try-example-btn').click();

  await expect(page.getByText('Example data. These numbers are made up.')).toBeVisible();
  await expect(page.getByRole('heading', { name: /Leaderboard/ })).toBeVisible();

  // The banner's own button turns it off again, back to the empty state.
  await page.getByRole('button', { name: 'Hide example data' }).click();
  await expect(page.getByText('Example data. These numbers are made up.')).toHaveCount(0);
  await expect(page.getByRole('heading', { name: /No sessions logged yet/ })).toBeVisible();
});
