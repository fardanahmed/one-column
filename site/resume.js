/** Turns the resume text into a small tree, HTML, and a list of things to fix. No DOM, so Node can use it too. */

const SEPARATOR = /\s+[·|]\s+/;
const DATE = /\b(19|20)\d\d\b|\bpresent\b/i;
const ADDRESS = /^(https?:\/\/)?[\w-]+(\.[\w-]+)*\.[a-z]{2,}(\/\S*)?$/i;
const EMAIL = /[^\s@<>()]+@[^\s@<>()]+\.[a-z]{2,}/i;
const PHONE = /\+?\(?\d[\d\s().-]{6,}\d/;

export function parse(text) {
  const resume = { name: '', contact: '', headline: '', summary: [], sections: [] };
  let section;
  let entry;
  let paragraph = [];

  const flush = () => {
    const p = paragraph.join(' ');
    paragraph = [];
    if (!p) return;
    if (section) (entry ?? section).blocks.push({ p });
    else if (!resume.contact) resume.contact = p;
    else if (!resume.headline) resume.headline = p;
    else resume.summary.push(p);
  };

  for (const raw of text.replace(/<!--[\s\S]*?-->/g, '').split(/\r?\n/)) {
    const line = raw.trim();
    const [, marks, title] = /^(#{1,3})\s+(.+)$/.exec(line) ?? [];
    const [, bullet] = /^[-*•]\s+(.+)$/.exec(line) ?? [];
    if (!line || marks || bullet || /^stack:/i.test(line)) flush();
    if (marks === '#') resume.name = title;
    else if (marks === '##') {
      resume.sections.push((section = { title, kind: kindOf(title), blocks: [] }));
      entry = undefined;
    } else if (marks && section) {
      section.blocks.push((entry = { parts: title.split(SEPARATOR), blocks: [] }));
    } else if (bullet && section) (entry ?? section).blocks.push({ li: bullet });
    else if (line) paragraph.push(marks ? title : (bullet ?? line));
  }
  flush();
  return resume;
}

function kindOf(title) {
  if (/experience|employment|work history/i.test(title)) return 'experience';
  if (/project/i.test(title)) return 'projects';
  if (/skill/i.test(title)) return 'skills';
  if (/education/i.test(title)) return 'education';
  return 'other';
}

const escape = (s) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

/** Only web, mail and phone links. Anything else, javascript: included, stays plain text. */
function link(url, label) {
  const full = /^(https?:\/\/|mailto:|tel:)/i.test(url) ? url : ADDRESS.test(url) ? `https://${url}` : '';
  return full ? `<a href="${escape(full)}">${label}</a>` : label;
}

const inline = (s) =>
  s
    .split(/(\[[^\]]+\]\([^)\s]+\))/)
    .map((piece) => {
      const [, label, url] = /^\[([^\]]+)\]\(([^)\s]+)\)$/.exec(piece) ?? [];
      return url ? link(url, bold(label)) : bold(piece);
    })
    .join('');
const bold = (s) => escape(s).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>');

const contact = (line) =>
  line
    .split(SEPARATOR)
    .map((part) => {
      if (EMAIL.exec(part)?.[0] === part) return link(`mailto:${part}`, escape(part));
      return ADDRESS.test(part) ? link(part, escape(part)) : inline(part);
    })
    .join(' · ');

function row(parts, tag) {
  const rest = [...parts];
  let right = '';
  const date = rest.findIndex((part, i) => i > 0 && DATE.test(part));
  if (date > 0) right = inline(rest.splice(date, 1)[0]);
  else if (rest.length > 1 && ADDRESS.test(rest.at(-1))) {
    const address = rest.pop();
    right = link(address, escape(address));
  }
  const [title, ...more] = rest;
  // On a line of its own: parsers that fill in forms take everything on the first line for one field.
  const org = more.length ? `<p class="org">${inline(more.join(' · '))}</p>` : '';
  const end = right ? ` <span class="when">${right}</span>` : '';
  const what = `<span class="title">${inline(title.replace(/^\*\*(.+)\*\*$/, '$1'))}</span>`;
  return `<${tag} class="row"><span class="what">${what}</span>${end}</${tag}>${org}`;
}

function blocks(list, kind) {
  return list
    .map((block, i) => {
      if (block.parts) return `<div class="entry">${row(block.parts, 'h3')}${blocks(block.blocks, 'entry')}</div>`;
      if (block.li) {
        const open = list[i - 1]?.li ? '' : '<ul>';
        const close = list[i + 1]?.li ? '' : '</ul>';
        // The bullet is a real character, so it is still there after copy and paste.
        return `${open}<li><span class="dot">•</span> ${inline(block.li)}</li>${close}`;
      }
      const { p } = block;
      if (/^stack:/i.test(p)) return `<p class="stack"><b>Stack:</b> ${inline(p.slice(6).trim())}</p>`;
      if (kind === 'skills') {
        return p
          .split(/\s*[·|]?\s+(?=\*\*[^*]+:\*\*)/)
          .map((group) => `<p class="skill">${inline(group)}</p>`)
          .join('');
      }
      if (kind !== 'entry' && p.startsWith('**') && SEPARATOR.test(p) && DATE.test(p)) return row(p.split(SEPARATOR), 'p');
      return `<p>${inline(p)}</p>`;
    })
    .join('');
}

export function render(resume) {
  return [
    `<h1>${inline(resume.name)}</h1>`,
    resume.contact && `<p class="contact">${contact(resume.contact)}</p>`,
    resume.headline && `<p class="headline">${inline(resume.headline)}</p>`,
    ...resume.summary.map((p) => `<p class="summary">${inline(p)}</p>`),
    ...resume.sections.map(({ title, kind, blocks: list }) => `<h2>${inline(title)}</h2>${blocks(list, kind)}`),
  ]
    .filter(Boolean)
    .join('');
}

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];

/** [start, end] in months, end is Infinity for "present". Undefined without a year. */
export function range(text) {
  const points = [...text.matchAll(/(?:\b([a-z]{3})[a-z]*\.?\s+)?\b((?:19|20)\d\d)\b|\b(present|now|today)\b/gi)].map(
    ([, month, year, now]) => (now ? Infinity : year * 12 + Math.max(0, MONTHS.indexOf(month?.toLowerCase()))),
  );
  return points.length ? [points[0], points.at(-1)] : undefined;
}

const HEADINGS = [
  ['Experience', /^\W*(work |professional |relevant )?(experience|employment|work history)\b/im],
  ['Education', /^\W*education\b/im],
  ['Skills', /^\W*([a-z]+ )?skills\b/im],
];
export const missingIn = (text) => HEADINGS.filter(([, found]) => !found.test(text)).map(([name]) => name);

/** What any resume text needs, whether it was written here or read from a PDF. */
export function checkText(text, pages) {
  const problems = [];
  if (!EMAIL.test(text)) problems.push('No email address found.');
  if (!PHONE.test(text)) problems.push('No phone number found.');
  const missing = missingIn(text);
  if (missing.length) {
    // All three missing is often a resume in another language.
    const only = missing.length === 3 ? ' Only the English ones are known here.' : '';
    problems.push(`No heading called ${missing.join(' or ')}. Software looks for the usual names.${only}`);
  }
  if (pages > 2) problems.push(`It is ${pages} pages long. One or two is usual.`);
  return problems;
}

export function check(resume, text, pages) {
  const problems = resume.name ? [] : ['No name. Start the first line with # and your name.'];
  problems.push(...checkText(text, pages));
  const jobs = resume.sections.filter(({ kind }) => kind === 'experience').flatMap(({ blocks: list }) => list.filter(({ parts }) => parts));
  const dated = [];
  for (const { parts } of jobs) {
    const dates = range(parts.slice(1).join(' '));
    if (!dates) problems.push(`“${parts[0]}” has no dates.`);
    else if (dates[1] < dates[0]) problems.push(`“${parts[0]}” ends before it starts.`);
    else dated.push(dates);
  }
  if (dated.some(([, end], i) => i && end > dated[i - 1][1])) problems.push('Jobs are not in order. Put the newest first.');
  const all = resume.sections.flatMap(({ blocks: list }) => list.flatMap((block) => (block.parts ? block.blocks : [block])));
  const long = all.filter(({ li }) => li?.length > 220).length;
  if (long) problems.push(`${long === 1 ? 'One bullet is' : `${long} bullets are`} longer than two lines.`);
  const leftover = /\bTODO\b|\bTBD\b|\blorem ipsum\b|\bX{2,}\b|\[(?![^\]]+\]\()[^\]]*\]/i.exec(text);
  if (leftover) problems.push(`Something is not filled in yet: “${leftover[0]}”.`);
  return problems;
}
