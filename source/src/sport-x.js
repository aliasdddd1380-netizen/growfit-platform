/* ===== sports: registry (all catalog sports become coach-app sports), admin screen, test-page link ===== */
Object.assign(SYS,{
 pwr:{n:'قدرت بیشینه (سنگین)',k:'str',g:0,d:{sets:5,reps:'3',tempo:'',weight:'',rest:240},h:'ست‌های سنگین و کم‌تکرار با استراحت طولانی؛ وزنه را بر پایهٔ درصد حداکثر تکرار بنویس.'},
 tch:{n:'تکنیک و ست سبک',k:'str',g:0,d:{sets:4,reps:'3',tempo:'',weight:'',rest:120},h:'وزنهٔ سبک تا متوسط برای تمرین فرم حرکت؛ کیفیت مهم‌تر از وزنه است.'},
 rnd:{n:'راند (شدو، کیسه، پد)',k:'int',g:0,d:{sets:6,work:180,rest:60,inten:'RPE 8'},h:'راندهای سه‌دقیقه‌ای با یک دقیقه استراحت؛ مدت کار به ثانیه. نوع کار (شدو، کیسه، پد) را در یادداشت بنویس.'},
 sprg:{n:'اسپارینگ / مبارزه یا بازی تمرینی',k:'game',g:0,d:{sets:4,work:3,rest:1,inten:'RPE 7'},h:'نوبت‌های مبارزه یا بازی با حریف؛ تعداد نوبت، مدت هر نوبت و استراحت به دقیقه.'},
 swm:{n:'مجموعهٔ شنا (مسافت × تکرار)',k:'dist',g:0,d:{sets:8,dist:50,inten:'RPE 7',rest:30},h:'مثلاً ۸ تکرار ۵۰ متر؛ شاگرد زمان هر تکرار را ثبت می‌کند. سبک شنا را در نام حرکت بنویس.'},
 swt:CG('شنای پیوسته (مدت)','شنا بدون توقف طولانی؛ مدت را به دقیقه و مسافت را به کیلومتر بنویس.',{work:30,dist:'',inten:'RPE 6'})
});
const SPT_SYS={
 pwr:['pwr','tch','f55','st','cl','ng','fl','hold'],
 skill:['bw','bss','bcir','bpy','hold','ftec','tab','emom'],
 mind:['hold','bw','bcir','ftec','cwu','crec'],
 run:['cst','clsd','ctmp','cfar','cpyr','crec','cwu','cvo2','hiit','csit','chill','fspd','fstr','fpre'],
 cardio:['cst','clsd','ctmp','cfar','cpyr','crec','cwu','cvo2','hiit','csit','chill','tab','emom','fstr'],
 swim:['swm','swt','hiit','tab','fstr','hold','cwu','crec'],
 cmb:['rnd','sprg','ftec','hiit','tab','fstr','fplyo','fagi','fpre','hold','cst'],
 team:FB,
 rkt:['ftec','sprg','fagi','fspd','frsa','fplyo','fint','fstr','fpre'],
 clm:['hold','bw','bpy','ftec','fstr','fpre','cwu','emom'],
 prec:['ftec','hold','fstr','fpre','cwu','cst','crec'],
 grp:['cir','bcir','hiit','tab','emom','bw','hold','st','wamrap','wft','wemom','cst']
};
const SPT_LIB={pwr:'bs',skill:'tc',mind:'c',run:'a',cardio:'a',swim:'a',cmb:'cf',team:'sfF',rkt:'f',clm:'t',prec:'s',grp:'sctxa'};
function regSport(r){
 if(SPORTS[r.k])return;
 const tp=SPT_SYS[r.tpl]||(SPORTS[r.tpl]&&SPORTS[r.tpl].sys)||SPT_SYS.cardio;
 SPORTS[r.k]={n:r.n,c:r.c,h:r.d,sys:tp.slice(),cat:r.cat,cust:r.custom?1:0};
 LIBLET[r.k]=SPT_LIB[r.tpl]||LIBLET[r.tpl]||'bs';SPICON[r.k]=r.ic+' ';
}
SPORTS_CAT.forEach(r=>{if(!SPORTS[r[0]]){const s=SPORT_BY[r[0]];regSport(s)}else{SPORTS[r[0]].cat=r[2]}});
/* keep an icon for the original keys too */
SPORTS_CAT.forEach(r=>{if(!SPICON[r[0]])SPICON[r[0]]=r[3]+' '});
/* ---------- admin config ---------- */
function spCfg(){
 let g=DB.sportCfg;
 if(!g||typeof g!=='object'){g=DB.sportCfg={gym:'',only:0,on:{},custom:[]}}
 if(typeof g.gym!=='string')g.gym='';g.only=g.only?1:0;
 if(!g.on||typeof g.on!=='object'||Array.isArray(g.on))g.on={};
 if(!Array.isArray(g.custom))g.custom=[];
 return g;
}
var SX_READY=false;
function normSportCfg(){
 if(!SX_READY)return;
 const g=spCfg();
 g.custom=g.custom.filter(x=>x&&typeof x.k==='string'&&/^x\d+$/.test(x.k)&&typeof x.n==='string'&&SPORT_BY[x.b]).slice(0,12).map(x=>({k:x.k,n:itStr(x.n,40),b:x.b}));
 g.custom.forEach(x=>{if(!SPORT_BY[x.k]){SPORT_BY[x.k]=Object.assign({},SPORT_BY[x.b],{k:x.k,n:x.n,custom:1})}if(!SPORTS[x.k])regSport(SPORT_BY[x.k])});
 Object.keys(g.on).forEach(k=>{if(!SPORT_BY[k]||!g.on[k]||typeof g.on[k]!=='object')delete g.on[k];else{const o=g.on[k];['coach','days','time','note'].forEach(f=>{o[f]=itStr(o[f],f==='note'?120:60)})}});
}
function spAllKeys(){return Object.keys(SPORT_BY)}
function sportHash(){
 const g=spCfg(),o=[];
 Object.keys(g.on).forEach(k=>{const v=g.on[k];o.push([k,v.coach||'',v.days||'',v.time||'',v.note||''])});
 const pack={g:g.gym||'',f:g.only?1:0,o,x:g.custom.map(x=>[x.k,x.n,x.b])};
 if(!o.length&&!pack.g&&!pack.x.length)return '';
 try{
  const b=new TextEncoder().encode(JSON.stringify(pack));let t='';for(let i=0;i<b.length;i+=0x8000)t+=String.fromCharCode.apply(null,b.subarray(i,i+0x8000));
  return '#sc='+btoa(t).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
 }catch(e){return ''}
}
function sportRows(a){
 if(!a||!a.sport)return '';
 const nm=(SPORTS[a.sport]||{}).n||a.sportN||a.sport,rec=(a.sportRec||[]).map(k=>((SPORTS[k]||{}).n||k)).join('، ');
 return `<div class="kv"><span>رشتهٔ انتخابی (تست رشته)</span><b style="font-weight:600">${esc(nm)}</b></div>${rec?`<div class="kv"><span>پیشنهادهای برتر تست</span><b style="font-weight:600;overflow-wrap:anywhere">${esc(rec)}</b></div>`:''}`;
}
function sportsView(){
 const g=spCfg(),link=formLink('sport.html');
 let qr='';if(link){try{qr=GFQR.svg(link,{ecc:'L'})}catch(e){qr=''}}
 const cats=Object.keys(SP_CAT);
 const row=k=>{
  const s=SPORT_BY[k],on=g.on[k];
  const f=(fl,ph)=>`<input value="${esc((on&&on[fl])||'')}" placeholder="${ph}" data-gf-sport="spf" data-gf-key="${esc(k)}" data-gf-field="${esc(fl)}">`;
  return `<div class="card sprow"><div class="rowb"><div style="min-width:0"><b>${s.ic} ${esc(s.n)}</b>${s.custom?'<span class="chip or" style="margin-inline-start:6px">سفارشی</span>':''}</div><label class="sw"><input type="checkbox" ${on?'checked':''} data-gf-sport="spOn" data-gf-key="${esc(k)}"><i></i></label></div>
  ${on?`<div class="g2" style="margin-top:10px"><div class="f"><label>نام مربی</label>${f('coach','مثلاً رضا احمدی')}</div><div class="f"><label>ساعت کلاس</label>${f('time','مثلاً ۱۹ تا ۲۰:۳۰')}</div></div><div class="f"><label>روزهای کلاس</label>${f('days','مثلاً شنبه، دوشنبه، چهارشنبه')}</div><div class="f" style="margin:0"><label>توضیح (اختیاری)</label>${f('note','مثلاً ظرفیت ۱۵ نفر')}</div>`:''}</div>`;
 };
 const groups=cats.map(c=>{const ks=spAllKeys().filter(k=>SPORT_BY[k].cat===c);return ks.length?`<h3 style="margin:16px 0 8px">${SP_CAT[c]}</h3>${ks.map(row).join('')}`:''}).join('');
 const nOn=Object.keys(g.on).length;
 return shell('رشته‌ها و تست رشته','برای باشگاه تو',`<div class="pad">
  <div class="card"><h3>لینک تست انتخاب رشته</h3><p class="mut sm" style="margin-bottom:8px">شاگرد جدید اول این تست را انجام می‌دهد، رشته‌اش را انتخاب می‌کند و بعد فرم را پر می‌کند. فایل <b dir="ltr">sport.html</b> را کنار <b dir="ltr">form.html</b> روی GitHub Pages بگذار. آدرس صفحهٔ فرم را در «لینک و QR فرم» تنظیم کن.</p>
  ${link?`<div style="text-align:center"><div class="qrbox">${qr||''}</div><p class="mut sm" style="margin:8px 0;word-break:break-all" dir="ltr">${esc(link.length>180?link.slice(0,150)+'…':link)}</p></div><div class="g2"><button class="btn pri sm" style="width:100%" data-gf-sport="spCopy">کپی لینک</button><button class="btn sm" style="width:100%" data-gf-sport="spShare">ارسال لینک</button></div><button class="btn sm" style="width:100%;margin-top:8px" data-gf-sport="spJson">دانلود sports-config.json (روش جایگزین)</button><p class="mut sm" style="margin-top:8px">تنظیمات رشته‌ها داخل خود لینک ذخیره می‌شود؛ هر وقت چیزی را عوض کردی لینک تازه را بفرست. اگر ترجیح می‌دهی لینک کوتاه باشد، فایل sports-config.json را کنار sport.html آپلود کن.</p>`:`<div class="empty sm">اول آدرس صفحهٔ فرم را در «لینک و QR فرم» بنویس.</div><button class="btn" data-gf-intake="form-link">رفتن به لینک و QR فرم</button>`}</div>
  <div class="card"><h3>باشگاه</h3><div class="f"><label>نام باشگاه (در بالای صفحهٔ تست دیده می‌شود)</label><input value="${esc(g.gym)}" placeholder="مثلاً باشگاه آرمان" data-gf-sport="spGym"></div>
   <label class="sw2"><input type="checkbox" ${g.only?'checked':''} data-gf-sport="spOnly"><span>فقط رشته‌های فعال باشگاه (${fa(nOn)} رشته) پیشنهاد شود</span></label></div>
  <div class="card"><h3>افزودن رشتهٔ سفارشی</h3><p class="mut sm" style="margin-bottom:8px">اگر رشته‌ای در فهرست نیست، نامش را بنویس و بگو شبیه کدام رشته است تا در تست و سیستم‌های تمرینی همان پروفایل را بگیرد.</p>
   <div class="g2"><div class="f"><label>نام رشته</label><input id="spcN" placeholder="مثلاً ضربه‌زنی ویژه"></div><div class="f"><label>شبیه</label><select id="spcB">${SPORTS_CAT.map(r=>`<option value="${r[0]}">${esc(r[1])}</option>`).join('')}</select></div></div><button class="btn" style="margin:0" data-gf-sport="spAdd">+ افزودن</button></div>
  <p class="mut sm" style="margin:6px 2px">برای هر رشته‌ای که باشگاه برگزار می‌کند، کلید را روشن کن و نام مربی، روز و ساعت را بنویس.</p>${groups}</div>`,'',"home");
}
A.spOn=(k,v)=>{const g=spCfg();if(v){g.on[k]=g.on[k]||{coach:'',days:'',time:'',note:''}}else delete g.on[k];save();render()};
A.spf=(k,f,v)=>{const g=spCfg();if(g.on[k]){g.on[k][f]=itStr(v,f==='note'?120:60);save()}};
A.spGym=v=>{spCfg().gym=itStr(v,60);save();render()};
A.spOnly=v=>{spCfg().only=v?1:0;save()};
A.spAdd=()=>{
 const g=spCfg(),n=itStr(($('#spcN')||{}).value,40),b=($('#spcB')||{}).value;
 if(!n)return toast('نام رشته را بنویس');if(g.custom.length>=12)return toast('حداکثر ۱۲ رشتهٔ سفارشی');
 let i=1;while(g.custom.some(x=>x.k==='x'+i))i++;
 g.custom.push({k:'x'+i,n,b});normSportCfg();g.on['x'+i]={coach:'',days:'',time:'',note:''};save();render();toast('رشته اضافه شد');
};
A.spCopy=async()=>{const l=formLink('sport.html');try{await navigator.clipboard.writeText(l);toast('لینک کپی شد')}catch(e){prompt('لینک را کپی کن',l)}};
A.spShare=async()=>{const l=formLink('sport.html');try{if(navigator.share){await navigator.share({title:'تست انتخاب رشتهٔ ورزشی',text:'رشتهٔ ورزشی مناسب خودت را پیدا کن',url:l});return}}catch(e){if(e&&e.name==='AbortError')return}A.spCopy()};
A.spJson=()=>{
 const g=spCfg(),o=[];Object.keys(g.on).forEach(k=>{const v=g.on[k];o.push([k,v.coach||'',v.days||'',v.time||'',v.note||''])});
 dl({g:g.gym||'',f:g.only?1:0,o,x:g.custom.map(x=>[x.k,x.n,x.b])},'sports-config.json');
};

// Explicit sports settings: never interpret IDs or option values as source code.
const gfSportRoots = new WeakSet();
function gfInstallSportBindings(root){
 if(!root||gfSportRoots.has(root))return;
 gfSportRoots.add(root);
 const validSport=k=>typeof k==='string'&&Object.hasOwn(SPORT_BY,k)&&Object.hasOwn(SPORTS,k);
 function dispatch(event){
  const el=event.target?.closest?.('[data-gf-sport]');
  if(!el||!root.contains(el)||el.disabled||DB.role!=='coach'||UI.screen!=='sports')return;
  const a=el.dataset.gfSport,k=el.dataset.gfKey,f=el.dataset.gfField,v=el.value;
  if(event.type==='change'){
   if(a==='spGym'&&typeof v==='string')A.spGym(v);
   if(a==='spOnly'&&el.type==='checkbox'&&typeof el.checked==='boolean')A.spOnly(el.checked);
   if(a==='spOn'&&validSport(k)&&el.type==='checkbox'&&typeof el.checked==='boolean')A.spOn(k,el.checked);
   if(a==='spf'&&validSport(k)&&Object.hasOwn(spCfg().on,k)&&spCfg().on[k]&&['coach','days','time','note'].includes(f)&&typeof v==='string')A.spf(k,f,v);
   return;
  }
  if(event.type!=='click')return;
  if(a==='spAdd'){
   const b=($('#spcB')||{}).value;
   if(validSport(b)&&SPORTS_CAT.some(r=>r[0]===b))A.spAdd();
   return;
  }
  if(!formLink('sport.html'))return;
  switch(a){
   case 'spCopy': A.spCopy();break;
   case 'spShare': A.spShare();break;
   case 'spJson': A.spJson();break;
  }
 }
 for(const type of ['click','change'])root.addEventListener(type,dispatch);
}

SX_READY=true;
