const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const root = path.resolve(__dirname, '..');
const source = fs.readFileSync(path.join(root, 'source/src/base-coach.html'), 'utf8');
const engine = fs.readFileSync(path.join(root, 'source/src/exercise-energy-engine.js'), 'utf8');
const student = fs.readFileSync(path.join(root, 'source/dist/student.html'), 'utf8');
const coach = fs.readFileSync(path.join(root, 'source/dist/coach.html'), 'utf8');
const checks = [];
function check(name, fn) { fn(); checks.push(name); }

check('manual athlete-entered load and reps retain user-reported provenance', () => {
  assert.match(source, /row\.valueSources\[f\]='user_reported'/);
});
check('values auto-filled from the coach plan retain coach-prescribed provenance', () => {
  assert.match(source, /s\.valueSources\.w='coach_prescribed'/);
  assert.match(source, /s\.valueSources\.r='coach_prescribed'/);
});
check('legacy logs without provenance are not silently upgraded to actual user reports', () => {
  assert.match(engine, /valueSources: obj\(r\.valueSources\) \? clone\(r\.valueSources\) : null/);
  assert.match(engine, /unknown_legacy/);
});
check('GrowFit session data maps into a canonical resistance model input', () => {
  assert.match(engine, /function adaptGrowFitResistanceInput\(input\)/);
  assert.match(engine, /function estimateGrowFitResistance\(input\)/);
  assert.match(source, /A\.exerciseEnergy\.adaptGrowFitResistanceInput/);
  assert.match(source, /resistanceModelInput:resistance\?resistance\.canonicalInput:null/);
});
check('account sex is not silently used as physiological sex for a scientific model', () => {
  assert.match(engine, /physiologicalSexForModel:cleanText\(rawAthlete\.physiologicalSexForModel\)/);
  assert.doesNotMatch(engine, /physiologicalSexForModel:.*rawAthlete\.sex/);
});
check('Navy body-fat estimates are not converted into DEXA measurements', () => {
  assert.match(engine, /Never turn a Navy estimate, BMI-derived value, or profile percentage into DEXA data/);
  assert.match(engine, /bodyComposition = clone\(rawAthlete\.bodyComposition\)/);
});
check('superset transitions are represented between exercise cards without treating prescribed rest as performed', () => {
  assert.match(engine, /Superset\/triset\/circuit transitions occur between different exercise cards/);
  assert.match(engine, /groupTransition:true/);
  assert.match(source, /hasNextGroupMember/);
  assert.match(source, /sl\.length<2&&!hasNextGroupMember/);
  assert.match(source, /i>=sl\.length-1&&!hasNextGroupMember/);
});
check('model estimation remains explicit and is not automatically routed from prepare or nutrition', () => {
  assert.match(engine, /automaticModelRouting:false/);
  assert.match(engine, /explicit_model_invocation_required/);
  assert.match(engine, /function estimateGrowFitResistance\(input\)/);
  assert.match(engine, /calculationAvailable:false/);
});
check('unresolved activity families block explicit resistance estimation', () => {
  assert.match(engine, /activityClassificationComplete/);
  assert.match(engine, /one_or_more_activity_families_require_review/);
});
check('the latest athlete weight date is retained in the profile snapshot', () => {
  assert.match(source, /p\.weightRecordedAt=latest\.date\|\|null/);
  assert.match(engine, /profileAsOf:cleanText\(rawAthlete\.profileAsOf \|\| rawAthlete\.weightRecordedAt\)/);
});
check('both panels include the shared adapter and display readiness without showing automatic kcal', () => {
  for (const [name, html] of [['student', student], ['coach', coach]]) {
    assert.match(html, /adaptGrowFitResistanceInput/, name);
    assert.match(html, /resistanceModelReadiness/, name);
    assert.doesNotMatch(html, /A\.exerciseEnergy\.estimateGrowFitResistance\(/, name);
  }
});
console.log(`Phase 4.3 Resistance Adapter Smoke: ${checks.length}/${checks.length} checks passed`);
