const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.join(__dirname,'..');
const read = rel => fs.readFileSync(path.join(root,rel),'utf8');
const coach = read('source/dist/coach.html');
const student = read('source/dist/student.html');
const app = read('backend/app.py');
const planStart = coach.indexOf('function planTab0(');
const planEnd = coach.indexOf('function withBlk(',planStart);
const planTab = coach.slice(planStart,planEnd);

assert.ok(planStart>=0 && planEnd>planStart,'coach plan tab function is present');
assert.equal((planTab.match(/id="gf-exercise-workspace-root"/g)||[]).length,1,'coach plan tab has one integrated picker mount');
assert.ok(planTab.indexOf('gf-exercise-workspace-root') < planTab.indexOf("${day.ex.map((e,i)=>exCard(e,i))"),'picker appears before normal exercise settings cards');
assert.ok(!planTab.includes('A.addEx()'),'old separate add-exercise card is removed from plan tab');
assert.ok(!planTab.includes('<h3>افزودن حرکت</h3>'),'old add-exercise panel is removed from plan tab');
assert.ok(coach.includes('gf-exercise-workspace.js'),'coach loads the integrated picker controller');
assert.ok(coach.includes('gf-exercise-workspace.css'),'coach loads the integrated picker styles');
assert.ok(coach.includes('gf-exercise-workspace-rules.js'),'coach loads the training-system rules');
assert.ok(coach.includes('gf-body-heat-map.js'),'bottom body heat map remains integrated');
assert.ok(!coach.includes('A.schematicPreview'),'old separate coach schematic dialog is not injected');
assert.ok(!coach.includes('GF_COACH_PREVIEW_HTML'),'old iframe page is not embedded in coach');
assert.ok(!coach.includes('gf-coach-schematic-trigger'),'old separate-page button is removed');
assert.ok(student.includes('gf-body-heat-map.js'),'athlete body heat map remains');
assert.ok(!student.includes('gf-exercise-workspace.js'),'interactive coach picker is not loaded in athlete page');
assert.ok(!student.includes('gf-exercise-workspace.css'),'coach picker styles are not loaded in athlete page');
assert.ok(!student.includes('gf-exercise-workspace-rules.js'),'coach picker rules are not loaded in athlete page');
for (const asset of [
  'gf-exercise-workspace.js','gf-exercise-workspace.css','gf-exercise-workspace-rules.js',
  'gf-schematic-map-assets.js','gf-schematic-map-data.js','gf-schematic-map-core.js',
  'gf-schematic-map-picker.js','gf-schematic-engine.js'
]) {
  assert.ok(app.includes(asset),`${asset} is allowed by the local static server`);
  assert.ok(fs.existsSync(path.join(root,'source/dist',asset)),`${asset} was built`);
}
assert.ok(coach.includes('استراحت پس از گروه (ث)'),'round rest label is explicit');
assert.ok(coach.includes("f==='ir'&&pos===mem.length"),'between-movement rest is hidden on the final group member');
console.log('PASS: coach-only in-tab workspace build, old dialog removal, athlete isolation, lazy assets and group rest placement');
