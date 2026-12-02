/* Integrated delivery: runs inside the existing GrowFit application scope. */
if(GF_ACCOUNT){
 const gfPlanUser=GF_ACCOUNT;
 const gfPlanAPI=async(path,method='GET',data)=>{
  const r=await fetch('/api/v1/'+path,{method,cache:'no-store',headers:{'Content-Type':'application/json','X-GrowFit-Role':gfPlanUser.role,'X-GrowFit-Owner':gfPlanUser.id},...(data?{body:JSON.stringify(data)}:{})});
  const v=await r.json().catch(()=>({}));if(!r.ok)throw Error(typeof v.detail==='string'?v.detail:'HTTP '+r.status);return v;
 };
 let gfPlanBusy=false,gfPlanPending=null,gfPlanError='';
 function gfPlanCard(){
  if(gfPlanUser.role!=='student')return '';
  return '<div class="card"><h3>برنامه آنلاین مربی</h3>'+ (gfPlanPending?'<p>برنامه جدید: '+esc(gfPlanPending.title)+'</p><button class="btn pri" onclick="A.acceptOnlinePlan()">نمایش و شروع برنامه جدید</button>':'<p class="mut sm">'+esc(gfPlanError||'برنامه‌های ارسالی مربی به صورت خودکار بررسی می‌شوند.')+'</p>')+'<button class="btn sm" onclick="A.refreshOnlinePlan()">بررسی برنامه جدید</button> <a class="btn sm" href="/athletes.html?role=student">دعوت‌های مربی</a></div>';
 }
 const gfOldStudentView=studentView;
 studentView=function(){const html=gfOldStudentView();if(gfPlanUser.role!=='student'||(S().plan&&UI.sTab!=='train'&&UI.sTab!=='home'))return html;return html.replace(/(<div class="pad[^"]*"[^>]*>)/, '$1'+gfPlanCard());};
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
     await gfPlanAPI('training-plans/send','POST',{student_id:recipient.id,title:String(c.plan.title||('برنامه '+(c.name||'تمرینی'))).slice(0,160),plan:{training:pack.plan,sport:pack.profile.sport}});
     status.textContent='برنامه ارسال شد';toast('برنامه با موفقیت ارسال شد');dialog.close();
   }catch(e){status.textContent=e.message}finally{send.disabled=false}};
  }catch(e){toast('ارسال ناموفق: '+e.message)}finally{gfPlanBusy=false}
 };
 function gfPlanValid(p){return p&&typeof p.id==='string'&&Array.isArray(p.days)&&p.days.length>0&&Array.isArray(p.weeks)&&p.weeks.length>0&&p.weeks.every(w=>Array.isArray(w)&&w.length===p.days.length&&w.every(d=>d&&Array.isArray(d.ex)));}
 function gfPlanApply(row){
  const raw=row.plan.training||row.plan;if(!gfPlanValid(raw))throw Error('ساختار برنامه ارسالی معتبر نیست');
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
 A.acceptOnlinePlan=async()=>{const row=gfPlanPending;if(!row)return;if(S().plan&&!confirm('برنامه فعلی و ثبت‌های آن در آرشیو همین دستگاه حفظ می‌شوند. برنامه جدید فعال شود؟'))return;try{gfPlanApply(row);await gfPlanAPI('training-plans/'+encodeURIComponent(row.id)+'/seen','POST')}catch(e){toast(e.message)}};
 async function gfPlanPoll(manual=false){
  if(gfPlanBusy||gfPlanUser.role!=='student')return;gfPlanBusy=true;
  try{
   const rows=await gfPlanAPI('training-plans/received');const row=rows.find(r=>gfPlanValid(r.plan.training||r.plan));const before=gfPlanPending?.id;gfPlanError='';
   if(!row||row.id===S().onlineDeliveryId){gfPlanPending=null;if(row&&row.status==='sent')await gfPlanAPI('training-plans/'+encodeURIComponent(row.id)+'/seen','POST');}
   else if(!S().plan){gfPlanApply(row);await gfPlanAPI('training-plans/'+encodeURIComponent(row.id)+'/seen','POST');}
   else{gfPlanPending=row;}
   if(before!==gfPlanPending?.id||manual)render(false);
  }catch(e){gfPlanError='دریافت برنامه ناموفق: '+e.message;if(manual){render(false);toast(gfPlanError)}}finally{gfPlanBusy=false}
 }
 A.refreshOnlinePlan=()=>gfPlanPoll(true);
 if(gfPlanUser.role==='student'){setTimeout(gfPlanPoll,300);setInterval(gfPlanPoll,15000);addEventListener('focus',()=>gfPlanPoll());}
}
