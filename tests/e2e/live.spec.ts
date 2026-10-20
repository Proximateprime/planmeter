import { expect, test } from '@playwright/test';

const LIVE = process.env.LIVE === '1' && !!process.env.BASE_URL;

test.describe('live smoke test (real deployment, real Supabase, no mocking)', () => {
  test.skip(!LIVE, 'set LIVE=1 and BASE_URL to run this against a real deployment');

  test('loads real data from Supabase with no console errors, and renders a leaderboard or empty state', async ({
    page,
  }) => {
    const consoleErrors: string[] = [];
    page.on('console', (msg) => {
      // Ignore Netlify's injected HUD inline script being blocked by our own CSP (expected, not our code).
      if (msg.type() === 'error' && !/Content Security Policy/.test(msg.text())) consoleErrors.push(msg.text());
    });
    page.on('pageerror', (err) => consoleErrors.push(err.message));

    const restResponse = page.waitForResponse((res) => res.url().includes('/rest/v1/usage_logs'));
    await page.goto('/');
    await restResponse;

    const emptyHeading = page.getByRole('heading', { name: 'No entries yet' });
    const leaderboardHeading = page.getByRole('heading', { name: /Leaderboard/ });
    await expect(emptyHeading.or(leaderboardHeading)).toBeVisible();

    expect(consoleErrors).toEqual([]);
  });

  test('LIVE_WRITE=1: a real submission is accepted by Supabase and shows up in the compare view', async ({ page }) => {
    test.skip(process.env.LIVE_WRITE !== '1', 'writes a real row; set LIVE_WRITE=1 and delete the row afterwards (note = jarvis-live-smoke)');
    await page.goto('/#/log');
    await page.waitForTimeout(3200);
    await page.locator('#input-plan').selectOption('claude_pro');
    await page.locator('#input-filesChanged').fill('7');
    await page.locator('#input-limitPct').fill('9');
    await page.locator('#input-note').fill('jarvis-live-smoke');
    const post = page.waitForResponse((r) => r.url().includes('/rest/v1/usage_logs') && r.request().method() === 'POST');
    await page.getByRole('button', { name: 'Submit log' }).click();
    expect((await post).status()).toBe(201);
    await expect(page.getByRole('heading', { name: 'Logged — thank you' })).toBeVisible();
    await page.goto('/');
    await expect(page.getByRole('heading', { name: /Leaderboard/ })).toBeVisible();
    await expect(page.getByText('jarvis-live-smoke').first()).toBeVisible();
  });
});
