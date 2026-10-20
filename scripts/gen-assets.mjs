// One-off asset generator: renders the logo SVG + OG card to PNG via headless Chromium.
// Run with: node scripts/gen-assets.mjs
import { chromium } from '@playwright/test';
import { readFileSync, writeFileSync } from 'fs';

const logoSvg = readFileSync(new URL('../public/favicon.svg', import.meta.url), 'utf8');

const browser = await chromium.launch();

async function shoot(html, width, height, outPath) {
  const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: 1 });
  await page.setContent(html);
  await page.screenshot({ path: outPath, omitBackground: false });
  await page.close();
}

// Favicon 32px + apple-touch-icon 180px: just the square mark at different sizes.
await shoot(
  `<html><body style="margin:0;width:32px;height:32px;">${logoSvg.replace('viewBox="0 0 48 48"', 'viewBox="0 0 48 48" width="32" height="32"')}</body></html>`,
  32,
  32,
  'public/favicon-32.png',
);
await shoot(
  `<html><body style="margin:0;width:180px;height:180px;">${logoSvg.replace('viewBox="0 0 48 48"', 'viewBox="0 0 48 48" width="180" height="180"')}</body></html>`,
  180,
  180,
  'public/apple-touch-icon.png',
);

// OG image 1200x630.
const ogHtml = `
<html><body style="margin:0;width:1200px;height:630px;display:flex;align-items:center;justify-content:center;
  background:#F6F7F4;font-family:-apple-system,Segoe UI,Roboto,sans-serif;">
  <div style="display:flex;flex-direction:column;align-items:center;gap:28px;">
    <div style="transform:scale(3.5);">${logoSvg}</div>
    <div style="font-size:64px;font-weight:700;color:#111827;margin-top:10px;">
      <span>Plan</span><span style="color:#0E7C66;">Meter</span>
    </div>
    <div style="font-size:28px;color:#374151;max-width:900px;text-align:center;">
      Compare AI coding plans by real usage &mdash; work per dollar, and how long the limit lasts.
    </div>
  </div>
</body></html>`;
await shoot(ogHtml, 1200, 630, 'public/og-image.png');

await browser.close();
console.log('assets written to public/');
