/* ===== schematic body heat figure: effective set volume for ONE training day ===== */
const HEAT_FULL=8;
function dayHeat(plan,logs,w,d){
 const day=plan.weeks[w]&&plan.weeks[w][d];if(!day)return null;
 const L=logs[w+'-'+d];
 const schematic=globalThis.GrowFitBodyHeatMap?.calculate(day,L,{
  nSets:e=>nSets(e),
  doneSetCount:(e,arr)=>doneSetCount(e,arr),
  isMuscleKind:e=>MUSK.indexOf(kindOf(e))>=0
 });
 if(schematic)return{...schematic,name:plan.days[d],rpe:(L&&L.rpe)||0,press:((L&&L.rpe)||7)/10};
 const pl={},dn={};let any=false;
 const add=(o,m,x)=>{if(m&&x)o[m]=(o[m]||0)+x};
 day.ex.forEach(e=>{
  if(MUSK.indexOf(kindOf(e))<0)return;
  const n=nSets(e),dd=doneSetCount(e,(L&&L.sets[e.id])||[]);
  add(pl,e.m,n);add(pl,e.s,n*.5);add(dn,e.m,dd);add(dn,e.s,dd*.5);if(dd>0)any=true;
 });
 const rpe=(L&&L.rpe)||0,mode=any?'done':'plan',src=any?dn:pl,press=rpe?rpe/10:.7,k=.4+.6*press;
 const sc={};let whole=0;
 Object.keys(src).forEach(m=>{const v=src[m]*k;if(m==='کل بدن')whole=Math.min(1,v/HEAT_FULL)*.45;else sc[m]=Math.min(1,v/HEAT_FULL)});
 if(whole)['سینه','پشت','شانه','جلوبازو','پشت‌بازو','ساعد','چهارسر','همسترینگ','سرینی','ساق','شکم','کمر','نزدیک‌کننده'].forEach(m=>{sc[m]=Math.max(sc[m]||0,whole)});
 return{sc,sets:src,planned:pl,mode,rpe,press,name:plan.days[d],hasMuscle:Object.keys(pl).length>0};
}
function heatCard(plan,logs,w,d,title,opt){
 opt=opt||{};const H=dayHeat(plan,logs,w,d);
 if(!H)return '';
 if(H.schematic){
  if(!H.hasExercise)return `<div class="card"><h3>${title}</h3><div class="empty sm">برای این روز حرکتی ثبت نشده</div></div>`;
  const rl=H.mode==='done'?'بر اساس ست‌های انجام‌شده':'بر اساس ست‌های برنامه‌ریزی‌شده';
  const note=H.hasMuscle
   ?'رنگ هر ناحیه بر اساس حجم مؤثر ست‌هاست: عضله اصلی ۱، کمکی ۰٫۵ و تثبیت‌کننده ۰٫۲۵ ست.'
   :'برای حرکات این روز نگاشت شماتیک قابل نمایش وجود ندارد؛ بدن بدون رنگ باقی می‌ماند.';
  const figure=globalThis.GrowFitBodyHeatMap.render(H.regionScores);
  return `<div class="card"><h3>${title}</h3><div class="rowb" style="margin-bottom:6px"><b>${esc(H.name||'')}</b><span class="chip ${H.mode==='done'?'or':''}">${H.mode==='done'?'انجام‌شده':'طبق برنامه'}</span></div>
  ${figure}
  <div class="gf-body-heat-legend"><span>کم</span><i></i><span>زیاد</span></div>
  <p class="gf-body-heat-note">${rl}. ${note}</p></div>`;
 }
 if(!H.hasMuscle)return `<div class="card"><h3>${title}</h3><div class="empty sm">برای این روز حرکت عضله‌ای ثبت نشده</div></div>`;
 const rows=Object.keys(H.sets).filter(m=>H.sets[m]>0).sort((a,b)=>H.sets[b]-H.sets[a]);
 const rl=H.mode==='done'?(H.rpe?`فشار جلسه: ${fa(H.rpe)} از ۱۰`:'فشار جلسه ثبت نشده؛ ۷ از ۱۰ فرض شد'):'هنوز ستی ثبت نشده؛ این نقشه طبق برنامه است (فشار فرضی ۷ از ۱۰)';
 return `<div class="card"><h3>${title}</h3><div class="rowb" style="margin-bottom:6px"><b>${esc(H.name||'')}</b><span class="chip ${H.mode==='done'?'or':''}">${H.mode==='done'?'انجام‌شده':'طبق برنامه'}</span></div>
 ${bodyFig(H.sc)}
 <div class="heatleg"><span>کم</span><i></i><span>زیاد</span></div>
 <p class="mut sm" style="margin:4px 0 10px">${rl}. رنگ پررنگ‌تر یعنی ست بیشتر و فشار بیشتر روی همان عضله.</p>
 ${rows.map(m=>`<div class="mrow"><span>${m}</span><div class="bar"><i style="width:${Math.round((H.sc[m]||0)*100)}%"></i></div><span class="nums">${fnum(H.sets[m])} ست</span></div>`).join('')}</div>`;
}
/* day picker used under analytics: uses the already selected analytics week */
function heatDayCard(plan,logs){
 UI.ad=Math.min(UI.ad||0,plan.days.length-1);if(UI.ad<0)UI.ad=0;
 const pick=`<div class="strip" style="padding:0 0 8px">${plan.days.map((n,i)=>`<button class="tb ${i===UI.ad?'on':''}" onclick="go({ad:${i}})">${esc(n)}</button>`).join('')}</div>`;
 const c=heatCard(plan,logs,UI.aw,UI.ad,`نقشهٔ تمرکز عضلات، هفته ${fa(UI.aw+1)}`);
 return c.replace('<div class="rowb" style="margin-bottom:6px">',pick+'<div class="rowb" style="margin-bottom:6px">');
}
