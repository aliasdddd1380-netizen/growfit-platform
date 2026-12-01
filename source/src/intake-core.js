/* ===== GrowFit intake core: shared by form.html and the coach app ===== */
const IT_ANOMS={1:'لوردوز کمری (گودی کمر)',2:'کایفوز (قوز پشت و گردن)',3:'اسکولیوز (انحراف ستون فقرات)',4:'گردن جلو‌آمده',5:'شانه گرد',6:'پای پرانتزی',7:'پای ضربدری',8:'کف پای صاف',9:'عدم تقارن لگن'};
const IT_ACT={1:'کم‌تحرک (بیشتر نشسته: پشت میز، رانندگی)',2:'سبک (کمی راه رفتن در طول روز)',3:'متوسط (بیشتر ایستاده یا در حال راه رفتن)',4:'زیاد (کار فیزیکی سنگین)'};
const IT_GOAL={cut:'کاهش چربی',keep:'حفظ وزن',bulk:'افزایش حجم'};
const IT_STRESS={low:'کم',mid:'متوسط',high:'زیاد'};
const IT_PARQ=['آیا پزشک تا به حال گفته مشکل قلبی داری و فقط باید با توصیهٔ پزشک ورزش کنی؟','هنگام فعالیت بدنی، درد یا فشار در قفسهٔ سینه احساس می‌کنی؟','در یک ماه گذشته، بدون اینکه ورزش کرده باشی، درد قفسهٔ سینه داشته‌ای؟','سرگیجه یا از دست دادن تعادل و هوشیاری داشته‌ای؟','مشکل استخوان یا مفصل (مثل کمر، زانو یا لگن) داری که با ورزش بدتر شود؟','در حال حاضر برای فشار خون یا مشکل قلبی دارو مصرف می‌کنی؟','باردار هستی یا کمتر از ۶ ماه از زایمانت گذشته، یا دلیل دیگری هست که ورزش برایت ممنوع یا خطرناک باشد؟'];
const IT_CONSENT=['اطلاعاتی که در این فرم نوشته‌ام درست و کامل است. می‌دانم پنهان کردن بیماری، آسیب یا داروی مصرفی می‌تواند خطر تمرین را بالا ببرد.','می‌دانم ورزش و تغییر رژیم غذایی ریسک‌هایی مثل خستگی، درد عضلانی و آسیب دارد. اجرای درست برنامه و توقف تمرین در صورت درد، سرگیجه، تنگی نفس یا علائم غیرعادی با خودم است. این برنامه جایگزین تشخیص یا درمان پزشک نیست.','اجازه می‌دهم اطلاعات این فرم (از جمله اطلاعات بدنی و سلامت) فقط برای ارزیابی و طراحی برنامهٔ من پردازش شود. فرم ابتدا در همین مرورگر ذخیره می‌شود و فقط در صورت انتخاب خودم از طریق فایل یا پیام‌رسان به مربی منتخبم می‌رسد.','می‌دانم می‌توانم پیش از ارسال، اطلاعات را بازبینی و اصلاح کنم و برای حذف پیش‌نویس، داده‌های محلی GrowFit را از تنظیمات مرورگر پاک کنم. این فرم جایگزین تشخیص یا درمان پزشکی نیست.'];
const IT_FD='۰۱۲۳۴۵۶۷۸۹';
const itEn=s=>String(s==null?'':s).replace(/[۰-۹]/g,d=>IT_FD.indexOf(d)).replace(/[٠-٩]/g,d=>d.charCodeAt(0)-1632).replace(/[٫,،]/g,'.');
const itNum=v=>{const x=parseFloat(itEn(v));return isNaN(x)||!isFinite(x)?'':x};
const itStr=(v,max)=>String(v==null?'':v).replace(/[\u0000-\u0008\u000B-\u001F\u007F‎‏‪-‮]/g,'').replace(/\s+/g,' ').trim().slice(0,max);
const itTime=v=>{v=itEn(v);return /^([01]\d|2[0-3]):[0-5]\d$/.test(v)?v:''};
const itId=v=>/^[A-Za-z0-9_-]{6,48}$/.test(String(v))?String(v):'';
const itRange=(v,lo,hi)=>{v=itNum(v);return v!==''&&v>=lo&&v<=hi?Math.round(v*10)/10:''};
/* limits shared by the form (user-facing validation) and the coach importer (defence) */
const IT_LIM={age:[10,100],height:[100,230],weight:[25,300],waist:[30,250],hip:[30,250],neck:[20,70]};
const IT_LAB={age:'سن',height:'قد',weight:'وزن',waist:'دور کمر',hip:'دور باسن',neck:'دور گردن'};
function itClean(raw){
 try{
  if(!raw||typeof raw!=='object'||raw.app!=='fitplan'||raw.kind!=='intake')return{ok:false,err:'این فایل فرم گروفیت نیست'};
  if(!(raw.v>=1&&raw.v<=IT_V_MAX))return{ok:false,err:'نسخهٔ فرم پشتیبانی نمی‌شود'};
  const a=raw.a;if(!a||typeof a!=='object')return{ok:false,err:'اطلاعات فرم خالی است'};
  const o={name:itStr(a.name,60),phone:itEn(a.phone).replace(/[^\d+]/g,'').slice(0,15),sex:a.sex==='f'?'f':a.sex==='m'?'m':'',
   age:itRange(a.age,...IT_LIM.age),height:itRange(a.height,...IT_LIM.height),weight:itRange(a.weight,...IT_LIM.weight),
   waist:itRange(a.waist,...IT_LIM.waist),hip:itRange(a.hip,...IT_LIM.hip),neck:itRange(a.neck,...IT_LIM.neck),
   act:IT_ACT[itEn(a.act)]?String(itEn(a.act)):'',goal:IT_GOAL[a.goal]?a.goal:'',stress:IT_STRESS[a.stress]?a.stress:'',
   trainHist:itStr(a.trainHist,500),dietHist:itStr(a.dietHist,500),job:itStr(a.job,120),illness:itStr(a.illness,500),injury:itStr(a.injury,500),
   meds:itStr(a.meds,500),sleep:itTime(a.sleep),wake:itTime(a.wake),mealLimit:itStr(a.mealLimit,300),anomOther:itStr(a.anomOther,300),
   sport:/^[a-z][a-z0-9]{1,5}$/.test(a.sport||'')?a.sport:'',sportN:itStr(a.sportN,40),sportRec:(Array.isArray(a.sportRec)?a.sportRec:[]).filter(x=>/^[a-z][a-z0-9]{1,5}$/.test(x)).slice(0,3),
   anoms:[],pkg:itStr(a.pkg,40),code:itStr(a.code,24).toUpperCase().replace(/\s+/g,''),consent:null};
  (Array.isArray(a.anoms)?a.anoms:[]).forEach(x=>{x=parseInt(itEn(x),10);if(IT_ANOMS[x]&&o.anoms.indexOf(x)<0)o.anoms.push(x)});
  o.anoms.sort((p,q)=>p-q);
  if(raw.v>=2){
   const c=a.consent&&typeof a.consent==='object'?a.consent:{},p={};
   IT_PARQ.forEach((q,i)=>{const v=c.parq&&c.parq['p'+(i+1)];p['p'+(i+1)]=v==='y'?'y':v==='n'?'n':''});
   const ts=Number(c.ts);
   o.consent={agree:c.agree===true,sig:itStr(c.sig,60),ts:ts>1.6e12&&ts<Date.now()+864e5*2?ts:0,parq:p};
   if(!o.consent.agree||o.consent.sig.length<3)return{ok:false,err:'رضایت‌نامه تأیید یا امضا نشده است'};
   if(Object.keys(p).some(k=>!p[k]))return{ok:false,err:'پاسخ پرسش‌های سلامت کامل نیست'};
  }
  if(!o.name)return{ok:false,err:'نام در فرم نیست'};
  if(o.age===''||o.height===''||o.weight===''||!o.sex)return{ok:false,err:'سن، قد، وزن یا جنسیت در فرم نیست یا خارج از محدوده است'};
  const created=Number(raw.created),now=Date.now();
  const cr=created>1.6e12&&created<now+864e5*2?created:now;
  let d=/^\d{4}-\d{2}-\d{2}$/.test(String(raw.d))?String(raw.d):'';
  if(!d||Math.abs(new Date(d+'T12:00:00')-cr)>864e5*3)d=itIso(new Date(cr));
  const c=raw.coach&&typeof raw.coach==='object'?raw.coach:{};
  return{ok:true,data:{v:raw.v,id:itId(raw.id)||('f'+cr.toString(36)+Math.random().toString(36).slice(2,6)),pid:itId(raw.pid),created:cr,d,coach:{n:itStr(c.n,60),p:itEn(c.p).replace(/[^\d+]/g,'').slice(0,15)},a:o}};
 }catch(e){return{ok:false,err:'فایل قابل خواندن نیست'}}
}
const IT_V_MAX=2;
const itIso=d=>d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0');
/* text code: a safe fallback when a messenger refuses the .json file (works pasted into any chat) */
function itEncode(pack){const b=new TextEncoder().encode(JSON.stringify(pack));let s='';for(let i=0;i<b.length;i+=0x8000)s+=String.fromCharCode.apply(null,b.subarray(i,i+0x8000));return 'GF1:'+btoa(s).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'')}
function itDecode(text){
 const m=String(text||'').match(/GF1:([A-Za-z0-9_-]{20,})/);if(!m)return null;
 try{let b=m[1].replace(/-/g,'+').replace(/_/g,'/');while(b.length%4)b+='=';const s=atob(b),u=new Uint8Array(s.length);for(let i=0;i<s.length;i++)u[i]=s.charCodeAt(i);return JSON.parse(new TextDecoder().decode(u))}catch(e){return null}
}
/* US-Navy circumference estimate of body fat %. An estimate only, never a diagnosis. */
function itBodyFat(a){
 const h=+a.height,w=+a.waist,n=+a.neck,hp=+a.hip;if(!h||!w||!n)return null;
 let bf;
 if(a.sex==='f'){if(!hp||w+hp-n<=0)return null;bf=495/(1.29579-0.35004*Math.log10(w+hp-n)+0.221*Math.log10(h))-450}
 else{if(w-n<=0)return null;bf=495/(1.0324-0.19077*Math.log10(w-n)+0.15456*Math.log10(h))-450}
 return isFinite(bf)&&bf>2&&bf<65?Math.round(bf*10)/10:null;
}
