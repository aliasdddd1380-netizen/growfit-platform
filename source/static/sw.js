/* GrowFit service worker v8 — network-first, offline fallback.
   Cache name bumped (growfit-v4) so the new files replace the old cache; old caches are deleted on activate. */
const V='growfit-next-04-6-4-phase7-schematic-timer-1';
const FILES=['./','index.html','next-entry.css','login.html','student.html','coach.html','form.html','sport.html','manifest-student.json','manifest-coach.json','icon-192.png','icon-512.png','icon-maskable-512.png','apple-touch-icon.png','growfit-fonts.css','gf-persian-regular.ttf','gf-persian-bold.ttf','space-men-strength.webp','space-women-fitness.webp','space-outdoor-running.webp','space-coaching-studio.webp','dashboard-men.webp','dashboard-women.webp','coach-men.webp','coach-women.webp','profile-completion.js','gf-body-heat-assets.js','gf-body-heat-data.js','gf-body-heat-map.js','gf-body-heat-map.css','gf-exercise-workspace.js','gf-exercise-workspace.css','gf-exercise-workspace-rules.js','gf-schematic-map-assets.js','gf-schematic-map-data.js','gf-schematic-map-core.js','gf-schematic-map-picker.js','gf-schematic-engine.js','growfit-exercise-timer-v9.js'];
self.addEventListener('install',e=>{
  /* tolerant: a missing optional file (font, icon) must not break the whole install */
  e.waitUntil(caches.open(V).then(c=>Promise.allSettled(FILES.map(f=>c.add(f)))).then(()=>self.skipWaiting()));
});
self.addEventListener('activate',e=>{
  e.waitUntil(caches.keys().then(ks=>Promise.all(ks.filter(k=>k.startsWith('growfit-')&&k!==V).map(k=>caches.delete(k)))).then(()=>self.clients.claim()));
});
self.addEventListener('fetch',e=>{
  const r=e.request;
  if(r.method!=='GET')return;
  let u;try{u=new URL(r.url)}catch(x){return}
  if(u.origin!==self.location.origin||u.pathname.startsWith('/api/'))return;
  e.respondWith(
    fetch(r,{cache:'reload'}).then(res=>{
      if(res&&res.ok&&res.type==='basic'){const cp=res.clone();caches.open(V).then(c=>c.put(r,cp)).catch(()=>{})}
      return res;
    }).catch(()=>caches.open(V).then(c=>c.match(r,{ignoreSearch:true})).then(m=>m||Response.error()))
  );
});
