const assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const read=p=>fs.readFileSync(path.join(__dirname,'../source/src/exercise-intelligence/',p),'utf8');
const source=read('exercise-workspace.js');
const code=source.replace('  installPlanGuards();','  global.testHooks={currentState,startGroup,addSelected,finishGroup,cancelGroup,manualAdd}; return;');
let ex=[],seq=0,saves=0;
const SYS={st:{g:0},ss:{g:2},ts:{g:3},gs:{g:4},cst:{g:0,k:'card'},wft:{g:0,k:'wod'}};
const UI={};
const ctx={client:{id:'c'},plan:{id:'p'},week:0,dayIndex:0,sportKey:'body',sport:{sys:['st','ss','ts','gs']}};
const sandbox={SYS,UI,MUSK:['str'],LETTERS:['A','B','C','D','E','F'],curEx:()=>ex,newEx:(sys,g)=>({id:String(++seq),sys,g,name:''}),save:()=>saves++,render:()=>{},toast:()=>{},console};
vm.createContext(sandbox);
vm.runInContext(read('exercise-workspace-rules.js'),sandbox);
vm.runInContext(code,sandbox);
const T=sandbox.testHooks;
let state=T.currentState(ctx).state;
for(const [system,count] of [['ss',2],['ts',3],['gs',4],['gs',6],['gs',8]]){
 ex=[];state.system=system;T.startGroup(state,system,false,false);
 assert.equal(ex.length,0);const min=SYS[system].g;
 for(let i=0;i<count;i++)state.pending.items.push({id:String(++seq),sys:system,name:'move '+i});
 T.finishGroup(state);assert.equal(ex.length,count);assert.ok(ex.every(e=>e.g==='A'&&e.sys===system));assert.equal(state.pending,null);
 T.startGroup(state,system,false,false);state.pending.items.push({name:'incomplete',sys:system});T.finishGroup(state);assert.equal(ex.length,count);T.cancelGroup(state);assert.equal(ex.length,count);
}
// Nine movements must be rejected without committing or saving a partial group.
ex=[];state.system='gs';T.startGroup(state,'gs',false,false);
for(let i=0;i<9;i++)state.pending.items.push({id:String(++seq),sys:'gs',name:'move '+i});
const savedBefore=saves;T.finishGroup(state);
assert.equal(ex.length,0);assert.equal(saves,savedBefore);assert.equal(state.pending.items.length,9);
T.cancelGroup(state);assert.equal(state.pending,null);
const changed={...ctx,sportKey:'cardio',sport:{sys:['cst','wft']}};
const next=T.currentState(changed);
assert.deepEqual(Array.from(next.supported),['cst','wft']);
assert.equal(next.state.system,'cst');assert.equal(next.state.pending,null);
T.manualAdd(next.state);assert.equal(ex.at(-1).sys,'cst');
console.log('PASS: group draft commits, cancel, 2/3/4/6/8 members, reject 9, day-sport synchronization and non-muscle form');
