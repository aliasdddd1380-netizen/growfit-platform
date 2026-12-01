const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const root = path.resolve(__dirname, '..');
const source = fs.readFileSync(path.join(root, 'source/src/base-coach.html'), 'utf8');
const engine = fs.readFileSync(path.join(root, 'source/src/exercise-energy-engine.js'), 'utf8');
const trainX = fs.readFileSync(path.join(root, 'source/src/train-x.js'), 'utf8');
const student = fs.readFileSync(path.join(root, 'source/dist/student.html'), 'utf8');
const coach = fs.readFileSync(path.join(root, 'source/dist/coach.html'), 'utf8');
const tests = [];
function check(name, fn) { fn(); tests.push(name); }

check('energy calculation is controlled by a session-level radio group', () => {
  assert.match(source, /type="radio" name="energyCalc" value="disabled"/);
  assert.match(source, /type="radio" name="energyCalc" value="enabled"/);
  assert.match(source, /A\.setEnergyEnabled=enabled=>/);
});
check('each set has a manually entered estimated duration', () => {
  assert.match(source, /function energyTimingRow\(e,L,i,x,label\)/);
  assert.match(source, /A\.setEnergyDuration=\(id,i,raw\)=>/);
  assert.match(source, /recordingMethod:'user_estimated'/);
  assert.match(source, /sourceType:'estimated'/);
  assert.match(source, /durationSeconds:parsed\.value/);
});
check('duration input supports mm:ss and seconds and does not expose a stopwatch', () => {
  assert.match(source, /function parseEnergyDuration\(raw,allowZero\)/);
  assert.match(source, /n=p\[0\]\*60\+p\[1\]/);
  assert.doesNotMatch(source, /A\.startEnergyStopwatch=/);
  assert.doesNotMatch(source, /A\.stopEnergyStopwatch=/);
});
check('average rest is recorded per movement and can confirm coach prescription', () => {
  assert.match(source, /A\.setEnergyRestAverage=\(id,raw\)=>/);
  assert.match(source, /A\.confirmPlannedRest=id=>/);
  assert.match(source, /athlete_confirmed_coach_prescription/);
});
check('different rest gaps can override the movement average', () => {
  assert.match(source, /function energyRestOverrideRow\(e,L,i,x,sl\)/);
  assert.match(source, /A\.setEnergyRestOverride=\(id,i,raw\)=>/);
  assert.match(source, /restOverrides\[String\(i\)\]/);
});
check('non-resistance recovery type is not silently assumed', () => {
  assert.match(source, /recoveryChoice=!\['str','bw'\]\.includes\(kindOf\(e\)\)\|\|\['cir','bcir'\]\.includes\(e\.sys\)/);
  assert.match(source, /A\.setEnergyRecoveryType=\(id,value\)=>/);
  assert.match(engine, /recovery_type_unspecified/);
});
check('unentered durations remain missing and are not changed to zero', () => {
  assert.match(engine, /some_completed_sets_have_no_estimated_duration/);
  assert.match(engine, /missing_duration/);
  assert.match(engine, /durationSeconds:validDuration \? duration : null/);
});
check('rest duration is not appended after the final set', () => {
  assert.match(engine, /for \(let i = 0; i < rows\.length - 1; i\+\+\)/);
});
check('drop-set and cluster mini-set gaps do not inherit the movement average', () => {
  assert.match(engine, /const hasAverage = !sameLogicalSet && average != null/);
});
check('WOD total duration retains its internal-recovery flag', () => {
  assert.match(trainX, /energyTimingRow\(e,L,0,x,'مدت کل WOD/);
  assert.match(engine, /containsInternalRecovery:isWod/);
  assert.match(engine, /recoveryBreakdownAvailable:isWod \? false : null/);
});
check('new manual estimates merge with legacy measured records without duplicate work or rest', () => {
  assert.match(engine, /measuredActivityKeys/);
  assert.match(engine, /measuredRestKeys/);
  assert.match(engine, /measured_and_estimated_segments_merged_measured_preferred_per_set/);
});
check('the current session adapter exposes normalized data to the shared energy engine', () => {
  assert.match(source, /A\.getExerciseEnergyData=\(\)=>/);
  assert.match(source, /A\.exerciseEnergy\.adaptGrowFitSession/);
});
check('Cardio rest values in minutes are converted to seconds for timing and confirmation', () => {
  assert.match(source, /RS2=\(k==='game'\|\|k==='card'\)\?num\(e\.rest\)\*60:RS/);
});
check('grouped exercise rest follows actual group position rather than every movement rest', () => {
  assert.match(source, /function energySlotsOf\(e,W,day\)/);
  assert.match(source, /restExpected:rest>0/);
  assert.match(engine, /currentMeta\.restExpected === false/);
});
check('warmup and cooldown require an explicit role selection', () => {
  assert.match(source, /A\.setEnergySegmentRole=\(id,value\)=>/);
  assert.match(engine, /warmup_cooldown_role_unresolved/);
  assert.match(engine, /segmentType = 'mixed_activity'/);
});
check('active recovery and WOD use distinct segment semantics', () => {
  assert.match(engine, /if \(isCardioRecovery\) segmentType = 'active_recovery'/);
  assert.match(engine, /segmentType = 'mixed_activity'/);
  assert.match(engine, /estimated_elapsed_with_internal_recovery/);
});
check('both coach and student builds contain the shared engine and manual estimate controls', () => {
  for (const [name, html] of [['student', student], ['coach', coach]]) {
    assert.match(html, /A\.exerciseEnergy\s*=/, name);
    assert.match(html, /محاسبه انرژی تمرین/, name);
    assert.match(html, /A\.setEnergyDuration=/, name);
    assert.doesNotMatch(html, /A\.startEnergyStopwatch=/, name);
  }
});
console.log(`Phase 3 Manual Estimate UI Smoke: ${tests.length}/${tests.length} checks passed`);
