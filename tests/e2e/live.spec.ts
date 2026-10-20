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

    const restResponse = page.waitForResponse((res) => res.url().includes('/rest/v1/usage_logs'));
    await page.goto('/');
    await restResponse;

    const emptyHeading = page.getByRole('heading', { name: 'No entries yet' });
    const leaderboardHeading = page.getByRole('heading', { name: /Leaderboard/ });
    await expect(emptyHeading.or(leaderboardHeading)).toBeVisible();

    expect(consoleErrors).toEqual([]);
  });
});
