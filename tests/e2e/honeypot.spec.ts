import { expect, test } from '@playwright/test';
import { mockUsageLogsInsert } from './helpers';

test('a filled honeypot field silently skips the real submission', async ({ page }) => {
  const { inserts } = await mockUsageLogsInsert(page);

  await page.goto('/#/log');
  await page.waitForTimeout(3200);

  await page.locator('#input-filesChanged').fill('5');
  await page.locator('#input-limitPct').fill('10');
  await page.locator('#input-website').fill('http://spam.example.com');

  await page.getByRole('button', { name: 'Submit log' }).click();

  // Bots see a "success" state, but no network request was ever made.
  await expect(page.getByRole('heading', { name: 'Logged — thank you' })).toBeVisible();
  expect(inserts).toHaveLength(0);
});
