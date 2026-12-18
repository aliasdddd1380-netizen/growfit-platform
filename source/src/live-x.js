/* ===== live programs (Tabata, circuits, EMOM, AMRAP, For Time) + big-screen timer with horn ===== */
var LV_READY=false;
const LV_MODES={int:'اینتروال و ایستگاهی',amrap:'AMRAP (حداکثر دور)',ft:'For Time (زمان‌دار)'};
const LV_PRE={
 tab:{n:'تاباتا ۸ × ۲۰/۱۰',mode:'int',prep:10,rounds:8,restRound:0,st:[{n:'حرکت اول',w:20,r:10}]},
 tab4:{n:'تاباتا چندحرکتی',mode:'int',prep:10,rounds:2,restRound:60,st:[{n:'حرکت ۱',w:20,r:10},{n:'حرکت ۲',w:20,r:10},{n:'حرکت ۳',w:20,r:10},{n:'حرکت ۴',w:20,r:10}]},
 emom:{n:'EMOM ۱۰ دقیقه',mode:'int',prep:10,rounds:5,restRound:0,st:[{n:'حرکت اول',w:60,r:0},{n:'حرکت دوم',w:60,r:0}]},
 cir:{n:'سیرکوئیت ۴۰/۲۰',mode:'int',prep:15,rounds:3,restRound:60,st:[{n:'ایستگاه ۱',w:40,r:20},{n:'ایستگاه ۲',w:40,r:20},{n:'ایستگاه ۳',w:40,r:20},{n:'ایستگاه ۴',w:40,r:20},{n:'ایستگاه ۵',w:40,r:20}]},
 amrap:{n:'AMRAP ۱۲ دقیقه',mode:'amrap',prep:10,cap:12,st:[{n:'حرکت ۱',reps:'۱۰ تکرار'},{n:'حرکت ۲',reps:'۱۵ تکرار'},{n:'حرکت ۳',reps:'۲۰ تکرار'}]},
 ft:{n:'For Time (سقف ۱۵ دقیقه)',mode:'ft',prep:10,cap:15,st:[{n:'حرکت ۱',reps:'۲۱ تکرار'},{n:'حرکت ۲',reps:'۲۱ تکرار'}]}
};
const lvN=(v,lo,hi,d)=>{const x=parseFloat(en(v));return isNaN(x)?d:Math.max(lo,Math.min(hi,Math.round(x)))};
const lvUrl=v=>{v=String(v||'').trim().slice(0,300);return /^https?:\/\/[^\s<>"']+$/i.test(v)?v:''};
const lvImg=v=>{v=String(v||'');return /^data:image\/(jpeg|png|webp|gif);base64,[A-Za-z0-9+\/=]+$/.test(v)&&v.length<420000?v:''};
function cleanLive(p){
 if(!p||typeof p!=='object')return null;
 const mode=LV_MODES[p.mode]?p.mode:'int';
 const o={id:/^[A-Za-z0-9_-]{4,24}$/.test(p.id||'')?p.id:uid(),name:itStr(p.name,60)||'برنامهٔ زنده',desc:itStr(p.desc,300),cls:itStr(p.cls,60),mode,
  prep:lvN(p.prep,0,120,10),rounds:lvN(p.rounds,1,60,1),restRound:lvN(p.restRound,0,600,0),cap:lvN(p.cap,0,180,0),snd:p.snd==='beep'?'beep':'horn',
  at:/^([01]\d|2[0-3]):[0-5]\d$/.test(en(p.at||''))?en(p.at):'',st:[]};
 (Array.isArray(p.st)?p.st:[]).slice(0,40).forEach(s=>{
  if(!s||typeof s!=='object')return;
  o.st.push({n:itStr(s.n,60),w:lvN(s.w,0,3600,20),r:lvN(s.r,0,3600,0),reps:itStr(s.reps,60),cue:itStr(s.cue,200),img:lvImg(s.img),vid:lvUrl(s.vid),idb:/^[A-Za-z0-9_-]{4,24}$/.test(s.idb||'')?s.idb:''});
 });
 if(!o.st.length)o.st.push({n:'حرکت ۱',w:20,r:10,reps:'',cue:'',img:'',vid:'',idb:''});
 return o;
}
const cleanLiveList=a=>(Array.isArray(a)?a:[]).slice(0,60).map(cleanLive).filter(Boolean);
function normLive(){
 if(!LV_READY)return;
 DB.live=cleanLiveList(DB.live);if(DB.student)DB.student.live=cleanLiveList(DB.student.live);
 (DB.clients||[]).forEach(c=>{c.liveIds=Array.isArray(c.liveIds)?c.liveIds.filter(x=>typeof x==='string').slice(0,60):[]});
}
function livePack(c){
 const ids=(c.liveIds||[]);return (DB.live||[]).filter(p=>ids.indexOf(p.id)>=0).map(p=>{const q=clone(p);q.st.forEach(s=>{s.idb=''});return q});
}
function liveImport(d){
 const L=cleanLiveList(d.progs);if(!L.length)return toast('برنامه‌ای در فایل نبود');
 const tgt=DB.role==='coach'?(DB.live=DB.live||[]):(S().live=S().live||[]);
 L.forEach(p=>{const i=tgt.findIndex(x=>x.id===p.id);if(i>=0)tgt[i]=p;else tgt.push(p)});
 save();render(false);toast(fa(L.length)+' برنامهٔ زنده وارد شد');
}
/* ---------- timeline ---------- */
function lvExpand(p){
 const segs=[];let t=0;
 const add=(k,sec,o)=>{segs.push(Object.assign({k,sec,s:t},o||{}));t+=sec};
 const stn=p.st;
 if(p.prep>0)add('prep',p.prep,{n:'آماده شو',nx:(stn[0]||{}).n||'',i:0,r:1,tot:p.rounds});
 if(p.mode==='int'){
  for(let r=1;r<=p.rounds;r++){
   stn.forEach((s,i)=>{
    const lastAll=r===p.rounds&&i===stn.length-1;
    if(s.w>0)add('work',s.w,{n:s.n,i,r,tot:p.rounds,reps:s.reps,cue:s.cue,nx:stn[i+1]?stn[i+1].n:(r<p.rounds?stn[0].n:'')});
    if(!lastAll){
     const endR=i===stn.length-1;
     if(endR&&p.restRound>0)add('rr',p.restRound,{n:'استراحت بین دورها',i,r,tot:p.rounds,nx:stn[0].n});
     else if(s.r>0)add('rest',s.r,{n:'استراحت',i,r,tot:p.rounds,nx:endR?stn[0].n:stn[i+1].n});
    }
   });
  }
 }else{
  const sec=p.cap>0?p.cap*60:(p.mode==='ft'?7200:600);
  add('work',sec,{n:p.name,i:0,r:1,tot:1,all:true});
 }
 segs.push({k:'done',sec:0,s:t,n:'تمام شد'});
 return{segs,total:t};
}
const lvDur=p=>{const x=lvExpand(p).total;return x};
const lvFmt=s=>{s=Math.max(0,Math.ceil(s-1e-6));return pad(Math.floor(s/60))+':'+pad(s%60)};
/* ---------- media store (videos on this device only) ---------- */
const lvIdb=()=>new Promise((res,rej)=>{try{const r=indexedDB.open('gf_media',1);r.onupgradeneeded=()=>r.result.createObjectStore('m');r.onsuccess=()=>res(r.result);r.onerror=()=>rej(r.error)}catch(e){rej(e)}});
const lvPut=(id,b)=>lvIdb().then(db=>new Promise((res,rej)=>{const t=db.transaction('m','readwrite');t.objectStore('m').put(b,id);t.oncomplete=()=>res();t.onerror=()=>rej(t.error)}));
const lvGet=id=>lvIdb().then(db=>new Promise((res,rej)=>{const q=db.transaction('m').objectStore('m').get(id);q.onsuccess=()=>res(q.result||null);q.onerror=()=>rej(q.error)}));
const lvDel=id=>lvIdb().then(db=>new Promise(res=>{const t=db.transaction('m','readwrite');t.objectStore('m').delete(id);t.oncomplete=()=>res()})).catch(()=>{});
function lvCompress(file){
 return new Promise((res,rej)=>{
  if(file.type==='image/gif'){if(file.size>260000)return rej('GIF بزرگ‌تر از ۲۵۰ کیلوبایت است؛ کوتاه‌ترش کن یا از لینک ویدیو استفاده کن');const fr=new FileReader();fr.onload=()=>res(fr.result);fr.onerror=()=>rej('خواندن فایل ممکن نشد');fr.readAsDataURL(file);return}
  const url=URL.createObjectURL(file),im=new Image();
  im.onload=()=>{const m=480,k=Math.min(1,m/Math.max(im.width,im.height)),cv=document.createElement('canvas');cv.width=Math.round(im.width*k);cv.height=Math.round(im.height*k);cv.getContext('2d').drawImage(im,0,0,cv.width,cv.height);URL.revokeObjectURL(url);let d=cv.toDataURL('image/webp',.72);if(d.indexOf('data:image/webp')!==0)d=cv.toDataURL('image/jpeg',.72);res(d)};
  im.onerror=()=>{URL.revokeObjectURL(url);rej('این فایل تصویر معتبر نیست')};im.src=url;
 });
}
/* ---------- sound ---------- */
const LVS={ctx:null,master:null,ka:null,wl:null};
function lvSnd(){try{return Object.assign({mode:'horn',vol:.9,on:true},JSON.parse(localStorage.getItem('gf_lv_snd')||'{}'))}catch(e){return{mode:'horn',vol:.9,on:true}}}
function lvSndSave(o){try{localStorage.setItem('gf_lv_snd',JSON.stringify(o))}catch(e){}}
function lvCtx(){
 if(!LVS.ctx){const AC=window.AudioContext||window.webkitAudioContext;if(!AC)return null;LVS.ctx=new AC()}
 return LVS.ctx;
}
function lvBeep(c,out,t,f,d,v,type){
 const o=c.createOscillator(),g=c.createGain();o.type=type||'sine';o.frequency.value=f;
 g.gain.setValueAtTime(0.0001,t);g.gain.linearRampToValueAtTime(v,t+.01);g.gain.setValueAtTime(v,t+Math.max(.02,d-.04));g.gain.linearRampToValueAtTime(0.0001,t+d);
 o.connect(g);g.connect(out);o.start(t);o.stop(t+d+.05);
}
function lvHorn(c,out,t,d){
 const g=c.createGain(),lp=c.createBiquadFilter();lp.type='lowpass';lp.frequency.value=2400;
 g.gain.setValueAtTime(0.0001,t);g.gain.linearRampToValueAtTime(.8,t+.015);g.gain.setValueAtTime(.8,t+d-.08);g.gain.linearRampToValueAtTime(0.0001,t+d);
 [[392,'square'],[396,'square'],[784,'sawtooth']].forEach(([f,ty],i)=>{const o=c.createOscillator(),og=c.createGain();o.type=ty;o.frequency.value=f;og.gain.value=i===2?.18:.42;o.connect(og);og.connect(g);o.start(t);o.stop(t+d+.05)});
 g.connect(lp);lp.connect(out);
}
/* schedule every sound of the timeline relative to LV.base (audio-clock seconds) */
function lvSchedule(from){
 const c=LV.c,sn=lvSnd();if(!c)return;
 if(LV.master){try{LV.master.disconnect()}catch(e){}}
 const m=c.createGain();m.gain.value=sn.on?sn.vol:0;m.connect(c.destination);LV.master=m;
 const horn=sn.mode==='horn',now=c.currentTime;
 const at=(rel,fn)=>{const t=LV.base+rel;if(t>=now-.02&&rel>=from-.001)fn(Math.max(t,now+.005))};
 LV.segs.forEach(s=>{
  if(s.k==='done'){at(s.s,t=>{if(horn){lvHorn(c,m,t,1.2);lvHorn(c,m,t+1.5,1.2)}else{[0,.3,.6].forEach(o=>lvBeep(c,m,t+o,988,.22,.9))}});return}
  if(s.k==='work')at(s.s,t=>horn?lvHorn(c,m,t,s.sec>=120?1.2:.7):lvBeep(c,m,t,988,.5,.9));
  else if(s.k==='rest'||s.k==='rr')at(s.s,t=>lvBeep(c,m,t,horn?523:587,.35,.8));
  else if(s.k==='prep')at(s.s,t=>lvBeep(c,m,t,659,.2,.6));
  if(s.sec>=4)[3,2,1].forEach(k=>at(s.s+s.sec-k,t=>lvBeep(c,m,t,k===1?880:784,.14,.85)));
  if(s.k==='work'&&s.sec>=90)at(s.s+s.sec-10,t=>lvBeep(c,m,t,880,.3,.85));
  if(s.k==='work'&&s.sec>=150)at(s.s+s.sec-60,t=>{lvBeep(c,m,t,740,.15,.8);lvBeep(c,m,t+.25,740,.15,.8)});
 });
}
function lvKeepAlive(on){
 try{
  if(on&&!LVS.ka){
   const n=22050,b=new Uint8Array(44+n*2),dv=new DataView(b.buffer);
   const w=(o,s)=>{for(let i=0;i<s.length;i++)dv.setUint8(o+i,s.charCodeAt(i))};
   w(0,'RIFF');dv.setUint32(4,36+n*2,true);w(8,'WAVE');w(12,'fmt ');dv.setUint32(16,16,true);dv.setUint16(20,1,true);dv.setUint16(22,1,true);dv.setUint32(24,22050,true);dv.setUint32(28,44100,true);dv.setUint16(32,2,true);dv.setUint16(34,16,true);w(36,'data');dv.setUint32(40,n*2,true);
   for(let i=0;i<n;i++)dv.setInt16(44+i*2,(Math.random()-.5)*6,true);
   const a=new Audio(URL.createObjectURL(new Blob([b],{type:'audio/wav'})));a.loop=true;a.volume=.02;LVS.ka=a;a.play().catch(()=>{});
  }else if(!on&&LVS.ka){LVS.ka.pause();LVS.ka=null}
 }catch(e){}
}
async function lvWake(on){
 try{
  if(on&&navigator.wakeLock){LVS.wl=await navigator.wakeLock.request('screen')}
  else if(!on&&LVS.wl){await LVS.wl.release();LVS.wl=null}
 }catch(e){}
}
/* ---------- player ---------- */
var LV=null;
function lvOpen(p,tv){
 p=cleanLive(clone(p));if(!p)return;
 const ex=lvExpand(p);
 LV={p,segs:ex.segs,total:ex.total,c:null,base:0,state:'ready',idx:0,tv:!!tv,raf:0,timer:0,last:-1,ftDone:0,vurl:null,wait:0,vol:lvSnd()};
 let el=document.getElementById('lvp');if(!el){el=document.createElement('div');el.id='lvp';document.body.appendChild(el)}
 document.body.classList.add('lvon');lvDraw();
}
function lvClose(){
 if(!LV)return;
 clearInterval(LV.timer);cancelAnimationFrame(LV.raf);clearInterval(LV.wait);
 try{if(LV.master)LV.master.disconnect();if(LV.c&&LV.c.state!=='closed'){LV.c.close()}}catch(e){}
 LVS.ctx=null;lvKeepAlive(false);lvWake(false);
 if(LV.vurl){URL.revokeObjectURL(LV.vurl)}
 try{if(document.fullscreenElement)document.exitFullscreen()}catch(e){}
 LV=null;const el=document.getElementById('lvp');if(el)el.remove();document.body.classList.remove('lvon');
}
const lvEl=s=>document.querySelector('#lvp '+s);
function lvDraw(){
 const el=document.getElementById('lvp');if(!el||!LV)return;
 const p=LV.p,sn=lvSnd();
 if(LV.state==='ready'){
  el.className='lvp ph-prep'+(LV.tv?' tv':'');
  el.innerHTML=`<div class="lv-top"><button class="lv-ib" data-gf-player="close" aria-label="بستن">✕</button><div class="lv-tt"><b>${esc(p.name)}</b>${p.cls?`<span>${esc(p.cls)}</span>`:''}</div><div class="lv-clock" id="lvck"></div></div>
  <div class="lv-ready"><div class="lv-big">${lvFmt(LV.total)}</div><p>مدت کل برنامه · ${fa(LV.segs.filter(s=>s.k==='work').length)} بخش کار${p.mode==='int'&&p.rounds>1?` · ${fa(p.rounds)} دور`:''}</p>
   <div class="lv-set"><label>صدا<select data-gf-player="mode"><option value="horn"${sn.mode==='horn'?' selected':''}>بوق باشگاهی (کراس‌فیت)</option><option value="beep"${sn.mode==='beep'?' selected':''}>بوق ملایم</option></select></label>
   <label>بلندی صدا<input type="range" min="0.2" max="1" step="0.05" value="${sn.vol}" data-gf-player="vol"></label>
   <label>شروع خودکار در ساعت<input type="time" id="lvAt" value="${esc(p.at||'')}"></label></div>
   <div class="lv-btns"><button class="lv-b pri" data-gf-player="start">▶ شروع</button><button class="lv-b" data-gf-player="test">آزمایش صدا</button><button class="lv-b" data-gf-player="full">تمام‌صفحه</button></div>
   <p class="lv-hint">برای وصل شدن به بلندگوی باشگاه، گوشی را با بلوتوث یا کابل AUX به سیستم صوتی وصل کن و قبل از شروع «آزمایش صدا» را بزن. صفحهٔ گوشی را روشن نگه دار؛ این برنامه صفحه را خودکار روشن نگه می‌دارد.</p></div>`;
  lvClock();LV.timer=setInterval(lvClock,1000);return;
 }
 el.className='lvp'+(LV.tv?' tv':'');
 el.innerHTML=`<div class="lv-top"><button class="lv-ib" data-gf-player="close" aria-label="بستن">✕</button><div class="lv-tt"><b>${esc(p.name)}</b>${p.cls?`<span>${esc(p.cls)}</span>`:''}</div><div class="lv-clock" id="lvck"></div><button class="lv-ib" data-gf-player="sound" id="lvsb" aria-label="صدا">${sn.on?'🔊':'🔇'}</button><button class="lv-ib" data-gf-player="full" aria-label="تمام‌صفحه">⛶</button></div>
 <div class="lv-main"><div class="lv-media" id="lvm"></div>
  <div class="lv-center"><div class="lv-phase" id="lvph"></div><div class="lv-time" id="lvt"></div><div class="lv-name" id="lvn"></div><div class="lv-reps" id="lvr"></div><div class="lv-cue" id="lvc"></div></div>
  <div class="lv-side"><div class="lv-chip" id="lvrd"></div><div class="lv-next" id="lvnx"></div><div class="lv-list" id="lvls"></div></div></div>
 <div class="lv-prog"><i id="lvpg"></i></div>
 <div class="lv-ctl"><button class="lv-b" data-gf-player="prev">⏮ قبلی</button><button class="lv-b pri" id="lvpp" data-gf-player="pause">⏸ توقف</button><button class="lv-b" data-gf-player="next">بعدی ⏭</button><button class="lv-b" data-gf-player="restart">↺ از اول</button>${p.mode==='ft'?'<button class="lv-b" data-gf-player="finish">🏁 پایان</button>':''}</div>`;
 LV.last=-1;lvClock();lvTick();
}
function lvClock(){const e=document.getElementById('lvck');if(e){const d=new Date();e.textContent=fa(pad(d.getHours())+':'+pad(d.getMinutes()))}
 if(LV&&LV.state==='wait'){const r=Math.max(0,Math.ceil((LV.target-Date.now())/1000)),e2=document.getElementById('lvwt');if(e2)e2.textContent=(r>=3600?pad(Math.floor(r/3600))+':'+pad(Math.floor(r%3600/60))+':'+pad(r%60):pad(Math.floor(r/60))+':'+pad(r%60))}}
window.lvSet=(k,v)=>{const s=lvSnd();s[k]=v;lvSndSave(s);if(LV&&LV.master)LV.master.gain.value=s.on?s.vol:0};
window.lvToggleSound=()=>{const s=lvSnd();s.on=!s.on;lvSndSave(s);if(LV&&LV.master)LV.master.gain.value=s.on?s.vol:0;const b=document.getElementById('lvsb');if(b)b.textContent=s.on?'🔊':'🔇'};
window.lvFull=()=>{try{const e=document.getElementById('lvp');if(document.fullscreenElement)document.exitFullscreen();else if(e.requestFullscreen)e.requestFullscreen()}catch(x){}};
window.lvTest=()=>{const c=lvCtx();if(!c)return toast('این مرورگر صدا را پشتیبانی نمی‌کند');c.resume();const sn=lvSnd(),m=c.createGain();m.gain.value=sn.vol;m.connect(c.destination);const t=c.currentTime+.05;if(sn.mode==='horn')lvHorn(c,m,t,.9);else{lvBeep(c,m,t,988,.3,.9);lvBeep(c,m,t+.4,988,.3,.9)}};
window.lvClose=lvClose;
window.lvStart=async()=>{
 if(!LV)return;
 const c=lvCtx();if(!c){toast('این مرورگر صدا را پشتیبانی نمی‌کند؛ تایمر بدون صدا اجرا می‌شود')}
 try{if(c)await c.resume()}catch(e){}
 lvKeepAlive(true);lvWake(true);
 try{if('mediaSession' in navigator){navigator.mediaSession.metadata=new MediaMetadata({title:LV.p.name,artist:'GrowFit'});navigator.mediaSession.setActionHandler('pause',()=>lvPause());navigator.mediaSession.setActionHandler('play',()=>lvPause())}}catch(e){}
 const at=(document.getElementById('lvAt')||{}).value;
 LV.c=c;clearInterval(LV.timer);
 if(at&&/^\d\d:\d\d$/.test(at)){
  const d=new Date(),[h,m]=at.split(':').map(Number),t=new Date(d.getFullYear(),d.getMonth(),d.getDate(),h,m,0,0);if(t<=d)t.setDate(t.getDate()+1);
  LV.target=t.getTime();LV.state='wait';
  const el=document.getElementById('lvp');el.className='lvp ph-prep'+(LV.tv?' tv':'');
  el.innerHTML=`<div class="lv-top"><button class="lv-ib" data-gf-player="close" aria-label="بستن">✕</button><div class="lv-tt"><b>${esc(LV.p.name)}</b>${LV.p.cls?`<span>${esc(LV.p.cls)}</span>`:''}</div><div class="lv-clock" id="lvck"></div></div><div class="lv-ready"><p>شروع برنامه در ساعت ${fa(at)}</p><div class="lv-big" id="lvwt"></div><p class="lv-hint">این صفحه و صدای دستگاه را روشن نگه دار. وقتی ساعت برسد، تایمر خودش شروع می‌شود.</p><div class="lv-btns"><button class="lv-b pri" data-gf-player="begin">همین الان شروع کن</button></div></div>`;
  lvClock();LV.timer=setInterval(()=>{lvClock();if(Date.now()>=LV.target){clearInterval(LV.timer);lvBegin()}},250);return;
 }
 lvBegin();
};
window.lvBegin=()=>{
 if(!LV)return;clearInterval(LV.timer);
 LV.state='run';LV.idx=0;lvBase(0);lvDraw();
};
function lvBase(from){
 if(LV.c){LV.base=LV.c.currentTime+.2-from;lvSchedule(from)}else{LV.base=performance.now()/1000+.2-from}
}
const lvNow=()=>LV.c?LV.c.currentTime-LV.base:performance.now()/1000-LV.base;
window.lvPause=async()=>{
 if(!LV||LV.state==='ready'||LV.state==='done')return;
 const b=document.getElementById('lvpp');
 if(LV.state==='run'){LV.state='pause';LV.pausedAt=performance.now()/1000;if(LV.c)await LV.c.suspend();if(b)b.textContent='▶ ادامه'}
 else{ if(LV.c)await LV.c.resume();else LV.base+=performance.now()/1000-LV.pausedAt;LV.state='run';if(b)b.textContent='⏸ توقف'}
};
window.lvSkip=d=>{
 if(!LV||LV.state==='ready')return;
 const segs=LV.segs;let i=LV.idx;
 if(d<0){const rel=lvNow()-segs[i].s;i=rel>2?i:Math.max(0,i-1)}else i=Math.min(segs.length-1,i+1);
 while(i>0&&i<segs.length-1&&segs[i].sec===0)i+=d<0?-1:1;
 LV.state=LV.state==='pause'?'pause':'run';LV.idx=i;lvBase(segs[i].s);LV.last=-1;
 if(LV.c&&LV.state==='pause')LV.c.resume().then(()=>{LV.state='run';const b=document.getElementById('lvpp');if(b)b.textContent='⏸ توقف'});
};
window.lvRestart=()=>{if(!LV||LV.state==='ready')return;LV.state='run';LV.idx=0;lvBase(0);LV.last=-1;const b=document.getElementById('lvpp');if(b)b.textContent='⏸ توقف';if(LV.c)LV.c.resume()};
window.lvFinish=()=>{
 if(!LV||LV.state!=='run')return;const w=LV.segs.find(s=>s.k==='work');LV.ftDone=Math.max(0,Math.round(lvNow()-w.s));
 const done=LV.segs[LV.segs.length-1];LV.idx=LV.segs.length-1;lvBase(done.s);
};
const lvPh={prep:['آماده باش','ph-prep'],work:['کار','ph-work'],rest:['استراحت','ph-rest'],rr:['استراحت دور','ph-rest'],done:['پایان','ph-done']};
function lvMedia(s){
 const box=document.getElementById('lvm');if(!box)return;const mn=document.querySelector('#lvp .lv-main');const hm=v=>{if(mn)mn.classList.toggle('hm',!!v)};
 const st=(LV.p.st[s.i])||{};
 if(s.k==='work'&&!s.all||s.k==='prep'||s.k==='rest'||s.k==='rr'){
  const src=s.k==='prep'||s.k==='rest'||s.k==='rr'?(LV.p.st[Math.min(LV.p.st.length-1,s.k==='prep'?0:(s.nx?LV.p.st.findIndex(x=>x.n===s.nx):s.i))]||st):st;
  if(src.img){box.innerHTML=`<img src="${src.img}" alt="">`;hm(1);return}
  if(src.idb){lvGet(src.idb).then(b=>{if(!b||!LV)return;if(LV.vurl)URL.revokeObjectURL(LV.vurl);LV.vurl=URL.createObjectURL(b);box.innerHTML=`<video src="${LV.vurl}" autoplay loop muted playsinline></video>`;hm(1)}).catch(()=>{box.innerHTML=''});return}
  if(src.vid){if(/\.(mp4|webm|ogg)(\?|$)/i.test(src.vid)){box.innerHTML=`<video src="${esc(src.vid)}" autoplay loop muted playsinline></video>`;hm(1)}else{box.innerHTML=`<a class="lv-b" href="${esc(src.vid)}" target="_blank" rel="noopener noreferrer">▶ پخش ویدیوی آموزشی</a>`;hm(0)}return}
 }
 if(s.all){hm(0);box.innerHTML=`<div class="lv-mv">${LV.p.st.map(x=>`<div><b>${esc(x.n)}</b><span>${esc(x.reps||'')}</span></div>`).join('')}</div>`;return}
 box.innerHTML='';hm(0);
}
function lvTick(){
 if(!LV)return;
 LV.raf=requestAnimationFrame(lvTick);
 if(LV.state!=='run'&&LV.state!=='pause')return;
 const now=lvNow(),segs=LV.segs;
 if(LV.state==='run'){
  let i=LV.idx;while(i<segs.length-1&&now>=segs[i+1].s)i++;
  if(i!==LV.idx){LV.idx=i}
 }
 const s=segs[LV.idx];
 if(LV.last!==LV.idx){
  LV.last=LV.idx;const ph=lvPh[s.k]||lvPh.work,el=document.getElementById('lvp');
  el.className='lvp '+ph[1]+(LV.tv?' tv':'');
  document.getElementById('lvph').textContent=ph[0];
  document.getElementById('lvn').textContent=s.k==='done'?(LV.p.mode==='ft'&&LV.ftDone?'زمان شما: '+fa(lvFmt(LV.ftDone)):'آفرین! تمرین تمام شد'):(s.k==='rest'||s.k==='rr'?'':(s.n||''));
  document.getElementById('lvr').textContent=s.k==='work'?(s.reps||''):'';
  document.getElementById('lvc').textContent=s.k==='work'?(s.cue||''):'';
  document.getElementById('lvrd').textContent=s.tot>1&&s.k!=='done'?'دور '+fa(s.r)+' از '+fa(s.tot):(s.k==='done'?'':LV.p.mode==='amrap'?'AMRAP':LV.p.mode==='ft'?'For Time':'');
  document.getElementById('lvnx').innerHTML=s.nx&&s.k!=='done'?'<small>بعدی</small><b>'+esc(s.nx)+'</b>':'';
  document.getElementById('lvls').innerHTML=LV.p.st.length>1?LV.p.st.map((x,k)=>`<div class="${k===s.i&&s.k==='work'?'on':''}">${esc(x.n)}</div>`).join(''):'';
  lvMedia(s);
  if(s.k==='done'){LV.state='done';lvKeepAlive(false);lvWake(false);const b=document.getElementById('lvpp');if(b)b.disabled=true}
 }
 const tEl=document.getElementById('lvt');
 if(s.k==='done'){tEl.textContent=LV.p.mode==='ft'&&LV.ftDone?lvFmt(LV.ftDone):'00:00';document.getElementById('lvpg').style.width='100%';return}
 const rel=Math.max(0,now-s.s);
 if(LV.p.mode==='ft'&&s.k==='work'){tEl.textContent=lvFmt(rel);tEl.dataset.up='1'}else{tEl.textContent=lvFmt(s.sec-rel);tEl.dataset.up=''}
 document.getElementById('lvpg').style.width=Math.min(100,Math.max(0,now/LV.total*100)).toFixed(2)+'%';
}
/* open the timer from an exercise card (WOD or interval) */
function wodToProg(e){
 const W=e.wod||{},mv=(W.mv||[]).filter(m=>m.n).map(m=>({n:m.n,reps:[m.r,m.w].filter(Boolean).join(' · ')})),cap=num(W.cap),sy=e.sys;
 const base={name:e.name||'WOD',cls:'',prep:10,st:mv.length?mv:[{n:e.name||'WOD',reps:''}]};
 if(sy==='wamrap')return cleanLive(Object.assign(base,{mode:'amrap',cap:cap||12}));
 if(sy==='wemom'){const n=cap||10,st=[];for(let i=0;i<n;i++){const m=base.st[i%base.st.length];st.push({n:m.n,w:60,r:0,reps:m.reps})}return cleanLive(Object.assign(base,{mode:'int',rounds:1,st}))}
 if(sy==='wtab'){return cleanLive(Object.assign(base,{mode:'int',rounds:Math.max(1,Math.round(8/base.st.length)),restRound:0,st:base.st.map(m=>({n:m.n,w:20,r:10,reps:m.reps}))}))}
 if(sy==='wint'){return cleanLive(Object.assign(base,{mode:'int',rounds:num(W.rounds)||3,restRound:num(W.rest)||60,st:base.st.map(m=>({n:m.n,w:60,r:0,reps:m.reps}))}))}
 if(sy==='wrft'){const n=Math.max(1,Math.min(10,num(W.rounds)||3)),st=[];for(let i=0;i<n;i++)base.st.forEach(m=>st.push({n:m.n+(n>1?' (دور '+fa(i+1)+')':''),reps:m.reps}));return cleanLive(Object.assign(base,{mode:'ft',cap:cap||20,st}))}
 return cleanLive(Object.assign(base,{mode:'ft',cap:cap||15}));
}
function intToProg(e){
 return cleanLive({name:e.name||(SYS[e.sys]||{}).n||'اینتروال',mode:'int',prep:10,rounds:num(e.sets)||8,st:[{n:e.name||'کار',w:num(e.work)||20,r:num(e.rest)||10}]});
}
function exForTimer(id){
 let pl=null;try{pl=DB.role==='coach'?C().plan:S().plan}catch(x){}
 if(!pl)return null;
 for(const w of pl.weeks)for(const d of w){const e=(d.ex||[]).find(x=>x.id===id);if(e)return e}
 return null;
}
A.lvEx=(id,tv)=>{const e=exForTimer(id);if(!e)return;const p=kindOf(e)==='wod'?wodToProg(e):intToProg(e);if(p)lvOpen(p,tv)};
const lvBtn=e=>{const k=kindOf(e);return (k==='wod'||k==='int')?`<div class="wrap lvbtns"><button class="btn sm" data-gf-live="exercise" data-gf-id="${esc(e.id)}" data-gf-tv="false">⏱ تایمر</button><button class="btn sm" data-gf-live="exercise" data-gf-id="${esc(e.id)}" data-gf-tv="true">📺 صفحهٔ بزرگ</button></div>`:''};
const lvWrap=(e,h)=>{const b=lvBtn(e);if(!b||typeof h!=='string')return h;const i=h.lastIndexOf('</div>');return i<0?h+b:h.slice(0,i)+b+h.slice(i)};
function liveStuCard(){
 const L=(S().live||[]);if(!L.length)return '';
 return `<div class="card lvhome" ${gfNavAttr({screen:'live'})} style="cursor:pointer"><div class="rowb"><div><b>⏱ تمرین زنده</b><div class="mut sm">${fa(L.length)} برنامهٔ تایمردار از مربی؛ تاباتا، سیرکوئیت و ...</div></div><span class="chip or">باز کردن</span></div></div>`;
}
/* ---------- coach library and editor ---------- */
function lvList(){return DB.role==='coach'?(DB.live=DB.live||[]):(S().live=S().live||[])}
function lvCard(p,coach){
 const w=p.st.length,d=lvDur(p);
 return `<div class="card lvcard"><div class="rowb"><div style="min-width:0"><b>${esc(p.name)}</b><div class="wrap" style="margin:4px 0 0"><span class="chip or">${LV_MODES[p.mode]}</span><span class="chip">${fa(lvFmt(d))}</span><span class="chip">${fa(w)} حرکت</span>${p.cls?`<span class="chip">${esc(p.cls)}</span>`:''}</div></div></div>${p.desc?`<p class="mut sm" style="margin-top:6px">${esc(p.desc)}</p>`:''}
 <div class="g2" style="margin-top:10px"><button class="btn pri sm" style="width:100%" data-gf-live="play" data-gf-id="${esc(p.id)}" data-gf-tv="false">▶ اجرا</button><button class="btn sm" style="width:100%" data-gf-live="play" data-gf-id="${esc(p.id)}" data-gf-tv="true">📺 صفحهٔ بزرگ</button></div>
 ${coach?`<div class="wrap" style="margin-top:6px"><button class="btn sm" data-gf-live="edit" data-gf-id="${esc(p.id)}">ویرایش</button><button class="btn sm" data-gf-live="duplicate" data-gf-id="${esc(p.id)}">کپی</button><button class="btn sm" data-gf-live="send" data-gf-id="${esc(p.id)}">ارسال فایل</button><button class="btn sm danger" data-gf-live="delete" data-gf-id="${esc(p.id)}">حذف</button></div>`:''}</div>`;
}
function liveView(){
 const L=lvList(),co=DB.role==='coach';
 return shell('تمرین زنده و تایمر','برنامه‌های تایمردار؛ تاباتا، سیرکوئیت، EMOM، AMRAP',`<div class="pad">
  <div class="card"><h3>تایمر سریع</h3><div class="wrap"><button class="btn sm" data-gf-live="quick" data-gf-key="tab">تاباتا</button><button class="btn sm" data-gf-live="quick" data-gf-key="emom">EMOM</button><button class="btn sm" data-gf-live="quick" data-gf-key="amrap">AMRAP</button><button class="btn sm" data-gf-live="quick" data-gf-key="ft">For Time</button></div><p class="mut sm">بدون ذخیره، همین الان اجرا می‌شود.</p></div>
  ${co?`<div class="card"><h3>ساخت برنامهٔ جدید</h3><div class="wrap">${Object.keys(LV_PRE).map(k=>`<button class="btn sm" data-gf-live="new" data-gf-key="${esc(k)}">${LV_PRE[k].n}</button>`).join('')}</div><p class="mut sm">یک الگو را انتخاب کن و حرکت‌ها، زمان‌ها، عکس و ویدیو را خودت بنویس. می‌توانی روی صفحهٔ بزرگ باشگاه نشان بدهی؛ با بوق شروع و پایان.</p></div>`:''}
  ${L.length?L.map(p=>lvCard(p,co)).join(''):`<div class="empty">${co?'هنوز برنامه‌ای نساخته‌ای.':'مربی هنوز برنامهٔ زنده‌ای نفرستاده است.'}</div>`}</div>`,'',"home");
}
function liveEditView(){
 const p=lvList().find(x=>x.id===UI.lvid);if(!p){UI.screen='live';return liveView()}
 const f=(l,h)=>fld(l,h),I=(k,v,o)=>`<input value="${esc(v)}" ${o||''} data-gf-live="set" data-gf-field="${k}">`;
 const cl=DB.clients.filter(c=>c.name);
 const st=p.st.map((s,i)=>`<div class="card lvst"><div class="rowb"><b>${fa(i+1)}</b><div class="acts" style="display:flex;gap:6px"><button class="btn sm" data-gf-live="step-up" data-gf-i="${i}">↑</button><button class="btn sm" data-gf-live="step-down" data-gf-i="${i}">↓</button><button class="btn sm danger" data-gf-live="step-delete" data-gf-i="${i}">✕</button></div></div>
  ${f('نام حرکت',`<input value="${esc(s.n)}" data-gf-live="step-set" data-gf-i="${i}" data-gf-field="n" placeholder="مثلاً اسکوات پرشی">`)}
  ${p.mode==='int'?`<div class="g2">${f('کار (ثانیه)',`<input data-n="1" inputmode="numeric" value="${esc(s.w)}" data-gf-live="step-set" data-gf-i="${i}" data-gf-field="w">`)}${f('استراحت بعدش (ثانیه)',`<input data-n="1" inputmode="numeric" value="${esc(s.r)}" data-gf-live="step-set" data-gf-i="${i}" data-gf-field="r">`)}</div>`:''}
  ${f('تکرار یا توضیح کوتاه',`<input value="${esc(s.reps)}" data-gf-live="step-set" data-gf-i="${i}" data-gf-field="reps" placeholder="مثلاً ۱۵ تکرار یا ۲۴ کیلو">`)}
  ${p.mode==='int'?f('نکتهٔ اجرا',`<input value="${esc(s.cue)}" data-gf-live="step-set" data-gf-i="${i}" data-gf-field="cue" placeholder="مثلاً کمر صاف">`):''}
  <div class="lvmed">${s.img?`<img src="${s.img}" alt="" class="lvth">`:''}${s.idb?'<span class="chip">ویدیو روی این دستگاه</span>':''}${s.vid?`<span class="chip" dir="ltr">${esc(s.vid.slice(0,34))}…</span>`:''}</div>
  <div class="wrap"><button class="btn sm" data-gf-live="step-pick" data-gf-i="${i}" data-gf-field="img">🖼 عکس یا GIF</button><button class="btn sm" data-gf-live="step-pick" data-gf-i="${i}" data-gf-field="vid">🎬 فایل ویدیو</button><button class="btn sm" data-gf-live="step-link" data-gf-i="${i}">🔗 لینک ویدیو</button>${(s.img||s.idb||s.vid)?`<button class="btn sm danger" data-gf-live="step-clear" data-gf-i="${i}">حذف رسانه</button>`:''}</div></div>`).join('');
 return shell('ویرایش برنامهٔ زنده',esc(p.name),`<div class="pad">
  <div class="card">${f('نام برنامه',I('name',p.name))}${f('نام کلاس یا توضیح (در صفحهٔ بزرگ دیده می‌شود)',I('cls',p.cls,'placeholder="مثلاً کلاس کراس‌فیت ساعت ۱۸"'))}${f('توضیح',I('desc',p.desc))}
   <div class="g2">${f('نوع',`<select data-gf-live="set" data-gf-field="mode">${Object.keys(LV_MODES).map(k=>`<option value="${k}"${k===p.mode?' selected':''}>${LV_MODES[k]}</option>`).join('')}</select>`)}${f('شمارش معکوس شروع (ثانیه)',`<input data-n="1" inputmode="numeric" value="${p.prep}" data-gf-live="set" data-gf-field="prep">`)}</div>
   ${p.mode==='int'?`<div class="g2">${f('تعداد دور',`<input data-n="1" inputmode="numeric" value="${p.rounds}" data-gf-live="set" data-gf-field="rounds">`)}${f('استراحت بین دورها (ثانیه)',`<input data-n="1" inputmode="numeric" value="${p.restRound}" data-gf-live="set" data-gf-field="restRound">`)}</div>`:f(p.mode==='amrap'?'مدت (دقیقه)':'سقف زمان (دقیقه)',`<input data-n="1" inputmode="numeric" value="${p.cap}" data-gf-live="set" data-gf-field="cap">`)}
   <p class="mut sm">مدت کل: <b>${fa(lvFmt(lvDur(p)))}</b></p></div>
  <h3 style="margin:8px 0">${p.mode==='int'?'ایستگاه‌ها':'حرکت‌ها'}</h3>${st}<button class="btn" data-gf-live="step-add">+ حرکت جدید</button>
  <div class="g2"><button class="btn pri" data-gf-live="play" data-gf-id="${esc(p.id)}" data-gf-tv="false">▶ اجرا</button><button class="btn" data-gf-live="play" data-gf-id="${esc(p.id)}" data-gf-tv="true">📺 صفحهٔ بزرگ</button></div>
  ${cl.length?`<div class="card"><h3>اختصاص به شاگردان</h3><p class="mut sm" style="margin-bottom:6px">برنامه همراه فایل برنامهٔ شاگرد فرستاده می‌شود و داخل اپ او پیدا می‌شود.</p>${cl.map(c=>`<label class="sw2" style="margin:4px 0"><input type="checkbox" ${(c.liveIds||[]).indexOf(p.id)>=0?'checked':''} data-gf-live="assign" data-gf-id="${esc(c.id)}" data-gf-program="${esc(p.id)}"><span>${esc(c.name)}</span></label>`).join('')}</div>`:''}
  <input type="file" id="lvmed" hidden></div>`,'',"live");
}
const lvCur=()=>lvList().find(x=>x.id===UI.lvid);
A.lvNew=k=>{const t=LV_PRE[k],p=cleanLive(Object.assign(clone(t),{id:uid(),name:t.n}));lvList().push(p);save();UI.lvid=p.id;go({screen:'livee'})};
A.lvQuick=k=>{const t=LV_PRE[k];lvOpen(Object.assign(clone(t),{name:t.n}),false)};
A.lvEdit=id=>{UI.lvid=id;go({screen:'livee'})};
A.lvPlay=(id,tv)=>{const p=lvList().find(x=>x.id===id);if(p)lvOpen(p,tv)};
A.lvDup=id=>{const p=lvList().find(x=>x.id===id);if(!p)return;const q=clone(p);q.id=uid();q.name=p.name+' (کپی)';q.st.forEach(s=>{s.idb=''});lvList().push(q);save();render();toast('کپی شد')};
A.lvDelP=id=>{if(!confirm('این برنامه حذف شود؟'))return;const L=lvList(),i=L.findIndex(x=>x.id===id);if(i>=0){L[i].st.forEach(s=>{if(s.idb)lvDel(s.idb)});L.splice(i,1)}DB.clients.forEach(c=>{c.liveIds=(c.liveIds||[]).filter(x=>x!==id)});save();render()};
A.lvSend=id=>{const p=lvList().find(x=>x.id===id);if(!p)return;const q=clone(p);q.st.forEach(s=>{s.idb=''});shareFile({app:'fitplan',kind:'live',v:1,progs:[q]},'growfit-live-'+(p.name||'prog').replace(/\s+/g,'_')+'.json','برنامهٔ تمرین زنده: '+p.name)};
A.lvSet=(k,v)=>{const p=lvCur();if(!p)return;p[k]=v;const c=cleanLive(p);Object.assign(p,c);save();if(['mode','rounds','restRound','cap','prep'].indexOf(k)>=0)render()};
A.lvSt=(i,k,v)=>{const p=lvCur();if(!p||!p.st[i])return;p.st[i][k]=v;Object.assign(p,cleanLive(p));save();if(k==='w'||k==='r')render()};
A.lvStAdd=()=>{const p=lvCur();if(!p||p.st.length>=40)return;const l=p.st[p.st.length-1]||{};p.st.push({n:'حرکت '+fa(p.st.length+1),w:l.w||20,r:l.r||0,reps:'',cue:'',img:'',vid:'',idb:''});save();render()};
A.lvStDel=i=>{const p=lvCur();if(!p||p.st.length<2)return toast('حداقل یک حرکت لازم است');if(p.st[i].idb)lvDel(p.st[i].idb);p.st.splice(i,1);save();render()};
A.lvMv=(i,d)=>{const p=lvCur(),j=i+d;if(!p||j<0||j>=p.st.length)return;const t=p.st[i];p.st[i]=p.st[j];p.st[j]=t;save();render()};
A.lvAssign=(cid,pid,on)=>{const c=DB.clients.find(x=>x.id===cid);if(!c)return;c.liveIds=(c.liveIds||[]).filter(x=>x!==pid);if(on)c.liveIds.push(pid);save()};
A.lvLink=i=>{const p=lvCur();if(!p)return;const u=prompt('لینک ویدیو (فایل mp4 مستقیم داخل اپ پخش می‌شود؛ لینک آپارات یا یوتیوب با یک دکمه در مرورگر باز می‌شود)',p.st[i].vid||'');if(u==null)return;const v=lvUrl(u);if(u&&!v)return toast('لینک معتبر نیست؛ باید با http شروع شود');p.st[i].vid=v;save();render()};
A.lvClr=i=>{const p=lvCur();if(!p)return;const s=p.st[i];if(s.idb)lvDel(s.idb);s.img='';s.vid='';s.idb='';save();render()};
A.lvPick=(i,kind)=>{
 const inp=document.getElementById('lvmed');if(!inp)return;inp.accept=kind==='img'?'image/*':'video/*';
 inp.onchange=async()=>{
  const f=inp.files[0];inp.value='';if(!f)return;const p=lvCur();if(!p)return;const s=p.st[i];
  try{
   if(kind==='img'){s.img=await lvCompress(f);if(!lvImg(s.img))throw 'تصویر خیلی بزرگ است';save();render();toast('عکس اضافه شد')}
   else{
    if(f.size>80e6)throw 'ویدیو بزرگ‌تر از ۸۰ مگابایت است؛ کوتاه‌تر یا فشرده‌تر کن';
    if(s.idb)await lvDel(s.idb);const id=uid();await lvPut(id,f);s.idb=id;save();render();toast('ویدیو روی همین دستگاه ذخیره شد (برای شاگردان فرستاده نمی‌شود؛ از لینک استفاده کن)');
   }
  }catch(e){toast(typeof e==='string'?e:'افزودن ممکن نشد')}
 };
 inp.click();
};
// Explicit live training commands; attributes hold data, not executable code.
const gfLiveRoots=new WeakSet();
function gfInstallLiveBindings(root){
 if(!root||gfLiveRoots.has(root))return;
 gfLiveRoots.add(root);
 function dispatch(event){
  const el=event.target?.closest?.('[data-gf-live],[data-gf-player]');
  if(!el||!root.contains(el)||el.disabled||!['coach','student'].includes(DB.role))return;
  const d=el.dataset,coach=DB.role==='coach';
  if(d.gfPlayer){
   if(!LV||!el.closest('#lvp'))return;
   if(event.type==='change'&&d.gfPlayer==='mode'&&['horn','beep'].includes(el.value))window.lvSet('mode',el.value);
   if(event.type==='input'&&d.gfPlayer==='vol'&&Number.isFinite(Number(el.value))&&Number(el.value)>=.2&&Number(el.value)<=1)window.lvSet('vol',Number(el.value));
   if(event.type!=='click')return;
   switch(d.gfPlayer){
    case 'close':lvClose();break;
    case 'start':if(LV.state==='ready')window.lvStart();break;
    case 'begin':if(LV.state==='wait')window.lvBegin();break;
    case 'test':if(LV.state==='ready')window.lvTest();break;
    case 'full':window.lvFull();break;
    case 'sound':window.lvToggleSound();break;
    case 'pause':window.lvPause();break;
    case 'prev':window.lvSkip(-1);break;
    case 'next':window.lvSkip(1);break;
    case 'restart':window.lvRestart();break;
    case 'finish':if(LV.p.mode==='ft')window.lvFinish();break;
   }return;
  }
  if(!el.closest('#app'))return;
  const a=d.gfLive,id=d.gfId,tv=d.gfTv==='true';
  if(a==='exercise'){
   const planContext=coach?(!UI.screen&&UI.ctab==='plan')||(UI.screen==='classes'&&typeof UI.cvc==='function'&&!!UI.csid):!UI.screen&&UI.sTab==='train';
   if(event.type==='click'&&planContext&&['true','false'].includes(d.gfTv)){
    const e=exForTimer(id);if(e&&['wod','int'].includes(kindOf(e)))A.lvEx(id,tv);
   }return;
  }
  if(UI.screen!=='live'&&!(coach&&UI.screen==='livee'))return;
  const editor=coach&&UI.screen==='livee',p=editor?lvCur():null;
  const list=lvList(),exists=typeof id==='string'&&list.some(x=>x.id===id),raw=d.gfI;
  const i=p&&/^(0|[1-9][0-9]*)$/.test(raw||'')&&Number.isSafeInteger(Number(raw))&&Number(raw)<p.st.length?Number(raw):-1;
  if(event.type==='change'&&p){
   if(a==='set'&&['name','cls','desc','mode','prep','rounds','restRound','cap'].includes(d.gfField)&&(d.gfField!=='mode'||Object.hasOwn(LV_MODES,el.value)))A.lvSet(d.gfField,el.value);
   if(a==='step-set'&&i>=0&&['n','w','r','reps','cue'].includes(d.gfField))A.lvSt(i,d.gfField,el.value);
   if(a==='assign'&&el.type==='checkbox'&&d.gfProgram===p.id&&DB.clients.some(c=>c.id===id))A.lvAssign(id,p.id,el.checked);
   return;
  }
  if(event.type!=='click')return;
  if(a==='quick'&&UI.screen==='live'&&['tab','emom','amrap','ft'].includes(d.gfKey))A.lvQuick(d.gfKey);
  if(a==='play'&&exists&&['true','false'].includes(d.gfTv)&&(!editor||p?.id===id))A.lvPlay(id,tv);
  if(!coach)return;
  if(UI.screen==='live'){
   if(a==='new'&&Object.hasOwn(LV_PRE,d.gfKey))A.lvNew(d.gfKey);
   if(exists){switch(a){case 'edit':A.lvEdit(id);break;case 'duplicate':A.lvDup(id);break;case 'send':A.lvSend(id);break;case 'delete':A.lvDelP(id);break;}}
  }
  if(!p)return;
  if(a==='step-add')A.lvStAdd();
  if(i<0)return;
  switch(a){case 'step-up':A.lvMv(i,-1);break;case 'step-down':A.lvMv(i,1);break;case 'step-delete':A.lvStDel(i);break;case 'step-link':A.lvLink(i);break;case 'step-clear':A.lvClr(i);break;case 'step-pick':if(['img','vid'].includes(d.gfField))A.lvPick(i,d.gfField);break;}
 }
 for(const type of ['click','change','input'])root.addEventListener(type,dispatch);
}
gfInstallLiveBindings(document);
LV_READY=true;
