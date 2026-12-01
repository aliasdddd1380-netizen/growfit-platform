#!/usr/bin/env python3
"""Prepare the integrated coach schematic picker assets for the internal preview build."""
from pathlib import Path
import shutil

ROOT = Path(__file__).resolve().parents[1]
SRC = ROOT / "source"
DIST = SRC / "dist"
DEV = SRC / "dev" / "exercise-intelligence"
EI = SRC / "src" / "exercise-intelligence"
DIST.mkdir(parents=True, exist_ok=True)

copies = {
    DEV / "prototype-assets-data.js": DIST / "gf-schematic-map-assets.js",
    DEV / "mvp-data.js": DIST / "gf-schematic-map-data.js",
    EI / "muscle-map-core.js": DIST / "gf-schematic-map-core.js",
    EI / "muscle-map-picker.js": DIST / "gf-schematic-map-picker.js",
    EI / "schematic-engine.js": DIST / "gf-schematic-engine.js",
    EI / "exercise-workspace-rules.js": DIST / "gf-exercise-workspace-rules.js",
    EI / "exercise-workspace.js": DIST / "gf-exercise-workspace.js",
}
for source, destination in copies.items():
    if not source.exists():
        raise SystemExit(f"Required integrated schematic asset is missing: {source}")
    shutil.copy2(source, destination)

css = (EI / "muscle-map.css").read_text(encoding="utf-8") + "\n" + (EI / "exercise-workspace.css").read_text(encoding="utf-8")
(DIST / "gf-exercise-workspace.css").write_text(css, encoding="utf-8")

print("Prepared integrated exercise workspace:", len(copies), "JS assets + CSS")
