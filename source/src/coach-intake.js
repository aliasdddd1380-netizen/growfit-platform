/* ===== intake forms: waiting list, history, comparison, link + QR (coach side) ===== */
const IT2ANOM={1:'لوردوز (گودی کمر)',2:'کایفوز (قوز پشتی)',3:'اسکولیوز (کج‌پشتی)',4:'سر به جلو',5:'شانه گرد',6:'زانوی پرانتزی (واروس)',7:'زانوی ضربدری (والگوس)',8:'پای صاف',9:'عدم تقارن لگن'};
const sameDay=(x,y)=>x.d<y.d?-1:x.d>y.d?1:x.created-y.created;
const allForms=()=>[].concat(DB.pending||[],...DB.clients.map(c=>c.forms||[]));
function similarClient(f){
 const ph=normPhone(f.a.phone),nm=f.a.name.replace(/\s+/g,'');
 return DB.clients.find(c=>(c.forms||[]).some(x=>f.pid&&x.pid===f.pid))
  ||(ph.length>=10&&DB.clients.find(c=>normPhone(c.phone)===ph))
  ||DB.clients.find(c=>(c.name||'').replace(/\s+/g,'')===nm)||null;
}
/* returns 'ok' | 'dup' | error text. cid = attach straight to that student, otherwise waiting list */
function intakeImport(raw,cid){
 const r=itClean(raw);if(!r.ok)return r.err;
 const f=r.data;
 if(allForms().some(x=>x.id===f.id))return 'dup';
 if(cid){const c=DB.clients.find(x=>x.id===cid);if(!c)return 'شاگرد پیدا نشد';c.forms=c.forms||[];c.forms.push(f);c.forms.sort(sameDay)}
 else{DB.pending=DB.pending||[];DB.pending.push(f)}
 return 'ok';
}
function applyFormToProfile(c,f){
 const a=f.a;['age','weight','waist','hip','neck'].forEach(k=>{if(a[k]!=='')c[k]=a[k]});
 if(a.sex)c.sex=a.sex;if(a.height!=='')c.height=a.height;if(a.act)c.activity=a.act;if(a.goal)c.goal=a.goal;if(a.phone&&!c.phone)c.phone=a.phone;
 c.anoms=c.anoms||[];a.anoms.forEach(i=>{const n=IT2ANOM[i];if(n&&c.anoms.indexOf(n)<0)c.anoms.push(n)});
 if(a.anomOther&&(c.anomNote||'').indexOf(a.anomOther)<0)c.anomNote=((c.anomNote?c.anomNote+'\n':'')+a.anomOther).slice(0,600);
 if(a.sport&&SPORTS[a.sport])c.sport=a.sport;
}
const newestForm=c=>(c.forms||[]).slice().sort(sameDay).pop();
/* ---- reading helpers ---- */
const FL={name:'نام',phone:'موبایل',sex:'جنسیت',age:'سن',height:'قد',weight:'وزن',waist:'دور کمر',hip:'دور باسن',neck:'دور گردن',act:'فعالیت روزانه (غیرورزشی)',goal:'هدف',stress:'استرس روزانه',trainHist:'سابقه تمرین',dietHist:'سابقه رژیم',job:'شغل',illness:'سابقه بیماری',injury:'سابقه آسیب یا جراحی',meds:'داروی مصرفی',sleep:'ساعت خواب',wake:'ساعت بیداری',mealLimit:'محدودیت ساعتی وعده',anoms:'ناهنجاری‌ها',anomOther:'ناهنجاری دیگر',pkg:'پلن درخواستی',code:'کد تخفیف'};
function parqYes(f){const c=f&&f.a&&f.a.consent;if(!c)return [];return IT_PARQ.map((q,i)=>c.parq['p'+(i+1)]==='y'?i+1:0).filter(Boolean)}
function consentBox(f){
 const c=f.a.consent,hd='<div style="margin-top:12px;padding-top:10px;border-top:1px solid var(--line)">';
 if(!c)return hd+'<div class="kv"><span>رضایت‌نامه</span><b style="color:var(--or)">ندارد (فرم قدیمی)</b></div></div>';
 const y=parqYes(f),t=c.ts?new Date(c.ts).toLocaleTimeString('fa-IR-u-nu-arabext',{timeZone:'Asia/Tehran',hour:'2-digit',minute:'2-digit'}):'';
 return hd+`<div class="kv"><span>رضایت‌نامه</span><b style="color:var(--ok)">✓ تأیید شد</b></div><div class="kv"><span>امضا (نام تایپ‌شده)</span><b>${esc(c.sig)}</b></div><div class="kv"><span>زمان</span><b>${c.ts?jdate(itIso(new Date(c.ts)))+' '+t:'—'}</b></div>
 ${y.length?`<p style="color:var(--or);margin:8px 0 4px;font-weight:700">⚠ پاسخ «بله» به ${fa(y.length)} پرسش سلامت. قبل از شروع تمرین نظر پزشک را بگیر:</p>${y.map(i=>`<p class="mut sm" style="margin:2px 0">${fa(i)}. ${esc(IT_PARQ[i-1])}</p>`).join('')}`:'<div class="kv"><span>غربالگری سلامت</span><b>همه «خیر»</b></div>'}</div>`;
}
function formDetail(f){
 const a=f.a,U={weight:'kg',height:'cm',waist:'cm',hip:'cm',neck:'cm',age:'سال'};
 const val=k=>{
  const v=a[k];if(v===''||v==null||(Array.isArray(v)&&!v.length))return '';
  if(k==='sex')return v==='m'?'مرد':'زن';if(k==='act')return IT_ACT[v];if(k==='goal')return IT_GOAL[v];if(k==='stress')return IT_STRESS[v];
  if(k==='anoms')return v.map(i=>fa(i)+'. '+IT_ANOMS[i]).join('، ');
  if(U[k])return fnum(v)+' '+U[k];
  if(k==='phone'||k==='sleep'||k==='wake')return fa(v);
  return v;
 };
 const bf=itBodyFat(a),extra=bf?`<div class="kv"><span>چربی تخمینی (فرمول دورها)</span><b>٪${fnum(bf)}</b></div>`:'';
 return sportRows(a)+Object.keys(FL).map(k=>{const v=val(k);return v===''?'':`<div class="kv"><span>${FL[k]}</span><b style="font-weight:600;overflow-wrap:anywhere">${esc(v)}</b></div>`}).join('')+extra+consentBox(f);
}
/* ---- comparison (used by the coach and, via bodyHist, by the student) ---- */
function formRows(c){return (c.forms||[]).slice().sort(sameDay).map(f=>({id:f.id,d:f.d,w:f.a.weight,waist:f.a.waist,hip:f.a.hip,neck:f.a.neck,h:f.a.height,sx:f.a.sex}))}
function cmpCard(rows,goal,title){
 if(!rows.length)return '';
 const M=rows.map(r=>({w:r.w===''?null:r.w,waist:r.waist===''?null:r.waist,hip:r.hip===''?null:r.hip,neck:r.neck===''?null:r.neck,
  whr:r.waist&&r.hip?r.waist/r.hip:null,bmi:r.w&&r.h?r.w/Math.pow(r.h/100,2):null,bf:itBodyFat({sex:r.sx,height:r.h,waist:r.waist,neck:r.neck,hip:r.hip})}));
 const defs=[['w','وزن (kg)',goal==='cut'?'d':goal==='bulk'?'u':'k'],['waist','دور کمر (cm)','d'],['hip','دور باسن (cm)','n'],['neck','دور گردن (cm)','n'],['whr','کمر ÷ باسن','d'],['bmi','BMI','n'],['bf','چربی تخمینی ٪','d']];
 const fmt=(v,k)=>v==null?'—':k==='whr'?fnum(Math.round(v*100)/100):fnum(v);
 const delta=(a,b,mode,k)=>{
  if(a==null||b==null)return '';const dv=Math.round((b-a)*100)/100;if(!dv)return '<small class="mut">بدون تغییر</small>';
  const up=dv>0,good=mode==='d'?!up:mode==='u'?up:mode==='k'?Math.abs(b-a)<1:null;
  const col=good==null?'var(--mut)':good?'var(--ok)':'var(--or)';
  return `<small style="color:${col}" dir="ltr">${up?'▲':'▼'} ${fnum(Math.abs(dv))}</small>`;
 };
 const head=rows.map(r=>`<th>${jdate(r.d,{day:'numeric',month:'short'})}</th>`).join('');
 const body=defs.filter(([k])=>M.some(m=>m[k]!=null)).map(([k,l,mode])=>{
  const cells=M.map((m,i)=>`<td>${fmt(m[k],k)}${i?delta(M[i-1][k],m[k],mode,k):''}</td>`).join('');
  const first=M.find(m=>m[k]!=null),last=M.slice().reverse().find(m=>m[k]!=null);
  const tot=M.length>1&&first&&last&&first!==last?delta(first[k],last[k],mode,k):'';
  return `<tr><th>${l}</th>${cells}<td class="tot">${tot||'—'}</td></tr>`;
 }).join('');
 const ch=(k,l,c)=>M.filter(m=>m[k]!=null).length>1?`<div class="card"><h3>${l}</h3>${line([{v:M.map(m=>m[k]),c}])}</div>`:'';
 return `<div class="card"><h3>${title||'مقایسهٔ فرم‌ها'}</h3><div class="scroll"><table class="cmp"><tr><th></th>${head}<th>کل تغییر</th></tr>${body}</table></div>
 <p class="mut sm" style="margin-top:8px">فلش سبز یعنی تغییر در جهت هدف. چربی تخمینی با فرمول دورهای بدن حساب می‌شود و فقط برای دیدن روند است، نه جایگزین اندازه‌گیری دقیق.</p></div>
 ${ch('w','نمودار وزن از فرم‌ها','#C6F432')}${ch('waist','نمودار دور کمر از فرم‌ها','#22d3ee')}`;
}
/* ---- waiting list (home screen) ---- */
function pendingBlock(){
 const P=(DB.pending||[]).slice().sort((a,b)=>b.created-a.created);
 const paste=UI.paste?`<div class="card"><h3>چسباندن کد فرم</h3><p class="mut sm" style="margin-bottom:8px">اگر شاگرد به‌جای فایل، کد متنی فرم (شروع با GF1:) را فرستاده، همین‌جا بچسبان.</p><textarea id="itPaste" rows="4" dir="ltr" placeholder="GF1:..."></textarea><div class="g2" style="margin-top:8px"><button class="btn pri sm" style="width:100%" data-gf-intake="paste">ثبت فرم</button><button class="btn sm" style="width:100%" data-gf-intake="paste-close">بستن</button></div></div>`:'';
 const list=P.map(f=>{const sm=similarClient(f);return `<div class="card"><div class="rowb"><div style="min-width:0"><b>${esc(f.a.name)}</b><div class="wrap" style="margin:2px 0 0"><span class="chip">${esc(IT_GOAL[f.a.goal]||'بدون هدف')}</span><span class="chip">${fnum(f.a.weight)} kg</span><span class="chip">${jdate(f.d,{day:'numeric',month:'long'})}</span>${sm?`<span class="chip or">شاگرد قبلی: ${esc(sm.name||'بدون نام')}</span>`:''}${f.a.anoms.length?`<span class="chip">${fa(f.a.anoms.length)} ناهنجاری</span>`:''}${parqYes(f).length?'<span class="chip or">⚠ پرسش سلامت</span>':''}${f.a.consent?'':'<span class="chip">بدون رضایت‌نامه</span>'}${f.a.pkg?`<span class="chip">${esc(f.a.pkg)}</span>`:''}</div></div><button class="btn sm" data-gf-intake="pending-view" data-gf-id="${esc(f.id)}">مشاهده</button></div>
  <div class="g2" style="margin-top:10px">${sm?`<button class="btn pri sm" style="width:100%" data-gf-intake="pending-attach" data-gf-id="${esc(f.id)}" data-gf-target="${esc(sm.id)}">افزودن به ${esc((sm.name||'شاگرد').slice(0,14))}</button>`:`<button class="btn pri sm" style="width:100%" data-gf-intake="pending-create" data-gf-id="${esc(f.id)}">ساخت پروفایل شاگرد</button>`}<button class="btn danger sm" style="width:100%" data-gf-intake="pending-delete" data-gf-id="${esc(f.id)}">حذف</button></div></div>`}).join('');
 return `<div class="rowb" style="margin:6px 0 8px"><h3 style="margin:0">فرم‌های در انتظار ${P.length?`<span class="chip or">${fa(P.length)}</span>`:''}</h3></div>${list||'<div class="empty sm">فرمی در انتظار نیست. وقتی شاگرد فرم را فرستاد، فایلش را وارد کن تا اینجا بیاید.</div>'}${paste}
 <div class="g2"><button class="btn pri" style="margin:0" data-gf-intake="pick">وارد کردن فایل فرم</button><button class="btn" style="margin:0" data-gf-intake="paste-toggle">چسباندن کد متنی</button></div>
 <button class="btn" data-gf-intake="form-link">لینک و QR فرم برای شاگردان</button><div style="height:6px"></div>`;
}
function pformView(){
 const f=(DB.pending||[]).find(x=>x.id===UI.pfid);
 if(!f){UI.screen=null;return clientsView()}
 const sm=similarClient(f);
 return shell('فرم '+esc(f.a.name),jdate(f.d),`<div class="pad"><div class="card">${formDetail(f)}</div>
  <button class="btn pri" data-gf-intake="pending-create" data-gf-id="${esc(f.id)}">ساخت پروفایل شاگرد جدید</button>
  ${DB.clients.length?`<div class="card"><h3>افزودن به شاگرد موجود</h3>${sm?`<p class="mut sm" style="margin-bottom:8px">پیشنهاد: ${esc(sm.name||'بدون نام')}</p>`:''}<select id="itTarget">${DB.clients.map(c=>`<option value="${c.id}"${sm&&sm.id===c.id?' selected':''}>${esc(c.name||'بدون نام')}</option>`).join('')}</select><button class="btn" style="margin:10px 0 0" data-gf-intake="pending-attach" data-gf-id="${esc(f.id)}">افزودن به این شاگرد</button></div>`:''}
  <button class="btn danger" data-gf-intake="pending-delete" data-gf-id="${esc(f.id)}">حذف فرم</button></div>`,'',"pending");
}
/* ---- per-student forms tab ---- */
function formsTab(c){
 c.forms=c.forms||[];const F=c.forms.slice().sort(sameDay).reverse();
 const up=`<div class="card"><h3>آپلود فرم این شاگرد</h3><p class="mut sm" style="margin-bottom:10px">فایل فرم را وارد کن. فرم‌های قبلی پاک نمی‌شوند و همه برای مقایسه می‌مانند.</p><div class="g2"><button class="btn pri" style="margin:0" data-gf-intake="pick">وارد کردن فایل فرم</button><button class="btn" style="margin:0" data-gf-intake="paste-toggle">چسباندن کد متنی</button></div>
  ${UI.paste?`<textarea id="itPaste" rows="4" dir="ltr" placeholder="GF1:..." style="margin-top:10px"></textarea><button class="btn pri sm" style="margin:8px 0 0;width:100%" data-gf-intake="paste">ثبت فرم</button>`:''}</div>`;
 const items=F.map((f,i)=>{const open=UI.fx===f.id;return `<div class="card"><div class="rowb"><div><b>${jdate(f.d)}</b><div class="wrap" style="margin:2px 0 0"><span class="chip">${fnum(f.a.weight)} kg</span>${f.a.waist!==''?`<span class="chip">کمر ${fnum(f.a.waist)}</span>`:''}${i===0?'<span class="chip or">آخرین فرم</span>':''}</div></div><button class="btn sm" data-gf-intake="form-toggle" data-gf-id="${esc(f.id)}">${open?'بستن':'پاسخ‌ها'}</button></div>
  ${open?`<div style="margin-top:8px">${formDetail(f)}</div>`:''}
  <div class="g2" style="margin-top:10px"><button class="btn sm" style="width:100%" data-gf-intake="form-apply" data-gf-id="${esc(f.id)}">اعمال روی پروفایل</button><button class="btn danger sm" style="width:100%" data-gf-intake="form-delete" data-gf-id="${esc(f.id)}">حذف فرم</button></div></div>`}).join('');
 return up+(F.length?cmpCard(formRows(c),c.goal,'مقایسهٔ تغییرات بدن')+`<h3 style="margin:14px 0 8px">فرم‌های ثبت‌شده (${fa(F.length)})</h3>`+items:'<div class="empty">هنوز فرمی برای این شاگرد ثبت نشده.</div>');
}
/* ---- link + QR ---- */
function formCfg(){
 DB.formCfg=DB.formCfg||{};const g=DB.formCfg;
 if(g.url==null){try{g.url=/^https?:/.test(location.protocol)?location.href.replace(/[#?].*$/,'').replace(/[^\/]*$/,'')+'form.html':''}catch(e){g.url=''}}
 return g;
}
function formLink(page){
 const g=formCfg();if(!/^https?:\/\/[^\s]+$/i.test(g.url||''))return '';
 const base=page?g.url.replace(/form\.html(?=$|[?#])/,page):g.url;
 const q=[];if(g.n)q.push('n='+encodeURIComponent(g.n));
 const p=itEn(g.p||'').replace(/[^\d+]/g,'');if(p)q.push('c='+p);
 ['tg','ei','bl'].forEach(k=>{const v=(g[k]||'').replace(/[^A-Za-z0-9_]/g,'');if(v)q.push(k+'='+v)});
 {const pk=typeof pkParam==='function'?pkParam():'';if(pk)q.push('pk='+encodeURIComponent(pk))}
 return base+(q.length?(base.indexOf('?')<0?'?':'&')+q.join('&'):'')+(page==='sport.html'&&typeof sportHash==='function'?sportHash():'');
}
function formLinkView(){
 const g=formCfg(),link=formLink();
 let qr='';if(link){try{qr=GFQR.svg(link,{ecc:'M'})}catch(e){qr=''}}
 const f=(l,k,ph,dir)=>fld(l,`<input value="${esc(g[k]||'')}" placeholder="${esc(ph||'')}" ${dir?'dir="ltr" style="text-align:right"':''} data-gf-intake="form-config" data-gf-field="${esc(k)}">`);
 return shell('لینک و QR فرم','برای شاگردان دور',`<div class="pad">
  <div class="card"><h3>آدرس صفحهٔ فرم</h3><p class="mut sm" style="margin-bottom:8px">فایل <b dir="ltr">form.html</b> را کنار برنامه روی GitHub Pages بگذار و آدرس کاملش را اینجا بنویس. مثلاً <span dir="ltr">https://yourname.github.io/growfit/form.html</span></p>${f('آدرس','url','https://...',1)}</div>
  <div class="card"><h3>اطلاعات تو (اختیاری)</h3><p class="mut sm" style="margin-bottom:8px">اینها داخل لینک می‌رود تا بعد از پر کردن فرم، دکمهٔ باز کردن چت تو در واتساپ و تلگرام دیده شود.</p>${f('نام تو','n','مثلاً امیر')}${f('شماره موبایل','p','09...',1)}<div class="g3">${f('یوزرنیم تلگرام','tg','بدون @',1)}${f('یوزرنیم ایتا','ei','بدون @',1)}${f('یوزرنیم بله','bl','بدون @',1)}</div></div>
  ${link?`<div class="card" style="text-align:center"><h3>QR فرم</h3><div class="qrbox">${qr}</div><p class="mut sm" style="margin:8px 0" dir="ltr">${esc(link)}</p><div class="g2"><button class="btn pri sm" style="width:100%" data-gf-intake="form-copy">کپی لینک</button><button class="btn sm" style="width:100%" data-gf-intake="form-share">ارسال لینک</button></div><button class="btn sm" style="width:100%;margin-top:8px" data-gf-intake="form-qr">ذخیرهٔ تصویر QR (برای پوستر یا استوری)</button><p class="mut sm" style="margin-top:8px">هر کسی این QR را با دوربین گوشی اسکن کند، مستقیم فرم را باز می‌کند.</p></div>`:'<div class="empty sm">آدرس را که بنویسی، QR اینجا ساخته می‌شود.</div>'}</div>`,'',"home");
}
/* ---- actions ---- */
A.fcfg=(k,v)=>{const g=formCfg();g[k]=String(v||'').trim().slice(0,300);save();render()};
A.fcopy=async()=>{const l=formLink();try{await navigator.clipboard.writeText(l);toast('لینک کپی شد')}catch(e){prompt('لینک را کپی کن',l)}};
A.fshare=async()=>{const l=formLink();try{if(navigator.share){await navigator.share({title:'فرم گروفیت',text:'فرم اطلاعات گروفیت را پر کن',url:l});return}}catch(e){if(e&&e.name==='AbortError')return}A.fcopy()};
A.fqr=()=>{
 const l=formLink();if(!l)return;let m;try{m=GFQR.matrix(l,'M')}catch(e){return toast('ساخت QR ممکن نشد')}
 const n=m.length,q=4,s=12,cv=document.createElement('canvas');cv.width=cv.height=(n+q*2)*s;const x=cv.getContext('2d');x.fillStyle='#fff';x.fillRect(0,0,cv.width,cv.height);x.fillStyle='#000';
 for(let r=0;r<n;r++)for(let c=0;c<n;c++)if(m[r][c])x.fillRect((c+q)*s,(r+q)*s,s,s);
 cv.toBlob(b=>{const a=document.createElement('a');a.href=URL.createObjectURL(b);a.download='growfit-form-qr.png';document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(a.href),4000);toast('تصویر QR ذخیره شد')},'image/png');
};
A.itPick=cid=>{UI.itCid=cid||'';$('#file').click()};
A.itPaste=cid=>{
 const t=($('#itPaste')||{}).value,raw=itDecode(t);if(!raw)return toast('کد معتبر پیدا نشد؛ باید با GF1: شروع شود');
 const r=intakeImport(raw,cid||'');UI.paste=false;
 if(r==='ok'){save();toast('فرم ثبت شد');go({})}else{toast(r==='dup'?'این فرم قبلاً وارد شده':r);render()}
};
function itRemovePending(id){DB.pending=(DB.pending||[]).filter(x=>x.id!==id)}
A.itCreate=id=>{
 const f=(DB.pending||[]).find(x=>x.id===id);if(!f)return;const a=f.a;
 const c={id:uid(),name:a.name,phone:a.phone,sex:a.sex,age:a.age,height:a.height,weight:a.weight,waist:a.waist,hip:a.hip,neck:a.neck,activity:a.act||'2',goal:a.goal||'keep',sport:(a.sport&&SPORTS[a.sport])?a.sport:'body',anoms:a.anoms.map(i=>IT2ANOM[i]).filter(Boolean),anomNote:a.anomOther||'',plan:null,diet:{meals:[]},corr:{items:[],note:''},logs:null,forms:[f]};
 finFromForm(c,f);DB.clients.push(c);itRemovePending(id);save();UI.screen=null;go({cid:c.id,ctab:'forms',pfid:null,w:0,d:0,aw:0});toast('پروفایل ساخته شد');
};
A.itAttach=(id,cid)=>{
 const f=(DB.pending||[]).find(x=>x.id===id),c=DB.clients.find(x=>x.id===cid);if(!f||!c)return;
 c.forms=c.forms||[];const newest=newestForm(c),isNew=!newest||sameDay(newest,f)<0;
 const sameP=c.forms.some(x=>f.pid&&x.pid===f.pid);
 if(!sameP&&f.a.name.replace(/\s+/g,'')!==(c.name||'').replace(/\s+/g,'')&&!confirm('نام این فرم ('+f.a.name+') با نام شاگرد ('+(c.name||'بدون نام')+') فرق دارد. باز هم اضافه شود؟'))return;
 c.forms.push(f);c.forms.sort(sameDay);finFromForm(c,f,true);itRemovePending(id);
 if(isNew&&confirm('پروفایل شاگرد با این فرم به‌روز شود؟ (سن، وزن، دورها، سطح فعالیت، هدف و ناهنجاری‌های جدید)'))applyFormToProfile(c,f);
 save();UI.screen=null;go({cid:c.id,ctab:'forms',pfid:null});toast('فرم به '+(c.name||'شاگرد')+' اضافه شد');
};
A.itDelPending=id=>{if(!confirm('این فرم حذف شود؟'))return;itRemovePending(id);save();UI.screen=null;go({pfid:null});toast('فرم حذف شد')};
A.itDel=id=>{
 const c=C();if(!c)return;const f=(c.forms||[]).find(x=>x.id===id);if(!f)return;
 if(!confirm('فرم '+jdate(f.d)+' حذف شود؟ اطلاعات آن از مقایسه و آنالیز هم پاک می‌شود.'))return;
 c.forms=c.forms.filter(x=>x.id!==id);if(UI.fx===id)UI.fx='';save();render();toast('فرم حذف شد');
};
A.itApply=id=>{const c=C(),f=c&&(c.forms||[]).find(x=>x.id===id);if(!f)return;if(!confirm('اطلاعات پروفایل با این فرم جایگزین شود؟'))return;applyFormToProfile(c,f);save();render();toast('پروفایل به‌روز شد')};
/* ---- student side: body history that travels inside the plan file ---- */
function cleanRows(a){return (Array.isArray(a)?a:[]).slice(0,300).map(r=>r&&typeof r==='object'?{id:itId(r.id)||uid(),d:/^\d{4}-\d{2}-\d{2}$/.test(String(r.d))?String(r.d):'',w:itRange(r.w,...IT_LIM.weight),waist:itRange(r.waist,...IT_LIM.waist),hip:itRange(r.hip,...IT_LIM.hip),neck:itRange(r.neck,...IT_LIM.neck),h:itRange(r.h,...IT_LIM.height),sx:r.sx==='f'?'f':'m'}:null).filter(r=>r&&r.d)}
const cleanUrl=u=>/^https:\/\/[^\s"'<>]{4,300}$/i.test(String(u||''))?String(u):'';
function formCard(){
 const u=S().formLink;if(!u)return '';let h='';try{h=new URL(u).hostname}catch(e){return ''}
 return `<div class="card"><h3>ارسال فرم جدید به مربی</h3><p class="mut sm" style="margin-bottom:10px">وزن و دورهای بدنت را به‌روز کن و فرم را دوباره برای مربی بفرست. اگر قبلاً فرم فرستاده باشی، اطلاعات قبلی از قبل پر است.</p><a class="btn pri" style="margin:0;text-align:center;text-decoration:none;display:block" href="${esc(u)}" target="_blank" rel="noopener noreferrer">باز کردن فرم</a><p class="mut sm" style="margin-top:6px" dir="ltr">${esc(h)}</p></div>`;
}
/* backups and imported files are re-validated, so a damaged or edited file can never inject markup */
function reCleanForms(){
 const fix=f=>{const r=itClean({app:'fitplan',kind:'intake',v:(f&&f.v)||1,id:f&&f.id,pid:f&&f.pid,created:f&&f.created,d:f&&f.d,coach:f&&f.coach,a:f&&f.a});return r.ok?r.data:null};
 DB.pending=(Array.isArray(DB.pending)?DB.pending:[]).map(fix).filter(Boolean);
 DB.clients.forEach(c=>{c.forms=(Array.isArray(c.forms)?c.forms:[]).map(fix).filter(Boolean).sort(sameDay)});
}
