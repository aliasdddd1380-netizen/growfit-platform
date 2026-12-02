#!/usr/bin/env python3
"""GrowFit build: index.html (start page) + student.html + coach.html + form.html + sport.html from the original files plus src/ modules."""
import re,sys,subprocess,os
os.chdir(os.path.dirname(os.path.abspath(__file__)))
R=lambda p:open(p,encoding='utf-8').read()
def W(p,s):
    os.makedirs(os.path.dirname(p),exist_ok=True);open(p,'w',encoding='utf-8').write(s)
core=R('src/intake-core.js');qr=R('src/qr.js');heat=R('src/body.js')+'\n'+R('src/heat.js');intake=R('src/coach-intake.js')
meals=R('src/meals-extra.js')+'\n'+R('src/diet-extra.js');css=R('src/style-extra.css')+R('src/live.css')+R('src/theme-base.css')+R('src/theme.css')+R('src/theme-powerfit.css')+R('src/theme-liquid.css')+R('src/theme-lab.css')+R('src/next-app.css')+R('src/next-workspace.css')+R('src/next-studio.css')+R('src/iran-ui-overrides.css')+R('src/exercise-intelligence/body-heat-map.css');biz=R('src/glass-x.js')+'\n'+R('src/sport-data.js')+'\n'+R('src/biz.js')+'\n'+R('src/diet-sys.js')+'\n'+R('src/train-x.js')+'\n'+R('src/class-x.js')+'\n'+R('src/sport-x.js')+'\n'+R('src/live-x.js')+'\n'+R('src/dash-x.js')+'\n'+R('src/next-app.js')+'\n'+R('src/next-workspace.js')+'\n'+R('src/next-studio.js')+'\n'+R('src/exercise-energy-engine.js')
# ---------- form.html ----------
form=R('src/form.template.html').replace('/*@THEME@*/',R('src/theme-base.css')).replace('/*@SPDATA@*/',R('src/sport-data.js')).replace('/*@CORE@*/',core).replace('/*@QR@*/','')
form=form.replace('</style>',R('src/theme-powerfit.css')+R('src/theme-liquid.css')+R('src/theme-lab.css')+R('src/next-app.css')+R('src/next-workspace.css')+R('src/next-studio.css')+'</style>',1)
W('dist/form.html',form)
# ---------- sport.html (suggestion test) ----------
sport=R('src/sport.template.html').replace('/*@THEME@*/',R('src/theme-base.css')).replace('/*@SPDATA@*/',R('src/sport-data.js')).replace('/*@SPENGINE@*/',R('src/sport-engine.js'))
sport=sport.replace('</style>',R('src/theme-powerfit.css')+R('src/theme-liquid.css')+R('src/theme-lab.css')+R('src/next-app.css')+R('src/next-workspace.css')+R('src/next-studio.css')+'</style>',1)
W('dist/sport.html',sport)
# ---------- admin console ----------
W('dist/admin.html',R('src/admin.template.html'))
W('dist/admin.css',R('src/admin.css'))
W('dist/admin.js',R('src/admin.js'))
# ---------- app ----------
s=R('src/base-coach.html')
def rep(a,b,n=1):
    global s
    c=s.count(a)
    if c!=n: sys.exit('ANCHOR FAILED (%d found, need %d): %s'%(c,n,a[:90]))
    s=s.replace(a,b)
rep("const fresh=()=>({role:null,pin:null,clients:[],student:{cid:null,profile:null,plan:null,diet:null,corr:null,logs:{},weights:[],dietLog:{},start:null,trial:{}}});",
    "const fresh=()=>({role:null,pin:null,clients:[],pending:[],formCfg:{},student:{cid:null,profile:null,plan:null,diet:null,corr:null,logs:{},weights:[],dietLog:{},start:null,trial:{},bodyHist:[],formLink:''}});")
rep("let DB=load();\nDB.student.trial=DB.student.trial||{};",
    "let DB=load();\nfunction normDB(){DB.student.trial=DB.student.trial||{};DB.student.bodyHist=Array.isArray(DB.student.bodyHist)?DB.student.bodyHist:[];DB.student.formLink=cleanUrl(DB.student.formLink);DB.formCfg=DB.formCfg&&typeof DB.formCfg==='object'?DB.formCfg:{};DB.clients=Array.isArray(DB.clients)?DB.clients:[];reCleanForms()}")
rep("DB=d.data;DB.student.trial=DB.student.trial||{};","DB=d.data;normDB();")
rep("corr:{items:[],note:''},logs:null};DB.clients.push(c);save();go({cid:c.id,ctab:'profile',w:0,d:0})","corr:{items:[],note:''},logs:null,forms:[],neck:''};DB.clients.push(c);save();go({cid:c.id,ctab:'profile',w:0,d:0})")
rep("const CT=[['profile','پروفایل'],['plan','تمرین']","const CT=[['profile','پروفایل'],['forms','فرم‌ها'],['plan','تمرین']")
rep("{profile:profileTab,plan:planTab,","{profile:profileTab,forms:formsTab,plan:planTab,")
rep("${tile(nr,'گزارش جدید')}</div>${list}","${tile(nr,'گزارش جدید')}</div>${pendingBlock()}<h3 style=\"margin:14px 0 8px\">شاگردان</h3>${list}")
rep('<input type="file" id="file" accept=".json,.fitplan,application/json" hidden>','<input type="file" id="file" accept=".json,.fitplan,application/json" multiple hidden>')
rep("$('#file').onchange=async e=>{const f=e.target.files[0];e.target.value='';if(!f)return;let d;try{d=JSON.parse(await f.text())}catch(err){return toast('فایل معتبر نیست')}handleFile(d)};",
"""$('#file').onchange=async e=>{
 const files=[...e.target.files].slice(0,30);e.target.value='';if(!files.length)return;
 const cid=UI.itCid||'';UI.itCid='';const sum={ok:0,dup:0,bad:0,other:0};let lastErr='';
 const tc=cid&&DB.clients.find(x=>x.id===cid),prevNew=tc?(newestForm(tc)||{}).id:null;
 for(const f of files){
  if(f.size>25e6){sum.bad++;continue}
  let d;try{d=JSON.parse(await f.text())}catch(err){sum.bad++;continue}
  if(d&&d.app==='fitplan'&&d.kind==='intake'){
   if(DB.role!=='coach'||!UI.unlocked){toast('فرم شاگرد فقط در حالت مربی باز می‌شود');return}
   const r=intakeImport(d,cid);if(r==='ok')sum.ok++;else if(r==='dup')sum.dup++;else{sum.bad++;lastErr=r}
  }else{sum.other++;handleFile(d)}
 }
 if(sum.ok||sum.dup||(sum.bad&&!sum.other)){
  if(sum.ok&&tc){const nf=newestForm(tc);if(nf&&nf.id!==prevNew&&confirm('فرم جدیدتری وارد شد. پروفایل شاگرد با آن به‌روز شود؟ (سن، وزن، دورها، سطح فعالیت، هدف و ناهنجاری‌های جدید)'))applyFormToProfile(tc,nf)}
  if(sum.ok)save();
  const msg=[sum.ok&&fa(sum.ok)+' فرم وارد شد',sum.dup&&fa(sum.dup)+' فرم تکراری بود',sum.bad&&fa(sum.bad)+' فایل نامعتبر بود'+(lastErr&&sum.bad===1?': '+lastErr:'')].filter(Boolean).join('، ');
  if(sum.ok&&cid)UI.ctab='forms';
  render(false);toast(msg);
 }
};""")
rep("if(BUILD!=='student'&&(DB.role!=='coach'||!UI.unlocked)){location.href='login.html?role=coach';return ''}\n if(UI.screen==='settings')return settingsView();",
    "if(BUILD!=='student'&&(DB.role!=='coach'||!UI.unlocked)){location.href='login.html?role=coach';return ''}\n if(DB.role==='coach'&&UI.screen==='pform')return pformView();\n if(DB.role==='coach'&&UI.screen==='formlink')return formLinkView();\n if(UI.screen==='settings')return settingsView();")
rep("plan:pl,diet:c.diet,corr:c.corr};","plan:pl,diet:c.diet,corr:c.corr,bodyHist:formRows(c),formLink:formLink()};")
rep("s.cid=d.cid;s.profile=d.profile||{};s.profile.energyAccounting=normalizeEnergyAccounting(s.profile.energyAccounting);s.plan=d.plan;","s.cid=d.cid;s.profile=d.profile||{};s.profile.energyAccounting=normalizeEnergyAccounting(s.profile.energyAccounting);s.plan=d.plan;if(Array.isArray(d.bodyHist))s.bodyHist=cleanRows(d.bodyHist);s.formLink=cleanUrl(d.formLink);")
rep("['ارجاع به متخصص طبق نظر پزشک',1,'—']]\n};","['ارجاع به متخصص طبق نظر پزشک',1,'—']],\n'عدم تقارن لگن':[['پل سرینی تک‌پا',3,'10'],['پلانک جانبی',3,'20 ثانیه'],['کلمشل',3,'15'],['ارجاع به متخصص طبق نظر پزشک',1,'—']]\n};")
rep(" ${hasMus?`<div class=\"card\"><h3>ست هر عضله در یک هفته</h3>"," ${hasMus?heatDayCard(plan,logs):''}\n ${hasMus?`<div class=\"card\"><h3>ست هر عضله در یک هفته</h3>")
rep("const anaView=()=>analyticsHTML(S().plan,S().logs);","const anaView=()=>analyticsHTML(S().plan,S().logs)+cmpCard(S().bodyHist||[],(S().profile||{}).goal,'تغییرات بدن از فرم‌ها');")
rep("function repTab(c){","function repTab(c){return cmpCard(formRows(c),c.goal,'تغییرات بدن از فرم‌ها')+repTab0(c)}\nfunction repTab0(c){")
rep("حدود ۱۰ تا ۲۰ ست در هفته برای هر عضله معمول است.</p></div>`;\n}","حدود ۱۰ تا ۲۰ ست در هفته برای هر عضله معمول است.</p></div>`+heatCard(p,{},UI.w,UI.d,'نقشهٔ بدن این روز (طبق برنامه)');\n}")
rep("هنوز وزنی ثبت نشده</div>'}</div>`;","هنوز وزنی ثبت نشده</div>'}</div>\n ${cmpCard(s.bodyHist||[],p.goal,'تغییرات بدن از فرم‌ها')}${formCard()}`;")
rep("A.open=id=>go({cid:id,ctab:'profile',w:0,d:0,aw:0});","A.open=id=>go({cid:id,ctab:'profile',w:0,d:0,aw:0,paste:false,fx:''});")
rep("if(DB.role==='student')UI.w=firstOpenWeek();\nrender(false);","normDB();\nif(DB.role==='student')UI.w=firstOpenWeek();\nrender(false);")
rep("const MT=[['bf','صبحانه']","/*@@MEALS@@*/\nconst MT=[['bf','صبحانه']")
s=s.replace("/*@@MEALS@@*/",meals)
rep("'use strict';\n/* ================= helpers","'use strict';\n"+qr+"\n"+core+"\n/* ================= helpers")
rep("const A={};\n","const A={};\n"+heat+"\n"+intake+"\n"+biz+"\n"+R('src/micro-data.js')+"\n"+R('src/micro-x.js')+"\n"+R('src/msg-x.js')+"\n")
rep("</style>",css+"</style>")

# ---------- business module hooks: pricing, discounts, payments, templates, search, reminders, consent ----------
rep("['plan','تمرین']","['fin','مالی'],['plan','تمرین']")
rep("forms:formsTab,","forms:formsTab,fin:finTab,")
rep("DB.clients=Array.isArray(DB.clients)?DB.clients:[];reCleanForms()}","DB.clients=Array.isArray(DB.clients)?DB.clients:[];normBiz();reCleanForms()}")
rep("function profileTab(c){\n","function profileTab(c){return bizTop(c)+profileTab0(c)}\nfunction profileTab0(c){\n")
rep("function planTab(c){\n","function planTab(c){return tplBar(c)+planTab0(c)+studioLibrary(c)}\nfunction planTab0(c){\n")
_n=len(re.findall(r"const list=DB\.clients\.map\(.*?\.join\(''\)\|\|'<div class=\"empty\">[^']*</div>';",s,flags=re.S))
if _n!=1: sys.exit('LIST ANCHOR FAILED (%d)'%_n)
s=re.sub(r"const list=DB\.clients\.map\(.*?\.join\(''\)\|\|'<div class=\"empty\">[^']*</div>';",lambda m:"const list='<div id=\"clist\">'+clientListHTML()+'</div>';",s,count=1,flags=re.S)
rep('<h3 style="margin:14px 0 8px">شاگردان</h3>${list}','${bizAlerts()}<h3 style="margin:14px 0 8px">شاگردان</h3>${clientBar()}${list}')
rep("A.backup=()=>dl({app:'fitplan',kind:'backup',data:DB},'growfit-backup-'+iso()+'.json');","A.backup=()=>{biz().lastBackup=Date.now();save();dl({app:'fitplan',kind:'backup',data:DB},'growfit-backup-'+iso()+'.json')};")
rep("if(DB.role==='coach'&&UI.screen==='pform')return pformView();","if(DB.role==='coach'&&UI.screen==='biz')return bizView();\n if(DB.role==='coach'&&UI.screen==='pform')return pformView();")
rep("${coach?'<div class=\"card\"><h3>رمز مربی</h3>","${coach?bizSettingsCard():''}\n ${coach?'<div class=\"card\"><h3>رمز مربی</h3>")
rep("formLink:formLink()};","formLink:formLink(),sub:finPub(c)};")
rep("s.formLink=cleanUrl(d.formLink);","s.formLink=cleanUrl(d.formLink);s.sub=cleanSub(d.sub);")
rep("function meView(){\n","function meView(){return subCard()+meView0()}\nfunction meView0(){\n")
rep("function homeView(){\n","function homeView(){return subNudge()+homeView0()}\nfunction homeView0(){\n")
rep("  if(!importPlan(d))return;UI.screen=null;","  if(!validPlanFile(d))return toast('فایل برنامه ناقص یا خراب است');if(!importPlan(d))return;UI.screen=null;")
rep("if(confirm('همه اطلاعات فعلی با پشتیبان جایگزین شود؟'))","if(!d.data||typeof d.data!=='object'||!d.data.student||typeof d.data.student!=='object'||!Array.isArray(d.data.clients||[]))return toast('فایل پشتیبان خراب است');if(confirm('همه اطلاعات فعلی با پشتیبان جایگزین شود؟'))")


# ---------- diet systems + fasting designer hooks ----------
rep("function normDietObj(d){\n if(!d||!d.meals)return;","function normDietObj(d){\n normDietX(d);if(!d||!d.meals)return;")
rep(r'''<span class="chip">F ${fa(x.f)}</span></div>''',r'''<span class="chip">F ${fa(x.f)}</span></div>${microBank(x.i)}''')
rep(r'''<p class="mut sm">${fa(L.length)} مورد از ${fa(tot)} وعده «${MTN[o.t]}»</p>''',r'''${microFoodTable()}<p class="mut sm">${fa(L.length)} مورد از ${fa(tot)} وعده «${MTN[o.t]}»</p>''')
rep("function dietTab(c){\n","function dietTab(c){return dietSysCard(c)+fastCard(c)+dietTab0(c)}\nfunction dietTab0(c){\n")
rep("function sDietView(){\n","function sDietView(){return dietStudentTop()+sDietView0()}\nfunction sDietView0(){\n")
rep("let L=mealBank().filter(x=>x.t===o.t);\n const q=","let L=mealBank().filter(x=>x.t===o.t&&sysOk(x,o));\n const q=")
rep("<p class=\"mut sm\">${fa(L.length)} مورد از ${fa(tot)} وعده «${MTN[o.t]}»</p>","${sysBar(o)}<p class=\"mut sm\">${fa(L.length)} مورد از ${fa(tot)} وعده «${MTN[o.t]}»</p>")
rep("تا ${fa(Math.round(t.hi))}</div>`;","تا ${fa(Math.round(t.hi))}</div>`+pdfDietExtra(src.diet);")


# ---------- v9: micronutrients + water ----------
rep("function sDietView(){return dietStudentTop()+sDietView0()}","function sDietView(){return dietStudentTop()+microDayCard()+sDietView0()}")
rep(r'''<span class="chip">F ${fa(Math.round(num(o.f)))}</span></div></div></div></div>''',r'''<span class="chip">F ${fa(Math.round(num(o.f)))}</span></div>${microOpt(o)}</div></div></div>''')
rep("function optCard(o,i,j,x){","function optCard(o,i,j,x){return optCard0(o,i,j,x)+microOpt(o)}\nfunction optCard0(o,i,j,x){")
rep("function dietTab(c){return dietSysCard(c)+fastCard(c)+dietTab0(c)}","function dietTab(c){return dietSysCard(c)+fastCard(c)+dietTab0(c)+microPlanCard(c)}")

# ---------- v9: offline coach<->athlete messages ----------
rep("bodyHist:formRows(c),","bodyHist:formRows(c),msg:(c.msgOut||[]).slice(-30),")
rep("DB.role='student';save();return true;","msgMerge(s,'msgIn',d.msg);DB.role='student';save();return true;")
rep("weights:s.weights,dietLog:s.dietLog,energyAccounting:normalizeEnergyAccounting(p.energyAccounting)},file:","weights:s.weights,dietLog:s.dietLog,energyAccounting:normalizeEnergyAccounting(p.energyAccounting),msg:(s.msgOut||[]).slice(-30)},file:")
rep("c.logs={at:d.exported,logs:d.logs||{},weights:d.weights||[],dietLog:d.dietLog||{},energyAccounting:normalizeEnergyAccounting(d.energyAccounting),start:d.start};","c.logs={at:d.exported,logs:d.logs||{},weights:d.weights||[],dietLog:d.dietLog||{},energyAccounting:normalizeEnergyAccounting(d.energyAccounting),start:d.start};msgMerge(c,'msgIn',d.msg);")
rep("function sendTab(c){","function sendTab(c){return msgCoachCard(c)+sendTab0(c)}\nfunction sendTab0(c){")
rep("function repTab(c){","function repTab(c){return msgInCard(c)+repTab0(c)}\nfunction repTab0(c){")

# ---------- v9: login page hand-off (PIN is still verified by the app's own lock) ----------
rep("window.addEventListener('beforeinstallprompt'","try{const raw=sessionStorage.getItem('gf_entry_r3');sessionStorage.removeItem('gf_entry_r3');sessionStorage.removeItem('gf_pin');sessionStorage.removeItem('growfit_coach_unlocked');if(raw&&BUILD!=='student'){const t=JSON.parse(raw);if(Date.now()-t.at>=0&&Date.now()-t.at<30000&&/^[0-9]{4,8}$/.test(t.pin)&&((DB.pin&&hp(t.pin)===DB.pin)||(!DB.pin&&!S().plan&&t.pin===t.confirm))){DB.role='coach';if(!DB.pin)DB.pin=hp(t.pin);UI.unlocked=true;UI.fails=0;save();}}}catch(e){}window.addEventListener('beforeinstallprompt'")

# ---------- training extras: day types, cardio, WODs, classes, scroll ----------
rep("const C=()=>DB.clients.find(c=>c.id===UI.cid);","const C=()=>UI.cvc?UI.cvc():DB.clients.find(c=>c.id===UI.cid);")
rep("const go=o=>{Object.assign(UI,o);render(false);scrollTo(0,0)};","const go=o=>{const K=['w','d','aw','aex','date','meSub'],ks=Object.keys(o),keep=ks.length>0&&ks.every(k=>K.indexOf(k)>=0);Object.assign(UI,o);render(keep);if(!keep)scrollTo(0,0)};")
rep("const y=scrollY,sk=(DB.role==='coach'?(C()&&C().sport):(S().profile&&S().profile.sport))||'body',sp=SPORTS[sk]||SPORTS.body;","const y=scrollY,sk=curSportKey(),sp=SPORTS[sk]||SPORTS.body;")
rep("$('#app').innerHTML=view();if(keep)scrollTo(0,y);","const sh=document.querySelector('.sheet>div'),sy2=sh?sh.scrollTop:0,pSg=UI._sg;$('#app').innerHTML=view();if(keep)scrollTo(0,y);{const sh2=document.querySelector('.sheet>div'),cSg=sheetSig();if(sh&&sh2&&pSg===cSg)sh2.scrollTop=sy2;UI._sg=cSg}")
rep("if(DB.role==='coach'&&UI.screen==='biz')return bizView();","if(UI.cvc&&UI.screen!=='classes'){UI.cvc=null;UI.csid=null}\n if(DB.role==='coach'&&UI.screen==='classes')return classesView();\n if(DB.role==='coach'&&UI.screen==='biz')return bizView();")
rep("function exCard(e,i){\n","function exCard(e,i){return exCardX(e,i)}\nfunction exCard0(e,i){\n")
rep("function exBlock(e,L){\n","function exBlock(e,L){return exBlockX(e,L)}\nfunction exBlock0(e,L){\n")
rep("function pdfParams(e,src,wi){\n","function pdfParams(e,src,wi){return pdfParamsX(e,src,wi)}\nfunction pdfParams0(e,src,wi){\n")
rep("const k=kindOf(e),RS2=(k==='game'||k==='card')?num(e.rest)*60:RS;","const k=kindOf(e),RS2=(k==='game'||k==='card')?num(e.rest)*60:RS;")
rep("(MUSK.indexOf(k)>=0?(num(e.weight)||''):'');","(MUSK.indexOf(k)>=0?(num(e.weight)||''):(k==='card'?(num(e.dist)||''):''));")
rep("const r=k==='dist'?num(e.dist):(k==='int'||k==='game')?num(e.work):r0;","const r=k==='dist'?num(e.dist):k==='card'?num(e.work):(k==='int'||k==='game')?num(e.work):r0;")
rep("else if(k==='game')r.cond+=num(x.r)});","else if(k==='game')r.cond+=num(x.r);else if(k==='card')r.cond+=num(x.r);else if(k==='wod')r.cond+=wodMin(e,x)});")
rep("const p=c.plan,sp=SPORTS[c.sport||'body'];\n if(!p)","const p=c.plan,sp=SPORTS[daySportKey(c.plan,UI.d,c.sport)];\n if(!p)")
rep("onclick=\"go({d:${i}})\">${esc(n)}</button>","onclick=\"go({d:${i}})\">${dayIcon(p,i,c.sport)}${esc(n)}</button>")
rep("${fld('نام این روز (برای همه هفته‌ها)',inp('c.plan.days.'+UI.d,p.days[UI.d]))}","${fld('نام این روز (برای همه هفته‌ها)',inp('c.plan.days.'+UI.d,p.days[UI.d]))}\n ${dayTypeField(c)}")
rep("\n <div class=\"card\"><h3>افزودن حرکت</h3>${fld('سیستم تمرینی'","\n ${dayExtras(c)}<div class=\"card\"><h3>افزودن حرکت</h3>${fld('سیستم تمرینی'")
rep("c=C(),sp=SPORTS[c.sport||'body'],key=e.sys||'st'","c=C(),sp=SPORTS[dayKey()],key=e.sys||'st'")
rep("A.addEx=()=>{const sp=SPORTS[C().sport||'body']","A.addEx=()=>{const sp=SPORTS[dayKey()]")
rep("const dvOf=key=>((SPORTS[(C()&&C().sport)||'body'].dov)||{})[key]||{};","const dvOf=key=>((SPORTS[C()?dayKey():'body'].dov)||{})[key]||{};")
rep("if(MUSK.indexOf(e.k)<0)e.m='کل بدن';return e}","if(MUSK.indexOf(e.k)<0)e.m='کل بدن';ensureWod(e);return e}")
rep("else e.g='';save();render()};","else e.g='';ensureWod(e);save();render()};")
rep("p.days.pop();p.weeks.forEach(w=>w.pop());save();render()","p.days.pop();p.weeks.forEach(w=>w.pop());if(p.dt)p.dt.length=Math.min(p.dt.length,p.days.length);save();render()")
rep("sp=SPORTS[(s.profile&&s.profile.sport)||'body'];\n let tot=0,dn=0;","sp=SPORTS[daySportKey(p,UI.d,s.profile&&s.profile.sport)];\n let tot=0,dn=0;")
rep("(s.profile&&s.profile.sport||'body')!=='body'?' sk':''","daySportKey(p,UI.d,s.profile&&s.profile.sport)!=='body'?' sk':''")
rep("onclick=\"go({d:${i}})\">${fin(UI.w,i)?'✓ ':''}${esc(n)}</button>","onclick=\"go({d:${i}})\">${fin(UI.w,i)?'✓ ':''}${dayIcon(p,i,s.profile&&s.profile.sport)}${esc(n)}</button>")
rep("s.cid=d.cid;s.profile=d.profile||{};s.profile.energyAccounting=normalizeEnergyAccounting(s.profile.energyAccounting);s.plan=d.plan;if(Array.isArray(d.bodyHist))s.bodyHist=cleanRows(d.bodyHist);s.formLink=cleanUrl(d.formLink);","s.cid=d.cid;s.profile=d.profile||{};s.profile.energyAccounting=normalizeEnergyAccounting(s.profile.energyAccounting);s.plan=d.plan;cleanPlanX(s.plan);if(Array.isArray(d.bodyHist))s.bodyHist=cleanRows(d.bodyHist);s.formLink=cleanUrl(d.formLink);")
rep("normBiz();reCleanForms()}","normBiz();normTrainX();reCleanForms()}")
rep("normBiz();normTrainX();reCleanForms()}","normBiz();normTrainX();normSportCfg();normLive();reCleanForms()}")
rep("if(DB.role==='coach'&&UI.screen==='classes')return classesView();","if(DB.role==='coach'&&UI.screen==='classes')return classesView();\n if(DB.role==='coach'&&UI.screen==='sports')return sportsView();\n if(UI.screen==='live')return liveView();\n if(UI.screen==='livee'&&DB.role==='coach')return liveEditView();")
rep("sub:finPub(c)};","sub:finPub(c),live:livePack(c)};")
rep("s.sub=cleanSub(d.sub);","s.sub=cleanSub(d.sub);if(Array.isArray(d.live))s.live=cleanLiveList(d.live);")
rep("}else if(d.kind==='backup'){","}else if(d.kind==='live'){liveImport(d);\n }else if(d.kind==='backup'){")
rep("const exCardX=(e,i)=>kindOf(e)==='wod'?wodCard(e,i):exCard0(e,i);","const exCardX=(e,i)=>lvWrap(e,kindOf(e)==='wod'?wodCard(e,i):exCard0(e,i));")
rep("const exBlockX=(e,L)=>kindOf(e)==='wod'?wodBlock(e,L):exBlock0(e,L);","const exBlockX=(e,L)=>lvWrap(e,kindOf(e)==='wod'?wodBlock(e,L):exBlock0(e,L));")
rep("function homeView(){return subNudge()+homeView0()}","function homeView(){return homeX()}")

rep("function clientsView(){\n","function clientsView(){return clientsViewX()}\nfunction clientsView0(){\n")
rep("UI._sg=cSg}","UI._sg=cSg}shellX();")
# Render the final authenticated view only, never the intermediate role/lock screen.
rep("normDB();\nif(DB.role==='student')UI.w=firstOpenWeek();\nrender(false);\nif(typeof window!=='undefined'){", "normDB();\nif(DB.role==='student')UI.w=firstOpenWeek();\nif(typeof window!=='undefined'){")
rep("if(typeof navigator!=='undefined'&&'serviceWorker' in navigator", "render(false);\nif(typeof navigator!=='undefined'&&'serviceWorker' in navigator")
# Panels open directly without a splash overlay.
s=s.replace('<head>','<head><style id="gf-no-entry-motion">html:not(.gf-interacted) *,html:not(.gf-interacted) *::before,html:not(.gf-interacted) *::after{animation:none!important;transition:none!important;scroll-behavior:auto!important}</style><script>function gfEnableMotion(){document.documentElement.classList.add("gf-interacted")}addEventListener("pointerdown",gfEnableMotion,{once:true});addEventListener("keydown",gfEnableMotion,{once:true});</script>',1)
# Online pages receive the verified account from the server before application initialization.
# The standalone build retains the original local mode, not a fallback for failed online login.
rep("const KEY=BUILD==='student'?'growfit_student_v2':'growfit_full_v2';", "const GF_ACCOUNT=globalThis.GF_SERVER||null;const KEY=GF_ACCOUNT?'growfit_account_'+GF_ACCOUNT.id:(BUILD==='student'?'growfit_student_v2':'growfit_full_v2');")
rep("try{const o=JSON.parse(localStorage.getItem('fitplan_v1'));", "if(GF_ACCOUNT)return fresh();try{const o=JSON.parse(localStorage.getItem('fitplan_v1'));")
rep("try{const raw=sessionStorage.getItem('gf_entry_r3');", "if(GF_ACCOUNT){DB.role=GF_ACCOUNT.role;DB.pin=null;UI.unlocked=true;}else try{const raw=sessionStorage.getItem('gf_entry_r3');")
rep("if(DB.role==='student')UI.w=firstOpenWeek();", "if(DB.role==='student')UI.w=firstOpenWeek();")
rep("function save(){try{localStorage.setItem(KEY,JSON.stringify(DB))}", "function save(){try{if(GF_ACCOUNT){DB.role=GF_ACCOUNT.role;DB.pin=null;}localStorage.setItem(KEY,JSON.stringify(DB))}")
rep("UI.unlocked=false;save();UI.screen=null;UI.cid=null;render(false);toast('بازیابی شد')", "UI.unlocked=!!GF_ACCOUNT;save();UI.screen=null;UI.cid=null;render(false);toast('بازیابی شد')")
rep("A.switchRole=()=>{UI.unlocked=false;DB.role=null;save();location.href='login.html'};", "A.switchRole=()=>{if(GF_ACCOUNT){fetch('/api/v1/auth/logout',{method:'POST'}).then(r=>{if(r.ok||r.status===401)location.replace('/login.html');else toast('خروج انجام نشد')}).catch(()=>toast('اتصال به سرور برقرار نیست'));return;}UI.unlocked=false;DB.role=null;save();location.href='login.html'};")
rep("A.changePin=()=>{if(!askPin())return;", "A.changePin=()=>{if(GF_ACCOUNT){location.href='/migration.html#password';return;}if(!askPin())return;")
rep("if(DB.pin&&!askPin())return;if(confirm('همه اطلاعات این گوشی پاک می‌شود. مطمئنی؟')){DB=fresh();if(BUILD==='student')DB.role='student';UI.unlocked=false;", "if(DB.pin&&!askPin())return;if(confirm('همه اطلاعات این گوشی پاک می‌شود. مطمئنی؟')){DB=fresh();if(BUILD==='student')DB.role='student';UI.unlocked=!!GF_ACCOUNT;")
rep("if(typeof navigator!=='undefined'&&'serviceWorker' in navigator", "if(!GF_ACCOUNT&&typeof navigator!=='undefined'&&'serviceWorker' in navigator")
# Persistent link outside the legacy view; accessible for both roles.
s=s.replace('</body>', "<script>if(globalThis.GF_SERVER){const a=document.createElement('a');a.href='/migration.html?role='+encodeURIComponent(window.GF_SERVER.role);a.textContent='حساب و انتقال اطلاعات';a.style.cssText='position:fixed;top:8px;left:8px;z-index:99;background:#202823;color:#D4FC79;border:1px solid #52634a;padding:8px 12px;border-radius:12px;font-size:12px';document.body.append(a);}</script></body>")
s=s.replace('</body>', '<script src="auto-sync.js"></script></body>')

# Native online plan sharing uses the same application state and render pipeline.
rep("/* ================= init ================= */", R('src/plan-sharing.js')+"\n/* ================= init ================= */")
rep("ارسال فایل برنامه</button>", "${GF_ACCOUNT?'ارسال آنلاین برنامه':'ارسال فایل برنامه'}</button>")
rep("با این دکمه فهرست پیام‌رسان‌های گوشی باز می‌شود (تلگرام، واتساپ، ایتا، بله، روبیکا و ...). فایل را همان‌جا برای شاگرد بفرست.", "${GF_ACCOUNT?'برنامه مستقیماً به حساب شاگرد متصل ارسال می‌شود.':'فایل را از طریق پیام‌رسان برای شاگرد بفرست.'}")
rep("هنوز برنامه‌ای نداری. فایلی که مربی فرستاده را وارد کن.", "${GF_ACCOUNT?'هنوز برنامه‌ای دریافت نشده؛ برنامه آنلاین مربی را بررسی کن.':'هنوز برنامه‌ای نداری. فایلی که مربی فرستاده را وارد کن.'}")
W('dist/plan-sharing.js',R('src/plan-sharing.js'))
# ---------- Phase 3.2: manual estimated set/rest timing is implemented in source modules ----------
W('dist/coach.html',s)
# student build = same code, student flag + student manifest
t=s
assert t.count("const BUILD='full';")==1 and t.count('href="manifest-coach.json"')==1
t=t.replace("const BUILD='full';","const BUILD='student';").replace('href="manifest-coach.json"','href="manifest-student.json"')
W('dist/student.html',t)
# start page (intro) is the site's index.html; the student app moved to student.html
W('dist/index.html',R('src/start.template.html'))
if os.path.exists('dist/intro.html'): os.remove('dist/intro.html')
W('dist/login.html',R('src/login.template.html'))
import shutil,glob
for f in glob.glob('static/*'):shutil.copy(f,'dist/'+os.path.basename(f))

# Persian font is self-hosted: no Google Fonts, CDN, or foreign network dependency.
FONT_LINK='<link rel="stylesheet" href="/growfit-fonts.css">'
for _f in ('index','login','coach','student','form','sport'):
    _t=R('dist/%s.html'%_f)
    if 'growfit-fonts.css' not in _t:
        assert _t.count('</head>')>=1
        _t=_t.replace('</head>',FONT_LINK+'</head>',1)
        W('dist/%s.html'%_f,_t)
print('built:',', '.join('%s %dKB'%(f,os.path.getsize('dist/'+f)//1024) for f in ('index.html','student.html','coach.html','form.html','sport.html')))

# Integrated schematic + per-set timer preview assets (Phase 7.1 remains the base build).
subprocess.run([sys.executable, '../tools/build_integrated_features.py'], check=True)
