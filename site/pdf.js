/** Reads a PDF the way software does: the text pieces in the order they are stored in the file. */
import { checkText, missingIn } from './resume.js';

const MAX_PAGES = 6;
const PAGE_WIDTH = 794; // A4 in CSS pixels.
const SIDE_NOTE = /\b(19|20)\d\d\b|\bpresent\b|[\w-]\.[a-z]{2,}\b/i;

// Fonts with icons instead of letters. A word in one of them is the name of an icon, and nobody sees it on the page.
const ICON_FONT = /font[-_ ]?awesome|material[-_ ]?(icons|symbols)|remixicon|icons(?![a-z])/i;
export const isIconName = (text, font = '') => ICON_FONT.test(font) && /\p{L}{3}/u.test(text);

const RIGHT_TO_LEFT = /[\p{Script=Arabic}\p{Script=Hebrew}]/gu;
const LEFT_TO_RIGHT = /[\p{Script=Latin}\p{Nd}]/gu;
const amount = (text, kind) => text.match(kind)?.length ?? 0;
const textOf = (items) => items.map(({ text }) => text).join('');

/** Pieces that follow each other in the file on one height. */
function rowsOf(items) {
  const rows = [];
  for (const item of items) {
    if (!item.text.trim()) continue;
    const last = rows.at(-1)?.at(-1);
    if (last && Math.abs(item.y - last.y) < last.size * 0.5) rows.at(-1).push(item);
    else rows.push([item]);
  }
  return rows;
}

/** Pieces with a normal gap become one text. A wide gap starts the next one: a date on the right, or another column. */
function pieces(row) {
  const lines = [];
  let last;
  for (const item of row) {
    const gap = last ? item.x - last.end : -Infinity;
    const line = lines.at(-1);
    if (last && gap > -last.size && gap < last.size * 2.5) {
      line.at(-1).text += (gap > last.size * 0.15 ? ' ' : '') + item.text;
    } else if (gap > 0) line.push({ text: item.text, x: item.x });
    else lines.push([{ text: item.text, x: item.x, y: item.y, size: item.size }]); // Small words can stand close under big ones.
    last = { ...item, end: item.x + item.width };
    lines.at(-1).at(-1).end = last.end;
  }
  return lines;
}

/**
 * A row with Urdu, Arabic or Hebrew in it. Some programs store it word by word from the right, some letter by letter
 * from the left. So it is read by position: words in the direction of the page, numbers and names the other way round.
 */
function piecesFromRight(row, pageFromRight) {
  const sorted = row.toSorted((a, b) => a.x - b.x);
  const parts = [];
  sorted.forEach((item, i) => {
    const last = sorted[i - 1];
    const gap = last ? item.x - last.x - last.width : Infinity;
    if (gap > item.size * 2.5) parts.push([]);
    else if (gap > item.size * 0.15) parts.at(-1).push({ text: ' ' });
    // The shapes that letters take inside a word become the letters themselves.
    const text = item.text.replace(/[\uFB50-\uFDFF\uFE70-\uFEFC]+/g, (shapes) => shapes.normalize('NFKC'));
    parts.at(-1).push({ ...item, text });
  });
  const found = parts.map((part) => {
    const ways = part.map(({ text }) => (amount(text, RIGHT_TO_LEFT) ? true : amount(text, LEFT_TO_RIGHT) ? false : undefined));
    const runs = [];
    part.forEach((item, i) => {
      // A space or a comma goes with its neighbours, or with the page when they differ.
      const before = ways.slice(0, i).findLast((way) => way !== undefined);
      const after = ways.slice(i).find((way) => way !== undefined);
      const way = ways[i] ?? (before === after ? before : undefined) ?? pageFromRight;
      if (runs.at(-1)?.way === way) runs.at(-1).items.push(item);
      else runs.push({ way, items: [item] });
    });
    if (pageFromRight) runs.reverse();
    const text = runs.map(({ way, items }) => textOf(way ? items.toReversed() : items)).join('');
    const edges = [part[0].x, part.at(-1).x + part.at(-1).width];
    const [x, end] = pageFromRight ? edges.reverse() : edges;
    return { text: text.trim(), x, end };
  });
  return [pageFromRight ? found.reverse() : found];
}

export function linesOf(items) {
  const all = textOf(items);
  const fromRight = amount(all, RIGHT_TO_LEFT) > amount(all, LEFT_TO_RIGHT);
  return rowsOf(items).flatMap((row) => {
    const { y, size } = row[0];
    const mixed = amount(textOf(row), RIGHT_TO_LEFT);
    return (mixed ? piecesFromRight(row, fromRight) : pieces(row)).flatMap((parts) => {
      const line = { y, size, fromRight: mixed > 0 && fromRight };
      const iconsFrom = (x, end) => {
        const icons = row.filter((item) => item.icon && item.x > Math.min(x, end) - 1 && item.x < Math.max(x, end));
        return icons.length ? { icons: icons.map(({ text }) => text.trim()) } : {};
      };
      // A date or an address on the right belongs to its line. A long text there is another column.
      const split = parts.length > 1 && parts.every(({ text }) => text.length >= 20 && !SIDE_NOTE.test(text));
      if (split) return parts.map((part, i) => ({ ...line, ...part, across: i > 0, ...iconsFrom(part.x, part.end) }));
      return [{ ...line, ...parts[0], text: parts.map(({ text }) => text).join('  '), end: parts.at(-1).end, ...iconsFrom(parts[0].x, parts.at(-1).end) }];
    });
  });
}

/**
 * PDF.js turns Arabic text round letter by letter, and swaps the letters of a joined shape such as لا with that.
 * `glyphs` are the shapes on the page in the order of the file, each with its letters. They show where that happened.
 */
export function keepJoined(texts, glyphs) {
  const bare = (text) => text.replace(/[\s<>]/g, '');
  const letters = (text) => [...bare(text)].sort().join('');
  const queue = glyphs.map(bare).filter(Boolean);
  let lost = false;
  return texts.map((text) => {
    const own = [];
    for (let left = bare(text).length; left > 0 && queue.length; left -= own.at(-1).length) own.push(queue.shift());
    // Out of step with the page: from here on the text stays as it is.
    lost ||= letters(own.join('')) !== letters(text);
    if (lost || !own.some((glyph) => glyph.length > 1 && amount(glyph, RIGHT_TO_LEFT))) return text;
    let end = text.length;
    let fixed = '';
    for (const glyph of own) {
      for (; /\s/.test(text[end - 1]); end--) fixed = text[end - 1] + fixed;
      if (text.slice(end - glyph.length, end) !== [...glyph].reverse().join('')) return text;
      fixed = glyph + fixed;
      end -= glyph.length;
    }
    return text.slice(0, end) + fixed;
  });
}

const amountOfText = (text) => text.replace(/\s/g, '').length;
const LITTLE = 40; // Characters. An app that scans leaves about that much on a page.

function whyNoText(text, pages) {
  if (pages.every(({ empty }) => empty)) return 'This PDF is empty.';
  if (text.trim() && !pages.some(({ picture }) => picture)) return 'There is hardly any text in this PDF. Software reads next to nothing.';
  return 'There is no text in this PDF, only a picture of text. Software reads nothing.';
}

/** Pairs of lines, by number: the line `test` finds and the one before it. */
const pairs = (lines, test) => lines.flatMap((line, i) => (test(line, i) ? [[i - 1, i]] : []));

/** Where the text goes back up the page. */
function jumpsOn({ lines, height }) {
  // Many programs store the page number and the header before the text. That does no harm.
  const body = Math.max(0, lines.findIndex(({ y }) => y > height * 0.08 && y < height * 0.92));
  return pairs(lines, (line, i) => i > body && lines[i - 1].y - line.y > line.size * 2.5);
}

// Bullets of office programs look like icons to a computer, but nothing is lost with them.
const oddIn = ({ text }) => text.replace(/^\s*[\uF0B7\uF0A7]/, '').match(/[\uE000-\uF8FF\uFFFD\x00-\x08\x0E-\x1F]/g)?.length ?? 0;
const iconsIn = ({ text, icons = [] }) => icons.filter((name) => text.includes(name));
/** Takes out the word that stands alone, not the same letters in an address before it. */
const withoutIcons = (line) =>
  iconsIn(line).reduce((text, name) => {
    const alone = ` ${text} `.indexOf(` ${name} `);
    return alone < 0 ? text.replace(name, '') : text.slice(0, alone) + text.slice(alone + name.length);
  }, line.text);
const apartIn = ({ text }) => text.match(/(?<!\S)(?:\p{L} ){4,}\p{L}(?!\S)/u)?.[0];

/**
 * `pages` as readPage returns them, `count` is how many the file has. A problem that sits somewhere has a number,
 * and says on which page and at which lines: between two of them, or at the start of one.
 */
export function problemsOf(pages, count) {
  const texts = pages.map(({ lines }) => lines.map((line) => line.text).join('\n'));
  const text = texts.join('\n');
  const bare = texts.map((page) => amountOfText(page) < LITTLE);
  const form = pages.some((page) => page.form);
  const problems = [];
  const add = (sentence, place) => problems.push({ text: sentence, ...place });

  if (form) add('What you typed is in form fields, and some software does not read those. Print the form to a new PDF.');
  if (bare.every(Boolean) && (form || amountOfText(text) < LITTLE || pages.every(({ picture }) => picture))) {
    if (!form) add(whyNoText(text, pages));
    return { text, problems };
  }

  let number = 0;
  const addAt = (sentence, [{ page, lines }]) => add(sentence, { number: ++number, page, lines });
  const placesOf = (linesOn) => pages.flatMap((page, n) => linesOn(page).map((lines) => ({ page: n, lines })));
  const single = (test) => ({ lines }) => lines.flatMap((line, i) => (test(line) ? [[i]] : []));

  const scans = pages.flatMap(({ picture }, n) => (bare[n] && picture ? [n + 1] : []));
  if (scans.length === 1) add(`Page ${scans[0]} is only a picture. Software does not read what is in it.`);
  else if (scans.length) {
    add(`Pages ${scans.slice(0, -1).join(', ')} and ${scans.at(-1)} are only pictures. Software does not read what is in them.`);
  }
  const jumps = placesOf(jumpsOn);
  if (jumps.length) {
    const often = jumps.length === 1 ? 'once' : `${jumps.length} times`;
    addAt(`The line jumps back up the page ${often}. That happens with columns and side boxes, and some software then mixes them up.`, jumps);
  }
  const across = placesOf(({ lines }) => pairs(lines, (line) => line.across));
  if (across.length) {
    const run = across.length === 1 ? 'line runs' : 'lines run';
    addAt(`${across.length} ${run} straight across two columns, so words from both sides get mixed.`, across);
  }
  const odd = pages.flatMap(({ lines }) => lines).reduce((sum, line) => sum + oddIn(line), 0);
  if (odd) {
    const come = odd === 1 ? 'character comes' : 'characters come';
    addAt(`${odd} ${come} out as nonsense. These are usually icons, or joined letters like fi.`, placesOf(single(oddIn)));
  }
  // Without the names of icons, so that nobody hears of a missing heading that everybody can see.
  const seen = pages.flatMap(({ lines }) => lines.map(withoutIcons)).join('\n');
  const named = pages.flatMap(({ lines }) => lines).filter((line) => iconsIn(line).length);
  if (named.length) {
    const names = named.flatMap(iconsIn);
    const hidden = missingIn(text).filter((heading) => !missingIn(seen).includes(heading));
    // Shown at a heading that gets lost, if there is one.
    const shown = named.find((line) => hidden.length && !missingIn(withoutIcons(line)).includes(hidden[0])) ?? named[0];
    const what = names.length === 1 ? 'one icon as a word:' : `${names.length} icons as words, for example`;
    const headings = `heading${hidden.length > 1 ? 's' : ''} ${new Intl.ListFormat('en-GB').format(hidden)}`;
    // The icon with its heading, not the date at the end of that line.
    const [first, second] = shown.text.split('  ');
    const read = hidden.length ? `“${names.includes(first) ? `${first} ${second}` : first}”, and may then miss the ${headings}` : `“${names[0]}”`;
    addAt(`Software reads ${what} ${read}. Take ${names.length === 1 ? 'it' : 'them'} out.`, placesOf(single((line) => line === shown)));
  }
  const [apart] = placesOf(single(apartIn));
  if (apart) {
    const letters = apartIn(pages[apart.page].lines[apart.lines[0]]);
    addAt(`Letters stand apart (“${letters}”), so software reads single letters. Take out the letter spacing.`, [apart]);
  }
  for (const sentence of checkText(seen, count)) add(sentence);
  if (count > pages.length) add(`Only the first ${pages.length} were read here.`);
  return { text, problems };
}

const vendor = new URL('vendor/', import.meta.url).href;
export const loadPdfjs = () => import('./vendor/pdf.min.mjs');

export async function readPdf(pdfjs, data) {
  pdfjs.GlobalWorkerOptions.workerSrc = `${vendor}pdf.worker.min.mjs`;
  // Fax and JPEG 2000 scans need a decoder, and old Asian fonts a table. They are loaded only for such a file.
  // The decoders are the ones without WebAssembly, which the rules of this page do not allow.
  // The extra properties hold the real names of the fonts.
  const task = pdfjs.getDocument({ data, fontExtraProperties: true, isEvalSupported: false, useWasm: false, wasmUrl: vendor, cMapUrl: `${vendor}cmaps/` });
  try {
    const pdf = await task.promise;
    const count = pdf.numPages;
    const pages = [];
    for (let n = 1; n <= Math.min(count, MAX_PAGES); n++) pages.push(await readPage(pdfjs, await pdf.getPage(n)));
    return { pages, count, ...problemsOf(pages, count) };
  } finally {
    // Also after a damaged file, or its worker runs until the page is closed.
    await task.destroy();
  }
}

/** The lines and the picture of a page, how big it is, and what else is on it. */
async function readPage(pdfjs, page) {
  const { OPS } = pdfjs;
  const view = page.getViewport({ scale: PAGE_WIDTH / page.getViewport({ scale: 1 }).width });
  // Joined letters are taken apart after PDF.js has turned the text round. Before that, their letters would swap.
  const { items } = await page.getTextContent({ disableNormalization: true });
  const { fnArray, argsArray } = await page.getOperatorList();
  const shown = argsArray.filter((_, i) => fnArray[i] === OPS.showText).flatMap(([shapes]) => shapes);
  const texts = keepJoined(items.map(({ str }) => str), shown.flatMap((shape) => shape?.unicode ?? []));
  const lines = linesOf(
    items.map(({ transform, width, fontName }, i) => {
      const [x, y] = view.convertToViewportPoint(transform[4], transform[5]);
      const size = Math.hypot(transform[2], transform[3]) * view.scale;
      const font = page.commonObjs.has(fontName) ? page.commonObjs.get(fontName).name : '';
      return { text: pdfjs.normalizeUnicode(texts[i]), x, y, size, width: width * view.scale, icon: isIconName(texts[i], font) };
    }),
  );
  const canvas = await draw(page, view);
  const fields = await page.getAnnotations();
  const pictures = Object.keys(OPS).filter((name) => /^paint.*Image/.test(name)).map((name) => OPS[name]);
  const drawing = [...pictures, OPS.constructPath, OPS.showText, OPS.shadingFill];
  return {
    lines,
    canvas,
    width: view.width,
    height: view.height,
    picture: fnArray.some((op) => pictures.includes(op)),
    empty: !fnArray.some((op) => drawing.includes(op)),
    form: fields.some(({ fieldType, fieldValue }) => fieldType === 'Tx' && fieldValue),
  };
}

async function draw(page, view) {
  const canvas = document.createElement('canvas');
  // A browser gives up on a canvas that is too big, and a phone does so first.
  const sharp = Math.min(2, devicePixelRatio || 1, Math.sqrt(16e6 / (view.width * view.height)));
  canvas.width = view.width * sharp;
  canvas.height = view.height * sharp;
  await page.render({ canvas, viewport: view, transform: [sharp, 0, 0, sharp, 0, 0] }).promise;
  return canvas;
}
