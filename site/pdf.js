/** Reads a PDF the way software does: the text pieces in the order they are stored in the file. */
import { checkText } from './resume.js';

const MAX_PAGES = 6;
const SIDE_NOTE = /\b(19|20)\d\d\b|\bpresent\b|[\w-]\.[a-z]{2,}\b/i;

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
    else lines.push([{ text: item.text, x: item.x }]);
    last = { ...item, end: item.x + item.width };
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
    parts.at(-1).push({ ...item, text: item.text.replace(/[\uFB50-\uFDFF\uFE70-\uFEFC]+/g, (shapes) => shapes.normalize('NFKC')) });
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
    const end = part.at(-1).x + part.at(-1).width;
    return { text: runs.map(({ way, items }) => textOf(way ? items.toReversed() : items)).join('').trim(), x: pageFromRight ? end : part[0].x };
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
      const line = { y, size, ...(mixed && fromRight && { fromRight }) };
      // A date or an address on the right belongs to its line. A long text there is another column.
      const split = parts.length > 1 && parts.every(({ text }) => text.length >= 20 && !SIDE_NOTE.test(text));
      if (split) return parts.map((part, i) => ({ ...line, ...part, across: i > 0 }));
      return [{ ...line, text: parts.map(({ text }) => text).join('  '), x: parts[0].x }];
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

/** `marks`: what else is on each page. Nothing, a picture, form fields, and how high it is. */
export function problemsOf(pages, count, marks = []) {
  const texts = pages.map((lines) => lines.map((line) => line.text).join('\n'));
  const text = texts.join('\n');
  const bare = texts.map((page) => page.replace(/\s/g, '').length < 40);
  const form = marks.some((mark) => mark.form)
    ? ['What you typed is in form fields, and some software does not read those. Print the form to a new PDF.']
    : [];
  if (bare.every(Boolean) && (form.length || text.replace(/\s/g, '').length < 40 || marks.every((mark) => mark.picture))) {
    if (form.length) return { text, problems: form };
    if (!text.trim() && marks.length === pages.length && marks.every((mark) => mark.empty)) return { text, problems: ['This PDF is empty.'] };
    if (text.trim() && !marks.some((mark) => mark.picture)) return { text, problems: ['There is hardly any text in this PDF. Software reads next to nothing.'] };
    return { text, problems: ['There is no text in this PDF, only a picture of text. Software reads nothing.'] };
  }
  const problems = checkText(text, count);
  if (count > pages.length) problems.push(`Only the first ${pages.length} were read here.`);
  const apart = text.match(/(?<!\S)(?:\p{L} ){4,}\p{L}(?!\S)/u)?.[0];
  if (apart) problems.unshift(`Letters stand apart (“${apart}”), so software reads single letters. Take out the letter spacing.`);
  // Bullets of office programs look like icons to a computer, but nothing is lost with them.
  const odd = text.replace(/^\s*[\uF0B7\uF0A7]/gm, '').match(/[\uE000-\uF8FF\uFFFD\x00-\x08\x0E-\x1F]/g)?.length;
  if (odd) {
    problems.unshift(`${odd} ${odd === 1 ? 'character comes' : 'characters come'} out as nonsense. These are usually icons, or joined letters like fi.`);
  }
  const across = pages.flat().filter((line) => line.across).length;
  if (across) problems.unshift(`${across} ${across === 1 ? 'line runs' : 'lines run'} straight across two columns, so words from both sides get mixed.`);
  const jumps = pages.reduce((sum, lines, n) => {
    // Many programs store the page number and the header before the text. That does no harm.
    const { height } = marks[n] ?? {};
    const body = height ? lines.findIndex(({ y }) => y > height * 0.08 && y < height * 0.92) : 0;
    return sum + lines.filter((line, i) => i > Math.max(0, body) && lines[i - 1].y - line.y > line.size * 2.5).length;
  }, 0);
  if (jumps) {
    problems.unshift(
      `The line jumps back up the page ${jumps === 1 ? 'once' : `${jumps} times`}. That happens with columns and side boxes, and some software then mixes them up.`,
    );
  }
  const scans = pages.flatMap((_, n) => (bare[n] && marks[n]?.picture ? [n + 1] : []));
  if (scans.length === 1) problems.unshift(`Page ${scans[0]} is only a picture. Software does not read what is in it.`);
  else if (scans.length) problems.unshift(`Pages ${scans.slice(0, -1).join(', ')} and ${scans.at(-1)} are only pictures. Software does not read what is in them.`);
  return { text, problems: [...form, ...problems] };
}

const vendor = new URL('vendor/', import.meta.url).href;
export const loadPdfjs = () => import('./vendor/pdf.min.mjs');

export async function readPdf(pdfjs, data) {
  pdfjs.GlobalWorkerOptions.workerSrc = `${vendor}pdf.worker.min.mjs`;
  // Fax and JPEG 2000 scans need a decoder, and old Asian fonts a table. They are loaded only for such a file.
  // The decoders are the ones without WebAssembly, which the rules of this page do not allow.
  const task = pdfjs.getDocument({ data, isEvalSupported: false, useWasm: false, wasmUrl: vendor, cMapUrl: `${vendor}cmaps/` });
  try {
    const pdf = await task.promise;
    const pictures = Object.entries(pdfjs.OPS).filter(([name]) => /^paint.*Image/.test(name)).map(([, op]) => op);
    const drawing = [...pictures, pdfjs.OPS.constructPath, pdfjs.OPS.showText, pdfjs.OPS.shadingFill];
    const pages = [];
    const marks = [];
    for (let n = 1; n <= Math.min(pdf.numPages, MAX_PAGES); n++) {
      const page = await pdf.getPage(n);
      const view = page.getViewport({ scale: 794 / page.getViewport({ scale: 1 }).width });
      // Joined letters are taken apart after PDF.js has turned the text round. Before that, their letters would swap.
      const { items } = await page.getTextContent({ disableNormalization: true });
      const { fnArray, argsArray } = await page.getOperatorList();
      const glyphs = argsArray.flatMap((args, i) => (fnArray[i] === pdfjs.OPS.showText ? args[0].flatMap((shape) => shape?.unicode ?? []) : []));
      const texts = keepJoined(items.map((item) => item.str), glyphs);
      const lines = linesOf(
        items
          .map((item, i) => {
            const [x, y] = view.convertToViewportPoint(item.transform[4], item.transform[5]);
            const size = Math.hypot(item.transform[2], item.transform[3]) * view.scale;
            return { text: pdfjs.normalizeUnicode(texts[i]), x, y, size, width: item.width * view.scale };
          }),
      );
      const canvas = document.createElement('canvas');
      // A browser gives up on a canvas that is too big, and a phone does so first.
      const sharp = Math.min(2, devicePixelRatio || 1, Math.sqrt(16e6 / (view.width * view.height)));
      canvas.width = view.width * sharp;
      canvas.height = view.height * sharp;
      await page.render({ canvas, viewport: view, transform: [sharp, 0, 0, sharp, 0, 0] }).promise;
      pages.push({ canvas, lines, width: view.width, height: view.height });
      const fields = await page.getAnnotations();
      marks.push({
        picture: fnArray.some((op) => pictures.includes(op)),
        empty: !fnArray.some((op) => drawing.includes(op)),
        form: fields.some(({ fieldType, fieldValue }) => fieldType === 'Tx' && fieldValue),
        height: view.height,
      });
    }
    const count = pdf.numPages;
    return { pages, count, ...problemsOf(pages.map(({ lines }) => lines), count, marks) };
  } finally {
    // Also after a damaged file, or its worker runs until the page is closed.
    await task.destroy();
  }
}
