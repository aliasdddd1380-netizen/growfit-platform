const assert = require('node:assert/strict');
const path = require('node:path');
global.window = global;
require(path.join(__dirname,'../source/src/exercise-intelligence/exercise-workspace-rules.js'));
const R = global.GrowFitExerciseWorkspaceRules;
const systems = {
  st:{k:'str'}, ss:{k:'str',g:2}, ts:{k:'str',g:3}, gs:{k:'str',g:4},
  pe:{k:'str',g:2}, po:{k:'str',g:2}, cir:{k:'str',g:5},
  bss:{k:'bw',g:2}, bcir:{k:'bw',g:5},
  hiit:{k:'int'}, wft:{k:'wod'}, fspd:{k:'dist'}, fssg:{k:'game'}
};
const kinds = ['str','bw','plyo','time'];
for (const key of ['ss','ts','gs','pe','po','cir','bss','bcir']) {
  assert.ok(R.policyFor(key), `${key} has a group policy`);
  assert.equal(R.policyFor(key).minMembers, systems[key].g, `${key} group size matches legacy SYS.g`);
  assert.equal(R.isMuscleSystem(key, systems, kinds), true);
}
assert.equal(R.policyFor('ss').targetMode, 'independent');
assert.equal(R.policyFor('bss').targetMode, 'independent');
assert.equal(R.policyFor('cir').targetMode, 'independent');
assert.equal(R.policyFor('bcir').targetMode, 'independent');
assert.equal(R.policyFor('ts').targetMode, 'locked');
assert.equal(R.policyFor('gs').targetMode, 'locked-single');
assert.equal(R.requiresSingleTarget('gs'), true);
for (const key of ['pe','po']) {
  assert.equal(R.policyFor(key).targetMode, 'locked-single');
  assert.equal(R.requiresSingleTarget(key), true);
}
assert.equal(R.policyFor('pe').order, 'isolation_then_compound');
assert.equal(R.policyFor('po').order, 'compound_then_isolation');
assert.equal(R.isMuscleSystem('st', systems, kinds), true);
for (const key of ['hiit','wft','fspd','fssg']) assert.equal(R.isMuscleSystem(key, systems, kinds), false);
assert.equal(R.policyFor('st'), null);
assert.equal(R.targetSelectionError('ss',['Chest'],['Back'],1),'');
assert.equal(R.targetSelectionError('ts',['Chest'],['Chest'],1),'');
assert.ok(R.targetSelectionError('ts',['Back'],['Chest'],1).includes('همان عضله'));
assert.ok(R.targetSelectionError('pe',['Chest','Back'],[],0).includes('یک عضله'));
assert.equal(R.targetSelectionError('pe',['Chest'],['Chest'],1),'');
assert.ok(R.targetSelectionError('po',['Back'],['Chest'],1).includes('همان عضله'));
assert.ok(R.targetSelectionError('gs',['Chest','Back'],[],0).includes('یک عضله'));
console.log('PASS: 8 training-system group policies, target rules, order hints, and muscle-system filtering');
