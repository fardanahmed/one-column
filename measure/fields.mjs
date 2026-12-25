// What does a parser that fills in forms make of a resume? One made-up resume, printed in nine ways, read by the parser of OpenResume.
// git clone https://github.com/xitanggg/open-resume && git -C open-resume checkout 4f8255a2c763479837f69f1dccf2a3338730cd79
// npm run build && node measure/fields.mjs <folder of open-resume>
import { chromium } from '@playwright/test';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { resolve as path } from 'node:path';
import { pathToFileURL } from 'node:url';
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs';
import { parse, render } from '../site/resume.js';

const lib = path(process.argv[2], 'src/app/lib');
// OpenResume is a web app: its own addresses are looked up here, and the state library is only needed for the types.
registerHooks({
  resolve(name, context, next) {
    if (name === '@reduxjs/toolkit') return { url: 'data:text/javascript,export const createSlice = () => ({ actions: {} })', shortCircuit: true };
    if (!name.startsWith('lib/')) return next(name, context);
    const file = path(lib, name.slice(4));
    for (const end of ['.ts', '/index.ts']) {
      try {
        readFileSync(file + end);
        return { url: pathToFileURL(file + end).href, shortCircuit: true, format: 'module-typescript' };
      } catch {}
    }
    return next(name, context);
  },
});
const { groupTextItemsIntoLines } = await import('lib/parse-resume-from-pdf/group-text-items-into-lines');
const { groupLinesIntoSections } = await import('lib/parse-resume-from-pdf/group-lines-into-sections');
const { extractResumeFromSections } = await import('lib/parse-resume-from-pdf/extract-resume-from-sections');

const text = readFileSync(new URL('../examples/one-column.md', import.meta.url), 'utf8');
const css = readFileSync(new URL('../dist/sheet.css', import.meta.url), 'utf8');
const swap = (a, b) => (s) => {
  const changed = s.replaceAll(a, b);
  if (changed === s) throw new Error(`not in the resume: ${a}`);
  return changed;
};
const WAYS = {
  'as One Column prints it': {},
  'company behind the job title': { page: swap(/<\/span><\/span>( <span class="when">.*?<\/span>)?<\/h3><p class="org">(.*?)<\/p>/g, '</span> · $2</span>$1</h3>') },
  'joined letters on': { css: '.sheet { font-variant-ligatures: normal !important }' },
  'no gap between two jobs': { css: '.sheet .entry + .entry { margin-top: 0 !important }' },
  'Projects start on page 2': { css: '.sheet h2:nth-of-type(2) { break-before: page }' },
  'other words for the headings': { text: swap(/## (Experience|Projects|Core skills)/g, (_, h) => `## ${{ Experience: 'Where I worked', Projects: 'Things I built', 'Core skills': 'Toolbox' }[h]}`) },
  'grade on the line of the school': { text: swap('Science, GPA 3.4/4.0** · Example State University', 'Science** · Example State University, GPA 3.4/4.0') },
  'headings in capitals': { css: '.sheet h2 { text-transform: uppercase }' },
  'two columns': { css: '.sheet { columns: 2 }' },
};

async function read(pdf) {
  const doc = await getDocument({ data: new Uint8Array(pdf), verbosity: 0, fontExtraProperties: true }).promise;
  const items = [];
  for (let n = 1; n <= doc.numPages; n++) {
    const page = await doc.getPage(n);
    const { items: found } = await page.getTextContent();
    await page.getOperatorList(); // The names of the fonts are there only after this.
    for (const { str, transform, fontName, width, height, hasEOL } of found) {
      if (hasEOL || str.trim()) items.push({ text: str, x: transform[4], y: transform[5], width, height, hasEOL, fontName: page.commonObjs.get(fontName)?.name ?? '' });
    }
  }
  return { pages: doc.numPages, ...extractResumeFromSections(groupLinesIntoSections(groupTextItemsIntoLines(items))) };
}

const browser = await chromium.launch({ executablePath: process.env.CHROME });
const page = await browser.newPage();
const results = {};
mkdirSync('measure/fields', { recursive: true });
for (const [name, way] of Object.entries(WAYS)) {
  const body = render(parse(way.text ? way.text(text) : text));
  await page.goto(new URL('../dist/index.html', import.meta.url).href); // The fonts of the sheet have relative addresses.
  await page.setContent(`<!doctype html><title>Alex Rivera</title><base href="${new URL('../dist/', import.meta.url)}"><style>${css}${way.css ?? ''}</style><div class="sheet">${way.page ? way.page(body) : body}</div>`);
  await page.evaluate(() => document.fonts.ready);
  const file = `measure/fields/${name.toLowerCase().replaceAll(' ', '-')}.pdf`;
  const r = await read(await page.pdf({ path: file, preferCSSPageSize: true }));
  results[name] = {
    pages: r.pages,
    jobs: r.workExperiences.map(({ jobTitle, company, date }) => ({ jobTitle, company, date })),
    projects: r.projects.map(({ project }) => project),
    education: r.educations.map(({ school, degree, gpa, date }) => ({ school, degree, gpa, date })),
    skills: r.skills.descriptions,
    profile: r.profile,
  };
}
await browser.close();
writeFileSync('measure/fields.json', `${JSON.stringify(results, null, 2)}\n`);
for (const [name, r] of Object.entries(results)) console.log(name, r.pages, '\n  ', JSON.stringify([r.jobs, r.projects, r.education]));
