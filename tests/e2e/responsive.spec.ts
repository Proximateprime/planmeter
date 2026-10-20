import { expect, test } from '@playwright/test';
import { mockUsageLogsGet, OUTLIER_ROWS } from './helpers';

test('has no horizontal overflow at a 375px mobile viewport', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 800 });
  await mockUsageLogsGet(page, OUTLIER_ROWS);
  await page.goto('/');
  await expect(page.getByRole('heading', { name: /Leaderboard/ })).toBeVisible();

  const { scrollWidth, clientWidth } = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    clientWidth: document.documentElement.clientWidth,
  }));
  expect(scrollWidth).toBeLessThanOrEqual(clientWidth + 1);
});

test('the log form has no horizontal overflow at a 375px mobile viewport', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 800 });
  await page.goto('/#/log');

  const { scrollWidth, clientWidth } = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    clientWidth: document.documentElement.clientWidth,
  }));
  expect(scrollWidth).toBeLessThanOrEqual(clientWidth + 1);
});
