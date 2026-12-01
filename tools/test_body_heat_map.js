global.window = global;
require('../source/dist/gf-body-heat-assets.js');
require('../source/dist/gf-body-heat-data.js');
require('../source/dist/gf-body-heat-map.js');
const assert = require('node:assert/strict');
const data = global.GROWFIT_BODY_HEAT_DATA;
const map = global.GrowFitBodyHeatMap;
assert.equal(Object.keys(data.byId).length, 315, '315 exercise IDs are available');
assert.equal(Object.keys(data.regionViews).length, 116, 'all schematic regions are available');

const bench = Object.values(data.byId).find(x => x.nameFa === 'پرس سینه هالتر');
assert.ok(bench, 'bench press catalog record exists');
const day = { ex: [{ id: 'bench-1', name: 'پرس سینه هالتر', m: 'سینه', sets: 4, k: 'str' }] };
const planned = map.calculate(day, null, {
  nSets: e => Number(e.sets),
  doneSetCount: () => 0,
  isMuscleKind: e => ['str','bw','plyo','time'].includes(e.k)
});
assert.equal(planned.mode, 'plan');
assert.equal(planned.hasMuscle, true);
assert.ok(planned.regionScores['front-pectoralis-major-r'] > 0, 'chest region is highlighted');
assert.ok(planned.regionScores['front-triceps-edge-r'] > 0 || planned.regionScores['back-triceps-lateral-r'] > 0, 'secondary/stabilizer arm region is represented');

const custom = map.calculate({ex:[{id:'custom',name:'حرکت اختصاصی من',m:'پشت',sets:5,k:'str'}]}, null, {
  nSets: e => Number(e.sets), doneSetCount: () => 0, isMuscleKind: () => true
});
assert.equal(custom.hasMuscle, false, 'custom movement is not guessed from legacy muscle labels');

const lat = Object.values(data.byId).find(x => x.nameFa === 'لت پول‌داون');
assert.ok(lat);
const latNoVariant = map.calculate({ex:[{id:'lat',name:'لت پول‌داون',m:'پشت',sets:3,k:'str'}]}, null, {
  nSets: e => Number(e.sets), doneSetCount: () => 0, isMuscleKind: () => true
});
assert.equal(latNoVariant.hasMuscle, false, 'unselected variant-specific relations stay uncoloured');
const latVariantId = lat.relations.find(r => r.variantScope === 'specific_variant')?.variantId;
assert.ok(latVariantId);
const latVariant = map.calculate({ex:[{id:'lat',name:'لت پول‌داون',m:'پشت',sets:3,k:'str',variantId:latVariantId}]}, null, {
  nSets: e => Number(e.sets), doneSetCount: () => 0, isMuscleKind: () => true
});
assert.equal(latVariant.hasMuscle, true, 'an explicitly selected variant uses its own relations');

const duplicatePush = map.calculate({ex:[{id:'push',name:'شنا',m:'سینه',sets:3,k:'bw'}]}, null, {
  nSets: e => Number(e.sets), doneSetCount: () => 0, isMuscleKind: () => true
});
assert.equal(duplicatePush.hasMuscle, true, 'duplicate exercise name is disambiguated using the saved legacy category');

const completed = map.calculate(day, {sets:{'bench-1':[{d:true},{d:true},{d:false},{d:false}]}}, {
  nSets: e => Number(e.sets),
  doneSetCount: (e, arr) => arr.filter(x => x && x.d).length,
  isMuscleKind: e => ['str','bw','plyo','time'].includes(e.k)
});
assert.equal(completed.mode, 'done');
assert.ok(completed.rawRegionLoads['front-pectoralis-major-r'] < planned.rawRegionLoads['front-pectoralis-major-r'], 'completed view uses completed sets only');

const html = map.render(planned.regionScores);
assert.ok(html.includes('نمای جلو') && html.includes('نمای پشت'));
assert.ok(html.includes('data-body-heat-regions'));
assert.ok(html.includes('front-pectoralis-major-r'));
console.log('PASS: body heat map tests (8 assertions groups)');
