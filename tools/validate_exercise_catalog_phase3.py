#!/usr/bin/env python3
import json, re, sys, hashlib
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
EI = ROOT / 'source' / 'src' / 'exercise-intelligence'

def load(name):
    return json.loads((EI / name).read_text(encoding='utf-8'))

catalog = load('exercise-catalog.v1.json')
queue = load('exercise-review-queue.v1.json')
relations = load('exercise-muscle-relations.v1.json')
report = load('catalog-import-report.v1.json')
records = catalog['records']
ids = [r['exerciseId'] for r in records]
assert len(records) == 315, f"expected 315 records, got {len(records)}"
assert len(set(ids)) == len(ids), 'exerciseId collision'
assert all(re.fullmatch(r'ex_[0-9a-f]{32}', x) for x in ids), 'invalid exerciseId'
assert all(r['verification']['status'] == 'pending' for r in records), 'record must remain pending'
assert all(r['exerciseScope'] == [] for r in records), 'scope must not be auto-activated'
assert len(queue['items']) == len(records) == queue['totalItems']
assert len(relations['relations']) == 0 and relations['totalRelations'] == 0, 'legacy relations were auto-created'
assert report['totalRecordCount'] == 315
assert report['baseCoachRecordCount'] + report['trainXRecordCount'] == 315
assert report['verifiedExerciseRecords'] == 0
assert report['verifiedExerciseMuscleRelations'] == 0
# Every catalog item must match its queue item and keep the legacy category untouched.
qmap = {x['exerciseId']: x for x in queue['items']}
assert set(qmap) == set(ids), 'catalog/queue IDs mismatch'
for r in records:
    q = qmap[r['exerciseId']]
    assert r['legacy']['legacyName'] == r['names']['fa']
    assert r['legacy']['legacyPrimaryCategory'] == q['legacyPrimaryCategory']
    assert r['legacy']['legacySecondaryCategory'] == q['legacySecondaryCategory']
    assert q['reviewStatus'] == 'pending'
    assert r['classificationReview']['exerciseType']['status'] == 'pending'
    assert r['classificationReview']['scope']['status'] == 'pending'
    if r['legacy']['legacyPrimaryCategory'] == 'کل بدن' or r['legacy']['legacySecondaryCategory'] == 'کل بدن':
        assert r['classificationReview']['scope']['candidateIds'] == ['full_body']
# No active relation may point to composite Core or joint Ankles.
assert not any(x.get('muscleId') in ('composite_group.core','joint_region.ankles') for x in relations['relations'])
print('PASS: 315 records; unique stable IDs; legacy values preserved; all pending; no auto-relations.')
