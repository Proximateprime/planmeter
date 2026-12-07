import { expect, test } from '@playwright/test';
import { mockUsageLogsGet, OUTLIER_ROWS } from './helpers';

const ROUTES = ['/', '/#/log', '/#/vs', '/#/about', '/#/privacy', '/#/mine', '/#/skill', '/#/profiles', '/#/limits'];

for (const route of ROUTES) {
  test(`no horizontal overflow at 390x844 on ${route}`, async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await mockUsageLogsGet(page, OUTLIER_ROWS);
    await page.goto(route);
    await page.waitForTimeout(300);

    const { scrollWidth, clientWidth } = await page.evaluate(() => ({
      scrollWidth: document.documentElement.scrollWidth,
      clientWidth: document.documentElement.innerWidth ?? document.documentElement.clientWidth,
    }));
    expect(scrollWidth).toBeLessThanOrEqual(clientWidth + 1);
  });
}

test('primary buttons and chips meet the 40px minimum tap target on mobile', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await mockUsageLogsGet(page, OUTLIER_ROWS);
  await page.goto('/');
  await page.waitForTimeout(300);

  const heights = await page.evaluate(() => {
    // Folded-away filters aren't on screen, so they aren't tap targets.
    const els = Array.from(document.querySelectorAll('.btn, .chip')).filter((el) => el.getClientRects().length > 0);
    return els.map((el) => el.getBoundingClientRect().height);
  });
  expect(heights.length).toBeGreaterThan(0);
  for (const h of heights) expect(h).toBeGreaterThanOrEqual(40);
});

test('on a phone the filters start folded away and open with one tap', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await mockUsageLogsGet(page, OUTLIER_ROWS);
  await page.goto('/');
  const toggle = page.locator('#filters-toggle');
  await expect(toggle).toBeVisible();
  await expect(toggle).toHaveAttribute('aria-expanded', 'false');
  await expect(page.locator('#filters-panel')).toBeHidden();
  await toggle.click();
  await expect(page.locator('#filters-toggle')).toHaveAttribute('aria-expanded', 'true');
  await expect(page.locator('#filters-panel')).toBeVisible();
});
