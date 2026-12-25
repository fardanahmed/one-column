import { contentOf } from './file.js';
import { check, parse, render } from './resume.js';
import { placeOn, wayThrough } from './way.js';

const $ = (id) => document.getElementById(id);
const KEY = 'one-column';
const PAGE = 210; // mm, and the step from one text column to the next: 178 wide, 32 between.
const TITLE = document.title;
const main = $('sample');
const pages = $('pages');
const box = $('text');
// The sample stands here from the start, as the build wrote it.
const sample = pages.innerHTML;
let name = '';
let opened = 0;
let typing; // The timer that draws the page again a moment after the last key.

const store = {
  read: () => { try { return localStorage.getItem(KEY); } catch { return null; } },
  write: (text) => { try { localStorage.setItem(KEY, text); } catch { /* Private window: it still works, it is just not kept. */ } },
};

/** Every change starts here, so that neither a slow file nor a late timer can replace what came after it. */
function turnTo(state) {
  clearTimeout(typing);
  main.dataset.state = state;
  return ++opened;
}

/** Without a new entry in the history, and without the event that following a link brings. */
const setAddress = (hash) => history.replaceState(null, '', hash || location.pathname + location.search);

function say(verdict, problems = []) {
  $('verdict').textContent = verdict;
  $('problems').replaceChildren(
    ...problems.map(({ text, number = '' }) => {
      const item = document.createElement('li');
      item.append(Object.assign(document.createElement('span'), { className: 'number', textContent: number }), text);
      return item;
    }),
  );
}

const answer = (count, inOrder) => (count ? `${count} ${count === 1 ? 'thing' : 'things'} to look at` : inOrder);

/** The text of what was opened or written here. Without one, the sample explains itself. */
function showText(text) {
  $('read').textContent = text ?? '';
  main.classList.toggle('own', text !== undefined);
}

/** One stroke past the start of every line, in reading order. Each L begins the way to the next line, and may have corners. */
function drawLine(paper, lines, width, height, { problems = [], draws = true } = {}) {
  if (!lines.length) return;
  const at = ([x, y]) => `${x.toFixed(1)} ${y.toFixed(1)}`;
  const way = wayThrough(lines, width);
  const [from, to] = way.flat().slice(-2);
  const turn = to && (Math.atan2(to[1] - from[1], to[0] - from[0]) * 180) / Math.PI;
  const [cx, cy] = at(way[0][0]).split(' ');
  paper.insertAdjacentHTML(
    'beforeend',
    `<svg${draws ? ' class="draws"' : ''} viewBox="0 0 ${width} ${height}" aria-hidden="true">` +
      `<path class="go" pathLength="1" d="M${way.map((corners) => corners.map(at).join(' ')).join('L')}" /><circle class="dot" cx="${cx}" cy="${cy}" r="8" />` +
      (to ? `<path class="tip" d="M-2 -10L17 0L-2 10Z" transform="translate(${at(to)}) rotate(${turn.toFixed(1)})" />` : '') +
      problems.map(({ number, lines: on }) => `<g class="mark" transform="translate(${at(placeOn(way, lines, on))})"><circle r="13" /><text>${number}</text></g>`).join('') +
      '</svg>',
  );
}

function newPaper(label, kind = '') {
  const paper = document.createElement('div');
  paper.className = `paper ${kind}`;
  paper.setAttribute('role', 'img');
  paper.setAttribute('aria-label', label);
  return paper;
}

function showSample() {
  turnTo('sample');
  pages.innerHTML = sample;
  say('');
  showText();
  fit();
  readAlong();
}

const calm = matchMedia('(prefers-reduced-motion: reduce)');
let along = [];
let stops = []; // For every line, the part of the run after which the arrow is there: 0 for the first, 1 for the last.
/** The arrow runs along the line of the sample, and beside it the text comes out line by line. The slider holds both. */
function readAlong() {
  for (const animation of along) animation.cancel();
  const [path, tip] = ['.go', '.tip'].map((part) => pages.querySelector(part));
  const way = path.getAttribute('d').slice(1).split('L').map((part) => part.match(/\S+ \S+/g).map((point) => point.split(' ').map(Number)));
  const points = way.flat();
  const steps = points.slice(1).map(([x, y], i) => {
    const [dx, dy] = [x - points[i][0], y - points[i][1]];
    return { length: Math.hypot(dx, dy), turn: Math.atan2(dy, dx) };
  });
  const sum = (key, end) => steps.slice(0, end).reduce((all, step) => all + step[key], 0);
  const last = way.map((_, i) => way.slice(0, i + 1).flat().length - 1); // The number of the point beside each line.
  last.slice(1).forEach((end, i) => {
    const part = steps.slice(last[i], end);
    // Slower where it crosses from column to column: that is what to see.
    for (const step of part) step.time = ((part.length > 1 ? 240 : 65) * step.length) / part.reduce((all, { length }) => all + length, 0);
  });
  stops = last.map((i) => sum('time', i) / sum('time'));
  const frames = { line: [], tip: [] };
  points.forEach(([x, y], i) => {
    const offset = sum('time', i) / sum('time');
    frames.line.push({ offset, strokeDashoffset: 1 - sum('length', i) / sum('length') });
    for (const step of [steps[i - 1], steps[i]]) if (step) frames.tip.push({ offset, transform: `translate(${x}px, ${y}px) rotate(${step.turn}rad)` });
  });
  const options = { duration: sum('time'), delay: 400, fill: 'both' };
  along = [
    path.animate(frames.line, options),
    tip.animate(frames.tip, options),
    $('got').animate(textFrames(), options),
    ...[...pages.querySelectorAll('.mark')].map((mark) => mark.animate([{ opacity: 0 }, { opacity: 0, offset: 0.98 }, { opacity: 1 }], options)),
  ];
  main.classList.add('reads');
  if (calm.matches) for (const animation of along) animation.finish();
  requestAnimationFrame(moveSlider);
}

/** Where the text stands when the arrow is at each line. In another width its lines break in other places. */
function textFrames() {
  const { bottom, height } = $('got').getBoundingClientRect();
  return [...$('got').children].map((line, i) => ({ offset: stops[i], translate: `0 ${((bottom - line.getBoundingClientRect().bottom) / height) * 100}%` }));
}
new ResizeObserver(() => along[2]?.effect.setKeyframes(textFrames())).observe($('got'));

const progress = () => along[0].effect.getComputedTiming().progress;
const lineNow = () => stops.findLastIndex((stop) => stop <= progress() + 1e-6);

/** The slider goes along with the run. To people who listen to the page it says the line, not a number up to 1000. */
function moveSlider() {
  const line = lineNow();
  $('along').value = progress() * 1000;
  $('along').setAttribute('aria-valuetext', `Line ${line + 1} of ${stops.length}: ${$('got').children[line].textContent.trim()}`);
  if (along[0].playState === 'running') requestAnimationFrame(moveSlider);
}

function holdAt(part) {
  for (const animation of along) {
    const { delay, duration } = animation.effect.getTiming();
    animation.pause();
    animation.currentTime = delay + part * duration;
  }
  moveSlider();
}

$('along').oninput = ({ target }) => holdAt(target.value / 1000);
// An arrow key goes one line on or back. By itself it would go a thousandth, too little to see.
// Home is here because it changes nothing in a slider at 0, so the run would go on.
$('along').onkeydown = (event) => {
  const now = lineNow();
  const line = { ArrowRight: now + 1, ArrowUp: now + 1, ArrowLeft: now - 1, ArrowDown: now - 1, Home: 0 }[event.key];
  if (line === undefined || event.altKey || event.ctrlKey || event.metaKey) return;
  event.preventDefault();
  holdAt(stops[line] ?? progress());
};

/** What is written here, also for the printer, which may be asked at any time. */
function readBox() {
  const resume = parse(box.value);
  const html = render(resume);
  name = resume.name;
  $('print').innerHTML = html;
  return { resume, html };
}

let letters;
async function showWriter() {
  const turn = turnTo('write');
  showMine({ draws: true });
  letters ??= Promise.allSettled([document.fonts.load('16px Carlito'), document.fonts.load('bold 16px Carlito')]);
  await letters; // Without them the page still works, in another font.
  if (turn === opened) showMine({ draws: true });
}

/** The browser breaks the text into columns by the same rules it uses for printed pages. */
function showMine({ draws }) {
  const { resume, html } = readBox();
  const first = newPaper('', 'mine');
  const flow = document.createElement('div');
  flow.className = 'flow sheet';
  flow.inert = true;
  flow.innerHTML = html;
  first.append(flow);
  pages.style.zoom = 1;
  pages.replaceChildren(first);
  const step = first.offsetWidth;
  const count = Math.max(1, Math.round((flow.scrollWidth + step * (32 / PAGE)) / step));

  const all = [first];
  for (let n = 1; n < count; n++) {
    const paper = first.cloneNode(true);
    paper.firstChild.style.translate = `${-n * PAGE}mm`;
    all.push(paper);
  }
  pages.replaceChildren(...all);
  all.forEach((paper, n) => {
    paper.setAttribute('aria-label', `Page ${n + 1} of ${count}`);
    drawLine(paper, linesOn(paper), paper.offsetWidth, paper.offsetHeight, { draws });
  });
  fit();

  const text = plain(html);
  const problems = check(resume, text, count).map((sentence) => ({ text: sentence }));
  say(answer(problems.length, 'Reads straight down. Nothing to fix.'), problems);
  showText(text);
}

function linesOn(page) {
  const box = page.getBoundingClientRect();
  const lines = [];
  const walker = document.createTreeWalker(page, NodeFilter.SHOW_TEXT);
  const range = document.createRange();
  while (walker.nextNode()) {
    range.selectNodeContents(walker.currentNode);
    for (const rect of range.getClientRects()) {
      const x = rect.left - box.left;
      const size = rect.height * 0.82; // Around the letters there is some air.
      const y = rect.top - box.top + rect.height / 2 + size * 0.35;
      const last = lines.at(-1);
      if (x < 0 || x > box.width || !rect.width) continue;
      if (last && Math.abs(last.y - y) < 6) last.end = x + rect.width;
      else lines.push({ x, y, size, end: x + rect.width });
    }
  }
  return lines;
}

function plain(html) {
  const box = document.createElement('div');
  box.innerHTML = html.replace(/<\/(h1|h2|h3|p|li)>/g, '\n$&');
  return box.textContent.trim();
}

/** The pages written here have the size of paper. They are made as wide as their place. */
function fit() {
  const mine = pages.querySelector('.mine');
  pages.style.zoom = mine ? pages.parentElement.clientWidth / mine.offsetWidth : 1;
}

async function showPdf(bytes) {
  const turn = turnTo('pdf');
  setAddress('');
  say('Reading the PDF');
  let pdfjs;
  try {
    const { loadPdfjs, readPdf } = await import('./pdf.js');
    pdfjs = await loadPdfjs();
    const result = await readPdf(pdfjs, bytes);
    if (turn !== opened) return;
    pages.replaceChildren(
      ...result.pages.map(({ canvas, lines, width, height }, n) => {
        const paper = newPaper(`Page ${n + 1} of ${result.count}`);
        paper.style.aspectRatio = `${width} / ${height}`;
        paper.append(canvas);
        drawLine(paper, lines, width, height, { problems: result.problems.filter(({ page }) => page === n) });
        return paper;
      }),
    );
    fit();
    say(`Your PDF: ${answer(result.problems.length, 'reads in order')}`, result.problems);
    showText(result.text);
  } catch (error) {
    if (turn !== opened) return;
    if (!pdfjs) return refuse('The PDF reader did not load. Check your connection and try again.');
    if (error?.name === 'PasswordException') return refuse('This PDF has a password. Save a copy without one first.');
    return refuse('This PDF is damaged or not complete. Download or save it again.');
  }
  $('verdict').scrollIntoView({ block: 'nearest' });
}

/** Says why, and leaves the page as it was. The line of the sample is drawn to its end, because its slider goes. */
function refuse(why) {
  turnTo('refused');
  for (const animation of along) animation.finish();
  setAddress('');
  say(why);
  $('verdict').scrollIntoView({ block: 'nearest' });
}

async function open(file) {
  if (!file) return;
  let bytes;
  try {
    bytes = new Uint8Array(await file.arrayBuffer());
  } catch {
    return refuse('This file could not be opened.');
  }
  const { pdf, problem, text } = contentOf(bytes, /\.pdf$/i.test(file.name));
  if (pdf) return showPdf(bytes);
  if (problem) return refuse(problem);
  setAddress('#write');
  turnTo('write');
  box.focus();
  box.select();
  // execCommand keeps the old text one Ctrl+Z away.
  if (!document.execCommand('insertText', false, text)) box.value = text;
  store.write(text);
  showWriter();
}

const showAddress = () => (location.hash === '#write' ? showWriter() : showSample());
addEventListener('hashchange', showAddress);

box.addEventListener('input', () => {
  store.write(box.value);
  clearTimeout(typing);
  typing = setTimeout(() => showMine({ draws: false }), 150);
});
$('line').onchange = (event) => pages.classList.toggle('no-line', !event.target.checked);
$('check').onclick = () => $('file').click();
$('file').onchange = async (event) => {
  await open(event.target.files[0]);
  event.target.value = '';
};
// Only files. Text that is dragged inside the box is none of our business.
const hasFile = (event) => event.dataTransfer.types.includes('Files');
addEventListener('dragover', (event) => hasFile(event) && event.preventDefault());
addEventListener('drop', (event) => {
  if (!hasFile(event)) return;
  event.preventDefault();
  void open(event.dataTransfer.files[0]);
});

$('save').onclick = () => print();
// The title becomes the file name of the PDF.
addEventListener('beforeprint', () => (document.title = name ? `${name} - Resume` : 'Resume'));
addEventListener('afterprint', () => (document.title = TITLE));
$('download').onclick = () => {
  const url = URL.createObjectURL(new Blob([box.value], { type: 'text/markdown' }));
  Object.assign(document.createElement('a'), { href: url, download: 'resume.md' }).click();
  URL.revokeObjectURL(url);
};

new ResizeObserver(fit).observe(pages.parentElement);
box.value = store.read() ?? box.value;
readBox();
if (location.hash === '#write') showWriter();
else readAlong();
// On a slow line someone may have chosen a file before this script was here.
void open($('file').files[0]);
