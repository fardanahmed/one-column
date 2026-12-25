"""Reads every file in files/ with every reader of ../read.py and counts what came out right: python count.py

A piece is a sentence, a job title, a company or a line of skills. It is right when it is whole and the last heading
before it is its own. A date is right when nothing else stands between it and its job."""

import json
import re
import sys
import unicodedata
from pathlib import Path

HERE = Path(__file__).parent
sys.path.insert(0, str(HERE.parent))
from build import resume  # noqa: E402
from read import READERS  # noqa: E402

JOBS = [("Backend Developer", "Example Logistics", "March 2024"), ("Junior Developer", "Sample Bakery", "June 2022")]
SECTIONS = {
    "Experience": [
        "Backend Developer",
        "Example Logistics",
        "Built the parcel tracking API in Go. Answers came back in 120 ms instead of 480 ms",
        "Wrote 210 automated tests and a load test that runs before every release",
        "Moved nightly batch jobs to a queue, so one failed job no longer stops the rest",
        "Junior Developer",
        "Sample Bakery",
        "Built the order system for three shops in Python and PostgreSQL",
        "Added daily backups with a restore test every month",
        "Cut the time to find a file in the office archive from four minutes to ten seconds",
    ],
    "Projects": [
        "queue-lite",
        "A small job queue on top of PostgreSQL that tries again when a job fails",
        "status-page",
        "Reads health checks from a file and builds one plain HTML page",
    ],
    "Skills": ["Python, Go and TypeScript", "PostgreSQL and Redis", "Docker, GitHub Actions"],
    "Education": ["BSc Computer Science", "Example State University"],
}
CONTACT = ["Alex Rivera", "alex.rivera@example.com", "+1 555 0100", "alexrivera", "Springfield"]
PIECES = [(head, piece) for head, pieces in SECTIONS.items() for piece in pieces]
JOINED = re.compile("[\ufb00-\ufb06]")


def flat(text):
    """One line, small letters. Joined letters are taken apart here and counted on their own."""
    text = unicodedata.normalize("NFKC", text.replace("\u00ad", ""))
    return re.sub(r"\s+", " ", re.sub("[\u2010\u2011]", "-", text)).strip().lower()


def judge(raw, own=""):
    text = flat(raw)
    # A heading has a line of its own, or a wide gap after it. An icon may stand before it, also as a word: "SUITCASE EXPERIENCE".
    heads, before = [], ""
    for line in re.split(r"(\n|\s{3,})", raw):
        words = re.sub(r"[^a-z -]", "", flat(line)).split()
        if words and len(words) < 3 and words[-1].title() in SECTIONS and (len(words) == 1 or words[0].title() not in SECTIONS):
            heads.append((len(flat(before)), words[-1].title()))
        before += line
    right, broken, elsewhere = 0, [], []
    for head, piece in PIECES:
        spots = [m.start() for m in re.finditer(re.escape(flat(piece)), text)]
        if not spots:
            broken.append(piece)
        elif any(next((h for where, h in reversed(heads) if where <= at), None) == head for at in spots):
            right += 1
        else:
            elsewhere.append(piece)
    marks = {flat(x) for x in [p for _, p in PIECES] + [d for *_, d in JOBS]}
    order = [p for _, p in sorted((m.start(), p) for p in marks for m in re.finditer(re.escape(p), text))]
    threes = [set(order[i : i + 3]) for i in range(len(order))]
    dates = sum({flat(x) for x in job} in threes for job in JOBS)
    odd = sorted({c for c in raw if unicodedata.category(c) in ("Co", "Cn", "Cc") and c not in "\n\r\t\f"})
    return {
        "right": right,
        "dates": dates,
        "contact": sum(flat(c) in text for c in CONTACT),
        "broken": broken,
        "elsewhere": elsewhere,
        "joined": sorted(set(JOINED.findall(raw))),
        "soft hyphens": raw.count("\u00ad"),
        "odd": [f"U+{ord(c):04X}" for c in odd],
        # Words nobody wrote: what is left of icons, and words that ran together.
        "not written": sorted(set(re.findall(r"[a-z][a-z-]+", text)) - set(re.findall(r"[a-z][a-z-]+", flat(own)))),
    }


def main():
    out = {}
    for path in sorted((HERE / "files").glob("*.pdf")):
        out[path.stem] = {}
        for name, read in READERS.items():
            text = read(path).replace("\r\n", "\n")
            folder = HERE / "output" / path.stem
            folder.mkdir(parents=True, exist_ok=True)
            (folder / (name.replace(", ", "-") + ".txt")).write_text(text, encoding="utf-8", newline="\n")
            out[path.stem][name] = judge(text, resume(path.stem).read_text(encoding="utf-8"))
    (HERE / "results.json").write_text(json.dumps(out, indent=1, ensure_ascii=False), encoding="utf-8", newline="\n")
    print(f"| {len(PIECES)} pieces, 2 dates, {len(CONTACT)} contacts | " + " | ".join(READERS) + " |\n|---|" + "---|" * len(READERS))
    for stem, by in out.items():
        print(f"| {stem} | " + " | ".join(f"{r['right']} {r['dates']} {r['contact']}" for r in by.values()) + " |")


if __name__ == "__main__":
    good = "\n".join(["Alex Rivera", *CONTACT] + [x for h, ps in SECTIONS.items() for x in (h, *ps)])
    good = good.replace("Example Logistics\n", "Example Logistics\nMarch 2024\n").replace("Sample Bakery\n", "Sample Bakery\nJune 2022\n")
    assert (judge(good)["right"], judge(good)["dates"], judge(good)["contact"]) == (len(PIECES), 2, len(CONTACT)), judge(good)
    assert judge(good.replace("Skills\n", ""))["right"] == len(PIECES) - 3
    main()
