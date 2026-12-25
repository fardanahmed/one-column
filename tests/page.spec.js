import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import { readdirSync, readFileSync } from 'node:fs';

const SAMPLE = 'examples/two-columns.pdf';
const verdict = (page) => page.locator('#verdict');
const problems = (page) => page.locator('#problems li');
const papers = (page) => page.locator('.tool .paper');
/** The places of the reading lines beside each line of text, as [x, y]. Corners on the way there stand before them. */
const lines = (page, where) => page.locator(`${where} .go`).evaluateAll((paths) => paths.map((path) => path.getAttribute('d').slice(1).split('L').map((part) => part.split(' ').slice(-2).map(Number))));
const pdfFile = (buffer) => ({ name: 'resume.pdf', mimeType: 'application/pdf', buffer });
const textFile = (text) => ({ name: 'cv.md', mimeType: 'text/markdown', buffer: Buffer.from(text) });

/** The page as it opens, with the made-up resume and what is wrong with it. */
async function sampleIsHere(page) {
  await expect(page.locator('main')).toHaveAttribute('data-state', 'sample');
  await expect(page.locator('.found h2')).toBeVisible();
  await expect(page.locator('.glass')).toBeVisible();
}

/** Keeps a request waiting until the returned function is called. */
async function hold(page, address) {
  let letGo;
  const waiting = new Promise((done) => (letGo = done));
  await page.route(address, async (route) => { await waiting; await route.continue(); });
  return letGo;
}

async function write(page, answer = 'Reads straight down. Nothing to fix.') {
  await page.locator('.tool a[href="#write"]').click();
  await expect(verdict(page)).toHaveText(answer);
}

test.beforeEach(async ({ page }) => {
  page.on('pageerror', (error) => { throw error; });
  await page.goto('/');
  await sampleIsHere(page);
});

test('the saved PDF reads back in the same order', async ({ page }) => {
  const words = (text) => text.replace(/\s+/g, ' ').trim();
  await write(page);
  const written = words(await page.locator('#read').textContent());
  const pdf = await page.pdf({ preferCSSPageSize: true });
  await page.setInputFiles('#file', pdfFile(pdf));
  await expect(verdict(page)).toHaveText('Your PDF: reads in order');
  await expect(problems(page)).toHaveCount(0);
  expect(words(await page.locator('#read').textContent())).toBe(written);
});

test('the preview has as many pages as the PDF', async ({ page }) => {
  const long = Array.from({ length: 14 }, (_, i) => `### Job ${i} | Company | ${2020 - i} – ${2021 - i}\n- One thing.\n- Another thing.\n- A third thing.`);
  await write(page);
  await page.fill('#text', `# Long\n\na@b.co · +1 555 0100\n\n## Experience\n${long.join('\n')}\n## Education\nx\n## Skills\ny`);
  await expect(papers(page)).not.toHaveCount(1);
  const shown = await papers(page).count();
  const pdf = (await page.pdf({ preferCSSPageSize: true })).toString('latin1');
  expect(shown).toBe(pdf.match(/\/Type \/Page\b/g).length);
  // Each page has its own lines only. A page is 794 px wide.
  const drawn = await lines(page, '.tool .paper');
  expect(drawn).toHaveLength(shown);
  expect(drawn.flat().filter(([x]) => x < 0 || x > 400)).toEqual([]);
});

test('the sample in the page is what the tool says about it today', async ({ page }) => {
  const line = (where) => page.locator(`${where} .paper svg`).evaluate((svg) => svg.innerHTML.replace(/ style="[^"]*"/g, ''));
  const way = (where) => page.locator(`${where} .go`).getAttribute('d');
  const [kept, whole, near] = [await line('.found'), await way('.found'), await way('.tool')];
  expect(whole.endsWith(near.slice(near.indexOf('L')))).toBe(true); // The first screen shows the end of the same line.
  const [said, texts, came] = await Promise.all(['.found h2', '.found li > :not(.shows)', '#got span'].map((part) => page.locator(part).allTextContents()));
  await page.setInputFiles('#file', SAMPLE);
  await expect(verdict(page)).toHaveText(`Your PDF: ${said}`);
  expect(await line('.tool')).toEqual(kept);
  expect(texts.join('')).toBe((await problems(page).allTextContents()).join(''));
  const text = await page.locator('#read').textContent();
  expect(came[0]).toBe('Things I made');
  expect(text.endsWith(`\n${came.join('\n')}`)).toBe(true);
});

test('every finding shows the words it is about, and the text marks what stood in the right column', async ({ page }) => {
  await expect(page.locator('.found b')).toHaveText([/^The line jumps[^.]+\.$/, /^7 lines run[^.]+\.$/, /^15 characters[^.]+\.$/, /^No phone[^.]+\.$/, /^No heading[^.]+\.$/]);
  await expect(page.locator('.found .shows')).toHaveText([/^Example State University2024My journey$/, /^Runs on top of PostgreSQL and Reads health checks/, /alex\.rivera@example\.com.*Python/, /alex\.rivera@example\.com.*Springfield/, /^My journey, What I know/]);
  const [points] = await lines(page, '.tool .paper');
  const marked = await page.locator('#got span').evaluateAll((all) => all.map((line) => [line.textContent, line.querySelector('mark')?.textContent]));
  marked.forEach(([line, mark], i) => expect(mark, line).toBe(points[i][0] > 400 ? line : line.startsWith('Runs on top') ? 'Reads health checks from a file' : undefined));
});

/** The last line of text that can be seen, how far the arrow is from the start of that line and from the end of what is drawn, and how far it is turned from its way. */
const along = (page) => page.evaluate(() => {
  const foot = document.querySelector('.window').getBoundingClientRect().bottom + 1;
  const last = [...document.querySelectorAll('#got span')].findLastIndex((text) => text.getBoundingClientRect().bottom <= foot);
  const path = document.querySelector('.tool .go');
  const [x, y] = path.getAttribute('d').slice(1).split('L')[last].split(' ').slice(-2).map(Number);
  const { a, b, e, f } = new DOMMatrix(getComputedStyle(document.querySelector('.tool .tip')).transform);
  const drawn = path.getTotalLength() * (1 - parseFloat(getComputedStyle(path).strokeDashoffset));
  const [back, end, on] = [-1, 0, 1].map((step) => path.getPointAtLength(drawn + step));
  const turn = Math.atan2(b, a) - Math.atan2(on.y - back.y, on.x - back.x);
  return { last, away: Math.round(Math.hypot(e - x, f - y)), apart: Math.round(Math.hypot(end.x - e, end.y - f)), turned: Math.abs(Math.sin(turn / 2)) };
});

test('the arrow runs along the line of the sample, and the text comes out beside it', async ({ page }) => {
  const slider = page.locator('#along');
  await expect(slider).not.toHaveValue('0'); // It runs by itself once, and can be seen while it does.
  expect(Number(await slider.inputValue())).toBeLessThan(400);
  expect(await page.evaluate(() => ['.tool .paper svg', '#got'].map((part) => getComputedStyle(document.querySelector(part)).opacity))).toEqual(['1', '1']);
  await expect(slider).toHaveValue('1000', { timeout: 15_000 });
  expect(await along(page)).toMatchObject({ last: 15, away: 0 });
  // Before the run starts there is only the first line.
  await page.evaluate(() => { for (const animation of document.getAnimations()) animation.currentTime = 0; });
  expect(await along(page)).toMatchObject({ last: 0, away: 0 });
  await slider.fill('800');
  const held = await along(page);
  await page.waitForTimeout(300);
  expect(await along(page)).toEqual(held); // It waits where it was left.
  await expect(slider).toHaveValue('800');
});

test('with the keyboard the arrow goes from line to line, and the slider says the line', async ({ page }) => {
  const slider = page.locator('#along');
  const texts = await page.locator('#got span').allTextContents();
  const [points] = await lines(page, '.tool .paper');
  // Pressed before the run has begun, it stays at the first line.
  await page.reload();
  await slider.press('Home');
  await page.waitForTimeout(600);
  const values = [];
  for (const [i, text] of texts.entries()) {
    if (i) await slider.press('ArrowRight');
    expect(await along(page), text).toMatchObject({ last: i, away: 0 });
    await expect(slider).toHaveAttribute('aria-valuetext', `Line ${i + 1} of 16: ${text.trim()}`);
    values.push(Number(await slider.inputValue()));
  }
  await slider.press('ArrowRight');
  expect(await along(page)).toMatchObject({ last: 15, away: 0 });
  for (const [key, last] of [['ArrowDown', 14], ['ArrowUp', 15], ['ArrowLeft', 14]]) {
    await slider.press(key);
    expect(await along(page), key).toMatchObject({ last, away: 0 });
  }
  // With these the keys belong to the browser: Alt and an arrow go back a page.
  for (const held of ['altKey', 'ctrlKey', 'metaKey']) {
    expect(await slider.evaluate((node, key) => node.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', [key]: true, cancelable: true })), held), held).toBe(true);
  }
  expect(await along(page)).toMatchObject({ last: 14, away: 0 });
  await slider.press('Tab');
  await expect(slider).not.toBeFocused();
  // From column to column it takes longer, and points to where it goes.
  for (const [i, [x]] of points.entries()) {
    if (!i) continue;
    const crosses = Math.abs(x - points[i - 1][0]) > 100;
    expect(values[i] - values[i - 1] > 30, texts[i]).toBe(crosses);
    if (!crosses) continue;
    await slider.fill(String(Math.round((values[i] + values[i - 1]) / 2)));
    const { apart, turned } = await along(page);
    expect([apart, turned < 0.02], texts[i]).toEqual([0, true]);
  }
});

test('the text and the arrow stay together when the window changes', async ({ page }) => {
  const slider = page.locator('#along');
  const rows = () => page.locator('#got').evaluate((text) => text.offsetHeight);
  const before = await rows();
  await page.setViewportSize({ width: 320, height: 800 });
  await page.addStyleTag({ content: '.glass { width: 11rem; }' });
  expect(await rows()).toBeGreaterThan(before); // Now some lines are too long for one row.
  await slider.press('Home');
  for (let i = 1; i < 16; i++) {
    await slider.press('ArrowRight');
    expect(await along(page)).toMatchObject({ last: i, away: 0 });
  }
});

test('a wrong file while the arrow runs: the answer has its place already, and the line is drawn to its end', async ({ page }) => {
  await expect(page.getByRole('status')).toHaveCount(1); // Or it is not read aloud.
  await expect(page.getByRole('status')).toHaveText('');
  await page.locator('#along').fill('300');
  await page.setInputFiles('#file', textFile('PK\x03\x04'));
  await expect(page.getByRole('status')).toHaveText(/^This is a Word file/);
  await expect(page.locator('.tool .go')).toHaveCSS('stroke-dashoffset', '0px');
  await page.click('text=Back to the sample');
  await sampleIsHere(page);
  await expect(page.getByRole('status')).toHaveText('');
  await expect(page.locator('.tool .go')).not.toHaveCSS('stroke-dashoffset', '0px'); // It runs again.
  // Held by the slider, then left: the old run does not stay under the new one.
  await page.locator('#along').fill('300');
  await write(page);
  await page.click('text=Back to the sample');
  expect(await page.locator('#got').evaluate((text) => text.getAnimations().length)).toBe(1);
});

test('for people who want no motion, everything has come out at once', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.reload();
  await expect(page.locator('#got span').last()).toBeInViewport();
  await expect(page.locator('#along')).toHaveValue('1000');
});

test('without the script the sample is complete', async ({ browser, baseURL }) => {
  const page = await browser.newPage({ javaScriptEnabled: false });
  await page.goto(baseURL);
  expect(await page.locator('#got').evaluate((text) => getComputedStyle(text).opacity)).toBe('1'); // At once.
  await expect(page.locator('#got span').last()).toBeInViewport();
  await page.close();
});

test('when the script does not come, the sample is there after three seconds', async ({ page }) => {
  await page.route('**/app.js', (route) => route.abort());
  await page.reload();
  const opacity = () => page.evaluate(() => ['.tool .paper svg', '#got'].map((part) => getComputedStyle(document.querySelector(part)).opacity));
  expect(await opacity()).toEqual(['0', '0']);
  await expect.poll(opacity).toEqual(['1', '1']);
});

test('the pictures end below their arrow, and nothing lies on the words of the first one', async ({ page }) => {
  await expect(page.locator('.paper .draws')).toHaveCount(0); // They are there from the start, or run with the slider.
  await expect(page.locator('.paper')).toHaveCount(3);
  await page.locator('#along').fill('1000');
  for (const width of [390, 1024, 1440]) {
    await page.setViewportSize({ width, height: 844 });
    const boxOf = (part) => part.evaluate((node) => node.getBoundingClientRect().toJSON());
    for (const paper of await page.locator('.paper').all()) {
      const [{ bottom }, tip] = await Promise.all([paper, paper.locator('.tip')].map(boxOf));
      expect(bottom).toBeGreaterThan(tip.bottom + 5);
    }
    // The tint covers the second project, words and all. The glass stays off it.
    const [tint, glass, tip] = await Promise.all(['.close > i', '.glass', '.close .tip'].map((part) => boxOf(page.locator(part))));
    expect(glass.left >= tint.right || glass.top >= tint.bottom, `at ${width}`).toBe(true);
    expect(tint.bottom).toBeGreaterThan(tip.top + tip.height / 2);
  }
});

test('the sample comes back as it was, from a PDF and from the text box', async ({ page }) => {
  const shown = () => page.evaluate(() => {
    const [paper, picture] = ['.tool .paper', '.tool img'].map((part) => document.querySelector(part).getBoundingClientRect().toJSON());
    return { paper, picture, line: document.querySelector('.tool .go').getAttribute('d') };
  });
  const kept = await shown();
  const own = async () => {
    await expect(page.locator('#read')).toBeVisible();
    await expect(page.locator('.found')).toBeHidden();
    await page.click('text=Back to the sample');
    await sampleIsHere(page);
    await expect(page.locator('#read')).toBeHidden();
    expect(await shown()).toEqual(kept);
  };
  await page.setInputFiles('#file', 'measure/files/doc-rows.pdf');
  await expect(verdict(page)).toHaveText('Your PDF: 3 things to look at');
  await own();
  await write(page);
  await page.locator('#text').press('End');
  await page.keyboard.type(' the Second');
  await own();
  await page.waitForTimeout(300); // The timer of the text box is over by now.
  await sampleIsHere(page);
});

test('the line of a resume written here goes from line to line, also after typing', async ({ page }) => {
  // The build put the same resume below, with the line it had on the maker's computer.
  const [kept] = await lines(page, '.ways .paper');
  const same = async () => {
    const [now] = await lines(page, '.tool .paper');
    expect(now.length).toBe(kept.length);
    now.forEach(([x, y], i) => expect(Math.hypot(x - kept[i][0], y - kept[i][1]), `line ${i + 1}`).toBeLessThan(3));
    const [paper, place] = await Promise.all(['.tool .paper', '.shown'].map((part) => page.locator(part).evaluate((node) => node.getBoundingClientRect().toJSON())));
    expect(Math.abs(paper.width - place.width)).toBeLessThan(1);
    expect(paper.height / paper.width).toBeCloseTo(297 / 210, 2);
  };
  await write(page);
  await expect(same).toPass({ timeout: 5000 }); // Until the letters are there, a line can break in another place.
  await page.fill('#text', (await page.inputValue('#text')).replace('graduated May 2024', 'graduated May 2025'));
  await expect(papers(page).locator('.flow')).toContainText('May 2025');
  await expect(same).toPass({ timeout: 5000 });
});

test('the number of a problem is on the line, where the problem is', async ({ page }) => {
  await page.setInputFiles('#file', SAMPLE);
  await expect(verdict(page)).toHaveText('Your PDF: 5 things to look at');
  await expect(problems(page)).toHaveText([/^1The line jumps/, /^27 lines run/, /^315 characters/, /^No phone/, /^No heading/]);
  // For every number: the line of text it is on the way to, and how far it is from the drawn line.
  const marks = await page.locator('.tool .mark').evaluateAll((all) => all.map((mark) => {
    const [x, y] = mark.getAttribute('transform').match(/[\d.]+/g).map(Number);
    const parts = document.querySelector('.tool .go').getAttribute('d').slice(1).split('L').map((part) => part.match(/\S+ \S+/g).map((point) => point.split(' ').map(Number)));
    const ways = parts.map((part, i) => [...(i ? [parts[i - 1].at(-1)] : []), ...part]).map((points) => {
      const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
      path.setAttribute('d', `M${points.join('L')}`);
      return Math.min(...Array.from({ length: path.getTotalLength() + 1 }, (_, at) => { const point = path.getPointAtLength(at); return Math.hypot(point.x - x, point.y - y); }));
    });
    return [mark.textContent, ways.findIndex((away) => away < 1), x];
  }));
  const texts = (await page.locator('#read').textContent()).split('\n');
  expect(marks.map(([number, line]) => [number, texts[line]])).toEqual([['1', 'My journey'], ['2', 'status-page, a page of checks'], ['3', expect.stringContaining('alex.rivera@')]]);
  // The first two stand in the gap between two columns, not on words.
  expect(marks[0][2]).toBeGreaterThan(255);
  expect(marks[0][2]).toBeLessThan(281);
  expect(marks[1][2]).toBeGreaterThan(486);
  expect(marks[1][2]).toBeLessThan(526);
});

test('the line never runs through a word', async ({ page }) => {
  const files = ['measure/files', 'measure/latex/files'].flatMap((folder) => readdirSync(folder).map((name) => `${folder}/${name}`));
  expect(files.length).toBeGreaterThan(20);
  for (const file of [SAMPLE, ...files]) {
    const crossed = await page.evaluate(async (data) => {
      const [{ loadPdfjs, readPdf }, { wayThrough }] = await Promise.all([import('./pdf.js'), import('./way.js')]);
      const { pages } = await readPdf(await loadPdfjs(), Uint8Array.from(atob(data), (letter) => letter.charCodeAt(0)));
      return pages.flatMap(({ lines, width }) => {
        const points = wayThrough(lines, width).flat();
        return points.slice(1).flatMap(([x, y], i) => {
          const [fromX, fromY] = points[i];
          const steps = Math.ceil(Math.hypot(x - fromX, y - fromY));
          const on = Array.from({ length: steps + 1 }, (_, step) => [fromX + ((x - fromX) * step) / steps, fromY + ((y - fromY) * step) / steps]);
          // From what the letters stand on to the top of the small ones.
          return lines.filter((line) => on.some(([px, py]) => px > Math.min(line.x, line.end) + 1 && px < Math.max(line.x, line.end) - 1 && py > line.y - line.size * 0.5 && py < line.y));
        });
      }).map(({ text }) => text);
    }, readFileSync(file).toString('base64'));
    expect(crossed, file).toEqual([]);
  }
});

test('a second PDF replaces the numbers of the first, each on its own page', async ({ page }) => {
  await page.setInputFiles('#file', SAMPLE);
  await expect(verdict(page)).toHaveText('Your PDF: 5 things to look at');
  await expect(page.locator('.tool .mark')).toHaveCount(3);
  await page.setInputFiles('#file', 'measure/files/doc-rows.pdf');
  await expect(verdict(page)).toHaveText('Your PDF: 3 things to look at');
  await expect(page.locator('.tool .mark')).toHaveText(['1']);
  await expect(page.locator('#problems .number')).toHaveText(['1', '', '']);
});

test('the line draws itself for every new page, and is there at once for people who want no motion', async ({ page }) => {
  const line = () => page.locator('.tool .go').evaluate((path) => {
    const { animationName, animationDuration, strokeDashoffset } = getComputedStyle(path);
    return [animationName, animationDuration, parseFloat(strokeDashoffset)];
  });
  await page.setInputFiles('#file', SAMPLE);
  await expect(verdict(page)).toHaveText('Your PDF: 5 things to look at');
  const [name, time] = await line();
  expect([name, time]).toEqual(['draw', '1.5s']);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  expect(await line()).toEqual(['none', '0s', 0]);
  await expect(page.locator('.tool .mark').first()).toHaveCSS('opacity', '1');
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await write(page);
  await expect(page.locator('.tool .draws')).toHaveCount(1);
  await page.locator('#text').press('End');
  await page.keyboard.type(' Now');
  await expect(page.locator('.tool .draws')).toHaveCount(0); // Not again for every word.
});

test('the main button is on the first screen', async ({ page }) => {
  for (const [width, height] of [[1280, 720], [1366, 768], [390, 844]]) {
    await page.setViewportSize({ width, height });
    await page.goto('/#sample');
    await expect(page.locator('.tool .fill:visible')).toHaveText(/Check my PDF/);
    await expect(page.locator('.tool .fill:visible')).toBeInViewport({ ratio: 1 });
    if (width === 390) continue; // There the page that is written comes first.
    await write(page);
    await expect(page.locator('#save')).toBeInViewport({ ratio: 1 });
  }
});

test('beside a long resume the whole left column can be read', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 440 });
  await write(page);
  await page.fill('#text', '# Alex Rivera\n\n' + '## Work\n\n### Job | Shop\n- Did it\n\n'.repeat(60));
  await expect(papers(page)).not.toHaveCount(1);
  await expect(page.locator('#problems li').last()).not.toBeInViewport();
  await page.mouse.move(1200, 300); // Over the page, because the text box scrolls by itself.
  const { bottom } = await page.locator('.side').evaluate((side) => side.getBoundingClientRect());
  for (const way of [bottom - 440, 700]) {
    await page.mouse.wheel(0, way);
    await expect(page.locator('#problems li').last()).toBeInViewport();
    await expect(page.locator('text=Back to the sample')).toBeInViewport();
  }
});

test('the address keeps the place, also after a PDF', async ({ page }) => {
  await write(page);
  await page.reload();
  await expect(verdict(page)).toHaveText('Reads straight down. Nothing to fix.');
  await page.setInputFiles('#file', SAMPLE);
  await expect(verdict(page)).toHaveText('Your PDF: 5 things to look at');
  expect(new URL(page.url()).hash).toBe('');
  await write(page);
  await page.goBack();
  await sampleIsHere(page);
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
  for (const [content, said] of cases) {
    await page.setInputFiles('#file', pdfFile(Buffer.from(content, 'latin1')));
    await expect(verdict(page)).toHaveText(said);
  }
  await page.setInputFiles('#file', { name: 'photo.jpg', mimeType: 'image/jpeg', buffer: Buffer.concat([Buffer.from([255, 216, 255, 224]), Buffer.alloc(100_000, 77)]) });
  await expect(verdict(page)).toHaveText('This is a picture. Software does not read what is in it.');
  await expect(page.locator('.tool .paper img')).toHaveCount(1);
  await expect(page.locator('#file')).toHaveValue(''); // So the same file can be chosen again.
  await write(page);
  await page.fill('#text', '# Grace Hopper');
  await expect(papers(page).locator('h1')).toHaveText('Grace Hopper');
  await page.setInputFiles('#file', textFile('PK\x03\x04'));
  await expect(verdict(page)).toContainText('This is a Word file');
  await expect(papers(page).locator('h1')).toHaveText('Grace Hopper');
  await write(page, /look at/);
  await expect(page.locator('#text')).toHaveValue('# Grace Hopper');
  await page.evaluate(() => (File.prototype.arrayBuffer = () => Promise.reject(new Error('gone'))));
  await page.setInputFiles('#file', textFile('moved away in the meantime'));
  await expect(verdict(page)).toHaveText('This file could not be opened.');
  await expect.poll(() => page.workers().length, 'readers still running').toBe(0);
});

test('a scanned page behind a page of text is named, and shown', async ({ page }) => {
  await page.setInputFiles('#file', 'tests/files/text-then-scan.pdf');
  await expect(problems(page)).toHaveText(['Page 2 is only a picture. Software does not read what is in it.']);
  // Dark dots: a scan like from a fax needs its own decoder, or the page stays white.
  const dark = await papers(page).locator('canvas').last().evaluate((canvas) => {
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
  for (const margin of [60, 8]) {
    await other.setContent(`<body dir="rtl" lang="ur" style="margin: ${margin}px">${text.map((line) => `<p>${line}</p>`).join('')}`);
    await page.setInputFiles('#file', pdfFile(await other.pdf()));
    await expect(page.locator('#read')).toHaveText(text.join('\n'), { useInnerText: false });
    // The line starts right of the first word, and stays on the paper.
    const width = await page.locator('.tool .paper svg').evaluate((svg) => svg.viewBox.baseVal.width);
    await expect.poll(async () => (await lines(page, '.tool .paper'))[0][0][0]).toBeGreaterThan(width - margin - 1);
    expect((await lines(page, '.tool .paper'))[0][0][0]).toBeLessThan(width);
    await page.click('text=Back to the sample');
  }
  await page.setInputFiles('#file', smallPdf({ draw: 'BT /F1 12 Tf 2 700 Td (Close to the edge) Tj ET' }));
  await expect(page.locator('#read')).toHaveText('Close to the edge');
  expect((await lines(page, '.tool .paper'))[0][0][0]).toBeGreaterThan(0);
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
  await page.setInputFiles('#file', SAMPLE);
  await expect(verdict(page)).toHaveText('Your PDF: 5 things to look at');
});

test('a file opened before the letters have arrived is kept', async ({ page }) => {
  const early = async (file, isThere) => {
    const arrive = await hold(page, /carlito.*woff2?$/);
    await page.goto('/?again#write', { waitUntil: 'commit' });
    await expect(papers(page).locator('h1')).toHaveText('Alex Rivera');
    await page.setInputFiles('#file', file);
    await isThere();
    arrive();
    await page.evaluate(() => Promise.all([document.fonts.load('16px Carlito'), document.fonts.load('bold 16px Carlito')]));
    await page.unrouteAll({ behavior: 'wait' });
    await isThere();
  };
  await early(SAMPLE, async () => {
    await expect(verdict(page)).toHaveText('Your PDF: 5 things to look at');
    await expect(papers(page).locator('canvas')).toHaveCount(1);
  });
  await early(textFile('# Early Bird'), () => expect(papers(page).locator('h1')).toHaveText('Early Bird'));
});

test('the line is drawn again when the letters have arrived', async ({ page }) => {
  const arrive = await hold(page, /carlito.*woff2?$/);
  await page.goto('/?again#write', { waitUntil: 'commit' });
  await expect(papers(page).locator('h1')).toHaveText('Alex Rivera');
  await papers(page).evaluate((paper) => paper.classList.add('before'));
  arrive();
  await expect(page.locator('.tool .before')).toHaveCount(0);
  await expect(papers(page).locator('h1')).toHaveText('Alex Rivera');
});

test('a file chosen before the script has arrived is opened', async ({ page }) => {
  const arrive = await hold(page, '**/app.js');
  await page.reload({ waitUntil: 'commit' });
  await page.setInputFiles('#file', 'measure/files/doc-rows.pdf');
  arrive();
  await expect(verdict(page)).toHaveText('Your PDF: 3 things to look at');
});

test('a reader that does not load leaves the page alone', async ({ page }) => {
  await page.route('**/vendor/pdf.min.mjs', (route) => route.abort());
  await page.setInputFiles('#file', SAMPLE);
  await expect(verdict(page)).toHaveText('The PDF reader did not load. Check your connection and try again.');
  await expect(page.locator('.tool .paper img')).toHaveCount(1);
});

test('a slow PDF does not replace what was opened after it', async ({ page }) => {
  for (const slow of [SAMPLE, pdfFile(readFileSync(SAMPLE).subarray(0, 3000))]) {
    const arrive = await hold(page, '**/vendor/pdf.min.mjs');
    await page.goto('/?again');
    await page.setInputFiles('#file', slow);
    await expect(verdict(page)).toHaveText('Reading the PDF');
    await page.setInputFiles('#file', textFile('# From a file'));
    await expect(papers(page).locator('h1')).toHaveText('From a file');
    const reader = page.waitForEvent('worker');
    arrive();
    await (await reader).waitForEvent('close');
    await expect(papers(page).locator('h1')).toHaveText('From a file');
    await expect(verdict(page)).toContainText('look at');
    await page.unrouteAll({ behavior: 'wait' });
  }
});

test('typing updates the page, and the text is there after a reload', async ({ page }) => {
  await write(page);
  await page.fill('#text', '# Grace Hopper');
  await expect(papers(page).locator('h1')).toHaveText('Grace Hopper');
  await expect(problems(page).first()).toHaveText('No email address found.');
  await page.reload();
  await expect(page.locator('#text')).toHaveValue('# Grace Hopper');
});

test('a PDF opened right after a text file stays', async ({ page }) => {
  await page.setInputFiles('#file', textFile('# From a file'));
  await page.setInputFiles('#file', SAMPLE);
  await expect(verdict(page)).toHaveText('Your PDF: 5 things to look at');
});

test('opening a text file can be undone', async ({ page }) => {
  await page.setInputFiles('#file', textFile('# From a file'));
  await expect(papers(page).locator('h1')).toHaveText('From a file');
  expect(new URL(page.url()).hash).toBe('#write'); // So it is there after a reload.
  await page.locator('#text').press('ControlOrMeta+z');
  await expect(papers(page).locator('h1')).toHaveText('Alex Rivera');
});

test('a file can be dropped anywhere, and dragged text is left alone', async ({ page }) => {
  // The two answers are false when the page keeps the browser from leaving it for the file.
  const drop = (name, content) => page.evaluate(([file, text]) => {
    const facts = document.querySelector('.facts');
    facts.scrollIntoView();
    const dataTransfer = new DataTransfer();
    if (file) dataTransfer.items.add(new File([Uint8Array.from(atob(text), (letter) => letter.charCodeAt(0))], file));
    else dataTransfer.setData('text/plain', atob(text));
    return ['dragover', 'drop'].map((type) => facts.dispatchEvent(new DragEvent(type, { dataTransfer, bubbles: true, cancelable: true })));
  }, [name, Buffer.from(content).toString('base64')]);
  expect(await drop('', '# Dragged')).toEqual([true, true]);
  await sampleIsHere(page);
  for (const [name, content, said] of [
    ['cv.pdf', readFileSync(SAMPLE), 'Your PDF: 5 things to look at'],
    ['cv.docx', 'PK\x03\x04', /^This is a Word file/],
    ['cv.md', '# Dropped', /things to look at$/],
  ]) {
    expect(await drop(name, content)).toEqual([false, false]);
    await expect(verdict(page)).toHaveText(said);
    await expect(verdict(page)).toBeInViewport();
  }
  await expect(papers(page).locator('h1')).toHaveText('Dropped');
});

test('saving: the PDF gets the name of the person, and the text is a file too', async ({ page }) => {
  await page.evaluate(() => {
    window.print = () => {
      dispatchEvent(new Event('beforeprint'));
      window.printedAs = document.title;
      dispatchEvent(new Event('afterprint'));
    };
  });
  const title = await page.title();
  // From the menu of the browser, before anyone has opened the text box.
  expect(await page.evaluate(() => (print(), window.printedAs))).toBe('Alex Rivera - Resume');
  await expect(page.locator('#print h1')).toHaveText('Alex Rivera');
  await write(page);
  await page.fill('#text', '# Grace Hopper');
  await expect(papers(page).locator('h1')).toHaveText('Grace Hopper');
  await page.click('#save');
  expect(await page.evaluate(() => window.printedAs)).toBe('Grace Hopper - Resume');
  expect(await page.title()).toBe(title);
  const file = page.waitForEvent('download');
  await page.click('#download');
  expect((await file).suggestedFilename()).toBe('resume.md');
  expect(readFileSync(await (await file).path(), 'utf8')).toBe(await page.inputValue('#text'));
});

test('beside the text box, a PDF can be checked and the reading line hidden, but not on the sample', async ({ page }) => {
  const line = page.locator('.tool .paper svg');
  await write(page);
  const chooser = page.waitForEvent('filechooser');
  await page.click('text=Check a PDF');
  await chooser;
  await page.uncheck('#line');
  await expect(line).toBeHidden();
  await page.click('text=Back to the sample');
  await expect(line).toBeVisible();
});

test('it works without storage, as in some private windows', async ({ page }) => {
  await page.addInitScript(() => Object.defineProperty(window, 'localStorage', { get() { throw new Error('blocked'); } }));
  await page.reload();
  await write(page);
  await page.fill('#text', '# Grace Hopper');
  await expect(papers(page).locator('h1')).toHaveText('Grace Hopper');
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
  const states = {
    sample: () => {},
    pdf: () => page.setInputFiles('#file', SAMPLE),
    refused: () => page.setInputFiles('#file', pdfFile(Buffer.from('no pdf'))),
    write: async () => { await write(page); await page.click('summary'); },
  };
  for (const [state, open] of Object.entries(states)) {
    await open();
    await expect(page.locator('main')).toHaveAttribute('data-state', state);
    await expect(verdict(page)).not.toHaveText('Reading the PDF');
    await page.waitForTimeout(1700); // The line has arrived and the numbers are there.
    expect((await new AxeBuilder({ page }).analyze()).violations.map(({ id, nodes }) => [id, nodes[0].html])).toEqual([]);
    for (const width of [320, 390, 768, 820, 1024, 1280, 1440, 1920]) {
      await page.setViewportSize({ width, height: 900 });
      // The preview is scaled one frame after the window changes.
      await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth - innerWidth), `${state} at ${width}`).toBeLessThanOrEqual(0);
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
    await expect(page.locator('main')).toBeVisible();
    await page.evaluate(() => document.fonts.ready);
    await page.waitForTimeout(300);
    expect(await page.evaluate(() => window.moved), `at ${width}`).toBeLessThan(0.05);
  }
});
