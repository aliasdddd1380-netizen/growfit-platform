/* ===== GrowFit business module: pricing, discounts, payments, templates, search, reminders ===== */
const pn=v=>{const s=String(v==null?'':v).replace(/[۰-۹]/g,d=>IT_FD.indexOf(d)).replace(/[٠-٩]/g,d=>d.charCodeAt(0)-1632).replace(/[^\d]/g,'');return s?Math.min(Math.round(Number(s)),1e12):0};
const dOk=d=>/^\d{4}-\d{2}-\d{2}$/.test(String(d||''))&&!isNaN(new Date(d+'T12:00:00'))?String(d):'';
const defBiz=()=>({card:'',holder:'',cur:'تومان',pk:[],codes:[],lastBackup:0});
const biz=()=>DB.biz||(DB.biz=defBiz());
const money=n=>fa(Math.round(n).toLocaleString('en-US')).replace(/,/g,'٬')+' '+(biz().cur==='ریال'?'ریال':'تومان');
const cardFmt=s=>fa(String(s||'').replace(/\D/g,'').replace(/(\d{4})(?=\d)/g,'$1-'));
function normFin(f){
 f=f&&typeof f==='object'?f:{};
 const o={pkg:itId(f.pkg)||'',title:itStr(f.title,80),base:pn(f.base),dt:f.dt==='a'?'a':'p',dv:Math.max(0,Math.min(1e12,Number(f.dv)||0)),dr:itStr(f.dr,80),code:itStr(f.code,24),start:dOk(f.start),end:dOk(f.end),share:['all','dates','none'].indexOf(f.share)>=0?f.share:'dates',pays:[]};
 (Array.isArray(f.pays)?f.pays:[]).slice(0,120).forEach(p=>{if(p&&Number(p.amt)>0)o.pays.push({id:itId(p.id)||uid(),date:dOk(p.date)||iso(),amt:Math.round(Number(p.amt)),note:itStr(p.note,60)})});
 return o;
}
var BIZ_READY=false; /* normDB() also runs once while the script is still loading, before this module's consts exist */
function normBiz(){
 if(!BIZ_READY)return;
 const b=DB.biz&&typeof DB.biz==='object'?DB.biz:defBiz();
 b.card=String(itEn(b.card||'')).replace(/\D/g,'').slice(0,16);b.holder=itStr(b.holder,60);b.cur=b.cur==='ریال'?'ریال':'تومان';b.lastBackup=Number(b.lastBackup)||0;
 b.pk=(Array.isArray(b.pk)?b.pk:[]).slice(0,12).map(p=>p&&typeof p==='object'?{id:itId(p.id)||uid(),name:itStr(String(p.name||'').replace(/[~|]/g,' '),40),weeks:Math.max(0,Math.min(104,parseInt(p.weeks,10)||0)),price:pn(p.price)}:null).filter(p=>p&&p.name);
 b.codes=(Array.isArray(b.codes)?b.codes:[]).slice(0,60).map(c=>c&&typeof c==='object'?{id:itId(c.id)||uid(),code:itStr(c.code,24).toUpperCase().replace(/\s+/g,''),type:c.type==='a'?'a':'p',val:Math.max(0,Number(c.val)||0),exp:dOk(c.exp),max:Math.max(0,parseInt(c.max,10)||0),used:Math.max(0,parseInt(c.used,10)||0)}:null).filter(c=>c&&c.code);
 DB.biz=b;
 DB.templates=(Array.isArray(DB.templates)?DB.templates:[]).filter(t=>t&&t.plan&&Array.isArray(t.plan.weeks)).slice(0,40);
 (DB.clients||[]).forEach(c=>{
  c.fin=c.fin?normFin(c.fin):null;
  c.finHist=(Array.isArray(c.finHist)?c.finHist:[]).slice(-30).map(normFin);
  c.coachNote=itStr(c.coachNote,1500);c.follow=dOk(c.follow);
 });
}
const finOf=c=>c.fin||(c.fin=normFin({}));
function finCalc(c){
 const f=c&&c.fin;if(!f)return null;
 const base=f.base;let d=f.dt==='a'?f.dv:base*Math.min(100,f.dv)/100;d=Math.round(Math.min(base,Math.max(0,d)));
 const fin=base-d,paid=f.pays.reduce((a,p)=>a+p.amt,0),due=Math.max(0,fin-paid),extra=Math.max(0,paid-fin);
 const st=(!base&&!paid)?'none':(due===0?'paid':paid>0?'part':'unpaid');
 const dl=f.end?Math.ceil((new Date(f.end+'T12:00:00')-new Date(iso()+'T12:00:00'))/864e5):null;
 return{base,disc:d,final:fin,paid,due,extra,st,dl};
}
const STL={none:'بدون قیمت',paid:'تسویه',part:'پرداخت ناقص',unpaid:'پرداخت‌نشده'};
function finChip(c){
 const r=finCalc(c);if(!r)return '';let h='';
 if(r.st==='paid')h+='<span class="chip">✓ تسویه</span>';
 else if(r.st==='part'||r.st==='unpaid')h+=`<span class="chip or">بدهی ${money(r.due)}</span>`;
 if(r.dl!=null&&c.plan!==undefined){if(r.dl<0)h+='<span class="chip or">اشتراک تمام شده</span>';else if(r.dl<=7)h+=`<span class="chip or">${fa(r.dl)} روز مانده</span>`}
 return h;
}
/* ---------- package list for the public form ---------- */
function pkParam(){return biz().pk.filter(p=>p.price>0).slice(0,8).map(p=>[p.name,p.weeks,p.price].join('~')).join('|')}
function finFromForm(c,f,onlyIfEmpty){
 const a=f&&f.a;if(!a||(!a.pkg&&!a.code))return;
 if(onlyIfEmpty&&c.fin&&c.fin.base)return;
 const k=biz().pk.find(p=>p.name===a.pkg);
 const fn=finOf(c);
 if(k){fn.pkg=k.id;fn.title=k.name;fn.base=k.price;if(!fn.start)fn.start=iso();if(k.weeks)fn.end=addDays(fn.start,k.weeks*7)}
 if(a.code){const cd=biz().codes.find(x=>x.code===a.code.toUpperCase().replace(/\s+/g,''));if(cd&&codeOk(cd))applyCode(fn,cd)}
}
function codeOk(cd){if(cd.exp&&cd.exp<iso())return false;if(cd.max&&cd.used>=cd.max)return false;return true}
function applyCode(f,cd){
 if(f.code&&f.code!==cd.code){const old=biz().codes.find(x=>x.code===f.code);if(old&&old.used>0)old.used--}
 if(f.code!==cd.code)cd.used++;
 f.code=cd.code;f.dt=cd.type;f.dv=cd.val;f.dr=f.dr||('کد '+cd.code);
}
/* ---------- finance tab ---------- */
function finSumHTML(c){
 const r=finCalc(c),f=c.fin;if(!r)return '';
 const row=(l,v,b)=>`<div class="kv"><span>${l}</span><b${b?` style="color:${b}"`:''}>${v}</b></div>`;
 const sc=r.st==='paid'?'var(--ok)':r.st==='none'?'var(--mut)':'var(--or)';
 return `<div class="card"><div class="rowb"><h3 style="margin:0">خلاصهٔ مالی</h3><span class="chip" style="color:${sc}">${STL[r.st]}</span></div>
 ${row('قیمت پایه',money(r.base))}${r.disc?row('تخفیف'+(f.dt==='p'?' ('+fa(f.dv)+'٪)':''),'− '+money(r.disc),'var(--ok)'):''}${row('مبلغ نهایی',money(r.final))}${row('پرداخت‌شده',money(r.paid))}${row('باقی‌مانده',money(r.due),r.due?'var(--or)':'')}${r.extra?row('اضافه‌پرداخت',money(r.extra)):''}
 ${f.start||f.end?row('مدت اشتراک',(f.start?jdate(f.start):'؟')+' تا '+(f.end?jdate(f.end):'؟')+(r.dl!=null?(r.dl<0?' (تمام شده)':' ('+fa(r.dl)+' روز مانده)'):'')):''}</div>`;
}
function finTab(c){
 const f=finOf(c),B=biz();
 const pk=B.pk.map(p=>`<option value="${esc(p.id)}"${f.pkg===p.id?' selected':''}>${esc(p.name)}${p.price?' — '+money(p.price):''}</option>`).join('');
 const pays=f.pays.slice().sort((a,b)=>a.date<b.date?1:-1).map(p=>`<div class="kv"><span>${jdate(p.date)}${p.note?' · '+esc(p.note):''}</span><b>${money(p.amt)} <a style="color:var(--or);cursor:pointer;margin-inline-start:8px" data-gf-fin="fdelpay" data-gf-id="${esc(p.id)}">حذف</a></b></div>`).join('')||'<div class="empty sm">هنوز پرداختی ثبت نشده</div>';
 const hist=(c.finHist||[]).slice().reverse().map(h=>{const t=h.pays.reduce((a,p)=>a+p.amt,0);return `<div class="kv"><span>${esc(h.title||'دورهٔ قبل')} ${h.start?'· '+jdate(h.start,{month:'short',day:'numeric'}):''}</span><b>${money(t)}</b></div>`}).join('');
 return `<div id="finSum">${finSumHTML(c)}</div>
 <div class="card"><h3>پلن و قیمت</h3>
  ${B.pk.length?fld('انتخاب از پلن‌های تعریف‌شده',`<select data-gf-fin="fpkg"><option value="">سفارشی</option>${pk}</select>`):'<p class="mut sm" style="margin-bottom:8px">پلن آماده نداری؛ از «مالی و قالب‌ها» در صفحهٔ اصلی پلن تعریف کن یا همین‌جا قیمت را دستی بنویس.</p>'}
  ${fld('عنوان',`<input value="${esc(f.title)}" placeholder="مثلاً برنامهٔ ۸ هفته‌ای" data-gf-fin="fset" data-gf-field="title">`)}
  ${fld('قیمت ('+(B.cur)+')',`<input inputmode="numeric" value="${f.base||''}" placeholder="مثلاً 1500000" data-gf-fin="fset" data-gf-field="base">`)}
  <div class="g2">${fld('شروع',`<input type="date" value="${f.start}" data-gf-fin="fset" data-gf-field="start">`)}${fld('پایان',`<input type="date" value="${f.end}" data-gf-fin="fset" data-gf-field="end">`)}</div>
  ${fld('نمایش در برنامهٔ شاگرد',`<select data-gf-fin="fset" data-gf-field="share"><option value="dates"${f.share==='dates'?' selected':''}>فقط تاریخ اشتراک</option><option value="all"${f.share==='all'?' selected':''}>تاریخ و مبلغ‌ها</option><option value="none"${f.share==='none'?' selected':''}>هیچ‌چیز</option></select>`)}</div>
 <div class="card"><h3>تخفیف</h3>
  <div class="wrap" style="margin-bottom:10px">${[5,10,15,20,30].map(n=>`<button class="tb" data-gf-fin="fdisc" data-gf-value="${n}">${fa(n)}٪</button>`).join('')}<button class="tb" data-gf-fin="fdisc" data-gf-value="0">بدون تخفیف</button></div>
  <div class="g2">${fld('نوع',`<select data-gf-fin="fset" data-gf-field="dt"><option value="p"${f.dt==='p'?' selected':''}>درصد</option><option value="a"${f.dt==='a'?' selected':''}>مبلغ ثابت</option></select>`)}${fld('مقدار',`<input inputmode="decimal" value="${f.dv||''}" data-gf-fin="fset" data-gf-field="dv">`)}</div>
  ${fld('دلیل تخفیف',`<input value="${esc(f.dr)}" placeholder="مثلاً تمدید، معرفی دوست، دانشجو" data-gf-fin="fset" data-gf-field="dr">`)}
  <div class="g2" style="align-items:end">${fld('کد تخفیف',`<input id="fcode" dir="ltr" style="text-align:right" value="${esc(f.code)}" placeholder="CODE">`)}<button class="btn sm" style="margin:0 0 14px" data-gf-fin="fcode">اعمال کد</button></div></div>
 <div class="card"><h3>ثبت پرداخت</h3>
  <div class="g2">${fld('مبلغ',`<input id="pamt" inputmode="numeric" placeholder="${B.cur}">`)}${fld('تاریخ',`<input id="pdate" type="date" value="${iso()}">`)}</div>
  ${fld('توضیح',`<input id="pnote" placeholder="مثلاً ۴ رقم آخر کارت یا شمارهٔ پیگیری">`)}
  <div class="g2"><button class="btn pri sm" style="margin:0;width:100%" data-gf-fin="fpay">ثبت پرداخت</button><button class="btn sm" style="margin:0;width:100%" data-gf-fin="fpayAll">پر کردن باقی‌مانده</button></div></div>
 <div class="card"><h3>پرداخت‌ها</h3>${pays}</div>
 <div class="card"><h3>فاکتور و تمدید</h3><div class="g2"><button class="btn sm" style="margin:0;width:100%" data-gf-fin="finvoice" data-gf-value="copy">کپی متن فاکتور</button><button class="btn sm" style="margin:0;width:100%" data-gf-fin="finvoice" data-gf-value="share">ارسال فاکتور</button></div>
  <button class="btn" data-gf-fin="frenew">تمدید اشتراک (بایگانی دورهٔ فعلی)</button>${hist?`<h3 style="margin:12px 0 6px;font-size:15px">دوره‌های قبلی</h3>${hist}`:''}
  <button class="btn danger" data-gf-fin="fclear">پاک کردن اطلاعات مالی این شاگرد</button></div>`;
}
function finRefresh(){const c=C();if(!c)return;const e=$('#finSum');if(e)e.innerHTML=finSumHTML(c)}
A.fset=(k,v,live)=>{
 const c=C(),f=finOf(c);
 if(k==='base')f.base=pn(v);else if(k==='dv')f.dv=Math.max(0,num(v));else if(k==='dt')f.dt=v==='a'?'a':'p';
 else if(k==='title'||k==='dr')f[k]=itStr(v,80);
 else if(k==='share')f.share=['all','dates','none'].indexOf(v)>=0?v:'dates';
 else if(k==='start'||k==='end'){f[k]=dOk(v);if(k==='start'&&f.start){const pk=biz().pk.find(p=>p.id===f.pkg);if(pk&&pk.weeks)f.end=addDays(f.start,pk.weeks*7)}}
 save();if(live)finRefresh();else render();
};
A.fpkg=id=>{
 const c=C(),f=finOf(c),k=biz().pk.find(p=>p.id===id);
 if(!k){f.pkg='';save();render();return}
 f.pkg=k.id;f.title=k.name;f.base=k.price;if(!f.start)f.start=iso();if(k.weeks)f.end=addDays(f.start,k.weeks*7);save();render();
};
A.fdisc=n=>{const f=finOf(C());f.dt='p';f.dv=n;if(!n){f.dr='';f.code=''}save();render()};
A.fcode=()=>{
 const c=C(),f=finOf(c),code=itStr(($('#fcode')||{}).value||'',24).toUpperCase().replace(/\s+/g,'');
 if(!code)return toast('کد را بنویس');
 const cd=biz().codes.find(x=>x.code===code);
 if(!cd)return toast('این کد تعریف نشده');
 if(cd.exp&&cd.exp<iso())return toast('این کد منقضی شده');
 if(cd.max&&cd.used>=cd.max&&f.code!==cd.code)return toast('سقف استفاده از این کد پر شده');
 applyCode(f,cd);save();render();toast('کد اعمال شد');
};
A.fpay=()=>{
 const c=C(),f=finOf(c),amt=pn(($('#pamt')||{}).value);
 if(!amt)return toast('مبلغ را بنویس');
 f.pays.push({id:uid(),date:dOk(($('#pdate')||{}).value)||iso(),amt,note:itStr(($('#pnote')||{}).value,60)});
 save();render();toast('پرداخت ثبت شد');
};
A.fpayAll=()=>{const r=finCalc(C());const e=$('#pamt');if(e&&r)e.value=r.due||''};
A.fdelpay=id=>{if(!confirm('این پرداخت حذف شود؟'))return;const f=finOf(C());f.pays=f.pays.filter(p=>p.id!==id);save();render()};
A.fclear=()=>{if(!confirm('همهٔ اطلاعات مالی و دوره‌های قبلی این شاگرد پاک شود؟'))return;const c=C();c.fin=null;c.finHist=[];save();render()};
A.frenew=()=>{
 const c=C(),f=finOf(c);
 if(!f.base&&!f.pays.length)return toast('اول قیمت یا پرداختی ثبت کن');
 const r=finCalc(c);
 if(r.due>0&&!confirm('هنوز '+money(r.due)+' باقی‌مانده دارد. باز هم دوره بایگانی و تمدید شود؟ (بدهی به دورهٔ جدید منتقل نمی‌شود)'))return;
 c.finHist=c.finHist||[];c.finHist.push(clone(f));if(c.finHist.length>30)c.finHist.shift();
 const k=biz().pk.find(p=>p.id===f.pkg),st=f.end&&f.end>iso()?f.end:iso();
 c.fin=normFin({pkg:f.pkg,title:f.title,base:k?k.price:f.base,start:st,end:k&&k.weeks?addDays(st,k.weeks*7):'',share:f.share});
 save();render();toast('دورهٔ جدید ساخته شد؛ قیمت و تخفیف را بررسی کن');
};
function invoiceText(c){
 const f=finOf(c),r=finCalc(c),B=biz();
 const L=['فاکتور گروفیت','شاگرد: '+(c.name||'—'),f.title?'پلن: '+f.title:'','قیمت: '+money(r.base)];
 if(r.disc)L.push('تخفیف'+(f.dr?' ('+f.dr+')':'')+': '+money(r.disc));
 L.push('مبلغ نهایی: '+money(r.final),'پرداخت‌شده: '+money(r.paid),'باقی‌مانده: '+money(r.due));
 if(f.start||f.end)L.push('مدت: '+(f.start?jdate(f.start):'؟')+' تا '+(f.end?jdate(f.end):'؟'));
 if(r.due>0&&B.card)L.push('','شمارهٔ کارت: '+cardFmt(B.card)+(B.holder?'\nبه نام: '+B.holder:''),'بعد از واریز، تصویر رسید را بفرست.');
 return L.filter(x=>x!==''||true).join('\n');
}
A.finvoice=async mode=>{
 const c=C();if(!finCalc(c)||!finOf(c).base)return toast('اول قیمت را ثبت کن');
 const t=invoiceText(c);
 if(mode==='share'&&navigator.share){try{await navigator.share({text:t});return}catch(e){if(e&&e.name==='AbortError')return}}
 try{await navigator.clipboard.writeText(t);toast('متن فاکتور کپی شد')}catch(e){prompt('متن را کپی کن',t)}
};
/* student side: only what the coach chose to share */
function finPub(c){
 const f=c.fin;if(!f||f.share==='none'||(!f.end&&!f.start))return null;
 const o={t:f.title,s:f.start,e:f.end};
 if(f.share==='all'){const r=finCalc(c);o.f=r.final;o.p=r.paid}
 return o;
}
function cleanSub(x){
 if(!x||typeof x!=='object')return null;
 const o={t:itStr(x.t,80),s:dOk(x.s),e:dOk(x.e)};if(!o.s&&!o.e)return null;
 if(x.f!=null&&Number(x.f)>=0&&Number(x.p)>=0){o.f=Math.min(1e12,Math.round(Number(x.f)));o.p=Math.min(1e12,Math.round(Number(x.p)))}
 return o;
}
function subCard(){
 const u=S().sub;if(!u)return '';
 const dl=u.e?Math.ceil((new Date(u.e+'T12:00:00')-new Date(iso()+'T12:00:00'))/864e5):null;
 const row=(l,v)=>`<div class="kv"><span>${l}</span><b>${v}</b></div>`;
 return `<div class="card"><div class="rowb"><h3 style="margin:0">اشتراک من</h3>${dl==null?'':`<span class="chip ${dl<=7?'or':''}">${dl<0?'تمام شده':fa(dl)+' روز مانده'}</span>`}</div>${u.t?row('پلن',esc(u.t)):''}${u.s?row('شروع',jdate(u.s)):''}${u.e?row('پایان',jdate(u.e)):''}${u.f!=null?row('مبلغ نهایی',money(u.f))+row('پرداخت‌شده',money(u.p))+row('باقی‌مانده',money(Math.max(0,u.f-u.p))):''}${dl!=null&&dl<=7?'<p class="mut sm" style="margin-top:8px">برای تمدید با مربی هماهنگ کن.</p>':''}</div>`;
}
function subNudge(){
 const u=S().sub;if(!u||!u.e)return '';
 const dl=Math.ceil((new Date(u.e+'T12:00:00')-new Date(iso()+'T12:00:00'))/864e5);
 if(dl>14)return '';
 return `<div class="card" style="border-color:var(--or)"><div class="rowb"><b>${dl<0?'اشتراکت تمام شده':'اشتراکت '+fa(dl)+' روز دیگر تمام می‌شود'}</b><span class="chip or">تمدید</span></div><p class="mut sm" style="margin-top:4px">برای ادامهٔ برنامه با مربی هماهنگ کن.</p></div>`;
}
function validPlanFile(d){
 try{
  const p=d.plan;if(!p||typeof p!=='object'||!Array.isArray(p.days)||!Array.isArray(p.weeks)||!p.weeks.length||p.weeks.length>60||p.days.length<1||p.days.length>14)return false;
  if(typeof p.id!=='string'||!p.id)return false;
  return p.weeks.every(w=>Array.isArray(w)&&w.length===p.days.length&&w.every(x=>x&&typeof x==='object'&&Array.isArray(x.ex)));
 }catch(e){return false}
}
/* ---------- profile tab extras: coach notes, follow-up, consent summary ---------- */
function bizTop(c){
 const f=newestForm(c),cs=f&&f.a.consent,y=f?parqYes(f):[];
 const cons=!f?'':cs?`<div class="kv"><span>رضایت‌نامه</span><b style="color:var(--ok)">✓ ${jdate(itIso(new Date(cs.ts||f.created)))}</b></div>${y.length?`<p style="color:var(--or);margin:6px 0 0;font-size:14px">⚠ ${fa(y.length)} پاسخ «بله» در غربالگری سلامت. قبل از شروع، نظر پزشک را بگیر.</p>`:'<div class="kv"><span>غربالگری سلامت</span><b>همه «خیر»</b></div>'}`:`<div class="kv"><span>رضایت‌نامه</span><b style="color:var(--or)">ندارد</b></div><p class="mut sm" style="margin:6px 0 0">فرم قدیمی است؛ از شاگرد بخواه فرم جدید را پر کند.</p>`;
 const r=finCalc(c);
 return `<div class="card"><div class="rowb"><h3 style="margin:0">وضعیت</h3><button class="btn sm" ${gfNavAttr({ctab:'fin'})}>مالی</button></div>${r&&(r.base||r.paid)?`<div class="wrap" style="margin-top:6px">${finChip(c)}</div>`:'<p class="mut sm" style="margin-top:6px">قیمت و پرداخت هنوز ثبت نشده.</p>'}${cons}</div>
 <div class="card"><h3>یادداشت خصوصی مربی</h3>${area('c.coachNote',c.coachNote||'','فقط برای خودت؛ در فایل شاگرد فرستاده نمی‌شود')}${fld('تاریخ پیگیری بعدی',`<input type="date" value="${esc(c.follow||'')}" data-gf-common="follow">`)}</div>`;
}
A.follow=v=>{const c=C();c.follow=dOk(v);save()};
/* ---------- templates ---------- */
function tplBar(c){
 const T=DB.templates||[];
 if(!c.plan){
  const sp=c.sport||'body',L=T.filter(t=>t.sport===sp);
  if(!L.length)return T.length?`<div class="card"><p class="mut sm">قالبی برای این رشته نداری (${T.length} قالب برای رشته‌های دیگر).</p></div>`:'';
  return `<div class="card"><h3>ساخت از قالب</h3>${fld('قالب',`<select id="tplSel">${L.map(t=>`<option value="${esc(t.id)}">${esc(t.name)}</option>`).join('')}</select>`)}<button class="btn pri" style="margin:0" data-gf-common="template-use">استفاده از قالب</button></div>`;
 }
 return `<div class="card"><h3>ذخیره به‌عنوان قالب</h3><p class="mut sm" style="margin-bottom:8px">برنامهٔ تمرین (و تغذیه و اصلاحی، اگر پر باشند) بدون اطلاعات شخصی ذخیره می‌شود تا برای شاگرد بعدی استفاده کنی.</p><div class="g2" style="align-items:end">${fld('نام قالب',`<input id="tplName" value="${esc(c.plan.title||'')}">`)}<button class="btn sm" style="margin:0 0 14px" data-gf-common="template-save">ذخیره قالب</button></div></div>`;
}
A.tplSave=()=>{
 const c=C();if(!c||!c.plan)return;const name=itStr(($('#tplName')||{}).value,60)||c.plan.title||'قالب';
 if((DB.templates||[]).length>=40)return toast('حداکثر ۴۰ قالب؛ چندتا را حذف کن');
 DB.templates=DB.templates||[];
 DB.templates.push({id:uid(),name,sport:c.sport||'body',at:Date.now(),plan:clone(c.plan),diet:clone(c.diet||{meals:[]}),corr:clone(c.corr||{items:[],note:''})});
 save();toast('قالب ذخیره شد');render();
};
A.tplUse=()=>{
 const c=C(),t=(DB.templates||[]).find(x=>x.id===($('#tplSel')||{}).value);if(!c||!t)return;
 c.plan=clone(t.plan);c.plan.id=uid();
 if(t.diet&&t.diet.meals&&t.diet.meals.length&&!(c.diet&&c.diet.meals&&c.diet.meals.length))c.diet=clone(t.diet);
 if(t.corr&&t.corr.items&&t.corr.items.length&&!(c.corr&&c.corr.items&&c.corr.items.length))c.corr=clone(t.corr);
 UI.w=0;UI.d=0;save();render();toast('برنامه از قالب ساخته شد');
};
A.tplDel=id=>{if(!confirm('این قالب حذف شود؟'))return;DB.templates=(DB.templates||[]).filter(t=>t.id!==id);save();render()};
/* ---------- home: search, filter, alerts ---------- */
function clientListHTML(){
 const q=(UI.q||'').trim().toLowerCase(),qd=en(q).replace(/\D/g,''),F=UI.fst||'all';
 const arr=DB.clients.filter(c=>{
  if(q&&!((c.name||'').toLowerCase().indexOf(q)>=0||(qd.length>=3&&en(c.phone||'').replace(/\D/g,'').indexOf(qd)>=0)))return false;
  const r=finCalc(c);
  if(F==='debt')return !!(r&&r.due>0);
  if(F==='soon')return !!(r&&r.dl!=null&&r.dl<=7);
  if(F==='new')return !!c.logs;
  if(F==='noplan')return !c.plan;
  return true;
 });
 if(!DB.clients.length)return '<div class="empty">هنوز شاگردی نداری. اولین پروفایل را بساز.</div>';
 if(!arr.length)return '<div class="empty sm">نتیجه‌ای پیدا نشد.</div>';
 return arr.map(c=>`<div class="card tap" data-gf-open="${esc(c.id)}" role="button" tabindex="0"><div class="rowb"><div class="rowb" style="gap:12px;justify-content:flex-start"><div class="avatar">${esc((c.name||'؟').trim().charAt(0)||'؟')}</div><div><b>${esc(c.name||'بدون نام')}</b><div class="wrap" style="margin:2px 0 0"><span class="chip">${(SPORTS[c.sport||'body']||SPORTS.body).n}</span><span class="chip">${GOALS[c.goal]}</span><span class="chip">${c.plan?fa(c.plan.weeks.length)+' هفته برنامه':'بدون برنامه'}</span>${finChip(c)}</div></div></div>${c.logs?'<span class="chip or">گزارش جدید</span>':''}</div></div>`).join('');
}
function clientBar(){
 if(DB.clients.length<2)return '';
 const F=UI.fst||'all',o=(k,l)=>`<button class="tb ${F===k?'on':''}" data-gf-roster-filter="${esc(k)}">${l}</button>`;
 return `<input type="search" placeholder="جستجوی نام یا شماره" value="${esc(UI.q||'')}" data-gf-roster-search="1" style="margin-bottom:8px"><div class="wrap" style="margin-bottom:10px">${o('all','همه')}${o('debt','بدهکار')}${o('soon','رو به اتمام')}${o('new','گزارش جدید')}${o('noplan','بدون برنامه')}</div>`;
}
A.qset=v=>{UI.q=v;const e=$('#clist');if(e)e.innerHTML=clientListHTML()};
A.fst=k=>{UI.fst=k;render()};
function bizAlerts(){
 const items=[],t=iso();
 DB.clients.forEach(c=>{
  const r=finCalc(c);
  if(r&&r.dl!=null&&r.dl<=7&&c.plan)items.push([c.id,c.name||'بدون نام',r.dl<0?'اشتراک تمام شده':fa(r.dl)+' روز تا پایان اشتراک','fin',r.dl]);
  if(r&&r.due>0)items.push([c.id,c.name||'بدون نام','باقی‌مانده '+money(r.due),'fin',50]);
  if(c.follow&&c.follow<=t)items.push([c.id,c.name||'بدون نام','پیگیری '+(c.follow<t?'عقب‌افتاده':'امروز'),'profile',-1]);
 });
 items.sort((a,b)=>a[4]-b[4]);
 const stale=DB.clients.length&&(!biz().lastBackup||Date.now()-biz().lastBackup>7*864e5);
 const rows=items.slice(0,6).map(i=>`<div class="kv" style="cursor:pointer" data-gf-intake="reminder" data-gf-id="${esc(i[0])}" data-gf-tab="${esc(i[3])}"><span>${esc(i[1])}</span><b style="color:var(--or)">${i[2]}</b></div>`).join('');
 return `<div class="card"><div class="rowb"><h3 style="margin:0">یادآوری‌ها ${items.length?`<span class="chip or">${fa(items.length)}</span>`:''}</h3><span class="wrap" style="margin:0"><button class="btn sm" ${gfNavAttr({screen:'classes',clid:null,csid:null})}>کلاس‌ها</button><button class="btn sm" ${gfNavAttr({screen:'biz'})}>مالی و قالب‌ها</button></span></div>${rows||'<p class="mut sm" style="margin-top:6px">مورد فوری نداری.</p>'}${items.length>6?`<p class="mut sm">و ${fa(items.length-6)} مورد دیگر</p>`:''}${stale?`<div class="kv" style="border:0"><span style="color:var(--or)">${biz().lastBackup?'بیش از ۷ روز از آخرین پشتیبان گذشته':'هنوز پشتیبان نگرفته‌ای'}</span><b><button class="btn sm" style="margin:0" data-gf-common="backup">پشتیبان‌گیری</button></b></div>`:''}</div>`;
}
/* ---------- finance dashboard + settings screen ---------- */
function pmk(d){try{const p=new Intl.DateTimeFormat('en-u-ca-persian-nu-latn',{year:'numeric',month:'numeric'}).formatToParts(new Date(d+'T12:00:00')),g=t=>(p.find(x=>x.type===t)||{}).value;return String(g('year')).padStart(4,'0')+'-'+String(g('month')).padStart(2,'0')}catch(e){return String(d).slice(0,7)}}
function allPays(){const o=[];DB.clients.forEach(c=>{[].concat(c.fin?[c.fin]:[],c.finHist||[]).forEach(f=>f.pays.forEach(p=>o.push({d:p.date,a:p.amt,n:c.name})))});return o}
function bizView(){
 const B=biz(),P=allPays(),cur=pmk(iso()),m={};
 P.forEach(p=>{const k=pmk(p.d);(m[k]=m[k]||{s:0,d:p.d}).s+=p.a});
 const keys=Object.keys(m).sort().slice(-6),mx=Math.max(1,...keys.map(k=>m[k].s));
 const prevKey=pmk(addDays(iso(),-30)),thisS=(m[cur]||{s:0}).s;
 let debt=0,act=0,exp=0;DB.clients.forEach(c=>{const r=finCalc(c);if(!r)return;debt+=r.due;if(r.dl!=null){if(r.dl<0)exp++;else act++}});
 const tile=(b,l)=>`<div class="tile"><b style="font-size:15px">${b}</b><span>${l}</span></div>`;
 const bars=keys.length?`<div style="display:flex;gap:6px;align-items:flex-end;height:110px;margin:10px 0 4px">${keys.map(k=>`<div style="flex:1;text-align:center"><div style="height:${Math.max(4,Math.round(m[k].s/mx*84))}px;background:var(--grad,var(--or));border-radius:6px"></div><small class="mut" style="font-size:10px">${jdate(m[k].d,{month:'short'})}</small></div>`).join('')}</div>`:'<div class="empty sm">هنوز پرداختی ثبت نشده</div>';
 const pkRows=B.pk.map(p=>`<div class="card" style="background:var(--s2)"><div class="g2">${fld('نام',`<input value="${esc(p.name)}" data-gf-fin="pkSet" data-gf-id="${esc(p.id)}" data-gf-field="name">`)}${fld('مدت (هفته)',`<input inputmode="numeric" value="${p.weeks||''}" data-gf-fin="pkSet" data-gf-id="${esc(p.id)}" data-gf-field="weeks">`)}</div>${fld('قیمت ('+B.cur+')',`<input inputmode="numeric" value="${p.price||''}" data-gf-fin="pkSet" data-gf-id="${esc(p.id)}" data-gf-field="price">`)}<button class="btn danger sm" style="margin:0" data-gf-fin="pkDel" data-gf-id="${esc(p.id)}">حذف پلن</button></div>`).join('');
 const cdRows=B.codes.map(x=>`<div class="card" style="background:var(--s2)"><div class="g2">${fld('کد',`<input dir="ltr" style="text-align:right" value="${esc(x.code)}" data-gf-fin="cdSet" data-gf-id="${esc(x.id)}" data-gf-field="code">`)}${fld('نوع',`<select data-gf-fin="cdSet" data-gf-id="${esc(x.id)}" data-gf-field="type"><option value="p"${x.type==='p'?' selected':''}>درصد</option><option value="a"${x.type==='a'?' selected':''}>مبلغ ثابت</option></select>`)}</div><div class="g3">${fld('مقدار',`<input inputmode="decimal" value="${x.val||''}" data-gf-fin="cdSet" data-gf-id="${esc(x.id)}" data-gf-field="val">`)}${fld('سقف استفاده',`<input inputmode="numeric" value="${x.max||''}" placeholder="نامحدود" data-gf-fin="cdSet" data-gf-id="${esc(x.id)}" data-gf-field="max">`)}${fld('انقضا',`<input type="date" value="${x.exp}" data-gf-fin="cdSet" data-gf-id="${esc(x.id)}" data-gf-field="exp">`)}</div><div class="rowb"><span class="mut sm">استفاده‌شده: ${fa(x.used)}${x.exp&&x.exp<iso()?' · منقضی':''}</span><button class="btn danger sm" style="margin:0" data-gf-fin="cdDel" data-gf-id="${esc(x.id)}">حذف</button></div></div>`).join('');
 const tpl=(DB.templates||[]).map(t=>`<div class="kv"><span>${esc(t.name)} · ${(SPORTS[t.sport]||SPORTS.body).n}</span><b><a style="color:var(--or);cursor:pointer" data-gf-fin="tplDel" data-gf-id="${esc(t.id)}">حذف</a></b></div>`).join('')||'<p class="mut sm">هنوز قالبی نساخته‌ای. در تب «تمرین» هر شاگرد، برنامه را به‌عنوان قالب ذخیره کن.</p>';
 const debtors=DB.clients.map(c=>({c,r:finCalc(c)})).filter(x=>x.r&&x.r.due>0).sort((a,b)=>b.r.due-a.r.due).slice(0,8).map(x=>`<div class="kv" style="cursor:pointer" data-gf-intake="debtor" data-gf-id="${esc(x.c.id)}"><span>${esc(x.c.name||'بدون نام')}</span><b style="color:var(--or)">${money(x.r.due)}</b></div>`).join('');
 return shell('مالی و قالب‌ها','',`<div class="pad">
  <div class="t3">${tile(money(thisS),'درآمد این ماه')}${tile(money(debt),'کل بدهی‌ها')}${tile(fa(act)+' / '+fa(exp),'اشتراک فعال / تمام‌شده')}</div>
  <div class="card"><h3>درآمد ماهانه</h3>${bars}<p class="mut sm">بر اساس تاریخ پرداخت‌های ثبت‌شده؛ فقط همین گوشی را می‌شمارد.</p></div>
  ${debtors?`<div class="card"><h3>بدهکاران</h3>${debtors}</div>`:''}
  <div class="card"><h3>اطلاعات پرداخت (برای فاکتور)</h3><p class="mut sm" style="margin-bottom:8px">فقط روی همین گوشی می‌ماند و در متن فاکتور می‌آید. به شاگردان خودکار فرستاده نمی‌شود.</p>${fld('شمارهٔ کارت',`<input dir="ltr" style="text-align:right" inputmode="numeric" value="${esc(B.card)}" maxlength="19" data-gf-fin="bset" data-gf-field="card">`)}${fld('به نام',`<input value="${esc(B.holder)}" data-gf-fin="bset" data-gf-field="holder">`)}${fld('واحد پول',`<select data-gf-fin="bset" data-gf-field="cur"><option value="تومان"${B.cur==='تومان'?' selected':''}>تومان</option><option value="ریال"${B.cur==='ریال'?' selected':''}>ریال</option></select>`)}</div>
  <div class="card"><h3>پلن‌ها و قیمت‌ها</h3><p class="mut sm" style="margin-bottom:8px">پلن‌هایی که قیمت دارند، در لینک فرم هم می‌آیند تا شاگرد پلن دلخواهش را انتخاب کند. (اگر آدرس فرم را عوض کنی یا پلن را ویرایش کنی، لینک و QR جدید را دوباره بفرست.)</p>${pkRows}<button class="btn pri" style="margin:0" data-gf-fin="pkAdd">+ پلن جدید</button></div>
  <div class="card"><h3>کدهای تخفیف</h3>${cdRows}<button class="btn pri" style="margin:0" data-gf-fin="cdAdd">+ کد تخفیف جدید</button></div>
  <div class="card"><h3>قالب‌های برنامه</h3>${tpl}</div></div>`,'',"home");
}
function bizSettingsCard(){return `<div class="card"><h3>مالی، کلاس‌ها و قالب‌ها</h3><button class="btn" style="margin:0 0 8px" ${gfNavAttr({screen:'biz'})}>پلن‌ها، تخفیف‌ها و درآمد</button><button class="btn" style="margin:0" ${gfNavAttr({screen:'classes',clid:null,csid:null})}>کلاس‌های گروهی</button></div>`}
A.bset=(k,v)=>{const B=biz();if(k==='card')B.card=String(itEn(v)).replace(/\D/g,'').slice(0,16);else if(k==='holder')B.holder=itStr(v,60);else if(k==='cur')B.cur=v==='ریال'?'ریال':'تومان';save();render()};
A.pkAdd=()=>{const B=biz();if(B.pk.length>=12)return toast('حداکثر ۱۲ پلن');B.pk.push({id:uid(),name:'پلن جدید',weeks:8,price:0});save();render()};
A.pkSet=(id,k,v)=>{const p=biz().pk.find(x=>x.id===id);if(!p)return;if(k==='name')p.name=itStr(String(v).replace(/[~|]/g,' '),40)||p.name;else if(k==='weeks')p.weeks=Math.max(0,Math.min(104,parseInt(en(v),10)||0));else if(k==='price')p.price=pn(v);save();render()};
A.pkDel=id=>{if(!confirm('این پلن حذف شود؟ شاگردانی که قبلاً با آن ثبت شده‌اند تغییری نمی‌کنند.'))return;biz().pk=biz().pk.filter(p=>p.id!==id);save();render()};
A.cdAdd=()=>{const B=biz();if(B.codes.length>=60)return toast('حداکثر ۶۰ کد');B.codes.push({id:uid(),code:'OFF'+Math.floor(10+Math.random()*90),type:'p',val:10,exp:'',max:0,used:0});save();render()};
A.cdSet=(id,k,v)=>{const x=biz().codes.find(c=>c.id===id);if(!x)return;
 if(k==='code'){const n=itStr(v,24).toUpperCase().replace(/\s+/g,'');if(!n)return render();if(biz().codes.some(c=>c.id!==id&&c.code===n))return toast('این کد تکراری است');x.code=n}
 else if(k==='type')x.type=v==='a'?'a':'p';else if(k==='val')x.val=Math.max(0,num(v));else if(k==='max')x.max=Math.max(0,parseInt(en(v),10)||0);else if(k==='exp')x.exp=dOk(v);
 if(x.type==='p'&&x.val>100)x.val=100;save();render()};
A.cdDel=id=>{if(!confirm('این کد حذف شود؟'))return;biz().codes=biz().codes.filter(c=>c.id!==id);save();render()};

// Explicit finance commands: data attributes carry only opaque IDs and fixed field names.
const gfFinanceRoots = new WeakSet();
function gfInstallFinanceBindings(root){
 if(!root||gfFinanceRoots.has(root))return;
 gfFinanceRoots.add(root);
 function dispatch(event){
  const el=event.target?.closest?.('[data-gf-fin]');
  if(!el||!root.contains(el)||el.disabled||DB.role!=='coach')return;
  const c=C(),client=!UI.screen&&UI.ctab==='fin'&&!!c, business=UI.screen==='biz';
  const a=el.dataset.gfFin,id=el.dataset.gfId,field=el.dataset.gfField,value=el.value;
  const exists=(list,key)=>typeof key==='string'&&key!==''&&Array.isArray(list)&&list.some(x=>x&&x.id===key);
  if(client){
   if(event.type==='input'&&a==='fset'&&['title','base','dv','dr'].includes(field)&&typeof value==='string'){A.fset(field,value,1);return}
   if(event.type==='change'&&typeof value==='string'){
    if(a==='fpkg'&&(value===''||exists(biz().pk,value)))A.fpkg(value);
    if(a==='fset'&&(['start','end'].includes(field)||(field==='dt'&&['a','p'].includes(value))||(field==='share'&&['all','dates','none'].includes(value))))A.fset(field,value);
    return;
   }
   if(event.type!=='click')return;
   switch(a){
    case 'fdisc': if(['0','5','10','15','20','30'].includes(el.dataset.gfValue))A.fdisc(Number(el.dataset.gfValue));break;
    case 'fdelpay': if(exists(c.fin?.pays,id))A.fdelpay(id);break;
    case 'fcode': A.fcode();break;
    case 'fpay': A.fpay();break;
    case 'fpayAll': A.fpayAll();break;
    case 'finvoice': if(['copy','share'].includes(el.dataset.gfValue))A.finvoice(el.dataset.gfValue);break;
    case 'frenew': A.frenew();break;
    case 'fclear': A.fclear();break;
   }
   return;
  }
  if(!business)return;
  if(event.type==='change'&&typeof value==='string'){
   if(a==='bset'&&(['card','holder'].includes(field)||(field==='cur'&&['تومان','ریال'].includes(value))))A.bset(field,value);
   if(a==='pkSet'&&exists(biz().pk,id)&&['name','weeks','price'].includes(field))A.pkSet(id,field,value);
   if(a==='cdSet'&&exists(biz().codes,id)&&(['code','val','max','exp'].includes(field)||(field==='type'&&['a','p'].includes(value))))A.cdSet(id,field,value);
   return;
  }
  if(event.type!=='click')return;
  switch(a){
   case 'pkAdd': A.pkAdd();break;
   case 'pkDel': if(exists(biz().pk,id))A.pkDel(id);break;
   case 'cdAdd': A.cdAdd();break;
   case 'cdDel': if(exists(biz().codes,id))A.cdDel(id);break;
   case 'tplDel': if(exists(DB.templates,id))A.tplDel(id);break;
  }
 }
 for(const type of ['click','input','change'])root.addEventListener(type,dispatch);
}

BIZ_READY=true;
