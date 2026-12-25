"""Puts the same resume into ten LaTeX templates: python build.py

Takes each template as it was at one commit, keeps everything before its own sample text, and adds resumes/<name>.tex.
Needs git and TeX Live."""

import re
import shutil
import subprocess
import sys
from pathlib import Path

HERE = Path(__file__).parent
WORK = HERE / "work"

# Its table package stops with an error in the LaTeX of November 2026, in the author's own sample too.
OLDER = {"\\documentclass": "\\RequirePackage[2025-06-01]{latexrelease}\n\\documentclass"}

# With the width it starts with, the dates run off the paper. This is the line the sample keeps for it.
WIDER = {r"%\setlength{\hintscolumnwidth}{3cm}": r"\setlength{\hintscolumnwidth}{4.6cm}"}

# Two attempts to mend what the readers found. pdfTeX can write real spaces between words, it only has to be told.
SPACES = {"\n\\documentclass": "\n\\AddToHook{begindocument}{\\pdfinterwordspaceon}\n\\documentclass"}
# In Source Sans 3 the hyphen, the soft hyphen and two more signs share one glyph, and the font loader remembers the wrong one.
KEEP_HYPHENS = r"""
\directlua{luatexbase.add_to_callback("luaotfload.patch_font_unsafe", function(font)
  local data = type(font) == "table" and font.hb and font.hb.shared
  local hyphen = data and data.unicodes[0x2D]
  if hyphen then data.nominals[hyphen] = 0x2D end
end, "a hyphen stays a hyphen")}
\documentclass"""
HYPHENS = {"\n\\documentclass": KEEP_HYPHENS}

# file: (repository, commit, its sample file, where the sample text starts, program its author names, changes)
TEMPLATES = {
    "awesome-cv": ("posquit0/Awesome-CV", "dfe863541ccc6ea624c48338a7ce550494530b31", "examples/resume.tex", r"\name{", "lualatex", {}),
    "billryan": ("billryan/resume", "eadc3955cf006254dc8f2419e971fbe3f5bab413", "resume.tex", r"\begin{document}", "xelatex", {}),
    "sb2nov": ("sb2nov/resume", "7b70fe14876f97180034787f2a7f661597416a17", "sourabh_bajaj_resume.tex", r"\begin{document}", "pdflatex", {}),
    "deedy": ("deedy/Deedy-Resume", "6d06ba7d8eee5fb8870bb00cb13a777f2083aa18", "OpenFonts/deedy_resume-openfont.xtx", r"\begin{document}", "xelatex", {}),
    "latexcv-classic": ("jankapunkt/latexcv", "c4284b2ac9d20ba751e272fc805bb00accc6f1a8", "classic/main.tex", r"\begin{document}", "pdflatex", {}),
    "latexcv-sidebar": ("jankapunkt/latexcv", "c4284b2ac9d20ba751e272fc805bb00accc6f1a8", "sidebar/main.tex", r"\begin{document}", "pdflatex", {}),
    "jake": ("jakegut/resume", "3e64a933141a7cda3a328f0743f73a201628a4ba", "resume.tex", r"\begin{document}", "pdflatex", {}),
    "mcdowell": ("dnl-blkv/mcdowell-cv", "b7e2d271c64814ee02b3505b191389c8df614035", "McDowell_CV_Template.tex", r"\name{", "lualatex", OLDER),
    "moderncv-classic": ("moderncv/moderncv", "10c5a416718489d486fe6276b332d48755a98d29", "template.tex", r"\name{", "pdflatex", {"{contemporary}": "{classic}"}),
    "moderncv-banking": ("moderncv/moderncv", "10c5a416718489d486fe6276b332d48755a98d29", "template.tex", r"\name{", "pdflatex", {"{contemporary}": "{banking}"}),
    "moderncv-contemporary": ("moderncv/moderncv", "10c5a416718489d486fe6276b332d48755a98d29", "template.tex", r"\name{", "pdflatex", WIDER),
    "altacv": ("liantze/AltaCV", "91373530c55843533a4de12a29d28896f9b14c0d", "sample.tex", r"\begin{document}", "pdflatex", {}),
    "yaac": ("darwiin/yaac-another-awesome-cv", "31dcdba2e0ead49edd665a7c601d60f555d20341", "example/cv.tex", r"\name{", "lualatex", {}),
    "awesome-cv-hyphens": ("posquit0/Awesome-CV", "dfe863541ccc6ea624c48338a7ce550494530b31", "examples/resume.tex", r"\name{", "lualatex", HYPHENS),
    "altacv-spaces": ("liantze/AltaCV", "91373530c55843533a4de12a29d28896f9b14c0d", "sample.tex", r"\begin{document}", "pdflatex", SPACES),
    "latexcv-classic-spaces": ("jankapunkt/latexcv", "c4284b2ac9d20ba751e272fc805bb00accc6f1a8", "classic/main.tex", r"\begin{document}", "pdflatex", SPACES),
}


def template(repo, commit):
    folder = WORK / repo.replace("/", "--")
    if not folder.exists():
        subprocess.run(["git", "init", "-q", folder], check=True)
        subprocess.run(["git", "-C", folder, "fetch", "-q", "--depth", "1", f"https://github.com/{repo}", commit], check=True)
        subprocess.run(["git", "-C", folder, "checkout", "-q", "FETCH_HEAD"], check=True)
    return folder


def resume(name):
    """resumes/moderncv.tex serves moderncv-classic, moderncv-banking and moderncv-contemporary."""
    return next(p for p in (HERE / "resumes" / f"{n}.tex" for n in (name, name.rpartition("-")[0], name.split("-")[0])) if p.exists())


def build(name):
    repo, commit, sample, start, program, changes = TEMPLATES[name]
    root = template(repo, commit)
    text = (root / sample).read_text(encoding="utf-8")
    # Two of them keep the class in the root, and only a link beside the sample.
    folder = root if next(root.glob("*.cls"), None) else (root / sample).parent
    text = text[: re.search("^" + re.escape(start), text, re.M).start()]
    for old, new in changes.items():
        assert old in text, (name, old)
        text = text.replace(old, new)
    own = resume(name)
    (folder / f"our-{name}.tex").write_text(text + own.read_text(encoding="utf-8"), encoding="utf-8", newline="\n")
    for _ in range(2):  # the second run knows the widths the first one found
        done = subprocess.run([program, "-interaction=nonstopmode", "-no-shell-escape", f"our-{name}.tex"], cwd=folder, capture_output=True)
    log = done.stdout.decode("utf-8", "replace")
    faults = [line for line in log.splitlines() if line.startswith("!")]
    made = folder / f"our-{name}.pdf"
    if faults or not made.exists():
        return print(name, "FAILED", *faults[:4], sep="\n  ")
    (HERE / "files").mkdir(exist_ok=True)
    shutil.copy(made, HERE / "files" / f"{name}.pdf")
    print(name, "ok")


if __name__ == "__main__":
    for name in sys.argv[1:] or TEMPLATES:
        build(name)
