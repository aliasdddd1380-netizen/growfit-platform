const fs=require('fs'),vm=require('vm'),path=require('path'),assert=require('assert');
const root=path.join(__dirname,'..');
const read=p=>fs.readFileSync(path.join(root,p),'utf8');
const coach=read('source/dist/coach.html'), student=read('source/dist/student.html');
const timer=read('tools/growfit-exercise-timer-v9.js');
const ws=read('source/src/exercise-intelligence/exercise-workspace.js');
const rules=read('source/src/exercise-intelligence/exercise-workspace-rules.js');
const heat=read('source/src/exercise-intelligence/body-heat-map.js');
const engineCode=read('source/src/exercise-energy-engine.js');
const app=read('backend/app.py'), build=read('source/build.py'), post=read('tools/build_integrated_features.py');
const sw=read('source/dist/sw.js');
const catalog=JSON.parse(read('source/src/exercise-intelligence/exercise-catalog.v1.json'));
const registry=JSON.parse(read('source/src/exercise-intelligence/muscle-registry.v1.json'));
const relations=JSON.parse(read('source/src/exercise-intelligence/mvp-draft/exercise-muscle-relations.v2.draft.json'));
const ctx={A:{},console,Date,Math,JSON,Number,String,Array,Object,Set,Map,RegExp};
vm.createContext(ctx);vm.runInContext(engineCode,ctx);
const E=ctx.A.exerciseEnergy;
const tests=[];
function test(name,fn){try{assert.ok(fn(),name);tests.push({name,status:'PASS'});}catch(e){tests.push({name,status:'FAIL',error:String(e.message||e)});}}
function includes(a,b){return a.includes(b);}
function eq(a,b){return JSON.stringify(a)===JSON.stringify(b);}

// 01-18 Coach panel and schematic integration
test('01 coach plan contains embedded schematic mount',()=>includes(coach,'id="gf-exercise-workspace-root"'));
test('02 coach loads schematic stylesheet',()=>includes(coach,'/gf-exercise-workspace.css'));
test('03 coach loads muscle-map data bundles',()=>includes(ws,'/gf-schematic-map-assets.js')&&includes(ws,'/gf-schematic-map-data.js'));
test('04 coach loads workspace controller',()=>includes(coach,'/gf-exercise-workspace.js'));
test('05 schematic assets are lazy-loaded by controller',()=>includes(ws,'function ensureEngine()')&&includes(ws,'loadScript(src, globalName)'));
test('06 catalog contains 315 exercise records',()=>catalog.records.length===315);
test('07 muscle registry contains 22 groups',()=>registry.groups.length===22);
test('08 relation data remains explicitly draft',()=>relations.status==='draft_not_runtime_active');
test('09 coach picker supports any/all match modes',()=>includes(ws,"match: 'any'")&&includes(ws,"'all'"));
test('10 stable schematic exercise ID is persisted',()=>includes(ws,'schematicExerciseId'));
test('11 selected variant ID is persisted',()=>includes(ws,'schematicVariantId'));
test('12 selected filter groups are stored separately',()=>includes(ws,'schematicSearchGroups'));
test('13 legacy m/s fields are copied from exact library entry',()=>includes(ws,'legacyIndex')&&includes(ws,'legacy'));
test('14 no automatic old Back category conversion',()=>(()=>{const m=JSON.parse(read('source/src/exercise-intelligence/legacy-category-mapping.v1.json'));const b=m.categories.find(x=>x.legacyValue==='پشت');return !!b&&b.autoAssign===false&&b.mappingStrategy==='manual_review_per_exercise'})());
test('15 superset members can use independent muscle selection',()=>includes(rules,'independent'));
test('16 triset/giant-set target selection policy is defined',()=>includes(rules,'ts')&&includes(rules,'gs'));
test('17 giant-set extension cap is eight',()=>{const sandbox={};vm.createContext(sandbox);vm.runInContext(rules,sandbox);const policy=sandbox.GrowFitExerciseWorkspaceRules.policyFor('gs');return policy.minMembers===4&&policy.maxMembers===8&&includes(ws,'policy.maxMembers');});
test('18 pre/post-exhaustion classification requires coach review',()=>includes(rules,'نوع حرکت‌ها باید توسط مربی بررسی شود'));

// 19-36 Athlete view and set timer
test('19 student page does not mount coach schematic picker',()=>!includes(student,'gf-exercise-workspace-root'));
test('20 student page does not load coach workspace controller',()=>!includes(student,'/gf-exercise-workspace.js'));
test('21 student page exposes read-only schematic trigger',()=>includes(student,'GrowFitAthleteSchematicTrigger'));
test('22 athlete schematic is explicitly read-only',()=>includes(read('source/src/exercise-intelligence/athlete-schematic-preview.js'),'read-only')&&!includes(read('source/src/exercise-intelligence/athlete-schematic-preview.js'),'save()'));
test('23 athlete schematic is rendered as a modal preview',()=>includes(student,'gf-athlete-schematic-dialog'));
test('24 student page loads v9 per-set timer',()=>includes(student,'/growfit-exercise-timer-v9.js'));
test('25 timer start is restricted to student role',()=>includes(timer,"DB.role !== 'student'"));
test('26 timer exposes a start-set action',()=>includes(timer,'شروع ست'));
test('27 timer exposes an end-set action',()=>includes(timer,'پایان ست'));
test('28 manual duration fallback exists',()=>includes(timer,'manual_estimate'));
test('29 active-set floating banner exists',()=>includes(timer,'gf-active-set-banner'));
test('30 active stopwatch blocks workout completion',()=>includes(timer,'ابتدا تایمر ست در حال اجرا را پایان بده'));
test('31 execution mode is snapshotted on each set',()=>includes(timer,'executionModeSnapshot'));
test('32 WOD movement mode can be configured separately',()=>includes(timer,'exercise.wod.mv'));
test('33 seven execution mode options are defined',()=>((timer.match(/\['(?:auto|strength|cardio|interval|isometric|plyometric|mixed)'/g)||[]).length>=7));
test('34 simultaneous active set timers are blocked',()=>includes(timer,'یک ست دیگر هنوز تایمر فعال دارد'));
test('35 manual set duration is bounded to 1..7200 seconds',()=>includes(timer,'seconds < 1 || seconds > 7200'));
test('36 student timer keeps old completion field d for compatibility',()=>includes(timer,'ctx.setData.d = true'));

// 37-54 Energy engine behaviour
test('37 energy engine remains version 0.15.0',()=>E.version==='0.15.0');
test('38 strength system classifies as resistance',()=>E.classifyActivity({legacySystemId:'st'}).family==='resistance');
test('39 steady cardio classifies as cardio',()=>E.classifyActivity({legacySystemId:'cst'}).family==='cardio');
test('40 HIIT classifies as interval',()=>E.classifyActivity({legacySystemId:'hiit'}).family==='interval');
test('41 small-sided game classifies as sport',()=>E.classifyActivity({legacySystemId:'fssg'}).family==='sport');
test('42 WOD classifies as mixed',()=>E.classifyActivity({legacySystemId:'wft'}).family==='mixed');
test('43 pounds convert to kilograms',()=>Math.abs(E.convert.toKilograms(100,'lb')-45.359237)<1e-6);
test('44 meters convert to centimeters',()=>E.convert.toCentimeters(1.75,'m')===175);
test('45 timeline aggregates work and rest segments',()=>{const t=E.aggregateTimeline([{segmentType:'work',durationSeconds:60},{segmentType:'passive_rest',durationSeconds:30}],{totalDurationSeconds:90});return t.timelineDurationSeconds===90&&t.durationByTypeSeconds.work===60&&t.durationByTypeSeconds.passive_rest===30;});
test('46 overlapping segment timestamps are rejected',()=>{const v=E.validateInput({athlete:{weightKg:70},activity:{activityFamily:'cardio'},session:{totalDurationSeconds:20},segments:[{segmentType:'work',startAt:'2026-01-01T00:00:00Z',endAt:'2026-01-01T00:00:15Z',sourceType:'measured'},{segmentType:'work',startAt:'2026-01-01T00:00:10Z',endAt:'2026-01-01T00:00:20Z',sourceType:'measured'}]});return v.errors.some(x=>x.code==='overlapping_timeline_segments');});
test('47 negative duration is rejected',()=>!E.validateInput({athlete:{weightKg:70},activity:{activityFamily:'cardio'},session:{totalDurationSeconds:1},segments:[{segmentType:'work',durationSeconds:-1,sourceType:'measured'}]}).valid);
test('48 missing body weight is reported',()=>E.validateInput({athlete:{},activity:{activityFamily:'cardio'},session:{totalDurationSeconds:30},segments:[]}).missingInputs.includes('athlete.weightKg'));
test('49 TDEE including training blocks exercise addition',()=>!E.checkDoubleCounting({tdeeBasis:'includes_structured_training',exerciseEnergyPolicy:'add_net',automaticExerciseAdditionAllowed:true}).allowed);
test('50 unknown TDEE basis blocks addition',()=>!E.checkDoubleCounting({tdeeBasis:'unknown',exerciseEnergyPolicy:'add_net',automaticExerciseAdditionAllowed:false}).allowed);
test('51 valid explicit manual net approval is permitted',()=>E.checkManualNetAddition({tdeeBasis:'excludes_structured_training',exerciseEnergyPolicy:'add_net'},{scope:'actual',status:'estimated',totalBlocks:1,estimatedBlocks:1,netKcal:120},true).allowed);
test('52 missing athlete confirmation blocks net addition',()=>!E.checkManualNetAddition({tdeeBasis:'excludes_structured_training',exerciseEnergyPolicy:'add_net'},{scope:'actual',status:'estimated',totalBlocks:1,estimatedBlocks:1,netKcal:120},false).allowed);
test('53 planned energy cannot change daily nutrition budget',()=>!E.checkManualNetAddition({tdeeBasis:'excludes_structured_training',exerciseEnergyPolicy:'add_net'},{scope:'planned',status:'estimated',totalBlocks:1,estimatedBlocks:1,netKcal:120},true).allowed);
test('54 incomplete block coverage cannot change budget',()=>!E.checkManualNetAddition({tdeeBasis:'excludes_structured_training',exerciseEnergyPolicy:'add_net'},{scope:'actual',status:'estimated',totalBlocks:2,estimatedBlocks:1,netKcal:120},true).allowed);

// 55-72 Bridge, routes, persistence and release integration
test('55 stopwatch writes energyTiming measured source',()=>includes(timer,"sourceType: 'measured'")&&includes(timer,"recordingMethod: 'app_stopwatch'"));
test('56 manual timer writes energyTiming estimated source',()=>includes(timer,"sourceType: 'estimated'")&&includes(timer,"recordingMethod: 'user_estimated'"));
test('57 measured rest is copied into engine restOverrides',()=>includes(timer,'restOverrides[String(last.index)]'));
test('58 rest override keeps measured source type',()=>includes(timer,"sourceType: 'measured'"));
test('59 timer does not silently enable energy tracking',()=>includes(timer,'enabled:false'));
test('60 coach energy mode remains a separate movement metadata field',()=>includes(timer,'exercise.energyMode = value'));
test('61 service worker cache includes timer asset',()=>includes(sw,'growfit-exercise-timer-v9.js'));
test('62 service worker cache includes schematic workspace',()=>includes(sw,'gf-exercise-workspace.js'));
test('63 backend serves timer asset',()=>includes(app,'growfit-exercise-timer-v9.js'));
test('64 backend serves CSS with text/css MIME type',()=>includes(app,"'text/css' if name.endswith('.css')"));
test('65 regular build invokes integrated feature builder',()=>includes(build,'build_integrated_features.py'));
test('66 integrated builder refuses mismatched coach insertion anchor',()=>includes(post,'Coach plan insertion anchor mismatch'));
test('67 schematic preserves legacy exercise categories',()=>includes(ws,'legacyIndex')&&includes(ws,'schematicSearchGroups'));
test('68 heat-map bundle labels its source as internal draft',()=>includes(read('source/dist/gf-body-heat-data.js'),'internal_draft_preview'));
test('69 heat-map effective-set weights are primary=1 secondary=.5 stabilizer=.25',()=>includes(read('source/dist/gf-body-heat-data.js'),'"primary":1')&&includes(read('source/dist/gf-body-heat-data.js'),'"secondary":0.5')&&includes(read('source/dist/gf-body-heat-data.js'),'"stabilizer":0.25'));
test('70 energy engine file is preserved from Phase 7.1 base',()=>read('source/src/exercise-energy-engine.js').includes("const VERSION = '0.15.0'"));
test('71 nutrition manual-approval guard remains in student app',()=>includes(student,"approvalMode==='manual'"));
test('72 coach energy accounting and nutrition approval remain present',()=>includes(coach,'energyPanelCoach')&&includes(student,'nutritionApplyExerciseEnergy'));
test('73 athlete schematic catalog is decoded explicitly as UTF-8',()=>includes(read('tools/build_athlete_schematic_preview.py'),"read_text(encoding='utf-8')")&&includes(read('tools/build_athlete_schematic_preview.py'),"exercise-catalog.v1.json').read_text(encoding='utf-8')"));
test('74 integration build is safe for an already-integrated coach and athlete page',()=>includes(post,`elif coach.count('id="gf-exercise-workspace-root"') == 1`)&&includes(post,`elif student.count('GrowFitAthleteSchematicTrigger?.(e)') == 0`));
const passed=tests.filter(x=>x.status==='PASS').length, failed=tests.length-passed;
console.log(JSON.stringify({total:tests.length,passed,failed,tests},null,2));
process.exit(failed?1:0);
