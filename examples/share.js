// Draws the picture that shows when somebody shares the link: the first screen, with only the headline beside the resume.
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
    .side > :not(.name, h1), .mark { display: none; }
    .tool { grid-template-columns: 28rem 1fr; column-gap: 2.5rem; max-width: none; padding: 2.25rem 0 0 3.5rem; }
    .side { position: static; align-self: stretch; min-height: 0; padding: 0; }
    .side > .name { margin: 0.5rem 0 5.5rem; font-size: 1.75rem; }
    .side > h1 { font-size: 4.25rem; }
    .paper { width: 800px; }`,
});
await page.evaluate(() => Promise.all([document.fonts.ready, ...[...document.images].map((image) => image.decode().catch(() => {}))]));
await page.screenshot({ path: 'site/og.png' });
await browser.close();
