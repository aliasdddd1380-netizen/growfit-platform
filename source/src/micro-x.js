/* micro-x.js — micronutrients per meal + water tracker. UNKNOWN IS NOT ZERO. Offline: data in micro-data.js */
function microFmt(v){return fa(v>=100?Math.round(v):Math.round(v*10)/10)}
function microOk(o){return !!(o&&o.bid!=null&&MIC_S[o.bid]!=null&&Math.abs(num(o.kcal)-MIC_K[o.bid])<=3)}
function microGrp(g,cell){return MIC_N.map((n,i)=>[n,i]).filter(x=>x[0][3]===g).map(x=>`<div class="mi"><span>${x[0][1]}</span>${cell(x[0],x[1])}</div>`).join('')}
function microMealBody(b){
 const V=MIC_V[b],Ap=MIC_A[b];
 const cell=(n,i)=>{const v=V[i],a=Ap?Ap[i]:null;
  if(v!=null)return `<b>${microFmt(v)}</b><small>${n[2]}</small>`;
  if(a!=null)return `<b>≈${microFmt(a)}</b><small>${n[2]}</small><i class="apx">تقریبی</i>`;
  return '<em>نامشخص</em>'};
 return `<div class="mg"><h5>مینرال‌ها</h5>${microGrp('m',cell)}<h5>ویتامین‌ها</h5>${microGrp('v',cell)}<h5>سایر</h5>${microGrp('o',cell)}</div>${microFoods(b)}<div class="mg"><p class="mut sm">مقدار کل وعده بر پایهٔ داده USDA. «نامشخص» یعنی داده نداریم، نه اینکه صفر باشد. اطلاعات آموزشی است و توصیهٔ پزشکی نیست.</p></div>`}
function microOpt(o){
 if(!microOk(o))return '';
 const st=MIC_S[o.bid];
 const tag=st===0?'<span class="chip ok">داده کامل</span>':st===1?'<span class="chip">داده ناقص</span>':'<span class="chip">فقط تقریبی</span>';
 return `<details class="mic"><summary>ریزمغذی‌ها ${tag}</summary>${microMealBody(o.bid)}</details>`}
function microTotalsCard(title,opts){
 const T=MIC_N.map((n,i)=>{let sum=0,k=0,u=0;opts.forEach(o=>{if(!microOk(o)){u++;return}const v=MIC_V[o.bid][i];if(v==null)u++;else{sum+=v;k++}});return{sum:sum,k:k,u:u}});
 const cell=(n,i)=>{const t=T[i];if(!t.k)return '<em>نامشخص</em>';
  if(t.u)return `<b>≥ ${microFmt(t.sum)}</b><small>${n[2]}</small><i class="apx">${fa(t.u)} وعده نامشخص</i>`;
  return `<b>${microFmt(t.sum)}</b><small>${n[2]}</small>`};
 return `<div class="card micc"><b>${title}</b><div class="mg"><h5>مینرال‌ها</h5>${microGrp('m',cell)}<h5>ویتامین‌ها</h5>${microGrp('v',cell)}<h5>سایر</h5>${microGrp('o',cell)}</div><p class="mut sm">جمع فقط از مقادیر شناخته‌شده است؛ «≥» یعنی حداقل، چون بعضی وعده‌ها داده ناقص دارند. مقادیر تقریبی در جمع‌ها نمی‌آیند.</p></div>`}
function microDayCard(){
 const s=S(),d=s.diet;if(!d||!d.meals||!d.meals.length)return '';
 const rec=s.dietLog[UI.date]||{m:{},o:{}},picks=[];
 d.meals.forEach((x,i)=>{if(rec.m&&rec.m[i])picks.push(x.opts[(rec.o&&rec.o[i])||0]||x.opts[0])});
 if(!picks.length)return '<div class="card micc"><b>ریزمغذی‌های امروز</b><p class="mut sm">با تیک‌زدن وعده‌های خورده‌شده، جمع مینرال و ویتامین اینجا نشان داده می‌شود.</p></div>'+microFoodTable();
 return microTotalsCard('ریزمغذی‌های امروز (وعده‌های تیک‌خورده)',picks)+microFoodTable()}
function microPlanCard(c){
 const d=c.diet;if(!d||!d.meals||!d.meals.length)return '';
 const picks=d.meals.map(x=>x.opts[0]).filter(Boolean);
 if(!picks.some(microOk))return '';
 return '<details class="mic planmic"><summary>جمع ریزمغذی‌های برنامه (اولین گزینهٔ هر وعده)</summary>'+microTotalsCard('جمع برنامه',picks)+'</details>'}
/* ---- per-food minerals/vitamins (per 100 g) + per-ingredient breakdown ---- */
function microFoodCell(fi,i,g){
 const n=MIC_N[i],v=MIC_F[fi][i],a=MIC_FA[fi]?MIC_FA[fi][i]:null,k=g/100;
 if(v!=null)return `<b>${microFmt(v*k)}</b><small>${n[2]}</small>`;
 if(a!=null)return `<b>≈${microFmt(a*k)}</b><small>${n[2]}</small><i class="apx">تقریبی</i>`;
 return '<em>نامشخص</em>'}
function microFoodBody(fi,g){
 const note=MIC_FN[fi]?`<p class="mut sm">مقادیر تقریبی (جایگزین مرجع): ${esc(MIC_FN[fi])}</p>`:'';
 const cell=(n,i)=>microFoodCell(fi,i,g);
 return `<div class="mg"><h5>مینرال‌ها</h5>${microGrp('m',cell)}<h5>ویتامین‌ها</h5>${microGrp('v',cell)}<h5>سایر</h5>${microGrp('o',cell)}${note}</div>`}
function microFoodTag(fi){
 const v=MIC_F[fi],kn=v.filter(x=>x!=null).length;
 return kn===v.length?'<span class="chip ok">کامل</span>':kn?'<span class="chip">ناقص</span>':(MIC_FA[fi]?'<span class="chip">فقط تقریبی</span>':'<span class="chip">نامشخص</span>')}
function microFoods(bid){/* per ingredient of one meal, scaled to its grams */
 return '<h5>به‌تفکیک غذاهای وعده</h5>'+MEALS[bid][2].map(x=>`<details class="mic sub"><summary>${esc(FOODS[x[0]][0])} (${fa(x[1])} گرم) ${microFoodTag(x[0])}</summary>${microFoodBody(x[0],x[1])}</details>`).join('')}
function microFilter(q){q=(q||'').trim();document.querySelectorAll('.mfood').forEach(e=>{e.style.display=!q||e.textContent.indexOf(q)>=0?'':'none'})}
function microFoodTable(){
 return '<details class="mic"><summary>جدول ریزمغذی همهٔ غذاها (به ازای ۱۰۰ گرم)</summary><div class="mg"><input class="inp" placeholder="جستجوی غذا…" data-gf-intake="micro-filter" aria-label="جستجوی غذا">'+FOODS.map((f,i)=>`<details class="mic sub mfood"><summary>${esc(f[0])} ${microFoodTag(i)}</summary>${microFoodBody(i,100)}</details>`).join('')+'<p class="mut sm">داده USDA FoodData Central؛ «نامشخص» یعنی مقدار ثبت نشده است، نه صفر.</p></div></details>'}
function microBank(bi){/* bank-sheet row: status chip + breakdown before adding */
 if(MIC_S[bi]==null)return '';
 const tag=MIC_S[bi]===0?'<span class="chip ok">ریزمغذی کامل</span>':MIC_S[bi]===1?'<span class="chip">ریزمغذی ناقص</span>':'<span class="chip">ریزمغذی تقریبی</span>';
 return `<details class="mic"><summary>ریزمغذی‌ها ${tag}</summary>${microMealBody(bi)}</details>`}
/* ---- water tracker (additive field S().water = {YYYY-MM-DD: glasses}; safe default {}) ---- */
const WATER_GOAL=8;
function waterCard(){
 const w=(S().water||{}),n=w[iso()]||0;
 const cups=Array.from({length:WATER_GOAL},(_,i)=>`<i class="${i<n?'on':''}"></i>`).join('');
 return `<section class="dcard d-water"><div class="dh"><h3>آب مصرفی</h3><span class="d-leg">هدف: ${fa(WATER_GOAL)} لیوان</span></div><div class="wcups">${cups}</div><div class="rowb" style="margin-top:12px"><span><b class="num" style="font-size:26px">${fa(n)}</b> <span class="mut sm">/ ${fa(WATER_GOAL)} لیوان امروز</span></span><span class="wbtn"><button class="btn sm" data-gf-intake="water-down" aria-label="کم کردن یک لیوان">−</button><button class="btn pri sm" data-gf-intake="water-up">+ یک لیوان</button></span></div></section>`}
A.waterAdd=d=>{const s=S();s.water=s.water||{};const k=iso();s.water[k]=Math.max(0,Math.min(20,(s.water[k]||0)+d));save();render()};
