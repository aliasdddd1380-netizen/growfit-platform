/* ===== diet systems (keto, vegan, ...) with food-bank filtering + manual fasting designer ===== */
const FT={
 red:[4,5,6],meat:[2,3,4,5,6,11],fish:[7,8,9,10,91,106],egg:[0,1],honey:[85],
 dairy:[12,14,15,16,17,18,19,20,21,22,23,24,95,110],
 gluten:[27,28,29,30,31,32,33,36,39,40,96],
 grain:[25,26,27,28,29,30,31,32,33,36,37,38,39,40,41,96,97],
 legume:[13,42,43,44,45,46,82,90,101,104,105],
 proc:[21,23,39,41,86]
};
const FTS={};Object.keys(FT).forEach(k=>{FTS[k]=new Set(FT[k])});
const mealFoods=x=>(MEALS[x.i]||[0,0,[]])[2].map(a=>a[0]);
const hasT=(x,ks)=>{const fs=mealFoods(x);return ks.some(k=>fs.some(f=>FTS[k].has(f)))};
const shr=x=>{const k=Math.max(1,x.k);return{c:x.c*4/k,p:x.p*4/k,f:x.f*9/k}};
const DSYS=[
 {k:'none',n:'بدون سیستم خاص',d:'همهٔ غذاهای بانک نمایش داده می‌شود.'},
 {k:'keto',n:'کتوژنیک (Keto)',d:'کربوهیدرات خیلی کم و چربی بالا؛ معمولاً حدود ۲۰ تا ۵۰ گرم کربو در روز. فیلتر: هر وعده حداکثر ۱۲ گرم کربو و حداقل ۵۰٪ انرژی از چربی.',m:[5,25,70],cap:50,w:'برای دیابت دارویی، بیماری کلیه یا کبد، بارداری و شیردهی فقط با نظر پزشک.',t:x=>x.c<=12&&shr(x).f>=.5},
 {k:'lowcarb',n:'کم‌کربوهیدرات',d:'کربو حدود ۱۰ تا ۳۰٪ انرژی. فیلتر: سهم کربو حداکثر ۳۰٪ و کمتر از ۴۰ گرم در وعده.',m:[25,30,45],t:x=>shr(x).c<=.3&&x.c<=40},
 {k:'highprot',n:'پروتئین بالا',d:'مناسب حجم‌سازی و کاهش چربی با حفظ عضله. فیلتر: حداقل ۳۰٪ انرژی از پروتئین.',m:[35,35,30],t:x=>shr(x).p>=.3},
 {k:'lowfat',n:'کم‌چرب',d:'فیلتر: حداکثر ۲۵٪ انرژی از چربی.',m:[55,20,25],t:x=>shr(x).f<=.25},
 {k:'highcarb',n:'پرکربوهیدرات (روز تمرین سنگین یا استقامتی)',d:'فیلتر: حداقل ۵۵٪ انرژی از کربوهیدرات.',m:[60,15,25],t:x=>shr(x).c>=.55},
 {k:'zone',n:'زون (۴۰ / ۳۰ / ۳۰)',d:'فیلتر: کربو ۳۰ تا ۵۰٪، پروتئین ۲۰ تا ۴۰٪ و چربی ۲۰ تا ۴۰٪ انرژی.',m:[40,30,30],t:x=>{const s=shr(x);return s.c>=.3&&s.c<=.5&&s.p>=.2&&s.p<=.4&&s.f>=.2&&s.f<=.4}},
 {k:'med',n:'مدیترانه‌ای (ساده‌شده)',d:'تأکید بر ماهی، حبوبات، سبزی، روغن زیتون و آجیل. فیلتر: بدون گوشت قرمز و فرآورده‌های فرآوری‌شده یا شیرین‌شده.',m:[45,18,37],t:x=>!hasT(x,['red','proc'])},
 {k:'vegetarian',n:'گیاه‌خواری (لاکتو-اوو)',d:'بدون گوشت و ماهی؛ تخم‌مرغ و لبنیات مجاز است.',t:x=>!hasT(x,['meat','fish'])},
 {k:'pescatarian',n:'پسکاتارین',d:'بدون گوشت قرمز و مرغ؛ ماهی و غذاهای دریایی مجاز است.',t:x=>!hasT(x,['meat'])},
 {k:'vegan',n:'وگان',d:'بدون هیچ فرآورده حیوانی (گوشت، ماهی، تخم‌مرغ، لبنیات، عسل).',w:'ویتامین B12 باید با مکمل یا غذای غنی‌شده تأمین شود؛ آهن، روی و امگا ۳ هم پیگیری شود.',t:x=>!hasT(x,['meat','fish','egg','dairy','honey'])},
 {k:'glutenfree',n:'بدون گلوتن',d:'بدون نان، ماکارونی، جو، جو دوسر، بلغور و گندم.',w:'برای بیماری سلیاک علاوه بر انتخاب غذا، آلودگی متقاطع هم باید رعایت شود.',t:x=>!hasT(x,['gluten'])},
 {k:'dairyfree',n:'بدون لبنیات',d:'بدون شیر، ماست، پنیر، دوغ، کره، خامه و پودر وی.',t:x=>!hasT(x,['dairy'])},
 {k:'paleo',n:'پالئو (ساده‌شده)',d:'بدون غلات، حبوبات و لبنیات.',t:x=>!hasT(x,['grain','legume','dairy'])}
];
const DSYSK={};DSYS.forEach(s=>{DSYSK[s.k]=s});
function sysTest(k,x){const s=DSYSK[k];return !s||!s.t||s.t(x)}
function sysOk(x,o){
 let d=null;try{d=C()&&C().diet}catch(e){}
 const k=d&&d.sys;if(!k||k==='none'||(o&&o.sysOff))return true;
 return sysTest(k,x);
}
function sysBar(o){
 let d=null;try{d=C()&&C().diet}catch(e){}
 const k=d&&d.sys;if(!k||k==='none')return '';
 const s=DSYSK[k];
 return `<div class="rowb" style="margin:6px 0"><span class="chip or">سیستم: ${esc(s.n)}</span><button class="btn sm" style="margin:0" data-gf-diet="mb-sys">${o.sysOff?'روشن کردن فیلتر سیستم':'خاموش کردن فیلتر سیستم'}</button></div>`;
}
A.mbSys=()=>{UI.mb.sysOff=!UI.mb.sysOff;UI.mb.n=30;render()};
function sysAudit(c){
 const k=c.diet&&c.diet.sys;if(!k||k==='none')return {bad:[],manual:0};
 const bad=[];let manual=0;
 (c.diet.meals||[]).forEach(m=>(m.opts||[]).forEach(o=>{
  if(typeof o.bid==='number'){const x=mealBank()[o.bid];if(x&&!sysTest(k,x))bad.push((m.name||'وعده')+': '+(o.name||''))}else manual++;
 }));
 return {bad,manual};
}
function dietSysCard(c){
 normDietObj(c.diet);
 const d=c.diet,k=d.sys||'none',s=DSYSK[k],m=metrics(c),t=dietTotals(d);
 let h=`<div class="card"><h3>سیستم رژیمی</h3><select data-gf-diet="dsys">${DSYS.map(x=>`<option value="${x.k}"${x.k===k?' selected':''}>${esc(x.n)}</option>`).join('')}</select><p class="mut sm" style="margin-top:8px">${esc(s.d)}</p>`;
 if(s.m){
  const kc=m?m.kcal:0;
  h+=`<div class="wrap" style="margin-top:6px"><span class="chip">کربو ${fa(s.m[0])}٪${kc?' ≈ '+fa(Math.round(kc*s.m[0]/400))+' g':''}</span><span class="chip">پروتئین ${fa(s.m[1])}٪${kc?' ≈ '+fa(Math.round(kc*s.m[1]/400))+' g':''}</span><span class="chip">چربی ${fa(s.m[2])}٪${kc?' ≈ '+fa(Math.round(kc*s.m[2]/900))+' g':''}</span></div>`;
  if(t.k>0){
   const cs=t.c*4/t.k*100,ps=t.p*4/t.k*100,fs=t.f*9/t.k*100,off=(a,b)=>Math.abs(a-b)>10;
   h+=`<p class="mut sm" style="margin-top:8px">سهم فعلی برنامه: کربو <b style="color:${off(cs,s.m[0])?'var(--amb)':'var(--ok)'}">${fa(Math.round(cs))}٪</b> · پروتئین <b style="color:${off(ps,s.m[1])?'var(--amb)':'var(--ok)'}">${fa(Math.round(ps))}٪</b> · چربی <b style="color:${off(fs,s.m[2])?'var(--amb)':'var(--ok)'}">${fa(Math.round(fs))}٪</b></p>`;
   if(s.cap&&t.c>s.cap)h+=`<p style="color:var(--amb);margin-top:6px;font-size:14px">⚠ جمع کربوی روزانه (${fa(Math.round(t.c))} g) از حد معمول این سیستم (${fa(s.cap)} g) بیشتر است.</p>`;
  }
 }
 if(s.w)h+=`<p class="mut sm" style="margin-top:8px">⚠ ${esc(s.w)}</p>`;
 if(k!=='none'){
  const a=sysAudit(c);
  if(a.bad.length)h+=`<div style="margin-top:8px;padding:8px 10px;border:1px solid var(--amb);border-radius:10px"><b style="color:var(--amb);font-size:14px">${fa(a.bad.length)} گزینه با این سیستم سازگار نیست:</b>${a.bad.slice(0,6).map(x=>`<p class="mut sm" style="margin:2px 0">${esc(x)}</p>`).join('')}</div>`;
  if(a.manual)h+=`<p class="mut sm" style="margin-top:6px">${fa(a.manual)} گزینهٔ دستی بررسی خودکار نمی‌شود.</p>`;
  h+='<p class="mut sm" style="margin-top:6px">در «بانک غذایی» فقط وعده‌های سازگار با این سیستم نشان داده می‌شود.</p>';
 }
 return h+'</div>';
}
A.dsys=k=>{const c=C();if(!Object.hasOwn(DSYSK,k))return;c.diet.sys=k;save();render()};

/* ---------- normalising what travels in the plan file ---------- */
var DSYS_READY=false; /* normDietObj() is also called early during load, before this module's consts exist */
function normDietX(d){
 if(!DSYS_READY||!d||typeof d!=='object')return;
 if(!Object.hasOwn(DSYSK,d.sys))d.sys='none';
 const f=d.fast;
 if(f&&typeof f==='object'){
  const ok=Array.isArray(f.days)&&f.days.length===7&&f.days.every(r=>Array.isArray(r)&&r.length===24);
  d.fast=ok?{on:f.on===true,proto:itStr(f.proto,24),days:f.days.map(r=>r.map(v=>v===0||v===2?v:1)),note:itStr(f.note,400)}:null;
 }else d.fast=null;
 (d.meals||[]).forEach(m=>{const n=parseInt(m.at,10);m.at=isNaN(n)?'':Math.max(0,Math.min(23,n))});
}

/* ---------- fasting designer ---------- */
const FDAY=['شنبه','یکشنبه','دوشنبه','سه‌شنبه','چهارشنبه','پنجشنبه','جمعه'];
const FST=[['0','روزه','فقط آب و مایعات بدون کالری'],['1','غذا','پنجرهٔ غذا خوردن'],['2','کم‌کالری','مثلاً حدود ۵۰۰ تا ۶۰۰ kcal در این بازه']];
const mkDays=fn=>{const a=Array.from({length:7},()=>Array(24).fill(0));fn(a);return a};
function rng(a,day,h0,h1,v){const n=(((h1-h0)%24)+24)%24||24;let d=day,h=h0%24;for(let i=0;i<n;i++){a[d%7][h]=v;h++;if(h===24){h=0;d++}}}
const FPRE=[
 {k:'16:8',n:'۱۶:۸',f:a=>{for(let d=0;d<7;d++)rng(a,d,12,20,1)}},
 {k:'14:10',n:'۱۴:۱۰',f:a=>{for(let d=0;d<7;d++)rng(a,d,9,19,1)}},
 {k:'18:6',n:'۱۸:۶',f:a=>{for(let d=0;d<7;d++)rng(a,d,13,19,1)}},
 {k:'20:4',n:'۲۰:۴ (جنگجو)',f:a=>{for(let d=0;d<7;d++)rng(a,d,16,20,1)}},
 {k:'omad',n:'OMAD (یک وعده)',f:a=>{for(let d=0;d<7;d++)rng(a,d,18,20,1)}},
 {k:'5:2',n:'۵:۲ (دو روز کم‌کالری)',f:a=>{for(let d=0;d<7;d++){if(d===2||d===5)rng(a,d,12,20,2);else rng(a,d,8,22,1)}}},
 {k:'adf',n:'روز در میان',f:a=>{for(let d=0;d<7;d++){if(d%2)rng(a,d,12,20,2);else rng(a,d,8,22,1)}}},
 {k:'ese',n:'۲۴ ساعته (۲ بار در هفته)',f:a=>{for(let d=0;d<7;d++)rng(a,d,8,22,1);rng(a,1,19,24,0);rng(a,2,0,19,0);rng(a,4,19,24,0);rng(a,5,0,19,0)}},
 {k:'ramadan',n:'ماه رمضان (افطار تا سحر)',f:a=>{for(let d=0;d<7;d++){rng(a,d,19,24,1);rng(a,d,0,4,1)}}},
 {k:'free',n:'بدون محدودیت (همه ساعت‌ها غذا)',f:a=>{for(let d=0;d<7;d++)rng(a,d,0,24,1)}}
];
const fastDefault=k=>({on:true,proto:k||'16:8',days:mkDays((FPRE.find(p=>p.k===(k||'16:8'))||FPRE[0]).f),note:''});
function fastStats(f){
 const a=[];f.days.forEach(r=>r.forEach(v=>a.push(v)));const n=a.length;
 const c0=a.filter(v=>v===0).length,c1=a.filter(v=>v===1).length,c2=a.filter(v=>v===2).length;
 let best=0;
 if(c0===n)best=n;else{const s=a.findIndex(v=>v!==0);let cur=0;for(let i=1;i<=n;i++){if(a[(s+i)%n]===0){cur++;if(cur>best)best=cur}else cur=0}}
 const eatDays=f.days.map(r=>r.filter(v=>v===1).length);
 return{avgFast:c0/7,avgEat:c1/7,avgLow:c2/7,longest:best,eatDays,uniform:f.days.every(r=>r.join('')===f.days[0].join(''))};
}
const FHH=h=>fa(String(h).padStart(2,'0'))+':۰۰';
function fastSummary(row){
 const out=[];let i=0;
 while(i<24){const v=row[i];let j=i;while(j<24&&row[j]===v)j++;if(v!==0)out.push((v===1?'غذا ':'کم‌کالری ')+FHH(i)+' تا '+FHH(j%24));i=j}
 return out.length?out.join('، '):'روزهٔ کامل';
}
function fastWarn(f,meals){
 const st=fastStats(f),w=[];
 if(st.longest>36)w.push(`روزهٔ پیوسته ${fa(st.longest)} ساعته؛ این مدت بدون نظارت پزشک توصیه نمی‌شود.`);
 else if(st.longest>24)w.push(`روزهٔ پیوسته ${fa(st.longest)} ساعته (بیش از ۲۴ ساعت). برای مبتدی و بدون پایش پزشکی مناسب نیست.`);
 if(st.avgEat+st.avgLow<2&&st.longest<=24)w.push('پنجرهٔ غذا کمتر از ۲ ساعت در روز است؛ تأمین پروتئین و ریزمغذی‌ها سخت می‌شود.');
 (meals||[]).forEach(m=>{if(m.at!==''&&m.at!=null){const bad=f.days.some(r=>r[m.at]===0);if(bad)w.push(`وعدهٔ «${m.name||'بدون نام'}» ساعت ${FHH(m.at)} در بعضی روزها در زمان روزه است.`)}});
 return w;
}
function fastBoxHTML(c){
 const f=c.diet.fast,B=UI.fb||(UI.fb={day:0,brush:'1'}),dy=Math.max(0,Math.min(6,B.day|0)),row=f.days[dy],st=fastStats(f);
 const strip=r=>`<div class="fstrip">${r.map(v=>`<i class="s${v}"></i>`).join('')}</div>`;
 const hrs=(id,val)=>`<select id="${id}">${Array.from({length:24},(_,h)=>`<option value="${h}"${h===val?' selected':''}>${FHH(h)}</option>`).join('')}</select>`;
 const warn=fastWarn(f,c.diet.meals);
 const ratio=st.uniform?`<span class="chip or">${fa(Math.round(st.avgFast))} ساعت روزه : ${fa(Math.round(st.avgEat+st.avgLow))} ساعت غذا</span>`:'<span class="chip or">برنامهٔ هفتگی متغیر</span>';
 return `<div class="wrap" style="margin-bottom:8px">${FPRE.map(p=>`<button class="tb ${f.proto===p.k?'on':''}" data-gf-diet="fast-preset" data-gf-value="${esc(p.k)}">${p.n}</button>`).join('')}${f.proto==='custom'?'<button class="tb on">سفارشی</button>':''}</div>
 <div class="wrap" style="margin-bottom:10px">${ratio}<span class="chip">میانگین روزه: ${fa(st.avgFast.toFixed(1))} ساعت در روز</span><span class="chip">طولانی‌ترین روزه: ${fa(st.longest)} ساعت</span></div>
 ${warn.map(x=>`<p style="color:var(--amb);font-size:14px;margin:4px 0">⚠ ${esc(x)}</p>`).join('')}
 <h3 style="font-size:15px;margin:12px 0 6px">نمای هفته (روی هر روز بزن)</h3>
 ${f.days.map((r,i)=>`<div class="fwk ${i===dy?'on':''}" data-gf-diet="fast-day" data-gf-i="${i}"><span>${FDAY[i]}</span>${strip(r)}</div>`).join('')}
 <h3 style="font-size:15px;margin:14px 0 6px">ویرایش ${FDAY[dy]}</h3>
 <div class="wrap" style="margin-bottom:8px">${FST.map(([k,l,d])=>`<button class="tb fb${k} ${B.brush===k?'on':''}" data-gf-diet="fast-brush" data-gf-value="${esc(k)}" title="${d}">${l}</button>`).join('')}</div>
 <p class="mut sm" style="margin-bottom:8px">روی ساعت‌ها بزن یا انگشتت را روی چند ساعت بکش تا با قلم انتخابی رنگ شود.</p>
 <div class="fgrid">${row.map((v,h)=>`<div class="fh fh${v}" data-fh="${dy}:${h}">${fa(h)}</div>`).join('')}</div>
 <div class="g3" style="margin-top:12px;align-items:end"><div><label>از ساعت</label>${hrs('frA',12)}</div><div><label>تا ساعت</label>${hrs('frB',20)}</div><button class="btn sm" style="margin:0 0 4px" data-gf-diet="fast-range">اعمال با قلم</button></div>
 <div class="g2" style="margin-top:10px"><button class="btn sm" style="width:100%;margin:0" data-gf-diet="fast-copy">کپی این روز به همهٔ روزها</button><button class="btn sm" style="width:100%;margin:0" data-gf-diet="fast-clear-day">این روز: همه غذا</button></div>
 <div style="margin-top:10px">${FST.map(([k,l])=>`<span class="chip" style="margin-inline-end:6px"><i class="fdot s${k}"></i> ${l}</span>`).join('')}</div>
 <h3 style="font-size:15px;margin:14px 0 6px">ساعت وعده‌ها</h3>
 ${c.diet.meals.length?c.diet.meals.map((m,i)=>`<div class="kv"><span>${esc(m.name||'وعده')}</span><b><select style="width:auto" data-gf-diet="meal-at" data-gf-i="${i}"><option value="">بدون ساعت</option>${Array.from({length:24},(_,h)=>`<option value="${h}"${m.at===h?' selected':''}>${FHH(h)}</option>`).join('')}</select></b></div>`).join(''):'<p class="mut sm">اول در همین تب وعده‌ها را اضافه کن تا برایشان ساعت بگذاری.</p>'}
 <div class="f" style="margin-top:10px"><label>توضیح برای شاگرد (مثلاً چه نوشیدنی‌هایی در روزه مجاز است)</label><textarea rows="3" data-gf-diet="fast-note">${esc(f.note||'')}</textarea></div>`;
}
function fastCard(c){
 const f=c.diet.fast;
 if(!f||!f.on)return `<div class="card"><div class="rowb"><div><h3 style="margin:0">فستینگ (روزه‌داری متناوب)</h3><p class="mut sm" style="margin-top:4px">طراحی دستی ساعت روزه و غذا با کلیک</p></div><button class="btn pri sm" style="margin:0" data-gf-diet="fast-on" data-gf-value="1">فعال‌سازی</button></div></div>`;
 return `<div class="card"><div class="rowb"><h3 style="margin:0">فستینگ (روزه‌داری متناوب)</h3><button class="btn danger sm" style="margin:0" data-gf-diet="fast-on" data-gf-value="0">غیرفعال</button></div>
 <p class="mut sm" style="margin:6px 0 8px">⚠ برای دیابت دارویی، بارداری و شیردهی، زیر ۱۸ سال، سابقهٔ اختلال خوردن یا بیماری زمینه‌ای فقط با نظر پزشک.</p><div id="fastBox">${fastBoxHTML(c)}</div></div>`;
}
function fastRefresh(){const c=C(),e=$('#fastBox');if(c&&c.diet.fast&&e)e.innerHTML=fastBoxHTML(c)}
A.fon=on=>{const c=C();if(on){if(!c.diet.fast)c.diet.fast=fastDefault('16:8');c.diet.fast.on=true}else if(c.diet.fast)c.diet.fast.on=false;save();render()};
A.fpre=k=>{const c=C(),p=FPRE.find(x=>x.k===k);if(!p)return;if(c.diet.fast.proto==='custom'&&!confirm('طراحی دستی فعلی با این الگو جایگزین شود؟'))return;c.diet.fast.days=mkDays(p.f);c.diet.fast.proto=k;save();fastRefresh()};
A.fday=i=>{(UI.fb||(UI.fb={day:0,brush:'1'})).day=i;fastRefresh()};
A.fbrush=k=>{(UI.fb||(UI.fb={day:0,brush:'1'})).brush=k;fastRefresh()};
A.frange=()=>{
 const c=C(),B=UI.fb,a=parseInt($('#frA').value,10),b=parseInt($('#frB').value,10),f=c.diet.fast;
 const v=parseInt(B.brush,10);if(a===b)return toast('شروع و پایان یکی است');
 rng(f.days,B.day,a,b,v);f.proto='custom';save();fastRefresh();
};
A.fcopyAll=()=>{const c=C(),f=c.diet.fast,r=f.days[UI.fb.day].slice();f.days=f.days.map(()=>r.slice());f.proto='custom';save();fastRefresh();toast('روی همهٔ روزها کپی شد')};
A.fclearDay=()=>{const c=C(),f=c.diet.fast;f.days[UI.fb.day]=Array(24).fill(1);f.proto='custom';save();fastRefresh()};
A.mealAt=(i,v)=>{const c=C(),m=c.diet.meals[i];if(!m)return;const n=parseInt(v,10);m.at=isNaN(n)?'':n;save();fastRefresh()};
A.fnote=v=>{const c=C();c.diet.fast.note=itStr(v,400);save()};
/* drag-paint on the hour grid */
let fPaint=null;
function fPaintCell(t){
 const c=gfDietCoach(),f=gfDietFast(c),B=UI.fb;
 if(UI.mb||!f||!B||!t?.closest?.('#fastBox')||!['0','1','2'].includes(B.brush))return false;
 const p=/^([0-6]):(0|[1-9]|1[0-9]|2[0-3])$/.exec(t.getAttribute('data-fh')||'');
 if(!p||Number(p[1])!==B.day)return false;
 const d=Number(p[1]),h=Number(p[2]),v=Number(B.brush);
 if(f.days[d][h]!==v){f.days[d][h]=v;f.proto='custom';t.className='fh fh'+v}
 return true;
}
document.addEventListener('pointerdown',e=>{
 const t=e.target?.closest?.('[data-fh]'),c=gfDietCoach(),f=gfDietFast(c);
 if(!t||!f||!fPaintCell(t))return;
 fPaint={owner:c,fast:f,pointer:e.pointerId};
},true);
document.addEventListener('pointermove',e=>{
 if(!fPaint||fPaint.pointer!==e.pointerId||fPaint.owner!==gfDietCoach()||fPaint.fast!==gfDietFast(fPaint.owner))return;
 const t=document.elementFromPoint(e.clientX,e.clientY)?.closest?.('[data-fh]');if(t)fPaintCell(t);
},true);
['pointerup','pointercancel'].forEach(ev=>document.addEventListener(ev,e=>{
 if(!fPaint||fPaint.pointer!==e.pointerId)return;
 const p=fPaint;fPaint=null;save();if(p.owner===gfDietCoach()&&p.fast===gfDietFast(p.owner))fastRefresh();
},true));

/* ---------- student side ---------- */
function dietStudentTop(){
 const d=S().diet;if(!d)return '';
 const s=DSYSK[d.sys||'none'],f=d.fast;let h='';
 if(s&&s.k!=='none')h+=`<div class="card"><div class="rowb"><b>سیستم رژیمی من</b><span class="chip or">${esc(s.n)}</span></div><p class="mut sm" style="margin-top:6px">${esc(s.d.split(' فیلتر:')[0])}</p>${s.w?`<p class="mut sm" style="margin-top:4px">⚠ ${esc(s.w)}</p>`:''}</div>`;
 if(f&&f.on)h+=fastStudent(d);
 return h;
}
function fastStudent(d){
 const f=d.fast,now=new Date(),di=(now.getDay()+1)%7,hr=now.getHours(),a=[];
 f.days.forEach(r=>r.forEach(v=>a.push(v)));
 const pos=di*24+hr,v=a[pos];let k=1;while(k<168&&a[(pos+k)%168]===v)k++;
 const tm=(pos+k)%24;
 const msg=v===0?(k>=168?'امروز و همیشه روزه است':`الان زمان روزه است. ${fa(k)} ساعت دیگر (ساعت ${FHH(tm)}) پنجرهٔ غذا باز می‌شود.`):v===1?`پنجرهٔ غذا باز است و تا ساعت ${FHH(tm)} (${fa(k)} ساعت دیگر) ادامه دارد.`:`الان بازهٔ کم‌کالری است و تا ساعت ${FHH(tm)} ادامه دارد.`;
 const row=f.days[di],strip=(r,mark)=>`<div class="fstrip">${r.map((x,i)=>`<i class="s${x}${mark===i?' fnow':''}"></i>`).join('')}</div>`;
 const meals=(d.meals||[]).filter(m=>m.at!==''&&m.at!=null).sort((x,y)=>x.at-y.at);
 return `<div class="card"><div class="rowb"><b>برنامهٔ فستینگ</b><span class="chip ${v===0?'':'or'}">${v===0?'روزه':v===1?'پنجرهٔ غذا':'کم‌کالری'}</span></div>
 <p style="margin:8px 0 10px">${msg}</p>${strip(row,hr)}<div class="fl3"><span>۰</span><span>۶</span><span>۱۲</span><span>۱۸</span><span>۲۳</span></div>
 ${meals.length?`<div class="wrap" style="margin-top:8px">${meals.map(m=>`<span class="chip">${FHH(m.at)} · ${esc(m.name||'وعده')}</span>`).join('')}</div>`:''}
 <details style="margin-top:10px"><summary style="cursor:pointer;color:var(--or)">کل هفته</summary><div style="margin-top:8px">${f.days.map((r,i)=>`<div class="fwk ${i===di?'on':''}"><span>${FDAY[i]}</span>${strip(r,-1)}</div>`).join('')}<div style="margin-top:8px">${FST.map(([k2,l])=>`<span class="chip" style="margin-inline-end:6px"><i class="fdot s${k2}"></i> ${l}</span>`).join('')}</div></div></details>
 ${f.note?`<p class="mut sm" style="margin-top:10px">${esc(f.note)}</p>`:''}</div>`;
}
/* ---------- PDF ---------- */
function pdfDietExtra(d){
 let h='';const s=DSYSK[d.sys||'none'];
 if(s&&s.k!=='none')h+=`<div class="pnote2"><b>سیستم رژیمی:</b> ${esc(s.n)}${s.w?' — '+esc(s.w):''}</div>`;
 if(d.fast&&d.fast.on){
  h+=`<div class="psec">برنامهٔ فستینگ</div>${d.fast.note?`<div class="pnote2">${esc(d.fast.note)}</div>`:''}<table class="pt pdiet"><thead><tr><th style="width:22%">روز</th><th>ساعت‌ها</th></tr></thead><tbody>${d.fast.days.map((r,i)=>`<tr><td><b>${FDAY[i]}</b></td><td>${fastSummary(r)}</td></tr>`).join('')}</tbody></table>`;
 }
 return h;
}

// Explicit nutrition commands. Data attributes are not executable code.
const gfDietRoots=new WeakSet();
const gfDietIndex=(raw,length)=>typeof raw==='string'&&/^(0|[1-9][0-9]*)$/.test(raw)&&Number.isSafeInteger(Number(raw))&&Number(raw)<length?Number(raw):-1;
function gfDietCoach(){
 if(DB.role!=='coach'||UI.screen||UI.ctab!=='diet')return null;
 const c=C();return c&&c.diet&&Array.isArray(c.diet.meals)?c:null;
}
function gfDietBankMeal(c){
 const b=UI.mb;if(!c||!b||b.owner!==c||!Number.isSafeInteger(b.slot)||b.slot<0)return null;
 const m=c.diet.meals[b.slot];return m&&m===b.meal&&Array.isArray(m.opts)?m:null;
}
function gfDietFast(c){
 const f=c?.diet?.fast;return f?.on===true&&Array.isArray(f.days)&&f.days.length===7&&f.days.every(r=>Array.isArray(r)&&r.length===24)?f:null;
}
function gfInstallDietBindings(root){
 if(!root||gfDietRoots.has(root))return;
 gfDietRoots.add(root);
 function dispatch(event){
  const el=event.target?.closest?.('[data-gf-diet]');
  if(!el||!root.contains(el)||el.disabled||UI.screen)return;
  const a=el.dataset.gfDiet,field=el.dataset.gfField,v=el.value,val=el.dataset.gfValue;
  if(DB.role==='student'){
   if(event.type!=='click'||UI.sTab!=='diet'||!['energy-apply','energy-remove'].includes(a))return;
   const s=S(),date=el.dataset.gfDate,key=el.dataset.gfKey;
   if(!s||date!==UI.date||!/^\d{4}-\d{2}-\d{2}$/.test(date||'')||!/^\d+-\d+$/.test(key||'')||!Object.hasOwn(s.logs||{},key))return;
   const row=nutritionEnergySessions(s,date).find(x=>x.key===key);
   if(!row)return;
   if(a==='energy-apply'&&row.eligible)A.nutritionApplyExerciseEnergy(date,key);
   if(a==='energy-remove'&&Object.hasOwn(s.dietLog?.[date]?.exerciseEnergyAdjustments||{},key))A.nutritionRemoveExerciseEnergy(date,key);
   return;
  }
  const c=gfDietCoach();if(!c)return;
  const meals=c.diet.meals,i=gfDietIndex(el.dataset.gfI,meals.length),m=meals[i],f=gfDietFast(c);
  const b=UI.mb,bank=gfDietBankMeal(c);
  if(a.startsWith('mb-')){
   if(a==='mb-open'){if(event.type==='click'&&m&&Array.isArray(m.opts)&&!b)A.mbOpen(i);return}
   if(!bank)return;
   if(event.type==='change'&&a==='mb-set'&&typeof v==='string'){
    if(['q','kmin','kmax','pmin','cmax','fmax'].includes(field)||(field==='sort'&&['k','kd','p'].includes(v)))A.mbSet(field,v);
    return;
   }
   if(event.type!=='click')return;
   switch(a){
    case 'mb-close': A.mbClose();break;
    case 'mb-backdrop': if(event.target===el)A.mbClose();break;
    case 'mb-type': if(MT.some(([k])=>k===val))A.mbType(val);break;
    case 'mb-auto': A.mbAuto();break;
    case 'mb-clear': A.mbClear();break;
    case 'mb-sys': if(c.diet.sys!=='none'&&Object.hasOwn(DSYSK,c.diet.sys))A.mbSys();break;
    case 'mb-more': if(mbFilter(b).length>b.n)A.mbMore();break;
    case 'mb-add': {
     const n=gfDietIndex(el.dataset.gfI,mealBank().length);
     if(n>=0&&mbFilter(b).slice(0,b.n).some(x=>x.i===n))A.mbAdd(n);break;
    }
   }
   return;
  }
  if(b)return;
  if(event.type==='change'){
   if(a==='dsys'&&typeof v==='string'&&Object.hasOwn(DSYSK,v))A.dsys(v);
   if(a==='meal-at'&&f&&m&&(v===''||gfDietIndex(v,24)>=0))A.mealAt(i,v);
   if(a==='fast-note'&&f&&typeof v==='string')A.fnote(v);
   return;
  }
  if(event.type!=='click')return;
  switch(a){
   case 'add-meal': A.addMeal();return;
   case 'preset-meals': if(!meals.length)A.presetMeals();return;
   case 'add-opt': if(m&&Array.isArray(m.opts))A.addOpt(i);return;
   case 'del-meal': if(m)A.delMeal(i);return;
   case 'del-opt': if(m&&Array.isArray(m.opts)&&m.opts.length>1){const j=gfDietIndex(el.dataset.gfJ,m.opts.length);if(j>=0)A.delOpt(i,j)}return;
   case 'fast-on': if(val==='1'&&!f)A.fon(1);else if(val==='0'&&f)A.fon(0);return;
  }
  if(!f)return;
  const B=UI.fb,dayOk=Number.isInteger(B?.day)&&B.day>=0&&B.day<7,brushOk=['0','1','2'].includes(B?.brush);
  switch(a){
   case 'fast-preset': if(FPRE.some(p=>p.k===val))A.fpre(val);break;
   case 'fast-day': {const n=gfDietIndex(el.dataset.gfI,7);if(n>=0)A.fday(n);break}
   case 'fast-brush': if(FST.some(x=>x[0]===val))A.fbrush(val);break;
   case 'fast-range': if(dayOk&&brushOk&&gfDietIndex(($('#frA')||{}).value,24)>=0&&gfDietIndex(($('#frB')||{}).value,24)>=0)A.frange();break;
   case 'fast-copy': if(dayOk)A.fcopyAll();break;
   case 'fast-clear-day': if(dayOk)A.fclearDay();break;
  }
 }
 for(const type of ['click','change'])root.addEventListener(type,dispatch);
}

DSYS_READY=true;
