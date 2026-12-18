// Run actual shell functions with dynamic string evaluation prohibited.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const root = path.join(__dirname, '..', 'source', 'src');
const source = fs.readFileSync(path.join(root, 'dash-x.js'), 'utf8');
const next = fs.readFileSync(path.join(root, 'next-app.js'), 'utf8');
assert.doesNotMatch(source + next, /\bnew\s+Function\s*\(|\beval\s*\(/);
const calls = [];
const button = () => ({addEventListener(){}});
const box = {classList:{add(){},remove(){}},innerHTML:'',querySelectorAll(){return [button()]}};
const input = {value:'',blur(){}};
const ctx = vm.createContext({
  ICP:{},DB:{role:'coach',clients:[],classes:[],live:[],pending:[]},UI:{screen:null},
  A:{open:id=>calls.push(['open',id]),lvEdit:id=>calls.push(['live',id]),backup:()=>calls.push(['backup'])},
  go:o=>calls.push(['go',JSON.parse(JSON.stringify(o))]),render:()=>{},fa:String,esc:String,
  S:()=>ctx.student,student:{},iso:()=> '2026-12-14',firstOpenWeek:()=>0,nextSession:()=>({w:1,d:0}),
  document:{getElementById:id=>id==='gsr'?box:id==='gs'?input:null,addEventListener(){}},
  addEventListener(){},URL,Date
}, {codeGeneration:{strings:false,wasm:false}});
ctx.window=ctx;
vm.runInContext(source,ctx);
const run = s=>vm.runInContext(s,ctx);
// IDs are data even when they contain quote characters.
const id = "qa'quoted-id";
ctx.DB.clients=[{name:'Test athlete',id}];
run("shSearch('test athlete');shGo(0)");
assert.deepEqual(calls.pop(),['open',id]);
ctx.DB.classes=[{name:'Test class',id}];
run("shSearch('test class');shGo(0)");
assert.deepEqual(calls.pop(),['go',{screen:'classes',clid:id,csid:null}]);
ctx.DB.live=[{name:'Test live',id}];
run("shSearch('test live');shGo(0)");
assert.deepEqual(calls.pop(),['live',id]);
ctx.DB.pending=[{}];
run('SH.bl=shBell();shBellGo(0)');
assert.deepEqual(calls.pop(),['go',{screen:null,cid:null}]);
run('shItems()[2][2]()');
assert.deepEqual(calls.pop(),['go',{screen:'live'}]);
ctx.DB.role='student';
ctx.student={plan:{days:['Test day'],weeks:[[{ex:[{name:'Test movement'}]}],[{ex:[]}]]}};
run("shSearch('test movement');shGo(0)");
assert.deepEqual(calls.pop(),['go',{screen:null,sTab:'train',w:0,d:0}]);
run('SH.bl=shBell();shBellGo(0)');
assert.deepEqual(calls.pop(),['go',{screen:null,sTab:'train',w:1,d:0}]);
run('shItems()[1][2]()');
assert.deepEqual(calls.pop(),['go',{screen:null,sTab:'train'}]);
assert.equal(calls.length,0);
console.log('PASS: 8 shell action cases with dynamic evaluation disabled');

// Validate the actual base template's UI binding helper in a no-eval VM.
const template = fs.readFileSync(path.join(root, 'base-coach.html'), 'utf8');
const helper = template.split('// Static UI callbacks:')[1].split('/* ================= calculations ================= */')[0];
const events = {}, bound = [], actions = [];
const uiRoot = {addEventListener(type,fn){(events[type] ||= []).push(fn)},contains:()=>true};
const u = vm.createContext({esc:s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c])), DB:{role:'coach',clients:[{id:"quote'id"}]},A:{open:id=>actions.push(['open',id]),fst:x=>actions.push(['filter',x]),qset:x=>actions.push(['search',x]),newClient:()=>actions.push(['new'])},bnd:x=>bound.push(x.value),go:x=>actions.push(['go',JSON.parse(JSON.stringify(x))]),uiRoot},{codeGeneration:{strings:false,wasm:false}});
vm.runInContext(helper.replace(/^ data attributes carry data only, never JavaScript source\.\n/, ''),u);
vm.runInContext('gfInstallUiBindings(uiRoot);gfInstallUiBindings(uiRoot)',u);
assert.equal(events.click.length,1);assert.equal(events.change.length,1);assert.equal(events.input.length,2);
function send(type,target){for(const fn of events[type])fn({type,target})}
const field={matches:s=>s.includes('data-gf-bind'),dataset:{gfBind:'change',p:'c.name'},value:'Test'};
send('input',field);assert.deepEqual(bound,[]);send('change',field);assert.deepEqual(bound,['Test']);
const target=(dataset,attr)=>{const el={dataset,hasAttribute:x=>x===attr};el.closest=()=>el;return el};
send('click',target({gfNav:'{"ctab":"plan","w":0}'},'data-gf-nav'));assert.deepEqual(actions.pop(),['go',{ctab:'plan',w:0}]);
for(const raw of ['{"__proto__":{"role":"admin"}}','{"role":"admin"}','{"w":-1}','{"sTab":"bad"}','not JSON'])send('click',target({gfNav:raw},'data-gf-nav'));
assert.equal(actions.length,0);
send('click',target({gfOpen:"quote'id"},'data-gf-open'));assert.deepEqual(actions.pop(),['open',"quote'id"]);
send('click',target({gfOpen:'foreign'},'data-gf-open'));assert.equal(actions.length,0);
send('click',target({gfRosterFilter:'noplan'},'data-gf-roster-filter'));assert.deepEqual(actions.pop(),['filter','noplan']);
u.DB.role='student';send('click',target({gfCommand:'new-client'},'data-gf-command'));assert.equal(actions.length,0);
assert.match(vm.runInContext('gfNavAttr({sTab:"train",w:1})',u),/data-gf-nav="\{&quot;/);
assert.doesNotMatch(template,/on(?:change|input)="bnd\(this\)"/);
console.log('PASS: delegated form and navigation callbacks; invalid data and role rejected');

// Explicit plan callbacks must reject malformed indexes, unexpected actions and student use.
const planEvents={}, planCalls=[];
const pRoot={addEventListener(t,fn){(planEvents[t] ||= []).push(fn)},contains:()=>true};
const ex={sys:'st',k:'str'}, wod={sys:'wft',k:'wod',wod:{mv:[{},{}]}};
const client={plan:{weeks:[[{ex:[ex,wod]}]]}};
const v=vm.createContext({DB:{role:'coach'},UI:{ctab:'plan',screen:null,w:0,d:0},C:()=>client,SPORTS:{body:{sys:['st','ss']},cf:{sys:['wft']}},SYS:{st:{},ss:{},wft:{}},dayKey:()=> 'body',kindOf:e=>e.k,render:()=>{},A:Object.fromEntries(['createPlan','addWeek','delWeek','addDay','delDay','pdfOpen','copyWeek','mvEx','delEx','setSys','auto','setDayType','addWod','addCardio','wadd','wdel','wmv','addEx'].map(k=>[k,(...a)=>planCalls.push([k,...a])])),pRoot},{codeGeneration:{strings:false,wasm:false}});
vm.runInContext(template.split('// Explicit plan commands;')[1].split('/* ================= calculations ================= */')[0].replace(/^ data attributes are not executable source\.\n/,''),v);
vm.runInContext('gfInstallPlanBindings(pRoot);gfInstallPlanBindings(pRoot)',v);
assert.equal(planEvents.click.length,1);assert.equal(planEvents.change.length,1);
function planSend(type,action,i,j,value){const el={dataset:{gfPlan:action,gfI:i,gfJ:j},value};el.closest=()=>el;for(const fn of planEvents[type])fn({type,target:el})}
planSend('click','week-add');assert.deepEqual(planCalls.pop(),['addWeek']);
planSend('change','system','0',undefined,'ss');assert.deepEqual(planCalls.pop(),['setSys',0,'ss']);
planSend('change','auto','0',undefined,"quote'id");assert.deepEqual(planCalls.pop(),['auto',0,"quote'id"]);
planSend('click','wod-move-up','1','1');assert.deepEqual(planCalls.pop(),['wmv',1,1,-1]);
planSend('click','wod-movement-add','1');assert.deepEqual(planCalls.pop(),['wadd',1]);
for(const i of ['-1','2','1e0','01','__proto__',''])planSend('click','delete-ex',i);
planSend('change','system','0',undefined,'__proto__');planSend('click','wod-delete','1','2');planSend('click','wod-movement-add','0');planSend('click','unknown','0');
assert.equal(planCalls.length,0);v.DB.role='student';planSend('click','week-add');assert.equal(planCalls.length,0);
v.DB.role='coach';v.UI.screen='classes';v.UI.csid='qa';v.UI.cvc=()=>client;
planSend('click','week-add');assert.equal(planCalls.length,0);
planSend('change','new-system',undefined,undefined,'ss');assert.equal(v.UI.nsys,'ss');
planSend('click','add-ex');assert.deepEqual(planCalls.pop(),['addEx']);
planSend('click','delete-ex','0');assert.deepEqual(planCalls.pop(),['delEx',0]);
console.log('PASS: plan callbacks, WOD indexes, invalid commands, student role and class context');

// Athlete callbacks are role-, context-, exercise- and index-bound.
const athEvents={}, athCalls=[];
const aRoot={addEventListener(t,fn){(athEvents[t] ||= []).push(fn)},contains:()=>true};
const student={plan:{weeks:[[{ex:[{id:"id'quoted",k:'str'},{id:'wod',k:'wod'},{id:'__proto__',k:'str'}]}]]},diet:{meals:[{opts:[{},{}]}]},corr:{items:[{}]}};
const ath=vm.createContext({DB:{role:'student'},UI:{sTab:'train',screen:null,w:0,d:0},S:()=>student,kindOf:e=>e.k,slotsOf:()=>[{},{}],effW:()=>0,A:Object.fromEntries(['setVal','tick','wodRx','rpe','finish','shift','tickMeal','pickOpt','addW','tickCorr','sendLog','dlLog'].map(k=>[k,(...a)=>athCalls.push([k,...a])])),aRoot},{codeGeneration:{strings:false,wasm:false}});
vm.runInContext(template.split('// Explicit athlete execution commands:')[1].split('/* ================= calculations ================= */')[0].replace(/^ never interpret attribute values as JavaScript\.\n/,''),ath);
vm.runInContext('gfInstallAthleteBindings(aRoot);gfInstallAthleteBindings(aRoot)',ath);
assert.equal(athEvents.click.length,1);
function athSend(type,action,id,i,field,value){const el={dataset:{gfAthlete:action,gfId:id,gfI:i,gfField:field},value};el.closest=()=>el;for(const fn of athEvents[type])fn({type,target:el})}
athSend('input','set-value',"id'quoted",'1','w','25');assert.deepEqual(athCalls.pop(),['setVal',"id'quoted",1,'w','25']);
athSend('click','tick',"id'quoted",'0');assert.deepEqual(athCalls.pop(),['tick',"id'quoted",0]);
athSend('click','wod-rx','wod');assert.deepEqual(athCalls.pop(),['wodRx','wod']);
athSend('click','rpe',undefined,'10');assert.deepEqual(athCalls.pop(),['rpe',10]);
athSend('click','finish');assert.deepEqual(athCalls.pop(),['finish']);
for(const i of ['-1','2','01','1e0',''])athSend('click','tick',"id'quoted",i);
athSend('click','tick','__proto__','0');athSend('click','tick','unknown','0');athSend('input','set-value','wod','0','d','true');athSend('click','wod-rx',"id'quoted");athSend('click','rpe',undefined,'11');assert.equal(athCalls.length,0);
ath.UI.sTab='diet';athSend('click','tick-meal',undefined,'0');assert.deepEqual(athCalls.pop(),['tickMeal',0]);athSend('change','pick-option',undefined,'0',undefined,'1');assert.deepEqual(athCalls.pop(),['pickOpt',0,'1']);athSend('change','pick-option',undefined,'0',undefined,'2');assert.equal(athCalls.length,0);
ath.UI.sTab='me';athSend('click','add-weight');assert.deepEqual(athCalls.pop(),['addW']);ath.UI.meSub='more';athSend('click','tick-correction',undefined,'0');assert.deepEqual(athCalls.pop(),['tickCorr',0]);athSend('click','send-log');assert.deepEqual(athCalls.pop(),['sendLog']);ath.DB.role='coach';athSend('click','download-log');assert.equal(athCalls.length,0);
assert.doesNotMatch(template + fs.readFileSync(path.join(root,'train-x.js'),'utf8'), /on(?:click|input|change)="A\.(?:setVal|tick|wodRx|rpe|finish|shift|tickMeal|pickOpt|addW|tickCorr|sendLog|dlLog)\(/);
console.log('PASS: athlete execution callbacks, nutrition controls, invalid IDs/indexes and role');

// Explicit common commands and energy panel controls exercise the installed callbacks.
const commonEvents={},commonCalls=[];
const commonRoot={addEventListener(t,f){(commonEvents[t] ||= []).push(f)},contains:()=>true};
const commonClient={plan:{weeks:[[{ex:[{}]}]]}};
const commonCtx=vm.createContext({DB:{role:'coach'},UI:{screen:null,ctab:'profile',w:0,d:0},C:()=>commonClient,S:()=>({plan:commonClient.plan}),ANOMN:['a','b'],go:o=>commonCalls.push(['go',JSON.parse(JSON.stringify(o))]),pickFile:()=>commonCalls.push(['pick']),studioLibraryFilter:()=>commonCalls.push(['filter']),A:Object.assign(Object.fromEntries(['backup','changePin','switchRole','reset','install','togAnom','delClient','follow','setEnergyAccountingBasis','setEnergyAccountingPolicy','tplUse','tplSave','clClose','csClose','panelEnergyChoice','panelEnergyDuration','panelEnergyExtra','panelEnergyConfirmSuggestion'].map(k=>[k,(...a)=>commonCalls.push([k,...a])])),{exerciseEnergy:{panelBlocks:()=>[{}]}}),commonRoot},{codeGeneration:{strings:false,wasm:false}});
vm.runInContext(template.split('// Common dashboard actions:')[1].split('/* ================= calculations ================= */')[0].replace(/^ explicit commands, no evaluated strings\.\n/,''),commonCtx);
vm.runInContext('gfInstallCommonBindings(commonRoot);gfInstallCommonBindings(commonRoot);gfInstallEnergyBindings(commonRoot);gfInstallEnergyBindings(commonRoot)',commonCtx);
assert.equal(commonEvents.click.length,2);assert.equal(commonEvents.toggle.length,1);
function commonSend(type,dataset,props={}){const el={dataset,...props};el.closest=selector=>selector.includes('data-gf-common')?(dataset.gfCommon||dataset.gfBack?el:null):(dataset.gfEnergy?el:null);for(const f of commonEvents[type])f({type,target:el});}
commonSend('click',{gfCommon:'anomaly',gfI:'1'});assert.deepEqual(commonCalls.pop(),['togAnom',1]);
for(const i of ['-1','2','01','1e0','__proto__',''])commonSend('click',{gfCommon:'anomaly',gfI:i});
commonSend('change',{gfCommon:'follow'},{value:'2026-12-20'});assert.deepEqual(commonCalls.pop(),['follow','2026-12-20']);
commonSend('click',{gfBack:'client'});assert.deepEqual(commonCalls.pop(),['go',{cid:null}]);
commonSend('click',{gfCommon:'reset'});assert.equal(commonCalls.length,0);
commonCtx.UI.ctab='diet';commonSend('change',{gfCommon:'energy-basis'},{value:'excludes_structured_training'});assert.deepEqual(commonCalls.pop(),['setEnergyAccountingBasis','excludes_structured_training']);
commonSend('change',{gfCommon:'energy-policy'},{value:'__proto__'});assert.equal(commonCalls.length,0);
commonCtx.UI.ctab='plan';commonSend('input',{gfCommon:'library-search'},{id:'studio-lib-q'});assert.deepEqual(commonCalls.pop(),['filter']);
commonSend('click',{gfCommon:'template-save'});assert.deepEqual(commonCalls.pop(),['tplSave']);
commonSend('change',{gfEnergy:'choice',gfRole:'coach',gfI:'0'},{value:'resistance:02050'});assert.deepEqual(commonCalls.pop(),['panelEnergyChoice',0,'resistance:02050',true]);
commonSend('change',{gfEnergy:'duration',gfRole:'coach',gfI:'0'},{value:'02:00'});assert.deepEqual(commonCalls.pop(),['panelEnergyDuration',0,'02:00']);
commonSend('toggle',{gfEnergy:'details',gfRole:'coach'},{tagName:'DETAILS',open:true});assert.equal(commonCtx.UI.energyCoachOpen,true);
for(const i of ['-1','1','01','1e0','__proto__',''])commonSend('change',{gfEnergy:'choice',gfRole:'coach',gfI:i},{value:'x'});
commonSend('change',{gfEnergy:'extra',gfRole:'coach',gfI:'0',gfField:'__proto__'},{value:'x'});assert.equal(commonCalls.length,0);
commonCtx.DB.role='student';commonCtx.UI.sTab='train';commonSend('change',{gfEnergy:'choice',gfRole:'coach',gfI:'0'},{value:'x'});commonSend('click',{gfCommon:'delete-client'});assert.equal(commonCalls.length,0);
commonSend('change',{gfEnergy:'extra',gfRole:'student',gfI:'0',gfField:'steadyVerified'},{type:'checkbox',checked:true});assert.deepEqual(commonCalls.pop(),['panelEnergyExtra',0,'steadyVerified',true,false]);
commonSend('click',{gfEnergy:'confirm',gfRole:'student',gfI:'0'});assert.deepEqual(commonCalls.pop(),['panelEnergyConfirmSuggestion',0]);
commonCtx.UI.screen='settings';commonSend('click',{gfCommon:'backup'});assert.deepEqual(commonCalls.pop(),['backup']);commonSend('click',{gfCommon:'pick-file'});assert.deepEqual(commonCalls.pop(),['pick']);commonSend('click',{gfCommon:'change-pin'});assert.equal(commonCalls.length,0);
assert.doesNotMatch(template,/on(?:click|change|toggle)="(?:\$\{back\}|A\.(?:panelEnergyChoice|panelEnergyExtra|panelEnergyDuration|panelEnergyConfirmSuggestion|togAnom|setEnergyAccountingBasis|setEnergyAccountingPolicy)\(|UI\.energy(?:Coach|Student)Open=)/);
console.log('PASS: common navigation, profile, settings and energy panel callbacks; invalid roles, commands and indexes rejected');

// Intake, reminders and online delivery: retain IDs as opaque data and scope actions.
const intakeEvents={},intakeCalls=[];
const intakeRoot={addEventListener(t,fn){(intakeEvents[t] ||= []).push(fn)},contains:()=>true};
const intakeClient={id:"client'quoted",forms:[{id:"form'quoted"}]};
const intakeDB={role:'coach',clients:[intakeClient],pending:[{id:"pending'quoted"}]};
let selectedClient=null;
const intakeCtx=vm.createContext({DB:intakeDB,UI:{screen:null,ctab:'profile',paste:false},GF_ACCOUNT:{role:'coach'},C:()=>selectedClient,S:()=>({plan:{}}),window:{GF_SERVER:true},$:(id)=>id==='#itTarget'?{value:intakeClient.id}:null,microFilter:x=>intakeCalls.push(['filter',x]),go:o=>intakeCalls.push(['go',JSON.parse(JSON.stringify(o))]),A:Object.fromEntries(['itPick','itPaste','itAttach','itCreate','itDelPending','itApply','itDel','fcfg','fcopy','fshare','fqr','sendPlan','dlPlan','copyPhone','pdfOpen','waterAdd','msgSend','refreshOnlinePlan','acceptOnlinePlan'].map(k=>[k,(...a)=>intakeCalls.push([k,...a])])),intakeRoot},{codeGeneration:{strings:false,wasm:false}});
vm.runInContext(template.split('// Dashboard intake and delivery controls.')[1].split('/* ================= calculations ================= */')[0].replace(/^ IDs are data, never code\.\n/,''),intakeCtx);
vm.runInContext('gfInstallIntakeBindings(intakeRoot);gfInstallIntakeBindings(intakeRoot)',intakeCtx);
assert.equal(intakeEvents.click.length,1);
function intakeSend(action,extra={},type='click',props={}){const el={dataset:{gfIntake:action,...extra},...props};el.closest=()=>el;for(const fn of intakeEvents[type])fn({type,target:el})}
intakeSend('pick');assert.deepEqual(intakeCalls.pop(),['itPick','']);
intakeSend('paste-toggle');assert.deepEqual(intakeCalls.pop(),['go',{paste:true}]);
intakeSend('pending-view',{gfId:"pending'quoted"});assert.deepEqual(intakeCalls.pop(),['go',{screen:'pform',pfid:"pending'quoted"}]);
intakeSend('pending-attach',{gfId:"pending'quoted",gfTarget:intakeClient.id});assert.deepEqual(intakeCalls.pop(),['itAttach',"pending'quoted",intakeClient.id]);
intakeSend('pending-delete',{gfId:'unknown'});intakeSend('reminder',{gfId:intakeClient.id,gfTab:'bad'});assert.equal(intakeCalls.length,0);
intakeSend('reminder',{gfId:intakeClient.id,gfTab:'fin'});assert.deepEqual(intakeCalls.pop(),['go',{cid:intakeClient.id,ctab:'fin',w:0,d:0,aw:0}]);
intakeCtx.UI.screen='pform';intakeCtx.UI.pfid="pending'quoted";intakeSend('pending-attach',{gfId:"pending'quoted"});assert.deepEqual(intakeCalls.pop(),['itAttach',"pending'quoted",intakeClient.id]);
intakeCtx.UI.screen='formlink';intakeSend('form-config',{gfField:'__proto__'},'change',{value:'bad'});intakeSend('form-config',{gfField:'n'},'change',{value:'Name'});assert.deepEqual(intakeCalls.pop(),['fcfg','n','Name']);
intakeCtx.UI.screen=null;selectedClient=intakeClient;intakeCtx.UI.ctab='forms';intakeSend('form-apply',{gfId:"form'quoted"});assert.deepEqual(intakeCalls.pop(),['itApply',"form'quoted"]);intakeSend('form-apply',{gfId:'foreign'});intakeSend('send-plan');assert.equal(intakeCalls.length,0);
intakeCtx.UI.ctab='send';intakeSend('send-plan');assert.deepEqual(intakeCalls.pop(),['sendPlan']);intakeSend('offline-message');intakeSend('online-accept');assert.equal(intakeCalls.length,0);
intakeCtx.DB.role='student';intakeCtx.GF_ACCOUNT.role='student';intakeCtx.UI.sTab='home';intakeSend('water-up');assert.deepEqual(intakeCalls.pop(),['waterAdd',1]);intakeSend('online-refresh');assert.deepEqual(intakeCalls.pop(),['refreshOnlinePlan']);intakeSend('online-accept');assert.deepEqual(intakeCalls.pop(),['acceptOnlinePlan']);intakeSend('send-plan');intakeSend('pending-delete',{gfId:"pending'quoted"});assert.equal(intakeCalls.length,0);
intakeCtx.UI.sTab='diet';intakeSend('micro-filter',{},'input',{value:'food'});assert.deepEqual(intakeCalls.pop(),['filter','food']);
assert.doesNotMatch(fs.readFileSync(path.join(root,'coach-intake.js'),'utf8'),/\bon(?:click|change|input)\s*=/);
assert.doesNotMatch(fs.readFileSync(path.join(root,'plan-sharing.js'),'utf8'),/\bonclick="A\.(?:refreshOnlinePlan|acceptOnlinePlan)\(/);
console.log('PASS: intake forms, reminders, plan delivery, water and role/ID validation');

// Live training dispatcher: real handler, explicit actions, no dynamic compilation.
const liveSource=fs.readFileSync(path.join(root,'live-x.js'),'utf8');
assert.doesNotMatch(liveSource,/\bon(?:click|change|input)="/);
const liveEvents={},liveCalls=[];
const liveRoot={addEventListener(t,fn){(liveEvents[t] ||= []).push(fn)},contains:()=>true};
const liveProgram={id:"p'quoted",st:[{}]};
const liveActionNames=['lvQuick','lvNew','lvPlay','lvEdit','lvDup','lvSend','lvDelP','lvSet','lvSt','lvAssign','lvStAdd','lvMv','lvStDel','lvLink','lvClr','lvPick','lvEx'];
const livePlayerNames=['lvSet','lvStart','lvBegin','lvTest','lvFull','lvToggleSound','lvPause','lvSkip','lvRestart','lvFinish'];
const liveCtx=vm.createContext({document:liveRoot,DB:{role:'coach',clients:[{id:'client'}]},UI:{screen:'live'},LV:{state:'ready',p:{mode:'ft'}},LV_PRE:{tab:{}},LV_MODES:{int:{}},lvList:()=>[liveProgram],lvCur:()=>liveProgram,exForTimer:id=>id==='wod'?{k:'wod'}:null,kindOf:e=>e.k,lvClose:()=>liveCalls.push(['close']),window:Object.fromEntries(livePlayerNames.map(k=>[k,(...a)=>liveCalls.push([k,...a])])),A:Object.fromEntries(liveActionNames.map(k=>[k,(...a)=>liveCalls.push([k,...a])]))},{codeGeneration:{strings:false,wasm:false}});
vm.runInContext(liveSource.split('// Explicit live training commands;')[1].replace(/^ attributes hold data, not executable code\.\n/,'').split('LV_READY=true;')[0],liveCtx);
vm.runInContext('gfInstallLiveBindings(document)',liveCtx);assert.equal(liveEvents.click.length,1);
function liveSend(type,dataset,props={}){const el={dataset,...props};el.closest=sel=>sel==='#lvp'?(dataset.gfPlayer?el:null):sel==='#app'?(dataset.gfLive?el:null):el;for(const f of liveEvents[type])f({type,target:el})}
liveSend('click',{gfLive:'quick',gfKey:'tab'});assert.deepEqual(liveCalls.pop(),['lvQuick','tab']);
liveSend('click',{gfLive:'play',gfId:liveProgram.id,gfTv:'false'});assert.deepEqual(liveCalls.pop(),['lvPlay',liveProgram.id,false]);
liveSend('click',{gfLive:'new',gfKey:'__proto__'});liveSend('click',{gfLive:'delete',gfId:'missing'});assert.equal(liveCalls.length,0);
liveCtx.UI.screen='livee';liveSend('change',{gfLive:'set',gfField:'name'},{value:'new name'});assert.deepEqual(liveCalls.pop(),['lvSet','name','new name']);
liveSend('change',{gfLive:'step-set',gfI:'0',gfField:'n'},{value:'step'});assert.deepEqual(liveCalls.pop(),['lvSt',0,'n','step']);
for(const i of ['-1','1','01','1e0','__proto__',''])liveSend('click',{gfLive:'step-delete',gfI:i});
liveSend('change',{gfLive:'set',gfField:'__proto__'},{value:'bad'});assert.equal(liveCalls.length,0);
liveSend('change',{gfLive:'assign',gfId:'client',gfProgram:liveProgram.id},{type:'checkbox',checked:true});assert.deepEqual(liveCalls.pop(),['lvAssign','client',liveProgram.id,true]);
liveCtx.DB.role='student';liveSend('click',{gfLive:'step-add'});liveCtx.UI.screen='live';liveSend('click',{gfLive:'delete',gfId:liveProgram.id});assert.equal(liveCalls.length,0);
liveCtx.UI.screen=null;liveCtx.UI.sTab='train';liveSend('click',{gfLive:'exercise',gfId:'wod',gfTv:'true'});assert.deepEqual(liveCalls.pop(),['lvEx','wod',true]);
liveSend('click',{gfLive:'exercise',gfId:'bad',gfTv:'true'});assert.equal(liveCalls.length,0);
liveSend('change',{gfPlayer:'mode'},{value:'beep'});assert.deepEqual(liveCalls.pop(),['lvSet','mode','beep']);
liveSend('input',{gfPlayer:'vol'},{value:'0.5'});assert.deepEqual(liveCalls.pop(),['lvSet','vol',0.5]);
liveSend('input',{gfPlayer:'vol'},{value:'999'});liveSend('click',{gfPlayer:'begin'});assert.equal(liveCalls.length,0);
liveSend('click',{gfPlayer:'start'});assert.deepEqual(liveCalls.pop(),['lvStart']);liveSend('click',{gfPlayer:'close'});assert.deepEqual(liveCalls.pop(),['close']);
console.log('PASS: live program and WOD timer callbacks; role, state, IDs, indexes and fields validated');

// Finance callbacks: actual dispatcher with string code generation disabled.
const finSource=fs.readFileSync(path.join(root,'biz.js'),'utf8');
assert.doesNotMatch(finSource,/\bon(?:click|input|change)\s*=/);
const finEvents={},finCalls=[];
const finRoot={addEventListener(t,fn){(finEvents[t] ||= []).push(fn)},contains:()=>true};
const finClient={fin:{pays:[{id:"pay'quoted"}]}};
const finDB={role:'coach',templates:[{id:'template'}]};
const finBiz={pk:[{id:"package'quoted"}],codes:[{id:'code'}]};
const finActionNames=['fset','fpkg','fdisc','fdelpay','fcode','fpay','fpayAll','finvoice','frenew','fclear','bset','pkSet','pkAdd','pkDel','cdSet','cdAdd','cdDel','tplDel'];
const finCtx=vm.createContext({DB:finDB,UI:{screen:null,ctab:'fin'},C:()=>finClient,biz:()=>finBiz,A:Object.fromEntries(finActionNames.map(k=>[k,(...a)=>finCalls.push([k,...a])])),finRoot},{codeGeneration:{strings:false,wasm:false}});
vm.runInContext(finSource.split('// Explicit finance commands:')[1].replace(/^ data attributes carry only opaque IDs and fixed field names\.\n/,'').split('BIZ_READY=true;')[0],finCtx);
vm.runInContext('gfInstallFinanceBindings(finRoot);gfInstallFinanceBindings(finRoot)',finCtx);
assert.equal(finEvents.click.length,1);
function finSend(type,a,extra={},value=''){const el={dataset:{gfFin:a,...extra},value};el.closest=()=>el;for(const f of finEvents[type])f({type,target:el})}
finSend('input','fset',{gfField:'base'},'100000');assert.deepEqual(finCalls.pop(),['fset','base','100000',1]);
finSend('change','fpkg',{},"package'quoted");assert.deepEqual(finCalls.pop(),['fpkg',"package'quoted"]);
finSend('click','fdisc',{gfValue:'20'});assert.deepEqual(finCalls.pop(),['fdisc',20]);
finSend('click','fdelpay',{gfId:"pay'quoted"});assert.deepEqual(finCalls.pop(),['fdelpay',"pay'quoted"]);
finSend('click','finvoice',{gfValue:'share'});assert.deepEqual(finCalls.pop(),['finvoice','share']);
finSend('change','fset',{gfField:'share'},'none');assert.deepEqual(finCalls.pop(),['fset','share','none']);
finSend('click','fpay');assert.deepEqual(finCalls.pop(),['fpay']);
finSend('change','fset',{gfField:'__proto__'},'bad');finSend('change','fset',{gfField:'share'},'bad');
finSend('input','fset',{gfField:'share'},'none');finSend('click','fdisc',{gfValue:'1e1'});
finSend('click','fdelpay',{gfId:'foreign'});finSend('change','fpkg',{},'foreign');finSend('click','pkAdd');
assert.equal(finCalls.length,0);
finCtx.UI.screen='biz';
finSend('change','pkSet',{gfId:"package'quoted",gfField:'price'},'500');assert.deepEqual(finCalls.pop(),['pkSet',"package'quoted",'price','500']);
finSend('change','cdSet',{gfId:'code',gfField:'type'},'a');assert.deepEqual(finCalls.pop(),['cdSet','code','type','a']);
finSend('click','pkAdd');assert.deepEqual(finCalls.pop(),['pkAdd']);
finSend('click','tplDel',{gfId:'template'});assert.deepEqual(finCalls.pop(),['tplDel','template']);
finSend('click','fclear');finSend('click','tplDel',{gfId:'unknown'});finSend('change','cdSet',{gfId:'code',gfField:'type'},'invalid');
finSend('change','pkSet',{gfId:'foreign',gfField:'price'},'50');finSend('change','pkSet',{gfId:"package'quoted",gfField:'__proto__'},'50');
finCtx.DB.role='student';finSend('click','pkAdd');finCtx.UI.screen=null;finSend('click','fpay');assert.equal(finCalls.length,0);
console.log('PASS: finance callbacks; invalid roles, contexts, fields, IDs and values rejected');

// Group classes: explicit dispatcher, opaque IDs, current class/session validation.
const classSource=fs.readFileSync(path.join(root,'class-x.js'),'utf8');
assert.doesNotMatch(classSource,/\bon(?:click|input|change)\s*=/);
const classEvents={},classCalls=[];
const classRoot={addEventListener(t,fn){(classEvents[t] ||= []).push(fn)},contains:()=>true};
const classA={id:"class'quoted",sessions:[{id:"session'quoted"},{id:'second'}]};
const classB={id:'other',sessions:[{id:'foreign'}]};
const classDB={role:'coach',classes:[classA,classB]};
const classUI={screen:'classes',clid:null,csid:null};
const classActionNames=['clAdd','clOpen','clSet','clDel','csAdd','csOpen','csMv','csDup','csDel','csSet','csText','csPdf'];
const classCtx=vm.createContext({DB:classDB,UI:classUI,SPORTS:{grp:{},cf:{}},curCls:()=>classDB.classes.find(c=>c.id===classUI.clid),curSes:()=>classDB.classes.find(c=>c.id===classUI.clid)?.sessions.find(s=>s.id===classUI.csid),A:Object.fromEntries(classActionNames.map(k=>[k,(...a)=>classCalls.push([k,...a])])),classRoot},{codeGeneration:{strings:false,wasm:false}});
vm.runInContext(classSource.split('// Explicit group class commands:')[1].replace(/^ IDs, fields and movement directions are inert data\.\n/,'').split('TX_READY=true;')[0],classCtx);
vm.runInContext('gfInstallClassBindings(classRoot);gfInstallClassBindings(classRoot)',classCtx);
assert.equal(classEvents.click.length,1);assert.equal(classEvents.change.length,1);
function classSend(type,a,extra={},value=''){const el={dataset:{gfClass:a,...extra},value};el.closest=()=>el;for(const f of classEvents[type])f({type,target:el})}
classSend('click','clAdd');assert.deepEqual(classCalls.pop(),['clAdd']);
classSend('click','clOpen',{gfId:classA.id});assert.deepEqual(classCalls.pop(),['clOpen',classA.id]);
classSend('click','clOpen',{gfId:'missing'});classSend('click','csAdd');assert.equal(classCalls.length,0);
classUI.clid=classA.id;
classSend('change','clSet',{gfField:'name'},'name');assert.deepEqual(classCalls.pop(),['clSet','name','name']);
classSend('change','clSet',{gfField:'type'},'cf');assert.deepEqual(classCalls.pop(),['clSet','type','cf']);
classSend('click','csAdd');assert.deepEqual(classCalls.pop(),['csAdd']);
classSend('click','csOpen',{gfId:"session'quoted"});assert.deepEqual(classCalls.pop(),['csOpen',"session'quoted"]);
classSend('click','csMv',{gfId:"session'quoted",gfDir:'1'});assert.deepEqual(classCalls.pop(),['csMv',"session'quoted",1]);
classSend('click','csDup',{gfId:'second'});assert.deepEqual(classCalls.pop(),['csDup','second']);
classSend('click','csDel',{gfId:'second'});assert.deepEqual(classCalls.pop(),['csDel','second']);
for(const a of ['csOpen','csDup','csDel','csMv'])classSend('click',a,{gfId:'foreign',gfDir:'1'});
for(const dir of ['0','2','01','1e0','__proto__','-1'])classSend('click','csMv',{gfId:"session'quoted",gfDir:dir});
classSend('change','clSet',{gfField:'type'},'__proto__');classSend('change','clSet',{gfField:'__proto__'},'x');classSend('click','csPdf');assert.equal(classCalls.length,0);
classUI.csid="session'quoted";
classSend('change','csSet',{gfField:'title'},'session');assert.deepEqual(classCalls.pop(),['csSet','title','session']);
classSend('click','csText',{gfValue:'copy'});assert.deepEqual(classCalls.pop(),['csText','copy']);
classSend('click','csPdf');assert.deepEqual(classCalls.pop(),['csPdf']);
classSend('click','csText',{gfValue:'bad'});classSend('change','csSet',{gfField:'__proto__'},'x');classSend('click','clDel');classSend('click','csDel',{gfId:'second'});
classUI.csid='foreign';classSend('click','csPdf');
classUI.csid=null;classUI.screen='settings';classSend('click','clDel');
classUI.screen='classes';classDB.role='student';classSend('click','clDel');classUI.clid=null;classSend('click','clAdd');assert.equal(classCalls.length,0);
console.log('PASS: class/session callbacks; foreign IDs, invalid direction/field, role and context rejected');

// Sports settings: explicit actions and owned catalog/active-record checks.
const sportSource=fs.readFileSync(path.join(root,'sport-x.js'),'utf8');
assert.doesNotMatch(sportSource,/\bon(?:click|input|change)\s*=/);
const sportEvents={},sportCalls=[];
const sportRoot={addEventListener(t,fn){(sportEvents[t] ||= []).push(fn)},contains:()=>true};
const sportDB={role:'coach'},sportUI={screen:'sports'};
const sportConfig={on:{body:{coach:''}},custom:[]},sportSelector={value:'body'};
const sportActionNames=['spGym','spOnly','spOn','spf','spAdd','spCopy','spShare','spJson'];
let sportLink='http://example.test/sport.html';
const sportCtx=vm.createContext({DB:sportDB,UI:sportUI,SPORTS:{body:{},run:{},x1:{}},SPORT_BY:{body:{},run:{},x1:{}},SPORTS_CAT:[['body'],['run']],spCfg:()=>sportConfig,$:()=>sportSelector,formLink:()=>sportLink,A:Object.fromEntries(sportActionNames.map(k=>[k,(...a)=>sportCalls.push([k,...a])])),sportRoot},{codeGeneration:{strings:false,wasm:false}});
vm.runInContext(sportSource.split('// Explicit sports settings:')[1].replace(/^ never interpret IDs or option values as source code\.\n/,'').split('SX_READY=true;')[0],sportCtx);
vm.runInContext('gfInstallSportBindings(sportRoot);gfInstallSportBindings(sportRoot)',sportCtx);
assert.equal(sportEvents.click.length,1);assert.equal(sportEvents.change.length,1);
function sportSend(type,a,extra={},props={}){const el={dataset:{gfSport:a,...extra},...props};el.closest=()=>el;for(const f of sportEvents[type])f({type,target:el})}
sportSend('change','spGym',{}, {value:'QA Club'});assert.deepEqual(sportCalls.pop(),['spGym','QA Club']);
sportSend('change','spOnly',{}, {type:'checkbox',checked:false});assert.deepEqual(sportCalls.pop(),['spOnly',false]);
sportSend('change','spOn',{gfKey:'run'},{type:'checkbox',checked:true});assert.deepEqual(sportCalls.pop(),['spOn','run',true]);
sportSend('change','spf',{gfKey:'body',gfField:'coach'},{value:'Coach'});assert.deepEqual(sportCalls.pop(),['spf','body','coach','Coach']);
sportSend('click','spAdd');assert.deepEqual(sportCalls.pop(),['spAdd']);
sportSend('click','spJson');assert.deepEqual(sportCalls.pop(),['spJson']);
sportSend('click','spCopy');assert.deepEqual(sportCalls.pop(),['spCopy']);
sportSend('click','spShare');assert.deepEqual(sportCalls.pop(),['spShare']);
for(const k of ['unknown','__proto__','constructor','prototype'])sportSend('change','spOn',{gfKey:k},{type:'checkbox',checked:true});
sportSend('change','spOn',{gfKey:'body'},{type:'text',checked:true});
sportSend('change','spOnly',{}, {type:'checkbox',checked:'true'});
sportSend('change','spf',{gfKey:'run',gfField:'coach'},{value:'inactive'});
sportSend('change','spf',{gfKey:'body',gfField:'__proto__'},{value:'bad'});
sportSelector.value='x1';sportSend('click','spAdd');
sportSelector.value='__proto__';sportSend('click','spAdd');
sportLink='';sportSend('click','spJson');
sportUI.screen='settings';sportSend('change','spGym',{}, {value:'bad'});
sportUI.screen='sports';sportDB.role='student';sportSend('change','spOn',{gfKey:'body'},{type:'checkbox',checked:true});assert.equal(sportCalls.length,0);
console.log('PASS: sports settings callbacks; invalid roles, fields, catalog keys, base selections and inactive sports rejected');

// Nutrition controls: scope to current coach, current meal-bank owner and student day.
const dietSource=fs.readFileSync(path.join(root,'diet-sys.js'),'utf8');
assert.doesNotMatch(dietSource,/\bon(?:click|input|change)\s*=/);
assert.doesNotMatch(template,/\bon(?:click|change)="(?:A\.(?:addMeal|presetMeals|addOpt|delOpt|delMeal|mbOpen|mbClose|mbSet|mbType|mbAuto|mbClear|mbAdd|mbMore|nutritionApplyExerciseEnergy|nutritionRemoveExerciseEnergy)\(|if\(event\.target===this\)A\.mbClose\()/);
const dietEvents={},dietCalls=[];
const dietRoot={addEventListener(t,fn){(dietEvents[t] ||= []).push(fn)},contains:()=>true};
const dietMeal={opts:[{},{}]},dietOtherMeal={opts:[{}]};
const dietClient={diet:{sys:'none',meals:[dietMeal,dietOtherMeal],fast:{on:true,days:Array.from({length:7},()=>Array(24).fill(1))}}};
let dietSelected=dietClient;
const dietDB={role:'coach'},dietUI={screen:null,ctab:'diet',sTab:'diet',date:'2026-12-18',mb:null,fb:{day:0,brush:'1'}};
const dietStudent={logs:{'0-0':{}},dietLog:{'2026-12-18':{exerciseEnergyAdjustments:{'0-0':{}}}}};
const dietItems=[{i:0},{i:1},{i:2}];
const dietActionNames=['addMeal','presetMeals','addOpt','delOpt','delMeal','mbOpen','mbClose','mbType','mbSet','mbAuto','mbClear','mbAdd','mbMore','mbSys','dsys','fon','fpre','fday','fbrush','frange','fcopyAll','fclearDay','mealAt','fnote','nutritionApplyExerciseEnergy','nutritionRemoveExerciseEnergy'];
const dietCtx=vm.createContext({DB:dietDB,UI:dietUI,C:()=>dietSelected,S:()=>dietStudent,DSYSK:{none:{},vegetarian:{}},MT:[['bf'],['sn']],FPRE:[{k:'free'}],FST:[['0'],['1'],['2']],$:()=>({value:'12'}),mealBank:()=>dietItems,mbFilter:()=>[dietItems[0],dietItems[1]],nutritionEnergySessions:()=>[{key:'0-0',eligible:true}],A:Object.fromEntries(dietActionNames.map(k=>[k,(...a)=>dietCalls.push([k,...a])])),dietRoot},{codeGeneration:{strings:false,wasm:false}});
vm.runInContext(dietSource.split('// Explicit nutrition commands.')[1].replace(/^ Data attributes are not executable code\.\n/,'').split('DSYS_READY=true;')[0],dietCtx);
vm.runInContext('gfInstallDietBindings(dietRoot);gfInstallDietBindings(dietRoot)',dietCtx);
assert.equal(dietEvents.click.length,1);assert.equal(dietEvents.change.length,1);
function dietSend(type,a,extra={},props={}){const el={dataset:{gfDiet:a,...extra},...props};el.closest=()=>el;for(const f of dietEvents[type])f({type,target:el})}
dietSend('click','add-meal');assert.deepEqual(dietCalls.pop(),['addMeal']);
dietSend('click','add-opt',{gfI:'0'});assert.deepEqual(dietCalls.pop(),['addOpt',0]);
dietSend('click','del-opt',{gfI:'0',gfJ:'1'});assert.deepEqual(dietCalls.pop(),['delOpt',0,1]);
dietSend('click','mb-open',{gfI:'0'});assert.deepEqual(dietCalls.pop(),['mbOpen',0]);
for(const i of ['-1','2','01','1e0','__proto__'])dietSend('click','del-meal',{gfI:i});
dietSend('click','del-opt',{gfI:'1',gfJ:'0'});dietSend('change','dsys',{},{value:'__proto__'});assert.equal(dietCalls.length,0);
dietUI.mb={owner:dietClient,meal:dietMeal,slot:0,n:1};dietClient.diet.sys='vegetarian';
dietSend('click','mb-type',{gfValue:'bf'});assert.deepEqual(dietCalls.pop(),['mbType','bf']);
dietSend('change','mb-set',{gfField:'sort'},{value:'p'});assert.deepEqual(dietCalls.pop(),['mbSet','sort','p']);
dietSend('click','mb-add',{gfI:'0'});assert.deepEqual(dietCalls.pop(),['mbAdd',0]);
dietSend('click','mb-more');assert.deepEqual(dietCalls.pop(),['mbMore']);
dietSend('click','mb-sys');assert.deepEqual(dietCalls.pop(),['mbSys']);
dietSend('click','mb-add',{gfI:'1'});dietSend('click','mb-add',{gfI:'2'});
dietSend('change','mb-set',{gfField:'__proto__'},{value:'bad'});dietSend('change','mb-set',{gfField:'sort'},{value:'bad'});
dietSelected={diet:{meals:[dietMeal]}};dietSend('click','mb-add',{gfI:'0'});assert.equal(dietCalls.length,0);
dietSelected=dietClient;dietUI.mb=null;
dietSend('click','fast-preset',{gfValue:'free'});assert.deepEqual(dietCalls.pop(),['fpre','free']);
dietSend('click','fast-day',{gfI:'6'});assert.deepEqual(dietCalls.pop(),['fday',6]);
dietSend('click','fast-brush',{gfValue:'1'});assert.deepEqual(dietCalls.pop(),['fbrush','1']);
dietSend('change','meal-at',{gfI:'0'},{value:'12'});assert.deepEqual(dietCalls.pop(),['mealAt',0,'12']);
dietSend('click','fast-range');assert.deepEqual(dietCalls.pop(),['frange']);
dietSend('click','fast-copy');assert.deepEqual(dietCalls.pop(),['fcopyAll']);
dietSend('click','fast-clear-day');assert.deepEqual(dietCalls.pop(),['fclearDay']);
dietSend('click','fast-on',{gfValue:'0'});assert.deepEqual(dietCalls.pop(),['fon',0]);
dietSend('click','fast-preset',{gfValue:'unknown'});dietSend('click','fast-day',{gfI:'7'});dietSend('click','fast-brush',{gfValue:'3'});dietSend('change','meal-at',{gfI:'0'},{value:'24'});assert.equal(dietCalls.length,0);
dietDB.role='student';
dietSend('click','add-meal');dietSend('click','fast-on',{gfValue:'0'});dietSend('click','energy-apply',{gfDate:'2026-12-17',gfKey:'0-0'});dietSend('click','energy-apply',{gfDate:dietUI.date,gfKey:'__proto__'});assert.equal(dietCalls.length,0);
dietSend('click','energy-apply',{gfDate:dietUI.date,gfKey:'0-0'});assert.deepEqual(dietCalls.pop(),['nutritionApplyExerciseEnergy',dietUI.date,'0-0']);
dietSend('click','energy-remove',{gfDate:dietUI.date,gfKey:'0-0'});assert.deepEqual(dietCalls.pop(),['nutritionRemoveExerciseEnergy',dietUI.date,'0-0']);
dietUI.sTab='train';dietSend('click','energy-remove',{gfDate:dietUI.date,gfKey:'0-0'});assert.equal(dietCalls.length,0);
console.log('PASS: nutrition bindings; current meal owner, visible bank entries, roles, dates, fields and indexes validated');

// Existing hour-grid pointer callbacks: reject forged cell coordinates and role/context changes.
const dietPointerEvents={},dietPaintCell={className:'',closest:s=>s==='#fastBox'||s==='[data-fh]'?dietPaintCell:null,getAttribute:()=> '0:12'};
dietCtx.document={addEventListener:(k,fn)=>{dietPointerEvents[k]=fn},elementFromPoint:()=>dietPaintCell};
let dietSaves=0;dietCtx.save=()=>dietSaves++;dietCtx.fastRefresh=()=>{};
vm.runInContext(dietSource.slice(dietSource.indexOf('let fPaint=null;'),dietSource.indexOf('/* ---------- student side ---------- */')),dietCtx);
dietDB.role='coach';dietUI.ctab='diet';dietUI.fb={day:0,brush:'1'};dietClient.diet.fast.days[0][12]=0;
dietPointerEvents.pointerdown({target:dietPaintCell,pointerId:1});
assert.equal(dietClient.diet.fast.days[0][12],1);
dietPointerEvents.pointerup({pointerId:1});assert.equal(dietSaves,1);
dietClient.diet.fast.days[0][12]=0;dietDB.role='student';
dietPointerEvents.pointerdown({target:dietPaintCell,pointerId:2});dietPointerEvents.pointerup({pointerId:2});
assert.equal(dietClient.diet.fast.days[0][12],0);assert.equal(dietSaves,1);
dietDB.role='coach';dietPaintCell.getAttribute=()=> '0:012';
dietPointerEvents.pointerdown({target:dietPaintCell,pointerId:3});dietPointerEvents.pointerup({pointerId:3});assert.equal(dietSaves,1);
console.log('PASS: schedule pointer callbacks reject unauthorized role and malformed hour coordinates');

// Corrections, progress analytics and PDF: explicit callbacks with current record checks.
assert.doesNotMatch(template,/\bon(?:click|change)="(?:A\.(?:addCorr|addCorrBlank|delCorr|aex|po|pdfClose|makePdf)\(|UI\.po\.week=|if\(event\.target===this\)A\.pdfClose\()/);
const reportEvents={},reportCalls=[];
const reportRoot={addEventListener(t,f){(reportEvents[t]||=[]).push(f)},contains:()=>true};
const reportPlan={weeks:[[{ex:[{name:'One',k:'str'},{name:'Two',k:'str'},{name:'Run',k:'dist'}]}],[{ex:[{name:'One',k:'str'}]}]]};
const reportClient={anoms:['Selected'],corr:{items:[{},{}]},plan:reportPlan,logs:{}};
const reportOther={anoms:[],corr:{items:[]},plan:reportPlan,logs:{}};
const reportStudent={plan:reportPlan};
let reportSelected=reportClient;
const reportUI={screen:null,ctab:'corr',sTab:'ana',pdf:false,po:{week:'all'}},reportDB={role:'coach'};
const reportSrc={plan:reportPlan,diet:{meals:[]},corr:{items:[{}]}};
const reportCtx=vm.createContext({UI:reportUI,DB:reportDB,C:()=>reportSelected,S:()=>reportStudent,ANOMN:['Selected','Other'],kindOf:e=>e.k,pdfSrc:()=>reportSrc,A:Object.fromEntries(['addCorr','addCorrBlank','delCorr','aex','po','pdfClose','makePdf'].map(k=>[k,(...a)=>reportCalls.push([k,...a])])),reportRoot},{codeGeneration:{strings:false,wasm:false}});
vm.runInContext(template.split('// Explicit correction, analytics and PDF commands.')[1].split('/* ================= init ================= */')[0],reportCtx);
vm.runInContext('gfInstallReportBindings(reportRoot);gfInstallReportBindings(reportRoot)',reportCtx);
assert.equal(reportEvents.click.length,1);assert.equal(reportEvents.change.length,1);
function reportSend(type,a,data={},props={},nested=false){
 const el={dataset:{gfReport:a,...data},...props};el.closest=()=>el;
 const target=nested?{closest:()=>el}:el;
 for(const f of reportEvents[type])f({type,target});
}
reportSend('click','corr-suggest',{gfI:'0'});assert.deepEqual(reportCalls.pop(),['addCorr',0]);
reportSend('click','corr-add');assert.deepEqual(reportCalls.pop(),['addCorrBlank']);
reportSend('click','corr-delete',{gfI:'1'});assert.deepEqual(reportCalls.pop(),['delCorr',1]);
for(const i of ['-1','2','01','1e0','__proto__'])reportSend('click','corr-delete',{gfI:i});
reportSend('click','corr-suggest',{gfI:'1'});reportUI.screen='settings';reportSend('click','corr-add');assert.equal(reportCalls.length,0);
reportUI.screen=null;reportUI.ctab='rep';
reportSend('change','analytics-ex',{}, {value:'Two'});assert.deepEqual(reportCalls.pop(),['aex','Two']);
for(const value of ['Run','Unknown','__proto__'])reportSend('change','analytics-ex',{}, {value});
reportDB.role='student';reportSend('click','corr-add');
reportSend('change','analytics-ex',{}, {value:'One'});assert.deepEqual(reportCalls.pop(),['aex','One']);
reportUI.sTab='train';reportSend('change','analytics-ex',{}, {value:'Two'});assert.equal(reportCalls.length,0);
reportDB.role='coach';reportUI.ctab='corr';reportUI.pdf=true;
reportUI.pdfContext=vm.runInContext('gfPdfContext()',reportCtx);
assert.equal(vm.runInContext('gfPdfContextValid()',reportCtx),true);
reportSend('click','pdf-option',{gfKey:'corr'});assert.deepEqual(reportCalls.pop(),['po','corr']);
for(const key of ['diet','__proto__','constructor','week'])reportSend('click','pdf-option',{gfKey:key});
reportSend('change','pdf-week',{}, {value:'1'});assert.equal(reportUI.po.week,'1');
for(const value of ['2','-1','01','1e0','__proto__'])reportSend('change','pdf-week',{}, {value});
assert.equal(reportUI.po.week,'1');
reportSend('click','pdf-backdrop',{}, {},true);assert.equal(reportCalls.length,0);
reportSend('click','pdf-backdrop');assert.deepEqual(reportCalls.pop(),['pdfClose']);
reportSend('click','pdf-make');assert.deepEqual(reportCalls.pop(),['makePdf']);
reportSelected=reportOther;reportSend('click','pdf-make');assert.equal(reportCalls.length,0);
reportSelected=reportClient;reportUI.ctab='diet';reportSend('click','pdf-make');assert.equal(reportCalls.length,0);
reportDB.role='student';reportUI.sTab='me';reportSend('click','pdf-make');assert.equal(reportCalls.length,0);
reportUI.pdfContext=vm.runInContext('gfPdfContext()',reportCtx);
reportSend('click','pdf-close');assert.deepEqual(reportCalls.pop(),['pdfClose']);
vm.runInContext('gfClearPdf()',reportCtx);assert.equal(reportUI.pdf,false);assert.equal(reportUI.pdfContext,null);
assert.equal(reportCalls.length,0);
console.log('PASS: corrective exercises, progress and PDF callbacks; valid exercises, options, current record and role enforced');

// Athlete execution commands: current training day, current exercise and visible control constraints.
assert.doesNotMatch(template,/\s+on(?:click|input|change)\s*=\s*["']/i);
const executionEvents={},executionCalls=[];
const executionRoot={addEventListener(t,f){(executionEvents[t]||=[]).push(f)},contains:el=>!el.detached};
const executionStrength={id:"strength'quoted",name:'QA Strength',k:'str',sys:'st',weight:'',slots:[{rest:90},{rest:90}],ds:'Instruction'};
const executionWarm={id:'warm',name:'QA Warmup',k:'card',sys:'cwu',slots:[{}]};
const executionInterval={id:'interval',name:'QA Interval',k:'int',sys:'hiit',slots:[{rest:30},{rest:30}]};
const executionGroup={id:'group',name:'QA First',k:'str',sys:'ss',g:'A',weight:5,slots:[{rest:15,grouped:true,groupIsLast:false}]};
const executionWod={id:'wod',name:'QA WOD',k:'wod',sys:'wft'};
const executionForeign={id:'foreign',name:'Foreign',k:'str',sys:'st',slots:[{}]};
const executionBad={id:'__proto__',name:'Bad',k:'str',sys:'st',slots:[{}]};
const executionStudent={plan:{weeks:[[{ex:[executionStrength,executionWarm,executionInterval,executionGroup,executionWod,executionBad]},{ex:[executionForeign]}]]},logs:{'0-0':{energyTracking:{enabled:false}},'0-1':{energyTracking:{enabled:true}}}};
const executionDB={role:'student'},executionUI={screen:null,sTab:'train',w:0,d:0,find:'',energyRestEdit:null};
const executionInput={value:'12'};
const executionCtx=vm.createContext({DB:executionDB,UI:executionUI,S:()=>executionStudent,kindOf:e=>e.k,num:x=>Number(x)||0,effW:()=>0,energySlotsOf:e=>e.slots,plannedRestAverage:x=>x.length>1?x[0].rest:null,sugg:e=>e===executionStrength?{w:10}:null,libDesc:()=>'', $:()=>executionInput,A:Object.fromEntries(['setEnergyEnabled','setEnergyDuration','setEnergyRestOverride','setEnergyRestAverage','setEnergySegmentRole','confirmPlannedRest','setEnergyRecoveryType','toggleEnergyRestEdit','find','fx','doFind','hint'].map(k=>[k,(...a)=>executionCalls.push([k,...a])])),executionRoot},{codeGeneration:{strings:false,wasm:false}});
vm.runInContext(template.split('// Explicit athlete energy, trial-weight and exercise-help commands.')[1].split('/* ================= init ================= */')[0],executionCtx);
vm.runInContext('gfInstallExecutionBindings(executionRoot);gfInstallExecutionBindings(executionRoot)',executionCtx);
assert.equal(executionEvents.change.length,1);assert.equal(executionEvents.click.length,1);
function executionSend(type,action,id,extra={},props={}){
 const el={dataset:{gfExecution:action,gfSession:'0-0',gfId:id,...extra},...props};el.closest=()=>el;
 for(const f of executionEvents[type])f({type,target:el});
}
const strengthId=executionStrength.id;
executionSend('change','duration',strengthId,{gfI:'0'},{value:'35'});assert.equal(executionCalls.length,0);
executionSend('change','energy-enable',undefined,{}, {type:'radio',checked:true,value:'enabled'});assert.deepEqual(executionCalls.pop(),['setEnergyEnabled',true]);
executionSend('change','energy-enable',undefined,{}, {type:'radio',checked:false,value:'disabled'});
executionSend('change','energy-enable',undefined,{}, {type:'text',checked:true,value:'enabled'});
executionSend('change','energy-enable',undefined,{}, {type:'radio',checked:true,value:'unknown'});
assert.equal(executionCalls.length,0);
executionStudent.logs['0-0'].energyTracking.enabled=true;
executionSend('change','duration',strengthId,{gfI:'1'},{value:'00:35'});assert.deepEqual(executionCalls.pop(),['setEnergyDuration',strengthId,1,'00:35']);
executionSend('change','duration','wod',{gfI:'0'},{value:'600'});assert.deepEqual(executionCalls.pop(),['setEnergyDuration','wod',0,'600']);
for(const i of ['-1','2','01','1e0','__proto__'])executionSend('change','duration',strengthId,{gfI:i},{value:'35'});
executionSend('change','duration','wod',{gfI:'1'},{value:'35'});
executionSend('change','duration','foreign',{gfI:'0'},{value:'35'});
executionSend('change','duration','__proto__',{gfI:'0'},{value:'35'});
executionSend('change','duration',strengthId,{gfI:'0',gfSession:'0-1'},{value:'35'});
executionSend('change','duration',strengthId,{gfI:'0'},{value:'35',detached:true});
assert.equal(executionCalls.length,0);
executionSend('change','rest-average',strengthId,{}, {value:'01:30'});assert.deepEqual(executionCalls.pop(),['setEnergyRestAverage',strengthId,'01:30']);
executionSend('click','rest-confirm',strengthId);assert.deepEqual(executionCalls.pop(),['confirmPlannedRest',strengthId]);
executionSend('click','rest-toggle',strengthId);assert.deepEqual(executionCalls.pop(),['toggleEnergyRestEdit',strengthId]);
executionSend('change','rest-override',strengthId,{gfI:'0'},{value:'45'});assert.equal(executionCalls.length,0);
executionUI.energyRestEdit=strengthId;
executionSend('change','rest-override',strengthId,{gfI:'0'},{value:'45'});assert.deepEqual(executionCalls.pop(),['setEnergyRestOverride',strengthId,0,'45']);
executionSend('change','rest-override',strengthId,{gfI:'1'},{value:'45'});assert.equal(executionCalls.length,0);
executionUI.energyRestEdit='group';
executionSend('change','rest-override','group',{gfI:'0'},{value:'15'});assert.deepEqual(executionCalls.pop(),['setEnergyRestOverride','group',0,'15']);
executionSend('change','recovery-type','interval',{}, {value:'active_recovery'});assert.deepEqual(executionCalls.pop(),['setEnergyRecoveryType','interval','active_recovery']);
executionSend('change','segment-role','warm',{}, {value:'warmup'});assert.deepEqual(executionCalls.pop(),['setEnergySegmentRole','warm','warmup']);
executionSend('change','recovery-type',strengthId,{}, {value:'active_recovery'});
executionSend('change','segment-role',strengthId,{}, {value:'warmup'});
executionSend('change','segment-role','warm',{}, {value:'__proto__'});
executionSend('change','recovery-type','interval',{}, {value:'unknown'});
executionSend('click','rest-confirm','wod');assert.equal(executionCalls.length,0);
executionSend('click','hint',strengthId);assert.deepEqual(executionCalls.pop(),['hint',strengthId]);
executionSend('click','trial-open',strengthId);assert.deepEqual(executionCalls.pop(),['find',strengthId]);
executionSend('click','trial-save',strengthId);assert.equal(executionCalls.length,0);
executionUI.find=strengthId;
executionSend('click','trial-save',strengthId);assert.deepEqual(executionCalls.pop(),['doFind',strengthId]);
executionSend('click','trial-close',strengthId);assert.deepEqual(executionCalls.pop(),['find','']);
executionSend('click','trial-formula',strengthId);assert.deepEqual(executionCalls.pop(),['fx',strengthId]);
executionSend('click','trial-open','interval');executionSend('click','trial-open','group');executionSend('click','hint','warm');
executionUI.sTab='diet';executionSend('click','trial-open',strengthId);
executionUI.sTab='train';executionDB.role='coach';executionSend('change','duration',strengthId,{gfI:'0'},{value:'30'});
executionDB.role='student';executionUI.d=1;executionSend('change','duration',strengthId,{gfI:'0'},{value:'30'});
assert.equal(executionCalls.length,0);
console.log('PASS: athlete execution energy, rest, trial and hint callbacks; invalid sessions, IDs, slot indexes, roles and hidden commands rejected');

// Integrated athlete read-only schematic: scoped trigger and trusted iframe scripts.
const schematicSource=fs.readFileSync(path.join(root,'exercise-intelligence/athlete-schematic-preview.js'),'utf8');
assert.doesNotMatch(schematicSource,/\s+on(?:click|input|change)\s*=\s*["']/i);
const schematicEvents={},schematicNodes=[],schematicCalls=[];
const schematicApp={addEventListener(type,f){schematicEvents[type]=f},contains:el=>!el.detached};
const schematicExercise={name:'Known',m:'Chest',s:'Triceps',k:'str'};
const schematicDay={ex:[schematicExercise,{name:'WOD',k:'wod'}]};
const schematicDB={role:'student'},schematicUI={screen:null,sTab:'train',w:0,d:0};
const schematicDoc={
 currentScript:{nonce:'QA-valid_nonce123'},
 getElementById:()=>schematicApp,
 createElement(tag){const node={tag,children:[],setAttribute(k,v){this[k]=v},append(...els){this.children.push(...els)},addEventListener(){},showModal(){},close(){},remove(){}};schematicNodes.push(node);return node},
 body:{append(){}}
};
const schematicCtx=vm.createContext({BUILD:'student',DB:schematicDB,UI:schematicUI,S:()=>({plan:{weeks:[[schematicDay,schematicDay]]}}),A:{},kindOf:e=>e.k,render:()=>{},document:schematicDoc,window:{addEventListener(){}},GF_ATHLETE_PREVIEW_RECORDS:[{id:'confirmed',name:'Known',m:'Chest',s:'Triceps'}],GF_ATHLETE_PREVIEW_HTML:'<script data-gf-athlete-code>/* trusted */</script><script data-gf-athlete-code>/* trusted second */</script>'},{codeGeneration:{strings:false,wasm:false}});
vm.runInContext(schematicSource,schematicCtx);
const trigger=schematicCtx.GrowFitAthleteSchematicTrigger(schematicExercise);
assert.match(trigger,/data-gf-schematic-index="0"/);
assert.match(trigger,/data-gf-schematic-session="0-0"/);
assert.equal(schematicCtx.GrowFitAthleteSchematicTrigger(schematicDay.ex[1]),'');
function schematicClick(raw,session='0-0',props={}){
 const el={dataset:{gfSchematicIndex:raw,gfSchematicSession:session},...props};el.closest=()=>el;schematicEvents.click({target:el});
}
schematicClick('0');
const frame=schematicNodes.find(x=>x.tag==='iframe');
assert.equal(frame.sandbox,'allow-scripts');
assert.equal((frame.srcdoc.match(/nonce="QA-valid_nonce123"/g)||[]).length,2);
assert.doesNotMatch(frame.srcdoc,/data-gf-athlete-code/);
schematicCtx.A.athleteSchematicPreview=i=>schematicCalls.push(i);
for(const i of ['-1','01','1e0','1','2','9007199254740992','__proto__'])schematicClick(i);
schematicClick('0','0-1');schematicClick('0','0-0',{detached:true});
schematicUI.screen='settings';schematicClick('0');
schematicUI.screen=null;schematicUI.d=1;schematicClick('0');
schematicUI.d=0;schematicDB.role='coach';schematicClick('0');
assert.equal(schematicCalls.length,0);
schematicDB.role='student';schematicClick('0');assert.deepEqual(schematicCalls,[0]);
console.log('PASS: integrated athlete schematic trigger rejects stale sessions, malformed/wod indexes and other roles; trusted iframe scripts reuse only server nonce');
