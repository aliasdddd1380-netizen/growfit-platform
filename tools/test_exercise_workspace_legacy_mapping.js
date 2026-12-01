const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const read = rel => fs.readFileSync(path.join(__dirname,'..',rel),'utf8');
const base = read('source/src/base-coach.html');
const train = read('source/src/train-x.js');
const match = base.match(/const LIB=(\[.*?\]);\s*const ANOM=/s);
assert.ok(match, 'base coach LIB array exists');
const LIB = vm.runInNewContext(match[1]);
const pushes = [
  ...base.matchAll(/LIB\.push\(([\s\S]*?)\);/g),
  ...train.matchAll(/LIB\.push\(([\s\S]*?)\);/g)
];
assert.ok(pushes.length>=3, 'base and training extension LIB records exist');
for (const push of pushes) vm.runInNewContext(`LIB.push(${push[1]});`, {LIB});
const catalog = JSON.parse(read('source/src/exercise-intelligence/exercise-catalog.v1.json'));
assert.equal(catalog.records.length,315);
let mismatches=[];
for (const record of catalog.records) {
  const i=record.legacy.legacyIndex;
  const item=LIB[i];
  if (!item ||
      item[0] !== record.names.fa ||
      String(item[1]||'') !== String(record.legacy.legacyPrimaryCategory||'') ||
      String(item[2]||'') !== String(record.legacy.legacySecondaryCategory||'') ||
      String(item[3]||'b') !== String(record.legacy.effectiveLibraryTag||record.legacy.legacyLibraryTag||'b')) {
    mismatches.push({id:record.exerciseId,index:i,name:record.names.fa,lib:item});
  }
}
assert.equal(mismatches.length,0,JSON.stringify(mismatches.slice(0,5),null,2));
console.log(`PASS: all ${catalog.records.length} stable exercise IDs resolve to their exact legacy LIB entry by audited source index and metadata`);
