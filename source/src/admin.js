(()=>{'use strict';
const $=id=>document.getElementById(id);let authenticated=false,accounts=[];
// Remove the old browser-readable credential; browser login uses HttpOnly cookies.
let legacyToken='';try{legacyToken=sessionStorage.getItem('gf_admin_token')||'';sessionStorage.removeItem('gf_admin_token')}catch{}
const api=async(path,opts={})=>{const res=await fetch('/api/v1/admin'+path,{...opts,credentials:'same-origin',headers:{'Content-Type':'application/json',...(opts.headers||{})}});let data={};try{data=await res.json()}catch{}if(!res.ok){if(res.status===401&&path!='/browser-login')logout(false);throw new Error(data.detail||'خطا در ارتباط با سرور')}return data};
const toast=s=>{$('toast').textContent=s;$('toast').classList.add('show');setTimeout(()=>$('toast').classList.remove('show'),2600)};
function logout(show=true){authenticated=false;accounts=[];$('rows').textContent='';$('auditRows').textContent='';for(const id of ['editor','resetDialog'])if($(id).open)$(id).close();$('app').hidden=true;$('login').hidden=false;if(show)toast('از پنل مدیریت خارج شدی')}
$('loginForm').onsubmit=async e=>{e.preventDefault();$('loginError').textContent='';const f=new FormData(e.target);try{await api('/browser-login',{method:'POST',body:JSON.stringify({email:f.get('email'),password:f.get('password')})});await start()}catch(err){$('loginError').textContent=err.message}};
async function start(){await api('/me');authenticated=true;await overview();view('overview');$('login').hidden=true;$('app').hidden=false}
$('logout').onclick=async()=>{try{await api('/logout',{method:'POST'});logout()}catch(err){toast(err.message)}};
function view(name){document.querySelectorAll('.view').forEach(x=>x.hidden=x.id!==name);document.querySelectorAll('.nav').forEach(x=>x.classList.toggle('active',x.dataset.view===name));$('heading').textContent={overview:'نمای کلی',accounts:'مدیریت حساب‌ها',audit:'گزارش فعالیت‌ها'}[name];if(name==='accounts')loadAccounts();if(name==='audit')loadAudit()}
document.querySelectorAll('.nav').forEach(b=>b.onclick=()=>view(b.dataset.view));document.querySelectorAll('[data-goto]').forEach(b=>b.onclick=()=>view(b.dataset.goto));
async function overview(){const d=await api('/overview');for(const [k,v] of Object.entries(d))if($(k))$(k).textContent=v.toLocaleString('fa-IR')}
async function loadAccounts(){if(!authenticated)return;const q=new URLSearchParams({q:$('search').value,role:$('role').value,status:$('status').value});const d=await api('/accounts?'+q);accounts=d.items;$('count').textContent=d.total.toLocaleString('fa-IR')+' حساب';$('rows').innerHTML=accounts.map(a=>'<tr><td>'+esc(a.first_name+' '+a.last_name)+'</td><td dir="ltr">'+esc(a.email)+'</td><td>'+ (a.role==='coach'?'مربی':'ورزشکار')+'</td><td dir="ltr">'+esc(a.phone)+'</td><td><span class="pill '+(a.disabled_at?'off':'')+'">'+(a.disabled_at?'غیرفعال':'فعال')+'</span></td><td>'+esc(a.created_at||'')+'</td><td><div class="actions-inline"><button data-edit="'+esc(a.id)+'">ویرایش</button><button data-reset="'+esc(a.id)+'">رمز</button><button class="'+(a.disabled_at?'':'danger')+'" data-toggle="'+esc(a.id)+'">'+(a.disabled_at?'فعال‌سازی':'غیرفعال‌سازی')+'</button><button class="danger" data-delete="'+esc(a.id)+'">حذف دائمی</button></div></td></tr>').join('')||'<tr><td colspan="7">حسابی پیدا نشد.</td></tr>';document.querySelectorAll('[data-edit]').forEach(b=>b.onclick=()=>edit(accounts.find(a=>a.id===b.dataset.edit)));document.querySelectorAll('[data-reset]').forEach(b=>b.onclick=()=>reset(accounts.find(a=>a.id===b.dataset.reset)));document.querySelectorAll('[data-toggle]').forEach(b=>b.onclick=()=>toggle(accounts.find(a=>a.id===b.dataset.toggle)));document.querySelectorAll('[data-delete]').forEach(b=>b.onclick=()=>permanentDelete(accounts.find(a=>a.id===b.dataset.delete)))}
function esc(s){return String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))}
let timer;['search','role','status'].forEach(id=>$(id).addEventListener(id==='search'?'input':'change',()=>{clearTimeout(timer);timer=setTimeout(loadAccounts,250)}));
function edit(a){const f=$('accountForm');f.reset();f.elements.id.value=a?.id||'';$('formTitle').textContent=a?'ویرایش حساب':'افزودن حساب';$('passwordField').hidden=!!a;for(const k of ['first_name','last_name','email','phone','role','gender'])if(a)f.elements[k].value=a[k]||'';$('formError').textContent='';$('editor').showModal()}
$('add').onclick=()=>edit(null);$('close').onclick=$('cancel').onclick=()=>$('editor').close();
$('accountForm').onsubmit=async e=>{e.preventDefault();const f=new FormData(e.target),id=f.get('id');const data={};for(const k of ['first_name','last_name','email','phone','role','gender'])data[k]=f.get(k);if(!id)data.password=f.get('password');try{await api(id?'/accounts/'+encodeURIComponent(id):'/accounts',{method:id?'PATCH':'POST',body:JSON.stringify(data)});$('editor').close();toast('حساب ذخیره شد');await loadAccounts();await overview()}catch(err){$('formError').textContent=err.message}};
function reset(a){$('resetForm').reset();$('resetForm').elements.id.value=a.id;$('resetDialog').showModal()}
$('resetCancel').onclick=()=>$('resetDialog').close();
$('resetForm').onsubmit=async e=>{e.preventDefault();const f=new FormData(e.target);try{await api('/accounts/'+encodeURIComponent(f.get('id'))+'/reset-password',{method:'POST',body:JSON.stringify({password:f.get('password')})});$('resetDialog').close();toast('رمز عبور تغییر کرد')}catch(err){$('resetError').textContent=err.message}};
async function toggle(a){const action=a.disabled_at?'فعال‌سازی':'غیرفعال‌سازی';if(!confirm(action+' حساب '+a.email+'؟'))return;try{if(a.disabled_at)await api('/accounts/'+encodeURIComponent(a.id)+'/restore',{method:'POST'});else await api('/accounts/'+encodeURIComponent(a.id),{method:'PATCH',body:JSON.stringify({disabled:true})});toast('وضعیت حساب تغییر کرد');await loadAccounts();await overview()}catch(err){toast(err.message)}}
async function permanentDelete(a){
  if(!a)return;
  if(!confirm('حذف دائمی حساب '+a.email+'؟ این کار قابل بازگشت نیست. حساب دارای سوابق وابسته حذف نمی‌شود.'))return;
  if(prompt('برای تأیید، ایمیل همین حساب را دقیق وارد کنید:')!==a.email)return;
  try{await api('/accounts/'+encodeURIComponent(a.id)+'/delete-permanently',{method:'POST',body:JSON.stringify({confirm:true})});toast('حساب برای همیشه حذف شد');await loadAccounts();await overview()}
  catch(err){toast(err.message==='Account has dependent data; disable instead'?'این حساب سوابق وابسته دارد؛ به جای حذف آن را غیرفعال کنید.':err.message)}
}
async function loadAudit(){const d=await api('/audit');$('auditRows').innerHTML=d.items.map(x=>'<div class="audit-row"><b>'+esc(x.action)+'</b><span>'+esc(x.target_account_id||'—')+'</span><small>'+esc(x.created_at)+'</small></div>').join('')||'هنوز عملیاتی ثبت نشده است'}
async function initialize(){
  const submit=$('loginForm').querySelector('button');submit.disabled=true;
  if(legacyToken){const old=legacyToken;legacyToken='';try{await fetch('/api/v1/admin/logout',{method:'POST',credentials:'same-origin',headers:{Authorization:'Bearer '+old}})}catch{}}
  try{await start()}catch{logout(false)}finally{submit.disabled=false}
}
initialize();
})();