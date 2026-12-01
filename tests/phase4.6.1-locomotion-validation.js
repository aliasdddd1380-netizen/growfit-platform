'use strict';
const fs=require('node:fs'), vm=require('node:vm'), assert=require('node:assert/strict'), path=require('node:path');
const context=vm.createContext({A:{}, Date, JSON, Math, Number, String, Array, Object, Set});
vm.runInContext(fs.readFileSync(path.join(__dirname,'../source/src/exercise-energy-engine.js'),'utf8'),context);
const E=context.A.exerciseEnergy;
let passed=0;
function test(name,fn){try{fn();passed++;}catch(e){console.error(name);throw e;}}
function acsm(mode='walking',speed=80,grade=0){return {athlete:{ageYears:35,weightKg:70},activity:{activityFamily:'cardio',activityMode:mode,method:'acsm_treadmill',surface:'treadmill',steadyState:true,speedMPerMin:speed,speedSourceType:'measured',gradeFraction:grade,gradeSourceType:'measured'},session:{energyTrackingEnabled:true,completed:true,plannedOrActual:'actual',durationSeconds:1800,durationSourceType:'user_reported',pausedDurationSeconds:0}};}
function comp(code='17190',mode='walking',age=35){return {athlete:{ageYears:age,weightKg:70},activity:{activityFamily:'cardio',activityMode:mode,method:'compendium_2024',compendiumCode:code,compendiumCodeSource:'coach_selected',compendiumMatchVerified:true},session:{energyTrackingEnabled:true,completed:true,plannedOrActual:'actual',durationSeconds:1800,durationSourceType:'user_reported',pausedDurationSeconds:0}};}
function reject(x,reason){const r=E.estimateWalkingRunning(x);assert.notEqual(r.status,'estimated');assert.equal(r.grossKcal,null);assert.equal(r.netKcal,null);assert.ok(r.rejectionReasons.includes(reason),JSON.stringify(r));}
test('ACSM walking flat reproduces expected VO2 and kcal',()=>{const r=E.estimateWalkingRunning(acsm('walking',80,0));assert.equal(r.status,'estimated');assert.equal(r.physiology.vo2MlKgMin,11.5);assert.equal(r.grossKcal,120.8);assert.equal(r.netKcal,84);assert.equal(r.range,null);assert.equal(r.components.epocKcal,null);});
test('ACSM walking incline includes grade term',()=>{const r=E.estimateWalkingRunning(acsm('walking',90,.05));assert.equal(r.status,'estimated');assert.equal(r.physiology.vo2MlKgMin,20.6);assert.equal(r.grossKcal,216.3);assert.equal(r.netKcal,179.6);});
test('ACSM running flat uses running coefficient',()=>{const r=E.estimateWalkingRunning(acsm('running',180,0));assert.equal(r.status,'estimated');assert.equal(r.physiology.vo2MlKgMin,39.5);assert.equal(r.grossKcal,414.8);assert.equal(r.netKcal,378);});
test('ACSM accepts km/h and percent-grade input',()=>{const x=acsm();delete x.activity.speedMPerMin;delete x.activity.gradeFraction;x.activity.speedKph=5.4;x.activity.gradePercent=5;const r=E.estimateWalkingRunning(x);assert.equal(r.status,'estimated');assert.equal(r.physiology.speedMPerMin,90);assert.equal(r.physiology.gradeFraction,.05);assert.equal(r.physiology.vo2MlKgMin,20.6);});
test('walking speed below ACSM range rejected',()=>reject(acsm('walking',40,0),'walking_speed_outside_acsm_range_50_to_100_m_per_min'));
test('walking speed above ACSM range rejected',()=>reject(acsm('walking',110,0),'walking_speed_outside_acsm_range_50_to_100_m_per_min'));
test('running speed below ACSM range rejected',()=>reject(acsm('running',120,0),'running_speed_below_acsm_range_above_134_m_per_min'));
test('non-treadmill ACSM request rejected',()=>{const x=acsm();x.activity.surface='outdoor';reject(x,'acsm_equation_requires_treadmill');});
test('non-steady-state ACSM request rejected',()=>{const x=acsm();x.activity.steadyState=false;reject(x,'acsm_requires_steady_state_bout');});
test('ACSM grade above implementation range rejected',()=>{const x=acsm();x.activity.gradeFraction=.2;const r=E.estimateWalkingRunning(x);assert.notEqual(r.status,'estimated');assert.ok(r.missingInputs.includes('activity.gradeFraction_between_0_and_0.15'));});
test('ACSM requires explicit grade source',()=>{const x=acsm();delete x.activity.gradeSourceType;const r=E.estimateWalkingRunning(x);assert.notEqual(r.status,'estimated');assert.ok(r.missingInputs.includes('activity.gradeSourceType'));});
test('ACSM paused session rejected',()=>{const x=acsm();x.session.pausedDurationSeconds=120;reject(x,'acsm_treadmill_requires_continuous_active_duration_without_pauses');});
test('ACSM requires completed actual session',()=>{const x=acsm();x.session.completed=false;reject(x,'session_must_be_completed_actual');});
test('Adult Compendium walking code',()=>{const r=E.estimateWalkingRunning(comp('17190','walking',35));assert.equal(r.status,'estimated');assert.equal(r.compendium.met,3.8);assert.equal(r.grossKcal,139.6);assert.equal(r.netKcal,102.9);assert.equal(r.compendium.baselineMlKgMin,3.5);});
test('Adult Compendium running code',()=>{const r=E.estimateWalkingRunning(comp('12050','running',35));assert.equal(r.status,'estimated');assert.equal(r.compendium.met,9.3);assert.equal(r.grossKcal,341.8);});
test('Adult hiking code',()=>{const r=E.estimateWalkingRunning(comp('17082','hiking',35));assert.equal(r.status,'estimated');assert.equal(r.compendium.met,5.3);});
test('Older Adult walking uses 2.7 baseline',()=>{const r=E.estimateWalkingRunning(comp('1719060','walking',66));assert.equal(r.status,'estimated');assert.equal(r.compendium.baselineMlKgMin,2.7);assert.equal(r.grossKcal,150.3);assert.equal(r.netKcal,121.9);});
test('Adult code is not used for older adult',()=>reject(comp('17190','walking',66),'no_compendium_locomotion_record_for_age_and_code'));
test('Older running supports only listed code',()=>{const r=E.estimateWalkingRunning(comp('1202860','running',65));assert.equal(r.status,'estimated');assert.equal(r.compendium.met,8.5);});
test('No hiking extrapolation for older adults',()=>reject(comp('17080','hiking',65),'no_compendium_locomotion_record_for_age_and_code'));
test('Compendium mode and code must match',()=>reject(comp('12050','walking',35),'compendium_code_does_not_match_activity_mode'));
test('Compendium selection must be verified',()=>{const x=comp();x.activity.compendiumMatchVerified=false;reject(x,'compendium_activity_match_not_verified');});
test('Compendium pauses must be excluded from active duration',()=>{const x=comp();x.session.pausedDurationSeconds=300;reject(x,'compendium_duration_must_exclude_pauses');});
test('No automatic model choice without explicit method',()=>{const x=acsm();delete x.activity.method;delete x.activity.compendiumCode;reject(x,'explicit_locomotion_method_required');});
test('Locomotion registry entries are restricted and not auto-selectable',()=>{for(const id of ['locomotion_acsm_treadmill_steady_state','locomotion_compendium_2024_adult','locomotion_compendium_2024_older_adult']){const m=E.getModel(id);assert.equal(m.releaseStatus,'restricted');assert.equal(m.autoSelectable,false);}});
console.log(`Phase 4.6.1 locomotion validation: ${passed}/${passed} tests passed`);
