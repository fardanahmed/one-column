"""Builds the same resume in eight ways: python make.py
Needs LibreOffice (soffice) for the word-processor files and Playwright's Chromium for the web ones."""

import html
import json
import shutil
import subprocess
import tempfile
from pathlib import Path

from docx import Document
from docx.enum.text import WD_BREAK
from docx.oxml import OxmlElement, parse_xml
from docx.oxml.ns import nsdecls, qn
from docx.shared import Mm, Pt

HERE = Path(__file__).parent
OUT = HERE / "files"
R = json.loads((HERE / "resume.json").read_text(encoding="utf-8"))


# In the browser


def sections(side):
    return "".join(f"<h2>{html.escape(h)}</h2>" + "".join(f"<p>{html.escape(t)}</p>" for t in lines) for h, lines in side)


STYLE = """<!doctype html><meta charset="utf-8"><style>@page{size:A4;margin:14mm}body{margin:0;font:10pt/1.45 Arial,sans-serif}
h1{margin:0;font-size:22pt}h2{margin:5mm 0 2mm;font-size:12pt}p{margin:0 0 2mm}
.grid{display:grid;grid-template-columns:55mm 1fr;gap:8mm}table{border-spacing:0}td{vertical-align:top}td:first-child{width:55mm;padding-right:8mm}</style>"""
NAME = f"<h1>{R['name']}</h1>"
WEB = {
    "web-one-column": NAME + sections(R["right"]) + sections(R["left"]),
    "web-side-by-side": f"{NAME}<div class=grid><div>{sections(R['left'])}</div><div>{sections(R['right'])}</div></div>",
    "web-table": f"{NAME}<table><tr><td>{sections(R['left'])}</td><td>{sections(R['right'])}</td></tr></table>",
}


# In the word processor


def write(where, side, first=None):
    """`where` is the document or a table cell."""
    for heading, lines in side:
        p = first or where.add_paragraph()
        first = None
        p.add_run(heading).bold = True
        for line in lines:
            where.add_paragraph(line)


def new():
    d = Document()
    d.styles["Normal"].font.size = Pt(10)
    d.styles["Normal"].font.name = "Arial"
    for s in d.sections:
        s.page_width, s.page_height = Mm(210), Mm(297)
        s.left_margin = s.right_margin = s.top_margin = s.bottom_margin = Mm(14)
    d.add_paragraph().add_run(R["name"]).font.size = Pt(22)
    return d


def one_column(d):
    write(d, R["right"] + R["left"])


def table(d):
    cells = d.add_table(1, 2).rows[0].cells
    for cell, side, width in zip(cells, (R["left"], R["right"]), (55, 127)):
        cell.width = Mm(width)
        write(cell, side, cell.paragraphs[0])


def rows(d):
    """One table row for each line, so that left and right stay level."""
    left, right = ([(t, i == 0) for h, lines in side for i, t in enumerate([h, *lines])] for side in (R["left"], R["right"]))
    grid = d.add_table(max(len(left), len(right)), 2)
    for lines, column, width in ((left, 0, 55), (right, 1, 127)):
        for i, row in enumerate(grid.rows):
            row.cells[column].width = Mm(width)
            if i < len(lines):
                row.cells[column].paragraphs[0].add_run(lines[i][0]).bold = lines[i][1]


def columns(d):
    section = d.add_section(0)  # goes on, on the same page
    cols = section._sectPr.find(qn("w:cols"))
    for key, value in {"num": "2", "space": "450", "equalWidth": "0"}.items():
        cols.set(qn("w:" + key), value)
    for width, space in ((3118, 450), (6750, 0)):
        col = OxmlElement("w:col")
        col.set(qn("w:w"), str(width))
        col.set(qn("w:space"), str(space))
        cols.append(col)
    write(d, R["left"])
    d.paragraphs[-1].add_run().add_break(WD_BREAK.COLUMN)
    write(d, R["right"])


def text_box(d):
    """The left side is a text box that stands beside the text, as in many ready-made designs."""
    inner = "".join(
        f"<w:p><w:r><w:rPr><w:b/><w:sz w:val='20'/></w:rPr><w:t>{html.escape(h)}</w:t></w:r></w:p>"
        + "".join(f"<w:p><w:r><w:rPr><w:sz w:val='20'/></w:rPr><w:t>{html.escape(t)}</w:t></w:r></w:p>" for t in lines)
        for h, lines in R["left"]
    )
    width, height = int(Mm(55)), int(Mm(120))
    p = d.add_paragraph()
    p.add_run()._r.append(parse_xml(f"""<w:drawing {nsdecls('w', 'wp', 'a')} xmlns:wps="http://schemas.microsoft.com/office/word/2010/wordprocessingShape">
<wp:anchor distT="0" distB="0" distL="0" distR="114300" simplePos="0" relativeHeight="2" behindDoc="0" locked="0" layoutInCell="1" allowOverlap="1">
<wp:simplePos x="0" y="0"/><wp:positionH relativeFrom="margin"><wp:posOffset>0</wp:posOffset></wp:positionH>
<wp:positionV relativeFrom="paragraph"><wp:posOffset>0</wp:posOffset></wp:positionV>
<wp:extent cx="{width}" cy="{height}"/><wp:wrapSquare wrapText="right"/><wp:docPr id="1" name="Side"/>
<a:graphic><a:graphicData uri="http://schemas.microsoft.com/office/word/2010/wordprocessingShape"><wps:wsp><wps:cNvSpPr txBox="1"/>
<wps:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="{width}" cy="{height}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></wps:spPr>
<wps:txbx><w:txbxContent>{inner}</w:txbxContent></wps:txbx><wps:bodyPr lIns="0" tIns="0"/></wps:wsp></a:graphicData></a:graphic></wp:anchor></w:drawing>"""))
    write(d, R["right"], p)


WORD = {"doc-one-column": one_column, "doc-table": table, "doc-rows": rows, "doc-columns": columns, "doc-text-box": text_box}


def main():
    OUT.mkdir(exist_ok=True)
    soffice = shutil.which("soffice") or "C:/Program Files/LibreOffice/program/soffice.exe"
    with tempfile.TemporaryDirectory() as tmp:
        for name, body in WEB.items():
            (Path(tmp) / f"{name}.html").write_text(STYLE + body, encoding="utf-8")
        subprocess.run(["node", str(HERE / "print.mjs"), tmp, str(OUT)], check=True)
        for name, build in WORD.items():
            d = new()
            build(d)
            d.save(Path(tmp) / f"{name}.docx")
        subprocess.run([soffice, "--headless", f"-env:UserInstallation={Path(tmp).as_uri()}/profile", "--convert-to", "pdf", "--outdir", str(OUT),
                        *map(str, Path(tmp).glob("*.docx"))], check=True, stdout=subprocess.DEVNULL)  # fmt: skip
    print(*sorted(p.name for p in OUT.glob("*.pdf")))


if __name__ == "__main__":
    main()
