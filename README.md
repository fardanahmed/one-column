# md-resume-pdf

Write your resume in Markdown. Get a clean, readable PDF.

One Python file, no packages to install. It uses the Edge or Chrome you already have to print the PDF.

![Sample resume](docs/sample-resume.png)

## Use it

```
python render.py examples/sample-resume.md resume.pdf
```

It writes `resume.pdf` and the `resume.html` it printed from.

Put this as the first line of the file to get the resume layout:

```
<!-- layout: resume -->
```

Without that line you get a plain document: headings, lists, tables, links. That is handy for plans and notes.

## What the resume layout does

- Big name, then one headline line, then a short summary.
- Each job on one line: bold title, company, and the dates on the right.
- Projects with their repo link on the right.
- Skills as short labelled rows.
- A heading never ends a page on its own.
- One column, real text and real links, so applicant-tracking systems read it in order.

[LAYOUT.md](LAYOUT.md) shows which Markdown makes which part.

## Needs

- Python 3.9 or newer.
- Microsoft Edge or Google Chrome (or Chromium). The script finds the usual install paths. If yours is somewhere else, set `RENDER_BROWSER` to its full path.

## Check the output

Open the PDF and look at it. Then copy the text out and make sure it reads top to bottom:

```
pdftotext -raw resume.pdf -
```

## Tests

```
python -m unittest discover tests
```

## Limits

- A small Markdown subset: `#` to `###` headings, `-` and `1.` lists, tables, bold, code, links. No nested lists.
- A4 paper.

## License

MIT. See [LICENSE](LICENSE).
