#!/usr/bin/env python3
import argparse, json, re, sys
from pathlib import Path

def load_json(p): return json.loads(Path(p).read_text(encoding="utf-8"))

def main():
    ap=argparse.ArgumentParser()
    ap.add_argument("--assets-data", help="Optional path to prototype assets-data.js for exact cross-check")
    ap.add_argument("--root", default=str(Path(__file__).resolve().parent.parent / "source/src/exercise-intelligence"))
    args=ap.parse_args()
    root=Path(args.root)
    reg=load_json(root/"muscle-registry.v1.json")
    legacy=load_json(root/"legacy-category-mapping.v1.json")
    ids=[g["id"] for g in reg["groups"]]
    keys=[g["mapGroupKey"] for g in reg["groups"]]
    assert len(reg["groups"])==22, f"expected 22 map keys, got {len(reg['groups'])}"
    assert len(ids)==len(set(ids)), "duplicate stable IDs"
    assert len(keys)==len(set(keys)), "duplicate map keys"
    by_key={g["mapGroupKey"]:g for g in reg["groups"]}
    assert by_key["Core"]["id"]=="composite_group.core" and not by_key["Core"]["relationEligible"]
    assert by_key["Ankles"]["entityType"]=="joint_region" and not by_key["Ankles"]["relationEligible"]
    assert all(not c["autoAssign"] for c in legacy["categories"]), "legacy auto-assign must remain disabled"
    back=next(c for c in legacy["categories"] if c["legacyValue"]=="پشت")
    assert set(back["candidateTargetIds"])=={"muscle_group.lats","muscle_group.middle_back","muscle_group.traps","muscle_group.lower_back"}
    whole=next(c for c in legacy["categories"] if c["legacyValue"]=="کل بدن")
    assert whole["mappingStrategy"]=="reclassify_as_exercise_scope" and not whole["candidateTargetIds"]
    if args.assets_data:
        s=Path(args.assets_data).read_text(encoding="utf-8")
        m=re.search(r"window\.MUSCLE_MAP_ASSETS\s*=\s*(\{.*\});\s*$",s,re.S)
        assert m, "could not parse MUSCLE_MAP_ASSETS"
        d=json.loads(m.group(1))["data"]
        assert set(keys)==set(d["groups"].keys()), "mapGroupKey set differs from prototype"
        assert len(d["regions"])==reg["sourceArtwork"]["regionCount"], "region count differs"
        for key,g in d["groups"].items():
            entry=by_key[key]
            assert entry["regionIds"]==g.get("regionIds",[]), f"regionIds differ for {key}"
            assert entry["renderMembers"]==g.get("renderMembers",[]), f"renderMembers differ for {key}"
            for rid in g.get("regionIds",[]): assert rid in d["regions"], f"unknown region {rid}"
    print("PASS: 22 stable map groups; unique IDs/keys; Core/Ankles typed correctly; legacy auto-mapping disabled.")
    if args.assets_data: print("PASS: registry keys, group region IDs, render members, and 116 source regions match prototype assets.")
    return 0

if __name__=="__main__":
    try: sys.exit(main())
    except Exception as e:
        print("FAIL:",e,file=sys.stderr); sys.exit(1)
