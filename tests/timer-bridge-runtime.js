const fs=require('fs'),vm=require('vm'),assert=require('assert'),path=require('path');
const code=fs.readFileSync(path.join(__dirname,'../tools/growfit-exercise-timer-v9.js'),'utf8');
const tests=[];function test(name,fn){try{assert.ok(fn(),name);tests.push({name,status:'PASS'});}catch(e){tests.push({name,status:'FAIL',error:String(e.message||e)});}}
const exercises=[
 {id:'sq',name:'اسکوات',k:'str',sys:'st',sets:2,rest:30,energyMode:'strength'},
 {id:'burpee',name:'برپی',k:'str',sys:'st',sets:1,rest:20,energyMode:'cardio'}
];
const day={ex:exercises};
const log={sets:{},energyTracking:{schemaVersion:1,enabled:true,exercises:{}}};
const student={plan:{weeks:[[day]],days:['روز اول']},logs:{'0-0':log}};
const DB={role:'student'};
const UI={w:0,d:0,sTab:'train'};
const app={querySelectorAll:()=>[],querySelector:()=>null,appendChild(){},style:{}};
const document={head:{appendChild(){}},body:{appendChild(){}},getElementById:()=>app,querySelectorAll:()=>[],createElement:()=>({style:{},classList:{add(){}},appendChild(){},addEventListener(){},setAttribute(){}})};
const ctx={window:null,document,DB,UI,console,Date,Math,Number,String,Array,Object,Set,Map,JSON,Promise,
 MutationObserver:class{observe(){}},setInterval:()=>1,clearInterval(){},A:{finish(){ctx.finished=true;return true;}},finished:false,
 S:()=>student,lg:()=>log,slot:(L,id,i)=>{L.sets[id]=L.sets[id]||[];return L.sets[id][i]=L.sets[id][i]||{w:'',r:'',d:false};},
 kindOf:e=>e.k||'str',effW:()=>0,slotsOf:e=>Array.from({length:e.id==='sq'?2:1},(_,i)=>({w:40,r:10,rest:30,set:i+1})),
 save(){},render(){},toast(){},stopTimer(){},startTimer(){},confirm:()=>true
};
ctx.window=ctx;ctx.addEventListener=()=>{};ctx.setInterval=()=>1;ctx.document=document;
vm.createContext(ctx);vm.runInContext(code,ctx);
test('timer API is installed on the GrowFit action object',()=>typeof ctx.A.gfStartSet==='function'&&typeof ctx.A.gfEndSet==='function'&&typeof ctx.A.gfManualSet==='function');
test('start set records stopwatch start and execution snapshot',()=>{ctx.A.gfStartSet('sq',0);const x=log.sets.sq[0];return x.startedAt>0&&x.timerSource==='stopwatch'&&x.executionModeSnapshot==='strength';});
test('second concurrent set is rejected',()=>{ctx.A.gfStartSet('burpee',0);return !log.sets.burpee?.[0]?.startedAt;});
test('end set writes measured energyTiming in engine schema',()=>{ctx.A.gfEndSet('sq',0);const x=log.sets.sq[0];return x.d===true&&x.durationSec>=1&&x.energyTiming?.durationSeconds===x.durationSec&&x.energyTiming.sourceType==='measured'&&x.energyTiming.recordingMethod==='app_stopwatch';});
test('starting next set closes previous rest into measured restOverrides',()=>{ctx.A.gfStartSet('sq',1);const x=log.energyTracking.exercises.sq.restOverrides['0'];return !!x&&x.durationSeconds>=0&&x.sourceType==='measured'&&x.recordingMethod==='app_stopwatch';});
test('manual timing writes estimated energyTiming and does not claim measurement',()=>{ctx.A.gfManualSet('burpee',0,'65');const x=log.sets.burpee[0];return x.d===true&&x.durationSec===65&&x.energyTiming?.durationSeconds===65&&x.energyTiming.sourceType==='estimated'&&x.energyTiming.recordingMethod==='user_estimated';});
console.log(JSON.stringify({total:tests.length,passed:tests.filter(x=>x.status==='PASS').length,failed:tests.filter(x=>x.status==='FAIL').length,tests},null,2));
process.exit(tests.some(x=>x.status==='FAIL')?1:0);
