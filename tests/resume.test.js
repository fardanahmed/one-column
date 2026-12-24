import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { contentOf } from '../site/file.js';
import { keepJoined, linesOf, problemsOf } from '../site/pdf.js';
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
    'No heading called Experience or Education or Skills. Software looks for the usual names. Only the English ones are known here.',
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

const words = 'Sana Malik, sana@example.com, +92 300 1234567\nExperience\nEducation\nSkills';
const lines = (...texts) => texts.map((text, i) => ({ text, x: 0, y: 100 + i * 20, size: 10 }));

test('pdf: a page that is only a picture is named, also behind pages with text', () => {
  const scan = { picture: true };
  assert.deepEqual(problemsOf([lines(words), lines('Scanned with an app')], 2, [{}, scan]).problems, ['Page 2 is only a picture. Software does not read what is in it.']);
  assert.match(problemsOf([lines(words), [], []], 3, [{}, scan, scan]).problems[0], /^Pages 2 and 3 are only pictures/);
  assert.match(problemsOf([lines('Scanned with CamScanner'), lines('Scanned with CamScanner')], 2, [scan, scan]).problems.join(), /^There is no text in this PDF, only a picture of text/);
  assert.deepEqual(problemsOf([lines(words), lines('References on request')], 2, [{}, {}]).problems, []);
  assert.deepEqual(problemsOf([lines(words)], 1, [scan]).problems, []); // A photo beside the text.
});

test('pdf: an empty one and a form are not called a picture', () => {
  assert.deepEqual(problemsOf([[]], 1, [{ empty: true }]).problems, ['This PDF is empty.']);
  assert.deepEqual(problemsOf([], 0).problems, ['This PDF is empty.']);
  assert.match(problemsOf([[]], 1, [{}]).problems.join(), /only a picture of text/); // Letters drawn as shapes.
  assert.match(problemsOf([lines('Sana Malik')], 1, [{}]).problems.join(), /^There is hardly any text/);
  assert.match(problemsOf([lines('Name', 'Email')], 1, [{ form: true }]).problems.join(), /^What you typed is in form fields/);
  assert.match(problemsOf([lines(words)], 1, [{ form: true }]).problems.join(), /^What you typed is in form fields/);
});

test('pdf: lost letters are nonsense, a normal bullet is not', () => {
  assert.match(problemsOf([lines(words, 'Pro\u0001le', 'certi\u0001ed')], 1).problems.join(), /^2 characters come out as nonsense/);
  assert.match(problemsOf([lines(words, '\uF095 +92 300')], 1).problems.join(), /^1 character comes/);
  assert.deepEqual(problemsOf([lines(words, '\uF0B7 Built it', '\uF0A7 Tested it')], 1).problems, []);
});

test('pdf: letters with gaps between them are found', () => {
  assert.match(problemsOf([lines(words, 'E X P E R I E N C E')], 1).problems.join(), /^Letters stand apart \(“E X P E R I E N C E”\)/);
  assert.deepEqual(problemsOf([lines(words, 'Grades A B C D and E')], 1).problems, []);
});

test('pdf: a page number stored first is not a jump, a side box is', () => {
  const body = [...lines(words, 'More'), { text: 'Last', x: 0, y: 900, size: 10 }];
  const foot = { text: 'Page 1', x: 0, y: 1080, size: 8 };
  const head = { text: 'Sana Malik', x: 0, y: 40, size: 8 };
  assert.deepEqual(problemsOf([[foot, ...body]], 1, [{ height: 1123 }]).problems, []);
  assert.deepEqual(problemsOf([[head, foot, ...body]], 1, [{ height: 1123 }]).problems, []);
  assert.deepEqual(problemsOf([lines(words, 'More')], 1, [{ height: 18000 }]).problems, []); // One very long page, all of it near the top.
  assert.match(problemsOf([[...body, foot, ...body]], 1, [{ height: 1123 }]).problems.join(), /jumps back up the page once/);
});

test('pdf: it says when it did not read all pages', () => {
  assert.match(problemsOf(Array(6).fill(lines(words)), 20).problems.join(), /It is 20 pages long.*Only the first 6 were read here/);
});

test('pdf: Urdu and Arabic are put into reading order, whichever way they are stored', () => {
  // As a browser stores it: one shape after the other, from the left. As an office program does: whole words, from the right.
  const shapes = ['\u06A9', '\uFEE0', '\uFEE3', '\uFE8E', '\uFEE7', '\uFE9B'].map((text, i) => piece(text, 400 + i * 6 + (i > 2 ? 4 : 0), 100, 6));
  assert.deepEqual(linesOf(shapes).map(({ text }) => text), ['ثنا ملک']);
  const stored = [piece('سے', 300, 100, 10), piece('2024', 314, 100, 20), piece('مارچ', 338, 100, 20)];
  assert.equal(linesOf(stored)[0].text, 'مارچ 2024 سے');
  assert.equal(linesOf(stored.toReversed())[0].text, 'مارچ 2024 سے');
  assert.equal(linesOf(stored)[0].fromRight, true);
  assert.equal(linesOf([piece('میں', 300, 100, 20), piece('Acme', 324, 100, 20), piece('Ltd', 348, 100, 15), piece('سافٹ ویئر', 367, 100, 40)])[0].text, 'سافٹ ویئر Acme Ltd میں');
  // An English line with an Urdu name in it stays English.
  assert.equal(linesOf([piece('Sana Malik', 0, 100, 50), piece('\uFE8E', 54, 100, 6), piece('\uFEE7', 60, 100, 6), piece('\uFE9B', 66, 100, 6), piece('Lahore', 76, 100, 30)])[0].text, 'Sana Malik ثنا Lahore');
});

const bytes = (text) => Uint8Array.from(text, (c) => c.charCodeAt(0));

test('a file is what its bytes say, not its name', () => {
  assert.equal(contentOf(bytes('%PDF-1.7')).pdf, true);
  assert.equal(contentOf(bytes('HTTP/1.1 200 OK\r\n\r\n%PDF-1.7')).pdf, true);
  for (const word of ['PK\x03\x04word/document.xml', '\xD0\xCF\x11\xE0\xA1', '{\\rtf1 Sana']) assert.match(contentOf(bytes(word)).problem, /Word file/);
  for (const picture of ['\xFF\xD8\xFF\xE0', '\x89PNG\r\n', 'GIF89a', '\0\0\0\x18ftypheic']) assert.match(contentOf(bytes(picture)).problem, /picture/);
  assert.match(contentOf(bytes('')).problem, /empty/);
  assert.match(contentOf(bytes('a\0b\0c')).problem, /not a PDF/);
  assert.match(contentOf(bytes('<!doctype html><p>Please log in'), true).problem, /not a PDF, whatever its name says/);
  assert.match(contentOf(new Uint8Array(300_000).fill(65)).problem, /too long/);
});

test('text is read in the way it was written', () => {
  assert.equal(contentOf(new TextEncoder().encode('# Zoë ثنا')).text, '# Zoë ثنا');
  assert.equal(contentOf(bytes('# Zo\xEB \x96 M\xFCller')).text, '# Zoë – Müller');
  assert.equal(contentOf(bytes('\xFF\xFE#\0 \0Z\0o\0\xEB\0')).text, '# Zoë');
});

test('pdf: the letters of a joined shape keep their order, and a real "ال" stays', () => {
  const turned = (glyphs) => [...glyphs.join('')].reverse().join(''); // What PDF.js makes of them.
  for (const glyphs of [['ر', 'و', ' ', 'لا'], ['ل', 'ا', 'لا', 'ا'], [' ', 'لا', ' ', 'ل', 'ا'], ['ل', 'ا']]) {
    assert.deepEqual(keepJoined(['Sana', turned(glyphs), 'ہ'], ['S', 'a', 'n', 'a', ...glyphs, 'ہ']), ['Sana', glyphs.toReversed().join(''), 'ہ']);
  }
  // Out of step, so nothing is touched any more. Numbers are not turned round, and fi is no Arabic.
  assert.deepEqual(keepJoined(['ab', 'ال'], ['a', 'x', 'لا']), ['ab', 'ال']);
  assert.deepEqual(keepJoined(['ال 12'], ['1', '2', 'لا']), ['ال 12']);
  assert.deepEqual(keepJoined(['certified'], ['certi', 'fi', 'ed']), ['certified']);
});
