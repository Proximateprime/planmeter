import { expect, test } from '@playwright/test';
import { mockAppFeedbackInsert, mockUsageLogsGet } from './helpers';

test('feedback form success path', async ({ page }) => {
  await mockUsageLogsGet(page, []);
  const { inserts } = await mockAppFeedbackInsert(page);
  await page.goto('/');

  await page.getByRole('button', { name: 'What else do you need?' }).click();
  await page.locator('#feedback-message').fill('Add a filter for parallel sessions.');
  await page.getByRole('button', { name: 'Send' }).click();

  await expect(page.getByText('Thanks. I read every one of these.')).toBeVisible();
  expect(inserts).toHaveLength(1);
  expect(inserts[0].body).toMatchObject({ app: 'planmeter', message: 'Add a filter for parallel sessions.' });
});

test('feedback form requires a message', async ({ page }) => {
  await mockUsageLogsGet(page, []);
  await mockAppFeedbackInsert(page);
  await page.goto('/');

  await page.getByRole('button', { name: 'What else do you need?' }).click();
  await page.getByRole('button', { name: 'Send' }).click();

  await expect(page.locator('#feedback-error-message')).toBeVisible();
});

test('feedback form error path shows a retry-friendly message', async ({ page }) => {
  await mockUsageLogsGet(page, []);
  await mockAppFeedbackInsert(page, { fail: true });
  await page.goto('/');

  await page.getByRole('button', { name: 'What else do you need?' }).click();
  await page.locator('#feedback-message').fill('Something broke.');
  await page.getByRole('button', { name: 'Send' }).click();

  await expect(page.getByText("That didn't send. Try again in a minute.")).toBeVisible();
});

test('feedback honeypot silently skips the real submission', async ({ page }) => {
  await mockUsageLogsGet(page, []);
  const { inserts } = await mockAppFeedbackInsert(page);
  await page.goto('/');

  await page.getByRole('button', { name: 'What else do you need?' }).click();
  await page.locator('#feedback-message').fill('spam');
  await page.locator('#feedback-website').fill('http://spam.example.com');
  await page.getByRole('button', { name: 'Send' }).click();

  await expect(page.getByText('Thanks. I read every one of these.')).toBeVisible();
  expect(inserts).toHaveLength(0);
});
