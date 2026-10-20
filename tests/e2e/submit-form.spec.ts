import { expect, test } from '@playwright/test';
import { mockUsageLogsInsert } from './helpers';

test('shows validation errors, then a valid submit sends the right payload and shows success', async ({ page }) => {
  const { inserts } = await mockUsageLogsInsert(page);

  await page.goto('/#/log');
  // Clear the min-time-on-form anti-bot guard (<3s submissions are silently rejected).
  await page.waitForTimeout(3200);

  await page.getByRole('button', { name: 'Submit log' }).click();
  await expect(page.locator('#error-limitPct')).toBeVisible();
  await expect(page.locator('#error-filesChanged')).toContainText('at least one work measure');
  expect(inserts).toHaveLength(0);

  await page.locator('#input-filesChanged').fill('12');
  await page.locator('#input-limitPct').fill('15');
  const workDate = await page.locator('#input-workDate').inputValue();

  await page.getByRole('button', { name: 'Submit log' }).click();
  await expect(page.getByRole('heading', { name: 'Logged — thank you' })).toBeVisible();

  expect(inserts).toHaveLength(1);
  expect(inserts[0].body).toMatchObject({
    plan: 'claude_pro',
    plan_other: null,
    price_usd: 20,
    task_type: 'feature',
    files_changed: 12,
    agent_hours: null,
    prs: null,
    lines_changed: null,
    limit_window: '5h',
    limit_pct: 15,
    work_date: workDate,
    note: null,
  });

  await page.getByRole('button', { name: 'Log another' }).click();
  await expect(page.getByRole('heading', { name: 'Log your usage' })).toBeVisible();
});
