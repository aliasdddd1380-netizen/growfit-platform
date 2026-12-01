'use strict';
const fs=require('node:fs'), vm=require('node:vm'), assert=require('node:assert/strict'), path=require('node:path');
const context=vm.createContext({A:{}, Date, JSON, Math, Number, String, Array, Object, Set});
vm.runInContext(fs.readFileSync(path.join(__dirname,'../source/src/exercise-energy-engine.js'),'utf8'),context);
const E=context.A.exerciseEnergy;
let passed=0;
function test(name,fn){try{fn();passed++;}catch(e){console.error(name);throw e;}}
function fixture(code='02056',age=30,mode='bodyweight_resistance'){
 return {athlete:{ageYears:age,weightKg:70},activity:{activityFamily:'resistance',activityMode:mode,compendiumCode:code,compendiumCodeSource:'coach_selected',compendiumMatchVerified:true},session:{energyTrackingEnabled:true,completed:true,activityClassificationComplete:true,plannedOrActual:'actual',estimatedTimingCoverage:'complete',estimatedTimingCounts:{expectedWork:2,timedWork:2,expectedRest:1,timedRest:1}},segments:[{segmentId:'w1',segmentType:'work',activityFamily:'resistance',activityMode:mode,durationSeconds:30,sourceType:'estimated'},{segmentId:'r1',segmentType:'passive_rest',activityFamily:'resistance',durationSeconds:60,sourceType:'estimated'},{segmentId:'w2',segmentType:'work',activityFamily:'resistance',activityMode:mode,durationSeconds:30,sourceType:'estimated'}]};
}
function reject(x,reason){const r=E.estimateResistance(x);assert.notEqual(r.status,'estimated');assert.equal(r.grossKcal,null);assert.equal(r.netKcal,null);assert.ok(r.rejectionReasons.includes(reason),JSON.stringify(r));}
for(const [code,met] of Object.entries({'02020':7.5,'02022':3.8,'02024':2.8,'02032':6,'02056':3,'02057':6.5}))test('Adult code '+code,()=>{const r=E.estimateResistance(fixture(code));assert.equal(r.status,'estimated');assert.equal(r.compendium.met,met);assert.equal(r.grossKcal,Math.round(met*3.5*70/200*2*10)/10);assert.equal(r.netKcal,Math.round((met-1)*3.5*70/200*2*10)/10);assert.equal(r.confidence,'low');assert.equal(r.range,null);assert.equal(r.components.epocKcal,null);});
test('Older calisthenics uses older baseline',()=>{const r=E.estimateResistance(fixture('0202260',65));assert.equal(r.status,'estimated');assert.equal(r.compendium.baselineMlKgMin,2.7);assert.equal(r.compendium.met,3.5);assert.equal(r.grossKcal,6.6);assert.equal(r.netKcal,4.7);});
test('Older adult does not silently use adult bodyweight code',()=>reject(fixture('02056',65),'code_not_available_in_older_adult_compendium'));
test('Adult does not silently use older code',()=>reject(fixture('0202260',35),'code_not_available_in_adult_compendium'));
test('Light isometric plank explicit match',()=>{const r=E.estimateResistance(fixture('02024',30,'isometric'));assert.equal(r.status,'estimated');assert.equal(r.compendium.met,2.8);});
test('Isometric does not inherit vigorous MET',()=>reject(fixture('02057',30,'isometric'),'isometric_requires_verified_light_calisthenics_code_02024'));
test('No inferred older plank code',()=>reject(fixture('0202260',65,'isometric'),'isometric_requires_verified_light_calisthenics_code_02024'));
test('Plyometric code cannot be borrowed from vigorous calisthenics',()=>reject(fixture('02020',30,'plyometric'),'plyometric_protocol_research_only'));
test('Mixed subtype row cannot be hidden by explicit generic code',()=>{const x=fixture();x.segments[2].activityMode='plyometric';reject(x,'plyometric_protocol_research_only');});
test('Legacy plyo kind cannot be hidden by standard set mode',()=>{const x=fixture();x.activities=[{legacyKind:'plyo',activityMode:'standard_sets'}];reject(x,'plyometric_protocol_research_only');});
test('Known bodyweight cannot borrow weight lifting MET',()=>reject(fixture('02050'),'bodyweight_activity_code_mismatch'));
test('Explicit match remains mandatory',()=>{const x=fixture();x.activity.compendiumMatchVerified=false;reject(x,'compendium_activity_match_not_verified');});
test('Research records are nonexecutable',()=>{for(const id of ['bodyweight_dfam_2022_research','bodyweight_duration_patterns_research','isometric_plank_research','plyometric_jump_research']){const m=E.getModel(id);assert.equal(m.releaseStatus,'research_only');assert.equal(m.autoSelectable,false);assert.equal(m.outputScope,'not_enabled');}});
test('Adapter carries exercise mode and legacy subtype and rejects plyometric',()=>{const args={athlete:{weight:70,age:30},planDay:{ex:[{id:'e',name:'Box jump',sys:'fplyo',k:'plyo'}]},log:{fin:true,energyTracking:{enabled:true,exercises:{}},sets:{e:[{d:true,energyTiming:{durationSeconds:30,sourceType:'estimated',recordingMethod:'user_estimated'}}]}},slotMetadata:{e:[{set:0,step:0,rest:0,restExpected:false}]},modelSelection:{compendiumCode:'02020',compendiumCodeSource:'coach_selected',compendiumMatchVerified:true}};const a=E.adaptGrowFitResistanceInput(args);assert.equal(a.canonicalInput.activities[0].legacyKind,'plyo');assert.equal(a.canonicalInput.activities[0].activityMode,'plyometric');const r=E.estimateGrowFitResistance(args);assert.notEqual(r.status,'estimated');assert.ok(r.estimate.rejectionReasons.includes('plyometric_protocol_research_only'));});
console.log(`Phase 4.5 bodyweight validation: ${passed}/${passed} tests passed`);
