(()=>{'use strict';
const user=window.GF_SERVER;if(!user)return;
const css=`
#gf-plan-launch{position:fixed;left:16px;bottom:18px;z-index:9998;border:0;border-radius:14px;padding:12px 17px;background:#c6f432;color:#17200f;font:700 13px Tahoma,sans-serif;box-shadow:0 8px 28px #0006;cursor:pointer}
#gf-plan-panel{position:fixed;left:14px;bottom:72px;z-index:9999;width:min(440px,calc(100vw - 28px));max-height:min(76vh,680px);overflow:auto;background:#121a14;color:#f1f5ed;border:1px solid #344536;border-radius:18px;padding:18px;box-shadow:0 18px 55px #0009;font:13px Tahoma,sans-serif;direction:rtl}
#gf-plan-panel[hidden]{display:none}#gf-plan-panel h3{margin:0 0 12px;font-size:17px}#gf-plan-panel p{color:#aeb9ad;line-height:1.8}#gf-plan-panel select,#gf-plan-panel button{font:inherit}#gf-plan-panel select{width:100%;padding:11px;border-radius:10px;border:1px solid #40513f;background:#202b22;color:white;margin:7px 0 12px}#gf-plan-panel button.action{background:#c6f432;color:#17200f;border:0;border-radius:10px;padding:10px 14px;font-weight:bold;cursor:pointer}#gf-plan-panel button.secondary{background:#29372b;color:white;border:1px solid #40513f;border-radius:10px;padding:9px 12px;cursor:pointer}#gf-plan-panel .plan-card{border:1px solid #354638;border-radius:12px;padding:12px;margin:10px 0;background:#1a251c}#gf-plan-panel .plan-card h4{margin:0 0 8px;color:#d4fc79}#gf-plan-panel pre{white-space:pre-wrap;overflow-wrap:anywhere;max-height:260px;overflow:auto;color:#d9e4d5;background:#0b110c;padding:10px;border-radius:9px;font:11px/1.7 monospace}#gf-plan-panel .muted{color:#9eaa9d;font-size:11px}#gf-plan-panel .row{display:flex;gap:8px;align-items:center;justify-content:space-between}#gf-plan-panel .msg{min-height:20px;color:#d4fc79;font-size:12px}
`;
const style=document.createElement('style');style.textContent=css;document.head.append(style);
const launch=document.createElement('button');launch.id='gf-plan-launch';launch.textContent=user.role==='coach'?'ارسال برنامه به شاگرد':'برنامه‌های دریافتی';
const panel=document.createElement('section');panel.id='gf-plan-panel';panel.hidden=true;
panel.innerHTML='<div class="row"><h3>'+(user.role==='coach'?'ارسال برنامه تمرینی':'برنامه‌های من')+'</h3><button class="secondary" id="gf-plan-close">بستن</button></div><div id="gf-plan-content">در حال بارگذاری…</div><div class="msg" id="gf-plan-msg" aria-live="polite"></div>';
document.body.append(launch,panel);
const $=id=>document.getElementById(id);
let plans=[],recipients=[];
const api=async(path,opts={})=>{const r=await fetch('/api/v1/training-plans'+path,{...opts,headers:{'Content-Type':'application/json',...(opts.headers||{})}});const d=await r.json().catch(()=>({}));if(!r.ok)throw Error(d.detail||'درخواست ناموفق بود');return d};
function msg(s){$('gf-plan-msg').textContent=s}
function safe(v){return String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))}
function workspace(){try{return JSON.parse(localStorage.getItem('growfit_account_'+user.id)||'null')}catch{return null}}
function coachView(){
 const db=workspace();const clients=Array.isArray(db?.clients)?db.clients:[];
 const eligible=clients.filter(c=>c&&c.plan&&typeof c.plan==='object'&&Object.keys(c.plan).length);
 $('gf-plan-content').innerHTML='<p>برنامه ذخیره‌شده یکی از شاگردان را انتخاب کن و سپس حساب شاگرد متصل را برای ارسال مشخص کن.</p><label>برنامه مربی<select id="gf-local-plan"><option value="">انتخاب برنامه…</option>'+eligible.map(c=>'<option value="'+safe(c.id)+'">'+safe(c.name||'شاگرد بدون نام')+' — '+safe(c.plan.title||'برنامه تمرینی')+'</option>').join('')+'</select></label><label>حساب شاگرد متصل<select id="gf-recipient"><option value="">انتخاب شاگرد…</option>'+recipients.map(s=>'<option value="'+safe(s.id)+'">'+safe(s.name)+' ('+safe(s.email)+')</option>').join('')+'</select></label><button class="action" id="gf-send-plan">ارسال برنامه</button><p class="muted">فقط شاگردانی نمایش داده می‌شوند که دعوت مربی را پذیرفته‌اند. ارسال، یک نسخه مستقل از برنامه را در حساب شاگرد ذخیره می‌کند.</p>';
 $('gf-send-plan').onclick=async()=>{
  const client=eligible.find(c=>c.id===$('gf-local-plan').value),student=recipients.find(s=>s.id===$('gf-recipient').value);
  if(!client||!student){msg('ابتدا برنامه و شاگرد را انتخاب کن.');return}
  try{await api('/send',{method:'POST',body:JSON.stringify({student_id:student.id,title:client.plan.title||('برنامه '+(client.name||'')),plan:client.plan})});msg('برنامه با موفقیت برای '+student.name+' ارسال شد.');}
  catch(e){msg(e.message)}
 };
}
function renderPlan(p){
 const obj=p.plan||{};
 return '<article class="plan-card"><div class="row"><h4>'+safe(p.title)+'</h4><span class="muted">'+safe(p.status==='seen'?'مشاهده‌شده':'جدید')+'</span></div><p>مربی: '+safe(p.coach_name)+' · '+safe(p.created_at)+'</p><pre>'+safe(JSON.stringify(obj,null,2))+'</pre></article>';
}
async function studentView(){
 plans=await api('/received');
 $('gf-plan-content').innerHTML=plans.length?plans.map(renderPlan).join(''):'<p>هنوز برنامه تمرینی برایت ارسال نشده است.</p>';
 for(const p of plans.filter(x=>x.status==='sent')){try{await api('/'+encodeURIComponent(p.id)+'/seen',{method:'POST'});}catch{}}
}
async function open(){
 panel.hidden=false;msg('');
 try{
  if(user.role==='coach'){recipients=await api('/recipients');coachView();}
  else await studentView();
 }catch(e){$('gf-plan-content').innerHTML='<p>'+safe(e.message)+'</p>';msg('برای انتقال برنامه باید ارتباط فعال مربی و شاگرد وجود داشته باشد.')}
}
launch.onclick=()=>{if(panel.hidden)open();else panel.hidden=true};$('gf-plan-close').onclick=()=>panel.hidden=true;
if(user.role!=='coach'&&user.role!=='student'){launch.remove();panel.remove()}
})();