# Layout guide: which Markdown makes which element

Command: `python render.py <resume.md> <out.pdf>`.
The resume layout is switched on by the **first line** of the file. Without it, a file renders in the plain default look (headings, lists, tables).

```
<!-- layout: resume -->
```

## Header (everything before the first `##`)
| Markdown | Element |
|---|---|
| `# Name` | Name, 23 pt. |
| First paragraph: `City · email · [linkedin.com/in/x](https://...) · [github.com/x](https://...)` | Contact line. Links stay real links. |
| Second paragraph, one short line | **Headline** in the accent colour: role, stack, degree. Keep it to one line, about 90 characters. |
| Third paragraph | Summary, two or three lines. |

Paragraphs are separated by a blank line, so the headline needs a blank line before and after it.

## Sections
`## Core skills` (or `## Skills`), `## Projects`, `## Experience` and `## Education` are section headings, in any order. Write them in sentence case, not capitals. A heading never ends a page on its own.

## Role line (Experience)
```
### Title · Company · Mon YYYY – Mon YYYY · place
- bullet
```
- The parts are split on ` · ` (space, middle dot, space).
- The first part is the bold title. The second is the company. The part with a year or "present" is right-aligned as the dates. Anything else, such as "remote", follows the company in small grey text.
- Use an en dash (–) in date ranges, never an em dash.
- Bullets: one or two lines each at this size, which is about 200 characters at most. A role is kept together across a page break where it fits.

## Projects
The project block, one per project:
```
### Project name · github.com/user/repo
One line on what it is.
Stack: Language, framework · database · hosting

- What you built.
- The hard decision and why.
- The measured result.
```
- The heading is the bold name. A trailing address (`github.com/...` or any `domain.tld/...`) moves to the right as a real link. Without one, write `### Project name` and nothing shows on the right.
- The first plain line after the heading is the description, in normal weight. Keep it to one line.
- A line starting with `Stack:` becomes a small grey line, even without a blank line before it.
- Three or four bullets of one or two lines each. Each project is kept whole across a page break.
- The older one-line form `- **Name**: description. github.com/user/repo` still works.

## Experience
`### Title · Organisation · Mon YYYY – Mon YYYY · place` with 0 to 2 bullets. Each role is kept whole across a page break.

## Bullets
Bullets are a real "•" character with a hanging indent, so they survive text extraction and a plain-text paste.

## Skills
```
**Languages:** TypeScript, JavaScript, Python, SQL · **Backend:** Node.js, Express, NestJS
```
Each `**Label:** items` group becomes its own row, label first. Write the groups on one line joined by ` · `, or one group per line. Keep each row to one line, about 95 characters.

## Education
```
**Degree** · School (country, accreditation) · CGPA x/y · conferred Month YYYY
```
A paragraph that starts with bold text, contains ` · ` and has a year is laid out like a role line, with the date on the right. Plain paragraphs after it, such as courses, render as normal text.

## Plain-text safety
- One column only, no tables, no icons. The PDF text reads top to bottom, and each skill row reads label then items.
- One accent colour, dark enough to print as grey.
- Check after every render: open the PDF, then copy the text out with `pdftotext -raw file.pdf -`. It should read in page order.
