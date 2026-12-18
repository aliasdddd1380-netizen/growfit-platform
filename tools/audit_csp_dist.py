#!/usr/bin/env python3
"""Fail-closed release inventory and heuristic CSP regression scan of built assets.

The browser QA is the complementary runtime check. This is not a JS parser or
an exhaustive proof against XSS. Build templates that are not shipped are not
included. Nonce injection happens at the server, not in the generated files.
"""
from __future__ import annotations

import argparse
import html
from html.parser import HTMLParser
import json
from pathlib import Path
import re

PAGES = frozenset(f"{name}.html" for name in (
    "index", "login", "coach", "student", "form", "sport", "privacy",
    "athletes", "migration", "admin",
))
ACTIVE_SUFFIXES = {".html", ".htm", ".js", ".mjs", ".svg"}
JS_PATTERNS = (
    ("dynamic eval/Function", re.compile(r"(?<![\w$])(?:eval|Function)\s*\(|\[\s*['\"](?:eval|Function)['\"]\s*\]\s*\(")),
    ("string timer", re.compile(r"(?<![\w$])(?:setTimeout|setInterval)\s*\(\s*['\"`]")),
    ("inline handler in markup string", re.compile(r"\s(on[a-z]+)\s*=\s*(?:\\)?['\"]", re.I)),
    ("inline handler attribute setter", re.compile(r"\.setAttribute\s*\(\s*['\"]on[a-z]+['\"]", re.I)),
    ("javascript URL in markup string", re.compile(r"\b(?:href|src|action|formaction|xlink:href)\s*=\s*(?:\\)?['\"]\s*javascript\s*:", re.I)),
)
URL_ATTRS = {"href", "src", "action", "formaction", "xlink:href", "data"}
PREVIEW = re.compile(r"\bconst\s+GF_ATHLETE_PREVIEW_HTML\s*=\s*")


def scan_js(code, name, line, findings):
    for label, pattern in JS_PATTERNS:
        for m in pattern.finditer(code):
            findings.append(f"{name}:{line + code.count(chr(10), 0, m.start())}: {label}")


class Markup(HTMLParser):
    def __init__(self, name, findings, preview=False):
        super().__init__(convert_charrefs=True)
        self.name, self.findings, self.preview = name, findings, preview
        self.in_script = False
        self.preview_count = self.scripts = 0

    def issue(self, message):
        self.findings.append(f"{self.name}:{self.getpos()[0]}: {message}")

    def handle_starttag(self, tag, attrs):
        values = dict(attrs)
        for key, value in attrs:
            if re.fullmatch(r"on[a-z]+", key, re.I):
                self.issue(f"inline event attribute {key}")
            if key in URL_ATTRS and value is not None:
                normalized = re.sub(r"[\x00-\x20]", "", html.unescape(value)).lower()
                if normalized.startswith("javascript:"):
                    self.issue(f"javascript URL in {key}")
            if key == "srcdoc":
                child = Markup(self.name + "#srcdoc", self.findings, preview=True)
                child.feed(value or "")
                child.close()
        if tag == "script":
            mime = (values.get("type") or "").strip().lower()
            self.in_script = mime in ("", "module", "text/javascript", "application/javascript",
                                      "text/ecmascript", "application/ecmascript")
            if self.in_script:
                self.scripts += 1
                if "src" in values:
                    if self.preview:
                        self.issue("unexpected external script in athlete preview")
                    src = values["src"] or ""
                    if re.match(r"\s*(?:[a-z][a-z0-9+.-]*:|//)", src, re.I):
                        self.issue("non-local script source")
                elif self.name == "admin.html":
                    self.issue("inline admin script")
                elif self.preview and "data-gf-athlete-code" not in values:
                    self.issue("unmarked athlete preview script")

    def handle_endtag(self, tag):
        if tag == "script":
            self.in_script = False

    def handle_data(self, data):
        if not self.in_script:
            return
        # Decode and inspect the real generated iframe, rather than scanning
        # its JSON escapes as if they were executable parent script.
        for m in PREVIEW.finditer(data):
            try:
                decoded, end = json.JSONDecoder().raw_decode(data[m.end():])
                if not isinstance(decoded, str):
                    raise ValueError("preview not a string")
                child = Markup(self.name + "#athlete-preview", self.findings, preview=True)
                child.feed(decoded)
                child.close()
                if not child.scripts:
                    self.issue("athlete preview contains no executable scripts")
                self.preview_count += 1
            except (ValueError, TypeError, RecursionError):
                self.issue("cannot decode athlete preview")
                continue
            data = data[:m.end()] + " " * end + data[m.end()+end:]
        scan_js(data, self.name, self.getpos()[0], self.findings)


def audit(dist):
    findings, checked = [], []
    if not dist.is_dir():
        return ["build output directory is missing"], checked
    paths = sorted(p for p in dist.rglob("*") if p.suffix.lower() in ACTIVE_SUFFIXES)
    seen = set()
    for path in paths:
        name = path.relative_to(dist).as_posix()
        if path.is_symlink() or not path.is_file():
            findings.append(f"{name}: not a regular asset")
            continue
        checked.append(name)
        if path.suffix.lower() in {".html", ".htm"}:
            seen.add(name)
        try:
            code = path.read_text(encoding="utf-8")
            if path.suffix.lower() in {".html", ".htm", ".svg"}:
                parser = Markup(name, findings)
                parser.feed(code)
                parser.close()
                if name == "student.html" and parser.preview_count != 1:
                    findings.append("student.html: expected exactly one decoded athlete preview")
            else:
                scan_js(code, name, 1, findings)
        except (UnicodeError, OSError, ValueError, RecursionError) as exc:
            findings.append(f"{name}: audit could not parse asset ({type(exc).__name__})")
    findings.extend(f"{name}: required page missing" for name in sorted(PAGES - seen))
    findings.extend(f"{name}: unexpected HTML in build output" for name in sorted(seen - PAGES))
    return findings, checked


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--dist", type=Path, default=Path(__file__).resolve().parents[1] / "source/dist")
    args = parser.parse_args()
    findings, checked = audit(args.dist)
    print(f"CSP release audit: {len(checked)} active assets checked; {len(findings)} findings")
    for finding in findings:
        print(f"FAIL: {finding}")
    if not findings:
        print("PASS: all 10 release pages, generated athlete preview and JS/SVG assets")
    return int(bool(findings))


if __name__ == "__main__":
    raise SystemExit(main())
