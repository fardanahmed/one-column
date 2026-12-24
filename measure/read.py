"""Reads every file in files/ with every reader and counts what stayed whole: python read.py

A piece is one line of resume.json: a job, a sentence, a contact line. It is whole when the reader gives all its words
one after the other. Line breaks and spaces do not matter. A heading is kept when its own first piece comes right after it."""

import json
import re
import shutil
import subprocess
import sys
from importlib.metadata import version
from pathlib import Path

import pdfplumber
import pymupdf
import pypdf
import pypdfium2
from pdfminer.high_level import extract_text

HERE = Path(__file__).parent
R = json.loads((HERE / "resume.json").read_text(encoding="utf-8"))
SECTIONS = R["left"] + R["right"]
PIECES = [R["name"]] + [line for _, lines in SECTIONS for line in lines]


def run(*command):
    return subprocess.run(command, capture_output=True, check=True).stdout.decode("utf-8", "replace")


def plumber(path, **how):
    with pdfplumber.open(path) as pdf:
        return "\n".join(page.extract_text(**how) or "" for page in pdf.pages)


def mupdf(path, **how):
    with pymupdf.open(path) as doc:
        return "\n".join(page.get_text(**how) for page in doc)


def pdfium(path):
    doc = pypdfium2.PdfDocument(path)
    return "\n".join(page.get_textpage().get_text_range() for page in doc)


def reader(path, **how):
    return "\n".join(page.extract_text(**how) for page in pypdf.PdfReader(path).pages)


READERS = {
    "PDF.js": lambda p: run("node", str(HERE / "pdfjs.mjs"), str(p)),
    "pdfminer.six": lambda p: extract_text(str(p)),
    "pdfplumber": plumber,
    "pypdf": reader,
    "pypdf, layout": lambda p: reader(p, extraction_mode="layout"),
    "PyMuPDF": mupdf,
    "PyMuPDF, sorted": lambda p: mupdf(p, sort=True),
    "PDFium": pdfium,
    "pdftotext": lambda p: run("pdftotext", "-enc", "UTF-8", str(p), "-"),
    "pdftotext, layout": lambda p: run("pdftotext", "-enc", "UTF-8", "-layout", str(p), "-"),
}
JAR = HERE / "tika-app.jar"
if JAR.exists():
    READERS["Apache Tika"] = lambda p: run("java", "-jar", str(JAR), "--text", "--encoding=UTF-8", str(p))


def flat(text):
    return re.sub(r"\s+", " ", text.replace("\u00ad", "").replace("\ufb01", "fi").replace("\ufb02", "fl")).strip()


def judge(text):
    text = flat(text)
    whole = [p for p in PIECES if p in text]
    heads = [h for h, lines in SECTIONS if re.search(rf"{re.escape(h)} {re.escape(lines[0][:12])}", text)]
    words = {w for p in PIECES for w in p.split()}
    there = {w for w in words if w in text}
    return {"whole": len(whole), "headings": len(heads), "words": round(len(there) / len(words), 3), "broken": [p for p in PIECES if p not in whole]}


def main():
    out = {}
    for path in sorted((HERE / "files").glob("*.pdf")):
        out[path.stem] = {}
        for name, read in READERS.items():
            text = read(path).replace("\r\n", "\n")
            folder = HERE / "output" / path.stem
            folder.mkdir(parents=True, exist_ok=True)
            (folder / (name.replace(", ", "-") + ".txt")).write_text(text, encoding="utf-8", newline="\n")
            out[path.stem][name] = judge(text)
    about = {"pieces": len(PIECES), "headings": len(SECTIONS), "python": sys.version.split()[0],
             **{p: version(p) for p in ("pdfminer.six", "pdfplumber", "pypdf", "PyMuPDF", "pypdfium2")}}  # fmt: skip
    (HERE / "results.json").write_text(json.dumps({"about": about, "files": out}, indent=1, ensure_ascii=False), encoding="utf-8", newline="\n")
    names = list(out)
    print("| Reader | " + " | ".join(names) + " |\n|---|" + "---|" * len(names))
    for r in READERS:
        print(f"| {r} | " + " | ".join(f"{out[n][r]['whole']} ({out[n][r]['headings']})" for n in names) + " |")
    fine = [r for r in READERS if all(out[n][r]["whole"] == len(PIECES) and out[n][r]["headings"] == len(SECTIONS) for n in names if n != "doc-rows")]
    print("\nEverything right except in doc-rows:", ", ".join(fine))
    print(f"Whole pieces of {len(PIECES)}, and in brackets headings of {len(SECTIONS)} that are followed by their own text.")


if __name__ == "__main__":
    assert judge("\n".join([R["name"]] + [x for h, lines in SECTIONS for x in (h, *lines)]))["whole"] == len(PIECES)
    main()
