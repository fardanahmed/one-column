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
const pointsOf = (line) => / d="M([^"]+)"/.exec(line)[1].split('L').map((point) => point.split(' ').map(Number));

/** The paper ends shortly after its arrow. */
function paper(picture, line, about) {
  const lowest = Math.max(...pointsOf(line).map(([, y]) => y));
  const cut = (((lowest + 64) / 794) * 100).toFixed(1);
  const sizes = `srcset="${picture}-794.webp 794w, ${picture}-1588.webp 1588w" sizes="(max-width: 51.25em) 100vw, 60vw"`;
  return `<div class="paper cut" style="--cut: ${cut}%"><img src="${picture}-1588.webp" ${sizes} width="1588" height="2246" ${about} />${line}</div>`;
}

/** The ten lines where two projects stood side by side, with the way the reading line takes through them. */
function mixedLines({ text, line }) {
  const lines = text.split('\n');
  const first = lines.indexOf('Things I made') + 1;
  const points = pointsOf(line);
  if (!first || lines.length !== points.length) throw new Error('The sample has changed. Look at examples/answers.json.');
  const right = lines.map((_, i) => points[i][0] > 400).slice(first, first + 10);
  const way = right.map((isRight, i) => `${isRight ? 34 : 8} ${i * 44 + 22}`).join('L');
  const spans = right.map((isRight, i) => `<span${isRight ? ' class="right"' : ''}>${escape(lines[first + i])}</span>`);
  return `<svg viewBox="0 0 44 440" aria-hidden="true"><path class="go" d="M${way}" /></svg>${spans.join('')}`;
}

const parts = {
  verdict: sample.verdict.replace('Your PDF', 'A bad one'),
  problems: sample.problems,
  sample: paper('two-columns', sample.line, 'fetchpriority="high" alt="A made-up resume in two columns, with the line software follows through it"'),
  lines: mixedLines(sample),
  written: paper(
    'one-column',
    written.line.replace(' class="draws"', ''),
    'loading="lazy" alt="The same resume in one column, with a straight line down its left side"',
  ),
  resume: escape(readFileSync('examples/one-column.md', 'utf8')),
};
const page = readFileSync('site/index.html', 'utf8').replace(/\{\{(\w+)\}\}/g, (_, part) => parts[part]);
writeFileSync('dist/index.html', page);
