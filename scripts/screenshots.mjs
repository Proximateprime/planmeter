// Usage: BASE_URL=https://... node scripts/screenshots.mjs
// Mocks the Supabase REST endpoint for deterministic "empty" screenshots.
import { chromium } from '@playwright/test';
import { mkdirSync } from 'fs';

const base = process.env.BASE_URL || 'http://127.0.0.1:4173';
const outDir = 'screenshots/after';
mkdirSync(outDir, { recursive: true });

const browser = await chromium.launch();

async function mockEmpty(page) {
  await page.route('**/rest/v1/usage_logs**', async (route) => {
    if (route.request().method() !== 'GET') return route.fallback();
    await route.fulfill({ status: 200, contentType: 'application/json', body: '[]' });
  });
}

for (const [name, viewport] of [
  ['desktop', { width: 1440, height: 900 }],
  ['mobile', { width: 390, height: 844 }],
]) {
  const page = await browser.newPage({ viewport });
  await mockEmpty(page);

  await page.goto(base + '/');
  await page.waitForTimeout(600);
  await page.screenshot({ path: `${outDir}/${name}-compare-empty.png`, fullPage: true });

  const toggle = page.getByLabel(/Show example data/i).first();
  if (await toggle.count()) {
    await toggle.check();
    await page.waitForTimeout(600);
    await page.screenshot({ path: `${outDir}/${name}-compare-example-data.png`, fullPage: true });
  }

  await page.goto(base + '/#/log');
  await page.waitForTimeout(400);
  await page.screenshot({ path: `${outDir}/${name}-log-form.png`, fullPage: true });

  await page.goto(base + '/#/vs');
  await page.waitForTimeout(400);
  await page.screenshot({ path: `${outDir}/${name}-vs.png`, fullPage: true });

  // My sessions with at least one local entry.
  await page.evaluate(() => {
    localStorage.setItem(
      'planmeter_my_sessions_v1',
      JSON.stringify([
        {
          id: 'screenshot-1',
          loggedAtMs: Date.now(),
          entry: {
            plan: 'claude_max_20x',
            plan_other: null,
            price_usd: 200,
            task_type: 'feature',
            files_changed: 12,
            agent_hours: null,
            prs: null,
            lines_changed: null,
            limit_window: 'weekly',
            limit_pct: 35,
            work_date: '2026-06-01',
            note: null,
            model: 'Sonnet 4.5',
            effort: 'high',
            harness: 'claude_code',
            harness_other: null,
            parallel_sessions: 1,
            hit_limit: false,
            time_to_limit_hours: null,
            retries_minutes: 10,
          },
        },
      ]),
    );
  });
  await page.goto(base + '/');
  await page.waitForTimeout(600);
  await page.screenshot({ path: `${outDir}/${name}-my-sessions.png`, fullPage: true });

  await page.goto(base + '/#/about');
  await page.waitForTimeout(400);
  await page.screenshot({ path: `${outDir}/${name}-about.png`, fullPage: true });

  await page.close();
}

await browser.close();
console.log('done');
