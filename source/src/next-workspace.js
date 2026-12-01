/* Phase 2.6–2.8: route-specific presentation; no domain or data mutations. */
const nxRoutes={
 'profile':['01','پرونده ورزشکار','مشخصات، اهداف و ارزیابی بدنی','split'],
 'forms':['02','فرم‌های ورزشکار','سوابق ارزیابی و اطلاعات دریافتی','stack'],
 'fin':['03','اشتراک و پرداخت','وضعیت اشتراک و سوابق مالی','split'],
 'plan':['04','استودیوی برنامه تمرین','هفته‌ها، جلسات و طراحی حرکات','stack'],
 'diet':['05','استودیوی تغذیه','وعده‌ها، رژیم و ریزمغذی‌ها','stack'],
 'corr':['06','تمرینات اصلاحی','برنامه حرکات و پیگیری اجرا','stack'],
 'rep':['07','مرکز گزارش‌ها','عملکرد و پیشرفت ورزشکار','split'],
 'send':['08','مرکز ارسال','اشتراک برنامه و ارتباط با ورزشکار','split'],
 'biz':['09','مدیریت کسب‌وکار','درآمد، اشتراک و قالب‌ها','split'],
 'classes':['10','استودیوی کلاس‌ها','گروه‌ها و جلسات تمرینی','split'],
 'session':['10','طراحی جلسه گروهی','تمرین و تنظیمات جلسه','stack'],
 'sports':['11','رشته‌های ورزشی','مدیریت رشته‌ها و تست انتخاب','catalog'],
 'live':['12','مرکز تمرین زنده','تایمرها و برنامه‌های زمان‌بندی شده','split'],
 'livee':['12','ویرایش تمرین زنده','زمان‌ها، حرکات و رسانه','stack'],
 'pform':['13','بررسی فرم دریافتی','اطلاعات و ارزیابی اولیه','stack'],
 'formlink':['13','لینک و QR فرم','تنظیم و اشتراک فرم ورزشکار','split'],
 'settings':['14','مرکز تنظیمات','حساب، پشتیبان‌گیری و تنظیمات دستگاه','split'],
 'ath-train':['15','جلسه تمرین','برنامه و ثبت اجرای حرکات','stack'],
 'ath-diet':['16','تغذیه روزانه','وعده‌ها و ثبت مصرف','stack'],
 'ath-ana':['17','تحلیل عملکرد','نمودارها و روند پیشرفت','split'],
 'ath-me':['18','بدن و پروفایل','اندازه‌گیری و اطلاعات شخصی','split']
};
function nxRoute(role,screen,cid,ctab,stab,hasPlan,csid){
 if(role==='coach'){if(screen==='classes'&&csid)return 'session';return screen|| (cid?ctab:'dashboard')}
 if(role==='student')return screen||(hasPlan&&stab!=='home'?'ath-'+stab:'dashboard');return '';
}
let nxLastRoute='',nxObserver=null,nxFrame=0;
function nxProgress(){if(nxFrame)return;nxFrame=requestAnimationFrame(()=>{nxFrame=0;const el=document.getElementById('nx-scroll');if(el){const d=document.documentElement;el.style.transform='scaleX('+Math.max(0,Math.min(1,scrollY/Math.max(1,d.scrollHeight-innerHeight)))+')'}})}
function nxDecorate(){
 const app=document.getElementById('app');if(!app)return;
 if(nxObserver){nxObserver.disconnect();nxObserver=null}
 const key=document.body.classList.contains('sh')?nxRoute(DB.role,UI.screen,UI.cid,UI.ctab,UI.sTab,!!S().plan,UI.csid):'';
 const changed=key!==nxLastRoute;nxLastRoute=key;app.dataset.nxRoute=key;
 let prog=document.getElementById('nx-scroll');if(!prog){prog=document.createElement('div');prog.id='nx-scroll';prog.setAttribute('aria-hidden','true');document.body.append(prog)}prog.hidden=!key;nxProgress();
 const pad=app.querySelector(':scope > .pad'),cfg=nxRoutes[key];
 if(pad&&cfg&&!pad.querySelector(':scope > .nx-workspace-head')){
  pad.classList.add('nx-workspace','nx-layout-'+cfg[3]);
  const hero=document.createElement('section');hero.className='nx-workspace-head';
  const label=document.createElement('small');label.textContent='GROWFIT / WORKSPACE '+cfg[0];
  const title=document.createElement('h2');title.textContent=cfg[1];const desc=document.createElement('p');desc.textContent=cfg[2];hero.append(label,title,desc);pad.prepend(hero);
  const cards=Array.from(pad.children).filter(e=>e.matches('.card,.dcard,.ringcard,.rc,.d-sub,.empty,.t3,.wk,.scroll'));
  const headings=[];cards.forEach((card,i)=>{const h=card.querySelector(':scope > h3,:scope > h2,:scope > .rowb > h3,:scope > .rowb > h2');if(h&&h.textContent.trim()){card.id=card.id||'nx-section-'+i;headings.push([card.id,h.textContent.trim()]);}if(card.matches('.t3,.empty,.scroll,.wk')||card.querySelector('table,canvas,.chart,.heat,.sheet'))card.classList.add('nx-wide')});
  if(headings.length>=3){const nav=document.createElement('nav');nav.className='nx-section-nav';nav.setAttribute('aria-label','بخش‌های این صفحه');headings.forEach(([id,text])=>{const b=document.createElement('button');b.type='button';b.textContent=text;b.onclick=()=>{const dest=document.getElementById(id);if(!dest)return;dest.scrollIntoView({block:'start',behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth'});dest.setAttribute('tabindex','-1');dest.focus({preventScroll:true})};nav.append(b)});hero.after(nav)}
  if(changed&&!matchMedia('(prefers-reduced-motion: reduce)').matches&&'IntersectionObserver' in window){nxObserver=new IntersectionObserver(entries=>{entries.forEach(e=>{if(e.isIntersecting){e.target.classList.add('nx-arrived');nxObserver?.unobserve(e.target)}})},{threshold:.12});cards.forEach(el=>{if(el.getBoundingClientRect().top>innerHeight)nxObserver.observe(el)})}
 }
 app.querySelectorAll('.strip button').forEach(b=>b.setAttribute('aria-pressed',String(b.classList.contains('on'))));
 app.querySelectorAll('.scroll').forEach(el=>{if(!el.hasAttribute('tabindex'))el.tabIndex=0;if(!el.hasAttribute('aria-label'))el.setAttribute('aria-label','محتوای قابل پیمایش افقی')});
 const gs=document.getElementById('gs');if(gs)gs.setAttribute('aria-label','جستجوی سراسری');
 const side=document.getElementById('side');if(side){const usr=side.querySelector('.usr[onclick]');if(usr){usr.tabIndex=0;usr.setAttribute('role','button');usr.setAttribute('aria-label','تنظیمات حساب')}}
 const bell=document.querySelector('#tbar .bl');if(bell){bell.setAttribute('aria-controls','bp');bell.setAttribute('aria-expanded',String(!!SH.bell))}
}
const nxPreviousShell=shellX;shellX=function(){nxPreviousShell();nxDecorate()};
window.addEventListener('scroll',nxProgress,{passive:true});
document.addEventListener('keydown',e=>{if(e.key==='Escape'){const bp=document.getElementById('bp'),res=document.getElementById('gsr');if(bp?.classList.contains('on')){SH.bell=false;bp.classList.remove('on');document.querySelector('#tbar .bl')?.setAttribute('aria-expanded','false');document.querySelector('#tbar .bl')?.focus()}res?.classList.remove('on')}if((e.key==='Enter'||e.key===' ')&&e.target.matches('#side .usr[role=button]')){e.preventDefault();e.target.click()}});
document.addEventListener('click',e=>{document.querySelector('#tbar .bl')?.setAttribute('aria-expanded',String(!!SH.bell))});
