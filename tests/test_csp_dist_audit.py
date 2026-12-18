"""Regression tests for the built distribution CSP release audit."""
import json
from pathlib import Path
import sys
import tempfile
import unittest

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from tools.audit_csp_dist import PAGES, audit


class CspAuditTest(unittest.TestCase):
    def setUp(self):
        self.directory = tempfile.TemporaryDirectory()
        self.addCleanup(self.directory.cleanup)
        self.root = Path(self.directory.name)
        for name in PAGES:
            self.write(name, "<!doctype html><title>Fixture</title>")
        self.preview('<script data-gf-athlete-code>function render(){}; setTimeout(render, 10)</script>')

    def write(self, path, content):
        (self.root / path).write_text(content, encoding="utf-8")

    def preview(self, content):
        self.write("student.html", "<script>const GF_ATHLETE_PREVIEW_HTML=" +
                   json.dumps(content).replace("<", "\\u003c") + ";</script>")

    def failures(self):
        return "\n".join(audit(self.root)[0])

    def test_clean_callback_and_string_read(self):
        self.write("asset.js", "el.onclick=()=>render(); el.getAttribute('onclick'); function f(){}; setTimeout(f, 10)")
        self.assertEqual(self.failures(), "")

    def test_unquoted_handler(self):
        self.write("coach.html", "<button onclick=run()>x</button>")
        self.assertIn("inline event attribute onclick", self.failures())

    def test_script_url(self):
        self.write("form.html", '<a href="java&#x09;script:alert(1)">test</a>')
        self.assertIn("javascript URL", self.failures())

    def test_dynamic_code_and_template_handler(self):
        self.write("asset.js", "eval(code); new Function(code); setTimeout('run()', 1); const s=`<button onclick='run()'>x</button>`;")
        result = self.failures()
        for term in ("dynamic eval/Function", "string timer", "inline handler in markup string"):
            self.assertIn(term, result)

    def test_attribute_setter_and_template_timer(self):
        self.write("asset.js", "el.setAttribute('onclick', code); setInterval(`run()`, 10)")
        result = self.failures()
        self.assertIn("inline handler attribute setter", result)
        self.assertIn("string timer", result)

    def test_generated_iframe(self):
        self.preview('<script>eval(x)</script><button onclick="run()">x</button>')
        result = self.failures()
        for term in ("unmarked athlete preview script", "inline event attribute", "dynamic eval/Function"):
            self.assertIn(term, result)

    def test_missing_preview(self):
        self.write("student.html", "<title>Missing</title>")
        self.assertIn("expected exactly one", self.failures())

    def test_admin_inline_script(self):
        self.write("admin.html", "<script>const x=1</script>")
        self.assertIn("inline admin script", self.failures())

    def test_inventory(self):
        (self.root / "sport.html").unlink()
        self.write("experimental.html", "<title>Unexpected</title>")
        self.assertIn("sport.html: required page missing", self.failures())
        self.assertIn("experimental.html: unexpected HTML", self.failures())

    def test_svg_event_and_nonlocal_script(self):
        self.write("image.svg", '<svg onload="run()"></svg>')
        self.write("form.html", '<script src="//example.org/x.js"></script>')
        self.assertIn("image.svg:1: inline event attribute", self.failures())
        self.assertIn("non-local script source", self.failures())


if __name__ == "__main__":
    unittest.main(verbosity=2)
