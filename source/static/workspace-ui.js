/* Explicit synchronization: never auto-overwrite local or remote data. */
(()=>{
 const u=window.GF_SERVER;if(!u)return;
 const key='growfit_account_'+u.id, marker=key+'_revision';
 const section=document.createElement('section');section.innerHTML='<h2>همگام‌سازی و بازیابی</h2><p>ذخیره یا دریافت دستی فضای کاری حساب. در صورت تعارض، هیچ داده‌ای بازنویسی نمی‌شود. پیش از دریافت، نسخه محلی دانلود می‌شود.</p><button id="gfPush">ارسال تغییرات به سرور</button><button id="gfPull">دریافت نسخه سرور</button><button id="gfHistory">تاریخچه</button><ul id="gfVersions"></ul><p id="gfSyncStatus" role="status"></p>';
 document.querySelector('section').before(section);
 const $=id=>document.getElementById(id), report=s=>$('gfSyncStatus').textContent=s;
 let busy=false;
 async function call(path='',options={}){const headers=new Headers(options.headers);headers.set('X-GrowFit-Owner',u.id);const r=await fetch('/api/v1/workspace'+path,{...options,headers,cache:'no-store'});if(r.status===403)throw Error('حساب یا دسترسی تغییر کرده است؛ صفحه را دوباره باز کنید. هیچ داده‌ای جایگزین نشد.');if(r.status===401){location.replace('/login.html');throw Error('نشست منقضی شده است')}if(r.status===409)throw Error('تعارض نسخه؛ اطلاعات شما حفظ شد. ابتدا نسخه سرور را بررسی کنید.');if(!r.ok)throw Error('خطا: '+r.status);return r.json()}
 async function run(f){if(busy)return;busy=true;try{await f()}catch(e){report(e.message||'خطای ارتباط')}finally{busy=false}}
 function download(data){const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([JSON.stringify({app:'fitplan',kind:'backup',data})],{type:'application/json'}));a.download='growfit-workspace-backup.json';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000)}
 $('gfPush').onclick=()=>run(async()=>{const raw=localStorage.getItem(key);if(!raw)throw Error('اطلاعات محلی یافت نشد؛ ابتدا پنل را باز کنید.');if(!confirm('تغییرات این دستگاه به حساب سروری ارسال شود؟'))return;const revision=Number(localStorage.getItem(marker)||0);const result=await call('',{method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify({revision,data:JSON.parse(raw)})});localStorage.setItem(marker,String(result.revision));report('ذخیره شد؛ نسخه '+result.revision)});
 $('gfPull').onclick=()=>run(async()=>{const result=await call();if(!result.data)throw Error('نسخه سروری وجود ندارد.');const raw=localStorage.getItem(key);if(raw)download(JSON.parse(raw));if(!confirm('نسخه سرور جایگزین اطلاعات محلی شود؟ نسخه محلی را پیش از ادامه نگه دارید.'))return;localStorage.setItem(key,JSON.stringify(result.data));localStorage.setItem(marker,String(result.revision));report('دریافت شد؛ برای مشاهده، پنل را باز کنید.')});
 $('gfHistory').onclick=()=>run(async()=>{const rows=await call('/history');$('gfVersions').replaceChildren();for(const row of rows){const li=document.createElement('li');li.textContent='نسخه '+row.revision+' — '+row.created_at;const b=document.createElement('button');b.textContent='دانلود برای بازیابی';b.onclick=()=>run(async()=>download((await call('/history/'+row.revision)).data));li.append(b);$('gfVersions').append(li)}report(rows.length?'تاریخچه آماده است.':'تاریخچه خالی است.')});
})();
;(()=>{
 const u=window.GF_SERVER;if(!u)return;
 const panel=document.createElement('section');panel.innerHTML='<h2>ارتباط مربی و ورزشکار</h2><p>رابطه فقط با تأیید شاگرد فعال می‌شود؛ اطلاعات خصوصی به‌صورت خودکار به اشتراک گذاشته نمی‌شود.</p><div id="gfInvite"></div><button id="gfLinksRefresh">نمایش ارتباط‌ها</button><ul id="gfLinks"></ul><p id="gfLinksStatus" role="status"></p>';
 document.querySelector('section').before(panel);
 const $=id=>document.getElementById(id), status=t=>$('gfLinksStatus').textContent=t;
 async function api(path='',body){const r=await fetch('/api/v1/links'+path,body===undefined?{}:{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});if(!r.ok)throw Error('خطا: '+r.status);return r.json()}
 async function run(f){try{await f()}catch(e){status(e.message)}}
 async function refresh(){const rows=await api();$('gfLinks').replaceChildren();for(const row of rows){const li=document.createElement('li');li.textContent=(u.role==='coach'?row.student_id:row.coach_id)+' — '+({pending:'در انتظار',active:'فعال',revoked:'لغوشده'}[row.status]);const path='/'+row.coach_id+'/'+row.student_id;const action=(label,suffix,body)=>{const b=document.createElement('button');b.textContent=label;b.onclick=()=>run(async()=>{await api(path+suffix,body);await refresh()});li.append(b)};if(row.status==='pending'&&u.role==='student'){action('تأیید','/decision',{accept:true});action('رد','/decision',{accept:false})}if(row.status!=='revoked')action('لغو ارتباط','/revoke',{});$('gfLinks').append(li)}status(rows.length?'فهرست به‌روز شد.':'ارتباطی ثبت نشده است.')}
 if(u.role==='coach'){$('gfInvite').innerHTML='<label>ایمیل ورزشکار <input type="email" id="gfInviteEmail"></label><button id="gfInviteSend">ارسال درخواست</button>';$('gfInviteSend').onclick=()=>run(async()=>{await api('/invite',{email:$('gfInviteEmail').value});status('درخواست ثبت شد؛ در صورت وجود حساب، شاگرد می‌تواند آن را تأیید کند.')})}
 $('gfLinksRefresh').onclick=()=>run(refresh);
})();
