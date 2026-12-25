// Draws the picture that shows when somebody shares the link: the first screen without its small parts.
import { chromium } from '@playwright/test';

const browser = await chromium.launch({ channel: process.env.PLAYWRIGHT_CHANNEL });
const page = await browser.newPage({ viewport: { width: 1200, height: 630 }, reducedMotion: 'reduce' });
await page.route('http://tool/**', (route) => {
  const { pathname } = new URL(route.request().url());
  return route.fulfill({ path: `dist${pathname === '/' ? '/index.html' : pathname}` });
});
await page.goto('http://tool/');
await page.addStyleTag({
  content: `
    header a, .side > :not(h1), .glass label { display: none !important; }
    header, .cols { padding-inline: 3.5rem !important; }
    header { padding-block: 2rem 1rem; }
    .name { font-size: 1.5rem; }
    .name svg { width: 2.25rem; }
    [data-state="sample"] .cols { grid-template-columns: 40rem 1fr; gap: 1.5rem 0; align-items: start; }
    [data-state="sample"] .side { grid-area: 1 / 1 / 2 / 3; padding: 0; }
    .side > h1 { margin: 0; font-size: 4rem; }
    .out-of-it { grid-column: 2; margin: 0 0 0 -1rem; }
    #got { font-size: 0.9375rem; line-height: 1.55rem; }
    .glass { padding-bottom: 1.25rem; }`,
});
await page.evaluate(() => Promise.all([document.fonts.ready, ...[...document.images].map((image) => image.decode().catch(() => {}))]));
await page.screenshot({ path: 'site/og.png' });
await browser.close();
