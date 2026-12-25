import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';

const verdict = (page) => page.locator('#verdict');
const problems = (page) => page.locator('#problems li');
const pdfFile = (buffer) => ({ name: 'resume.pdf', mimeType: 'application/pdf', buffer });
const textFile = (text) => ({ name: 'cv.md', mimeType: 'text/markdown', buffer: Buffer.from(text) });

/** Keeps a request waiting until the returned function is called. */
async function hold(page, address) {
  let letGo;
  const waiting = new Promise((done) => (letGo = done));
  await page.route(address, async (route) => { await waiting; await route.continue(); });
  return letGo;
}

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
  const locked = `%PDF-1.4
1 0 obj <</Type/Catalog/Pages 2 0 R>> endobj
2 0 obj <</Type/Pages/Kids[3 0 R]/Count 1>> endobj
3 0 obj <</Type/Page/Parent 2 0 R/MediaBox[0 0 595 842]>> endobj
4 0 obj <</Filter/Standard/V 1/R 2/P -4/O<${'41'.repeat(32)}>/U<${'42'.repeat(32)}>>> endobj
trailer <</Root 1 0 R/Encrypt 4 0 R/ID[<41><41>]>>`;
  const cases = [
    ['not a pdf', 'This is not a PDF, whatever its name says. Download or save it again.'],
    ['%PDF-1.7 and then nothing', 'This PDF is damaged or not complete. Download or save it again.'],
    [locked, 'This PDF has a password. Save a copy without one first.'],
    ['PK\x03\x04', 'This is a Word file or something like it. Save it as a PDF first, then open the PDF here.'],
    ['', 'This file is empty.'],
  ];
  const mine = await page.inputValue('#text');
  for (const [content, said] of cases) {
    await page.setInputFiles('#file', pdfFile(Buffer.from(content, 'latin1')));
    await expect(verdict(page)).toHaveText(said);
  }
  await page.setInputFiles('#file', { name: 'photo.jpg', mimeType: 'image/jpeg', buffer: Buffer.concat([Buffer.from([255, 216, 255, 224]), Buffer.alloc(100_000, 77)]) });
  await expect(verdict(page)).toHaveText('This is a picture. Software does not read what is in it.');
  await expect(page.locator('#text')).toHaveValue(mine);
  await expect(page.locator('.page .flow')).toHaveCount(1);
  await expect.poll(() => page.workers().length, 'readers still running').toBe(0);
});

test('a scanned page behind a page of text is named, and shown', async ({ page }) => {
  await page.setInputFiles('#file', 'tests/files/text-then-scan.pdf');
  await expect(problems(page)).toHaveText(['Page 2 is only a picture. Software does not read what is in it.']);
  // Dark dots: a scan like from a fax needs its own decoder, or the page stays white.
  const dark = await page.locator('.page canvas').last().evaluate((canvas) => {
    const { data } = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height);
    let count = 0;
    for (let i = 0; i < data.length; i += 4) if (data[i] < 100) count++;
    return count;
  });
  expect(dark).toBeGreaterThan(1000);
  await page.setInputFiles('#file', 'tests/files/two-scans.pdf');
  await expect(problems(page)).toHaveText(['There is no text in this PDF, only a picture of text. Software reads nothing.']);
});

test('an Urdu PDF reads in the right order', async ({ page, context }) => {
  const text = ['ثنا ملک', 'سافٹ ویئر ڈویلپر، Acme کمپنی، مارچ 2024 سے اب تک', 'sana@example.com، +92 300 1234567، لاہور'];
  const other = await context.newPage();
  await other.setContent(`<div dir="rtl" lang="ur">${text.map((line) => `<p>${line}</p>`).join('')}</div>`);
  await page.setInputFiles('#file', pdfFile(await other.pdf()));
  await expect(page.locator('#read')).toHaveText(text.join('\n'), { useInnerText: false });
});

/** A small PDF with one page. `letters` says what the codes in the drawing mean, and `field` is a form field. */
function smallPdf({ draw = '', letters = {}, field = '' }) {
  const pairs = Object.entries(letters).map(([code, text]) => `<${Buffer.from(code).toString('hex')}> <${Buffer.from(text, 'utf16le').swap16().toString('hex')}>`);
  const map = `/CIDInit /ProcSet findresource begin begincmap 1 begincodespacerange <00> <FF> endcodespacerange ${pairs.length} beginbfchar ${pairs.join(' ')} endbfchar endcmap end`;
  return pdfFile(Buffer.from(`%PDF-1.4
1 0 obj <</Type/Catalog/Pages 2 0 R/AcroForm<</Fields[7 0 R]>>>> endobj
2 0 obj <</Type/Pages/Kids[3 0 R]/Count 1>> endobj
3 0 obj <</Type/Page/Parent 2 0 R/MediaBox[0 0 595 842]/Contents 4 0 R/Annots[7 0 R]/Resources<</Font<</F 5 0 R>>>>>> endobj
4 0 obj <</Length ${draw.length}>> stream\n${draw}\nendstream endobj
5 0 obj <</Type/Font/Subtype/Type1/BaseFont/Helvetica${pairs.length ? '/ToUnicode 6 0 R' : ''}>> endobj
6 0 obj <</Length ${map.length}>> stream\n${map}\nendstream endobj
7 0 obj <<${field}>> endobj
trailer <</Root 1 0 R>>`));
}

test('joined letters keep their order in a PDF of an office program', async ({ page }) => {
  const write = (codes) => `BT /F 20 Tf 100 700 Td (${codes}) Tj ET`;
  // One shape stands for two letters: written as two letters, or as the one sign that Unicode has for it.
  for (const joined of ['لا', '\uFEFB']) {
    await page.setInputFiles('#file', smallPdf({ draw: write('DCBA'), letters: { A: joined, B: 'ہ', C: 'و', D: 'ر' } }));
    await expect(page.locator('#read')).toHaveText('لاہور', { useInnerText: false });
  }
  await page.setInputFiles('#file', smallPdf({ draw: write('ABC'), letters: { A: 'pro', B: '\uFB01', C: 'le' } }));
  await expect(page.locator('#read')).toHaveText('profile', { useInnerText: false });
});

test('an empty page, drawn letters and a form are told apart', async ({ page }) => {
  const form = '/Type/Annot/Subtype/Widget/FT/Tx/T(name)/Rect[50 700 300 720]';
  const cases = [
    [{}, 'This PDF is empty.'],
    [{ draw: '100 700 m 200 700 l 200 720 l f' }, 'There is no text in this PDF, only a picture of text. Software reads nothing.'],
    [{ field: `${form}/V(Sana Malik)` }, 'What you typed is in form fields, and some software does not read those. Print the form to a new PDF.'],
    [{ field: form }, 'This PDF is empty.'],
  ];
  for (const [parts, said] of cases) {
    await page.setInputFiles('#file', smallPdf(parts));
    await expect(problems(page)).toHaveText([said]);
  }
});

test('a browser without the newest functions can read a PDF', async ({ page }) => {
  // Taken away on the page and in the worker, as in a browser that nobody has updated.
  const old = 'for (const kind of [Map, WeakMap]) { delete kind.prototype.getOrInsert; delete kind.prototype.getOrInsertComputed; } delete Math.sumPrecise; delete Uint8Array.prototype.toHex; delete Uint8Array.fromBase64;\n';
  for (const file of ['pdf.min.mjs', 'pdf.worker.min.mjs']) {
    await page.route(`**/vendor/${file}`, async (route) => {
      const response = await route.fetch();
      await route.fulfill({ response, body: old + (await response.text()) });
    });
  }
  await page.click('#bad');
  await expect(verdict(page)).toHaveText('A bad one: 5 things to look at');
});

test('a file opened before the letters have arrived is kept', async ({ page }) => {
  const early = async (open) => {
    const arrive = await hold(page, /woff2?$/);
    await page.reload({ waitUntil: 'commit' });
    await expect(page.locator('#text')).toHaveValue(/Alex Rivera/);
    await open();
    arrive();
    await page.evaluate(() => Promise.all([document.fonts.load('16px Carlito'), document.fonts.load('bold 16px Carlito')]));
    await page.unrouteAll({ behavior: 'wait' });
  };
  await early(async () => {
    await page.click('#bad');
    await expect(verdict(page)).toHaveText('A bad one: 5 things to look at');
  });
  await expect(verdict(page)).toHaveText('A bad one: 5 things to look at');
  await expect(page.locator('#back')).toBeVisible();
  await early(() => page.setInputFiles('#file', textFile('# Early Bird')));
  await expect(page.locator('.page h1')).toHaveText('Early Bird');
});

test('what is typed before the sample has arrived is kept', async ({ page }) => {
  const arrive = await hold(page, '**/sample.md');
  await page.reload({ waitUntil: 'commit' });
  await page.fill('#text', '# Early Bird');
  arrive();
  await expect(verdict(page)).toContainText('look at');
  await expect(page.locator('.page h1')).toHaveText('Early Bird');
  await expect(page.locator('#text')).toHaveValue('# Early Bird');
});

test('a reader that does not load leaves the resume alone', async ({ page }) => {
  await page.route('**/vendor/pdf.min.mjs', (route) => route.abort());
  await page.click('#bad');
  await expect(verdict(page)).toHaveText('The PDF reader did not load. Check your connection and try again.');
  await expect(page.locator('.page .flow')).toHaveCount(1);
});

test('a slow PDF does not replace what was opened after it', async ({ page }) => {
  const arrive = await hold(page, '**/two-columns.pdf');
  await page.click('#bad');
  await page.setInputFiles('#file', textFile('# From a file'));
  await expect(page.locator('.page h1')).toHaveText('From a file');
  const reader = page.waitForEvent('worker');
  arrive();
  await (await reader).waitForEvent('close');
  await expect(page.locator('.page h1')).toHaveText('From a file');
  await expect(verdict(page)).toContainText('look at');
});

test('typing updates the page, and the text is there after a reload', async ({ page }) => {
  await page.fill('#text', '# Grace Hopper');
  await expect(page.locator('.page h1')).toHaveText('Grace Hopper');
  await expect(problems(page).first()).toHaveText('No email address found.');
  await page.reload();
  await expect(page.locator('#text')).toHaveValue('# Grace Hopper');
});

test('a PDF opened right after a text file stays', async ({ page }) => {
  await page.setInputFiles('#file', textFile('# From a file'));
  await page.setInputFiles('#file', 'site/two-columns.pdf');
  await expect(verdict(page)).toHaveText('Your PDF: 5 things to look at');
});

test('opening a text file can be undone', async ({ page }) => {
  await page.setInputFiles('#file', textFile('# From a file'));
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
