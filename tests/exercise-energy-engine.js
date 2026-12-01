const fs = require('node:fs');
const vm = require('node:vm');
const assert = require('node:assert/strict');
const source = fs.readFileSync(require('node:path').join(__dirname, '../source/src/exercise-energy-engine.js'), 'utf8');
const context = vm.createContext({A:{}, Date, JSON, Math, Number, String, Array, Object, Set});
vm.runInContext(source, context, {filename:'exercise-energy-engine.js'});
const E = context.A.exerciseEnergy;
const passed = [];
function test(name, fn) { fn(); passed.push(name); }
const base = {
  athlete:{weightKg:72.5,heightCm:178,ageYears:31,nonExerciseActivityLevel:'moderate'},
  activity:{activityId:'a1',exerciseId:'run-1',activityFamily:'cardio',activityMode:'running',plannedOrActual:'actual'},
  session:{sessionId:'s1',totalDurationSeconds:1800},
  segments:[
    {segmentType:'warmup',durationSeconds:300,sourceType:'user_reported'},
    {segmentType:'work',durationSeconds:1200,sourceType:'measured'},
    {segmentType:'cooldown',durationSeconds:300,sourceType:'user_reported'}
  ],
  energyAccounting:{tdeeBasis:'unknown',exerciseEnergyPolicy:'not_configured',automaticExerciseAdditionAllowed:false}
};
test('module version and capabilities',()=>{assert.equal(E.version,'0.15.0');assert.equal(E.capabilities.energyEstimation,true);assert.equal(E.capabilities.executionLogAdapter,true);assert.equal(E.capabilities.modelRegistry,true);assert.equal(E.capabilities.restrictedResistanceEstimation,true);assert.equal(E.capabilities.acsmWalkingRunningEstimation,true);assert.equal(E.capabilities.locomotionCompendiumEstimation,true)});
test('convert minutes to seconds',()=>assert.equal(E.convert.toSeconds(2,'min'),120));
test('convert km to meters',()=>assert.equal(E.convert.toMeters(1.5,'km'),1500));
test('convert pounds to kg',()=>assert.ok(Math.abs(E.convert.toKilograms(100,'lb')-45.359237)<1e-8));
test('reject unsupported unit',()=>assert.equal(E.convert.toSeconds(10,'fortnight'),null));
test('normalize numeric strings',()=>assert.equal(E.normalizeInput({athlete:{weightKg:'70'}}).athlete.weightKg,70));
test('preserve invalid numeric input for validation',()=>assert.equal(E.normalizeInput({athlete:{weightKg:'heavy'}}).athlete.weightKg,'heavy'));
test('explicit activity family wins',()=>assert.equal(E.classifyActivity({activityFamily:'cardio',legacyKind:'str'}).family,'cardio'));
test('legacy resistance system classification',()=>assert.equal(E.classifyActivity({legacySystemId:'gvt'}).family,'resistance'));
test('legacy cardio system classification',()=>assert.equal(E.classifyActivity({legacySystemId:'ctmp'}).family,'cardio'));
test('legacy interval system classification',()=>assert.equal(E.classifyActivity({legacySystemId:'hiit'}).family,'interval'));
test('legacy WOD classification',()=>assert.equal(E.classifyActivity({legacySystemId:'wamrap'}).family,'mixed'));
test('ambiguous legacy time kind requires review',()=>assert.equal(E.classifyActivity({legacyKind:'time'}).needsReview,true));
test('all current GrowFit system IDs have explicit family classification',()=>{
  const ids=['st','ss','ts','gs','pe','po','cir','ds','rp','cl','py','rpy','s21','gvt','f55','fl','ng','hiit','tab','emom','bw','bss','bcir','bpy','hold','fstr','fplyo','fspd','frsa','fagi','fint','fssg','ftec','fpre','cst','clsd','ctmp','cfar','cpyr','crec','cwu','cvo2','csit','chill','wft','wrft','wlad','wchip','wamrap','wemom','wtab','wdb','wint'];
  for(const id of ids)assert.equal(E.classifyActivity({legacySystemId:id}).needsReview,false,id);
});
test('isometric, plyometric and agility systems have explicit modes',()=>{
  const hold=E.classifyActivity({legacySystemId:'hold'});assert.equal(hold.family,'resistance');assert.equal(hold.mode,'isometric');assert.equal(hold.needsReview,false);
  assert.equal(E.classifyActivity({legacySystemId:'fplyo'}).mode,'plyometric');
  assert.equal(E.classifyActivity({legacySystemId:'fagi'}).family,'sport');
  assert.equal(E.classifyActivity({legacySystemId:'fagi'}).mode,'agility_drill');
});
test('cardio recovery and warmup cooldown have distinct modes',()=>{
  assert.equal(E.classifyActivity({legacySystemId:'crec'}).mode,'active_recovery');
  assert.equal(E.classifyActivity({legacySystemId:'cwu'}).mode,'warmup_cooldown');
});
test('mixed activity segment type is accepted and aggregated separately',()=>{
  const segs=[{segmentType:'mixed_activity',durationSeconds:600,containsInternalRecovery:true}];
  const v=E.validateInput(E.normalizeInput({athlete:{weightKg:70},activity:{activityFamily:'mixed'},session:{totalDurationSeconds:600},segments:segs}));
  assert.equal(v.valid,true);
  assert.equal(E.aggregateTimeline(segs,{totalDurationSeconds:600}).durationByTypeSeconds.mixed_activity,600);
});
test('timeline sums segment types',()=>{const t=E.aggregateTimeline(base.segments,base.session);assert.equal(t.durationByTypeSeconds.work,1200);assert.equal(t.timelineDurationSeconds,1800);assert.equal(t.includedExerciseDurationSeconds,1800)});
test('pause is excluded from exercise duration',()=>{const t=E.aggregateTimeline([{segmentType:'work',durationSeconds:100},{segmentType:'pause',durationSeconds:30}],{totalDurationSeconds:130});assert.equal(t.timelineDurationSeconds,130);assert.equal(t.includedExerciseDurationSeconds,100)});
test('derive duration from timestamps',()=>{const n=E.normalizeInput({segments:[{segmentType:'work',startAt:'2026-01-01T10:00:00Z',endAt:'2026-01-01T10:01:30Z'}]});assert.equal(n.segments[0].durationSeconds,90)});
test('valid standard input passes validation',()=>assert.equal(E.validateInput(E.normalizeInput(base)).valid,true));
test('missing body weight is not silently zeroed',()=>{const r=E.prepare({activity:base.activity,session:base.session,segments:base.segments});assert.ok(r.validation.missingInputs.includes('athlete.weightKg'));assert.equal(r.status,'insufficient_data')});
test('negative body weight is invalid',()=>{const x=structuredClone(base);x.athlete.weightKg=-1;assert.equal(E.prepare(x).status,'invalid_input')});
test('overlapping timeline intervals are rejected',()=>{const x=structuredClone(base);x.segments=[{segmentType:'work',startAt:'2026-01-01T10:00:00Z',endAt:'2026-01-01T10:02:00Z'},{segmentType:'passive_rest',startAt:'2026-01-01T10:01:00Z',endAt:'2026-01-01T10:03:00Z'}];assert.ok(E.prepare(x).validation.errors.some(e=>e.code==='overlapping_timeline_segments'))});
test('session duration mismatch creates warning',()=>{const x=structuredClone(base);x.session.totalDurationSeconds=1900;assert.ok(E.prepare(x).validation.warnings.some(w=>w.code==='session_timeline_duration_mismatch'))});
test('unknown TDEE basis blocks addition',()=>assert.equal(E.checkDoubleCounting({tdeeBasis:'unknown',exerciseEnergyPolicy:'add_net',automaticExerciseAdditionAllowed:true}).allowed,false));
test('training-inclusive TDEE blocks addition',()=>assert.equal(E.checkDoubleCounting({tdeeBasis:'includes_structured_training',exerciseEnergyPolicy:'add_net',automaticExerciseAdditionAllowed:true}).allowed,false));
test('net addition requires explicit safe policy',()=>assert.equal(E.checkDoubleCounting({tdeeBasis:'excludes_structured_training',exerciseEnergyPolicy:'add_net',automaticExerciseAdditionAllowed:true}).energyToAdd,'net'));
test('manual net addition is allowed only with excluded-training basis, policy, full actual session and confirmation',()=>{
 const a={tdeeBasis:'excludes_structured_training',exerciseEnergyPolicy:'add_net',automaticExerciseAdditionAllowed:false};
 const r={scope:'actual',status:'estimated',estimatedBlocks:2,totalBlocks:2,netKcal:120};
 const g=E.checkManualNetAddition(a,r,true);assert.equal(g.allowed,true);assert.equal(g.energyToAdd,'net');assert.equal(g.applicationMode,'manual');assert.equal(g.automatic,false);
});
test('manual addition blocks unknown or training-inclusive TDEE',()=>{
 const r={scope:'actual',status:'estimated',estimatedBlocks:1,totalBlocks:1,netKcal:50};
 assert.equal(E.checkManualNetAddition({tdeeBasis:'unknown',exerciseEnergyPolicy:'add_net'},r,true).allowed,false);
 assert.equal(E.checkManualNetAddition({tdeeBasis:'includes_structured_training',exerciseEnergyPolicy:'do_not_add'},r,true).allowed,false);
});
test('manual addition blocks planned, partial, zero and unconfirmed estimates',()=>{
 const a={tdeeBasis:'excludes_structured_training',exerciseEnergyPolicy:'add_net'};
 assert.equal(E.checkManualNetAddition(a,{scope:'planned',status:'estimated',estimatedBlocks:1,totalBlocks:1,netKcal:50},true).allowed,false);
 assert.equal(E.checkManualNetAddition(a,{scope:'actual',status:'partial',estimatedBlocks:1,totalBlocks:2,netKcal:50},true).allowed,false);
 assert.equal(E.checkManualNetAddition(a,{scope:'actual',status:'estimated',estimatedBlocks:1,totalBlocks:1,netKcal:0},true).allowed,false);
 assert.equal(E.checkManualNetAddition(a,{scope:'actual',status:'estimated',estimatedBlocks:1,totalBlocks:1,netKcal:50},false).allowed,false);
});
test('prepare never invents kcal in phase 2',()=>{const r=E.prepare(base);assert.equal(r.calculationAvailable,false);assert.equal(r.grossKcal,undefined);assert.equal(r.netKcal,undefined)});

test('create optional execution state without legacy fields',()=>{const x=E.createExecutionState();assert.equal(x.schemaVersion,1);assert.equal(x.state,'active');assert.equal(x.segments.length,0);assert.equal(x.startedAt,null)});
test('getExecutionState does not mutate legacy log',()=>{const l={start:123,min:22,sets:{}};const before=structuredClone(l);const x=E.getExecutionState(l);assert.deepEqual(l,before);assert.equal(x.segments.length,0)});
test('begin execution segment stores a measured set start without inventing session start',()=>{
  const log={sets:{}};const r=E.beginExecutionSegment(log,{segmentId:'seg-start-1',planExerciseInstanceId:'ex1',activityId:'act1',slotIndex:2,setIndex:1},'2026-01-01T10:00:00.000Z');
  assert.equal(r.ok,true);assert.equal(log.execution.activeSegmentId,'seg-start-1');assert.equal(log.execution.startedAt,null);
  assert.equal(r.segment.sourceType,'measured');assert.equal(r.segment.timingMode,'app_stopwatch');assert.equal(r.segment.slotIndex,2);
});
test('only one stopwatch segment can be active per log',()=>{
  const log={};E.beginExecutionSegment(log,{segmentId:'seg-1',planExerciseInstanceId:'ex1',slotIndex:0},'2026-01-01T10:00:00Z');
  const r=E.beginExecutionSegment(log,{segmentId:'seg-2',planExerciseInstanceId:'ex1',slotIndex:1},'2026-01-01T10:00:10Z');assert.equal(r.ok,false);assert.equal(r.error,'active_segment_exists');
});
test('end execution segment records measured duration and clears active state',()=>{
  const log={};E.beginExecutionSegment(log,{segmentId:'seg-1',planExerciseInstanceId:'ex1',slotIndex:0},'2026-01-01T10:00:00Z');
  const r=E.endExecutionSegment(log,'2026-01-01T10:00:35.400Z',{status:'completed',endReason:'user_stopped'});
  assert.equal(r.ok,true);assert.equal(r.segment.durationSeconds,35.4);assert.equal(r.segment.status,'completed');assert.equal(log.execution.activeSegmentId,null);
});
test('interrupted stopwatch remains explicitly marked as interrupted',()=>{
  const log={};E.beginExecutionSegment(log,{segmentId:'seg-1',planExerciseInstanceId:'ex1',slotIndex:0},'2026-01-01T10:00:00Z');
  const r=E.endExecutionSegment(log,'2026-01-01T10:00:12Z',{status:'interrupted',endReason:'energy_tracking_disabled'});
  assert.equal(r.segment.status,'interrupted');assert.equal(r.segment.endReason,'energy_tracking_disabled');
});
test('open stopwatch interrupted on reload does not invent an end time or duration',()=>{
  const log={};E.beginExecutionSegment(log,{segmentId:'seg-open',planExerciseInstanceId:'ex1',slotIndex:0},'2026-01-01T10:00:00Z');
  const r=E.interruptOpenExecutionSegment(log,'page_reloaded_or_reopened','2026-01-01T10:01:00Z');
  assert.equal(r.ok,true);assert.equal(r.segment.status,'interrupted');assert.equal(r.segment.endAt,null);assert.equal(r.segment.durationSeconds,null);assert.equal(log.execution.activeSegmentId,null);
});
test('legacy log is marked uninstrumented',()=>{const x=E.adaptGrowFitSession({log:{start:123,min:22,fin:true,sets:{}},planDay:{ex:[]}});assert.equal(x.session.status,'legacy_uninstrumented');assert.equal(x.session.totalDurationSeconds,null);assert.equal(x.session.legacyElapsedMinutes,22);assert.equal(x.session.segments.length,0)});
test('legacy first-tick timestamp is not treated as session start',()=>{const x=E.adaptGrowFitSession({log:{start:123,min:22,sets:{}},planDay:{ex:[]}});assert.equal(x.session.startedAt,null);assert.ok(x.warnings.includes('legacy_start_is_first_set_tick_not_session_start'))});
test('legacy set values are preserved with slot index',()=>{const x=E.adaptGrowFitSession({log:{sets:{ex1:[{w:60,r:8,d:true},{w:55,r:9,d:false}]}},planDay:{ex:[{id:'ex1',name:'Bench Press',sys:'st',k:'str'}]}});assert.equal(x.activities[0].planExerciseInstanceId,'ex1');assert.equal(x.activities[0].sets[0].slotIndex,0);assert.equal(x.activities[0].sets[0].legacyValues.w,60);assert.equal(x.activities[0].sets[0].completed,true);assert.equal(x.activities[0].sets[1].completed,false)});
test('legacy system is classified conservatively',()=>{const x=E.adaptGrowFitSession({log:{sets:{}},planDay:{ex:[{id:'ex1',name:'Treadmill',sys:'cst',k:'card'}]}});assert.equal(x.activities[0].activityFamily,'cardio');assert.equal(x.activities[0].classificationNeedsReview,false)});
test('no stable exercise ID is invented from name',()=>{const x=E.adaptGrowFitSession({log:{sets:{}},planDay:{ex:[{id:'ex1',name:'Bench Press',sys:'st',k:'str'}]}});assert.equal(x.activities[0].exerciseId,null);assert.equal(x.activities[0].legacyExerciseName,'Bench Press')});
test('new execution timeline is passed through',()=>{const seg={segmentId:'seg1',segmentType:'work',planExerciseInstanceId:'ex1',slotIndex:0,durationSeconds:30,sourceType:'measured'};const x=E.adaptGrowFitSession({log:{execution:{schemaVersion:1,state:'completed',segments:[seg],activityIds:{ex1:'act1'}},sets:{ex1:[{w:20,r:10,d:true}]}},planDay:{ex:[{id:'ex1',name:'Squat',sys:'st',k:'str'}]}});assert.equal(x.session.segments.length,1);assert.equal(x.activities[0].activityId,'act1');assert.equal(Array.from(x.activities[0].sets[0].executionSegmentIds).join(','),'seg1')});
test('session duration comes only from new execution timestamps',()=>{const x=E.adaptGrowFitSession({log:{min:30,execution:{state:'completed',startedAt:'2026-01-01T10:00:00Z',endedAt:'2026-01-01T10:30:00Z',segments:[]}},planDay:{ex:[]}});assert.equal(x.session.totalDurationSeconds,1800)});
test('legacy duration is never substituted for measured session duration',()=>{const x=E.adaptGrowFitSession({log:{min:30,start:123,sets:{}},planDay:{ex:[]}});assert.equal(x.session.totalDurationSeconds,null);assert.ok(x.warnings.includes('legacy_elapsed_minutes_not_used_as_active_duration'))});
test('adapter leaves original log unchanged',()=>{const l={start:123,min:15,sets:{ex1:[{w:40,r:10,d:true}]}};const before=structuredClone(l);E.adaptGrowFitSession({log:l,planDay:{ex:[{id:'ex1',name:'Squat',sys:'st',k:'str'}]}});assert.deepEqual(l,before)});


const estimatedLog = {
  energyTracking:{enabled:true,exercises:{
    ex1:{averageRestSeconds:60,averageRestSourceType:'estimated',averageRestRecordingMethod:'user_estimated',restOverrides:{'0':{durationSeconds:75,sourceType:'estimated',recordingMethod:'user_estimated'}}}
  }},
  sets:{ex1:[
    {w:40,r:10,d:true,energyTiming:{durationSeconds:35,sourceType:'estimated',recordingMethod:'user_estimated'}},
    {w:40,r:10,d:true,energyTiming:{durationSeconds:42,sourceType:'estimated',recordingMethod:'user_estimated'}},
    {w:40,r:10,d:true,energyTiming:{durationSeconds:39,sourceType:'estimated',recordingMethod:'user_estimated'}}
  ]}
};
test('estimated timing is disabled unless the session toggle is enabled',()=>{
  const r=E.buildEstimatedSegments({log:{sets:estimatedLog.sets},planDay:{ex:[{id:'ex1',sys:'st',k:'str'}]}});
  assert.equal(r.enabled,false);assert.equal(r.segments.length,0);
});
test('each completed set creates a user-estimated work segment without fake timestamps',()=>{
  const r=E.buildEstimatedSegments({log:estimatedLog,planDay:{ex:[{id:'ex1',sys:'st',k:'str'}]},slotMetadata:{ex1:[{set:0,step:0},{set:1,step:0},{set:2,step:0}]}});
  const work=r.segments.filter(x=>x.segmentType==='work');
  assert.equal(work.length,3);assert.equal(work[0].durationSeconds,35);assert.equal(work[0].sourceType,'estimated');
  assert.equal(work[0].startAt,null);assert.equal(work[0].endAt,null);assert.equal(work[0].recordingMethod,'user_estimated');
});
test('per-movement average rest fills gaps and per-gap override takes precedence',()=>{
  const r=E.buildEstimatedSegments({log:estimatedLog,planDay:{ex:[{id:'ex1',sys:'st',k:'str'}]},slotMetadata:{ex1:[{set:0,step:0},{set:1,step:0},{set:2,step:0}]}});
  const rests=r.segments.filter(x=>x.segmentType==='passive_rest');
  assert.equal(rests.length,2);assert.equal(rests[0].durationSeconds,75);assert.equal(rests[1].durationSeconds,60);
});
test('movement average rest is not applied inside drop-set or cluster mini-sets',()=>{
  const log={energyTracking:{enabled:true,exercises:{ex1:{averageRestSeconds:60}}},sets:{ex1:[
    {d:true,energyTiming:{durationSeconds:20}},{d:true,energyTiming:{durationSeconds:18}},{d:true,energyTiming:{durationSeconds:17}}
  ]}};
  const r=E.buildEstimatedSegments({log,planDay:{ex:[{id:'ex1',sys:'ds',k:'str'}]},slotMetadata:{ex1:[{set:0,step:0,rest:0},{set:0,step:1,rest:0},{set:1,step:0,rest:90}]}});
  const rests=r.segments.filter(x=>x.segmentType==='passive_rest');
  assert.equal(rests.length,1);assert.equal(rests[0].durationSeconds,60);
});
test('missing completed-set duration is surfaced and never replaced with zero',()=>{
  const log={energyTracking:{enabled:true,exercises:{}},sets:{ex1:[{d:true,energyTiming:{durationSeconds:null}}]}};
  const r=E.buildEstimatedSegments({log,planDay:{ex:[{id:'ex1',sys:'st',k:'str'}]},slotMetadata:{ex1:[{set:0,step:0}]}});
  assert.equal(r.segments[0].durationSeconds,null);assert.ok(r.missingInputs.includes('activities.ex1.sets[0].durationSeconds'));
});
test('uncompleted slots are excluded even if a time was typed',()=>{
  const log={energyTracking:{enabled:true,exercises:{}},sets:{ex1:[{d:false,energyTiming:{durationSeconds:45}}]}};
  const r=E.buildEstimatedSegments({log,planDay:{ex:[{id:'ex1',sys:'st',k:'str'}]},slotMetadata:{ex1:[{set:0,step:0}]}});
  assert.equal(r.segments.length,0);assert.ok(r.warnings.some(x=>x.includes('timing_entered_for_uncompleted_set')));
});
test('missing between-set rest is recorded as missing instead of assumed',()=>{
  const log={energyTracking:{enabled:true,exercises:{}},sets:{ex1:[{d:true,energyTiming:{durationSeconds:30}},{d:true,energyTiming:{durationSeconds:32}}]}};
  const r=E.buildEstimatedSegments({log,planDay:{ex:[{id:'ex1',sys:'st',k:'str'}]},slotMetadata:{ex1:[{set:0,step:0,rest:60},{set:1,step:0,rest:60}]}});
  const rest=r.segments.find(x=>x.segmentType==='passive_rest');assert.ok(rest);assert.equal(rest.durationSeconds,null);
  assert.ok(r.missingInputs.includes('activities.ex1.restAfterSlot[0]'));
});
test('interval recovery type remains unresolved until athlete specifies it',()=>{
  const log={energyTracking:{enabled:true,exercises:{ex1:{averageRestSeconds:90}}},sets:{ex1:[{d:true,energyTiming:{durationSeconds:30}},{d:true,energyTiming:{durationSeconds:30}}]}};
  const r=E.buildEstimatedSegments({log,planDay:{ex:[{id:'ex1',sys:'cvo2',k:'int'}]},slotMetadata:{ex1:[{set:0,step:0,rest:180},{set:1,step:0,rest:180}]}});
  assert.equal(r.segments.filter(x=>x.segmentType==='active_recovery'||x.segmentType==='passive_rest').length,0);
  assert.ok(r.missingInputs.includes('activities.ex1.restRecoveryType[0]'));
});
test('athlete-selected active recovery is represented separately',()=>{
  const log={energyTracking:{enabled:true,exercises:{ex1:{averageRestSeconds:90,recoveryType:'active_recovery'}}},sets:{ex1:[{d:true,energyTiming:{durationSeconds:30}},{d:true,energyTiming:{durationSeconds:30}}]}};
  const r=E.buildEstimatedSegments({log,planDay:{ex:[{id:'ex1',sys:'cvo2',k:'int'}]},slotMetadata:{ex1:[{set:0,step:0,rest:180},{set:1,step:0,rest:180}]}});
  assert.equal(r.segments.filter(x=>x.segmentType==='active_recovery').length,1);
});
test('zero-second rest override is honored as an explicit no-rest interval',()=>{
  const log={energyTracking:{enabled:true,exercises:{ex1:{averageRestSeconds:60,restOverrides:{'0':{durationSeconds:0}}}}},sets:{ex1:[{d:true,energyTiming:{durationSeconds:30}},{d:true,energyTiming:{durationSeconds:30}}]}};
  const r=E.buildEstimatedSegments({log,planDay:{ex:[{id:'ex1',sys:'st',k:'str'}]},slotMetadata:{ex1:[{set:0,step:0},{set:1,step:0}]}});
  assert.equal(r.segments.filter(x=>x.segmentType==='passive_rest').length,0);
});
test('WOD overall duration is represented as mixed elapsed activity, not pure work',()=>{
  const log={energyTracking:{enabled:true,exercises:{}},sets:{ex1:[{d:true,energyTiming:{durationSeconds:600}}]}};
  const r=E.buildEstimatedSegments({log,planDay:{ex:[{id:'ex1',sys:'wamrap',k:'wod'}]},slotMetadata:{ex1:[{set:0,step:0}]}});
  assert.equal(r.segments[0].segmentType,'mixed_activity');
  assert.equal(r.segments[0].durationSeconds,600);assert.equal(r.segments[0].containsInternalRecovery,true);assert.equal(r.segments[0].recoveryBreakdownAvailable,false);
  assert.equal(r.segments[0].status,'estimated_elapsed_with_internal_recovery');
});
test('cardio active recovery is not mislabeled as ordinary work',()=>{
  const log={energyTracking:{enabled:true,exercises:{}},sets:{ex1:[{d:true,energyTiming:{durationSeconds:180}}]}};
  const r=E.buildEstimatedSegments({log,planDay:{ex:[{id:'ex1',sys:'crec',k:'card'}]},slotMetadata:{ex1:[{set:0,step:0}]}});
  assert.equal(r.segments[0].segmentType,'active_recovery');
  assert.equal(r.segments[0].activityFamily,'cardio');
  assert.equal(r.segments[0].activityMode,'active_recovery');
});
test('warmup cooldown requires explicit athlete-selected role',()=>{
  const log={energyTracking:{enabled:true,exercises:{}},sets:{ex1:[{d:true,energyTiming:{durationSeconds:300}}]}};
  const planDay={ex:[{id:'ex1',sys:'cwu',k:'card'}]};
  const unresolved=E.buildEstimatedSegments({log,planDay,slotMetadata:{ex1:[{set:0,step:0}]}});
  assert.equal(unresolved.segments[0].segmentType,'work');
  assert.equal(unresolved.segments[0].status,'needs_review');
  assert.ok(unresolved.missingInputs.includes('activities.ex1.segmentRole'));
  log.energyTracking.exercises.ex1={segmentRole:'warmup'};
  const resolved=E.buildEstimatedSegments({log,planDay,slotMetadata:{ex1:[{set:0,step:0}]}});
  assert.equal(resolved.segments[0].segmentType,'warmup');
  assert.equal(resolved.missingInputs.includes('activities.ex1.segmentRole'),false);
});
test('unresolved activity family blocks complete timing coverage',()=>{
  const log={energyTracking:{enabled:true,exercises:{}},sets:{ex1:[{d:true,energyTiming:{durationSeconds:30}}]}};
  const r=E.buildEstimatedSegments({log,planDay:{ex:[{id:'ex1',sys:'unknown-system',k:'time'}]},slotMetadata:{ex1:[{set:0,step:0}]}});
  assert.equal(r.coverage,'partial');
  assert.ok(r.missingInputs.includes('activities.ex1.activityFamily'));
});
test('group movement with no planned rest does not invent a missing rest gap',()=>{
  const log={energyTracking:{enabled:true,exercises:{}},sets:{ex1:[{d:true,energyTiming:{durationSeconds:20}},{d:true,energyTiming:{durationSeconds:25}}]}};
  const r=E.buildEstimatedSegments({log,planDay:{ex:[{id:'ex1',sys:'ss',k:'str'}]},slotMetadata:{ex1:[{set:0,step:0,rest:0,restExpected:false},{set:1,step:0,rest:0,restExpected:false}]}});
  assert.equal(r.segments.filter(x=>x.segmentType==='passive_rest').length,0);
  assert.equal(r.missingInputs.some(x=>x.includes('restAfterSlot')),false);
});
test('group movement can still record an athlete-reported gap when no rest was prescribed',()=>{
  const log={energyTracking:{enabled:true,exercises:{ex1:{averageRestSeconds:15}}},sets:{ex1:[{d:true,energyTiming:{durationSeconds:20}},{d:true,energyTiming:{durationSeconds:25}}]}};
  const r=E.buildEstimatedSegments({log,planDay:{ex:[{id:'ex1',sys:'ss',k:'str'}]},slotMetadata:{ex1:[{set:0,step:0,rest:0,restExpected:false},{set:1,step:0,rest:0,restExpected:false}]}});
  const rest=r.segments.find(x=>x.segmentType==='passive_rest');
  assert.ok(rest);assert.equal(rest.durationSeconds,15);
});
test('group identity and position survive the estimated segment adapter',()=>{
  const log={energyTracking:{enabled:true,exercises:{ex1:{averageRestSeconds:60}}},sets:{ex1:[
    {d:true,energyTiming:{durationSeconds:20}},{d:true,energyTiming:{durationSeconds:25}}
  ]}};
  const r=E.buildEstimatedSegments({log,planDay:{ex:[{id:'ex1',sys:'ss',k:'str',g:'A'}]},slotMetadata:{ex1:[
    {set:0,step:0,rest:0,restExpected:false,grouped:true,groupPosition:1,groupSize:2,groupIsLast:true},
    {set:1,step:0,rest:90,restExpected:true,grouped:true,groupPosition:1,groupSize:2,groupIsLast:true}
  ]}});
  const work=r.segments.find(x=>x.segmentType==='work');
  const rest=r.segments.find(x=>x.segmentType==='passive_rest');
  assert.equal(work.groupId,'A');assert.equal(work.groupPosition,1);assert.equal(work.groupSize,2);assert.equal(work.groupIsLast,true);
  assert.equal(rest.groupId,'A');assert.equal(rest.groupPosition,1);assert.equal(rest.groupIsLast,true);
});
test('measured WOD timing replaces estimated mixed elapsed block without duplication',()=>{
  const log={
    energyTracking:{enabled:true,exercises:{}},
    sets:{wod1:[{d:true,energyTiming:{durationSeconds:600,sourceType:'estimated'}}]},
    execution:{state:'completed',segments:[{segmentId:'measured-wod',segmentType:'work',planExerciseInstanceId:'wod1',slotIndex:0,durationSeconds:605,sourceType:'measured',status:'completed'}]}
  };
  const r=E.adaptGrowFitSession({log,planDay:{ex:[{id:'wod1',name:'WOD',sys:'wamrap',k:'wod'}]},slotMetadata:{wod1:[{set:0,step:0}]}});
  assert.equal(r.session.segments.length,1);
  assert.equal(r.session.segments[0].segmentId,'measured-wod');
});
test('estimated timing adapter preserves sparse slot indexes',()=>{
  const log={energyTracking:{enabled:true,exercises:{}},sets:{ex1:[{d:true,energyTiming:{durationSeconds:30}},,{d:true,energyTiming:{durationSeconds:35}}]}};
  const r=E.adaptGrowFitSession({log,planDay:{ex:[{id:'ex1',name:'Squat',sys:'st',k:'str'}]},slotMetadata:{ex1:[{set:0},{set:1},{set:2}]}});
  assert.equal(r.activities[0].sets.length,3);assert.equal(r.activities[0].sets[2].slotIndex,2);
});
test('session adapter passes estimated work and rest segments to the energy contract',()=>{
  const log={energyTracking:{enabled:true,exercises:{ex1:{averageRestSeconds:60}}},sets:{ex1:[
    {d:true,energyTiming:{durationSeconds:35}},{d:true,energyTiming:{durationSeconds:40}}
  ]}};
  const r=E.adaptGrowFitSession({log,planDay:{ex:[{id:'ex1',name:'Squat',sys:'st',k:'str'}]},slotMetadata:{ex1:[{set:0,step:0},{set:1,step:0}]}});
  assert.equal(r.session.energyTrackingEnabled,true);assert.equal(r.session.segments.length,3);
  assert.equal(r.session.sourceType,'estimated');assert.equal(r.session.estimatedTimingCoverage,'complete');
});
test('measured stopwatch and manual estimates merge by set without duplicate work',()=>{
  const log={energyTracking:{enabled:true,exercises:{ex1:{averageRestSeconds:60}}},execution:{schemaVersion:1,state:'active',activeSegmentId:null,activityIds:{ex1:'act1'},segments:[
    {segmentId:'measured-set-0',segmentType:'work',planExerciseInstanceId:'ex1',activityId:'act1',slotIndex:0,durationSeconds:31,sourceType:'measured',timingMode:'app_stopwatch',status:'completed'}
  ]},sets:{ex1:[
    {d:true,energyTiming:{durationSeconds:31,sourceType:'measured',recordingMethod:'app_stopwatch'}},
    {d:true,energyTiming:{durationSeconds:42,sourceType:'estimated',recordingMethod:'user_estimated'}}
  ]}};
  const r=E.adaptGrowFitSession({log,planDay:{ex:[{id:'ex1',name:'Squat',sys:'st',k:'str'}]},slotMetadata:{ex1:[{set:0,step:0},{set:1,step:0}]}});
  const work=r.session.segments.filter(x=>x.segmentType==='work');
  assert.equal(work.length,2);assert.equal(work.find(x=>x.segmentId==='measured-set-0').sourceType,'measured');
  assert.equal(work.find(x=>x.slotIndex===1).durationSeconds,42);assert.equal(r.session.sourceType,'mixed');
  assert.ok(r.warnings.includes('measured_and_estimated_segments_merged_measured_preferred_per_set'));
});
test('measured WOD stopwatch explicitly flags internal recovery',()=>{
  const log={};E.beginExecutionSegment(log,{segmentId:'wod-1',planExerciseInstanceId:'wod1',slotIndex:0,containsInternalRecovery:true,recoveryBreakdownAvailable:false},'2026-01-01T10:00:00Z');
  const seg=log.execution.segments[0];assert.equal(seg.containsInternalRecovery,true);assert.equal(seg.recoveryBreakdownAvailable,false);
});
test('measured timing is excluded until its set is checked complete',()=>{
  const log={execution:{segments:[{segmentId:'unchecked',segmentType:'work',planExerciseInstanceId:'ex1',slotIndex:0,durationSeconds:28,sourceType:'measured',status:'completed'}]},sets:{ex1:[{d:false,energyTiming:{durationSeconds:28,sourceType:'measured',recordingMethod:'app_stopwatch'}}]}};
  const r=E.adaptGrowFitSession({log,planDay:{ex:[{id:'ex1',name:'Squat',sys:'st',k:'str'}]}});
  assert.equal(r.session.segments.length,0);assert.ok(r.warnings.includes('incomplete_or_unchecked_measured_sets_excluded:1'));
});
test('interrupted stopwatch duration is never reinterpreted as a valid estimate',()=>{
  const log={energyTracking:{enabled:true,exercises:{}},sets:{ex1:[{d:true,energyTiming:{durationSeconds:18,sourceType:'measured',recordingMethod:'app_stopwatch',status:'interrupted'}}]}};
  const r=E.buildEstimatedSegments({log,planDay:{ex:[{id:'ex1',sys:'st',k:'str'}]},slotMetadata:{ex1:[{set:0,step:0}]}});
  assert.equal(r.segments[0].durationSeconds,null);assert.equal(r.segments[0].status,'interrupted');assert.equal(r.segments[0].sourceType,'measured');
});
test('measured timing is excluded when its stopwatch was interrupted',()=>{
  const log={energyTracking:{enabled:true,exercises:{}},execution:{segments:[{segmentId:'interrupted',segmentType:'work',planExerciseInstanceId:'ex1',slotIndex:0,durationSeconds:12,sourceType:'measured',status:'interrupted'}]},sets:{ex1:[{d:true,energyTiming:{durationSeconds:12,sourceType:'measured',recordingMethod:'app_stopwatch',status:'interrupted'}}]}};
  const r=E.adaptGrowFitSession({log,planDay:{ex:[{id:'ex1',name:'Squat',sys:'st',k:'str'}]}});
  assert.equal(r.session.segments.length,1);assert.equal(r.session.segments[0].durationSeconds,null);assert.equal(r.session.segments[0].status,'interrupted');assert.equal(r.session.sourceType,'measured');assert.ok(r.warnings.includes('incomplete_or_unchecked_measured_sets_excluded:1'));
});
test('estimated session adapter does not mutate the source log',()=>{
  const log={energyTracking:{enabled:true,exercises:{ex1:{averageRestSeconds:60}}},sets:{ex1:[{d:true,energyTiming:{durationSeconds:30}},{d:true,energyTiming:{durationSeconds:35}}]}};
  const before=JSON.stringify(log);E.adaptGrowFitSession({log,planDay:{ex:[{id:'ex1',name:'Squat',sys:'st',k:'str'}]},slotMetadata:{ex1:[{set:0},{set:1}]}});assert.equal(JSON.stringify(log),before);
});


test('legacy measured work and rest are merged with manual estimates without duplicate segments',()=>{
  const log={
    energyTracking:{enabled:true,exercises:{ex1:{averageRestSeconds:60}}},
    sets:{ex1:[{d:true,energyTiming:{durationSeconds:35,sourceType:'estimated'}},{d:true,energyTiming:{durationSeconds:40,sourceType:'estimated'}}]},
    execution:{sessionId:'s1',state:'completed',startedAt:'2026-11-28T08:00:00.000Z',endedAt:'2026-11-28T08:05:00.000Z',segments:[
      {segmentId:'measured-work-0',segmentType:'work',planExerciseInstanceId:'ex1',slotIndex:0,durationSeconds:36,startAt:'2026-11-28T08:00:00.000Z',endAt:'2026-11-28T08:00:36.000Z',sourceType:'measured',status:'completed'},
      {segmentId:'measured-rest-0',segmentType:'passive_rest',planExerciseInstanceId:'ex1',afterSlotIndex:0,durationSeconds:55,startAt:'2026-11-28T08:00:36.000Z',endAt:'2026-11-28T08:01:31.000Z',sourceType:'measured',status:'completed'}
    ]}
  };
  const r=E.adaptGrowFitSession({log,planDay:{ex:[{id:'ex1',name:'Squat',sys:'st',k:'str'}]},slotMetadata:{ex1:[{set:0,step:0},{set:1,step:0}]}});
  const work=r.session.segments.filter(x=>x.segmentType==='work');
  const rests=r.session.segments.filter(x=>x.segmentType==='passive_rest');
  assert.equal(work.length,2);assert.equal(rests.length,1);
  assert.equal(work.find(x=>x.slotIndex===0).sourceType,'measured');
  assert.equal(work.find(x=>x.slotIndex===1).sourceType,'estimated');
  assert.equal(rests[0].sourceType,'measured');
  assert.equal(r.session.sourceType,'mixed');
});


test('legacy measured slot timing remains measured when no execution segment exists',()=>{
  const log={energyTracking:{enabled:true,exercises:{}},sets:{ex1:[{d:true,energyTiming:{durationSeconds:41,sourceType:'measured',recordingMethod:'app_stopwatch',status:'recorded'}}]}};
  const r=E.adaptGrowFitSession({log,planDay:{ex:[{id:'ex1',name:'Squat',sys:'st',k:'str'}]},slotMetadata:{ex1:[{set:0,step:0}]}});
  assert.equal(r.session.segments.length,1);
  assert.equal(r.session.segments[0].sourceType,'measured');
  assert.equal(r.session.segments[0].recordingMethod,'app_stopwatch');
  assert.equal(r.session.sourceType,'measured');
});




const lytleFixture = (() => {
  const codes=['leg_press','chest_press','leg_curl','lat_pulldown','leg_extension','triceps_pushdown','biceps_curl'];
  let globalSet=0;
  const activities=codes.map(code=>{
    const sets=[
      {role:'warmup',completed:true,repetitions:10,externalLoadKg:60,sourceType:'user_reported',durationSeconds:30,durationSourceType:'estimated',restAfterSeconds:90,restSourceType:'estimated',restRecoveryType:'passive_rest'},
      {role:'working',completed:true,repetitions:10,externalLoadKg:70,sourceType:'user_reported',durationSeconds:30,durationSourceType:'estimated',restAfterSeconds:90,restSourceType:'estimated',restRecoveryType:'passive_rest'},
      {role:'working',completed:true,repetitions:10,externalLoadKg:70,sourceType:'user_reported',durationSeconds:30,durationSourceType:'estimated',restAfterSeconds:90,restSourceType:'estimated',restRecoveryType:'passive_rest'}
    ];
    globalSet+=3;
    return {exerciseCode:code,oneRmKg:100,oneRmSourceType:'measured',oneRmVerified:true,sets};
  });
  activities[6].sets[2].restAfterSeconds=null;
  activities[6].sets[2].restSourceType=null;
  activities[6].sets[2].restRecoveryType=null;
  return {
    athlete:{ageYears:31,heightCm:178,weightKg:82,bodyComposition:{method:'DEXA',measurementScope:'whole_body',sourceType:'measured',fatMassKg:18,leanMassKg:60,measuredAt:'2026-10-01'}},
    session:{energyTrackingEnabled:true,completed:true,activityClassificationComplete:true,plannedOrActual:'actual'},
    activity:{activityFamily:'resistance',plannedOrActual:'actual',equipment:'keiser_pneumatic',protocolId:'lytle_2019_total_body',protocolVerified:true,protocolTimingVerified:true,protocolVerifiedBy:'coach'},
    activities
  };
})();
const metAdultFixture = {
  athlete:{ageYears:31,weightKg:70},
  session:{energyTrackingEnabled:true,completed:true,activityClassificationComplete:true,plannedOrActual:'actual',estimatedTimingCoverage:'complete',estimatedTimingCounts:{expectedWork:3,timedWork:3,expectedRest:2,timedRest:2}},
  activity:{activityFamily:'resistance',plannedOrActual:'actual',compendiumCode:'02054',compendiumCodeSource:'coach_selected',compendiumMatchVerified:true},
  segments:[
    {segmentId:'mw1',segmentType:'work',activityFamily:'resistance',status:'estimated',durationSeconds:40,sourceType:'estimated'},
    {segmentId:'mr1',segmentType:'passive_rest',activityFamily:'resistance',status:'estimated',durationSeconds:60,sourceType:'estimated'},
    {segmentId:'mw2',segmentType:'work',activityFamily:'resistance',status:'estimated',durationSeconds:40,sourceType:'estimated'},
    {segmentId:'mr2',segmentType:'passive_rest',activityFamily:'resistance',status:'estimated',durationSeconds:60,sourceType:'estimated'},
    {segmentId:'mw3',segmentType:'work',activityFamily:'resistance',status:'estimated',durationSeconds:40,sourceType:'estimated'}
  ]
};
const metOlderFixture = {
  athlete:{ageYears:66,weightKg:70},
  session:{energyTrackingEnabled:true,completed:true,activityClassificationComplete:true,plannedOrActual:'actual',estimatedTimingCoverage:'complete',estimatedTimingCounts:{expectedWork:1,timedWork:1,expectedRest:0,timedRest:0}},
  activity:{activityFamily:'resistance',plannedOrActual:'actual',compendiumCode:'0205360',compendiumCodeSource:'coach_selected',compendiumMatchVerified:true},
  segments:[{segmentId:'ow1',segmentType:'work',activityFamily:'resistance',status:'estimated',durationSeconds:600,sourceType:'estimated'}]
};
test('model registry includes restricted Lytle, adult MET, older adult MET and research-only bodyweight models',()=>{
  const ids=E.getModelRegistry().map(x=>x.modelId);
  assert.ok(ids.includes('resistance_lytle_2019_total_bout'));
  assert.ok(ids.includes('resistance_compendium_2024_adult'));
  assert.ok(ids.includes('resistance_compendium_2024_older_adult'));
  assert.equal(E.getModel('bodyweight_dfam_2022_research').releaseStatus,'research_only');
});
test('model registry returns defensive copies',()=>{
  const registry=E.getModelRegistry();registry[0].modelId='tampered';
  assert.equal(E.getModel('resistance_lytle_2019_total_bout').modelId,'resistance_lytle_2019_total_bout');
});
test('Lytle eligibility accepts exact verified protocol and DEXA inputs',()=>{
  const r=E.assessLytleEligibility(lytleFixture);assert.equal(r.eligible,true);assert.equal(r.totalSets,21);assert.equal(r.totalVolumeKg,14000);
});
test('Lytle requires a verified 1RM source for every exercise',()=>{
  const x=structuredClone(lytleFixture);x.activities[0].oneRmVerified=false;
  assert.ok(E.assessLytleEligibility(x).rejectionReasons.includes('one_rm_must_be_explicitly_verified:activities[0]'));
});
test('Lytle rejects missing or untrusted 1RM provenance',()=>{
  const x=structuredClone(lytleFixture);x.activities[0].oneRmSourceType='coach_prescribed';
  assert.ok(E.assessLytleEligibility(x).rejectionReasons.includes('one_rm_must_have_measured_or_verified_user_reported_provenance:activities[0]'));
});
test('Lytle rejects coach-prescribed set duration and rest as performed timing',()=>{
  const x=structuredClone(lytleFixture);x.activities[0].sets[0].durationSourceType='coach_prescribed';
  x.activities[0].sets[0].restSourceType='coach_prescribed';
  const reasons=E.assessLytleEligibility(x).rejectionReasons;
  assert.ok(reasons.includes('set_duration_must_have_reported_or_measured_provenance:activities[0].sets[0]'));
  assert.ok(reasons.includes('rest_duration_must_have_reported_or_measured_provenance:activities[0].sets[0]'));
});
test('Lytle requires explicit passive recovery for protocol intervals',()=>{
  const x=structuredClone(lytleFixture);x.activities[0].sets[0].restRecoveryType='active_recovery';
  assert.ok(E.assessLytleEligibility(x).rejectionReasons.includes('lytle_requires_passive_between_set_recovery:activities[0].sets[0]'));
});
test('Lytle rejects set or rest durations beyond the engine safety limit',()=>{
  const x=structuredClone(lytleFixture);x.activities[0].sets[0].durationSeconds=86401;
  assert.ok(E.assessLytleEligibility(x).rejectionReasons.includes('lytle_requires_set_duration_and_between_set_rest_for_protocol_review'));
});
test('Lytle rejects sessions without explicit completion and resolved classification',()=>{
  const x=structuredClone(lytleFixture);x.session.completed=false;x.session.activityClassificationComplete=false;
  const reasons=E.assessLytleEligibility(x).rejectionReasons;
  assert.ok(reasons.includes('session_not_completed'));
  assert.ok(reasons.includes('activity_family_classification_unresolved'));
});
test('Lytle rejects contradictory in-progress status even if completion is marked true',()=>{
  const x=structuredClone(lytleFixture);x.session.status='in_progress';
  assert.ok(E.assessLytleEligibility(x).rejectionReasons.includes('session_status_not_completed'));
});
test('Lytle estimate returns net total-bout only and never a per-set or gross value',()=>{
  const r=E.estimateLytle2019(lytleFixture);
  assert.equal(r.status,'estimated');assert.equal(r.netKcal,140.8);assert.equal(r.grossKcal,null);
  assert.equal(r.estimateScope,'total_resistance_bout_net_only');assert.equal(r.components.epocKcal,null);
});
test('Lytle model requires measured whole-body DEXA and does not substitute estimated body fat',()=>{
  const x=structuredClone(lytleFixture);x.athlete.bodyComposition.method='US_NAVY';
  const r=E.assessLytleEligibility(x);assert.equal(r.eligible,false);assert.ok(r.rejectionReasons.includes('body_composition_must_be_dexa'));
});
test('Lytle model rejects DEXA values without whole-body measured provenance',()=>{
  const x=structuredClone(lytleFixture);x.athlete.bodyComposition.measurementScope='regional';x.athlete.bodyComposition.sourceType='estimated';
  const r=E.assessLytleEligibility(x);assert.ok(r.rejectionReasons.includes('body_composition_must_be_whole_body'));assert.ok(r.rejectionReasons.includes('body_composition_must_have_measured_provenance'));
});
test('Lytle model rejects age outside derivation population',()=>{
  const x=structuredClone(lytleFixture);x.athlete.ageYears=59;
  assert.ok(E.assessLytleEligibility(x).rejectionReasons.includes('age_outside_lytle_population_20_58'));
});
test('Lytle model rejects non-Keiser equipment',()=>{
  const x=structuredClone(lytleFixture);x.activity.equipment='free_weights';
  assert.ok(E.assessLytleEligibility(x).rejectionReasons.includes('equipment_outside_lytle_keiser_protocol'));
});
test('Lytle model requires all seven exercises in study order',()=>{
  const x=structuredClone(lytleFixture);x.activities.reverse();
  assert.ok(E.assessLytleEligibility(x).rejectionReasons.includes('lytle_exercise_order_or_mapping_mismatch'));
});
test('Lytle model requires one warmup and two or three working sets per exercise',()=>{
  const x=structuredClone(lytleFixture);x.activities[0].sets.pop();
  assert.ok(E.assessLytleEligibility(x).rejectionReasons.includes('exercise_requires_two_or_three_working_sets:leg_press'));
});
test('Lytle model validates 60 percent warmup load and 70 percent working load',()=>{
  const x=structuredClone(lytleFixture);x.activities[0].sets[1].externalLoadKg=65;
  assert.ok(E.assessLytleEligibility(x).rejectionReasons.includes('working_load_must_be_70_percent_1rm:activities[0].sets[1]'));
});
test('Lytle model rejects working repetitions outside 8 to 12',()=>{
  const x=structuredClone(lytleFixture);x.activities[0].sets[1].repetitions=13;
  assert.ok(E.assessLytleEligibility(x).rejectionReasons.includes('working_reps_outside_8_12_protocol:activities[0].sets[1]'));
});
test('Lytle model requires explicit protocol verification',()=>{
  const x=structuredClone(lytleFixture);x.activity.protocolVerified=false;
  assert.ok(E.assessLytleEligibility(x).rejectionReasons.includes('lytle_protocol_not_explicitly_verified'));
});
test('Lytle model requires actual completed user-reported or measured loads',()=>{
  const x=structuredClone(lytleFixture);x.activities[0].sets[0].sourceType='coach_prescribed';
  assert.ok(E.assessLytleEligibility(x).rejectionReasons.includes('set_load_must_be_actual_or_user_reported:activities[0].sets[0]'));
});
test('Lytle model requires estimated set duration and between-set rest coverage for protocol review',()=>{
  const x=structuredClone(lytleFixture);x.activities[0].sets[0].restAfterSeconds=null;
  assert.ok(E.assessLytleEligibility(x).rejectionReasons.includes('lytle_requires_set_duration_and_between_set_rest_for_protocol_review'));
});
test('Lytle model requires explicit verification of two-minute set-start timing',()=>{
  const x=structuredClone(lytleFixture);x.activity.protocolTimingVerified=false;
  assert.ok(E.assessLytleEligibility(x).rejectionReasons.includes('lytle_two_minute_set_start_timing_not_verified'));
});
test('Lytle model does not run when session energy tracking is disabled',()=>{
  const x=structuredClone(lytleFixture);x.session.energyTrackingEnabled=false;
  assert.ok(E.assessLytleEligibility(x).rejectionReasons.includes('energy_tracking_not_enabled'));
});
test('Lytle formula uses kg volume scaled by 10^-3',()=>{
  const r=E.estimateLytle2019(lytleFixture);
  assert.equal(r.components.resistanceBout.totalVolumeKg,14000);
  assert.equal(r.netKcal,140.8);
});
test('Adult Compendium MET uses 3.5 baseline and includes recorded passive rest in bout duration',()=>{
  const r=E.estimateCompendiumResistance(metAdultFixture);
  assert.equal(r.status,'estimated');assert.equal(r.compendium.met,3.5);
  assert.equal(r.components.resistanceBout.durationSeconds,240);
  assert.equal(r.components.resistanceBout.activeWorkSeconds,120);
  assert.equal(r.components.resistanceBout.passiveRestSeconds,120);
  assert.equal(r.grossKcal,17.2);assert.equal(r.netKcal,12.3);
});
test('Older Adult Compendium MET uses 2.7 baseline, not 3.5',()=>{
  const r=E.estimateCompendiumResistance(metOlderFixture);
  assert.equal(r.status,'estimated');assert.equal(r.compendium.baselineMlKgMin,2.7);
  assert.equal(r.grossKcal,21.7);assert.equal(r.netKcal,12.3);
});
test('Adult MET codes are not silently reused for adults aged 60 plus',()=>{
  const x=structuredClone(metOlderFixture);x.activity.compendiumCode='02054';
  const r=E.estimateCompendiumResistance(x);
  assert.notEqual(r.status,'estimated');assert.ok(r.rejectionReasons.includes('code_not_available_in_older_adult_compendium'));
});
test('Older Adult MET codes are not used for adults younger than 60',()=>{
  const x=structuredClone(metAdultFixture);x.activity.compendiumCode='0205360';
  const r=E.estimateCompendiumResistance(x);
  assert.notEqual(r.status,'estimated');assert.ok(r.rejectionReasons.includes('code_not_available_in_adult_compendium'));
});
test('Adult Compendium model is unavailable below age 19',()=>{
  const x=structuredClone(metAdultFixture);x.athlete.ageYears=18;
  const r=E.estimateCompendiumResistance(x);
  assert.notEqual(r.status,'estimated');assert.ok(r.rejectionReasons.includes('no_adult_compendium_model_for_under_19'));
});
test('MET estimate requires explicit code source and activity match confirmation',()=>{
  const x=structuredClone(metAdultFixture);x.activity.compendiumCodeSource=null;x.activity.compendiumMatchVerified=false;
  const r=E.estimateCompendiumResistance(x);
  assert.ok(r.rejectionReasons.includes('compendium_code_must_be_explicitly_selected'));
  assert.ok(r.rejectionReasons.includes('compendium_activity_match_not_verified'));
});
test('MET estimate blocks incomplete set and rest coverage',()=>{
  const x=structuredClone(metAdultFixture);x.session.estimatedTimingCoverage='partial';
  const r=E.estimateCompendiumResistance(x);
  assert.ok(r.missingInputs.includes('session.complete_work_and_between_set_rest_timing'));
});
test('MET estimate never uses coach-prescribed duration as performed duration',()=>{
  const x=structuredClone(metAdultFixture);x.segments[1].sourceType='coach_prescribed';
  const r=E.estimateCompendiumResistance(x);
  assert.ok(r.rejectionReasons.includes('segment_duration_must_be_measured_or_user_estimated:1'));
});
test('MET estimate excludes pauses and warmup/cooldown from selected resistance bout',()=>{
  const x=structuredClone(metAdultFixture);x.segments.push(
    {segmentType:'pause',durationSeconds:300,sourceType:'user_reported'},
    {segmentType:'warmup',durationSeconds:120,sourceType:'user_reported'},
    {segmentType:'cooldown',durationSeconds:120,sourceType:'user_reported'}
  );
  x.session.estimatedTimingCounts={expectedWork:5,timedWork:5,expectedRest:2,timedRest:2};
  const r=E.estimateCompendiumResistance(x);
  assert.equal(r.status,'estimated');assert.equal(r.components.resistanceBout.durationSeconds,240);
  assert.ok(r.warnings.includes('warmup_or_cooldown_excluded_from_selected_resistance_compendium_bout'));
});
test('MET estimate does not silently apply resistance codes to active recovery or mixed activity',()=>{
  const x=structuredClone(metAdultFixture);x.segments.push({segmentType:'active_recovery',durationSeconds:30,sourceType:'estimated'});
  const r=E.estimateCompendiumResistance(x);
  assert.ok(r.rejectionReasons.includes('selected_resistance_compendium_code_does_not_cover_active_or_mixed_recovery'));
});
test('MET estimate requires at least one valid work segment',()=>{
  const x=structuredClone(metAdultFixture);x.segments=[{segmentType:'passive_rest',durationSeconds:120,sourceType:'estimated'}];
  const r=E.estimateCompendiumResistance(x);assert.ok(r.missingInputs.includes('segments.work'));
});
test('MET estimate rejects zero or missing durations rather than treating them as rest',()=>{
  const x=structuredClone(metAdultFixture);x.segments[0].durationSeconds=0;
  const r=E.estimateCompendiumResistance(x);assert.ok(r.missingInputs.includes('segments[0].durationSeconds'));
});
test('MET estimate is blocked when energy tracking is disabled',()=>{
  const x=structuredClone(metAdultFixture);x.session.energyTrackingEnabled=false;
  assert.ok(E.estimateCompendiumResistance(x).rejectionReasons.includes('energy_tracking_not_enabled'));
});
test('MET estimate requires explicit completed session and resolved activity classification',()=>{
  const x=structuredClone(metAdultFixture);x.session.completed=false;x.session.activityClassificationComplete=false;
  const r=E.estimateCompendiumResistance(x);
  assert.ok(r.rejectionReasons.includes('session_not_completed'));
  assert.ok(r.rejectionReasons.includes('activity_family_classification_unresolved'));
});
test('MET estimate requires timing coverage counts, not only a complete string flag',()=>{
  const x=structuredClone(metAdultFixture);delete x.session.estimatedTimingCounts;
  assert.ok(E.estimateCompendiumResistance(x).missingInputs.includes('session.estimatedTimingCounts'));
});
test('MET estimate rejects contradictory work and rest coverage counts',()=>{
  const x=structuredClone(metAdultFixture);x.session.estimatedTimingCounts.timedRest=1;
  assert.ok(E.estimateCompendiumResistance(x).missingInputs.includes('session.complete_work_and_between_set_rest_timing'));
});
test('MET estimate rejects rest counts that claim complete timing without corresponding intervals',()=>{
  const x=structuredClone(metAdultFixture);x.segments=x.segments.filter(segment=>segment.segmentType!=='passive_rest');
  assert.ok(E.estimateCompendiumResistance(x).missingInputs.includes('session.timed_rest_interval_count_mismatch'));
});
test('MET estimate accepts explicit zero-rest intervals when adapter activity records prove them',()=>{
  const x=structuredClone(metAdultFixture);
  x.segments=x.segments.filter(segment=>segment.segmentType!=='passive_rest').concat([
    {segmentId:'mr-positive',segmentType:'passive_rest',activityFamily:'resistance',status:'estimated',durationSeconds:60,sourceType:'estimated'}
  ]);
  x.activities=[{sets:[
    {completed:true,restAfterSeconds:0,restSourceType:null},
    {completed:true,restAfterSeconds:60,restSourceType:'estimated'},
    {completed:true,restAfterSeconds:null,restSourceType:null}
  ]}];
  const r=E.estimateCompendiumResistance(x);
  assert.equal(r.status,'estimated');
  assert.equal(r.components.resistanceBout.passiveRestSeconds,60);
});
test('MET estimate rejects positive rest records without trusted timing provenance',()=>{
  const x=structuredClone(metAdultFixture);
  x.activities=[{sets:[
    {completed:true,restAfterSeconds:60,restSourceType:'coach_prescribed'},
    {completed:true,restAfterSeconds:60,restSourceType:'estimated'}
  ]}];
  assert.ok(E.estimateCompendiumResistance(x).rejectionReasons.includes('invalid_or_untrusted_rest_interval_record'));
});
test('MET estimate rejects interrupted segments even if a duration is present',()=>{
  const x=structuredClone(metAdultFixture);x.segments[0].status='interrupted';
  assert.ok(E.estimateCompendiumResistance(x).rejectionReasons.includes('segment_status_not_eligible:0'));
});
test('MET estimate rejects segments from a different activity family',()=>{
  const x=structuredClone(metAdultFixture);x.segments[0].activityFamily='cardio';
  assert.ok(E.estimateCompendiumResistance(x).rejectionReasons.includes('segment_activity_family_mismatch:0'));
});
test('MET estimate rejects duplicate work segments for the same set',()=>{
  const x=structuredClone(metAdultFixture);x.segments[0].planExerciseInstanceId='ex1';x.segments[0].slotIndex=0;
  const duplicate=structuredClone(x.segments[0]);duplicate.segmentId='mw1-duplicate';
  x.segments.splice(1,0,duplicate);
  const r=E.estimateCompendiumResistance(x);
  assert.ok(r.rejectionReasons.includes('duplicate_work_segment_for_set:1'));
});
test('MET estimate rejects segment durations above the engine safety limit',()=>{
  const x=structuredClone(metAdultFixture);x.segments[0].durationSeconds=86401;
  assert.ok(E.estimateCompendiumResistance(x).missingInputs.includes('segments[0].durationSeconds'));
});
test('MET estimate rejects age values above the supported input sanity limit',()=>{
  const x=structuredClone(metOlderFixture);x.athlete.ageYears=150;
  assert.ok(E.estimateCompendiumResistance(x).rejectionReasons.includes('invalid_age_for_compendium_population'));
});
test('MET estimate does not select an Older Adult model for an invalid age even when an older code is supplied',()=>{
  const x=structuredClone(metOlderFixture);x.athlete.ageYears=150;
  const r=E.estimateCompendiumResistance(x);
  assert.equal(r.modelId,null);
  assert.ok(r.rejectionReasons.includes('invalid_age_for_compendium_population'));
});
test('MET estimate does not assign an adult model when age is missing',()=>{
  const x=structuredClone(metAdultFixture);x.athlete.ageYears=null;
  assert.equal(E.estimateCompendiumResistance(x).modelId,null);
});
test('MET model boundary uses Adult code at 59 and Older Adult code at 60',()=>{
  const adult=structuredClone(metAdultFixture);adult.athlete.ageYears=59;
  assert.equal(E.estimateCompendiumResistance(adult).modelId,'resistance_compendium_2024_adult');
  const older=structuredClone(metOlderFixture);older.athlete.ageYears=60;
  assert.equal(E.estimateCompendiumResistance(older).modelId,'resistance_compendium_2024_older_adult');
});
test('MET model registry values match the published resistance code tables',()=>{
  const adultValues={'02050':6.0,'02052':5.0,'02054':3.5,'02055':5.8,'02056':3.0,'02057':6.5};
  for (const [code,met] of Object.entries(adultValues)) {
    const x=structuredClone(metAdultFixture);x.activity.compendiumCode=code;
    assert.equal(E.estimateCompendiumResistance(x).compendium.met,met,code);
  }
  const olderValues={'0205160':3.0,'0205360':2.3,'0205460':4.3};
  for (const [code,met] of Object.entries(olderValues)) {
    const x=structuredClone(metOlderFixture);x.activity.compendiumCode=code;
    assert.equal(E.estimateCompendiumResistance(x).compendium.met,met,code);
  }
});
test('MET model rejects contradictory in-progress status even if completion is marked true',()=>{
  const x=structuredClone(metAdultFixture);x.session.status='in_progress';
  assert.ok(E.estimateCompendiumResistance(x).rejectionReasons.includes('session_status_not_completed'));
});
test('Resistance router prefers eligible Lytle model over a supplied MET code',()=>{
  const x=structuredClone(lytleFixture);x.activity.compendiumCode='02054';x.activity.compendiumCodeSource='coach_selected';x.activity.compendiumMatchVerified=true;
  const r=E.estimateResistance(x);assert.equal(r.modelId,'resistance_lytle_2019_total_bout');
});
test('Resistance router falls back to explicit MET code when Lytle is ineligible',()=>{
  const x=structuredClone(metAdultFixture);
  x.athlete.bodyComposition={method:'US_NAVY',fatMassKg:18,leanMassKg:60};
  const r=E.estimateResistance(x);assert.equal(r.status,'estimated');
  assert.equal(r.modelId,'resistance_compendium_2024_adult');
  assert.equal(r.fallbackFrom.modelId,'resistance_lytle_2019_total_bout');
});
test('Resistance router does not infer a Compendium code from exercise name',()=>{
  const x=structuredClone(metAdultFixture);delete x.activity.compendiumCode;
  const r=E.estimateResistance(x);assert.notEqual(r.status,'estimated');
});
test('Bodyweight research model is not executable through the resistance router',()=>{
  const x=structuredClone(metAdultFixture);x.activity.compendiumCode='02056';
  const r=E.estimateResistance(x);assert.notEqual(r.modelId,'bodyweight_dfam_2022_research');
});
test('prepare remains validation-only and does not automatically route or expose kcal',()=>{
  const r=E.prepare({athlete:{weightKg:70},activity:{activityFamily:'resistance'},session:{totalDurationSeconds:300},segments:[{segmentType:'work',durationSeconds:120}]});
  assert.equal(r.calculationAvailable,false);assert.equal(r.grossKcal,undefined);assert.equal(r.netKcal,undefined);
  assert.equal(r.calculationReason,'explicit_model_invocation_required;_automatic_model_routing_is_disabled');
});


const growFitResistanceFixture = (overrides={}) => {
  const log = {
    fin:true,
    rpe:7,
    energyTracking:{
      enabled:true,
      exercises:{
        ex1:{averageRestSeconds:60,averageRestSourceType:'estimated',averageRestRecordingMethod:'user_estimated',recoveryType:'passive_rest'}
      }
    },
    sets:{
      ex1:[
        {w:60,r:10,d:true,valueSources:{w:'user_reported',r:'user_reported'},energyTiming:{durationSeconds:35,sourceType:'estimated',recordingMethod:'user_estimated'}},
        {w:60,r:10,d:true,valueSources:{w:'user_reported',r:'user_reported'},energyTiming:{durationSeconds:42,sourceType:'estimated',recordingMethod:'user_estimated'}}
      ]
    }
  };
  const planDay={ex:[{id:'ex1',name:'Bench Press',sys:'st',k:'str',exerciseCode:'chest_press'}]};
  const args={
    athlete:{weight:70,height:175,age:30,sex:'m'},
    planDay,log,sessionId:'week0-day0',
    slotMetadata:{ex1:[{set:0,step:0,rest:90,restExpected:true},{set:1,step:0,rest:90,restExpected:true}]},
    modelSelection:{compendiumCode:'02054',compendiumCodeSource:'coach_selected',compendiumMatchVerified:true}
  };
  return Object.assign(args,overrides);
};
test('Lytle eligibility rejects active recovery when the protocol requires passive rest',()=>{
  const x=structuredClone(lytleFixture);
  x.activities[0].sets[0].restRecoveryType='active_recovery';
  const r=E.assessLytleEligibility(x);
  assert.ok(r.rejectionReasons.some(code=>code.includes('lytle_requires_passive_between_set_recovery')));
});
test('GrowFit resistance adapter maps legacy profile weight height and age',()=>{
  const r=E.adaptGrowFitResistanceInput(growFitResistanceFixture());
  assert.equal(r.canonicalInput.athlete.weightKg,70);
  assert.equal(r.canonicalInput.athlete.heightCm,175);
  assert.equal(r.canonicalInput.athlete.ageYears,30);
  assert.equal(r.canonicalInput.athlete.dataSources.weightKg,'user_reported');
});
test('GrowFit resistance adapter preserves the latest weight measurement date when supplied',()=>{
  const args=growFitResistanceFixture({athlete:{weight:70,height:175,age:30,weightRecordedAt:'2026-11-27'}});
  const r=E.adaptGrowFitResistanceInput(args);
  assert.equal(r.canonicalInput.athlete.profileAsOf,'2026-11-27');
});
test('GrowFit resistance adapter does not map account sex to physiological model sex',()=>{
  const r=E.adaptGrowFitResistanceInput(growFitResistanceFixture());
  assert.equal(r.canonicalInput.athlete.physiologicalSexForModel,null);
});
test('GrowFit resistance adapter preserves explicit body composition provenance without converting Navy estimates to DEXA',()=>{
  const navy=growFitResistanceFixture({athlete:{weight:70,height:175,age:30,bodyComposition:{method:'US_NAVY',sourceType:'estimated',fatMassKg:18,leanMassKg:52}}});
  const r=E.adaptGrowFitResistanceInput(navy);
  assert.equal(r.canonicalInput.athlete.bodyComposition.method,'US_NAVY');
  assert.notEqual(r.canonicalInput.athlete.bodyComposition.method,'DEXA');
});
test('GrowFit resistance adapter maps completed set durations and confirmed rest into canonical segments',()=>{
  const r=E.adaptGrowFitResistanceInput(growFitResistanceFixture());
  const work=r.canonicalInput.segments.filter(s=>s.segmentType==='work');
  const rest=r.canonicalInput.segments.filter(s=>s.segmentType==='passive_rest');
  assert.equal(work.length,2);
  assert.equal(Array.from(work,s=>s.durationSeconds).join(','),'35,42');
  assert.equal(rest.length,1);
  assert.equal(rest[0].durationSeconds,60);
  assert.equal(r.canonicalInput.session.estimatedTimingCoverage,'complete');
});
test('restricted model evaluators reject unresolved activity-family classification',()=>{
  const x=structuredClone(metAdultFixture);
  x.session.activityClassificationComplete=false;
  assert.notEqual(E.estimateCompendiumResistance(x).status,'estimated');
  assert.ok(E.assessLytleEligibility(Object.assign(structuredClone(lytleFixture),{session:Object.assign({},lytleFixture.session,{activityClassificationComplete:false})})).rejectionReasons.includes('activity_family_classification_unresolved'));
});
test('GrowFit resistance adapter blocks calculation when any session activity family remains unresolved',()=>{
  const args=growFitResistanceFixture();
  args.planDay.ex.push({id:'unknown1',name:'Unknown Activity',sys:'unknown-system',k:'time'});
  args.log.sets.unknown1=[{d:true,energyTiming:{durationSeconds:45,sourceType:'estimated'}}];
  args.slotMetadata.unknown1=[{set:0,step:0,rest:0,restExpected:false}];
  const r=E.adaptGrowFitResistanceInput(args);
  assert.equal(r.canonicalInput.session.activityClassificationComplete,false);
  assert.ok(r.readiness.compendium.missingInputs.includes('session.activityClassificationComplete'));
  assert.notEqual(E.estimateGrowFitResistance(args).status,'estimated');
});
test('GrowFit resistance adapter filters non-resistance activities from resistance model input',()=>{
  const args=growFitResistanceFixture();
  args.planDay.ex.push({id:'run1',name:'Treadmill',sys:'cst',k:'card'});
  args.log.sets.run1=[{w:'',r:10,d:true,energyTiming:{durationSeconds:300,sourceType:'estimated'}}];
  args.log.energyTracking.exercises.run1={averageRestSeconds:null};
  args.slotMetadata.run1=[{set:0,step:0,rest:0,restExpected:false}];
  const r=E.adaptGrowFitResistanceInput(args);
  assert.equal(r.canonicalInput.activities.length,1);
  assert.equal(r.canonicalInput.adaptation.excludedNonResistanceActivityCount,1);
  assert.ok(r.canonicalInput.segments.every(s=>s.planExerciseInstanceId==='ex1'));
});
test('GrowFit resistance adapter requires completed actual session',()=>{
  const args=growFitResistanceFixture();
  args.log.fin=false;
  const r=E.adaptGrowFitResistanceInput(args);
  assert.equal(r.canonicalInput.session.plannedOrActual,'in_progress');
  assert.equal(r.readiness.compendium.sessionCompleted,false);
  assert.notEqual(E.estimateGrowFitResistance(args).status,'estimated');
});
test('GrowFit resistance adapter exports an explicit completion boolean for model guards',()=>{
  const args=growFitResistanceFixture();
  const r=E.adaptGrowFitResistanceInput(args);
  assert.equal(r.canonicalInput.session.completed,true);
  assert.equal(r.canonicalInput.session.activityClassificationComplete,true);
  assert.equal(r.canonicalInput.session.estimatedTimingCounts.expectedWork,2);
  assert.equal(r.canonicalInput.session.estimatedTimingCounts.timedWork,2);
});
test('GrowFit resistance adapter requires explicit Compendium selection and never infers code from movement name',()=>{
  const args=growFitResistanceFixture();
  delete args.modelSelection;
  const r=E.adaptGrowFitResistanceInput(args);
  assert.equal(r.canonicalInput.activity.compendiumCode,null);
  assert.ok(r.readiness.compendium.missingInputs.includes('activity.compendiumCode'));
  assert.notEqual(E.estimateGrowFitResistance(args).status,'estimated');
});
test('GrowFit resistance adapter can read explicit Compendium selection stored on the session',()=>{
  const args=growFitResistanceFixture();
  args.log.energyTracking.modelSelection={resistance:{compendiumCode:'02054',compendiumCodeSource:'coach_selected',compendiumMatchVerified:true}};
  delete args.modelSelection;
  const r=E.adaptGrowFitResistanceInput(args);
  assert.equal(r.canonicalInput.activity.compendiumCode,'02054');
  assert.equal(r.canonicalInput.activity.modelSelectionSource,'session_energy_tracking');
});
test('GrowFit resistance adapter maps load and repetitions only when their provenance is explicit',()=>{
  const args=growFitResistanceFixture();
  args.log.sets.ex1[0].valueSources={w:'coach_prescribed',r:'user_reported'};
  const r=E.adaptGrowFitResistanceInput(args);
  assert.equal(r.canonicalInput.activities[0].sets[0].externalLoadKg,null);
  assert.equal(r.canonicalInput.activities[0].sets[0].repetitions,10);
  assert.equal(r.canonicalInput.activities[0].sets[0].sourceType,'unknown_legacy');
});
test('GrowFit resistance adapter does not treat old legacy values as actual load and reps',()=>{
  const args=growFitResistanceFixture();
  delete args.log.sets.ex1[0].valueSources;
  const r=E.adaptGrowFitResistanceInput(args);
  assert.equal(r.canonicalInput.activities[0].sets[0].externalLoadKg,null);
  assert.equal(r.canonicalInput.activities[0].sets[0].repetitions,null);
  assert.equal(r.canonicalInput.activities[0].sets[0].sourceType,'unknown_legacy');
});
test('GrowFit resistance adapter does not infer 1RM from planned working weight',()=>{
  const args=growFitResistanceFixture();
  args.planDay.ex[0].weight=60;
  const r=E.adaptGrowFitResistanceInput(args);
  assert.equal(r.canonicalInput.activities[0].oneRmKg,null);
});
test('GrowFit resistance adapter requires explicit exercise code and does not infer from free-text name',()=>{
  const args=growFitResistanceFixture();
  delete args.planDay.ex[0].exerciseCode;
  const r=E.adaptGrowFitResistanceInput(args);
  assert.equal(r.canonicalInput.activities[0].exerciseCode,null);
});
test('GrowFit resistance adapter requires explicit set roles for restricted Lytle protocol',()=>{
  const args=growFitResistanceFixture();
  args.planDay.ex[0].energyModel={oneRmKg:100,oneRmSourceType:'measured',oneRmVerified:true,exerciseCode:'chest_press'};
  const r=E.adaptGrowFitResistanceInput(args);
  assert.equal(r.readiness.lytle.eligible,false);
  assert.equal(r.canonicalInput.activities[0].sets[0].role,null);
});
test('GrowFit resistance adapter preserves explicit and verified 1RM metadata',()=>{
  const args=growFitResistanceFixture();
  args.planDay.ex[0].energyModel={oneRmKg:100,oneRmSourceType:'measured',oneRmVerified:true,exerciseCode:'chest_press',setRoles:{0:'warmup',1:'working'}};
  const r=E.adaptGrowFitResistanceInput(args);
  assert.equal(r.canonicalInput.activities[0].oneRmKg,100);
  assert.equal(r.canonicalInput.activities[0].oneRmSourceType,'measured');
  assert.equal(r.canonicalInput.activities[0].oneRmVerified,true);
});
test('GrowFit resistance adapter reports partial coverage when a completed set lacks duration',()=>{
  const args=growFitResistanceFixture();
  args.log.sets.ex1[1].energyTiming.durationSeconds=null;
  const r=E.adaptGrowFitResistanceInput(args);
  assert.equal(r.canonicalInput.session.estimatedTimingCoverage,'partial');
  assert.ok(r.canonicalInput.session.estimatedTimingMissingInputs.some(x=>x.includes('sets[1].durationSeconds')));
});
test('GrowFit resistance adapter reports partial coverage when required rest is not confirmed or estimated',()=>{
  const args=growFitResistanceFixture();
  delete args.log.energyTracking.exercises.ex1.averageRestSeconds;
  args.log.energyTracking.exercises.ex1.averageRestSeconds=null;
  const r=E.adaptGrowFitResistanceInput(args);
  assert.equal(r.canonicalInput.session.estimatedTimingCoverage,'partial');
  assert.ok(r.canonicalInput.session.estimatedTimingMissingInputs.some(x=>x.includes('restAfterSlot')));
});
test('GrowFit resistance adapter estimates only after explicit valid Compendium selection and complete timing',()=>{
  const args=growFitResistanceFixture();
  const r=E.estimateGrowFitResistance(args);
  assert.equal(r.status,'estimated');
  assert.equal(r.modelId,'resistance_compendium_2024_adult');
  assert.equal(r.estimate.estimateScope,'recorded_resistance_bout_including_between_set_passive_rest');
});
test('GrowFit resistance adapter never estimates when session energy tracking is disabled',()=>{
  const args=growFitResistanceFixture();
  args.log.energyTracking.enabled=false;
  const r=E.estimateGrowFitResistance(args);
  assert.notEqual(r.status,'estimated');
});
test('GrowFit resistance adapter ignores legacy elapsed minutes as active exercise duration',()=>{
  const args=growFitResistanceFixture();
  args.log.min=90;
  args.log.start=123456;
  const r=E.adaptGrowFitResistanceInput(args);
  assert.equal(r.canonicalInput.session.totalDurationSeconds,null);
  assert.equal(r.canonicalInput.session.legacyElapsedMinutes,90);
});
test('GrowFit group adapter records between-movement recovery without duplicating between-round rest',()=>{
  const args={
    athlete:{weight:70,height:175,age:30},
    planDay:{ex:[
      {id:'g1a',name:'Squat',sys:'st',k:'str',g:'sup1'},
      {id:'g1b',name:'Row',sys:'st',k:'str',g:'sup1'}
    ]},
    log:{
      fin:true,
      energyTracking:{enabled:true,exercises:{
        g1a:{averageRestSeconds:15,recoveryType:'passive_rest'},
        g1b:{averageRestSeconds:60,recoveryType:'passive_rest'}
      }},
      sets:{
        g1a:[
          {d:true,energyTiming:{durationSeconds:30,sourceType:'estimated'}},
          {d:true,energyTiming:{durationSeconds:32,sourceType:'estimated'}}
        ],
        g1b:[
          {d:true,energyTiming:{durationSeconds:28,sourceType:'estimated'}},
          {d:true,energyTiming:{durationSeconds:29,sourceType:'estimated'}}
        ]
      }
    },
    slotMetadata:{
      g1a:[
        {set:0,step:0,rest:15,restExpected:true,grouped:true,groupPosition:0,groupSize:2,groupIsLast:false},
        {set:1,step:0,rest:15,restExpected:true,grouped:true,groupPosition:0,groupSize:2,groupIsLast:false}
      ],
      g1b:[
        {set:0,step:0,rest:60,restExpected:true,grouped:true,groupPosition:1,groupSize:2,groupIsLast:true},
        {set:1,step:0,rest:60,restExpected:true,grouped:true,groupPosition:1,groupSize:2,groupIsLast:true}
      ]
    }
  };
  const r=E.adaptGrowFitResistanceInput(args);
  const groupRests=r.canonicalInput.segments.filter(s=>s.groupTransition===true);
  const roundRests=r.canonicalInput.segments.filter(s=>s.planExerciseInstanceId==='g1b'&&s.segmentType==='passive_rest');
  assert.equal(groupRests.length,2);
  assert.equal(Array.from(groupRests,s=>s.durationSeconds).join(','),'15,15');
  assert.equal(roundRests.length,1);
  assert.equal(roundRests[0].durationSeconds,60);
  assert.equal(r.canonicalInput.session.estimatedTimingCoverage,'complete');
});
test('group transitions across different activity families are not counted as resistance rest',()=>{
  const log={
    energyTracking:{enabled:true,exercises:{res:{averageRestSeconds:15},run:{averageRestSeconds:30}}},
    sets:{
      res:[{d:true,energyTiming:{durationSeconds:30,sourceType:'estimated'}}],
      run:[{d:true,energyTiming:{durationSeconds:120,sourceType:'estimated'}}]
    }
  };
  const planDay={ex:[
    {id:'res',sys:'st',k:'str',g:'mixed1'},
    {id:'run',sys:'cst',k:'card',g:'mixed1'}
  ]};
  const slotMetadata={
    res:[{set:0,step:0,rest:15,restExpected:true,grouped:true,groupPosition:0,groupSize:2,groupIsLast:false}],
    run:[{set:0,step:0,rest:60,restExpected:true,grouped:true,groupPosition:1,groupSize:2,groupIsLast:true}]
  };
  const r=E.buildEstimatedSegments({log,planDay,slotMetadata});
  assert.equal(r.segments.some(s=>s.groupTransition===true),false);
  assert.ok(r.warnings.some(w=>w.includes('cross_family_group_transition_not_counted')));
});
test('GrowFit model adapter exposes no kcal and does not activate automatic model routing',()=>{
  const r=E.adaptGrowFitResistanceInput(growFitResistanceFixture());
  assert.equal(r.canonicalInput.netKcal,undefined);
  assert.equal(E.capabilities.automaticModelRouting,false);
});

console.log(`Exercise Energy Engine: ${passed.length}/${passed.length} tests passed`);
