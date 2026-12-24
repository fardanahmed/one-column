// Prints two-columns.html to the PDF behind "Show me a bad one".
import { chromium } from '@playwright/test';

const browser = await chromium.launch({ channel: process.env.PLAYWRIGHT_CHANNEL });
const page = await browser.newPage();
await page.goto(new URL('two-columns.html', import.meta.url).href);
await page.pdf({ path: 'site/two-columns.pdf', preferCSSPageSize: true, printBackground: true });
await browser.close();
