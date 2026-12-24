import { check, parse, render } from './resume.js';

const $ = (id) => document.getElementById(id);
const KEY = 'one-column';
const PAGE = 210; // mm, and the step from one text column to the next: 178 wide, 32 between.
const pages = $('pages');
const TITLE = document.title;
let name = '';
let showing = 'mine';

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

async function showPdf(data, title) {
  report('Reading the PDF', [], '');
  const { readPdf } = await import('./pdf.js');
  try {
    const result = await readPdf(data);
    pages.replaceChildren(
      ...result.pages.map(({ canvas, lines, width, height }, n) => {
        const page = sheet(`Page ${n + 1} of ${result.count}`);
        page.style.cssText = `width:${width}px;height:${height}px`;
        page.append(canvas);
        drawLine(page, lines.map((line) => [line.x, line.y - line.size * 0.35]), width, height);
        return page;
      }),
    );
    fit();
    mode('pdf');
    const n = result.problems.length;
    report(`${title}: ${n ? `${plural(n, 'thing')} to look at` : 'reads in order'}`, result.problems, result.text);
  } catch (error) {
    if (showing === 'mine') showMine();
    const locked = error?.name === 'PasswordException';
    report(locked ? 'This PDF has a password. Save a copy without one first.' : 'This file could not be read as a PDF.', [], '');
  }
  $('verdict').scrollIntoView({ block: 'nearest' });
}

function back() {
  mode('mine');
  showMine();
}

let timer;
$('text').addEventListener('input', () => {
  store.write($('text').value);
  clearTimeout(timer);
  timer = setTimeout(() => (showing === 'mine' ? showMine() : back()), 150);
});
$('back').onclick = back;
$('line').onchange = (event) => pages.classList.toggle('no-line', !event.target.checked);
$('bad').onclick = async () => {
  const response = await fetch('two-columns.pdf');
  await showPdf(new Uint8Array(await response.arrayBuffer()), 'A bad one');
};

async function open(file) {
  if (!file) return;
  if (/\.pdf$/i.test(file.name) || file.type === 'application/pdf') {
    return showPdf(new Uint8Array(await file.arrayBuffer()), 'Your PDF');
  }
  const text = await file.text();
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
addEventListener('dragover', (event) => event.preventDefault());
addEventListener('drop', (event) => {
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
$('text').value = store.read() ?? (await (await fetch('sample.md')).text());
await document.fonts.load('16px Carlito');
await document.fonts.load('bold 16px Carlito');
back();
