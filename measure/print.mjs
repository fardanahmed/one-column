// Prints every HTML file in a folder to a PDF: node print.mjs <from> <to>
import { readdirSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { chromium } from '@playwright/test';

const [from, to] = process.argv.slice(2);
const browser = await chromium.launch({ executablePath: process.env.CHROME });
for (const file of readdirSync(from).filter((f) => f.endsWith('.html'))) {
  const page = await browser.newPage();
  await page.goto(pathToFileURL(`${from}/${file}`).href);
  await page.pdf({ path: `${to}/${file.replace('.html', '.pdf')}`, preferCSSPageSize: true });
}
await browser.close();
