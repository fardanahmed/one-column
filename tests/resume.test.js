import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { linesOf, problemsOf } from '../site/pdf.js';
import { check, checkText, parse, range, render } from '../site/resume.js';

const sample = readFileSync(new URL('../site/sample.md', import.meta.url), 'utf8');
const html = (text) => render(parse(text));
const problems = (text, pages = 1) => check(parse(text), text, pages);
const job = (...lines) => sample.replace(/## Experience[\s\S]*?## Projects/, `## Experience\n\n${lines.join('\n')}\n\n## Projects`);

test('the sample has nothing to fix', () => assert.deepEqual(problems(sample), []));

test('the top is name, contact, headline, summary', () => {
  const resume = parse('# Ada\n\nLahore · a@b.co\n\nEngineer\n\nFirst.\n\nSecond.');
  assert.deepEqual([resume.name, resume.contact, resume.headline, resume.summary], ['Ada', 'Lahore · a@b.co', 'Engineer', ['First.', 'Second.']]);
});

test('dates go right, with either separator', () => {
  for (const mark of ['·', '|']) {
    const out = html(`## Experience\n### Dev ${mark} Acme ${mark} Jan 2026 – present ${mark} remote`);
    assert.match(out, /<span class="when">Jan 2026 – present<\/span>/);
    assert.match(out, /Dev<\/span> <span class="org">· Acme · remote/);
  }
});

test('a title with a year in it stays a title', () => {
  assert.match(html('## Projects\n### Census 2021 | example.com/census'), /class="title">Census 2021<.*href="https:\/\/example.com\/census"/);
});

test('bullets are real characters in one list', () => {
  assert.equal(html('## Other\n- a\n- b').match(/<ul>/g).length, 1);
  assert.match(html('## Other\n* a'), /•<\/span> a<\/li>/);
});

test('skill groups become rows', () => {
  assert.equal(html('## Skills\n**A:** x, y · **B:** z').match(/class="skill"/g).length, 2);
});

test('text can not become code', () => {
  assert.doesNotMatch(html('# <img src=x onerror=alert(1)>'), /<img/);
  assert.doesNotMatch(html('# N\n\n[a](javascript:alert)'), /href/);
  assert.doesNotMatch(html('# N\n\n[a](https://x.co/"onclick="alert)'), /"onclick/);
  assert.match(html('# N\n\nc\n\n[**a**](https://x.co)'), /<a href="https:\/\/x.co"><b>a<\/b><\/a>/);
});

test('dates are understood', () => {
  assert.deepEqual(range('Mar 2024 – present'), [2024 * 12 + 2, Infinity]);
  assert.deepEqual(range('September 2019 to 2021'), [2019 * 12 + 8, 2021 * 12]);
  assert.equal(range('remote'), undefined);
});

test('jobs: missing, backwards and unsorted dates are found', () => {
  assert.match(problems(job('### Dev | Acme')).join(), /“Dev” has no dates/);
  assert.match(problems(job('### Dev | Acme | May 2024 – Jan 2023')).join(), /ends before it starts/);
  assert.match(problems(job('### Old | A | 2019 – 2020', '### New | B | 2021 – present')).join(), /not in order/);
  assert.deepEqual(problems(job('### New | B | 2021 – present', '### Old | A | 2019 – 2021')), []);
});

test('unfinished text, long bullets and long resumes are found', () => {
  assert.match(problems(`${sample}\n- [your degree here]`).join(), /not filled in yet: “\[your degree here\]”/);
  assert.match(problems(`${sample}\n- ${'word '.repeat(60)}`).join(), /One bullet is longer/);
  assert.match(problems(sample, 3).join(), /3 pages/);
  assert.deepEqual(problems(`${sample}\n- See [my page](https://example.com)`), []);
});

test('missing contact details and headings are found', () => {
  assert.deepEqual(checkText('My journey', 1), [
    'No email address found.',
    'No phone number found.',
    'No heading called Experience or Education or Skills. Software looks for the usual names.',
  ]);
  assert.deepEqual(checkText('a@b.co\n+92 300 0000000\nWORK EXPERIENCE\nEDUCATION\nTechnical Skills', 1), []);
  assert.match(checkText('2019 – 2021', 1).join(), /No phone/);
});

const piece = (text, x, y, width = text.length * 5) => ({ text, x, y, width, size: 10 });

test('pdf: pieces of one line are joined, a date on the right too', () => {
  const [line, ...rest] = linesOf([piece('Back', 0, 100), piece('end', 20, 100), piece('Developer', 40, 100), piece('Mar 2024 – present', 400, 100)]);
  assert.equal(line.text, 'Backend Developer  Mar 2024 – present');
  assert.equal(rest.length, 0);
});

test('pdf: two texts side by side are two columns', () => {
  const lines = linesOf([piece('Built the order system for three', 0, 100), piece('Wrote the tests that run each night', 300, 100)]);
  assert.equal(lines.length, 2);
  assert.match(problemsOf([lines], 1).problems[0], /1 line runs straight across/);
});

test('pdf: a jump back up is found, a new page is not a jump', () => {
  const page = (...ys) => ys.map((y) => ({ text: 'some text that is long enough', x: 0, y, size: 10 }));
  assert.match(problemsOf([page(100, 500, 100)], 1).problems[0], /jumps back up the page once/);
  assert.doesNotMatch(problemsOf([page(100, 500), page(100)], 2).problems.join(), /jumps/);
});

test('pdf: a scan has no text', () => assert.match(problemsOf([[]], 1).problems.join(), /only a picture/));
