# Does software read two columns wrong?

One made-up resume, eight files, eleven ways of getting the text out of a PDF. The words come from [resume.json](resume.json), so every file says the same.

## Result, 24 December 2026

The first number is how many of 16 pieces stayed whole: a job, a sentence, a contact line. The number in brackets is how many of 5 headings are followed by their own text.

| Reader | doc-columns | doc-one-column | doc-rows | doc-table | doc-text-box | web-one-column | web-side-by-side | web-table |
|---|---|---|---|---|---|---|---|---|
| PDF.js | 16 (5) | 16 (5) | 16 (1) | 16 (5) | 16 (5) | 16 (5) | 16 (5) | 16 (5) |
| pdfminer.six | 16 (4) | 16 (5) | 16 (2) | 16 (3) | 16 (2) | 16 (5) | 16 (2) | 16 (2) |
| pdfplumber | 14 (2) | 16 (5) | 15 (0) | 14 (1) | 16 (1) | 16 (5) | 15 (1) | 15 (1) |
| pypdf | 16 (5) | 16 (5) | 16 (1) | 16 (5) | 16 (5) | 16 (5) | 16 (5) | 16 (5) |
| pypdf, layout | 14 (2) | 16 (5) | 15 (0) | 12 (1) | 16 (1) | 16 (5) | 15 (1) | 15 (1) |
| PyMuPDF | 16 (5) | 16 (5) | 16 (1) | 16 (5) | 16 (5) | 16 (5) | 16 (5) | 16 (5) |
| PyMuPDF, sorted | 14 (2) | 16 (5) | 15 (0) | 14 (1) | 16 (1) | 16 (5) | 16 (1) | 16 (1) |
| PDFium | 16 (5) | 16 (5) | 16 (1) | 16 (5) | 16 (5) | 16 (5) | 16 (5) | 16 (5) |
| pdftotext | 16 (5) | 16 (5) | 16 (5) | 16 (5) | 16 (5) | 16 (5) | 16 (5) | 16 (5) |
| pdftotext, layout | 13 (1) | 16 (5) | 13 (1) | 13 (1) | 13 (1) | 16 (5) | 12 (0) | 12 (0) |
| Apache Tika | 16 (5) | 16 (5) | 16 (1) | 16 (5) | 16 (5) | 16 (5) | 16 (5) | 16 (5) |

- **One column is right everywhere.**
- **Six of the eleven also get five of the six two-column files right**: PDF.js, pypdf, PyMuPDF, PDFium, pdftotext and Apache Tika.
- **The other five mix the columns in every two-column file.** They go by where the text stands on the page, so a line on the left meets the line beside it. The two layout modes draw the page with spaces: a person still sees two columns there, a program that reads line by line does not.
- **`doc-rows` breaks ten of eleven.** It is a table with one row for each line. The file itself stores left, right, left, right. Only pdftotext puts it back in order.
- No reader lost a word. What breaks is the order.

Written in LaTeX? [The same test with ten LaTeX templates](latex/README.md).

## Which fields does a form filler find? 25 December 2026

Some job pages fill in their form from the resume. The parser inside [OpenResume](https://github.com/xitanggg/open-resume) (commit 4f8255a) works like that: it looks for jobs, projects and schools by headings, bold letters and the space between lines. One made-up resume with two jobs, two projects and one degree, printed in nine ways:

| Printed | Job titles | Projects | School |
| --- | --- | --- | --- |
| as One Column prints it | 2 of 2 | 2 of 2 | found |
| headings in capitals | 2 of 2 | 2 of 2 | found |
| joined letters on | 2 of 2 | 2 of 2 | found |
| company behind the job title | **0 of 2** | 2 of 2 | found |
| school and grade in one line | 2 of 2 | 2 of 2 | **lost** |
| no gap between two projects | 2 of 2 | **4**, two are not projects | found |
| Projects start on page 2 | 2 of 2 and a wrong third job | **0 of 2** | found |
| other words for the headings | **0 of 2** | **0 of 2** | found |
| two columns | 2 of 2 | 2 of 2 | found, but as a second degree |

Until this day One Column printed the company behind the job title. Now it has a line of its own.

All answers are in [fields.json](fields.json), the files in [fields](fields). The parser gives the same answers with its own version of the PDF library (3.7.107) and with the one used here. This is one parser. Others look for other things.

```sh
git clone https://github.com/xitanggg/open-resume ../open-resume
git -C ../open-resume checkout 4f8255a2c763479837f69f1dccf2a3338730cd79
npm run build && node measure/fields.mjs ../open-resume
```

## The files

| File | How it was made |
|---|---|
| `web-one-column`, `web-side-by-side`, `web-table` | HTML printed by Chromium: one column, a CSS grid, a table with two cells |
| `doc-one-column`, `doc-columns`, `doc-table`, `doc-text-box`, `doc-rows` | Word files turned into PDF by LibreOffice: one column, a section with two columns, a table with two cells, a text box beside the text, a table with one row for each line |

They are in [files](files). What every reader gave back is in [output](output), the counts are in [results.json](results.json).

## What this does not show

- No applicant tracking system was tested. Which reader each of them uses, and what it does with the text afterwards, is mostly not public.
- One short resume on one page. Design tools store text in an order of their own, and none was tested.
- LibreOffice made the PDFs, not Word.

## Run it

```bash
npm ci
pip install -r measure/requirements.txt
python measure/make.py   # needs LibreOffice
python measure/read.py   # needs pdftotext on the path
```

`CHROME` can name a Chromium that is already there. Apache Tika takes part when `tika-app.jar` is in this folder. Used here: Tika 3.4.0, PDF.js 6.5.438, pdftotext 4.06 from Xpdf (the one from Poppler is another program).
