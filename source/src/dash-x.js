/* ===== v6 shell: sidebar, top bar, dashboards ===== */
Object.assign(ICP,{
 bell:'<path d="M6 17V11a6 6 0 0 1 12 0v6l1.5 2h-15z"/><path d="M10 21a2 2 0 0 0 4 0"/>',
 search:'<circle cx="11" cy="11" r="7"/><path d="M20 20l-4-4"/>',
 gear:'<circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9l2.1 2.1M17 17l2.1 2.1M4.9 19.1L7 17M17 7l2.1-2.1"/>',
 play:'<path d="M8 5v14l11-7z" fill="currentColor"/>',
 timer:'<circle cx="12" cy="13" r="8"/><path d="M12 9v4l2.5 2M9 2h6"/>',
 trophy:'<path d="M8 4h8v6a4 4 0 0 1-8 0zM8 6H4v1a4 4 0 0 0 4 4M16 6h4v1a4 4 0 0 1-4 4M12 14v4M8 21h8"/>',
 cal:'<rect x="3" y="5" width="18" height="16" rx="3"/><path d="M3 10h18M8 3v4M16 3v4"/>',
 grid:'<rect x="3" y="3" width="8" height="8" rx="2"/><rect x="13" y="3" width="8" height="8" rx="2"/><rect x="3" y="13" width="8" height="8" rx="2"/><rect x="13" y="13" width="8" height="8" rx="2"/>',
 users:'<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c0-3.6 2.9-6 6.5-6s6.5 2.4 6.5 6M16 4.5a3.5 3.5 0 0 1 0 7M18 14.5c2.2.6 3.5 2.6 3.5 5.5"/>',
 star:'<path d="M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1L3.2 9.5l6.1-.9z"/>',
 bolt:'<path d="M13 2L4 14h7l-1 8 9-12h-7z"/>',
 crown:'<path d="M3 8l4 4 5-7 5 7 4-4-2 11H5z"/>',
 cash:'<rect x="3" y="6" width="18" height="12" rx="3"/><circle cx="12" cy="12" r="2.5"/>',
 link:'<path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"/>',
 help:'<circle cx="12" cy="12" r="9"/><path d="M9.5 9.5a2.5 2.5 0 1 1 3.5 2.3c-.7.4-1 .9-1 1.7M12 17h.01"/>',
 arrow:'<path d="M19 12H5M11 6l-6 6 6 6"/>'
});
const LOGO=`<svg viewBox="140 515 790 915" aria-hidden="true"><defs><linearGradient id="lgx" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#D7FA5E"/><stop offset="1" stop-color="#C6F432"/></linearGradient></defs><path fill="url(#lgx)" fill-rule="evenodd" d="M535 523L925 742V1200L535 1421L146 1200V742Z M535 615L226 790V1155L535 1330L846 1155V790Z M788 815L535 668L277 805V1140L535 1273L748 1150V930L600 1005L670 1043V1105L535 1183L358 1085V862L535 762L708 858Z"/></svg>`;
function spark(v,col,id){
 v=(v||[]).map(Number).filter(x=>isFinite(x));if(v.length<2)v=[0,0,0];
 const W=100,H=40,mn=Math.min.apply(null,v),mx=Math.max.apply(null,v),r=(mx-mn)||1;
 const pts=v.map((x,i)=>[i*W/(v.length-1),H-4-(x-mn)/r*(H-10)]);
 const d=pts.map((p,i)=>(i?'L':'M')+p[0].toFixed(1)+' '+p[1].toFixed(1)).join('');
 return `<svg class="sp" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" style="direction:ltr"><defs><linearGradient id="spf${id}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${col}" stop-opacity=".35"/><stop offset="1" stop-color="${col}" stop-opacity="0"/></linearGradient></defs><path d="${d}L${W} ${H}L0 ${H}Z" fill="url(#spf${id})" stroke="none"/><path d="${d}" fill="none" stroke="${col}" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
}
function dRing(p,big,sub,id,c1,c2){
 p=Math.max(0,Math.min(1,p||0));const R=44,C=2*Math.PI*R;
 return `<div class="d-ring"><svg viewBox="0 0 100 100"><defs><linearGradient id="drg${id}" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${c1||'#C6F432'}"/><stop offset="1" stop-color="${c2||'#C6F432'}"/></linearGradient></defs><circle cx="50" cy="50" r="${R}" fill="none" stroke="rgba(198,244,50,.18)" stroke-width="7"/><circle cx="50" cy="50" r="${R}" fill="none" stroke="url(#drg${id})" stroke-width="7" stroke-linecap="round" stroke-dasharray="${(C*Math.max(.01,p)).toFixed(1)} ${C.toFixed(1)}" transform="rotate(-90 50 50)"/></svg><div class="c"><b>${big}</b><small>${sub||''}</small></div></div>`;
}
const HERO_ART=`<svg viewBox="0 0 320 240" preserveAspectRatio="xMaxYMid slice" aria-hidden="true"><defs><linearGradient id="ha1" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#D9D9D9"/><stop offset="1" stop-color="#C6F432"/></linearGradient><linearGradient id="ha2" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#C6F432" stop-opacity="0"/><stop offset="1" stop-color="#C6F432" stop-opacity=".8"/></linearGradient><radialGradient id="ha3" cx=".6" cy=".5" r=".6"><stop offset="0" stop-color="#C6F432" stop-opacity=".55"/><stop offset="1" stop-color="#C6F432" stop-opacity="0"/></radialGradient></defs><rect width="320" height="240" fill="url(#ha3)"/><g stroke="url(#ha2)" stroke-width="3" fill="none" opacity=".8"><path d="M40 240L190 0"/><path d="M90 240L240 0"/><path d="M150 240L300 0"/></g><g transform="rotate(-24 190 120)"><rect x="150" y="112" width="130" height="16" rx="8" fill="url(#ha1)"/><rect x="128" y="76" width="30" height="88" rx="10" fill="#F0F0F0"/><rect x="108" y="88" width="24" height="64" rx="8" fill="#D7FA5E"/><rect x="272" y="76" width="30" height="88" rx="10" fill="#F0F0F0"/><rect x="298" y="88" width="24" height="64" rx="8" fill="#D7FA5E"/></g><g fill="#fff" opacity=".7"><circle cx="70" cy="40" r="2"/><circle cx="260" cy="30" r="1.6"/><circle cx="290" cy="200" r="2"/></g></svg>`;
const CHEV='<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 6l-6 6 6 6M18 6l-6 6 6 6"/></svg>';
function logsList(){return Object.keys(S().logs||{}).map(k=>{const L=S().logs[k],m=k.split('-');return L&&{k,w:+m[0],d:+m[1],L}}).filter(Boolean)}
function daySetsOn(date){
 const s=S(),p=s.plan;let n=0;if(!p)return 0;
 logsList().forEach(x=>{if(x.L.date===date&&p.weeks[x.w]&&p.weeks[x.w][x.d])p.weeks[x.w][x.d].ex.forEach(e=>{n+=doneSetCount(e,x.L.sets[e.id]||[])})});
 return n;
}
function weekCounts(arr,weeks){
 const t=iso(),out=[];for(let i=weeks-1;i>=0;i--){const a=addDays(t,-7*i-6),b=addDays(t,-7*i);out.push(arr.filter(x=>x>=a&&x<=b).length)}return out;
}
function homeX(){
 const s=S(),p=s.plan,h=homeData(),t=iso(),W=s.weights||[],m=h.m;
 const accountName=globalThis.GF_SERVER?[globalThis.GF_SERVER.first_name,globalThis.GF_SERVER.last_name].filter(Boolean).join(' '):'';
 const nm=((s.profile&&s.profile.name)||accountName||'').trim();
 const fin=logsList().filter(x=>x.L.fin).sort((a,b)=>(b.L.date||'').localeCompare(a.L.date||''));
 const dates=fin.map(x=>x.L.date).filter(Boolean);
 const wk=weekCounts(dates,6),cum=[];wk.reduce((a,v,i)=>(cum[i]=a+v,a+v),0);
 const act30=new Set(logsList().filter(x=>x.L.date>=addDays(t,-29)).map(x=>x.L.date)).size;
 const actWk=weekCounts(logsList().map(x=>x.L.date).filter(Boolean),6);
 const days7=[];for(let i=6;i>=0;i--)days7.push(addDays(t,-i));
 const sets7=days7.map(daySetsOn);
 const minWk=fin.filter(x=>x.L.date>=addDays(t,-6)).reduce((a,x)=>a+num(x.L.min),0);
 const lvl=h.score>=850?'عالی':h.score>=650?'خیلی خوب':h.score>=400?'خوب':h.score>=150?'در مسیر':'شروع کن';
 const q=h.ns?sessionSets(h.ns.w,h.ns.d):null;
 const go1=h.ns?{sTab:'train',w:h.ns.w,d:h.ns.d}:{sTab:'train'};
 const greet=`<div class="d-greet"><small>${jdate(t,{weekday:'long',day:'numeric',month:'long',year:'numeric'})}</small><h1>سلام${nm?'، <em>'+esc(nm)+'</em>':''}! 👋</h1></div>`;
 const hero=`<section class="d-hero"><div class="tx"><span class="eyebrow">${h.ns?'برنامه امروزت آماده است':'همه جلسه‌ها انجام شد'}</span><h2>امروز برای یک قدم<span class="acc">نزدیک‌تر شدن آماده‌ای؟</span></h2><p>قوی‌تر. سالم‌تر. سرحال‌تر.</p><button class="d-cta" ${gfNavAttr(go1)}><i>${ic('arrow')}</i><span>${h.ns?'مشاهده تمرین امروز':'تمرین‌ها'}</span></button>${h.ns?`<small>جلسهٔ بعدی: ${esc(p.days[h.ns.d])} · ${fa(q.n)} حرکت · ${fa(q.tot)} ست</small>`:'<small>همهٔ جلسه‌ها انجام شد؛ گزارشت را برای مربی بفرست</small>'}</div></section>`;
 const kt=m?Math.round(m.kcal):0,pt=m?Math.round(m.p):0;
 const prog=`<section class="dcard d-prog"><div style="grid-column:1/-1" class="dh"><h3>پیشرفت تو</h3><button class="dlink" ${gfNavAttr({sTab:'ana'})} >جزئیات</button></div>${dRing(h.score/1000,fa(Math.round(h.score/10))+'٪',lvl,'p')}<div class="pstats"><div class="ps"><div class="pi fl">${ic('flame')}</div><div><b>${fa(Math.round(h.k))}</b><span>کالری امروز${kt?' از '+fa(kt):''}</span></div></div><div class="ps"><div class="pi">${ic('timer')}</div><div><b>${fa(Math.round(minWk))} دقیقه</b><span>تمرین ۷ روز اخیر</span></div></div><div class="ps"><div class="pi tr">${ic('trophy')}</div><div><b>${fa(h.wd)} از ${fa(h.wt)}</b><span>ست‌های این هفته</span></div></div></div></section>`;
 const lw=W.length?W[W.length-1].w:null,pw=W.length>1?W[W.length-2].w:null,dw=(lw!=null&&pw!=null)?lw-pw:null;
 const dl=(a,b)=>{if(b==null||!isFinite(a)||!isFinite(b))return '';const d=a-b;return `<em class="${d<0?'dn':''}">${d>=0?'▲':'▼'} ${fa(Math.abs(Math.round(d*10)/10))}</em>`};
 const tiles=`<div class="d-tiles"><div class="dt" ${gfNavAttr({sTab:'train'})} ><div class="ti">${ic('dumb')}</div><span>جلسه‌های انجام‌شده</span><b>${fa(fin.length)}</b>${dl(wk[5],wk[4])}${spark(cum,'#C6F432',1)}</div>
 <div class="dt t2" ${gfNavAttr({sTab:'ana'})} ><div class="ti">${ic('cal')}</div><span>روز فعال (۳۰ روز)</span><b>${fa(act30)}</b>${dl(actWk[5],actWk[4])}${spark(actWk,'#C6F432',2)}</div>
 <div class="dt t3" ${gfNavAttr({sTab:'me',meSub:'body'})} ><div class="ti">${ic('scale')}</div><span>وزن (kg)</span><b>${lw!=null?fnum(lw):'—'}</b>${dw!=null?dl(lw,pw):''}${spark(W.map(x=>x.w),'#C6F432',3)}</div>
 <div class="dt t4" ${gfNavAttr({sTab:'train',w:h.w})} ><div class="ti">${ic('target')}</div><span>ست هفته</span><b>${fa(h.wd)}<small style="font-size:14px;color:var(--mut)"> / ${fa(h.wt)}</small></b>${spark(sets7,'#C6F432',4)}</div></div>`;
 let rec=fin.slice(0,3).map(x=>({w:x.w,d:x.d,done:true,min:x.L.min,L:x.L}));
 if(rec.length<3){for(let w=h.w;w<p.weeks.length&&rec.length<3;w++)for(let d=0;d<p.days.length&&rec.length<3;d++){if(!rec.some(r=>r.w===w&&r.d===d)&&!((s.logs[w+'-'+d]||{}).fin))rec.push({w,d,done:false})}}
 const rcards=rec.map(r=>{const z=sessionSets(r.w,r.d);return `<div class="rw${r.done?' dn':''}" ${gfNavAttr({sTab:'train',w:r.w,d:r.d})} ><div class="th">${ic('dumb')}<span class="pl">${ic('play')}</span></div><div class="in"><div><b>${esc(p.days[r.d])}</b><small>${r.done&&r.min?fa(Math.round(num(r.min)))+' دقیقه · ':''}${fa(z.tot)} ست · هفته ${fa(r.w+1)}</small></div><span class="ok ${r.done?'':'off'}">${ic('check')}</span></div></div>`}).join('');
 const recent=`<section class="dcard d-rec-c"><div class="dh"><h3>تمرین‌های اخیر و بعدی</h3><button class="dlink" ${gfNavAttr({sTab:'train',w:h.w})} >همه ←</button></div><div class="d-rec">${rcards||'<div class="empty sm">هنوز تمرینی ثبت نشده</div>'}</div></section>`;
 const dm=(s.diet&&s.diet.meals)||[],rec2=s.dietLog[t]||{m:{},o:{}};let cc=0,ff=0;
 dm.forEach((x,i)=>{if(rec2.m&&rec2.m[i]){const o=(x.opts||[])[(rec2.o&&rec2.o[i])||0]||(x.opts||[])[0]||{};cc+=num(o.c);ff+=num(o.f)}});
 const mr=(col,l,a,b)=>`<div><i style="background:${col}"></i>${l}<b>${fa(Math.round(a))}${b?' / '+fa(Math.round(b))+'g':'g'}</b></div>`;
 const nut=`<section class="dcard d-nut-c"><div class="dh"><h3>خلاصهٔ تغذیه</h3><button class="dlink" ${gfNavAttr({sTab:'diet'})} >جزئیات</button></div><div class="d-nut">${dRing(h.dietP,fa(Math.round(h.dietP*100))+'٪','پایبندی','n','#C6F432','#C6F432')}<div class="mac">${mr('#C6F432','پروتئین',h.pr,pt)}${mr('#FFFFFF','کربوهیدرات',cc,m?m.c:0)}${mr('#6B6B6B','چربی',ff,m?m.f:0)}</div><div class="tipbox">${ic('bolt').replace('<svg','<svg width="20" height="20" style="flex:none;color:#C6F432"')}<span>${dm.length?(h.dietP>=.8?'عالی پیش می‌روی؛ همین مسیر را ادامه بده.':'وعده‌های امروز را تیک بزن تا پایبندی بالا برود.'):'مربی هنوز برنامهٔ غذایی نفرستاده است.'}</span></div></div></section>`;
 const wd=days7.map((d,i)=>{const n=sets7[i],mx=Math.max.apply(null,sets7.concat([1]));return `<div class="bc ${n?'':'z'} ${d===t?'td':''}"><i style="height:${n?Math.max(14,n/mx*100):8}%" title="${fa(n)} ست"></i><span>${jdate(d,{weekday:'short'})}</span></div>`}).join('');
 const week=`<section class="dcard d-week"><div class="dh"><h3>فعالیت هفتگی</h3><span class="d-leg">ست انجام‌شده</span></div><div class="bars">${wd}</div></section>`;
 const sub=s.sub&&s.sub.e?(()=>{const dl2=Math.ceil((new Date(s.sub.e+'T12:00:00')-new Date(t+'T12:00:00'))/864e5);return dl2<0?'اشتراک تمام شده؛ برای تمدید با مربی هماهنگ کن':fa(dl2)+' روز تا پایان اشتراک'})():'';
 const live=(s.live||[]).length;
 const ban=`<section class="d-ban d-ban-c" ><div class="bi">${ic('bolt')}</div><div><h3>از مرزهایت عبور کن</h3><p>${live?'تمرین زنده با تایمر آماده است؛ تاباتا، سیرکوئیت و ...':'قوی‌تر شدن فقط یک تمرین فاصله دارد.'}</p><button class="go2" ${gfNavAttr(live?{screen:'live'}:go1)}>${live?'تمرین زنده':'همین حالا شروع کن'} ←</button>${sub?`<p style="margin:8px 0 0;font-size:12px">${sub}</p>`:''}</div></section>`;
 return subNudge()+`<main class="dsh nx-athlete">${greet}${hero}${prog}${tiles}${recent}${nut}${week}${waterCard()}${msgCard()}${ban}</main>`;
}
/* ---------- coach dashboard ---------- */
function clientsViewX(){
 const n=DB.clients.length,np=DB.clients.filter(c=>c.plan).length,nr=DB.clients.filter(c=>c.logs).length,pe=(DB.pending||[]).length,lv=(DB.live||[]).length;
 const kpi=(label,value,icon,action)=>`<button class="nx-kpi" ${action}><span>${ic(icon)} ${label}</span><strong>${fa(value)}</strong><small>مشاهده ←</small></button>`;
 const row=(label,v)=>`<div class="nx-meter"><span>${label}</span><b>${fa(v)} / ${fa(n)}</b><progress max="${n||1}" value="${v}" aria-label="${label}"></progress></div>`;
 const q=(label,icon,action)=>`<button class="nx-action" ${action}>${ic(icon)}<span>${label}</span><span>←</span></button>`;
 return shell('فضای مربی','مرکز مدیریت عملکرد',`<main class="nx-board"><div class="nx-heading"><div><small>GROWFIT / COACH STUDIO</small><h2>مرکز فرمان مربی</h2><p>${jdate(iso(),{weekday:'long',day:'numeric',month:'long'})}</p></div><button class="btn pri" data-gf-command="new-client">+ ورزشکار جدید</button></div><section class="nx-feature"><div><small>PERFORMANCE WORKSPACE</small><h2>از برنامه تا<br>پیشرفت واقعی.</h2><p>تمرین، تغذیه و مدیریت ورزشکاران در یک فضای کاری.</p><button class="d-cta" ${gfNavAttr({screen:'live'})} >${ic('play')} تمرین زنده</button></div><div class="nx-orbit" aria-hidden="true"><i></i><i></i><i></i><strong>GF<span>.</span></strong></div></section><section class="nx-overview"><small>وضعیت ورزشکاران</small><h3>پوشش برنامه‌ها</h3>${dRing(n?np/n:0,n?fa(Math.round(np/n*100))+'٪':'—','دارای برنامه','nxcoach','#D4FC79','#A9BDFB')}${row('دارای برنامه',np)}${row('دارای گزارش',nr)}</section><div class="nx-kpis">${kpi('ورزشکاران',n,'users','data-gf-command="filter-all"')}${kpi('بدون برنامه',n-np,'dumb','data-gf-command="filter-noplan"')}${kpi('دارای گزارش',nr,'chart','data-gf-command="filter-new"')}${kpi('تمرین زنده',lv,'timer',gfNavAttr({screen:'live'}))}</div><section class="nx-roster card"><div class="dh"><h3>ورزشکاران</h3><span class="chip">${fa(n)} نفر</span></div>${clientBar()}<div id="clist" class="cl-list">${clientListHTML()}</div><button class="btn" data-gf-command="pick-file">دریافت گزارش شاگرد</button></section><section class="nx-work card"><h3>ابزارهای کاری</h3>${q('کلاس‌های گروهی','cal',gfNavAttr({screen:'classes',clid:null,csid:null}))}${q('ارزیابی و انتخاب رشته','target',gfNavAttr({screen:'sports'}))}${q('مالی و قالب‌ها','cash',gfNavAttr({screen:'biz'}))}${q('پشتیبان‌گیری','link','data-gf-command="backup"')}</section><section class="nx-pending card"><h3>فرم‌های دریافتی · ${fa(pe)}</h3>${pendingBlock()}</section><section class="nx-alert">${bizAlerts()}</section></main>`,'','','big');
}
window.nextClients=k=>{UI.q='';A.fst(k);document.querySelector('.nx-roster')?.scrollIntoView({block:'start',behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth'})};
/* ---------- sidebar + topbar ---------- */
const SH={q:'',res:[],bell:false};
function shItems(){
 if(DB.role==='coach'){
  const sc=UI.screen,cl=!!UI.cid;
  return [
   ['home','داشبورد',()=>{go({screen:null,cid:null})},!sc&&!cl],
   ['users','شاگردان',()=>{go({screen:null,cid:null,fst:'all'})},false],
   ['timer','تمرین زنده',()=>{go({screen:'live'})},sc==='live'||sc==='livee'],
   ['cal','کلاس‌ها',()=>{go({screen:'classes',clid:null,csid:null})},sc==='classes'],
   ['target','رشته‌ها',()=>{go({screen:'sports'})},sc==='sports'],
   ['cash','مالی و قالب‌ها',()=>{go({screen:'biz'})},sc==='biz'],
   ['link','لینک فرم',()=>{go({screen:'formlink'})},sc==='formlink'],
   ['gear','تنظیمات',()=>{go({screen:'settings'})},sc==='settings']
  ].map((x,i)=>i===1?['users','شاگردان',()=>{go({screen:null,cid:null});nextClients('all')},cl]:x);
 }
 const t=UI.sTab||'home',sc=UI.screen;
 const a=[
  ['home','داشبورد',()=>{go({screen:null,sTab:'home'})},!sc&&t==='home'],
  ['dumb','تمرین‌ها',()=>{go({screen:null,sTab:'train'})},!sc&&t==='train'],
  ['food','تغذیه',()=>{go({screen:null,sTab:'diet'})},!sc&&t==='diet'],
  ['chart','آنالیز',()=>{go({screen:null,sTab:'ana'})},!sc&&t==='ana'],
  ['user','من و پروفایل',()=>{go({screen:null,sTab:'me'})},!sc&&t==='me'],
  ['timer','تمرین زنده',()=>{go({screen:'live'})},sc==='live'],
  ['gear','تنظیمات',()=>{go({screen:'settings'})},sc==='settings']
 ];
 return a;
}
function sportPageLink(){
 const l=(S().formLink||'');if(!l)return '';
 try{const u=new URL(l);u.pathname=u.pathname.replace(/form\.html$/,'sport.html');if(!/sport\.html$/.test(u.pathname))return '';return u.toString()}catch(e){return ''}
}
function shellX(){
 const on=!!DB.role&&!(DB.role==='coach'&&!UI.unlocked);
 document.body.classList.toggle('sh',on);
 let sd=document.getElementById('side'),tb=document.getElementById('tbar');
 if(!on){if(sd)sd.innerHTML='';if(tb)tb.innerHTML='';return}
 if(!sd){sd=document.createElement('aside');sd.id='side';document.body.appendChild(sd)}
 if(!tb){tb=document.createElement('div');tb.id='tbar';document.body.appendChild(tb)}
 const co=DB.role==='coach',accountName=globalThis.GF_SERVER?[globalThis.GF_SERVER.first_name,globalThis.GF_SERVER.last_name].filter(Boolean).join(' '):'',nm=co?((DB.formCfg&&DB.formCfg.n)||accountName||'مربی'):((S().profile&&S().profile.name)||accountName||'شاگرد');
 const sl=sportPageLink();
 const navItems=shItems();
 let items=navItems.map(x=>`<button type="button" class="${x[3]?'on':''}">${ic(x[0])}<span>${x[1]}</span></button>`).join('');
 if(!co&&sl)items+=`<button type="button" data-sh-sport>${ic('target')}<span>تست انتخاب رشته</span></button>`;
 let box='';
 if(co){box=`<div class="upg">${ic('cash')}<b>پشتیبان‌گیری</b><small>${(typeof biz==='function'&&biz().lastBackup)?'آخرین: '+jdate(iso(new Date(biz().lastBackup)),{month:'long',day:'numeric'}):'هنوز پشتیبان نگرفته‌ای'}</small><button type="button" data-sh-backup>دانلود پشتیبان</button></div>`}
 else{const u=S().sub;const dl=u&&u.e?Math.ceil((new Date(u.e+'T12:00:00')-new Date(iso()+'T12:00:00'))/864e5):null;box=`<div class="upg">${ic('crown')}<b>${dl==null?'اشتراک شما':dl<0?'اشتراک تمام شده':fa(dl)+' روز اشتراک'}</b><small>${dl==null?'با مربی خودت در ارتباط باش':'برای تمدید با مربی هماهنگ کن'}</small><button type="button" data-sh-profile>پروفایل من</button></div>`}
 sd.innerHTML=`<div class="lg">${LOGO}<span><span style="font-weight:300">Grow</span><b>Fit</b></span></div><nav>${items}</nav><div class="sp1"></div>${box}<div class="usr"><div class="avatar">${esc((nm||'؟').trim().charAt(0)||'؟')}</div><div><b>${esc(nm)}</b><small>${co?'حساب مربی':'شاگرد'}</small></div></div>`;
 const bc=shBell();
 const keep=document.getElementById('gs');const qv=keep?keep.value:'';const foc=keep&&document.activeElement===keep;
 tb.innerHTML=`<div class="sr">${ic('search')}<input id="gs" type="search" autocomplete="off" placeholder="${co?'جستجوی شاگرد، کلاس، برنامهٔ زنده...':'جستجوی حرکت، روز تمرین، بخش‌ها...'}" value="${esc(qv)}"><div class="res" id="gsr"></div></div><div class="sp2"></div><div style="position:relative"><button class="bl" type="button" aria-label="اعلان‌ها">${ic('bell')}${bc.length?`<i>${fa(bc.length)}</i>`:''}</button><div class="bp ${SH.bell?'on':''}" id="bp">${bc.length?bc.map((b,i)=>`<button type="button">${esc(b[0])}</button>`).join(''):'<p>اعلان تازه‌ای نیست</p>'}</div></div><button class="av" type="button" aria-label="حساب"><div class="avatar">${esc((nm||'؟').trim().charAt(0)||'؟')}</div></button>`;
 SH.bl=bc;
 sd.querySelectorAll('nav button').forEach((button,i)=>{if(i<navItems.length)button.addEventListener('click',navItems[i][2]);else if(button.hasAttribute('data-sh-sport'))button.addEventListener('click',()=>{const u=new URL(sl);if(['http:','https:'].includes(u.protocol))window.open(u.href,'_blank','noopener')})});
 sd.querySelector('[data-sh-backup]')?.addEventListener('click',()=>A.backup());
 sd.querySelector('[data-sh-profile]')?.addEventListener('click',()=>go({screen:null,sTab:'me',meSub:'more'}));
 sd.querySelector('.usr')?.addEventListener('click',()=>go({screen:'settings'}));
 const search=tb.querySelector('#gs');
 search.addEventListener('input',()=>shSearch(search.value));search.addEventListener('focus',()=>shSearch(search.value));
 tb.querySelector('.bl').addEventListener('click',shBellTog);
 tb.querySelectorAll('#bp button').forEach((button,i)=>button.addEventListener('click',()=>shBellGo(i)));
 tb.querySelector('.av').addEventListener('click',()=>go({screen:'settings'}));
 if(foc){const g=document.getElementById('gs');g.focus();try{g.setSelectionRange(qv.length,qv.length)}catch(e){}}
}
function shBell(){
 const o=[];
 if(DB.role==='coach'){
  const P=(DB.pending||[]).length;if(P)o.push([fa(P)+' فرم شاگرد در انتظار',()=>{go({screen:null,cid:null})}]);
  const nr=DB.clients.filter(c=>c.logs).length;if(nr)o.push([fa(nr)+' گزارش شاگرد',()=>{go({screen:null,cid:null,fst:'new'})}]);
  if(DB.clients.length&&typeof biz==='function'&&(!biz().lastBackup||Date.now()-biz().lastBackup>7*864e5))o.push(['پشتیبان‌گیری را فراموش نکن',()=>{A.backup()}]);
 }else{
  const s=S();if(s.plan){const ns=nextSession();if(ns)o.push(['جلسهٔ بعدی: '+s.plan.days[ns.d],()=>go({screen:null,sTab:'train',w:ns.w,d:ns.d})]);}
  if(s.sub&&s.sub.e){const dl=Math.ceil((new Date(s.sub.e+'T12:00:00')-new Date(iso()+'T12:00:00'))/864e5);if(dl<=14)o.push([dl<0?'اشتراکت تمام شده':'اشتراکت '+fa(dl)+' روز دیگر تمام می‌شود',()=>{go({screen:null,sTab:'me',meSub:'more'})}])}
  if((s.live||[]).length)o.push([fa(s.live.length)+' برنامهٔ تمرین زنده',()=>{go({screen:'live'})}]);
 }
 return o;
}
window.shBellTog=()=>{SH.bell=!SH.bell;const b=document.getElementById('bp');if(b)b.classList.toggle('on',SH.bell)};
window.shBellGo=i=>{SH.bell=false;const b=(SH.bl||[])[i];if(b)b[1]();render(false)};
window.shSearch=v=>{
 const q=String(v||'').trim().toLowerCase(),box=document.getElementById('gsr');if(!box)return;
 if(!q){SH.res=[];box.classList.remove('on');box.innerHTML='';return}
 const R=[],add=(t,sub,fn)=>{if(R.length<12)R.push([t,sub,fn])},has=x=>String(x||'').toLowerCase().indexOf(q)>=0;
 if(DB.role==='coach'){
  DB.clients.forEach(c=>{if(has(c.name)||has(c.phone))add(c.name||'بدون نام','شاگرد',()=>A.open(c.id))});
  (DB.classes||[]).forEach(c=>{if(has(c.name))add(c.name,'کلاس',()=>go({screen:'classes',clid:c.id,csid:null}))});
  (DB.live||[]).forEach(p=>{if(has(p.name)||has(p.cls))add(p.name,'برنامهٔ زنده',()=>A.lvEdit(p.id))});
  [['مالی و قالب‌ها',()=>{go({screen:'biz'})}],['رشته‌ها و تست',()=>{go({screen:'sports'})}],['لینک فرم',()=>{go({screen:'formlink'})}],['تمرین زنده',()=>{go({screen:'live'})}],['کلاس‌ها',()=>{go({screen:'classes',clid:null,csid:null})}],['تنظیمات',()=>{go({screen:'settings'})}]].forEach(x=>{if(has(x[0]))add(x[0],'بخش',x[1])});
  (typeof SPORTS==='object'?Object.keys(SPORTS):[]).forEach(k=>{if(has(SPORTS[k].n))add(SPORTS[k].n,'رشته',()=>go({screen:'sports'}))});
 }else{
  const p=S().plan;
  if(p){p.days.forEach((n,d)=>{if(has(n))add(n,'روز تمرین',()=>go({screen:null,sTab:'train',w:firstOpenWeek(),d}))});
   const seen={};p.weeks.forEach((w,wi)=>w.forEach((dy,di)=>dy.ex.forEach(e=>{if(has(e.name)&&!seen[e.name]){seen[e.name]=1;add(e.name,'حرکت · '+p.days[di],()=>go({screen:null,sTab:'train',w:wi,d:di}))}})))}
  (S().live||[]).forEach(x=>{if(has(x.name))add(x.name,'تمرین زنده',()=>go({screen:'live'}))});
  [['تغذیه',()=>{go({screen:null,sTab:'diet'})}],['آنالیز',()=>{go({screen:null,sTab:'ana'})}],['وزن',()=>{go({screen:null,sTab:'me',meSub:'body'})}],['پروفایل',()=>{go({screen:null,sTab:'me',meSub:'more'})}],['تمرین زنده',()=>{go({screen:'live'})}],['تنظیمات',()=>{go({screen:'settings'})}]].forEach(x=>{if(has(x[0]))add(x[0],'بخش',x[1])});
 }
 SH.res=R;box.innerHTML=R.length?R.map((r,i)=>`<button type="button">${esc(r[0])}<small>${esc(r[1])}</small></button>`).join(''):'<p>نتیجه‌ای پیدا نشد</p>';box.querySelectorAll('button').forEach((button,i)=>{button.addEventListener('mousedown',event=>event.preventDefault());button.addEventListener('click',()=>shGo(i))});box.classList.add('on');
};
window.shGo=i=>{const r=SH.res[i];if(!r)return;const g=document.getElementById('gs');if(g){g.value='';g.blur()}const b=document.getElementById('gsr');if(b)b.classList.remove('on');r[2]();render(false)};
document.addEventListener('click',e=>{const b=document.getElementById('gsr');if(b&&!e.target.closest('.sr'))b.classList.remove('on');if(SH.bell&&!e.target.closest('#tbar .bl,#tbar .bp')){SH.bell=false;const p=document.getElementById('bp');if(p)p.classList.remove('on')}});
window.addEventListener('resize',()=>{});
