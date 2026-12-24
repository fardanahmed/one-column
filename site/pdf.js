/** Reads a PDF the way software does: the text pieces in the order they are stored in the file. */
import { checkText } from './resume.js';

const MAX_PAGES = 6;
const SIDE_NOTE = /\b(19|20)\d\d\b|\bpresent\b|[\w-]\.[a-z]{2,}\b/i;

/** Pieces on one height become one line, unless a wide gap shows that they are two columns. */
export function linesOf(items) {
  const lines = [];
  let last;
  for (const item of items) {
    if (!item.text.trim()) continue;
    const sameRow = last && Math.abs(item.y - last.y) < last.size * 0.5;
    const gap = sameRow ? item.x - last.end : 0;
    const line = lines.at(-1);
    if (sameRow && gap > -last.size && gap < last.size * 2.5) {
      line.pieces.at(-1).text += (gap > last.size * 0.15 ? ' ' : '') + item.text;
    } else if (sameRow && gap > 0) line.pieces.push({ text: item.text, x: item.x });
    else lines.push({ y: item.y, size: item.size, pieces: [{ text: item.text, x: item.x }] });
    last = { ...item, end: item.x + item.width };
  }
  // A date or an address on the right belongs to its line. A long text there is another column.
  return lines.flatMap(({ y, size, pieces }) => {
    const split = pieces.length > 1 && pieces.every(({ text }) => text.length >= 20 && !SIDE_NOTE.test(text));
    if (split) return pieces.map(({ text, x }, i) => ({ text, x, y, size, across: i > 0 }));
    return [{ text: pieces.map(({ text }) => text).join('  '), x: pieces[0].x, y, size }];
  });
}

export function problemsOf(pages, count) {
  const text = pages.map((lines) => lines.map((line) => line.text).join('\n')).join('\n');
  if (text.replace(/\s/g, '').length < 40) {
    return { text, problems: ['There is no text in this PDF, only a picture of text. Software reads nothing.'] };
  }
  const problems = checkText(text, count);
  const odd = text.match(/[\uE000-\uF8FF\uFFFD]/g)?.length;
  if (odd) problems.unshift(`${odd} ${odd === 1 ? 'character comes' : 'characters come'} out as nonsense. These are usually icons.`);
  const across = pages.flat().filter((line) => line.across).length;
  if (across) problems.unshift(`${across} ${across === 1 ? 'line runs' : 'lines run'} straight across two columns, so words from both sides get mixed.`);
  const jumps = pages.reduce(
    (sum, lines) => sum + lines.filter((line, i) => i && lines[i - 1].y - line.y > line.size * 2.5).length,
    0,
  );
  if (jumps) {
    problems.unshift(
      `The line jumps back up the page ${jumps === 1 ? 'once' : `${jumps} times`}. That happens with columns and side boxes, and some software then mixes them up.`,
    );
  }
  return { text, problems };
}

export async function readPdf(data) {
  const pdfjs = await import('./vendor/pdf.min.mjs');
  pdfjs.GlobalWorkerOptions.workerSrc = new URL('vendor/pdf.worker.min.mjs', import.meta.url).href;
  const task = pdfjs.getDocument({ data, isEvalSupported: false });
  const pdf = await task.promise;
  const pages = [];
  for (let n = 1; n <= Math.min(pdf.numPages, MAX_PAGES); n++) {
    const page = await pdf.getPage(n);
    const view = page.getViewport({ scale: 794 / page.getViewport({ scale: 1 }).width });
    const { items } = await page.getTextContent();
    const lines = linesOf(
      items
        .filter((item) => item.str)
        .map((item) => {
          const [x, y] = view.convertToViewportPoint(item.transform[4], item.transform[5]);
          const size = Math.hypot(item.transform[2], item.transform[3]) * view.scale;
          return { text: item.str, x, y, size, width: item.width * view.scale };
        }),
    );
    const canvas = document.createElement('canvas');
    const sharp = Math.min(2, devicePixelRatio || 1);
    canvas.width = view.width * sharp;
    canvas.height = view.height * sharp;
    await page.render({ canvas, viewport: view, transform: [sharp, 0, 0, sharp, 0, 0] }).promise;
    pages.push({ canvas, lines, width: view.width, height: view.height });
  }
  const count = pdf.numPages;
  await task.destroy();
  return { pages, count, ...problemsOf(pages.map(({ lines }) => lines), count) };
}
