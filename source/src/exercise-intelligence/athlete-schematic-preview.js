/* Internal opt-in, read-only athlete view. No writes or personal data in iframe. */
(function(){'use strict';
 let active=null;
 // The reviewed build-time iframe scripts inherit the dashboard CSP. Use only
 // the nonce of this server-authorized script, never plan data or DOM input.
 const nonce=document.currentScript?.nonce||'';
 const previewHTML=()=>/^[A-Za-z0-9+/_=-]+$/.test(nonce)
  ? GF_ATHLETE_PREVIEW_HTML.replace(/<script data-gf-athlete-code>/g,'<script nonce="'+nonce+'">')
  : GF_ATHLETE_PREVIEW_HTML;
 const allowed=()=>BUILD==='student'&&DB.role==='student'&&!UI.screen&&UI.sTab==='train';
 function day(){return allowed()?S()?.plan?.weeks?.[UI.w]?.[UI.d]:null;}
 function context(i){const d=day(),e=Number.isSafeInteger(i)&&i>=0?d?.ex?.[i]:null;return e&&kindOf(e)!=='wod'?{d,e,i,w:UI.w,dayIndex:UI.d,name:e.name,m:e.m,s:e.s}:null;}
 function current(t){const x=context(t.i);return !!x&&x.d===t.d&&x.e===t.e&&x.w===t.w&&x.dayIndex===t.dayIndex&&x.name===t.name&&x.m===t.m&&x.s===t.s;}
 function resolve(t){if(typeof t.name!=='string'||!t.name.trim())return null;const matches=GF_ATHLETE_PREVIEW_RECORDS.filter(r=>r.name===t.name);if(matches.length!==1)return null;const r=matches[0];if(t.m&&t.m!==r.m||t.s&&t.s!==r.s)return null;return r;}
 function close(){if(active){const d=active.dialog;active=null;d.close();d.remove();}}
 // Numeric position is derived from the current plan, not from an imported ID or name.
 function trigger(e){const d=day(),i=d?.ex?.indexOf(e)??-1;return i>=0&&kindOf(e)!=='wod'?`<button type="button" class="btn sm gf-athlete-schematic-trigger" data-gf-schematic-index="${i}" data-gf-schematic-session="${UI.w}-${UI.d}">عضلات درگیر (آزمایشی)</button>`:'';}
 A.athleteSchematicPreview=i=>{const target=context(i);if(!target)return;close();const r=resolve(target),dialog=document.createElement('dialog');dialog.className='gf-athlete-schematic-dialog';dialog.setAttribute('aria-label','عضلات درگیر حرکت');const bar=document.createElement('div');bar.className='gf-athlete-schematic-bar';const title=document.createElement('strong');title.textContent='عضلات درگیر | پیش‌نمایش داخلی';const exit=document.createElement('button');exit.type='button';exit.className='btn sm';exit.textContent='بستن';exit.addEventListener('click',close);bar.append(title,exit);const info=document.createElement('p');info.textContent=r?'نمایش تقریبی بر اساس اجرای پایه کتابخانه؛ ممکن است با اجرای تجویزشده متفاوت باشد.':'برای این نام یا دسته‌بندی، تطبیق یکتا و مطمئن با کتابخانه پیدا نشد؛ نقشه حدسی نمایش داده نمی‌شود.';dialog.append(bar,info);let frame=null;if(r){frame=document.createElement('iframe');frame.title='نقشه عضلات همین حرکت';frame.setAttribute('sandbox','allow-scripts');frame.srcdoc=previewHTML();dialog.append(frame);}document.body.append(dialog);active={dialog,frame,target,id:r?.id};dialog.addEventListener('cancel',e=>{e.preventDefault();close()});dialog.addEventListener('close',()=>{if(active?.dialog===dialog){dialog.remove();active=null}});dialog.showModal();};
 window.addEventListener('message',ev=>{const a=active;if(!a?.frame||ev.source!==a.frame.contentWindow||ev.origin!=='null'||ev.data?.channel!=='growfit-athlete-schematic-v1'||ev.data.type!=='ready')return;if(!current(a.target)){close();return;}a.frame.contentWindow.postMessage({channel:'growfit-athlete-schematic-v1',type:'select',id:a.id},'*');});
 // Delegate only to a current, read-only athlete exercise. Reject stale days
 // and malformed indexes; no imported ID or name is executed as code.
 const app=document.getElementById('app');
 if(app)app.addEventListener('click',event=>{
  const button=event.target?.closest?.('button[data-gf-schematic-index]');
  if(!button||!app.contains(button)||button.disabled||!allowed()||button.dataset.gfSchematicSession!==UI.w+'-'+UI.d)return;
  const raw=button.dataset.gfSchematicIndex;
  if(typeof raw!=='string'||!/^(0|[1-9][0-9]*)$/.test(raw))return;
  const i=Number(raw);if(context(i))A.athleteSchematicPreview(i);
 });
 // Installed after the initial app render: rerender once only when on the workout tab, without saving.
 globalThis.GrowFitAthleteSchematicTrigger=trigger;
 if(allowed())render(false);
})();
