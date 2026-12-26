# One Column

See the order in which software reads your resume, and write one that reads straight down.

**[Try it](https://fardanahmed.github.io/one-column/)** (free, no account)

<img src="docs/two-columns.gif" width="486" height="608" alt="Two projects side by side on a resume. As a slider is dragged, the text that software gets comes out below, with the lines of both projects mixed.">

Job sites and hiring software take the text out of your PDF in some order. In a
one-column resume that order is simple. In two columns it jumps, and words from
both sides can end up in one sentence. You can't see that when you look at the
PDF, so this page draws it.

## What it does

- **Check a PDF.** It draws a line through the text in the order it is stored,
  shows the text that comes out, and lists what to fix. What has a place on the
  page gets a number there.
- **Write a resume.** Plain text on one side, the finished page on the other.
  "Save as PDF" uses your browser's own print window.
- **Keep it private.** There is no server. The page's security policy also stops
  it from sending anything anywhere, and a test checks that.

It gives no score. Nobody outside a company knows how its software ranks people.

## What it looks for

| In any PDF | In a resume written here |
|---|---|
| jumps back up the page | jobs without dates |
| lines that run across two columns | jobs that end before they start |
| icons that come out as nonsense or as words | jobs that are not newest first |
| no text at all (a scan) | bullets longer than two lines |
| missing email, phone or usual headings | text that is not filled in yet |

## How it works

Plain HTML, CSS and JavaScript. Nothing is compiled.

- `site/resume.js` turns the text into HTML and finds the problems. No browser needed.
- `site/file.js` looks at the first bytes of a file, because a name can say anything.
- `site/pdf.js` reads a PDF with [PDF.js](https://mozilla.github.io/pdf.js/) and works out lines, columns and jumps.
- `site/app.js` is the page. It shows the sample, your PDF, or the text you write,
  always in the same place. The preview of your text is one long text in CSS
  columns, each as wide as a printed page, so the browser splits the pages for me.
- `examples/` is the resume on the first screen. Nothing about it is typed by hand:
  `npm run example` prints it, checks it with the page itself and keeps the answer,
  and `build.js` writes that into the page. A test checks the kept answer again.

## Run it

You need Node.js 22 or newer.

```bash
git clone https://github.com/fardanahmed/one-column.git
cd one-column
npm install
npm start          # http://localhost:4173
```

## Tests

```bash
npm test                          # 45 tests of the rules
npx playwright install chromium   # once
npm run test:browser              # 44 tests in a real browser
```

The one I care about most writes a resume, saves it as a PDF, reads that PDF back
and expects the same words in the same order.

## Limits

- The line shows the order in the file. Some software sorts the text by position
  instead, so another program can read the same PDF differently. [I tried eleven
  ways of reading on eight files](measure).
- It finds columns by the gaps between words. An unusual layout can fool it.
- It looks for English headings, and at the first six pages. It says so when a PDF has more.
- Urdu, Arabic and Hebrew lines are read by position, not in the order of the file,
  because programs store them from either side. A letter that a program borrows from
  a second font can still end up in the wrong place.
- Made for A4 paper. The tests run in Chrome. I tried the same files by hand in
  Firefox and in WebKit, the engine of Safari.

## License

MIT. The page also carries [PDF.js](https://github.com/mozilla/pdf.js) (Apache 2.0)
with its decoders for scans, and the fonts [Carlito](https://fontsource.org/fonts/carlito)
and [Lexend](https://fontsource.org/fonts/lexend) (both OFL 1.1).
