import { contentOf } from './file.js';
import { check, parse, render } from './resume.js';

const $ = (id) => document.getElementById(id);
const KEY = 'one-column';
const PAGE = 210; // mm, and the step from one text column to the next: 178 wide, 32 between.
const pages = $('pages');
const TITLE = document.title;
let name = '';
let showing = 'mine';
let opened = 0; // Counts up, so that a slow file can not replace what came after it.
let typing; // The timer that draws the page again a moment after the last key.

const store = {
  read: () => { try { return localStorage.getItem(KEY); } catch { return null; } },
  write: (text) => { try { localStorage.setItem(KEY, text); } catch { /* Private window: it still works, it is just not kept. */ } },
};

const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

function report(verdict, problems, text) {
  $('verdict').textContent = verdict;
  $('problems').replaceChildren(
    ...problems.map((problem) => Object.assign(document.createElement('li'), { textContent: problem })),
  );
  $('read').textContent = text;
}

/** One stroke through the start of every line, in reading order. */
function drawLine(page, points, width, height) {
  if (!points.length) return;
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', `0 0 ${width} ${height}`);
  const add = (tag, attributes) => {
    const node = document.createElementNS(svg.namespaceURI, tag);
    for (const [key, value] of Object.entries(attributes)) node.setAttribute(key, value);
    svg.append(node);
  };
  const at = ([x, y]) => `${Math.max(8, x - 14).toFixed(1)} ${y.toFixed(1)}`;
  add('path', { d: `M${points.map(at).join('L')}`, pathLength: 1 });
  for (const point of [points[0], points.at(-1)]) {
    const [cx, cy] = at(point).split(' ');
    add('circle', { cx, cy, r: 7 });
  }
  page.append(svg);
}

function sheet(label) {
  const page = document.createElement('div');
  page.className = 'page';
  page.setAttribute('role', 'img');
  page.setAttribute('aria-label', label);
  return page;
}

/** The browser breaks the text into columns by the same rules it uses for printed pages. */
function showMine() {
  const resume = parse($('text').value);
  name = resume.name;
  const html = render(resume);
  $('print').innerHTML = html;

  const first = sheet('');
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
    const page = first.cloneNode(true);
    page.firstChild.style.translate = `${-n * PAGE}mm`;
    all.push(page);
  }
  pages.replaceChildren(...all);
  all.forEach((page, n) => {
    page.setAttribute('aria-label', `Page ${n + 1} of ${count}`);
    drawLine(page, lineStarts(page), page.offsetWidth, page.offsetHeight);
  });
  fit();

  const text = plain(html);
  const problems = check(resume, text, count);
  report(problems.length ? `${plural(problems.length, 'thing')} to look at` : 'Reads straight down. Nothing to fix.', problems, text);
}

function lineStarts(page) {
  const box = page.getBoundingClientRect();
  const points = [];
  const walker = document.createTreeWalker(page, NodeFilter.SHOW_TEXT);
  const range = document.createRange();
  while (walker.nextNode()) {
    range.selectNodeContents(walker.currentNode);
    for (const rect of range.getClientRects()) {
      const x = rect.left - box.left;
      const y = rect.top - box.top + rect.height / 2;
      const last = points.at(-1);
      if (x < 0 || x > box.width || !rect.width || (last && Math.abs(last[1] - y) < 6)) continue;
      points.push([x, y]);
    }
  }
  return points;
}

function plain(html) {
  const box = document.createElement('div');
  box.innerHTML = html.replace(/<\/(h1|h2|h3|p|li)>/g, '\n$&');
  return box.textContent.trim();
}

function fit() {
  const page = pages.firstElementChild;
  if (page) pages.style.zoom = Math.min(1, pages.parentElement.clientWidth / page.offsetWidth);
}

function mode(next) {
  showing = next;
  $('save').hidden = next !== 'mine';
  $('back').hidden = next === 'mine';
  pages.classList.remove('fresh');
  void pages.offsetWidth; // Starts the drawing again.
  pages.classList.add('fresh');
}

async function showPdf(load, title) {
  const turn = ++opened;
  clearTimeout(typing);
  showing = 'pdf';
  report('Reading the PDF', [], '');
  let loaded;
  try {
    const { loadPdfjs, readPdf } = await import('./pdf.js');
    loaded = await Promise.all([loadPdfjs(), load()]);
    const result = await readPdf(...loaded);
    if (turn !== opened) return;
    pages.replaceChildren(
      ...result.pages.map(({ canvas, lines, width, height }, n) => {
        const page = sheet(`Page ${n + 1} of ${result.count}`);
        page.style.cssText = `width:${width}px;height:${height}px`;
        page.append(canvas);
        // Beside the first word, which is on the right in Urdu.
        drawLine(page, lines.map((line) => [line.x + (line.fromRight ? 28 : 0), line.y - line.size * 0.35]), width, height);
        return page;
      }),
    );
    fit();
    mode('pdf');
    const n = result.problems.length;
    report(`${title}: ${n ? `${plural(n, 'thing')} to look at` : 'reads in order'}`, result.problems, result.text);
  } catch (error) {
    if (turn !== opened) return;
    if (!loaded) return refuse('The PDF reader did not load. Check your connection and try again.');
    if (error?.name === 'PasswordException') return refuse('This PDF has a password. Save a copy without one first.');
    return refuse('This PDF is damaged or not complete. Download or save it again.');
  }
  $('verdict').scrollIntoView({ block: 'nearest' });
}

/** Says why, and leaves the resume as it was. */
function refuse(why) {
  back();
  report(why, [], '');
  $('verdict').scrollIntoView({ block: 'nearest' });
}

function back() {
  opened++;
  clearTimeout(typing);
  mode('mine');
  showMine();
}

$('text').addEventListener('input', () => {
  store.write($('text').value);
  clearTimeout(typing);
  typing = setTimeout(() => (showing === 'mine' ? showMine() : back()), 150);
});
$('back').onclick = back;
$('line').onchange = (event) => pages.classList.toggle('no-line', !event.target.checked);
$('bad').onclick = () => showPdf(async () => new Uint8Array(await (await fetch('two-columns.pdf')).arrayBuffer()), 'A bad one');

async function open(file) {
  if (!file) return;
  let bytes;
  try {
    bytes = new Uint8Array(await file.arrayBuffer());
  } catch {
    return refuse('This file could not be opened.');
  }
  const { pdf, problem, text } = contentOf(bytes, /\.pdf$/i.test(file.name));
  if (pdf) return showPdf(() => bytes, 'Your PDF');
  if (problem) return refuse(problem);
  $('text').focus();
  $('text').select();
  // execCommand keeps the old text one Ctrl+Z away.
  if (!document.execCommand('insertText', false, text)) $('text').value = text;
  store.write(text);
  back();
}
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
  const url = URL.createObjectURL(new Blob([$('text').value], { type: 'text/markdown' }));
  Object.assign(document.createElement('a'), { href: url, download: 'resume.md' }).click();
  URL.revokeObjectURL(url);
};

new ResizeObserver(fit).observe(pages.parentElement);
const start = store.read() ?? (await fetch('sample.md').then((sample) => sample.text(), () => ''));
// On a slow line someone may have written or opened something by now.
$('text').value ||= start;
// Without the font the page still works, in another one.
await Promise.allSettled([document.fonts.load('16px Carlito'), document.fonts.load('bold 16px Carlito')]);
if (showing === 'mine') back();
