(function(){'use strict';const $=id=>document.getElementById(id),labels={primary:'اصلی',secondary:'کمکی',stabilizer:'تثبیت‌کننده',stretch_target:'هدف کشش'};
try{
 const assets=window.MUSCLE_MAP_ASSETS,data=window.GROWFIT_MVP_DATA;
 const engine=GrowFitSchematicEngine.create({...data,mapData:assets.data,mode:'internal_draft_preview'});
 const map=new GrowFitMuscleMapCore.MuscleMap($('detailMap'),{data:assets.data,svgs:assets.svgs});
 let current=null;
 function render(){if(!current)return;const d=engine.detail(current,{view:$('view').value,side:$('side').value});$('exerciseTitle').textContent=d.exercise.names.fa;const v=d.variants.find(v=>v.variantId===d.variantId);$('execution').textContent='اجرای مبنا (پیشنهادی): '+(v?v.instructions.fa:d.profile.executionFa||'شرح دقیق ثبت نشده است.');map.renderResolved(d.render);const notes=[];if(!d.rows.length)notes.push('برای اجرای پایه این رکورد نگاشت قابل پیش‌نمایش وجود ندارد.');if(d.groupOnly)notes.push('رنگ‌گذاری برخی نواحی در سطح گروه عضلانی و تقریبی است.');if(d.unresolvedCount)notes.push('روابط مبهم نمایش داده نشده‌اند.');if(d.rows.some(r=>r.side==='alternating'))notes.push('نمایش دو سمت برای اجرای متناوب به معنی فعالیت هم‌زمان نیست.');$('detailNotice').textContent=notes.join(' ');$('roleList').replaceChildren();for(const r of d.rows){const role=r.role||'stretch_target',line=document.createElement('div');line.className='role-line '+role;line.textContent=labels[role]+' · '+r.groupName+(r.approximate?' (در سطح گروه)':'');$('roleList').append(line);}}
 $('side').onchange=render;$('view').onchange=render;
 window.addEventListener('message',e=>{if(e.source!==parent||e.data?.channel!=='growfit-athlete-schematic-v1'||e.data.type!=='select'||current!==null)return;if(!engine.search().some(x=>x.exerciseId===e.data.id))return;current=e.data.id;render()});
 if(parent!==window)parent.postMessage({channel:'growfit-athlete-schematic-v1',type:'ready'},'*');
}catch(e){$('error').textContent='پیش‌نمایش عضلات در دسترس نیست.';console.error(e)}})();
