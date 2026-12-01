'use strict';
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const assert = require('node:assert/strict');
const source = fs.readFileSync(path.join(__dirname, '../source/src/exercise-energy-engine.js'), 'utf8');
const context = vm.createContext({A:{}, Date, JSON, Math, Number, String, Array, Object, Set});
vm.runInContext(source, context, {filename:'exercise-energy-engine.js'});
const E = context.A.exerciseEnergy;
const passed = [];
function test(name, fn) { fn(); passed.push(name); }

const exerciseCodes = ['leg_press','chest_press','leg_curl','lat_pulldown','leg_extension','triceps_pushdown','biceps_curl'];
const lytleFixture = {
  athlete:{ageYears:31,heightCm:178,weightKg:82,bodyComposition:{method:'DEXA',measurementScope:'whole_body',sourceType:'measured',fatMassKg:18,leanMassKg:60,measuredAt:'2026-10-01'}},
  session:{energyTrackingEnabled:true,completed:true,activityClassificationComplete:true,plannedOrActual:'actual'},
  activity:{activityFamily:'resistance',plannedOrActual:'actual',equipment:'keiser_pneumatic',protocolId:'lytle_2019_total_body',protocolVerified:true,protocolTimingVerified:true,protocolVerifiedBy:'coach'},
  activities:exerciseCodes.map(code=>({
    exerciseCode:code,oneRmKg:100,oneRmSourceType:'measured',oneRmVerified:true,
    sets:[
      {role:'warmup',completed:true,repetitions:10,externalLoadKg:60,sourceType:'user_reported',durationSeconds:30,durationSourceType:'estimated',restAfterSeconds:90,restSourceType:'estimated',restRecoveryType:'passive_rest'},
      {role:'working',completed:true,repetitions:10,externalLoadKg:70,sourceType:'user_reported',durationSeconds:30,durationSourceType:'estimated',restAfterSeconds:90,restSourceType:'estimated',restRecoveryType:'passive_rest'},
      {role:'working',completed:true,repetitions:10,externalLoadKg:70,sourceType:'user_reported',durationSeconds:30,durationSourceType:'estimated',restAfterSeconds:90,restSourceType:'estimated',restRecoveryType:'passive_rest'}
    ]
  }))
};
lytleFixture.activities[6].sets[2].restAfterSeconds = null;
lytleFixture.activities[6].sets[2].restSourceType = null;
lytleFixture.activities[6].sets[2].restRecoveryType = null;

const metAdultFixture = {
  athlete:{ageYears:31,weightKg:70},
  session:{energyTrackingEnabled:true,completed:true,activityClassificationComplete:true,plannedOrActual:'actual',estimatedTimingCoverage:'complete',estimatedTimingCounts:{expectedWork:3,timedWork:3,expectedRest:2,timedRest:2}},
  activity:{activityFamily:'resistance',plannedOrActual:'actual',compendiumCode:'02054',compendiumCodeSource:'coach_selected',compendiumMatchVerified:true},
  segments:[
    {segmentId:'work-1',segmentType:'work',activityFamily:'resistance',status:'estimated',durationSeconds:40,sourceType:'estimated'},
    {segmentId:'rest-1',segmentType:'passive_rest',activityFamily:'resistance',status:'estimated',durationSeconds:60,sourceType:'estimated'},
    {segmentId:'work-2',segmentType:'work',activityFamily:'resistance',status:'estimated',durationSeconds:40,sourceType:'estimated'},
    {segmentId:'rest-2',segmentType:'passive_rest',activityFamily:'resistance',status:'estimated',durationSeconds:60,sourceType:'estimated'},
    {segmentId:'work-3',segmentType:'work',activityFamily:'resistance',status:'estimated',durationSeconds:40,sourceType:'estimated'}
  ]
};
const metOlderFixture = {
  athlete:{ageYears:66,weightKg:70},
  session:{energyTrackingEnabled:true,completed:true,activityClassificationComplete:true,plannedOrActual:'actual',estimatedTimingCoverage:'complete',estimatedTimingCounts:{expectedWork:1,timedWork:1,expectedRest:0,timedRest:0}},
  activity:{activityFamily:'resistance',plannedOrActual:'actual',compendiumCode:'0205360',compendiumCodeSource:'coach_selected',compendiumMatchVerified:true},
  segments:[{segmentId:'older-work-1',segmentType:'work',activityFamily:'resistance',status:'estimated',durationSeconds:600,sourceType:'estimated'}]
};

test('Lytle baseline fixture is eligible only with the complete declared protocol',()=>{
  assert.equal(E.assessLytleEligibility(lytleFixture).eligible,true);
});
test('Lytle reference calculation returns net-only session estimate and preserves SEE',()=>{
  const r=E.estimateLytle2019(lytleFixture);
  assert.equal(r.status,'estimated');
  assert.equal(r.netKcal,140.8);
  assert.equal(r.grossKcal,null);
  assert.equal(r.range,null);
  assert.equal(r.modelMetrics.standardErrorEstimateKcal,28.5);
  assert.equal(r.components.epocKcal,null);
});
test('Lytle rejects unverified 1RM provenance',()=>{
  const x=structuredClone(lytleFixture);x.activities[0].oneRmVerified=false;
  assert.ok(E.assessLytleEligibility(x).rejectionReasons.some(x=>x.includes('one_rm_must_be_explicitly_verified')));
});
test('Lytle rejects coach-prescribed rest as performed rest',()=>{
  const x=structuredClone(lytleFixture);x.activities[0].sets[0].restSourceType='coach_prescribed';
  assert.ok(E.assessLytleEligibility(x).rejectionReasons.some(x=>x.includes('rest_duration_must_have_reported_or_measured_provenance')));
});
test('Lytle rejects active recovery in a passive-rest protocol',()=>{
  const x=structuredClone(lytleFixture);x.activities[0].sets[0].restRecoveryType='active_recovery';
  assert.ok(E.assessLytleEligibility(x).rejectionReasons.some(x=>x.includes('lytle_requires_passive_between_set_recovery')));
});
test('Lytle rejects incomplete or unclassified sessions',()=>{
  const x=structuredClone(lytleFixture);x.session.completed=false;x.session.activityClassificationComplete=false;
  const reasons=E.assessLytleEligibility(x).rejectionReasons;
  assert.ok(reasons.includes('session_not_completed'));
  assert.ok(reasons.includes('activity_family_classification_unresolved'));
});

test('Adult Compendium reference calculation matches gross and net formula',()=>{
  const r=E.estimateCompendiumResistance(metAdultFixture);
  assert.equal(r.status,'estimated');
  assert.equal(r.grossKcal,17.2);
  assert.equal(r.netKcal,12.3);
  assert.equal(r.components.resistanceBout.activeWorkSeconds,120);
  assert.equal(r.components.resistanceBout.passiveRestSeconds,120);
  assert.equal(r.range,null);
  assert.equal(r.components.epocKcal,null);
});
test('Older Adult Compendium uses MET60+ baseline 2.7',()=>{
  const r=E.estimateCompendiumResistance(metOlderFixture);
  assert.equal(r.status,'estimated');
  assert.equal(r.compendium.baselineMlKgMin,2.7);
  assert.equal(r.grossKcal,21.7);
  assert.equal(r.netKcal,12.3);
});
test('Adult and Older Adult model boundary is 59 versus 60',()=>{
  const adult=structuredClone(metAdultFixture);adult.athlete.ageYears=59;
  const older=structuredClone(metOlderFixture);older.athlete.ageYears=60;
  assert.equal(E.estimateCompendiumResistance(adult).modelId,'resistance_compendium_2024_adult');
  assert.equal(E.estimateCompendiumResistance(older).modelId,'resistance_compendium_2024_older_adult');
});
test('MET refuses an in-progress or unclassified session',()=>{
  const x=structuredClone(metAdultFixture);x.session.completed=false;x.session.activityClassificationComplete=false;
  const r=E.estimateCompendiumResistance(x);
  assert.notEqual(r.status,'estimated');
  assert.ok(r.rejectionReasons.includes('session_not_completed'));
  assert.ok(r.rejectionReasons.includes('activity_family_classification_unresolved'));
});
test('MET requires timing counts and consistent rest interval evidence',()=>{
  const x=structuredClone(metAdultFixture);delete x.session.estimatedTimingCounts;
  assert.notEqual(E.estimateCompendiumResistance(x).status,'estimated');
  const y=structuredClone(metAdultFixture);y.segments=y.segments.filter(s=>s.segmentType!=='passive_rest');
  assert.ok(E.estimateCompendiumResistance(y).missingInputs.includes('session.timed_rest_interval_count_mismatch'));
});
test('MET rejects interrupted and cross-family segments',()=>{
  const interrupted=structuredClone(metAdultFixture);interrupted.segments[0].status='interrupted';
  assert.ok(E.estimateCompendiumResistance(interrupted).rejectionReasons.includes('segment_status_not_eligible:0'));
  const otherFamily=structuredClone(metAdultFixture);otherFamily.segments[0].activityFamily='cardio';
  assert.ok(E.estimateCompendiumResistance(otherFamily).rejectionReasons.includes('segment_activity_family_mismatch:0'));
});
test('MET refuses unknown activity code and under-age population',()=>{
  const unknown=structuredClone(metAdultFixture);unknown.activity.compendiumCode='99999';
  assert.notEqual(E.estimateCompendiumResistance(unknown).status,'estimated');
  const under=structuredClone(metAdultFixture);under.athlete.ageYears=18;
  assert.ok(E.estimateCompendiumResistance(under).rejectionReasons.includes('no_adult_compendium_model_for_under_19'));
});
test('No automatic calorie calculation is exposed by prepare',()=>{
  const r=E.prepare({athlete:{weightKg:70},activity:{activityFamily:'resistance'},session:{totalDurationSeconds:300},segments:[{segmentType:'work',durationSeconds:120}]});
  assert.equal(r.calculationAvailable,false);
  assert.equal(r.grossKcal,undefined);
  assert.equal(r.netKcal,undefined);
});

console.log(`Phase 4.4 Resistance Model Validation: ${passed.length}/${passed.length} checks passed`);
