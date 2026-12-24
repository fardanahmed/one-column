"""Run with: python -m unittest discover tests"""
import os, sys, unittest

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))
import render  # noqa: E402


class DefaultMode(unittest.TestCase):
    def test_basic_markdown(self):
        self.assertEqual(
            render.convert("# T\n\n- **a** [b](c)"),
            '<h1>T</h1>\n<ul>\n<li><b>a</b> <a href="c">b</a></li>\n</ul>',
        )

    def test_table(self):
        html = render.convert("| A | B |\n|---|---|\n| 1 | 2 |")
        self.assertIn("<th>A</th>", html)
        self.assertIn("<td>2</td>", html)

    def test_text_is_escaped(self):
        self.assertIn("&lt;script&gt;", render.convert("<script>"))


class ResumeMode(unittest.TestCase):
    def test_mode_only_on_first_line(self):
        self.assertTrue(render.is_resume("<!-- layout: resume -->\n# T"))
        self.assertFalse(render.is_resume("# T\n<!-- layout: resume -->"))

    def test_role_line_puts_dates_on_the_right(self):
        row = render.role_row("Dev · Acme · Jan 2026 – present · remote".split(" · "))
        self.assertIn('<span class="when">Jan 2026 – present</span>', row)
        self.assertLess(row.index("Acme"), row.index("remote"))

    def test_skill_rows(self):
        rows = render.skill_rows("**A:** x, y · **B:** z")
        self.assertEqual(rows.count('<p class="skill">'), 2)
        self.assertIsNone(render.skill_rows("plain text"))

    def test_project_link_becomes_real_link(self):
        item = render.project_item("**P**: does things. github.com/u/p")
        self.assertIn('href="https://github.com/u/p"', item)

    def test_header_order(self):
        md = "<!-- layout: resume -->\n# Name\n\nCity · mail\n\nHeadline\n\nSummary text.\n\n## Experience\n"
        html = render.convert(md, resume=True)
        self.assertLess(html.index('class="contact"'), html.index('class="headline"'))
        self.assertLess(html.index('class="headline"'), html.index('class="summary"'))
        self.assertNotIn("layout: resume", html)


class ProjectBlock(unittest.TestCase):
    MD = (
        "<!-- layout: resume -->\n# N\n\nc\n\nh\n\ns\n\n## Projects\n\n"
        "### Engine · github.com/u/r\nWhat it is.\nStack: Go, SQL\n\n- built it\n\n### Tool\nA tool.\n"
    )

    def setUp(self):
        self.html = render.convert(self.MD, resume=True)

    def test_link_right_and_optional(self):
        self.assertIn('<span class="when"><a href="https://github.com/u/r">', self.html)
        self.assertIn('<span class="title">Tool</span></span></h3>', self.html)

    def test_description_and_stack_lines_split(self):
        self.assertIn('<p class="desc">What it is.</p>', self.html)
        self.assertIn('<p class="stack"><b>Stack:</b> Go, SQL</p>', self.html)

    def test_each_project_is_one_entry_with_real_bullets(self):
        self.assertEqual(self.html.count('<div class="entry">'), 2)
        self.assertEqual(self.html.count('<div'), self.html.count('</div>'))
        self.assertIn('<li><span class="b">•</span> built it</li>', self.html)


if __name__ == "__main__":
    unittest.main()
