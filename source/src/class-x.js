/* ===== group classes: write a session once, print or share it ===== */
function normClasses(){
 DB.classes=(Array.isArray(DB.classes)?DB.classes:[]).slice(0,60).map(c=>{
  if(!c||typeof c!=='object')return null;
  const o={id:itId(c.id)||uid(),name:itStr(c.name,80),type:SPORTS[c.type]?c.type:'grp',level:itStr(c.level,40),size:itStr(c.size,10),place:itStr(c.place,60),sched:itStr(c.sched,80),note:itStr(c.note,600),sessions:[]};
  (Array.isArray(c.sessions)?c.sessions:[]).slice(0,300).forEach(s=>{
   if(!s||typeof s!=='object')return;
   const t={id:itId(s.id)||uid(),title:itStr(s.title,80),date:dOk(s.date),dur:itStr(s.dur,6),focus:itStr(s.focus,120),equip:itStr(s.equip,160),note:itStr(s.note,800),type:(typeof s.type==='string'&&SPORTS[s.type])?s.type:null,ex:Array.isArray(s.ex)?s.ex.slice(0,80):[]};
   cleanDay(t);o.sessions.push(t);
  });
  return o;
 }).filter(Boolean);
}
const curCls=()=>(DB.classes||[]).find(c=>c.id===UI.clid);
const curSes=()=>{const c=curCls();return c&&c.sessions.find(s=>s.id===UI.csid)};
function syncSes(){const s=curSes(),vc=UI.cvc&&UI.cvc();if(s&&vc)s.type=vc.plan.dt[0]||null}
function classesView(){
 if(UI.csid&&curSes())return sessionView();
 if(UI.clid&&curCls())return classView();
 UI.clid=null;UI.csid=null;UI.cvc=null;
 const L=DB.classes||[];
 return shell('کلاس‌ها','تمرین گروهی',`<div class="pad">${L.map(c=>`<div class="card tap" data-gf-class="clOpen" data-gf-id="${esc(c.id)}"><div class="rowb"><b>${esc(c.name||'بدون نام')}</b><span class="chip">${esc((SPORTS[c.type]||SPORTS.grp).n)}</span></div><p class="mut sm" style="margin-top:4px">${fa(c.sessions.length)} جلسه${c.sched?' · '+esc(c.sched):''}${c.level?' · '+esc(c.level):''}</p></div>`).join('')||'<div class="empty">هنوز کلاسی نساخته‌ای. مثلاً «فیتنس بانوان» یا «TRX صبح».</div>'}<button class="btn pri" data-gf-class="clAdd">+ کلاس جدید</button></div>`,'',"classes");
}
A.clAdd=()=>{DB.classes=DB.classes||[];if(DB.classes.length>=60)return toast('حداکثر ۶۰ کلاس');const c={id:uid(),name:'کلاس جدید',type:'grp',level:'',size:'',place:'',sched:'',note:'',sessions:[]};DB.classes.push(c);save();go({screen:'classes',clid:c.id,csid:null})};
A.clOpen=id=>go({screen:'classes',clid:id,csid:null});
A.clClose=()=>{UI.cvc=null;go({clid:null,csid:null})};
A.clSet=(k,v)=>{const c=curCls();if(!c)return;if(k==='type')c.type=SPORTS[v]?v:'grp';else if(k==='name')c.name=itStr(v,80);else if(k==='level')c.level=itStr(v,40);else if(k==='size')c.size=itStr(v,10);else if(k==='place')c.place=itStr(v,60);else if(k==='sched')c.sched=itStr(v,80);else if(k==='note')c.note=itStr(v,600);save();if(k==='type')render()};
A.clDel=()=>{if(!confirm('این کلاس و همهٔ جلسه‌هایش حذف شود؟'))return;DB.classes=DB.classes.filter(c=>c.id!==UI.clid);save();go({clid:null,csid:null,cvc:null})};
function classView(){
 const c=curCls(),F=(l,k,v,ph)=>fld(l,`<input value="${esc(v)}" placeholder="${esc(ph||'')}" data-gf-class="clSet" data-gf-field="${k}">`);
 const ss=c.sessions.map((s,i)=>`<div class="card"><div class="rowb"><b style="cursor:pointer" data-gf-class="csOpen" data-gf-id="${esc(s.id)}">${fa(i+1)}. ${esc(s.title||'جلسه بدون عنوان')}</b><span class="acts"><button data-gf-class="csMv" data-gf-id="${esc(s.id)}" data-gf-dir="-1">↑</button><button data-gf-class="csMv" data-gf-id="${esc(s.id)}" data-gf-dir="1">↓</button></span></div><div class="wrap" style="margin:6px 0">${s.date?`<span class="chip">${jdate(s.date)}</span>`:''}${s.dur?`<span class="chip">${fa(s.dur)} دقیقه</span>`:''}<span class="chip">${fa(s.ex.length)} حرکت</span>${s.type?`<span class="chip or">${esc(SPORTS[s.type].n)}</span>`:''}${s.focus?`<span class="chip">${esc(s.focus)}</span>`:''}</div><div class="g3"><button class="btn pri sm" style="margin:0;width:100%" data-gf-class="csOpen" data-gf-id="${esc(s.id)}">باز کردن</button><button class="btn sm" style="margin:0;width:100%" data-gf-class="csDup" data-gf-id="${esc(s.id)}">کپی</button><button class="btn danger sm" style="margin:0;width:100%" data-gf-class="csDel" data-gf-id="${esc(s.id)}">حذف</button></div></div>`).join('');
 return shell(esc(c.name||'کلاس'),'تمرین گروهی',`<div class="pad">
  <div class="card"><h3>مشخصات کلاس</h3>${F('نام کلاس','name',c.name)}${fld('نوع کلاس',`<select data-gf-class="clSet" data-gf-field="type">${Object.keys(SPORTS).map(k=>`<option value="${k}"${k===c.type?' selected':''}>${SPORTS[k].n}</option>`).join('')}</select>`)}<div class="g2">${F('سطح','level',c.level,'مبتدی / متوسط')}${F('ظرفیت','size',c.size,'نفر')}</div>${F('زمان برگزاری','sched',c.sched,'مثلاً شنبه و دوشنبه ۱۸:۰۰')}${F('مکان','place',c.place)}${fld('توضیح',`<textarea rows="2" data-gf-class="clSet" data-gf-field="note">${esc(c.note)}</textarea>`)}</div>
  <h3 style="margin:14px 0 8px">جلسه‌ها (${fa(c.sessions.length)})</h3>${ss||'<div class="empty sm">هنوز جلسه‌ای ننوشته‌ای.</div>'}
  <button class="btn pri" data-gf-class="csAdd">+ جلسهٔ جدید</button><button class="btn danger" data-gf-class="clDel">حذف کلاس</button></div>`,'',"class");
}
A.csAdd=()=>{const c=curCls();if(c.sessions.length>=300)return toast('حداکثر ۳۰۰ جلسه');const s={id:uid(),title:'جلسه '+fa(c.sessions.length+1),date:'',dur:'60',focus:'',equip:'',note:'',type:null,ex:[]};c.sessions.push(s);save();A.csOpen(s.id)};
A.csMv=(id,d)=>{const a=curCls().sessions,i=a.findIndex(s=>s.id===id),j=i+d;if(i<0||j<0||j>=a.length)return;const t=a[i];a[i]=a[j];a[j]=t;save();render()};
A.csDup=id=>{const c=curCls(),s=c.sessions.find(x=>x.id===id);if(!s)return;const n=clone(s);n.id=uid();n.title=(s.title||'جلسه')+' (کپی)';n.date='';n.ex.forEach(e=>{e.id=uid()});c.sessions.splice(c.sessions.indexOf(s)+1,0,n);save();render();toast('کپی شد')};
A.csDel=id=>{if(!confirm('این جلسه حذف شود؟'))return;const c=curCls();c.sessions=c.sessions.filter(s=>s.id!==id);save();render()};
A.csOpen=id=>{
 const cl=curCls(),s=cl&&cl.sessions.find(x=>x.id===id);if(!s)return;
 s.ex=Array.isArray(s.ex)?s.ex:[];
 const plan={id:s.id,title:s.title,prog:0,rir:0,dl:0,days:[s.title||'جلسه'],weeks:[[s]],dt:[s.type||null]};
 const vc={id:'vc',name:cl.name,sport:cl.type,plan,diet:{meals:[]},corr:{items:[],note:''},forms:[],anoms:[]};
 UI.cvc=()=>vc;UI.w=0;UI.d=0;UI.nsys=null;go({screen:'classes',csid:id});
};
A.csClose=()=>{UI.cvc=null;go({csid:null})};
A.csSet=(k,v)=>{const s=curSes();if(!s)return;
 if(k==='title'){s.title=itStr(v,80);const vc=UI.cvc&&UI.cvc();if(vc){vc.plan.title=s.title;vc.plan.days[0]=s.title||'جلسه'}}
 else if(k==='date')s.date=dOk(v);else if(k==='dur')s.dur=itStr(en(v).replace(/[^\d]/g,''),4);else if(k==='focus')s.focus=itStr(v,120);else if(k==='equip')s.equip=itStr(v,160);else if(k==='note')s.note=itStr(v,800);
 save();};
function blkSel(e,i){
 const b=`c.plan.weeks.${UI.w}.${UI.d}.ex.${i}.blk`;
 return `<div class="blkrow"><label>بخش جلسه</label>${sel(b,e.blk||'',[['','بدنه اصلی']].concat(BLK.filter(x=>x!=='بدنه اصلی').map(x=>[x,x])))}</div>`;
}
function withBlk(html,e,i){return html.replace(/<\/div>\s*$/,blkSel(e,i)+'</div>')}
function addExCard(){
 const sp=SPORTS[dayKey()],nsys=(UI.nsys&&sp.sys.indexOf(UI.nsys)>=0)?UI.nsys:sp.sys[0],ns=SYS[nsys];
 return `<div class="card"><h3>افزودن حرکت</h3>${fld('سیستم تمرینی',`<select data-gf-plan="new-system">${sp.sys.map(k=>`<option value="${k}"${k===nsys?' selected':''}>${SYS[k].n}</option>`).join('')}</select>`)}<p class="mut sm" style="margin-bottom:10px">${ns.h}</p><button class="btn pri" style="margin:0" data-gf-plan="add-ex">${ns.g?'+ افزودن گروه ('+fa(ns.g)+' حرکت)':'+ افزودن حرکت'}</button></div>`;
}
function sessionView(){
 const cl=curCls(),s=curSes(),c=C();
 UI.w=0;UI.d=0;
 const F=(l,k,v,ph,t)=>fld(l,`<input${t?` type="${t}"`:''} value="${esc(v)}" placeholder="${esc(ph||'')}" data-gf-class="csSet" data-gf-field="${k}">`);
 return shell(esc(s.title||'جلسه'),esc(cl.name),`<div class="pad">
  <div class="card"><h3>مشخصات جلسه</h3>${F('عنوان','title',s.title)}<div class="g2">${F('تاریخ','date',s.date,'','date')}${F('مدت (دقیقه)','dur',s.dur)}</div>${F('تمرکز جلسه','focus',s.focus,'مثلاً کل بدن، پایین‌تنه، هوازی')}${F('تجهیزات','equip',s.equip,'مثلاً TRX، دمبل، باکس')}${fld('یادداشت',`<textarea rows="2" data-gf-class="csSet" data-gf-field="note">${esc(s.note)}</textarea>`)}${dayTypeField(c)}</div>
  ${s.ex.map((e,i)=>withBlk(exCard(e,i),e,i)).join('')||'<div class="empty sm">حرکتی اضافه نشده</div>'}
  ${dayExtras(c)}${addExCard()}
  <div class="card"><h3>خروجی</h3><p class="mut sm" style="margin-bottom:8px">برای ارسال در گروه تلگرام یا واتس‌اپ، چاپ یا ذخیره PDF.</p><div class="g3"><button class="btn sm" style="margin:0;width:100%" data-gf-class="csText" data-gf-value="copy">کپی متن</button><button class="btn sm" style="margin:0;width:100%" data-gf-class="csText" data-gf-value="share">ارسال</button><button class="btn pri sm" style="margin:0;width:100%" data-gf-class="csPdf">PDF</button></div></div></div>`,'',"session");
}
/* ---------- output ---------- */
function exDetail(e){
 const k=kindOf(e),sy=SYS[e.sys]||SYS.st,KD=KIND[k]||KIND.str,p=[];
 if(k==='wod'){
  ensureWod(e);const W=e.wod;p.push(sy.n);
  if(num(W.cap))p.push(((e.sys==='wamrap'||e.sys==='wemom')?'مدت ':'سقف ')+fa(num(W.cap))+' دقیقه');
  if(num(W.rounds))p.push(fa(num(W.rounds))+' دور');if(W.scheme)p.push(en(W.scheme));if(num(W.rest))p.push('استراحت '+fa(num(W.rest))+' ث');
  const mv=W.mv.filter(m=>m.n).map(m=>'   • '+(m.r?m.r+' ':'')+m.n+(m.w?' ('+m.w+')':''));
  return p.join(' · ')+(mv.length?'\n'+mv.join('\n'):'')+(W.sc?'\n   Scaled: '+W.sc:'');
 }
 if(k==='str'||k==='bw'){
  p.push((isPy(e)?fa(nSets(e)):fa(num(e.sets)||1))+' ست × '+en(e.reps||'—'));
  if(e.tempo)p.push('تمپو '+en(e.tempo));
  if(num(e.weight))p.push(k==='str'?'وزنه '+fa(num(e.weight))+' kg':'سطح '+fa(num(e.weight)));
  if(num(e.rest))p.push('استراحت '+fa(e.rest)+' ث');
 }else KD.f.forEach(([f,l])=>{const v=e[f];if(v===''||v==null||(f==='rest'&&!num(v)))return;p.push(l+' '+fa(v))});
 (sy.x||[]).forEach(([f,l])=>{if(num(e[f])>0)p.push(l+' '+fa(e[f]))});
 return p.join(' · ');
}
function sesText(cl,s){
 const L=['📋 '+(cl.name||'کلاس')+' — '+(s.title||'جلسه')];
 const meta=[];if(s.date)meta.push('📅 '+jdate(s.date));if(s.dur)meta.push('⏱ '+fa(s.dur)+' دقیقه');if(s.focus)meta.push('🎯 '+s.focus);
 if(meta.length)L.push(meta.join('   '));if(s.equip)L.push('🧰 تجهیزات: '+s.equip);
 BLK.forEach(b=>{
  const list=s.ex.filter(e=>(e.blk||'بدنه اصلی')===b);if(!list.length)return;
  L.push('','— '+b+' —');let n=0;
  dayBlocks({ex:list}).forEach(m=>{
   if(m.length>1||m[0].g){const sy=SYS[m[0].sys]||SYS.st;L.push(sy.n+' (گروه '+m[0].g+')');m.forEach(e=>{L.push('   • '+(e.name||'حرکت')+(exDetail(e)?' — '+exDetail(e):''))})}
   else{n++;const e=m[0],d=exDetail(e);L.push(fa(n)+') '+(e.name||'حرکت')+(d?' — '+d:''))}
  });
 });
 if(s.note)L.push('','📝 '+s.note);
 return L.join('\n');
}
A.csText=async mode=>{
 const cl=curCls(),s=curSes();if(!s||!s.ex.length)return toast('اول حرکتی اضافه کن');
 const t=sesText(cl,s);
 if(mode==='share'&&navigator.share){try{await navigator.share({text:t});return}catch(e){if(e&&e.name==='AbortError')return}}
 try{await navigator.clipboard.writeText(t);toast('متن جلسه کپی شد')}catch(e){prompt('متن را کپی کن',t)}
};
function sesPdfHTML(cl,s){
 const src={stu:false};
 let h=`<div class="pdf"><div class="ph"><div class="pbr">${MARK}<div><div class="pw" dir="ltr"><span style="font-weight:300">Grow</span><b>Fit</b></div><div class="pst">برنامهٔ کلاس گروهی</div></div></div><div class="pcl"><b>${esc(cl.name||'')}</b><span>${esc(s.title||'')}</span><span>${s.date?jdate(s.date):jdate(iso())}</span></div></div>`;
 const meta=[];if(s.dur)meta.push('مدت: '+fa(s.dur)+' دقیقه');if(cl.level)meta.push('سطح: '+esc(cl.level));if(s.focus)meta.push('تمرکز: '+esc(s.focus));if(s.equip)meta.push('تجهیزات: '+esc(s.equip));
 if(meta.length)h+=`<div class="pnote2">${meta.join(' | ')}</div>`;
 BLK.forEach(b=>{const list=s.ex.filter(e=>(e.blk||'بدنه اصلی')===b);if(list.length)h+=pdfDay({ex:list},0,{desc:true},src,b)});
 if(s.note)h+=`<div class="pnote2">${esc(s.note)}</div>`;
 return h+'</div>';
}
A.csPdf=()=>{
 const cl=curCls(),s=curSes();if(!s||!s.ex.length)return toast('اول حرکتی اضافه کن');
 $('#printroot').innerHTML=sesPdfHTML(cl,s);
 const old=document.title;document.title='GrowFit-'+(cl.name||'class')+'-'+iso();
 setTimeout(()=>{try{window.print()}catch(e){toast('چاپ در این مرورگر پشتیبانی نمی‌شود')}setTimeout(()=>{document.title=old},1500)},250);
};

// Explicit group class commands: IDs, fields and movement directions are inert data.
const gfClassRoots = new WeakSet();
function gfInstallClassBindings(root){
 if(!root||gfClassRoots.has(root))return;
 gfClassRoots.add(root);
 const validId=id=>typeof id==='string'&&id!==''&&!['__proto__','constructor','prototype'].includes(id);
 function dispatch(event){
  const el=event.target?.closest?.('[data-gf-class]');
  if(!el||!root.contains(el)||el.disabled||DB.role!=='coach'||UI.screen!=='classes')return;
  const a=el.dataset.gfClass,id=el.dataset.gfId,field=el.dataset.gfField,value=el.value;
  const c=curCls(),s=curSes();
  const list=!UI.clid&&!UI.csid,detail=!!c&&!UI.csid,session=!!c&&!!s&&!!UI.csid;
  if(list){
   if(event.type!=='click')return;
   if(a==='clAdd')A.clAdd();
   if(a==='clOpen'&&validId(id)&&(DB.classes||[]).some(x=>x&&x.id===id))A.clOpen(id);
   return;
  }
  if(detail){
   if(event.type==='change'&&a==='clSet'&&typeof value==='string'&&(['name','level','size','place','sched','note'].includes(field)||(field==='type'&&Object.hasOwn(SPORTS,value)))){A.clSet(field,value);return}
   if(event.type!=='click')return;
   if(a==='csAdd'){A.csAdd();return}
   if(a==='clDel'){A.clDel();return}
   if(!validId(id)||!Array.isArray(c.sessions))return;
   const i=c.sessions.findIndex(x=>x&&x.id===id);if(i<0)return;
   switch(a){
    case 'csOpen': A.csOpen(id);break;
    case 'csDup': A.csDup(id);break;
    case 'csDel': A.csDel(id);break;
    case 'csMv': {
     const d=el.dataset.gfDir;if(!['-1','1'].includes(d))break;
     const j=i+Number(d);if(j>=0&&j<c.sessions.length)A.csMv(id,Number(d));break;
    }
   }
   return;
  }
  if(!session)return;
  if(event.type==='change'&&a==='csSet'&&typeof value==='string'&&['title','date','dur','focus','equip','note'].includes(field)){A.csSet(field,value);return}
  if(event.type!=='click')return;
  if(a==='csText'&&['copy','share'].includes(el.dataset.gfValue))A.csText(el.dataset.gfValue);
  if(a==='csPdf')A.csPdf();
 }
 for(const type of ['click','change'])root.addEventListener(type,dispatch);
}

TX_READY=true;
