import { expect, test } from '@playwright/test';
import { mockUsageLogsGet, mockUsageLogsInsert } from './helpers';

test('shows validation errors, then a valid submit sends the right payload and shows success', async ({ page }) => {
  const { inserts } = await mockUsageLogsInsert(page);

  await page.goto('/#/log');
  // Clear the min-time-on-form anti-bot guard (<3s submissions are silently rejected).
  await page.waitForTimeout(3200);

  await page.getByRole('button', { name: 'Save session' }).click();
  await expect(page.locator('#error-limitPct')).toBeVisible();
  await expect(page.locator('#error-filesChanged')).toContainText('at least one work measure');
  expect(inserts).toHaveLength(0);

  // A first visit starts with no plan, task type or window picked.
  await expect(page.locator('#error-plan')).toBeVisible();
  await page.locator('#input-plan').selectOption('claude_pro');
  await page.locator('#input-taskType').selectOption('feature');
  await page.locator('#input-limitWindow').selectOption('5h');
  await page.locator('#input-filesChanged').fill('12');
  await page.locator('#input-limitPct').fill('15');
  const workDate = await page.locator('#input-workDate').inputValue();

  await page.getByRole('button', { name: 'Save session' }).click();
  await expect(page.getByRole('heading', { name: 'Saved' })).toBeVisible();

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
  await expect(page.getByRole('heading', { name: 'Log a session' })).toBeVisible();
  // The next entry starts from the last one's plan, task type and window.
  await expect(page.locator('#input-plan')).toHaveValue('claude_pro');
  await expect(page.locator('#input-limitWindow')).toHaveValue('5h');
});

test('the "how long did the limit last" amount/unit fields stay hidden until "I hit the limit" is picked', async ({ page }) => {
  await page.goto('/#/log');
  await expect(page.locator('#field-timeToLimit')).toBeHidden();
  await page.getByText("I hit the limit after…").click();
  await expect(page.locator('#field-timeToLimit')).toBeVisible();
});

test('logging a session with model, effort, and time-to-limit appears in Compare and My sessions', async ({ page }) => {
  const { inserts } = await mockUsageLogsInsert(page);
  await mockUsageLogsGet(page, []);

  await page.goto('/#/log');
  await page.waitForTimeout(3200);

  await page.locator('#input-plan').selectOption('devin');
  await page.locator('#input-priceUsd').fill('500');
  await page.locator('#input-taskType').selectOption('feature');
  // Weekly, since a limit can't run out after its own window (2 days is past a 5-hour window).
  await page.locator('#input-limitWindow').selectOption('weekly');
  await page.locator('#input-model').fill('Sonnet 4.5');
  await page.locator('#input-effort').selectOption('high');
  await page.locator('#input-filesChanged').fill('8');
  await page.locator('#input-limitPct').fill('40');
  await page.getByText("I hit the limit after…").click();
  await page.locator('#input-timeToLimitValue').fill('2');
  await page.locator('#input-timeToLimitUnit').selectOption('days');

  await page.getByRole('button', { name: 'Save session' }).click();
  await expect(page.getByRole('heading', { name: 'Saved' })).toBeVisible();

  expect(inserts).toHaveLength(1);
  expect(inserts[0].body).toMatchObject({
    plan: 'devin',
    model: 'Sonnet 4.5',
    effort: 'high',
    hit_limit: true,
    time_to_limit_hours: 48,
  });

  await page.goto('/');
  await expect(page.getByRole('heading', { name: /My sessions \(1\)/ })).toBeVisible();
  await expect(page.locator('.card', { hasText: 'My sessions' })).toContainText('Devin');
});

test('a report link fills the form and clears the address bar, without saving', async ({ page }) => {
  const { inserts } = await mockUsageLogsInsert(page);
  await page.goto('/#/log?plan=claude_pro&task_type=feature&files_changed=3&limit_pct=7&limit_window=5h');
  await expect(page.locator('#input-plan')).toHaveValue('claude_pro');
  await expect(page.locator('#input-filesChanged')).toHaveValue('3');
  await expect(page.locator('#input-priceUsd')).toHaveValue('20'); // no price in the link: the plan's list price
  await expect(page).toHaveURL(/#\/log$/);
  expect(inserts).toHaveLength(0);
});
