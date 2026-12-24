import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';

const verdict = (page) => page.locator('#verdict');
const problems = (page) => page.locator('#problems li');
const pdfFile = (buffer) => ({ name: 'resume.pdf', mimeType: 'application/pdf', buffer });

test.beforeEach(async ({ page }) => {
  page.on('pageerror', (error) => { throw error; });
  await page.goto('/');
  await expect(verdict(page)).toHaveText('Reads straight down. Nothing to fix.');
});

test('the saved PDF reads back in the same order', async ({ page }) => {
  const words = (text) => text.replace(/\s+/g, ' ').trim();
  const written = words(await page.locator('#read').textContent());
  const pdf = await page.pdf({ preferCSSPageSize: true });
  await page.setInputFiles('#file', pdfFile(pdf));
  await expect(verdict(page)).toHaveText('Your PDF: reads in order');
  await expect(problems(page)).toHaveCount(0);
  expect(words(await page.locator('#read').textContent())).toBe(written);
});

test('the preview has as many pages as the PDF', async ({ page }) => {
  const long = Array.from({ length: 14 }, (_, i) => `### Job ${i} | Company | ${2020 - i} – ${2021 - i}\n- One thing.\n- Another thing.\n- A third thing.`);
  await page.fill('#text', `# Long\n\na@b.co · +1 555 0100\n\n## Experience\n${long.join('\n')}\n## Education\nx\n## Skills\ny`);
  await expect(page.locator('.page')).not.toHaveCount(1);
  const shown = await page.locator('.page').count();
  const pdf = (await page.pdf({ preferCSSPageSize: true })).toString('latin1');
  expect(shown).toBe(pdf.match(/\/Type \/Page\b/g).length);
});

test('the bad example: jumps, mixed columns, icons, headings', async ({ page }) => {
  await page.click('#bad');
  await expect(verdict(page)).toHaveText('A bad one: 5 things to look at');
  await expect(problems(page)).toContainText([/jumps back/, /across two columns/, /nonsense/, /phone/, /Experience or Skills/]);
  await page.click('#back');
  await expect(verdict(page)).toHaveText('Reads straight down. Nothing to fix.');
});

test('a broken file is explained and the resume stays', async ({ page }) => {
  await page.setInputFiles('#file', pdfFile(Buffer.from('not a pdf')));
  await expect(verdict(page)).toHaveText('This file could not be read as a PDF.');
  await expect(page.locator('.page .flow')).toHaveCount(1);
});

test('typing updates the page, and the text is there after a reload', async ({ page }) => {
  await page.fill('#text', '# Grace Hopper');
  await expect(page.locator('.page h1')).toHaveText('Grace Hopper');
  await expect(problems(page).first()).toHaveText('No email address found.');
  await page.reload();
  await expect(page.locator('#text')).toHaveValue('# Grace Hopper');
});

test('opening a text file can be undone', async ({ page }) => {
  await page.setInputFiles('#file', { name: 'cv.md', mimeType: 'text/markdown', buffer: Buffer.from('# From a file') });
  await expect(page.locator('.page h1')).toHaveText('From a file');
  await page.locator('#text').press('ControlOrMeta+z');
  await expect(page.locator('.page h1')).toHaveText('Alex Rivera');
});

test('nothing is sent anywhere', async ({ page, baseURL }) => {
  const asked = [];
  page.on('request', (request) => asked.push(request));
  await page.setInputFiles('#file', pdfFile(await page.pdf()));
  await expect(verdict(page)).toContainText('Your PDF');
  expect(asked.length).toBeGreaterThan(0);
  for (const request of asked) {
    expect(request.method()).toBe('GET');
    expect(new URL(request.url()).origin).toBe(baseURL);
  }
  const blocked = await page.evaluate(() => fetch('https://example.com').then(() => false, () => true));
  expect(blocked).toBe(true);
});

test('no accessibility problems, and it fits every width', async ({ page }) => {
  for (const summary of await page.locator('summary').all()) await summary.click();
  for (const step of ['mine', 'bad']) {
    if (step === 'bad') {
      await page.click('#bad');
      await expect(verdict(page)).toContainText('A bad one');
    }
    expect((await new AxeBuilder({ page }).analyze()).violations.map(({ id, nodes }) => [id, nodes[0].html])).toEqual([]);
    for (const width of [320, 390, 768, 1024, 1280, 1920]) {
      await page.setViewportSize({ width, height: 900 });
      // The preview is scaled one frame after the window changes.
      await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth - innerWidth), `${step} at ${width}`).toBeLessThanOrEqual(0);
    }
  }
});

test('nothing jumps while the page loads', async ({ page }) => {
  for (const width of [390, 1280]) {
    await page.setViewportSize({ width, height: 900 });
    await page.addInitScript(() => {
      window.moved = 0;
      new PerformanceObserver((list) => {
        for (const entry of list.getEntries()) window.moved += entry.value;
      }).observe({ type: 'layout-shift', buffered: true });
    });
    await page.reload();
    await expect(page.locator('.page')).toHaveCount(1);
    await expect(verdict(page)).not.toBeEmpty();
    await page.waitForTimeout(300);
    expect(await page.evaluate(() => window.moved), `at ${width}`).toBeLessThan(0.05);
  }
});
