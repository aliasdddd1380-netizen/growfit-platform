global.window = global;
require('../source/dist/gf-body-heat-assets.js');
require('../source/dist/gf-body-heat-data.js');
require('../source/dist/gf-body-heat-map.js');
const vm = require('node:vm');
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');

const context = {
  GrowFitBodyHeatMap: global.GrowFitBodyHeatMap,
  bodyFig: (...args) => '',
  MUSK: ['str','bw','plyo','time'],
  kindOf: e => e.k || 'str',
  nSets: e => Math.max(1, Number(e.sets) || 1),
  doneSetCount: (e, arr) => (arr || []).filter(x => x && x.d).length,
  esc: s => String(s ?? ''),
  fa: s => String(s ?? ''),
  UI: {aw:0,ad:0},
  go: () => {}
};
context.globalThis = context;
vm.runInNewContext(fs.readFileSync(path.join(__dirname,'../source/src/heat.js'),'utf8'), context, {filename:'heat.js'});

const plan = {
  days: ['دوشنبه'],
  weeks: [[{ex:[
    {id:'bench-1',name:'پرس سینه هالتر',m:'سینه',sets:4,k:'str',sys:'ss',g:'A'},
    {id:'squat-1',name:'اسکوات هالتر',m:'چهارسر',sets:3,k:'str',sys:'ss',g:'A'}
  ]}]]
};
const html = context.heatCard(plan, {}, 0, 0, 'نقشه تمرکز عضلات');
assert.ok(html.includes('gf-body-heat-map'), 'existing heat card uses the new schematic body');
assert.equal((html.match(/<svg/g)||[]).length, 2, 'front and back schematic bodies are rendered');
assert.ok(html.includes('data-body-heat-regions'), 'load overlays are included');
assert.ok(html.includes('front-pectoralis-major-r'), 'the first superset exercise contributes its own target muscle');
assert.ok(html.includes('front-vastus-lateralis-r'), 'the second superset exercise contributes its different target muscle');
assert.ok(html.includes('حجم مؤثر ست‌ها'), 'set-volume explanation is included');
assert.ok(!html.includes('class="mrow"'), 'legacy muscle bar rows are removed from the schematic-only card');
assert.ok(!html.includes('bodyFig('), 'legacy hand-drawn body is not used in the new card');
console.log('PASS: heatCard renders only the supplied front/back schematic body and set-volume gradient');
