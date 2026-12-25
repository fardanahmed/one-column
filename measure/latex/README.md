# Do LaTeX resume templates come out right?

The same made-up resume in ten LaTeX templates, thirteen files, read in the eleven ways of [the first measurement](../README.md): eight programs, three of them in two modes. Taken were the English resume templates with more than 1,000 stars on GitHub on 25 December 2026, each as it was that day.

## Result, 25 December 2026

In how many of the eleven everything was right:

| File | Template | Stars | Built with | Text | Dates | Contact |
|---|---|---|---|---|---|---|
| `sb2nov` | [sb2nov/resume](https://github.com/sb2nov/resume) | 7,108 | pdfLaTeX | 11 | 11 | 11 |
| `moderncv-classic` | [moderncv](https://github.com/moderncv/moderncv), classic | 1,015 | pdfLaTeX | 11 | 11 | 10 |
| `jake` | [jakegut/resume](https://github.com/jakegut/resume), "Jake's resume" | 2,830 | pdfLaTeX | 11 | 10 | 11 |
| `moderncv-banking` | moderncv, banking |  | pdfLaTeX | 11 | 8 | 10 |
| `mcdowell` | [mcdowell-cv](https://github.com/dnl-blkv/mcdowell-cv) | 2,723 | LuaLaTeX | 9 | 9 | 7 |
| `billryan` | [billryan/resume](https://github.com/billryan/resume) | 11,621 | XeLaTeX | 9 | 10 | 10 |
| `moderncv-contemporary` | moderncv, contemporary |  | pdfLaTeX | 9 | 7 | 9 |
| `latexcv-classic` | [latexcv](https://github.com/jankapunkt/latexcv), classic | 3,379 | pdfLaTeX | 8 | 7 | 9 |
| `yaac` | [YAAC](https://github.com/darwiin/yaac-another-awesome-cv) | 1,057 | LuaLaTeX | 7 | 7 | 8 |
| `latexcv-sidebar` | latexcv, sidebar |  | pdfLaTeX | 6 | 10 | 10 |
| `altacv` | [AltaCV](https://github.com/liantze/AltaCV) | 1,592 | pdfLaTeX | 5 | 8 | 9 |
| `deedy` | [Deedy-Resume](https://github.com/deedy/Deedy-Resume) | 5,067 | XeLaTeX | 5 | 7 | 9 |
| `awesome-cv` | [Awesome-CV](https://github.com/posquit0/Awesome-CV) | 29,147 | LuaLaTeX | 0 | 5 | 8 |

**Text**: all 19 sentences, job titles, companies and skills are whole and stand under their own heading. A heading counts when it has a line to itself, or a wide gap after it. An icon in front of it is fine. **Dates**: nothing stands between a job and its date. **Contact**: name, mail, phone, place and GitHub name are whole.

- **One is right everywhere:** `sb2nov`. Two more miss a single thing. In `jake` pdftotext puts the dates in the wrong place, and in `moderncv-classic` pypdf in layout mode writes "AlexRivera".
- **Awesome-CV loses its hyphens in all eleven.** The one in "queue-lite" comes out as a soft hyphen (U+00AD), a sign nobody sees, and PDF.js leaves it out: "queuelite". A search for "queue-lite" finds nothing. The sample PDF in its own repository has it too. In the font, Source Sans 3, the hyphen shares its shape with the soft hyphen and two more signs, and luaotfload in its HarfBuzz mode writes the wrong one of them into the PDF. The lines called `KEEP_HYPHENS` in [build.py](build.py) mend that (`awesome-cv-hyphens`), and at 150 dpi not one pixel of the page is different. `Renderer=Node` in the class brings the hyphens back too, but then "Backend Developer" is read as "BACKEND DEVELOPER".
- **LaTeX writes no spaces.** None of the thirteen files has a single one. The next word just stands further right, and the reader has to guess. pdfplumber, as it comes, writes "BuilttheparceltrackingAPIinGo" for eight of the thirteen, pypdf for the two built with LuaLaTeX and Source Sans. In pdfLaTeX one line switches real spaces on: `\AddToHook{begindocument}{\pdfinterwordspaceon}`. With it pdfplumber goes from 2 right pieces to 19 in `latexcv-classic-spaces`, but pdfminer.six, which guesses well, falls from 16 to 12.
- **Icons can become words.** `yaac` comes out as "SUITCASE EXPERIENCE", "GRADUATION-CAP EDUCATION" and "MOBILE-ALT +1 555 0100". Ten of the eleven give at least one icon back by its name in the font.
- **Two columns** (`altacv`, `deedy`, `latexcv-sidebar`) come out in order when a program follows the file, and mixed when it goes by the place on the page. That is the same as in the first measurement.
- **A date at the right edge can move behind the whole job.** pdftotext does that with `jake`: title, company, three sentences, then the date. In `moderncv-banking`, `latexcv-classic` and `awesome-cv` it puts both dates behind both jobs.
- **A name can fall apart.** The one in `mcdowell` has wide letters, and three programs read "A L E X R I V E R A".
- PyMuPDF with `sort=True` drops joined letters: "Cut the time to fnd a fle".

## Every number

Pieces of 19, dates of 2, contacts of 5.

| File | PDF.js | pdfminer.six | pdfplumber | pypdf | pypdf, layout | PyMuPDF | PyMuPDF, sorted | PDFium | pdftotext | pdftotext, layout | Apache Tika |
|---|---|---|---|---|---|---|---|---|---|---|---|
| `altacv-spaces` | 19 2 5 | 19 2 5 | 4 1 5 | 19 2 5 | 6 2 5 | 19 2 5 | 9 1 4 | 19 2 5 | 18 2 5 | 9 1 5 | 15 2 5 |
| `altacv` | 19 2 5 | 19 2 5 | 3 0 4 | 19 2 5 | 6 2 5 | 19 2 5 | 9 1 4 | 19 2 5 | 18 2 5 | 9 1 5 | 15 2 5 |
| `awesome-cv-hyphens` | 19 2 5 | 19 0 5 | 2 0 4 | 5 0 5 | 5 0 5 | 19 2 3 | 18 2 3 | 19 2 5 | 19 0 5 | 19 1 5 | 19 2 5 |
| `awesome-cv` | 17 2 5 | 17 0 5 | 0 0 4 | 3 0 5 | 3 0 5 | 17 2 3 | 16 2 3 | 17 2 5 | 17 0 5 | 17 1 5 | 17 2 5 |
| `billryan` | 19 2 5 | 19 2 5 | 2 0 5 | 19 2 5 | 19 2 5 | 19 2 5 | 17 2 4 | 19 2 5 | 19 2 5 | 19 2 5 | 19 2 5 |
| `deedy` | 19 2 5 | 19 2 5 | 2 0 4 | 19 2 5 | 7 1 5 | 19 2 5 | 12 1 4 | 17 2 5 | 19 2 5 | 12 1 5 | 18 2 5 |
| `jake` | 19 2 5 | 19 2 5 | 19 2 5 | 19 2 5 | 19 2 5 | 19 2 5 | 19 2 5 | 19 2 5 | 19 0 5 | 19 2 5 | 19 2 5 |
| `latexcv-classic-spaces` | 19 2 5 | 12 1 5 | 19 2 4 | 19 2 5 | 19 2 5 | 19 2 5 | 17 2 4 | 19 2 5 | 19 0 5 | 19 1 5 | 19 2 5 |
| `latexcv-classic` | 19 2 5 | 16 1 5 | 2 0 4 | 19 2 5 | 19 2 5 | 19 2 5 | 17 2 4 | 19 2 5 | 19 0 5 | 19 1 5 | 19 2 5 |
| `latexcv-sidebar` | 19 2 5 | 19 2 5 | 3 0 4 | 19 2 5 | 14 2 5 | 19 2 5 | 14 2 5 | 19 2 5 | 17 2 5 | 13 2 5 | 19 2 5 |
| `mcdowell` | 19 2 4 | 19 0 4 | 2 0 4 | 19 2 5 | 19 2 5 | 19 2 5 | 19 2 5 | 19 2 4 | 17 2 5 | 19 2 5 | 19 2 5 |
| `moderncv-banking` | 19 2 5 | 19 0 5 | 19 2 5 | 19 2 5 | 19 2 4 | 19 2 5 | 19 2 5 | 19 2 5 | 19 0 5 | 19 1 5 | 19 2 5 |
| `moderncv-classic` | 19 2 5 | 19 2 5 | 19 2 5 | 19 2 5 | 19 2 4 | 19 2 5 | 19 2 5 | 19 2 5 | 19 2 5 | 19 2 5 | 19 2 5 |
| `moderncv-contemporary` | 19 2 5 | 12 0 5 | 19 2 4 | 19 2 5 | 19 0 4 | 19 2 5 | 18 2 5 | 19 2 5 | 19 0 5 | 19 1 5 | 19 2 5 |
| `sb2nov` | 19 2 5 | 19 2 5 | 19 2 5 | 19 2 5 | 19 2 5 | 19 2 5 | 19 2 5 | 19 2 5 | 19 2 5 | 19 2 5 | 19 2 5 |
| `yaac` | 19 2 5 | 19 2 5 | 2 0 4 | 2 0 3 | 2 0 3 | 19 2 5 | 18 2 5 | 19 2 5 | 19 0 5 | 19 2 5 | 19 2 5 |

`-spaces` and `-hyphens` are the two attempts to mend it, not templates.

## What this does not show

- No applicant tracking system was tested. Which reader each of them uses is mostly not public.
- One short resume on one page. The headings are the usual ones, in the order Experience, Projects, Skills, Education.
- Three things had to be changed. `mcdowell` stops with an error in the LaTeX of November 2026, also with its own sample, so it was built with the LaTeX of June 2025. In `moderncv-contemporary` the date column is wider, or the dates run off the paper. `moderncv-classic` and `-banking` are the sample with another style name.
- Left out: templates in Chinese, collections of templates, and tools that write LaTeX for you.

## Run it

```bash
pip install -r measure/requirements.txt
python measure/latex/build.py   # needs git and TeX Live 2026
python measure/latex/count.py   # needs pdftotext on the path
```

`resumes` holds the resume in the commands of each template. `build.py` fetches the template at a fixed commit, keeps everything before its sample text and adds ours. Nothing of the templates is copied into this repository. The PDFs are in [files](files), what every reader gave back is in [output](output).
