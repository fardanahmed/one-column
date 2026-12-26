import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { contentOf } from '../site/file.js';
import { isIconName, keepJoined, linesOf, problemsOf } from '../site/pdf.js';
import { check, checkText, parse, range, render } from '../site/resume.js';

const sample = readFileSync(new URL('../examples/one-column.md', import.meta.url), 'utf8');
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
    assert.match(out, /Dev<\/span><\/span> <span class="when">.*<\/h3><p class="org">Acme · remote<\/p>/);
  }
});

test('a title with a year in it stays a title', () => {
  assert.match(html('## Projects\n### Census 2021 | example.com/census'), /class="title">Census 2021<.*href="https:\/\/example.com\/census"/);
});

test('a title that is only an address stays, and a date is not taken from the title', () => {
  assert.match(html('## Projects\n### example.com'), /class="title">example\.com</);
  assert.match(html('## Projects\n### Census 2021 | Acme | 2022 – 2023'), /class="title">Census 2021<.*class="when">2022 – 2023</);
});

test('a degree in one line gets its date on the right, and a stack its own line', () => {
  assert.match(html('## Education\n**BSc** · Example University · May 2024'), /class="title">BSc<.*class="when">May 2024</);
  assert.match(html('## Projects\n### queue\nA small queue.\nStack: Go'), /<p>A small queue\.<\/p><p class="stack"><b>Stack:<\/b> Go<\/p>/);
});

test('notes in the text are not printed', () => assert.equal(html('# Ada<!-- ask\nfor the phone -->'), '<h1>Ada</h1>'));

test('bullets are real characters in one list', () => {
  assert.equal(html('## Other\n- a\n- b').match(/<ul>/g).length, 1);
  assert.match(html('## Other\n* a'), /•<\/span> a<\/li>/);
});

test('skill groups become rows', () => {
  assert.equal(html('## Skills\n**A:** x, y · **B:** z').match(/class="skill"/g).length, 2);
});

test('an address in the contact line becomes a link, a sentence with one does not', () => {
  assert.match(html('# A\n\na@b.co · example.com'), /href="mailto:a@b\.co">a@b\.co<.*href="https:\/\/example\.com"/);
  assert.doesNotMatch(html('# A\n\nMail a@b.co please'), /href/);
});

test('text can not become code', () => {
  assert.equal(html('# <b> & "c"'), '<h1>&lt;b&gt; &amp; &quot;c&quot;</h1>');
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
  assert.deepEqual(problems(job('### Two | B | 2021 – present', '### At once | A | 2019 – present')), []);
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
  assert.deepEqual(checkText('a@b.co\n+92 300 0000000\nExperience\nEducation', 1), ['No heading called Skills. Software looks for the usual names.']);
});

/** A page as the reader gives it to the checker, A4 high. */
const page = (lines, more) => ({ lines, height: 1123, ...more });
const problemsIn = (pages, count = pages.length) => problemsOf(pages, count).problems.map(({ text }) => text);

const piece = (text, x, y, width = text.length * 5) => ({ text, x, y, width, size: 10 });

test('pdf: pieces of one line are joined, a date on the right too', () => {
  const [line, ...rest] = linesOf([piece('Back', 0, 100), piece('end', 20, 100), piece('Developer', 40, 100), piece('Mar 2024 – present', 400, 100)]);
  assert.equal(line.text, 'Backend Developer  Mar 2024 – present');
  assert.equal(rest.length, 0);
});

test('pdf: what stays on one line, and what does not', () => {
  const read = (...items) => linesOf(items).map(({ text }) => text);
  assert.deepEqual(read(piece('Water is H', 0, 100), piece('2', 50, 104), piece('O', 55, 100)), ['Water is H2O']);
  assert.deepEqual(read(piece('Built in Lahore', 200, 100), piece('Page 1', 0, 100)), ['Built in Lahore', 'Page 1']); // Back to the left: something else.
  assert.deepEqual(read(piece('Backend Developer, Example Logistics', 0, 100), piece('Lahore', 400, 100)), ['Backend Developer, Example Logistics  Lahore']);
  assert.deepEqual(read(piece('Backend Developer, Example Logistics', 0, 100), piece('from March 2024 until now', 400, 100)), [
    'Backend Developer, Example Logistics  from March 2024 until now',
  ]);
});

test('pdf: two texts side by side are two columns', () => {
  const lines = linesOf([piece('Built the order system for three', 0, 100), piece('Wrote the tests that run each night', 300, 100)]);
  assert.equal(lines.length, 2);
  assert.match(problemsIn([page(lines)])[0], /1 line runs straight across/);
});

test('pdf: a jump back up is found, a new page is not a jump', () => {
  const at = (...ys) => page(ys.map((y) => ({ text: 'some text that is long enough', x: 0, y, size: 10 })));
  assert.match(problemsIn([at(100, 500, 100)])[0], /jumps back up the page once/);
  assert.match(problemsIn([at(100, 500, 100, 500, 100), at(100, 500, 100)])[0], /jumps back up the page 3 times/);
  assert.doesNotMatch(problemsIn([at(100, 500), at(100)]).join(), /jumps/);
  assert.doesNotMatch(problemsIn([at(100, 500, 480, 520)]).join(), /jumps/); // Two lines that stand a little apart.
});

test('pdf: a problem that sits somewhere has a number and says where', () => {
  const at = (texts, more) => page(texts.map((text, i) => ({ text, x: 0, y: 100 + i * 20, size: 10 })), more);
  const second = at([words, 'Built it', '\uF095 +92 300', 'L A H O R E', 'two columns']);
  second.lines.push({ text: 'side by side', x: 300, y: 180, size: 10, across: true }, { text: 'My journey', x: 300, y: 100, size: 10 });
  const places = problemsOf([at(['Sana Malik, developer in Lahore since 2019, and before that a teacher']), second], 2).problems;
  assert.deepEqual(places.map(({ text, ...place }) => [text.slice(0, 13), place]), [
    ['The line jump', { number: 1, page: 1, lines: [5, 6] }],
    ['1 line runs s', { number: 2, page: 1, lines: [4, 5] }],
    ['1 character c', { number: 3, page: 1, lines: [2] }],
    ['Letters stand', { number: 4, page: 1, lines: [3] }],
  ]);
  assert.deepEqual(problemsOf([page(lines('Sana Malik, developer in Lahore, and before that a teacher'))], 1).problems[0], { text: 'No email address found.' });
});

test('pdf: a scan has no text', () => {
  assert.deepEqual(problemsIn([page([], { picture: true })]), ['There is no text in this PDF, only a picture of text. Software reads nothing.']);
});

const words = 'Sana Malik, sana@example.com, +92 300 1234567\nExperience\nEducation\nSkills';
const lines = (...texts) => texts.map((text, i) => ({ text, x: 0, y: 100 + i * 20, size: 10 }));

test('pdf: a page that is only a picture is named, also behind pages with text', () => {
  const text = page(lines(words));
  const scan = (...marks) => page(lines(...marks), { picture: true });
  assert.deepEqual(problemsIn([text, scan('Scanned with an app')]), ['Page 2 is only a picture. Software does not read what is in it.']);
  assert.match(problemsIn([text, scan(), scan(), scan()])[0], /^Pages 2, 3 and 4 are only pictures/);
  assert.match(problemsIn([scan('Scanned with CamScanner'), scan('Scanned with CamScanner')]).join(), /^There is no text in this PDF, only a picture of text/);
  assert.deepEqual(problemsIn([text, page(lines('References on request'))]), []);
  assert.deepEqual(problemsIn([scan(words)]), []); // A photo beside the text.
});

test('pdf: an empty one and a form are not called a picture', () => {
  assert.deepEqual(problemsIn([page([], { empty: true })]), ['This PDF is empty.']);
  assert.match(problemsIn([page([])]).join(), /only a picture of text/); // Letters drawn as shapes.
  assert.match(problemsIn([page(lines('Sana Malik'))]).join(), /^There is hardly any text/);
  assert.match(problemsIn([page(lines('Name', 'Email'), { form: true })]).join(), /^What you typed is in form fields[^,]*,[^,]*$/);
  assert.match(problemsIn([page(lines(words), { form: true })]).join(), /^What you typed is in form fields/);
});

test('pdf: lost letters are nonsense, a normal bullet is not', () => {
  assert.match(problemsIn([page(lines(words, 'Pro\u0001le', 'certi\u0001ed'))]).join(), /^2 characters come out as nonsense/);
  assert.match(problemsIn([page(lines(words, '\uF095 +92 300'))]).join(), /^1 character comes/);
  assert.deepEqual(problemsIn([page(lines(words, '\uF0B7 Built it', '\uF0A7 Tested it'))]), []);
});

test('pdf: the font says what is an icon, not the word', () => {
  assert(isIconName('SUITCASE', 'YTRPHG+FontAwesome5Free-Solid'));
  assert(isIconName('location_on', 'AAAAAA+MaterialIcons-Regular'));
  assert(!isIconName('E', 'VJMXHE+FontAwesome7Free-Solid')); // Not a name.
  assert(!isIconName('Experience', 'AAAAAA+OpenSans-SemiCondensed')); // "icon" is in there too.
  assert(isIconName('phone', 'AAAAAA+MaterialIconsOutlined-Regular'));
  assert(isIconName('phone-line', 'AAAAAA+remixicon'));
  for (const font of ['AwesomeSerif-Regular', 'RubiconSans-Bold', undefined]) assert(!isIconName('Experience', font), font);
});

test('pdf: the name of an icon before a heading gets its own sentence', () => {
  const icon = (name, y) => ({ ...piece(name, 0, y), icon: true });
  const head = (name, heading, y) => [icon(name, y), piece(heading, name.length * 5 + 10, y)];
  const rest = ['Sana Malik', 'sana@example.com', '+92 300 1234567', 'A line that is long enough to be read as text'].map((text, i) => piece(text, 0, 20 + i * 20));
  const read = (...items) => problemsIn([page(linesOf([...rest, ...items]))]);
  assert.deepEqual(read(...head('Suitcase', 'Experience', 200), ...head('Laptop', 'Skills', 300), ...head('Graduation-cap', 'Education', 400)), [
    'Software reads 3 icons as words, for example “Suitcase Experience”, and may then miss the headings Experience and Education. Take them out.',
  ]);
  assert.deepEqual(read(piece('Experience', 0, 200), piece('Skills', 0, 300), piece('Education', 0, 400), ...head('Github', 'sana-malik', 500)), [
    'Software reads one icon as a word: “Github”. Take it out.',
  ]);
  // What is really missing is still said.
  assert.match(read(...head('Suitcase', 'Experience', 200)).join(), /miss the heading Experience\. Take it out\.,No heading called Education or Skills\./);
  // Far from its heading, and a date on the same line.
  assert.match(read(icon('Suitcase', 200), piece('Experience', 100, 200), piece('2020 – 2024', 400, 200)).join(), /“Suitcase Experience”/);
  // An icon after the text, and the same letters inside an address.
  const mail = problemsIn([page(linesOf([...rest.filter(({ text }) => !text.includes('@')), piece('sana@email.com', 0, 200), { ...piece('email', 80, 200), icon: true }]))]);
  assert(!mail.includes('No email address found.'), mail.join());
  // In two columns the icon belongs to its own side.
  const [left, right] = linesOf([icon('Github', 100), piece('sana-malik and more of that', 40, 100), piece('I used Github Actions for all of it', 400, 100)]);
  assert.deepEqual([left.icons, right.icons], [['Github'], undefined]);
});

test('pdf: letters with gaps between them are found', () => {
  assert.match(problemsIn([page(lines(words, 'E X P E R I E N C E'))]).join(), /^Letters stand apart \(“E X P E R I E N C E”\)/);
  assert.deepEqual(problemsIn([page(lines(words, 'Grades A B C D and E'))]), []);
});

test('pdf: a page number stored first is not a jump, a side box is', () => {
  const body = [...lines(words, 'More'), { text: 'Last', x: 0, y: 900, size: 10 }];
  const foot = { text: 'Page 1', x: 0, y: 1080, size: 8 };
  const head = { text: 'Sana Malik', x: 0, y: 40, size: 8 };
  assert.deepEqual(problemsIn([page([foot, ...body])]), []);
  assert.deepEqual(problemsIn([page([head, foot, ...body])]), []);
  assert.deepEqual(problemsIn([page(lines(words, 'More'), { height: 18000 })]), []); // One very long page, all of it near the top.
  assert.match(problemsIn([page([...body, foot, ...body])]).join(), /jumps back up the page once/);
});

test('pdf: it says when it did not read all pages', () => {
  assert.match(problemsIn(Array(6).fill(page(lines(words))), 20).join(), /It is 20 pages long.*Only the first 6 were read here/);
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
  // The date at the far left is the end of the line, and an English line on such a page still starts at the left.
  const lines = linesOf([piece('2024', 40, 100, 20), piece('سافٹ ویئر ڈویلپر', 400, 100, 90), piece('Acme', 40, 120, 20)]);
  assert.deepEqual(lines.map(({ text, fromRight }) => [text, fromRight]), [['سافٹ ویئر ڈویلپر  2024', true], ['Acme', false]]);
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
