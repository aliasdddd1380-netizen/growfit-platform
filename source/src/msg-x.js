/* msg-x.js — coach<->athlete messages that travel INSIDE the existing files (offline-first, no server).
   coach -> athlete: plan file (pack.msg) ; athlete -> coach: report file (pack.msg).
   Additive optional fields: client.msgOut/msgIn (coach side), S().msgOut/msgIn (athlete side). Default = none. */
function msgMerge(o,key,arr){
 if(!o||!Array.isArray(arr))return;
 const cur=o[key]=Array.isArray(o[key])?o[key]:[],seen=new Set(cur.map(m=>m.id));
 arr.forEach(m=>{if(m&&m.id&&typeof m.text==='string'&&!seen.has(m.id)){seen.add(m.id);cur.push({id:String(m.id).slice(0,40),at:+m.at||0,text:m.text.slice(0,500)})}});
 cur.sort((a,b)=>a.at-b.at);if(cur.length>100)o[key]=cur.slice(-100)}
function msgThread(mine,theirs,meL,otherL){
 const all=[...(mine||[]).map(m=>({...m,me:1})),...(theirs||[]).map(m=>({...m,me:0}))].sort((a,b)=>a.at-b.at).slice(-12);
 if(!all.length)return '<p class="mut sm">هنوز پیامی نیست.</p>';
 return '<div class="msgs">'+all.map(m=>`<div class="mg1 ${m.me?'me':'ot'}"><small>${m.me?meL:otherL} · ${m.at?jdate(iso(new Date(m.at))):''}</small><p>${esc(m.text)}</p></div>`).join('')+'</div>'}
function msgForm(hint){
 return `<textarea id="msgTxt" class="inp" rows="2" maxlength="500" placeholder="پیام خود را بنویس…" aria-label="متن پیام"></textarea><button class="btn pri sm" style="margin-top:8px" data-gf-intake="offline-message">ثبت پیام</button><p class="mut sm" style="margin-top:6px">${hint}</p>`}
function msgCoachCard(c){
 if(window.GF_SERVER)return `<div class="card"><h3>پیام‌رسانی خصوصی آنلاین</h3><p class="mut sm">گفت‌وگوهای مربی و شاگرد اکنون در سرور GrowFit و با مجوز مستقل شاگرد مدیریت می‌شوند.</p><a class="btn pri" href="/athletes.html?role=${window.GF_SERVER.role}">باز کردن پیام‌ها</a></div>`;
 return `<div class="card"><h3>پیام به شاگرد (ارسال با فایل)</h3>${msgThread(c.msgOut,c.msgIn,'من (مربی)','شاگرد')}${msgForm('در حالت آفلاین، پیام داخل فایل برنامه قرار می‌گیرد و با ارسال فایل به شاگرد می‌رسد.')}</div>`}
function msgInCard(c){
 if(window.GF_SERVER||!(c.msgIn&&c.msgIn.length))return '';
 return `<div class="card"><h3>پیام‌های شاگرد (از فایل گزارش)</h3>${msgThread(c.msgOut,c.msgIn,'من (مربی)','شاگرد')}</div>`}
function msgCard(){
 if(window.GF_SERVER)return `<section class="dcard d-msg"><div class="dh"><h3>ارتباط با مربی</h3><span class="d-leg">آنلاین</span></div><p>پیام‌ها در بخش ارتباط سروری و با رضایت مربی/شاگرد نمایش داده می‌شوند.</p><a class="btn pri" href="/athletes.html?role=${window.GF_SERVER.role}">باز کردن پیام‌ها</a></section>`;
 const s=S();
 return `<section class="dcard d-msg"><div class="dh"><h3>ارتباط با مربی</h3><span class="d-leg">بدون اینترنت</span></div>${msgThread(s.msgOut,s.msgIn,'من','مربی')}${msgForm('پیام تو همراه «فایل گزارش» برای مربی فرستاده می‌شود و پیام مربی همراه فایل برنامه می‌رسد.')}</section>`}
A.msgSend=()=>{
 const t=document.getElementById('msgTxt'),x=t?t.value.trim():'';
 if(!x)return toast('متن پیام خالی است');
 const coach=DB.role==='coach',o=coach?C():S();if(!o)return;
 msgMerge(o,'msgOut',[{id:uid(),at:Date.now(),text:x}]);
 save();render(false);toast(coach?'پیام ثبت شد؛ با فایل برنامهٔ بعدی برای شاگرد می‌رود':'پیام ثبت شد؛ با گزارش بعدی برای مربی می‌رود')};
