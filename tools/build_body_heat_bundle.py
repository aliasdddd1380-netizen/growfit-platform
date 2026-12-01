#!/usr/bin/env python3
"""Build the compact internal-only schematic heat-map assets for GrowFit preview."""
from pathlib import Path
import json, re, unicodedata

ROOT = Path(__file__).resolve().parents[1]
SRC = ROOT / "source"
DIST = SRC / "dist"
EI = SRC / "src" / "exercise-intelligence"
DRAFT = EI / "mvp-draft"
DEV = SRC / "dev" / "exercise-intelligence"

def read_json(path):
    return json.loads(path.read_text(encoding="utf-8"))

def read_js_object(path, variable):
    text = path.read_text(encoding="utf-8")
    match = re.search(r"\b" + re.escape(variable) + r"\s*=\s*(\{.*\})\s*;?\s*$", text, re.S)
    if not match:
        raise RuntimeError(f"Could not parse {variable} from {path}")
    return json.loads(match.group(1))

def norm(value):
    value = unicodedata.normalize("NFKC", str(value or ""))
    value = value.replace("ي", "ی").replace("ى", "ی").replace("ك", "ک")
    value = re.sub(r"[\u200c\u200d\s]+", " ", value).strip().lower()
    return value

def js(value):
    return json.dumps(value, ensure_ascii=True, separators=(",", ":")).replace("<", "\\u003c").replace("\u2028", "\\u2028").replace("\u2029", "\\u2029")

catalog = read_json(EI / "exercise-catalog.v1.json")
registry = read_json(EI / "muscle-registry.v1.json")
relations = read_json(DRAFT / "exercise-muscle-relations.v2.draft.json")
art = read_js_object(DEV / "prototype-assets-data.js", "window.MUSCLE_MAP_ASSETS")
map_data = art["data"]
svgs = art["svgs"]

groups = {g["id"]: g for g in registry["groups"]}
valid_regions = set(map_data["regions"])
region_views = {rid: region["view"] for rid, region in map_data["regions"].items()}

by_id = {}
by_name = {}
for record in catalog["records"]:
    exercise_id = record["exerciseId"]
    legacy = record.get("legacy", {})
    entry = {
        "exerciseId": exercise_id,
        "nameFa": record.get("names", {}).get("fa") or legacy.get("legacyName") or "",
        "legacyPrimaryCategory": legacy.get("legacyPrimaryCategory") or "",
        "legacyLibraryTag": legacy.get("effectiveLibraryTag") or legacy.get("legacyLibraryTag") or "",
        "relations": []
    }
    by_id[exercise_id] = entry
    aliases = {
        record.get("names", {}).get("fa"),
        legacy.get("legacyName")
    }
    for alias in aliases:
        key = norm(alias)
        if key:
            by_name.setdefault(key, [])
            if exercise_id not in by_name[key]:
                by_name[key].append(exercise_id)

for relation in relations["relations"]:
    if relation.get("relationshipType") != "activation":
        continue
    if relation.get("variantScope") not in ("exercise_default", "specific_variant"):
        continue
    if relation.get("phaseId"):
        continue
    group = groups.get(relation.get("muscleId"))
    if not group or not group.get("relationEligible"):
        continue
    approximate = not bool(relation.get("regionIds"))
    region_ids = relation.get("regionIds") or group.get("regionIds") or []
    region_ids = [rid for rid in region_ids if rid in valid_regions]
    if not region_ids:
        continue
    by_id[relation["exerciseId"]]["relations"].append({
        "muscleId": relation["muscleId"],
        "groupNameFa": group.get("name", {}).get("fa") or relation["muscleId"],
        "role": relation.get("role"),
        "relationshipType": relation.get("relationshipType"),
        "variantScope": relation.get("variantScope"),
        "variantId": relation.get("variantId"),
        "regionIds": sorted(set(region_ids)),
        "approximate": approximate
    })

data = {
    "schemaVersion": "1.0.0",
    "sourceCatalogVersion": catalog.get("catalogVersion"),
    "sourceRelationVersion": relations.get("relationVersion"),
    "status": "internal_draft_preview",
    "maxEffectiveSets": 8,
    "roleWeights": {"primary": 1, "secondary": 0.5, "stabilizer": 0.25},
    "byId": by_id,
    "byName": by_name,
    "regionViews": region_views
}

DIST.mkdir(parents=True, exist_ok=True)
for output_name in ("gf-body-heat-assets.js", "gf-body-heat-data.js", "gf-body-heat-map.js", "gf-body-heat-map.css"):
    (DIST / output_name).unlink(missing_ok=True)
(DIST / "gf-body-heat-assets.js").write_text(
    "window.GROWFIT_BODY_HEAT_SVGS=" + js(svgs) + ";\n", encoding="utf-8"
)
(DIST / "gf-body-heat-data.js").write_text(
    "window.GROWFIT_BODY_HEAT_DATA=" + js(data) + ";\n", encoding="utf-8"
)
shutil_copy = __import__("shutil").copy2
shutil_copy(EI / "body-heat-map.js", DIST / "gf-body-heat-map.js")
shutil_copy(EI / "body-heat-map.css", DIST / "gf-body-heat-map.css")

print(
    "body heat bundle:",
    len(by_id), "exercises;",
    sum(len(x["relations"]) for x in by_id.values()), "usable relations;",
    len(region_views), "SVG regions;",
    "assets", (DIST / "gf-body-heat-assets.js").stat().st_size,
    "data", (DIST / "gf-body-heat-data.js").stat().st_size
)
