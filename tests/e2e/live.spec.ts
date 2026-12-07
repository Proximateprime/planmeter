import { expect, test } from '@playwright/test';

const LIVE = process.env.LIVE === '1' && !!process.env.BASE_URL;

test.describe('live smoke test (real deployment, real Supabase, no mocking)', () => {
  test.skip(!LIVE, 'set LIVE=1 and BASE_URL to run this against a real deployment');

  test('loads real data from Supabase with no console errors, and renders a leaderboard or empty state', async ({
    page,
  }) => {
    const consoleErrors: string[] = [];
    page.on('console', (msg) => {
      if (msg.type() === 'error') consoleErrors.push(msg.text());
    });
    page.on('pageerror', (err) => consoleErrors.push(err.message));
    page.on('console', (msg) => {
      if (/violates the following Content Security Policy/.test(msg.text())) {
        consoleErrors.push(`CSP violation: ${msg.text()}`);
      }
    });

    const restResponse = page.waitForResponse((res) => res.url().includes('/rest/v1/usage_logs'));
    await page.goto('/');
    await restResponse;
    await page.waitForTimeout(10500); // let the 10s loading-timeout fallback resolve if it's going to.

    const emptyHeading = page.getByRole('heading', { name: /No sessions logged yet/ });
    const leaderboardHeading = page.getByRole('heading', { name: /Leaderboard/ });
    await expect(emptyHeading.or(leaderboardHeading)).toBeVisible();

    expect(consoleErrors).toEqual([]);
  });

  test('LIVE_WRITE=1: a real submission (including the new detail fields) is accepted by Supabase and shows up in the compare view', async ({
    page,
  }) => {
    test.skip(
      process.env.LIVE_WRITE !== '1',
      'writes a real row; set LIVE_WRITE=1. anon has no delete grant by design, so Jarvis deletes the row afterwards via the dashboard (note = jarvis-live-smoke)',
    );
    await page.goto('/#/log');
    await page.waitForTimeout(3200);
    await page.locator('#input-plan').selectOption('claude_pro');
    await page.locator('#input-taskType').selectOption('feature');
    await page.locator('#input-limitWindow').selectOption('5h');
    await page.locator('#input-model').fill('Sonnet');
    await page.locator('#input-effort').selectOption('medium');
    await page.locator('#input-filesChanged').fill('7');
    await page.locator('#input-limitPct').fill('9');
    await page.getByText("I didn't hit the limit").click();
    await page.locator('#input-retriesMinutes').fill('5');
    await page.locator('#input-note').fill('jarvis-live-smoke');
    const post = page.waitForResponse((r) => r.url().includes('/rest/v1/usage_logs') && r.request().method() === 'POST');
    await page.getByRole('button', { name: 'Save session' }).click();
    expect((await post).status()).toBe(201);
    await expect(page.getByRole('heading', { name: 'Saved' })).toBeVisible();
    await page.goto('/');
    await expect(page.getByRole('heading', { name: /Leaderboard/ })).toBeVisible();
    // The Note column is hidden by default since the column picker was added; assert the entry is counted instead.
    await expect(page.getByRole('heading', { name: /Entries \([1-9]\d*\)/ })).toBeVisible();
    await expect(page.getByRole('row', { name: /Claude Pro/ }).first()).toBeVisible();
  });
});
