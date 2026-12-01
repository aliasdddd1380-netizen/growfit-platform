/* Opt-in automatic uploads of the current account's workspace. Never downloads or merges. */
(()=>{
 const u=window.GF_SERVER;if(!u)return;
 const key='growfit_account_'+u.id, marker=key+'_revision', pref=key+'_auto_sync';
 const el=document.createElement('button');el.type='button';el.style.cssText='position:fixed;bottom:76px;left:12px;z-index:99;background:#202823;color:#D4FC79;border:1px solid #52634a;border-radius:12px;padding:8px 10px;font:inherit;font-size:12px';document.body.append(el);
 let enabled=false,busy=false,rev=0,last=null,epoch=0;
 const label=t=>{el.textContent=t;el.setAttribute('aria-pressed',String(enabled));};
 const stop=t=>{enabled=false;epoch++;try{localStorage.removeItem(pref)}catch(_){}label(t||'همگام‌سازی: خاموش')};
 async function call(method,data){const r=await fetch('/api/v1/workspace',{method,cache:'no-store',headers:{'Content-Type':'application/json','X-GrowFit-Owner':u.id},...(data?{body:JSON.stringify(data)}:{})});if([401,403,409].includes(r.status)){stop('همگام‌سازی: متوقف؛ بررسی حساب و نسخه');return null}if(!r.ok)throw Error('HTTP '+r.status);return r.json()}
 async function enable(){if(busy)return;busy=true;const generation=epoch;try{
  const raw=localStorage.getItem(key),m=localStorage.getItem(marker);if(!raw||m===null){stop('ابتدا از بخش حساب، ارسال یا دریافت دستی کنید');return}
  const remote=await call('GET');if(!remote||generation!==epoch)return;
  if(!remote.data||remote.revision!==Number(m)||!same(JSON.parse(raw),remote.data)){stop('نسخه محلی و سرور متفاوت است؛ ابتدا بررسی دستی');return}
  rev=remote.revision;last=raw;enabled=true;localStorage.setItem(pref,'1');label('همگام‌سازی: روشن');
 }catch(e){stop('همگام‌سازی: خطای آغاز؛ اتصال را بررسی کنید')}finally{busy=false}}
 function normalize(value){if(Array.isArray(value))return value.map(normalize);if(value&&typeof value==='object')return Object.fromEntries(Object.keys(value).sort().map(k=>[k,normalize(value[k])]));return value}
 function same(a,b){const copy={...a};delete copy.pin;copy.role=u.role;return JSON.stringify(normalize(copy))===JSON.stringify(normalize(b))}
 async function tick(){if(!enabled||busy||!navigator.onLine)return;const generation=epoch;busy=true;try{
  const raw=localStorage.getItem(key);if(!raw){stop('اطلاعات محلی یافت نشد؛ ارسال متوقف شد');return}if(raw===last)return;
  if(Number(localStorage.getItem(marker))!==rev){stop('نسخه تغییر کرده است؛ بررسی دستی');return}
  const result=await call('PUT',{revision:rev,data:JSON.parse(raw)});if(!result||generation!==epoch)return;
  rev=result.revision;localStorage.setItem(marker,String(rev));last=raw;label('همگام‌سازی: ذخیره شد');
 }catch(e){label('همگام‌سازی: خطا؛ تلاش مجدد')}finally{busy=false}}
 el.onclick=()=>{if(enabled){stop();return}if(confirm('ارسال خودکار تغییرات این دستگاه به حساب سروری فعال شود؟ نسخه سرور خودکار دریافت نمی‌شود.'))enable()};
 addEventListener('storage',e=>{if(e.key===key||e.key===marker||e.key===null)stop('تغییر در زبانه دیگر؛ همگام‌سازی متوقف شد')});
 addEventListener('online',tick);addEventListener('offline',()=>{if(enabled)label('آفلاین؛ تغییرات محلی باقی می‌مانند')});setInterval(tick,10000);
 label('همگام‌سازی: خاموش');
 // Re-enable only after checking that local and remote data still match.
 if(localStorage.getItem(pref)==='1')enable();
})();
