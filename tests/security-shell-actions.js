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
