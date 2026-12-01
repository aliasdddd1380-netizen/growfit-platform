const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
const path = require('node:path');
const read = rel => fs.readFileSync(path.join(__dirname,'..',rel),'utf8');
global.window = global;
vm.runInThisContext(read('source/dev/exercise-intelligence/prototype-assets-data.js'));
vm.runInThisContext(read('source/dev/exercise-intelligence/mvp-data.js'));
require(path.join(__dirname,'../source/src/exercise-intelligence/muscle-map-core.js'));
require(path.join(__dirname,'../source/src/exercise-intelligence/schematic-engine.js'));
const data = global.GROWFIT_MVP_DATA;
const assets = global.MUSCLE_MAP_ASSETS;
const engine = global.GrowFitSchematicEngine.create({...data,mapData:assets.data,mode:'internal_draft_preview'});
assert.equal(engine.stats.exercises,315);
assert.ok(engine.stats.withPreview>0);
const eligible = data.registry.groups.find(group=>group.relationEligible);
assert.ok(eligible);
const results = engine.search({groups:[{key:eligible.mapGroupKey,role:'primary'}],match:'any',anyRole:true});
assert.ok(results.length>0, 'a selectable muscle group returns exercises');
const mapKeyToId = new Map(data.registry.groups.map(group=>[group.mapGroupKey,group.id]));
const selectedMuscleId = mapKeyToId.get(eligible.mapGroupKey);
assert.equal(selectedMuscleId,eligible.id,'picker mapGroupKey resolves to the stable relation muscleId');
for (const item of results.slice(0,10)) {
  const detail=engine.detail(item.exerciseId);
  assert.equal(detail.exercise.exerciseId,item.exerciseId);
  assert.ok(detail.rows.some(row=>row.relationshipType==='activation' && row.muscleId===selectedMuscleId));
}
console.log(`PASS: engine loaded ${engine.stats.exercises} records; ${results.length} results for ${eligible.name.fa}; picker keys resolve to stable muscle IDs`);
