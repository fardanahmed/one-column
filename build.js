// Copies the site and the two libraries it uses into dist/, and writes the sample into the page.
import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';

rmSync('dist', { recursive: true, force: true });
cpSync('site', 'dist', { recursive: true });
mkdirSync('dist/vendor');
// The legacy build brings what older browsers lack. The other one stops in them.
for (const file of ['pdf.min.mjs', 'pdf.worker.min.mjs']) cpSync(`node_modules/pdfjs-dist/legacy/build/${file}`, `dist/vendor/${file}`);
const decoders = ['jbig2_nowasm_fallback.js', 'openjpeg_nowasm_fallback.js'];
const licenses = ['LICENSE_JBIG2', 'LICENSE_OPENJPEG', 'LICENSE_PDFJS_JBIG2', 'LICENSE_PDFJS_OPENJPEG'];
for (const file of [...decoders, ...licenses]) cpSync(`node_modules/pdfjs-dist/wasm/${file}`, `dist/vendor/${file}`);
cpSync('node_modules/pdfjs-dist/cmaps', 'dist/vendor/cmaps', { recursive: true });
for (const set of ['latin', 'latin-ext']) {
  for (const weight of [400, 700]) {
    const file = `carlito-${set}-${weight}-normal.woff2`;
    cpSync(`node_modules/@fontsource/carlito/files/${file}`, `dist/vendor/${file}`);
  }
}
cpSync('node_modules/pdfjs-dist/LICENSE', 'dist/vendor/LICENSE-pdfjs.txt');
cpSync('node_modules/@fontsource/carlito/LICENSE', 'dist/vendor/LICENSE-carlito.txt');

// What the tool itself said about the two examples. `npm run example` asks it again.
const { sample, written } = JSON.parse(readFileSync('examples/answers.json', 'utf8'));
const escape = (text) => text.replaceAll('&', '&amp;').replaceAll('<', '&lt;');
/** The place beside each line of the text. What stands before it are corners on the way. */
const pointsOf = (line) => / d="M([^"]+)"/.exec(line)[1].split('L').map((part) => part.split(' ').slice(-2).map(Number));

/** A picture of a page with what is drawn on it. A whole page ends shortly after its arrow. */
function paper(picture, line, about, { kind = 'cut', style, sizes = '(max-width: 51.25em) 100vw, 50vw', under = '' } = {}) {
  style ??= `--cut: ${(((Math.max(...pointsOf(line).map(([, y]) => y)) + 64) / 794) * 100).toFixed(1)}%`;
  const files = `srcset="${picture}-794.webp 794w, ${picture}-1588.webp 1588w" sizes="${sizes}"`;
  return `<div class="paper ${kind}" style="${style}"><img src="${picture}-1588.webp" ${files} width="1588" height="2246" ${about} />${under}${line.replace(' class="draws"', '')}</div>`;
}

const lines = sample.text.split('\n');
const points = pointsOf(sample.line);
const has = (text) => { if (!sample.text.includes(text)) throw new Error(`The sample has changed: ${text}`); return text; };
if (lines.length !== points.length) throw new Error('The sample needs one point for every line.');

/** The first screen shows one part of the sample from near: two projects side by side, the second one tinted like its lines in the text. */
const near = lines.indexOf(has('Things I made'));
const [right] = points.at(-1);
const across = has('Runs on top of PostgreSQL and Reads health checks from a file');
function closeUp() {
  const [x, y] = points[near];
  const [left, top, width, height] = [x - 4, y - 24, 794 - x, points.at(-1)[1] + 48 - y];
  const percent = (part) => `${(part * 100).toFixed(1)}%`;
  // One arrow for every row, from the first project into the second. It comes with the line of text that it leads to.
  const rows = lines.flatMap((line, i) => (i < near ? [] : line === across ? [[i - near, points[i][1]]] : points[i][0] === right ? [[i - near, points[i - 1][1]]] : []));
  const arrows = rows.map(([line, at]) => `<path class="hop" data-line="${line}" d="M${right - 14} ${at}H${right + 6}m-6 -5l6 5l-6 5" />`).join('');
  const tint = [(right + 10 - left) / width, (rows[0][1] - 15 - top) / height, (762 - right) / width, (rows.at(-1)[1] - rows[0][1] + 30) / height].map(percent);
  const alt = 'alt="Two projects side by side on a made-up resume. An arrow leads from every line of the first into the line beside it."';
  return paper('two-columns', `<svg viewBox="${/viewBox="([^"]+)"/.exec(sample.line)[1]}" aria-hidden="true">${arrows}</svg>`, `fetchpriority="high" ${alt}`, {
    kind: 'close',
    style: `--x: ${left.toFixed(1)}; --y: ${top.toFixed(1)}; --w: ${width.toFixed(1)}; --h: ${height.toFixed(1)}`,
    sizes: '(max-width: 51.25em) 150vw, 80vw',
    under: `<i style="left: ${tint[0]}; top: ${tint[1]}; width: ${tint[2]}; height: ${tint[3]}"></i>`,
  });
}

/** A line as it came out. What stood in the other column is marked, and an icon is a box, as on a computer that doesn't know it. */
function cameOut(line) {
  const other = points[lines.indexOf(line)][0] === right ? line : 'Reads health checks from a file';
  return escape(line).replace(escape(other), '<mark>$&</mark>').replace(/[\uE000-\uF8FF]/g, '<i class="box"></i>');
}
const jump = points.findIndex(([, y], i) => i && y < points[i - 1][1] - 100);
/** For each problem of the sample, the place in the text that shows it. */
const shows = [
  `${lines.slice(jump - 2, jump).map(cameOut).join('<br />')}<br /><mark>${lines[jump]}</mark>`,
  cameOut(lines.find((line) => line.includes('Reads health'))),
  lines.filter((line) => /alex|^Python/.test(line)).map(cameOut).join('<br />'),
  '', // Nothing came out, so there is nothing to show.
  ['My journey', 'What I know', 'What I use', 'Things I made'].map(has).join(', '),
];
const problems = sample.problems.split('</li>').slice(0, -1);
if (problems.length !== shows.length) throw new Error('The sample has other problems now.');

const parts = {
  verdict: sample.verdict.replace('Your PDF: ', ''),
  // The first sentence is what is wrong, the rest says why it matters.
  problems: problems.map((problem, i) => `${problem.replace(/<\/span>([^.]+\.)(.*)/, '</span><p><b>$1</b>$2</p>').replace('<li>', `<li style="--place: ${i + 1}">`)}${shows[i] && `<p class="shows">${shows[i]}</p>`}</li>`).join(''),
  sample: closeUp(),
  whole: paper('two-columns', sample.line, 'loading="lazy" alt="The whole made-up resume in two columns, with the line software follows through it and the numbers of three findings"'),
  lines: lines.slice(near).map((line) => `<span>${cameOut(line)}</span>`).join(' '),
  last: lines.length - near - 1,
  written: paper('one-column', written.line, 'loading="lazy" alt="The same resume in one column, with a straight line down its left side"'),
  resume: escape(readFileSync('examples/one-column.md', 'utf8')),
};
const page = readFileSync('site/index.html', 'utf8').replace(/\{\{(\w+)\}\}/g, (_, part) => parts[part]);
writeFileSync('dist/index.html', page);
