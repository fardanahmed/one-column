"""Render a small Markdown subset to HTML and PDF with headless Edge or Chrome.

Usage: python render.py <file.md> <out.pdf>
Subset: # h1, ## h2, ### h3, "- " bullets, "1. " lists, | tables |, **bold**, `code`, [text](url), blank-line paragraphs.
Resume mode: a first line `<!-- layout: resume -->` switches to the resume layout (see LAYOUT.md).
Every other document keeps the default look.
shortcut: no nested lists, add when a document needs them.
"""
import html, os, re, shutil, subprocess, sys

BROWSERS = [
    r"C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe",
    r"C:\Program Files\Microsoft\Edge\Application\msedge.exe",
    r"C:\Program Files\Google\Chrome\Application\chrome.exe",
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
    "/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge",
]
NAMES = ["microsoft-edge", "google-chrome", "google-chrome-stable", "chromium", "chromium-browser", "msedge", "chrome"]


def find_browser():
    """RENDER_BROWSER wins; then the usual install paths; then anything on PATH."""
    if os.environ.get("RENDER_BROWSER"):
        return os.environ["RENDER_BROWSER"]
    for path in BROWSERS:
        if os.path.exists(path):
            return path
    for name in NAMES:
        found = shutil.which(name)
        if found:
            return found
    sys.exit("No Edge or Chrome found. Install one, or set RENDER_BROWSER to its full path.")


CSS = """
@page{size:A4;margin:11mm 13mm}
body{font-family:Calibri,'Segoe UI',Arial,sans-serif;font-size:9.7pt;line-height:1.28;color:#1b1f23;margin:0}
h1{font-size:19pt;margin:0 0 .8mm;letter-spacing:.2px}
h2{font-size:10.4pt;text-transform:uppercase;letter-spacing:.8px;color:#1f4e63;border-bottom:1px solid #1f4e63;margin:3.4mm 0 1.4mm;padding-bottom:.4mm}
h3{font-size:10.1pt;margin:2mm 0 .6mm}
p{margin:0 0 1.3mm}
ul{margin:0 0 .8mm;padding-left:4mm}
li{margin:0 0 .4mm}
a{color:#1f4e63;text-decoration:none}
.contact{color:#444;font-size:9.6pt}
ol{margin:0 0 1.2mm;padding-left:5mm}
table{border-collapse:collapse;width:100%;margin:1.5mm 0 3mm;font-size:9.2pt}
th{text-align:left;background:#eef3f6;color:#1f4e63;border-bottom:1px solid #1f4e63;padding:1.2mm 1.8mm}
td{border-bottom:1px solid #dde3e8;padding:1.2mm 1.8mm;vertical-align:top}
"""

# Resume layout: one column, 10.5 pt body, one accent (#1f4e63, prints as dark grey), real text only.
RESUME_CSS = """
@page{size:A4;margin:14mm 16mm 13mm}
body{font-family:Calibri,'Segoe UI',Arial,sans-serif;font-size:10.5pt;line-height:1.38;color:#1b1f23;margin:0}
a{color:inherit;text-decoration:none}
h1{font-size:23pt;font-weight:700;line-height:1.1;margin:0;letter-spacing:.1px}
.contact{margin:1.6mm 0 0;font-size:10pt;color:#4a525a}
.contact a{color:#1f4e63}
.headline{margin:4mm 0 0;font-size:12pt;font-weight:600;color:#1f4e63;line-height:1.3}
.summary{margin:1.6mm 0 0;color:#2b3137}
h2{font-size:12pt;font-weight:700;color:#1f4e63;margin:6mm 0 2.4mm;padding-bottom:1mm;border-bottom:.6pt solid #b9c6ce;break-after:avoid}
.row{display:flex;align-items:baseline;gap:4mm;margin:3.6mm 0 1.2mm;break-after:avoid;font-size:10.5pt;font-weight:400}
h2 + .row,h2 + .item,h2 + .entry > .row{margin-top:0}
.entry{break-inside:avoid}
.row.proj{margin:4.2mm 0 .6mm}
.row.proj .title{font-size:11.5pt}
.desc{margin:0 0 .4mm;color:#2b3137}
.stack{margin:0 0 1.4mm;font-size:9.6pt;color:#5d666e}
.stack b{font-weight:600;color:#4a525a}
.compact .row{margin:2.4mm 0 .4mm}
.compact li{margin-bottom:.4mm}
.row .what{flex:1;min-width:0}
.row .title{font-weight:700;font-size:11pt}
.row .org{color:#2b3137}
.row .where{color:#5d666e;font-size:9.8pt}
.row .when{white-space:nowrap;color:#4a525a;font-size:10pt;font-variant-numeric:tabular-nums}
.row a{color:#1f4e63}
/* the bullet is a real character, so it survives text extraction and a plain-text paste */
ul{margin:0;padding:0;list-style:none}
li{margin:0 0 1.1mm;padding-left:4.2mm;text-indent:-4.2mm;break-inside:avoid}
li .b{display:inline-block;width:3.1mm;text-indent:0;color:#1f4e63}
.item{margin:2.6mm 0 0;break-inside:avoid}
.item .row{margin:0 0 .6mm}
.item p{margin:0}
.skill{margin:0 0 1.1mm;padding-left:4.2mm;text-indent:-4.2mm}
.skill b{font-weight:700;color:#1f4e63}
p{margin:0 0 1.6mm}
"""


def inline(s):
    s = html.escape(s, quote=False)
    s = re.sub(r"\*\*(.+?)\*\*", r"<b>\1</b>", s)
    s = re.sub(r"`(.+?)`", r"<code>\1</code>", s)
    s = re.sub(r"\[(.+?)\]\((.+?)\)", r'<a href="\2">\1</a>', s)
    return s


DATE = re.compile(r"\b(19|20)\d\d\b|\bpresent\b", re.I)


def role_row(parts, tag="div"):
    """Title · org · ... · dates · place  ->  title and org on the left, dates right-aligned."""
    di = next((i for i, p in enumerate(parts) if DATE.search(p)), None)
    when = parts[di] if di is not None else ""
    rest = [p for i, p in enumerate(parts) if i != di]
    title, org, where = rest[0], rest[1:2], rest[2:]
    left = f'<span class="title">{inline(title)}</span>'
    if org:
        left += f' <span class="org">· {inline(org[0])}</span>'
    if where:
        left += f' <span class="where">· {inline(" · ".join(where))}</span>'
    right = f'<span class="when">{inline(when)}</span>' if when else ""
    return f'<{tag} class="row"><span class="what">{left}</span>{right}</{tag}>'


def project_head(text):
    """### Name · github.com/u/r  ->  bold name, link right-aligned (link optional)."""
    parts = text.split(" · ")
    name, rest = parts[0], parts[1:]
    link = ""
    if rest and re.match(r"^(https?://)?[\w.-]+\.[a-z]{2,}(/\S*)?$", rest[-1].strip()):
        url = rest.pop().strip()
        href = url if url.startswith("http") else "https://" + url
        link = f'<span class="when"><a href="{html.escape(href)}">{html.escape(url)}</a></span>'
    extra = f' <span class="where">· {inline(" · ".join(rest))}</span>' if rest else ""
    return f'<h3 class="row proj"><span class="what"><span class="title">{inline(name)}</span>{extra}</span>{link}</h3>'


def project_item(text):
    """**Name**: description github.com/x/y  ->  name with the repo link right-aligned, then the description."""
    m = re.match(r"^\*\*(.+?)\*\*:\s*(.+?)(?:\s+((?:https?://)?github\.com/\S+?))?\.?$", text)
    if not m:
        return f"<li>{inline(text)}</li>"
    name, desc, url = m.groups()
    link = ""
    if url:
        href = url if url.startswith("http") else "https://" + url
        link = f'<span class="when"><a href="{html.escape(href)}">{html.escape(url)}</a></span>'
    desc = desc.rstrip(".") + "."
    return (f'<div class="item"><div class="row"><span class="what"><span class="title">{inline(name)}</span></span>{link}</div>'
            f"<p>{inline(desc)}</p></div>")


def skill_rows(text):
    """**Label:** items · **Label:** items  ->  one labelled row each."""
    rows = re.split(r"\s(?:·\s)?(?=\*\*[^*]+:\*\*)", text)
    cells = []
    for r in rows:
        m = re.match(r"^\*\*(.+?):\*\*\s*(.+)$", r.strip())
        if not m:
            return None
        # one paragraph per row, label inline: no aligned label column, so every parser reads label then items
        cells.append(f'<p class="skill"><b>{inline(m.group(1))}:</b> {inline(m.group(2).strip())}</p>')
    return "".join(cells)


def convert(md, resume=False):
    out, para, in_list, in_table = [], [], None, False
    section, n_para, in_entry, entry_paras = "", 0, False, 0

    def flush():
        nonlocal para, n_para, entry_paras
        if not para:
            return
        txt = " ".join(para)
        para = []
        if not resume:
            cls = ' class="contact"' if "·" in txt and len(out) <= 1 else ""
            out.append(f"<p{cls}>{inline(txt)}</p>")
            return
        n_para += 1
        entry_paras += 1
        if not section:  # the header: contact, headline, summary
            cls = {1: "contact", 2: "headline"}.get(n_para, "summary")
            out.append(f'<p class="{cls}">{inline(txt)}</p>')
        elif "skills" in section and skill_rows(txt):
            out.append(skill_rows(txt))
        elif in_entry and txt.startswith("Stack:"):
            out.append(f'<p class="stack"><b>Stack:</b> {inline(txt[6:].strip())}</p>')
        elif in_entry and section == "projects" and entry_paras == 1:
            out.append(f'<p class="desc">{inline(txt)}</p>')
        elif txt.startswith("**") and " · " in txt and DATE.search(txt):
            out.append(role_row(txt.split(" · ")))
        else:
            out.append(f"<p>{inline(txt)}</p>")

    def close_list():
        nonlocal in_list
        if in_list:
            if in_list != "items":
                out.append(f"</{in_list}>")
            in_list = None

    def close_table():
        nonlocal in_table
        if in_table:
            out.append("</table>")
            in_table = False

    for line in md.splitlines():
        if line.strip().startswith("<!--"):
            continue
        m = re.match(r"^(- |\d+\. )(.+)$", line)
        if m:
            flush(); close_table()
            if resume and section == "projects" and not in_entry and m.group(1) == "- ":
                if in_list != "items": close_list(); in_list = "items"
                out.append(project_item(m.group(2))); continue
            kind = "ul" if m.group(1) == "- " else "ol"
            if in_list != kind: close_list(); out.append(f"<{kind}>"); in_list = kind
            bullet = '<span class="b">•</span> ' if resume and kind == "ul" else ""
            out.append(f"<li>{bullet}{inline(m.group(2))}</li>"); continue
        close_list()
        if line.startswith("|"):
            if re.match(r"^\|[\s:|-]+\|$", line): continue  # separator row
            cells = [c.strip() for c in line.strip().strip("|").split("|")]
            if not in_table: flush(); out.append("<table>"); in_table = True; tag = "th"
            else: tag = "td"
            out.append("<tr>" + "".join(f"<{tag}>{inline(c)}</{tag}>" for c in cells) + "</tr>"); continue
        close_table()
        m = re.match(r"^(#{1,3}) (.+)$", line)
        if m:
            flush(); lvl = len(m.group(1)); text = m.group(2)
            if resume and in_entry and lvl <= 3:
                close_list(); out.append("</div>"); in_entry = False
            if resume and lvl == 2:
                section = text.strip().lower()
            if resume and lvl == 3:
                # each project or role is one entry, kept whole across a page break
                cls = "entry compact" if section == "experience" else "entry"
                out.append(f'<div class="{cls}">'); in_entry = True; entry_paras = 0
                head = project_head(text) if section == "projects" else role_row(text.split(" · "), "h3")
                out.append(head); continue
            out.append(f"<h{lvl}>{inline(text)}</h{lvl}>"); continue
        if not line.strip(): flush(); continue
        if resume and line.startswith("Stack:"): flush()  # the stack line is its own paragraph even without a blank line
        para.append(line.strip())
    flush(); close_list(); close_table()
    if in_entry:
        out.append("</div>")
    return "\n".join(out)


def is_resume(md):
    first = next((l for l in md.splitlines() if l.strip()), "")
    return bool(re.match(r"^<!--\s*layout:\s*resume\s*-->$", first.strip()))


def main(src, out_pdf):
    md = open(src, encoding="utf-8").read()
    resume = is_resume(md)
    title = next((l[2:] for l in md.splitlines() if l.startswith("# ")), "Resume")
    css = RESUME_CSS if resume else CSS
    doc = f"<!doctype html><html lang='en'><head><meta charset='utf-8'><title>{html.escape(title)}</title><style>{css}</style></head><body>{convert(md, resume)}</body></html>"
    out_html = os.path.splitext(out_pdf)[0] + ".html"
    open(out_html, "w", encoding="utf-8").write(doc)
    out_pdf = os.path.abspath(out_pdf)  # the browser resolves relative paths against its own folder
    subprocess.run([find_browser(), "--headless", "--disable-gpu", "--no-pdf-header-footer",
                    f"--print-to-pdf={out_pdf}", "file:///" + os.path.abspath(out_html).replace("\\", "/").lstrip("/")],
                   check=True, timeout=120)
    print("wrote", out_html, "and", out_pdf, "(resume layout)" if resume else "")


if __name__ == "__main__":
    if len(sys.argv) != 3:
        sys.exit("Usage: python render.py <file.md> <out.pdf>")
    main(sys.argv[1], sys.argv[2])
