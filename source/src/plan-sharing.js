/* Integrated delivery: runs inside the existing GrowFit application scope. */
if(GF_ACCOUNT){
 const gfPlanUser=GF_ACCOUNT;
 const gfPlanAPI=async(path,method='GET',data)=>{
  const r=await fetch('/api/v1/'+path,{method,cache:'no-store',headers:{'Content-Type':'application/json','X-GrowFit-Role':gfPlanUser.role,'X-GrowFit-Owner':gfPlanUser.id},...(data?{body:JSON.stringify(data)}:{})});
  const v=await r.json().catch(()=>({}));if(!r.ok)throw Error(typeof v.detail==='string'?v.detail:'HTTP '+r.status);return v;
 };
 let gfPlanBusy=false,gfPlanPending=null,gfPlanError='',gfPlanChecked=false;
 // Retain an operation ID until a successful response, including retries after reload in this tab.
 const gfSendIntents=new Map();
 async function gfSendOnce(body){
  const raw=JSON.stringify(body);
  let storageKey=null;
  if(globalThis.crypto?.subtle){
   const digest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(raw));
   storageKey='gf-plan-send:'+gfPlanUser.id+':'+Array.from(new Uint8Array(digest),b=>b.toString(16).padStart(2,'0')).join('');
  }
  let key=gfSendIntents.get(raw);
  if(!key&&storageKey){try{key=sessionStorage.getItem(storageKey)}catch{}}
  if(!key){
   const bytes=crypto.getRandomValues(new Uint8Array(16));bytes[6]=(bytes[6]&15)|64;bytes[8]=(bytes[8]&63)|128;
   const hex=Array.from(bytes,b=>b.toString(16).padStart(2,'0')).join('');key=hex.slice(0,8)+'-'+hex.slice(8,12)+'-'+hex.slice(12,16)+'-'+hex.slice(16,20)+'-'+hex.slice(20);
  }
  gfSendIntents.set(raw,key);
  if(storageKey){try{sessionStorage.setItem(storageKey,key)}catch{}}
  const result=await gfPlanAPI('training-plans/send','POST',{...body,operation_id:key});
  gfSendIntents.delete(raw);
  if(storageKey){try{sessionStorage.removeItem(storageKey)}catch{}}
  return result;
 }

 function gfPlanCard(){
  if(gfPlanUser.role!=='student')return '';
  return '<div id="gf-online-plan-card" class="card" style="margin:12px"><h3>برنامه آنلاین مربی</h3>'+ (gfPlanPending?'<p>برنامه جدید: '+esc(gfPlanPending.title)+'</p><button class="btn pri" data-gf-intake="online-accept">نمایش و شروع برنامه جدید</button>':'<p class="mut sm">'+esc(gfPlanError||(gfPlanChecked?(S().plan?'برنامه فعال: '+(S().plan.title||'تمرینی'):'هنوز برنامه‌ای از مربی دریافت نشده است.'):'در حال بررسی برنامه‌های مربی…'))+'</p>')+(gfPlanPending&&gfPlanError?'<p class="mut sm">'+esc(gfPlanError)+'</p>':'')+'<button class="btn sm" data-gf-intake="online-refresh">بررسی برنامه جدید</button> <a class="btn sm" href="/athletes.html?role=student">دعوت‌های مربی</a></div>';
 }
 const gfOldStudentView=studentView;
 studentView=function(){const html=gfOldStudentView();if(gfPlanUser.role!=='student'||(S().plan&&!gfPlanPending&&!gfPlanError&&UI.sTab!=='train'&&UI.sTab!=='home'))return html;const card=gfPlanCard();const end=html.indexOf('</header>');return end>=0?html.slice(0,end+9)+card+html.slice(end+9):card+html;};
 const gfOldSend=A.sendPlan;
 A.sendPlan=async()=>{
  if(gfPlanUser.role!=='coach')return gfOldSend();
  const c=C();if(!c||!c.plan)return toast('اول برنامه تمرین را بساز');
  if(gfPlanBusy)return;gfPlanBusy=true;
  try{
   const rows=await gfPlanAPI('training-plans/recipients');
   const dialog=document.createElement('dialog');dialog.style.cssText='background:#151e17;color:#fff;border:1px solid #465747;border-radius:16px;padding:20px;width:min(420px,90vw);direction:rtl';
   const title=document.createElement('h3');title.textContent='ارسال برنامه '+(c.name||'');dialog.append(title);
   const label=document.createElement('p');label.textContent=rows.length?'حساب واقعی شاگرد را انتخاب کن.':'ابتدا از طریق ارتباط با شاگرد، دعوت بفرست و شاگرد آن را تأیید کند.';dialog.append(label);
   const link=document.createElement('a');link.href='/athletes.html?role=coach';link.className='btn';link.textContent='مدیریت ارتباط و دعوت شاگرد';dialog.append(link);
   const select=document.createElement('select');select.style.cssText='width:100%;margin:12px 0;padding:10px;background:#253126;color:white';const empty=document.createElement('option');empty.value='';empty.textContent='انتخاب شاگرد';select.append(empty);
   for(const row of rows){const o=document.createElement('option');o.value=row.id;o.textContent=row.name+' — '+row.email;select.append(o)}
   if(rows.length)dialog.append(select);
   const send=document.createElement('button');send.className='btn pri';send.textContent='ارسال آنلاین برنامه';send.disabled=!rows.length;dialog.append(send);
   const cancel=document.createElement('button');cancel.className='btn';cancel.textContent='بستن';cancel.onclick=()=>dialog.close();dialog.append(cancel);
   const status=document.createElement('p');status.setAttribute('role','status');dialog.append(status);
   dialog.addEventListener('close',()=>dialog.remove(),{once:true});document.body.append(dialog);dialog.showModal();
   send.onclick=async()=>{if(!select.value){status.textContent='شاگرد را انتخاب کن';return}send.disabled=true;try{
     const recipient=rows.find(x=>x.id===select.value);if(!confirm('ارسال برنامه برای '+recipient.name+' ('+recipient.email+')؟'))return;
     const pack=planPack(c);
     if(!gfPlanValid(pack.plan))throw Error('ساختار برنامه معتبر نیست؛ برنامه را بررسی کن.');
     await gfSendOnce({student_id:recipient.id,title:String(c.plan.title||('برنامه '+(c.name||'تمرینی'))).slice(0,160),plan:{training:pack.plan,sport:pack.profile.sport}});
     status.textContent='برنامه ارسال شد';toast('برنامه با موفقیت ارسال شد');dialog.close();
   }catch(e){status.textContent=e.message}finally{send.disabled=false}};
  }catch(e){toast('ارسال ناموفق: '+e.message)}finally{gfPlanBusy=false}
 };
 function gfPlanValid(p){return !!(p&&typeof p.id==='string'&&p.id.trim()&&Array.isArray(p.days)&&p.days.length>0&&p.days.every(d=>typeof d==='string')&&Array.isArray(p.weeks)&&p.weeks.length>0&&p.weeks.every(w=>Array.isArray(w)&&w.length===p.days.length&&w.every(d=>d&&typeof d==='object'&&!Array.isArray(d)&&Array.isArray(d.ex)&&d.ex.every(e=>e&&typeof e==='object'&&!Array.isArray(e)))));}
 function gfPlanTraining(payload){return payload&&Object.prototype.hasOwnProperty.call(payload,'training')?payload.training:payload;}
 function gfPlanApply(row){
  const raw=gfPlanTraining(row.plan);if(!gfPlanValid(raw))throw Error('ساختار برنامه ارسالی معتبر نیست');
  const plan=clone(raw);cleanPlanX(plan);const s=S();
  const previous=clone(s);
  try{
   if(s.plan){s.onlinePlanArchive=Array.isArray(s.onlinePlanArchive)?s.onlinePlanArchive:[];s.onlinePlanArchive.push({deliveryId:s.onlineDeliveryId||null,plan:clone(s.plan),logs:clone(s.logs||{}),start:s.start||null});}
   s.plan=plan;s.logs={};s.start=iso();s.onlineDeliveryId=row.id;
   s.profile=s.profile||{};s.profile.name=s.profile.name||[gfPlanUser.first_name,gfPlanUser.last_name].filter(Boolean).join(' ');
   if(row.plan.sport&&SPORTS[row.plan.sport])s.profile.sport=row.plan.sport;
   s.profile.energyAccounting=normalizeEnergyAccounting(s.profile.energyAccounting);
   s.diet=s.diet||{meals:[]};s.corr=s.corr||{items:[],note:''};
   localStorage.setItem(KEY,JSON.stringify(DB));
  }catch(e){DB.student=previous;throw e}
  gfPlanPending=null;UI.screen=null;UI.sTab='train';UI.w=firstOpenWeek();UI.d=0;render(false);toast('برنامه جدید مربی دریافت شد');
 }
 A.acceptOnlinePlan=async()=>{const row=gfPlanPending;if(!row||gfPlanBusy)return;if(S().plan&&!confirm('برنامه فعلی و ثبت‌های آن در آرشیو همین دستگاه حفظ می‌شوند. برنامه جدید فعال شود؟'))return;gfPlanBusy=true;try{gfPlanApply(row);await gfPlanAPI('training-plans/'+encodeURIComponent(row.id)+'/seen','POST')}catch(e){toast(e.message)}finally{gfPlanBusy=false}};
 async function gfPlanPoll(manual=false){
  if(gfPlanBusy||gfPlanUser.role!=='student')return;gfPlanBusy=true;
  try{
   const rows=await gfPlanAPI('training-plans/received');const row=rows.find(r=>gfPlanValid(gfPlanTraining(r.plan)));const before=gfPlanPending?.id,oldError=gfPlanError,first=!gfPlanChecked;gfPlanChecked=true;gfPlanError=rows.length&&rows[0]!==row?'آخرین برنامه دریافتی ساختار معتبری ندارد؛ با مربی هماهنگ کن.':'';
   if(!row||row.id===S().onlineDeliveryId){gfPlanPending=null;if(row&&row.status==='sent')await gfPlanAPI('training-plans/'+encodeURIComponent(row.id)+'/seen','POST');}
   else if(!S().plan){gfPlanApply(row);await gfPlanAPI('training-plans/'+encodeURIComponent(row.id)+'/seen','POST');}
   else{gfPlanPending=row;}
   if(first||oldError!==gfPlanError||before!==gfPlanPending?.id||manual)render(false);
  }catch(e){const previousError=gfPlanError;gfPlanError='دریافت برنامه ناموفق: '+e.message;gfPlanChecked=true;console.error('GrowFit online plan receive:',e);if(previousError!==gfPlanError||manual)render(false);if(manual)toast(gfPlanError)}finally{gfPlanBusy=false}
 }
 A.refreshOnlinePlan=()=>gfPlanPoll(true);
 if(gfPlanUser.role==='student'){setTimeout(()=>gfPlanPoll(),100);setInterval(()=>gfPlanPoll(),5000);addEventListener('focus',()=>gfPlanPoll());}
}
