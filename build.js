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

/** The paper ends shortly after its arrow. */
function paper(picture, line, about, sizes = '(max-width: 51.25em) 100vw, 50vw') {
  const lowest = Math.max(...pointsOf(line).map(([, y]) => y));
  const cut = (((lowest + 64) / 794) * 100).toFixed(1);
  const files = `srcset="${picture}-794.webp 794w, ${picture}-1588.webp 1588w" sizes="${sizes}"`;
  return `<div class="paper cut" style="--cut: ${cut}%"><img src="${picture}-1588.webp" ${files} width="1588" height="2246" ${about} />${line.replace(' class="draws"', '')}</div>`;
}

const lines = sample.text.split('\n');
const points = pointsOf(sample.line);
const has = (text) => { if (!sample.text.includes(text)) throw new Error(`The sample has changed: ${text}`); return text; };
if (lines.length !== points.length) throw new Error('The sample needs one point for every line.');

/** The first screen shows one part of the sample from near: the two projects side by side, the second one tinted like its lines in the text. */
const near = lines.indexOf(has('Things I made'));
function closeUp() {
  const [[x, y], [right]] = [points[near], points.at(-1)];
  const [left, top, width, height] = [x - 19, y - 24, 809 - x, points.at(-1)[1] + 51 - y];
  const rows = points.slice(near).filter(([at]) => at === right).map(([, at]) => at);
  const parts = [(right + 6 - left) / width, (rows[0] - 24 - top) / height, (766 - right) / width, (rows.at(-1) - rows[0] + 34) / height].map((part) => `${(part * 100).toFixed(1)}%`);
  const line = sample.line
    .replace(/ d="M[^"]+"/, ` d="M${points[near].join(' ')}L${/ d="M([^"]+)"/.exec(sample.line)[1].split('L').slice(near + 1).join('L')}"`)
    .replace(/cx="[^"]+" cy="[^"]+"/, `cx="${x}" cy="${y}"`)
    .replace(/<g class="mark".*<\/g>/, '')
    .replace('M-2 -10L17 0L-2 10Z', 'M-3 -7L10 0L-3 7Z'); // From near, a smaller tip is enough, and it stays off the words.
  const place = `--x: ${left.toFixed(1)}; --y: ${top.toFixed(1)}; --w: ${width.toFixed(1)}; --h: ${height.toFixed(1)}`;
  const picture = paper('two-columns', line, 'fetchpriority="high" alt="Two projects side by side on a made-up resume, with the line software follows from one to the other and back"', '(max-width: 51.25em) 150vw, 60vw');
  return picture.replace(/class="paper cut" style="[^"]*"/, `class="paper close" style="${place}"`).replace('/><svg', `/><i style="left: ${parts[0]}; top: ${parts[1]}; width: ${parts[2]}; height: ${parts[3]}"></i><svg`);
}

/** A line as it came out. What stood in the other column is marked, and an icon is a box, as on a computer that doesn't know it. */
function cameOut(line) {
  const other = points[lines.indexOf(line)][0] > 400 ? line : has('Reads health checks from a file');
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
  problems: problems.map((problem, i) => `${problem.replace(/<\/span>([^.]+\.)(.*)/, '</span><p><b>$1</b>$2</p>')}${shows[i] && `<p class="shows">${shows[i]}</p>`}</li>`).join(''),
  sample: closeUp(),
  whole: paper('two-columns', sample.line, 'loading="lazy" alt="The whole made-up resume in two columns, with the line software follows through it and the numbers of three findings"'),
  lines: lines.slice(near).map((line) => `<span>${cameOut(line)}</span>`).join(''),
  written: paper('one-column', written.line, 'loading="lazy" alt="The same resume in one column, with a straight line down its left side"'),
  resume: escape(readFileSync('examples/one-column.md', 'utf8')),
};
const page = readFileSync('site/index.html', 'utf8').replace(/\{\{(\w+)\}\}/g, (_, part) => parts[part]);
writeFileSync('dist/index.html', page);
