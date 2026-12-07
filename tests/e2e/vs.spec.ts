import { expect, test } from '@playwright/test';
import { mockUsageLogsGet, OUTLIER_ROWS } from './helpers';

test('shows "not enough logs" copy when either plan has fewer than 5 real logs', async ({ page }) => {
  await mockUsageLogsGet(page, OUTLIER_ROWS); // 5 claude_pro rows, 0 for claude_max_20x/devin
  await page.goto('/#/vs?a=claude_max_20x&b=devin');

  await expect(page.getByText(/Not enough logs yet to compare/)).toBeVisible();
});

test('shows real numbers (with the example-data banner) once example data is turned on', async ({ page }) => {
  await mockUsageLogsGet(page, []);
  await page.goto('/#/vs');

  await page.locator('#vs-example').check();

  await expect(page.getByText('Example data. These numbers are made up.')).toBeVisible();
  await expect(page.getByText(/Median files changed per \$/)).toBeVisible();
});

test('the URL updates with the selected plans for sharing', async ({ page }) => {
  await mockUsageLogsGet(page, []);
  await page.goto('/#/vs');
  await page.locator('#vs-plan-a').selectOption('cursor_ultra');
  await page.locator('#vs-plan-b').selectOption('claude_max_5x');
  await expect(page).toHaveURL(/a=cursor_ultra/);
  await expect(page).toHaveURL(/b=claude_max_5x/);
});
