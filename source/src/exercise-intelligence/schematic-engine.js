/* Internal draft preview only. Never used as verified production data. */
(function(global){'use strict';
 const roles=['primary','secondary','stabilizer'];
 const priority={primary:3,secondary:2,stabilizer:1};
 const need=(ok,msg)=>{if(!ok)throw new Error(msg)};
 const unique=(items,key)=>{const map=new Map();for(const x of items){need(x[key]&&!map.has(x[key]),'Duplicate/missing '+key);map.set(x[key],x)}return map};
 const normalize=s=>String(s??'').normalize('NFKC').replace(/[يى]/g,'ی').replace(/ك/g,'ک').replace(/[\u200c\u200d\s]+/g,' ').trim().toLowerCase();
 function create({catalog,registry,variantCatalog,relationCatalog,profileCatalog,mapData,mode}={}){
   need(mode==='internal_draft_preview','Draft preview requires explicit opt-in');
   need(relationCatalog.status==='draft_not_runtime_active'&&variantCatalog.status==='draft_not_runtime_active'&&profileCatalog.status==='draft_not_runtime_active','Unexpected catalog status');
   need(relationCatalog.schemaVersion==='2.0.0'&&variantCatalog.schemaVersion==='1.0.0','Unsupported schema');
   need(relationCatalog.exerciseCatalogVersion===catalog.catalogVersion&&relationCatalog.muscleRegistryVersion===registry.registryVersion&&relationCatalog.variantCatalogVersion===variantCatalog.variantVersion&&variantCatalog.sourceCatalogVersion===catalog.catalogVersion,'Version mismatch');
   const exercises=unique(catalog.records,'exerciseId'), groups=unique(registry.groups,'id'), byKey=unique(registry.groups,'mapGroupKey'), variants=unique(variantCatalog.variants,'variantId'), profiles=unique(profileCatalog.profiles,'exerciseId');
   need(profiles.size===exercises.size&&catalog.totalRecords===exercises.size&&relationCatalog.totalRelations===relationCatalog.relations.length&&variantCatalog.totalVariants===variants.size,'Count mismatch');
   global.GrowFitMuscleMapCore.validateRegistry(mapData);
   for(const g of groups.values()) {need(Object.hasOwn(mapData.groups,g.mapGroupKey),'Unknown map group');for(const id of g.regionIds) need(Object.hasOwn(mapData.regions,id)&&global.GrowFitMuscleMapCore.expandGroup(mapData,g.mapGroupKey).includes(id),'Registry artwork mismatch: '+id)}
   const variantByExercise=new Map(), relByExercise=new Map(), seen=new Set();
   for(const v of variants.values()){need(exercises.has(v.exerciseId)&&v.verification.status==='draft','Bad variant'); const list=variantByExercise.get(v.exerciseId)||[];need(!list.some(x=>x.variantKey===v.variantKey),'Duplicate variant key');list.push(v);variantByExercise.set(v.exerciseId,list)}
   for(const p of profiles.values()){need(exercises.has(p.exerciseId)&&p.status==='draft','Bad profile');if(p.previewVariantId)need(variants.get(p.previewVariantId)?.exerciseId===p.exerciseId,'Bad preview variant');}
   for(const r of relationCatalog.relations){
     const g=groups.get(r.muscleId);need(exercises.has(r.exerciseId)&&g?.relationEligible&&r.verification.status==='draft','Bad relation reference or status');
     need(['activation','stretch_target'].includes(r.relationshipType)&& (r.relationshipType==='activation'?roles.includes(r.role)&&g.allowedExerciseRoles.includes(r.role):!Object.hasOwn(r,'role')),'Invalid relation role');
     need(['exercise_default','specific_variant','all_variants','unresolved'].includes(r.variantScope),'Invalid variant scope');
     need(['bilateral','left','right','alternating','not_applicable',undefined].includes(r.side),'Invalid side');
     if(r.variantScope==='specific_variant')need(variants.get(r.variantId)?.exerciseId===r.exerciseId,'Wrong variant');else need(!r.variantId,'Unexpected variant');
     if(r.phaseId)need(r.variantScope==='specific_variant'&&variants.get(r.variantId).phases?.some(p=>p.phaseId===r.phaseId),'Bad phase');
     need((r.regionIds||[]).every(id=>g.regionIds.includes(id)&&Object.hasOwn(mapData.regions,id)),'Invalid region');
     const k=JSON.stringify([r.exerciseId,r.muscleId,r.relationshipType,r.role,r.variantScope,r.variantId,r.phaseId,r.side]);need(!seen.has(k),'Duplicate relation');seen.add(k);
     const list=relByExercise.get(r.exerciseId)||[];list.push(r);relByExercise.set(r.exerciseId,list);
   }
   function detail(exerciseId,{variantId,side='both',view='both'}={}){
     const exercise=exercises.get(exerciseId),profile=profiles.get(exerciseId);need(exercise&&profile,'Unknown exercise');need(['both','left','right'].includes(side)&&['both','front','back'].includes(view),'Bad view or side');
     const chosen=variantId===undefined?(profile.previewVariantId||null):variantId;
     if(chosen!==null)need(variants.get(chosen)?.exerciseId===exerciseId,'Unknown exercise variant');
     const source=relByExercise.get(exerciseId)||[];
     // Phase-specific, unresolved, and unimplemented all_variants never silently roll up.
     const applied=source.filter(r=>!r.phaseId&&(chosen===null?r.variantScope==='exercise_default':r.variantScope==='specific_variant'&&r.variantId===chosen));
     const activation=new Map(),stretch=new Map();let groupOnly=0;
     const rows=applied.map(r=>{const g=groups.get(r.muscleId);const approximate=!r.regionIds?.length;if(approximate)groupOnly++;
       const ids=approximate?g.regionIds:r.regionIds; const dest=r.relationshipType==='stretch_target'?stretch:activation;
       for(const id of ids){const region=mapData.regions[id];if(side!=='both'&&region.side!==side&&region.side!=='midline')continue;if(view!=='both'&&region.view!==view)continue;if(['left','right'].includes(r.side)&&region.side!==r.side&&region.side!=='midline')continue;
         const prev=dest.get(id), role=r.role||'stretch_target'; if(!prev||priority[role]>priority[prev.role])dest.set(id,{...region,id,role,relatedGroups:[...new Set([...(prev?.relatedGroups||[]),g.mapGroupKey])]});else if(!prev.relatedGroups.includes(g.mapGroupKey))prev.relatedGroups.push(g.mapGroupKey);
       }return {...r,groupName:g.name.fa,approximate};});
     return {exercise,profile,variantId:chosen,variants:variantByExercise.get(exerciseId)||[],rows,groupOnly,excludedCount:source.length-applied.length,unresolvedCount:source.filter(r=>r.variantScope==='unresolved').length,sourceCount:source.length,render:{input:{side,view},regions:[...activation.values()],stretchRegions:[...stretch.values()]}};
   }
   const entries=[...exercises.values()].sort((a,b)=>a.legacy.legacyIndex-b.legacy.legacyIndex).map(ex=>{const d=detail(ex.exerciseId);return {exerciseId:ex.exerciseId,name:ex.names.fa,legacyIndex:ex.legacy.legacyIndex,rows:d.rows.map(r=>({muscleId:r.muscleId,relationshipType:r.relationshipType,role:r.role})),variantId:d.variantId}});
   function search({query='',groups:filters=[],match='all',anyRole=false,includeStretch=false}={}){
     need(['all','any'].includes(match),'Invalid match');for(const f of filters)need(byKey.get(f.key)?.relationEligible&&roles.includes(f.role),'Invalid filter group');
     const q=normalize(query);return entries.filter(e=>{if(q&&!normalize(e.name).includes(q))return false;if(!filters.length)return true; const fits=f=>e.rows.some(r=>r.muscleId===byKey.get(f.key).id&&(r.relationshipType==='activation'?(anyRole||r.role===f.role):includeStretch));return match==='all'?filters.every(fits):filters.some(fits)});
   }
   return Object.freeze({detail,search,stats:Object.freeze({exercises:entries.length,relations:relationCatalog.relations.length,unresolved:relationCatalog.relations.filter(r=>r.variantScope==='unresolved').length,withPreview:entries.filter(e=>e.rows.length).length,variants:variants.size})});
 }
 global.GrowFitSchematicEngine=Object.freeze({create});
})(globalThis);
