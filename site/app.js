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
  clearInterval(run);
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
let run; // The timer that reads on.
const got = [...$('got').children];

/** The text of the sample up to this line, and the arrows that lead there. To people who listen to the page the slider says the line. */
function readTo(line) {
  got.forEach((part, i) => part.classList.toggle('later', i > line));
  for (const arrow of pages.querySelectorAll('.hop')) arrow.classList.toggle('later', arrow.dataset.line > line);
  $('along').value = line;
  $('along').setAttribute('aria-valuetext', `Line ${line + 1} of ${got.length}: ${got[line].textContent}`);
}

/** Line by line the text comes out, once by itself. The slider holds it. */
function readAlong() {
  main.classList.add('reads');
  let line = calm.matches ? got.length - 1 : 0;
  readTo(line);
  clearInterval(run);
  run = setInterval(() => (line < got.length - 1 ? readTo(++line) : clearInterval(run)), 280);
}
$('along').onpointerdown = $('along').onkeydown = () => clearInterval(run);
$('along').oninput = ({ target }) => {
  clearInterval(run); // Speech input changes it without a press.
  readTo(Number(target.value));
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

/** Says why, and leaves the page as it was, with all arrows of the sample, because its slider goes. */
function refuse(why) {
  turnTo('refused');
  readTo(got.length - 1);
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
