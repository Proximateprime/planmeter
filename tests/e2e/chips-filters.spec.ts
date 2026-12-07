import { expect, test } from '@playwright/test';
import { makeLog, mockUsageLogsGet } from './helpers';

test('plan chips filter the entries table, including on a mobile viewport', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await mockUsageLogsGet(page, [
    makeLog({ id: 'a', plan: 'claude_pro' }),
    makeLog({ id: 'b', plan: 'devin' }),
  ]);
  await page.goto('/');

  await expect(page.getByRole('heading', { name: /Entries \(2\)/ })).toBeVisible();

  await page.locator('#filters-toggle').click(); // filters start folded away on a phone
  await page.locator('#chip-plans-devin').check();
  await expect(page.getByRole('heading', { name: /Entries \(1\)/ })).toBeVisible();
  await expect(page.getByRole('status').filter({ hasText: '1 session match.' })).toHaveCount(1);

  await page.locator('#chip-plans-devin').uncheck();
  await expect(page.getByRole('heading', { name: /Entries \(2\)/ })).toBeVisible();
});

test('task-type chips are selectable as checkboxes, not a native multi-select', async ({ page }) => {
  await mockUsageLogsGet(page, [makeLog({ id: 'a', task_type: 'bugfix' }), makeLog({ id: 'b', task_type: 'feature' })]);
  await page.goto('/');

  const taskSelect = page.locator('select#filter-tasktypes');
  expect(await taskSelect.count()).toBe(0);

  await page.locator('#chip-tasks-bugfix').check();
  await expect(page.getByRole('heading', { name: /Entries \(1\)/ })).toBeVisible();
});
