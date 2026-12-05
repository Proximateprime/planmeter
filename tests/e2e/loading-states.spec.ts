import { expect, test } from '@playwright/test';
import { mockUsageLogsGet, mockUsageLogsGetHangs } from './helpers';

test('empty backend resolves to the empty state, not a stuck spinner', async ({ page }) => {
  await mockUsageLogsGet(page, []);
  await page.goto('/');
  await expect(page.getByRole('heading', { name: /No sessions logged yet/ })).toBeVisible();
});

test('failing backend shows a human error with a Retry button', async ({ page }) => {
  await page.route('**/rest/v1/usage_logs**', async (route) => {
    if (route.request().method() !== 'GET') return route.fallback();
    await route.fulfill({
      status: 500,
      contentType: 'application/json',
      body: JSON.stringify({ message: 'internal error', code: 'XX000', details: null, hint: null }),
    });
  });
  await page.goto('/');
  await expect(page.getByText(/Couldn't load sessions/)).toBeVisible();
  await expect(page.getByRole('button', { name: 'Retry' })).toBeVisible();
  // An error is not the same as "nobody has logged anything".
  await expect(page.getByRole('heading', { name: /No sessions logged yet/ })).toHaveCount(0);
});

test('a backend that never responds falls back to a retry prompt within ~10s', async ({ page }) => {
  await mockUsageLogsGetHangs(page);
  await page.goto('/');
  await expect(page.getByRole('button', { name: 'Retry' })).toBeVisible({ timeout: 12000 });
});
