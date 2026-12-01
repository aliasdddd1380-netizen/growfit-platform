/* ===== GrowFit sport suggestion engine (suggestion only, never a prescription) ===== */
const SP_GOALS={
 fat:['کاهش چربی و وزن',{aer:1,cal:1.2,mus:.4,pow:.2}],
 muscle:['رشد عضله و فرم بدن',{mus:1.2,str:1,cal:.15}],
 strong:['قدرت و توان بیشتر',{str:1.2,pow:1,mus:.5}],
 health:['سلامت عمومی و طول عمر',{aer:.8,str:.5,mob:.6,bal:.5,mnd:.3,imp:-.5}],
 endur:['استقامت و آمادگی قلبی',{aer:1.2,cal:.5}],
 skill:['یادگیری مهارت و تفریح',{tec:.8,bal:.7,spd:.6,soc:.3}],
 comp:['رقابت و مسابقه',{cmp:1.2,tec:.5,spd:.5,pow:.5}],
 stress:['کاهش استرس و آرامش',{mnd:1.2,out:.5,imp:-.4,cmp:-.4}],
 flex:['انعطاف، پاسچر و تعادل',{mob:1.2,bal:.8,mnd:.5,imp:-.3}],
 social:['دوستی و فضای گروهی',{soc:1.2,cmp:.2}]
};
const SP_MOT=[['fit','سالم و آماده بودن بدن'],['app','ظاهر و فرم بدن'],['cmp','چالش و بهتر شدن در یک مهارت'],['soc','بودن با دیگران'],['fun','لذت و شادی همان لحظه']];
const SP_DIMTXT={aer:'تقویت استقامت قلبی و تنفسی',str:'افزایش قدرت',pow:'توان انفجاری و پرش',spd:'سرعت و چابکی',mob:'افزایش انعطاف و دامنهٔ حرکتی',bal:'بهبود تعادل و هماهنگی',mnd:'آرامش و تمرکز ذهنی',mus:'ساخت و حفظ عضله',cal:'مصرف انرژی بالا',tec:'یادگیری مهارت جدید',soc:'فضای گروهی و دوستانه',cmp:'امکان رقابت و مسابقه'};
const spClamp=(x,a,b)=>Math.max(a,Math.min(b,x));
const spVal=(p,d)=>p[SPD.indexOf(d)];
function spMetrics(a){
 const h=+a.h||0,w=+a.w||0,bmi=h&&w?w/Math.pow(h/100,2):0;
 const puI=spClamp(+a.pu||0,0,4),jogI=spClamp(+a.jog||0,0,4),rch=spClamp(+a.reach||0,0,2),bal=spClamp(+a.bal||0,0,2),act=spClamp((+a.act||2)-1,0,3);
 const exp=a.exp==='reg'?5:a.exp==='past'?2.5:0;
 const fit=(puI/4*5+jogI/4*5+act/3*5+exp)/4;
 return{bmi,fit,flex:(rch+bal)/4*5,act,exp:a.exp||'none'};
}
function spRank(a,cfg){
 cfg=cfg||{};a=a||{};
 const M=spMetrics(a),age=+a.age||30,offered=cfg.offered||{},list=(cfg.list&&cfg.list.length)?cfg.list:Object.keys(SPORT_BY).map(k=>SPORT_BY[k]);
 const goals=[a.g1||'health'].concat(a.g2&&a.g2!==a.g1&&a.g2!=='none'?[a.g2]:[]);
 const gW=goals.length>1?[.65,.35]:[1];
 const mot=Object.assign({fit:3,app:3,cmp:3,soc:3,fun:3},a.mot||{});
 const mSum=SP_MOT.reduce((s,m)=>s+(+mot[m[0]]||3),0)||15;
 const like=a.like||[],never=a.never||[],pains=a.pain||[],cond=a.cond||[],places=(a.places&&a.places.length?a.places:['home']).concat(['home']);
 const t5=v=>((+v||3)-1)/4*5; /* 1..5 -> 0..5 */
 const likeCats=new Set(like.map(k=>(SPORT_BY[k]||{}).cat).filter(Boolean));
 const parqYes=(a.parq||[]).filter(x=>x==='y').length;
 const res=[];
 list.forEach(S=>{
  const P=S.p,ex=[],warn=[],why=[];
  if(never.indexOf(S.k)>=0)return;
  const conTol=[0,1.5,3,4,5][spClamp((+a.con||3)-1,0,4)];
  if((+a.con||3)===1&&spVal(P,'con')>=3)return;
  if(cond.indexOf('preg')>=0&&(spVal(P,'con')>=2||S.rk.indexOf('hd')>=0||(spVal(P,'bal')>=5&&spVal(P,'imp')>=2)||spVal(P,'pow')>=4||spVal(P,'str')>=5))return;
  /* goal fit */
  let gf=0;
  goals.forEach((g,gi)=>{
   const w=(SP_GOALS[g]||SP_GOALS.health)[1];let pos=0,ps=0,ng=0;
   Object.keys(w).forEach(d=>{const v=spVal(P,d)/5;if(w[d]>0){pos+=w[d];ps+=w[d]*v}else ng+=-w[d]*v});
   let s=pos?ps/pos:0;s=s-ng*.5;
   if(g==='fat'&&M.bmi>=30)s-=spVal(P,'imp')/5*.35;
   gf+=gW[gi]*spClamp(s,0,1);
  });
  /* preference fit */
  const cl=(v,t)=>1-Math.abs(v-t)/5;
  const items=[[1,cl(spVal(P,'soc'),t5(a.soc))],[1,cl(spVal(P,'cmp'),t5(a.cmp))],[.6,cl(spVal(P,'out'),t5(a.out))],[.9,cl(spVal(P,'tec'),t5(a.tec))]];
  const cv=spVal(P,'con');items.push([1.2,cv>conTol?spClamp(1-(cv-conTol)/3,0,1):1-(conTol-cv)*.04]);
  const iv=(spVal(P,'cal')+Math.max(spVal(P,'aer'),spVal(P,'pow'),spVal(P,'str')))/2;items.push([1,cl(iv,t5(a.int))]);
  let wsum=0,pf=0;items.forEach(x=>{wsum+=x[0];pf+=x[0]*x[1]});pf/=wsum;
  if(spVal(P,'wat')>=3&&a.swim==='no'){pf*=.55;warn.push('برای این رشته باید اول شنا یاد بگیری')}
  else if(spVal(P,'wat')>=3&&a.swim==='basic'){pf*=.85}
  /* motive fit */
  const mv={fit:(spVal(P,'aer')+spVal(P,'str')+spVal(P,'cal'))/15,app:(spVal(P,'mus')*1.5+spVal(P,'cal')+spVal(P,'str')*.5)/15,cmp:(spVal(P,'tec')+spVal(P,'cmp')+spVal(P,'pow'))/15,soc:spVal(P,'soc')/5,fun:(spVal(P,'spd')+spVal(P,'bal')+spVal(P,'out')*.5+spVal(P,'soc')*.5)/12};
  let mf=0;SP_MOT.forEach(m=>{mf+=(+mot[m[0]]||3)*mv[m[0]]});mf=spClamp(mf/mSum,0,1);
  /* practical fit */
  const okPlace=S.nd.some(p=>places.indexOf(p)>=0);
  let prac=okPlace?1:.3;
  if(!okPlace)warn.push('دسترسی به محل برگزاری: '+S.nd.map(p=>SP_PLACE[p]).filter(Boolean)[0]);
  const cst=spVal(P,'cst');
  if(a.budget==='low'&&cst>=3){prac*=.55;warn.push('هزینه و تجهیزات این رشته بالاست')}else if(a.budget==='low'&&cst===2)prac*=.85;else if(a.budget==='mid'&&cst>=4)prac*=.8;
  /* safety */
  let sf=1;
  S.rk.forEach(r=>{if(pains.indexOf(r)>=0){sf*=.78;warn.push('با توجه به مشکل '+SP_RISK[r]+'، قبل از شروع با پزشک یا فیزیوتراپ مشورت کن')}});
  if(cond.indexOf('asthma')>=0&&(spVal(P,'aer')>=4)){sf*=.88;warn.push('آسم: شدت را آرام بالا ببر و داروی تنفسی همراهت باشد')}
  if(cond.indexOf('bp')>=0&&(S.rk.indexOf('ht')>=0||spVal(P,'str')>=5)){sf*=.7;warn.push('فشار خون یا مشکل قلبی: حتماً با پزشک هماهنگ کن')}
  if(cond.indexOf('diab')>=0&&spVal(P,'cal')>=5){sf*=.95}
  if(cond.indexOf('osteo')>=0&&(spVal(P,'con')>=3||spVal(P,'imp')>=4)){sf*=.7;warn.push('پوکی استخوان: ورزش‌های پرضربه یا برخوردی خطر شکستگی دارند')}
  if(cond.indexOf('preg')>=0){sf*=1-.08*spVal(P,'imp');warn.push('بارداری: حتماً برنامه را با پزشک زنان هماهنگ کن')}
  if(M.bmi>=30){sf*=1-.06*spVal(P,'imp');if(spVal(P,'imp')>=4)warn.push('شاخص توده بدنی بالا: ورزش‌های پرضربه را با احتیاط و تدریجی شروع کن')}
  if(M.bmi>=35)sf*=1-.05*spVal(P,'imp');
  if(age>=50){sf*=1-.04*spVal(P,'con')-.03*spVal(P,'imp');if(spVal(P,'con')>=4)warn.push('در سن بالاتر، ورزش‌های برخوردی ریسک بیشتری دارند')}
  if(age>=60)sf*=1-.03*spVal(P,'pow');
  if(age<16&&spVal(P,'str')>=5)sf*=.8;
  sf=spClamp(sf,.15,1);
  /* entry difficulty for beginners */
  let ef=1;
  if(M.fit<2.2&&M.exp==='none'){ef=1-.25*Math.max(0,(spVal(P,'tec')-3)/2)-.2*Math.max(0,Math.max(spVal(P,'aer'),spVal(P,'pow'),spVal(P,'str'))-4);if(ef<.9)warn.push('برای شروع سخت است؛ با مربی و مرحله‌ای پیش برو')}
  let score=100*(.38*gf+.28*pf+.16*mf+.18*prac)*sf*ef;
  if(like.indexOf(S.k)>=0){score+=8;why.push('قبلاً از این ورزش لذت برده‌ای')}else if(likeCats.has(S.cat)){score+=3;why.push('شبیه ورزش‌هایی است که دوست داشته‌ای')}
  const off=offered[S.k];if(off){score+=3;why.push('در باشگاه برگزار می‌شود')}
  score=spClamp(score,0,99);
  /* reasons from goal dims */
  const w0=(SP_GOALS[goals[0]]||SP_GOALS.health)[1],cands=Object.keys(w0).filter(d=>w0[d]>0&&SP_DIMTXT[d]).map(d=>[d,w0[d]*spVal(P,d)]).sort((x,y)=>y[1]-x[1]).filter(x=>spVal(P,x[0])>=4).slice(0,2);
  cands.forEach(c=>why.unshift(SP_DIMTXT[c[0]]+' (هم‌راستا با هدف «'+SP_GOALS[goals[0]][0]+'»)'));
  if((+a.soc||3)>=4&&spVal(P,'soc')>=4)why.push('فضای گروهی یا تیمی دارد؛ مطابق سلیقه‌ات');
  if((+a.soc||3)<=2&&spVal(P,'soc')<=2)why.push('بدون وابستگی به هم‌تیمی و با برنامهٔ خودت قابل انجام است');
  if((+a.out||3)>=4&&spVal(P,'out')>=4)why.push('در فضای باز انجام می‌شود');
  if(spVal(P,'imp')<=1&&(M.bmi>=28||age>=45||pains.indexOf('kn')>=0))why.push('فشار کمی روی مفاصل دارد');
  if(spVal(P,'con')>=4&&conTol>=4)why.push('برخورد بدنی را دوست داری');
  res.push({k:S.k,s:S,score:Math.round(score),why:why.slice(0,3),warn:warn.slice(0,3),off:off||null,parts:{g:gf,p:pf,m:mf,pr:prac,sf,ef}});
 });
 res.sort((x,y)=>y.score-x.score);
 if(cfg.only){const o=res.filter(r=>r.off);if(o.length)return{list:o,metrics:M,parqYes,all:res}}
 return{list:res,metrics:M,parqYes,all:res};
}
const spLabel=s=>s>=80?'تناسب عالی':s>=70?'تناسب خیلی خوب':s>=60?'تناسب خوب':s>=48?'قابل‌قبول':'تناسب کم';
