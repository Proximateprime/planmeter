// Usage: BASE_URL=https://... node scripts/screenshots.mjs
import { chromium } from '@playwright/test';
const base = process.env.BASE_URL || 'http://127.0.0.1:4173';
const browser = await chromium.launch();
for (const [name, viewport] of [['desktop', { width: 1440, height: 900 }], ['mobile', { width: 375, height: 812 }]]) {
  const page = await browser.newPage({ viewport });
  await page.goto(base + '/');
  await page.waitForTimeout(1500);
  await page.screenshot({ path: `screenshots/${name}-empty-state.png`, fullPage: true });
  const toggle = page.getByLabel(/example data/i).first();
  if (await toggle.count()) { await toggle.check(); await page.waitForTimeout(800);
    await page.screenshot({ path: `screenshots/${name}-example-data-preview.png`, fullPage: true }); }
  await page.goto(base + '/#/log'); await page.waitForTimeout(800);
  await page.screenshot({ path: `screenshots/${name}-log-form.png`, fullPage: true });
  await page.close();
}
await browser.close(); console.log('done');
