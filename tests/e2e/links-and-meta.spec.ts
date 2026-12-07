import { expect, test } from '@playwright/test';
import { mockUsageLogsGet, OUTLIER_ROWS } from './helpers';

const ROUTES: { path: string; title: RegExp }[] = [
  { path: '/', title: /PlanMeter · Compare AI coding plans by real usage/ },
  { path: '/#/log', title: /Log a session · PlanMeter/ },
  { path: '/#/about', title: /How it works · PlanMeter/ },
  { path: '/#/vs', title: /Head to head · PlanMeter/ },
  { path: '/#/privacy', title: /Privacy · PlanMeter/ },
  { path: '/#/mine', title: /My usage · PlanMeter/ },
  { path: '/#/skill', title: /Agent skill · PlanMeter/ },
  { path: '/#/profiles', title: /Which model for which task · PlanMeter/ },
  { path: '/#/limits', title: /Limit changes · PlanMeter/ },
];

const KNOWN_INTERNAL_PATHS = new Set([
  '#/',
  '#/log',
  '#/about',
  '#/vs',
  '#/privacy',
  '#/mine',
  '#/skill',
  '#/profiles',
  '#/limits',
  '#main-content', // the skip link
]);

for (const { path, title } of ROUTES) {
  test(`route ${path} has the right title and zero console errors`, async ({ page }) => {
    const errors: string[] = [];
    page.on('console', (msg) => {
      if (msg.type() === 'error') errors.push(msg.text());
    });
    page.on('pageerror', (err) => errors.push(err.message));
    page.on('securitypolicyviolation' as never, (e: unknown) => errors.push(`CSP violation: ${String(e)}`));

    await mockUsageLogsGet(page, OUTLIER_ROWS);
    await page.goto(path);
    await page.waitForTimeout(300);

    await expect(page).toHaveTitle(title);
    expect(errors).toEqual([]);
  });
}

test('OG and Twitter card tags are present with an absolute https image URL', async ({ page }) => {
  await mockUsageLogsGet(page, []);
  await page.goto('/');

  const tags = await page.evaluate(() => {
    const get = (prop: string) => document.querySelector(`meta[property="${prop}"]`)?.getAttribute('content');
    const getName = (name: string) => document.querySelector(`meta[name="${name}"]`)?.getAttribute('content');
    return {
      ogTitle: get('og:title'),
      ogDescription: get('og:description'),
      ogImage: get('og:image'),
      ogUrl: get('og:url'),
      twitterCard: getName('twitter:card'),
    };
  });

  expect(tags.ogTitle).toBeTruthy();
  expect(tags.ogDescription).toBeTruthy();
  expect(tags.ogImage).toMatch(/^https:\/\//);
  expect(tags.ogUrl).toMatch(/^https:\/\//);
  expect(tags.twitterCard).toBe('summary_large_image');
});

test('every link on every route resolves to a known internal route or an https external URL', async ({ page }) => {
  await mockUsageLogsGet(page, OUTLIER_ROWS);
  const badLinks: string[] = [];

  for (const { path } of ROUTES) {
    await page.goto(path);
    await page.waitForTimeout(200);
    const hrefs = await page.evaluate(() => Array.from(document.querySelectorAll('a[href]')).map((a) => a.getAttribute('href')));
    for (const href of hrefs) {
      if (!href) continue;
      if (href.startsWith('#')) {
        if (!KNOWN_INTERNAL_PATHS.has(href.split('?')[0])) badLinks.push(`${path} -> ${href} (unknown internal route)`);
      } else if (href.startsWith('data:')) {
        // A download built in the page (the skill file, the profiles JSON).
        continue;
      } else if (!href.startsWith('https://')) {
        badLinks.push(`${path} -> ${href} (not https)`);
      }
    }
  }

  expect(badLinks).toEqual([]);
});

test('no "we"/"our" voice and no stray "Normalise" copy anywhere in visible text', async ({ page }) => {
  await mockUsageLogsGet(page, OUTLIER_ROWS);
  for (const { path } of ROUTES) {
    await page.goto(path);
    await page.waitForTimeout(200);
    const bodyText = await page.evaluate(() => document.body.innerText);
    expect(bodyText).not.toMatch(/\bwe\b|\bour\b|\bwe'll\b/i);
    expect(bodyText.toLowerCase()).not.toContain('normalise');
    expect(bodyText.toLowerCase()).not.toContain('seed data');
  }
});
