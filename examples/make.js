// Prints two-columns.html, opens it and one-column.md in the tool, and keeps what the tool says and draws.
// The icons in it need Windows and a full browser (PLAYWRIGHT_CHANNEL=msedge): the small one prints stars.
import { chromium } from '@playwright/test';
import { writeFileSync } from 'node:fs';

const PDF = 'examples/two-columns.pdf';
const browser = await chromium.launch({ channel: process.env.PLAYWRIGHT_CHANNEL });
const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2.3 }); // About 1588 px for a page.
await page.goto(new URL('two-columns.html', import.meta.url).href);
await page.pdf({ path: PDF, preferCSSPageSize: true, printBackground: true });

await page.route('http://tool/**', (route) => {
  const { pathname } = new URL(route.request().url());
  return route.fulfill({ path: `dist${pathname === '/' ? '/index.html' : pathname}` });
});
const verdict = page.locator('#verdict');
const line = () => page.locator('.tool .paper svg').evaluate((svg) => svg.outerHTML);
/** Saves the picture of a page twice: in full, and at half the width for phones. */
async function savePictures(name, address) {
  const pictures = await page.evaluate(async (src) => {
    const picture = Object.assign(new Image(), { src });
    await picture.decode();
    return [1588, 794].map((width) => {
      const canvas = Object.assign(document.createElement('canvas'), { width, height: Math.round(width * Math.SQRT2) });
      const context = canvas.getContext('2d');
      context.imageSmoothingQuality = 'high';
      context.drawImage(picture, 0, 0, width, canvas.height);
      return [width, canvas.toDataURL('image/webp', 0.8).split(',')[1]];
    });
  }, address);
  for (const [width, data] of pictures) writeFileSync(`site/${name}-${width}.webp`, Buffer.from(data, 'base64'));
}

await page.goto('http://tool/');
await page.setInputFiles('#file', PDF);
await verdict.getByText('Your PDF').waitFor();
const sample = {
  verdict: await verdict.textContent(),
  problems: await page.locator('#problems').innerHTML(),
  text: await page.locator('#read').textContent(),
  line: await line(),
};
await savePictures('two-columns', await page.locator('.paper canvas').evaluate((canvas) => canvas.toDataURL()));

await page.goto('http://tool/#write');
await verdict.getByText('Reads straight down').waitFor();
await page.evaluate(() => document.fonts.ready);
const written = { line: await line() };
await page.addStyleTag({ content: '.paper svg { display: none; }' });
const png = await page.locator('.tool .paper').screenshot();
await savePictures('one-column', `data:image/png;base64,${png.toString('base64')}`);
writeFileSync('examples/answers.json', `${JSON.stringify({ sample, written }, null, 2)}\n`);
console.log(sample.verdict);
await browser.close();
