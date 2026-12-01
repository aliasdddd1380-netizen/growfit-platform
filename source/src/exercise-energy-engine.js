/*
 * GrowFit Exercise Energy Engine — shared core + restricted resistance models + GrowFit input adapter, Phase 4.3
 * Explicit model registry and guarded resistance estimators; no UI or nutrition auto-routing.
 */
A.exerciseEnergy = (function () {
  'use strict';
  const VERSION = '0.15.0';
  const FAMILIES = ['resistance', 'cardio', 'interval', 'sport', 'mixed', 'other'];
  const SEGMENT_TYPES = ['warmup', 'work', 'active_recovery', 'passive_rest', 'cooldown', 'pause', 'mixed_activity'];
  const SOURCES = ['measured', 'user_reported', 'coach_prescribed', 'derived', 'estimated'];
  const own = (o, k) => Object.prototype.hasOwnProperty.call(o || {}, k);
  const obj = v => !!v && typeof v === 'object' && !Array.isArray(v);
  const clone = v => v == null ? v : JSON.parse(JSON.stringify(v));
  const cleanText = v => v == null || String(v).trim() === '' ? null : String(v).trim();
  function numeric(v) {
    if (v == null || v === '') return null;
    if (typeof v === 'number') return Number.isFinite(v) ? v : v;
    const n = Number(String(v).replace(/,/g, '.'));
    return Number.isFinite(n) ? n : v;
  }
  function timeMs(v) {
    if (v == null || v === '') return null;
    const n = typeof v === 'number' ? v : Date.parse(v);
    return Number.isFinite(n) ? n : null;
  }
  const FACTORS = {
    time: {s:1, sec:1, second:1, seconds:1, min:60, minute:60, minutes:60, h:3600, hr:3600, hour:3600, hours:3600},
    distance: {m:1, meter:1, meters:1, km:1000, kilometer:1000, kilometers:1000, mi:1609.344, mile:1609.344, miles:1609.344},
    mass: {kg:1, g:0.001, lb:0.45359237, lbs:0.45359237},
    height: {cm:1, m:100, in:2.54, inch:2.54},
    speed: {'m/s':1, 'km/h':1/3.6, kph:1/3.6, mph:0.44704}
  };
  function convert(value, unit, dimension) {
    const n = numeric(value), u = cleanText(unit), table = FACTORS[dimension];
    if (typeof n !== 'number' || !Number.isFinite(n) || n < 0 || !u || !table) return null;
    const f = table[u.toLowerCase()];
    return f == null ? null : n * f;
  }
  function normalizeSegment(input, index) {
    const s = obj(input) ? clone(input) : {};
    let duration = numeric(s.durationSeconds);
    const start = timeMs(s.startAt), end = timeMs(s.endAt);
    if (duration == null && start != null && end != null && end >= start) duration = (end-start)/1000;
    return Object.assign({}, s, {
      order: numeric(s.order) == null ? index : numeric(s.order),
      segmentType: cleanText(s.segmentType),
      durationSeconds: duration,
      startAt: s.startAt == null ? null : s.startAt,
      endAt: s.endAt == null ? null : s.endAt,
      sourceType: cleanText(s.sourceType)
    });
  }
  function normalizeInput(input) {
    const raw = obj(input) ? clone(input) : {};
    const athlete = obj(raw.athlete) ? raw.athlete : {};
    const activity = obj(raw.activity) ? raw.activity : {};
    const session = obj(raw.session) ? raw.session : {};
    const segs = Array.isArray(raw.segments) ? raw.segments : (Array.isArray(session.segments) ? session.segments : []);
    return {
      schemaVersion: cleanText(raw.schemaVersion) || '1.0',
      athlete: Object.assign({}, athlete, {
        weightKg: numeric(athlete.weightKg), heightCm: numeric(athlete.heightCm), ageYears: numeric(athlete.ageYears),
        physiologicalSexForModel: cleanText(athlete.physiologicalSexForModel),
        nonExerciseActivityLevel: cleanText(athlete.nonExerciseActivityLevel)
      }),
      activity: Object.assign({}, activity, {
        activityId: cleanText(activity.activityId), exerciseId: cleanText(activity.exerciseId),
        activityFamily: cleanText(activity.activityFamily), activityMode: cleanText(activity.activityMode),
        legacySystemId: cleanText(activity.legacySystemId),
        legacyKind: cleanText(activity.legacyKind || activity.kind || activity.k),
        plannedOrActual: cleanText(activity.plannedOrActual)
      }),
      session: Object.assign({}, session, {
        sessionId: cleanText(session.sessionId), totalDurationSeconds: numeric(session.totalDurationSeconds),
        pausedDurationSeconds: numeric(session.pausedDurationSeconds), sessionRpe: numeric(session.sessionRpe),
        segments: undefined
      }),
      segments: segs.map(normalizeSegment),
      energyAccounting: obj(raw.energyAccounting) ? clone(raw.energyAccounting) : {}
    };
  }
  const SYSTEM_FAMILIES = {
    resistance: ['st','ss','ts','gs','pe','po','cir','ds','rp','cl','py','rpy','s21','gvt','f55','fl','ng','bw','bss','bcir','bpy','hold','fstr','fplyo','fpre'],
    cardio: ['cst','clsd','ctmp','cfar','cpyr','crec','cwu'],
    interval: ['hiit','tab','emom','fint','cvo2','csit','chill','fspd','frsa'],
    sport: ['fssg','ftec','fagi'],
    mixed: ['wft','wrft','wlad','wchip','wamrap','wemom','wtab','wdb','wint']
  };
  const SYSTEM_MODES = {
    st:'standard_sets', ss:'superset', ts:'triset', gs:'giant_set',
    pe:'pre_exhaustion', po:'post_exhaustion', cir:'circuit_training',
    ds:'drop_set', rp:'rest_pause', cl:'cluster_set', py:'pyramid',
    rpy:'reverse_pyramid', s21:'partial_range_21', gvt:'gvt_10x10',
    f55:'strength_5x5', fl:'to_failure', ng:'eccentric_emphasis',
    bw:'bodyweight_resistance', bss:'bodyweight_superset',
    bcir:'bodyweight_circuit', bpy:'bodyweight_pyramid',
    hold:'isometric', fstr:'strength', fplyo:'plyometric',
    fpre:'prehabilitation', fagi:'agility_drill', fspd:'sprint',
    frsa:'repeated_sprint_ability', fint:'aerobic_interval',
    fssg:'small_sided_game', ftec:'technical_tactical',
    cst:'steady_state', clsd:'long_slow_distance', ctmp:'tempo',
    cfar:'fartlek', cpyr:'cardio_pyramid', crec:'active_recovery',
    cwu:'warmup_cooldown', cvo2:'vo2max_interval',
    csit:'sprint_interval', chill:'hill_interval',
    hiit:'hiit', tab:'tabata', emom:'emom',
    wft:'for_time', wrft:'rounds_for_time', wlad:'ladder',
    wchip:'chipper', wamrap:'amrap', wemom:'emom',
    wtab:'tabata', wdb:'death_by', wint:'work_rest_interval'
  };

  function classifyActivity(activity) {
    const a = obj(activity) ? activity : {};
    const explicit = cleanText(a.activityFamily);
    const explicitMode = cleanText(a.activityMode);
    const sys = (cleanText(a.legacySystemId) || '').toLowerCase();
    const kind = (cleanText(a.legacyKind || a.kind || a.k) || '').toLowerCase();
    const systemMode = SYSTEM_MODES[sys] || null;

    if (explicit) return FAMILIES.includes(explicit)
      ? {
          family:explicit,
          mode:explicitMode || systemMode,
          basis:'explicit_activity_family',
          needsReview:false,
          warnings:[]
        }
      : {
          family:'other',
          mode:explicitMode || systemMode,
          basis:'invalid_explicit_family',
          needsReview:true,
          warnings:['unsupported_activity_family']
        };

    for (const family of Object.keys(SYSTEM_FAMILIES)) {
      if (SYSTEM_FAMILIES[family].includes(sys)) {
        return {
          family,
          mode:explicitMode || systemMode,
          basis:'legacy_system_id',
          needsReview:false,
          warnings:['legacy_classification']
        };
      }
    }

    const kindMap = {
      str:{family:'resistance',mode:'standard_sets'},
      bw:{family:'resistance',mode:'bodyweight_resistance'},
      plyo:{family:'resistance',mode:'plyometric'},
      card:{family:'cardio',mode:null},
      int:{family:'interval',mode:null},
      game:{family:'sport',mode:null},
      wod:{family:'mixed',mode:null}
    };
    if (kindMap[kind]) {
      return {
        family:kindMap[kind].family,
        mode:explicitMode || kindMap[kind].mode,
        basis:'legacy_kind',
        needsReview:false,
        warnings:['legacy_classification']
      };
    }

    const unresolvedMode = explicitMode ||
      (kind === 'time' ? 'timed_activity' :
       kind === 'dist' ? 'distance_activity' :
       kind === 'plyo' ? 'plyometric' : null);
    return {
      family:'other',
      mode:unresolvedMode,
      basis:'unresolved_legacy_classification',
      needsReview:true,
      warnings:['activity_family_requires_review']
    };
  }
  function aggregateTimeline(segments, session) {
    const totals = {warmup:0, work:0, active_recovery:0, passive_rest:0, cooldown:0, pause:0, mixed_activity:0};
    let missingDurationCount = 0, total = 0;
    (Array.isArray(segments) ? segments : []).forEach(s => {
      const d = numeric(s && s.durationSeconds);
      if (typeof d !== 'number' || !Number.isFinite(d) || d < 0) { missingDurationCount++; return; }
      if (own(totals, s.segmentType)) totals[s.segmentType] += d;
      total += d;
    });
    const sessionDuration = numeric(session && session.totalDurationSeconds);
    const exerciseDuration = total - totals.pause;
    return {
      segmentCount:(segments || []).length, missingDurationCount, durationByTypeSeconds:totals,
      timelineDurationSeconds:total, includedExerciseDurationSeconds:exerciseDuration,
      sessionDurationSeconds:sessionDuration,
      durationDifferenceSeconds:typeof sessionDuration === 'number' ? sessionDuration-total : null,
      hasCompleteDurations:(segments || []).length > 0 && missingDurationCount === 0
    };
  }
  function validateInput(data) {
    const d = obj(data) && data.athlete && data.activity && data.session ? data : normalizeInput(data);
    const errors=[], warnings=[], missingInputs=[];
    const err=(code,path)=>errors.push({code,path});
    const warn=(code,path)=>warnings.push({code,path});
    const a=d.athlete||{}, x=d.activity||{}, s=d.session||{}, segs=Array.isArray(d.segments)?d.segments:[];
    if (a.weightKg == null) missingInputs.push('athlete.weightKg');
    else if (typeof a.weightKg !== 'number' || !Number.isFinite(a.weightKg) || a.weightKg <= 0) err('invalid_body_weight','athlete.weightKg');
    if (a.heightCm != null && (typeof a.heightCm !== 'number' || !Number.isFinite(a.heightCm) || a.heightCm <= 0)) err('invalid_height','athlete.heightCm');
    if (a.ageYears != null && (typeof a.ageYears !== 'number' || !Number.isFinite(a.ageYears) || a.ageYears <= 0 || a.ageYears > 120)) err('invalid_age','athlete.ageYears');
    const classification=classifyActivity(x);
    if (classification.needsReview) warn('activity_classification_needs_review','activity');
    if (!x.activityId) warn('missing_activity_instance_id','activity.activityId');
    if (!x.exerciseId) warn('missing_stable_exercise_id','activity.exerciseId');
    if (x.plannedOrActual != null && !['planned','actual','unknown'].includes(x.plannedOrActual)) err('invalid_planned_or_actual','activity.plannedOrActual');
    if (s.totalDurationSeconds != null && (typeof s.totalDurationSeconds !== 'number' || !Number.isFinite(s.totalDurationSeconds) || s.totalDurationSeconds < 0)) err('invalid_session_duration','session.totalDurationSeconds');
    if (s.pausedDurationSeconds != null && (typeof s.pausedDurationSeconds !== 'number' || !Number.isFinite(s.pausedDurationSeconds) || s.pausedDurationSeconds < 0)) err('invalid_paused_duration','session.pausedDurationSeconds');
    if (!segs.length && s.totalDurationSeconds == null) missingInputs.push('session.duration_or_segments');
    if (!segs.length) warn('session_has_no_segment_breakdown','segments');
    const intervals=[];
    segs.forEach((seg,i)=>{
      const path='segments['+i+']';
      if (!SEGMENT_TYPES.includes(seg.segmentType)) err('invalid_segment_type',path+'.segmentType');
      if (seg.durationSeconds != null && (typeof seg.durationSeconds !== 'number' || !Number.isFinite(seg.durationSeconds) || seg.durationSeconds < 0)) err('invalid_segment_duration',path+'.durationSeconds');
      if (seg.sourceType != null && !SOURCES.includes(seg.sourceType)) err('invalid_source_type',path+'.sourceType');
      if (seg.segmentType === 'mixed_activity' && seg.containsInternalRecovery !== true) warn('mixed_activity_internal_recovery_not_flagged',path);
      const st=timeMs(seg.startAt), en=timeMs(seg.endAt);
      if ((seg.startAt != null && st == null) || (seg.endAt != null && en == null)) err('invalid_segment_timestamp',path);
      if ((st == null) !== (en == null)) warn('incomplete_segment_timestamps',path);
      if (st != null && en != null) {
        if (en <= st) err('segment_end_must_follow_start',path);
        else intervals.push({start:st,end:en,path});
        if (typeof seg.durationSeconds === 'number' && Math.abs((en-st)/1000-seg.durationSeconds)>1) warn('segment_duration_timestamp_mismatch',path);
      }
      if (seg.durationSeconds == null && (st == null || en == null)) missingInputs.push(path+'.durationSeconds');
    });
    intervals.sort((a,b)=>a.start-b.start);
    for (let i=1;i<intervals.length;i++) if (intervals[i].start < intervals[i-1].end) err('overlapping_timeline_segments',intervals[i].path);
    const timeline=aggregateTimeline(segs,s);
    if (timeline.durationDifferenceSeconds != null && Math.abs(timeline.durationDifferenceSeconds)>5) warn('session_timeline_duration_mismatch','session.totalDurationSeconds');
    return {valid:errors.length===0,errors,warnings,missingInputs:[...new Set(missingInputs)],classification,timeline};
  }
  function assessInputQuality(input, validation) {
    const d=obj(input)?input:normalizeInput(input), v=validation||validateInput(d), c=classifyActivity(d.activity), t=aggregateTimeline(d.segments,d.session);
    const reasons=[];
    if (v.missingInputs.includes('athlete.weightKg')) reasons.push('missing_body_weight');
    if (v.missingInputs.includes('session.duration_or_segments')) reasons.push('missing_session_duration');
    if (c.needsReview) reasons.push('activity_family_unresolved');
    if (!t.hasCompleteDurations) reasons.push('incomplete_segment_timing');
    if (v.warnings.length) reasons.push('input_warnings_present');
    const completeness = reasons.some(x=>['missing_body_weight','missing_session_duration','activity_family_unresolved'].includes(x)) ? 'insufficient' : (reasons.length?'partial':'good');
    return {inputCompleteness:completeness,reasons,confidence:null,confidenceStatus:'not_assessed_without_estimation_model'};
  }
  function checkDoubleCounting(accounting) {
    const e=obj(accounting)?accounting:{}; const reasons=[];
    if (e.tdeeBasis==='includes_structured_training') reasons.push('tdee_already_includes_structured_training');
    else if (e.tdeeBasis!=='excludes_structured_training') reasons.push('tdee_basis_unknown');
    if (e.exerciseEnergyPolicy!=='add_net') reasons.push('net_exercise_addition_not_selected');
    if (e.automaticExerciseAdditionAllowed!==true) reasons.push('automatic_addition_not_authorized');
    return {allowed:reasons.length===0,energyToAdd:reasons.length===0?'net':null,reasons};
  }
  function checkManualNetAddition(accounting, result, userConfirmed) {
    const e=obj(accounting)?accounting:{}, r=obj(result)?result:{}, reasons=[];
    if (e.tdeeBasis!=='excludes_structured_training') reasons.push(e.tdeeBasis==='includes_structured_training'?'tdee_already_includes_structured_training':'tdee_basis_unknown');
    if (e.exerciseEnergyPolicy!=='add_net') reasons.push('net_exercise_addition_not_selected');
    if (userConfirmed!==true) reasons.push('manual_user_confirmation_required');
    if (r.scope!=='actual') reasons.push('planned_energy_cannot_adjust_daily_budget');
    if (r.status!=='estimated') reasons.push('session_estimate_incomplete');
    const total=Number(r.totalBlocks), estimated=Number(r.estimatedBlocks), net=Number(r.netKcal);
    if (!Number.isInteger(total)||total<1||!Number.isInteger(estimated)||estimated!==total) reasons.push('all_session_blocks_must_be_estimated');
    if (!Number.isFinite(net)||net<=0) reasons.push('positive_net_energy_required');
    return {allowed:reasons.length===0,energyToAdd:reasons.length===0?'net':null,applicationMode:'manual',automatic:false,reasons};
  }
  function createExecutionState() {
    return {
      schemaVersion: 1,
      timingEnabled: false,
      state: 'active',
      sessionId: null,
      startedAt: null,
      endedAt: null,
      segments: [],
      activeSegmentId: null,
      activityIds: {},
      lastUpdatedAt: null
    };
  }
  function getExecutionState(log) {
    return obj(log) && obj(log.execution) ? clone(log.execution) : createExecutionState();
  }
  function beginExecutionSegment(log, descriptor, startedAt) {
    if (!obj(log)) return {ok:false,error:'invalid_log'};
    const d = obj(descriptor) ? descriptor : {};
    const execution = getExecutionState(log);
    if (execution.activeSegmentId) return {ok:false,error:'active_segment_exists'};
    const planId = cleanText(d.planExerciseInstanceId);
    const slotIndex = Number(d.slotIndex);
    if (!planId || !Number.isInteger(slotIndex) || slotIndex < 0) return {ok:false,error:'invalid_set_reference'};
    const startMs = timeMs(startedAt == null ? Date.now() : startedAt);
    const segmentId = cleanText(d.segmentId);
    if (startMs == null || !segmentId) return {ok:false,error:'invalid_segment_start'};
    execution.segments = Array.isArray(execution.segments) ? execution.segments : [];
    execution.activityIds = obj(execution.activityIds) ? execution.activityIds : {};
    if (d.activityId) execution.activityIds[planId] = cleanText(d.activityId);
    const startIso = new Date(startMs).toISOString();
    const segment = {
      segmentId,
      order: execution.segments.length,
      segmentType: 'work',
      planExerciseInstanceId: planId,
      activityId: cleanText(d.activityId),
      slotIndex,
      setIndex: Number.isInteger(Number(d.setIndex)) && d.setIndex != null ? Number(d.setIndex) : null,
      startAt: startIso,
      endAt: null,
      durationSeconds: null,
      sourceType: 'measured',
      timingMode: 'app_stopwatch',
      status: 'active',
      plannedDurationSeconds: null,
      relatedSegmentId: null,
      restKind: null,
      containsInternalRecovery: d.containsInternalRecovery === true,
      recoveryBreakdownAvailable: d.recoveryBreakdownAvailable === true,
      endReason: null
    };
    execution.segments.push(segment);
    execution.activeSegmentId = segmentId;
    execution.state = 'active';
    execution.lastUpdatedAt = startIso;
    log.execution = execution;
    return {ok:true,segment:clone(segment)};
  }
  function endExecutionSegment(log, endedAt, options) {
    if (!obj(log) || !obj(log.execution) || !log.execution.activeSegmentId) return {ok:false,error:'no_active_segment'};
    const execution = clone(log.execution);
    const segment = (Array.isArray(execution.segments) ? execution.segments : []).find(x => x && x.segmentId === execution.activeSegmentId);
    if (!segment) return {ok:false,error:'active_segment_not_found'};
    const startMs = timeMs(segment.startAt), endMs = timeMs(endedAt == null ? Date.now() : endedAt);
    if (startMs == null || endMs == null || endMs < startMs) return {ok:false,error:'invalid_segment_end'};
    const opts = obj(options) ? options : {};
    const status = ['completed','interrupted'].includes(opts.status) ? opts.status : 'completed';
    const endIso = new Date(endMs).toISOString();
    segment.endAt = endIso;
    segment.durationSeconds = Math.round(((endMs - startMs) / 1000) * 10) / 10;
    segment.status = status;
    segment.endReason = cleanText(opts.endReason) || 'user_stopped';
    execution.activeSegmentId = null;
    execution.lastUpdatedAt = endIso;
    log.execution = execution;
    return {ok:true,segment:clone(segment)};
  }
  function interruptOpenExecutionSegment(log, reason, interruptedAt) {
    if (!obj(log) || !obj(log.execution) || !log.execution.activeSegmentId) return {ok:false,error:'no_active_segment'};
    const execution = clone(log.execution);
    const segment = (Array.isArray(execution.segments) ? execution.segments : []).find(x => x && x.segmentId === execution.activeSegmentId);
    if (!segment) return {ok:false,error:'active_segment_not_found'};
    segment.endAt = null;
    segment.durationSeconds = null;
    segment.status = 'interrupted';
    segment.endReason = cleanText(reason) || 'execution_interrupted_without_end_timestamp';
    execution.activeSegmentId = null;
    const at = timeMs(interruptedAt == null ? Date.now() : interruptedAt);
    execution.lastUpdatedAt = at == null ? null : new Date(at).toISOString();
    log.execution = execution;
    return {ok:true,segment:clone(segment)};
  }
  function buildEstimatedSegments(input) {
    const args = obj(input) ? input : {};
    const log = obj(args.log) ? args.log : {};
    const planDay = obj(args.planDay) ? args.planDay : {};
    const tracking = obj(log.energyTracking) ? log.energyTracking : null;
    if (!tracking || tracking.enabled !== true) {
      return {enabled:false, segments:[], missingInputs:[], warnings:[], coverage:'none'};
    }
    const setLog = obj(log.sets) ? log.sets : {};
    const exerciseSettings = obj(tracking.exercises) ? tracking.exercises : {};
    const slotMetadata = obj(args.slotMetadata) ? args.slotMetadata : {};
    const segments = [], missingInputs = [], warnings = [];
    const activityStats = {};
    const statsFor = (planId) => activityStats[planId] || (activityStats[planId] = {
      expectedWork:0, timedWork:0, expectedRest:0, timedRest:0, restSlots:{}, missingInputs:[], warnings:[]
    });
    let expectedWork = 0, timedWork = 0, expectedRest = 0, timedRest = 0;
    const add = (segment) => segments.push(Object.assign({
      order:segments.length, sourceType:'estimated', recordingMethod:'user_estimated',
      startAt:null, endAt:null
    }, segment));

    (Array.isArray(planDay.ex) ? planDay.ex : []).forEach((exercise) => {
      const e = obj(exercise) ? exercise : {};
      const planId = cleanText(e.id);
      if (!planId) return;
      const rows = Array.isArray(setLog[planId]) ? setLog[planId] : [];
      const meta = Array.isArray(slotMetadata[planId]) ? slotMetadata[planId] : [];
      const cfg = obj(exerciseSettings[planId]) ? exerciseSettings[planId] : {};
      const activityStatsForExercise = statsFor(planId);
      const classification = classifyActivity({legacySystemId:e.sys, legacyKind:e.k || e.kind});
      const family = classification.family;
      const mode = classification.mode;
      const isWod = (e.k || e.kind) === 'wod' || String(e.sys || '').startsWith('w');
      const isCardioRecovery = e.sys === 'crec';
      const isWarmupCooldown = e.sys === 'cwu';
      const segmentRole = cleanText(cfg.segmentRole);
      const warmupCooldownRoleValid = ['warmup','cooldown'].includes(segmentRole);

      if (classification.needsReview) {
        const missingPath = 'activities.' + planId + '.activityFamily';
        const warning = 'activity_classification_needs_review:' + planId;
        missingInputs.push(missingPath);
        warnings.push(warning);
        activityStatsForExercise.missingInputs.push(missingPath);
        activityStatsForExercise.warnings.push(warning);
      }
      if (isWarmupCooldown && !warmupCooldownRoleValid) {
        const missingPath = 'activities.' + planId + '.segmentRole';
        const warning = 'warmup_cooldown_role_unresolved:' + planId;
        missingInputs.push(missingPath);
        warnings.push(warning);
        activityStatsForExercise.missingInputs.push(missingPath);
        activityStatsForExercise.warnings.push(warning);
      }

      rows.forEach((row, slotIndex) => {
        const r = obj(row) ? row : {};
        if (r.d !== true) {
          if (r.energyTiming && r.energyTiming.durationSeconds != null) warnings.push('timing_entered_for_uncompleted_set:' + planId + ':' + slotIndex);
          return;
        }
        expectedWork++;
        activityStatsForExercise.expectedWork++;
        const timing = obj(r.energyTiming) ? r.energyTiming : {};
        const duration = numeric(timing.durationSeconds);
        const interrupted = timing.status === 'interrupted';
        const validDuration = !interrupted && typeof duration === 'number' && Number.isFinite(duration) && duration > 0 && duration <= 86400;
        if (!validDuration) {
          const missingPath = 'activities.' + planId + '.sets[' + slotIndex + '].durationSeconds';
          missingInputs.push(missingPath);
          activityStatsForExercise.missingInputs.push(missingPath);
        } else {
          timedWork++;
          activityStatsForExercise.timedWork++;
        }
        const timingSource = ['measured','user_reported','estimated'].includes(timing.sourceType) ? timing.sourceType : 'estimated';

        let segmentType = 'work';
        let segmentStatus = interrupted ? 'interrupted' : (validDuration ? (timingSource === 'measured' ? 'measured_duration_only' : 'estimated') : 'missing_duration');
        if (isCardioRecovery) segmentType = 'active_recovery';
        if (isWarmupCooldown) {
          if (warmupCooldownRoleValid) segmentType = segmentRole;
          else segmentStatus = validDuration ? 'needs_review' : segmentStatus;
        }
        if (isWod) {
          segmentType = 'mixed_activity';
          segmentStatus = validDuration ? 'estimated_elapsed_with_internal_recovery' : segmentStatus;
        }

        add({
          segmentId:'est-work-' + planId + '-' + slotIndex,
          segmentType,
          activityId:cleanText(args.activityIds && args.activityIds[planId]),
          planExerciseInstanceId:planId, slotIndex,
          setIndex:meta[slotIndex] && numeric(meta[slotIndex].set) != null ? numeric(meta[slotIndex].set) : slotIndex,
          stepIndex:meta[slotIndex] && numeric(meta[slotIndex].step) != null ? numeric(meta[slotIndex].step) : 0,
          groupId:cleanText(e.g),
          groupPosition:meta[slotIndex] && numeric(meta[slotIndex].groupPosition) != null ? numeric(meta[slotIndex].groupPosition) : null,
          groupSize:meta[slotIndex] && numeric(meta[slotIndex].groupSize) != null ? numeric(meta[slotIndex].groupSize) : null,
          groupIsLast:meta[slotIndex] && meta[slotIndex].groupIsLast === true,
          durationSeconds:validDuration ? duration : null,
          status:segmentStatus,
          sourceType:timingSource,
          recordingMethod:cleanText(timing.recordingMethod) || (timingSource === 'measured' ? 'app_stopwatch' : 'user_estimated'),
          activityFamily:family,
          activityMode:isWarmupCooldown && !warmupCooldownRoleValid ? 'warmup_cooldown_unresolved' : mode,
          classificationNeedsReview:classification.needsReview,
          containsInternalRecovery:isWod,
          recoveryBreakdownAvailable:isWod ? false : null,
          plannedDurationSeconds:meta[slotIndex] && numeric(meta[slotIndex].plannedDurationSeconds) || null
        });
      });

      // Rest is only represented between completed adjacent slots. The UI supplies
      // the effective planned rest for this exercise, including grouped movements.
      // Coach-prescribed rest is not treated as performed unless the athlete confirms it.
      for (let i = 0; i < rows.length - 1; i++) {
        const current = obj(rows[i]) ? rows[i] : {};
        const next = obj(rows[i + 1]) ? rows[i + 1] : {};
        if (current.d !== true || next.d !== true) continue;
        const currentMeta = obj(meta[i]) ? meta[i] : {set:i, rest:null};
        const nextMeta = obj(meta[i + 1]) ? meta[i + 1] : {set:i + 1};
        const sameLogicalSet = currentMeta.set === nextMeta.set;
        const isGroupedNonLast = !!e.g && currentMeta.groupIsLast === false;
        if (isGroupedNonLast && !sameLogicalSet) continue;
        const overrides = obj(cfg.restOverrides) ? cfg.restOverrides : {};
        const rawOverride = overrides[String(i)];
        const override = obj(rawOverride) ? numeric(rawOverride.durationSeconds) : numeric(rawOverride);
        const hasOverride = override != null && Number.isFinite(override) && override >= 0 && override <= 86400;
        const average = numeric(cfg.averageRestSeconds);
        const hasAverage = !sameLogicalSet && average != null && Number.isFinite(average) && average >= 0 && average <= 86400;
        const planned = numeric(currentMeta.rest);
        const expectedGap = sameLogicalSet
          ? ((planned != null && planned > 0) || hasOverride)
          : (currentMeta.restExpected === false
              ? ((planned != null && planned > 0) || hasAverage || hasOverride)
              : true);
        if (!expectedGap) continue;

        let restDuration = hasOverride ? override : (hasAverage ? average : null);
        expectedRest++;
        activityStatsForExercise.expectedRest++;
        let recoveryType = cleanText(cfg.recoveryType);
        if (!recoveryType && family === 'resistance') recoveryType = 'passive_rest';
        if (!recoveryType) recoveryType = 'unspecified';
        const restSlot = activityStatsForExercise.restSlots[String(i)] = {
          durationSeconds:restDuration,
          recoveryType,
          durationKnown:restDuration != null,
          typeKnown:restDuration === 0 || recoveryType !== 'unspecified'
        };
        if (restDuration == null) {
          const missingPath = 'activities.' + planId + '.restAfterSlot[' + i + ']';
          missingInputs.push(missingPath);
          activityStatsForExercise.missingInputs.push(missingPath);
        } else if (restDuration === 0 || recoveryType !== 'unspecified') {
          timedRest++;
          activityStatsForExercise.timedRest++;
        }
        if (restDuration === 0) continue;
        if (recoveryType === 'unspecified') {
          const missingPath = 'activities.' + planId + '.restRecoveryType[' + i + ']';
          missingInputs.push(missingPath);
          activityStatsForExercise.missingInputs.push(missingPath);
          const warning = 'recovery_type_unspecified:' + planId + ':' + i;
          warnings.push(warning);
          activityStatsForExercise.warnings.push(warning);
          continue;
        }
        add({
          segmentId:'est-rest-' + planId + '-' + i,
          segmentType:recoveryType,
          activityId:cleanText(args.activityIds && args.activityIds[planId]),
          planExerciseInstanceId:planId, afterSlotIndex:i,
          groupId:cleanText(e.g),
          groupPosition:currentMeta.groupPosition == null ? null : numeric(currentMeta.groupPosition),
          groupSize:currentMeta.groupSize == null ? null : numeric(currentMeta.groupSize),
          groupIsLast:currentMeta.groupIsLast === true,
          durationSeconds:restDuration,
          status:'estimated',
          plannedDurationSeconds:planned != null && planned > 0 ? planned : null,
          sourceType:hasOverride ? (obj(rawOverride) ? rawOverride.sourceType : 'estimated') : (hasAverage ? (cfg.averageRestSourceType || 'estimated') : 'estimated'),
          recordingMethod:hasOverride ? (obj(rawOverride) ? rawOverride.recordingMethod : 'user_estimated') : (hasAverage ? (cfg.averageRestRecordingMethod || 'user_estimated') : 'missing_estimate'),
          recoveryType,
          activityFamily:family,
          activityMode:mode
        });
      }
    });
    // Superset/triset/circuit transitions occur between different exercise cards.
    // Record the gap after a completed group member and before the next member
    // in the same logical round; never infer it from the coach prescription.
    const groupedExercises = {};
    (Array.isArray(planDay.ex) ? planDay.ex : []).forEach(exercise => {
      const e = obj(exercise) ? exercise : {};
      const groupId = cleanText(e.g), planId = cleanText(e.id);
      if (!groupId || !planId) return;
      (groupedExercises[groupId] || (groupedExercises[groupId] = [])).push(e);
    });
    Object.keys(groupedExercises).forEach(groupId => {
      const members = groupedExercises[groupId];
      members.forEach((exercise, memberIndex) => {
        if (memberIndex >= members.length - 1) return;
        const e = exercise, planId = cleanText(e.id), nextExercise = members[memberIndex + 1];
        const nextPlanId = cleanText(nextExercise.id);
        const rows = Array.isArray(setLog[planId]) ? setLog[planId] : [];
        const nextRows = Array.isArray(setLog[nextPlanId]) ? setLog[nextPlanId] : [];
        const meta = Array.isArray(slotMetadata[planId]) ? slotMetadata[planId] : [];
        const nextMeta = Array.isArray(slotMetadata[nextPlanId]) ? slotMetadata[nextPlanId] : [];
        const cfg = obj(exerciseSettings[planId]) ? exerciseSettings[planId] : {};
        const classification = classifyActivity({legacySystemId:e.sys, legacyKind:e.k || e.kind});
        const family = classification.family, mode = classification.mode;
        const nextClassification = classifyActivity({legacySystemId:nextExercise.sys,legacyKind:nextExercise.k || nextExercise.kind});
        if (nextClassification.family !== family) {
          warnings.push('cross_family_group_transition_not_counted:' + planId + ':' + nextPlanId);
          return;
        }
        const stats = statsFor(planId);
        for (let i = 0; i < rows.length; i++) {
          const current = obj(rows[i]) ? rows[i] : {};
          if (current.d !== true) continue;
          const currentMeta = obj(meta[i]) ? meta[i] : {set:i,rest:null};
          // Only the last sub-step of a logical set transitions to the next exercise.
          if (rows.some((row,j) => j > i && obj(meta[j]) && meta[j].set === currentMeta.set)) continue;
          const nextIndex = nextMeta.findIndex((m,j) => m && m.set === currentMeta.set && obj(nextRows[j]) && nextRows[j].d === true);
          if (nextIndex < 0) continue;
          const overrides = obj(cfg.restOverrides) ? cfg.restOverrides : {};
          const rawOverride = overrides[String(i)];
          const override = obj(rawOverride) ? numeric(rawOverride.durationSeconds) : numeric(rawOverride);
          const hasOverride = override != null && Number.isFinite(override) && override >= 0 && override <= 86400;
          const average = numeric(cfg.averageRestSeconds);
          const hasAverage = average != null && Number.isFinite(average) && average >= 0 && average <= 86400;
          const planned = numeric(currentMeta.rest);
          const expectedGap = currentMeta.restExpected === true || (planned != null && planned > 0) || hasAverage || hasOverride;
          if (!expectedGap) continue;
          const restDuration = hasOverride ? override : (hasAverage ? average : null);
          expectedRest++;
          stats.expectedRest++;
          let recoveryType = cleanText(cfg.recoveryType);
          if (!recoveryType && family === 'resistance') recoveryType = 'passive_rest';
          if (!recoveryType) recoveryType = 'unspecified';
          stats.restSlots[String(i)] = {
            durationSeconds:restDuration,
            recoveryType,
            durationKnown:restDuration != null,
            typeKnown:restDuration === 0 || recoveryType !== 'unspecified',
            groupTransition:true,
            toPlanExerciseInstanceId:nextPlanId
          };
          if (restDuration == null) {
            const missingPath = 'activities.' + planId + '.groupRestAfterSlot[' + i + ']';
            missingInputs.push(missingPath);
            stats.missingInputs.push(missingPath);
          } else if (restDuration === 0 || recoveryType !== 'unspecified') {
            timedRest++;
            stats.timedRest++;
          }
          if (restDuration === 0) continue;
          if (recoveryType === 'unspecified') {
            const missingPath = 'activities.' + planId + '.groupRestRecoveryType[' + i + ']';
            const warning = 'recovery_type_unspecified:' + planId + ':' + i;
            missingInputs.push(missingPath);
            stats.missingInputs.push(missingPath);
            warnings.push(warning);
            stats.warnings.push(warning);
            continue;
          }
          add({
            segmentId:'est-group-rest-' + planId + '-' + i + '-' + nextPlanId,
            segmentType:recoveryType,
            activityId:cleanText(args.activityIds && args.activityIds[planId]),
            planExerciseInstanceId:planId,
            afterSlotIndex:i,
            toPlanExerciseInstanceId:nextPlanId,
            groupTransition:true,
            groupId,
            groupPosition:currentMeta.groupPosition == null ? memberIndex : numeric(currentMeta.groupPosition),
            groupSize:currentMeta.groupSize == null ? members.length : numeric(currentMeta.groupSize),
            groupIsLast:false,
            durationSeconds:restDuration,
            status:'estimated',
            plannedDurationSeconds:planned != null && planned > 0 ? planned : null,
            sourceType:hasOverride ? (obj(rawOverride) ? rawOverride.sourceType : 'estimated') : (hasAverage ? (cfg.averageRestSourceType || 'estimated') : 'estimated'),
            recordingMethod:hasOverride ? (obj(rawOverride) ? rawOverride.recordingMethod : 'user_estimated') : (hasAverage ? (cfg.averageRestRecordingMethod || 'user_estimated') : 'missing_estimate'),
            recoveryType,
            activityFamily:family,
            activityMode:mode
          });
        }
      });
    });

    const perActivity = {};
    Object.keys(activityStats).forEach(planId => {
      const stats = activityStats[planId];
      stats.coverage = stats.expectedWork === 0 ? 'none' :
        (stats.missingInputs.length === 0 && stats.timedWork === stats.expectedWork && stats.timedRest === stats.expectedRest ? 'complete' : 'partial');
      perActivity[planId] = clone(stats);
    });
    const coverage = expectedWork === 0 ? 'none' : (missingInputs.length === 0 && timedWork === expectedWork && expectedRest === timedRest ? 'complete' : 'partial');
    if (expectedWork && timedWork < expectedWork) warnings.push('some_completed_sets_have_no_estimated_duration');
    if (expectedRest && timedRest < expectedRest) warnings.push('some_between_set_rests_have_no_estimate');
    return {enabled:true, segments, missingInputs:Array.from(new Set(missingInputs)), warnings, coverage, counts:{expectedWork,timedWork,expectedRest,timedRest}, activities:perActivity};
  }
  function adaptGrowFitSession(input) {
    const args = obj(input) ? input : {};
    const log = obj(args.log) ? args.log : {};
    const planDay = obj(args.planDay) ? args.planDay : {};
    const execution = obj(log.execution) ? log.execution : null;
    const rawSegments = execution && Array.isArray(execution.segments) ? execution.segments : [];
    const setLog = obj(log.sets) ? log.sets : {};
    const estimated = buildEstimatedSegments(args);
    const allMeasuredSegments = rawSegments.map(normalizeSegment);
    const measuredSegments = allMeasuredSegments.filter(seg => {
      const isSlotActivity = !!(seg && seg.planExerciseInstanceId != null && seg.slotIndex != null && seg.afterSlotIndex == null);
      if (!isSlotActivity) return true;
      const rows = Array.isArray(setLog[seg.planExerciseInstanceId]) ? setLog[seg.planExerciseInstanceId] : [];
      const row = rows[seg.slotIndex];
      return !!(row && row.d === true && seg.status !== 'active' && seg.status !== 'interrupted');
    });
    const excludedMeasuredCount = allMeasuredSegments.length - measuredSegments.length;
    const measuredActivityKeys = new Set(measuredSegments
      .filter(seg => seg && seg.planExerciseInstanceId != null && seg.slotIndex != null && seg.afterSlotIndex == null)
      .map(seg => String(seg.planExerciseInstanceId) + ':' + String(seg.slotIndex)));
    const measuredRestKeys = new Set(measuredSegments
      .filter(seg => seg && ['passive_rest','active_recovery'].includes(seg.segmentType) && seg.planExerciseInstanceId != null && seg.afterSlotIndex != null)
      .map(seg => String(seg.planExerciseInstanceId) + ':' + String(seg.afterSlotIndex)));
    const estimatedSegments = estimated.segments
      .filter(seg => {
        if (!seg) return false;
        if (seg.planExerciseInstanceId != null && seg.slotIndex != null && seg.afterSlotIndex == null &&
            measuredActivityKeys.has(String(seg.planExerciseInstanceId) + ':' + String(seg.slotIndex))) return false;
        if (['passive_rest','active_recovery'].includes(seg.segmentType) && seg.afterSlotIndex != null &&
            measuredRestKeys.has(String(seg.planExerciseInstanceId) + ':' + String(seg.afterSlotIndex))) return false;
        return true;
      })
      .map(normalizeSegment);
    const segments = measuredSegments.concat(estimatedSegments);
    const segmentSources = new Set(segments.map(seg => seg && seg.sourceType).filter(Boolean));
    const hasMeasuredOutput = segmentSources.has('measured');
    const hasEstimatedOutput = segmentSources.has('estimated');
    const startedAt = execution ? (execution.startedAt || null) : null;
    const endedAt = execution ? (execution.endedAt || null) : null;
    const startMs = timeMs(startedAt), endMs = timeMs(endedAt);
    const totalDurationSeconds = startMs != null && endMs != null && endMs >= startMs
      ? (endMs - startMs) / 1000 : null;

    const timingSummaryForActivity = (planId, rows) => {
      const expectedWork = rows.filter(row => row && row.d === true).length;
      let timedWork = 0;
      const stats = obj(estimated.activities && estimated.activities[planId]) ? estimated.activities[planId] : {};
      const restSlots = obj(stats.restSlots) ? stats.restSlots : {};
      const workMissing = [];
      rows.forEach((row, slotIndex) => {
        if (!row || row.d !== true) return;
        const seg = segments.find(item => item && item.planExerciseInstanceId === planId &&
          item.slotIndex === slotIndex && item.afterSlotIndex == null);
        const duration = seg ? numeric(seg.durationSeconds) : null;
        const valid = seg && seg.status !== 'interrupted' && isPositive(duration) &&
          ['measured','user_reported','estimated'].includes(seg.sourceType);
        if (valid) timedWork++;
        else workMissing.push('activities.' + planId + '.sets[' + slotIndex + '].durationSeconds');
      });
      const restKeys = Object.keys(restSlots);
      let timedRest = 0;
      const restMissing = [];
      restKeys.forEach(key => {
        const rest = restSlots[key] || {};
        if (rest.durationKnown === true && rest.typeKnown === true && numeric(rest.durationSeconds) === 0) {
          timedRest++;
          return;
        }
        const seg = segments.find(item => item && item.planExerciseInstanceId === planId &&
          numeric(item.afterSlotIndex) === Number(key) && ['passive_rest','active_recovery'].includes(item.segmentType));
        const duration = seg ? numeric(seg.durationSeconds) : null;
        const valid = seg && seg.status !== 'interrupted' && isPositive(duration) &&
          ['measured','user_reported','estimated'].includes(seg.sourceType);
        if (valid) timedRest++;
        else restMissing.push('activities.' + planId + '.restAfterSlot[' + key + ']');
      });
      const missingInputs = workMissing.concat(restMissing);
      const coverage = expectedWork === 0 ? 'none' :
        (timedWork === expectedWork && timedRest === restKeys.length && missingInputs.length === 0 ? 'complete' : 'partial');
      return {
        coverage,
        counts:{expectedWork,timedWork,expectedRest:restKeys.length,timedRest},
        missingInputs,
        sourceTypes:Array.from(new Set(segments.filter(item => item && item.planExerciseInstanceId === planId)
          .map(item => item.sourceType).filter(Boolean)))
      };
    };

    const activities = (Array.isArray(planDay.ex) ? planDay.ex : []).map(exercise => {
      const e = obj(exercise) ? exercise : {};
      const planId = cleanText(e.id);
      const legacyKind = cleanText(e.k || e.kind);
      const classification = classifyActivity({legacySystemId:e.sys, legacyKind});
      const rows = planId && Array.isArray(setLog[planId]) ? setLog[planId] : [];
      const activityId = execution && obj(execution.activityIds) && planId
        ? cleanText(execution.activityIds[planId]) : null;
      const timing = planId ? timingSummaryForActivity(planId, rows) : {coverage:'none',counts:{expectedWork:0,timedWork:0,expectedRest:0,timedRest:0},missingInputs:[],sourceTypes:[]};
      const trackingExercise = obj(log.energyTracking) && obj(log.energyTracking.exercises) && obj(log.energyTracking.exercises[planId])
        ? log.energyTracking.exercises[planId] : null;
      return {
        activityId,
        exerciseId: cleanText(e.exerciseId),
        planExerciseInstanceId: planId,
        legacyExerciseName: cleanText(e.name),
        legacySystemId: cleanText(e.sys),
        legacyKind,
        activityFamily: classification.family,
        activityMode: classification.mode,
        classificationBasis: classification.basis,
        classificationNeedsReview: classification.needsReview,
        restTiming: trackingExercise ? clone(trackingExercise) : null,
        modelMetadata: obj(e.energyModel) ? clone(e.energyModel) : (obj(e.modelMetadata) ? clone(e.modelMetadata) : null),
        timingCoverage:timing.coverage,
        timingCounts:timing.counts,
        timingMissingInputs:timing.missingInputs,
        timingSourceTypes:timing.sourceTypes,
        sets: Array.from({length:rows.length}, (_, slotIndex) => {
          const row = rows[slotIndex];
          const r = obj(row) ? row : {};
          return {
            slotIndex,
            completed: r.d === true,
            legacyValues: {w: r.w == null ? null : clone(r.w), r: r.r == null ? null : clone(r.r)},
            valueSources: obj(r.valueSources) ? clone(r.valueSources) : null,
            energyTiming: obj(r.energyTiming) ? clone(r.energyTiming) : null,
            executionSegmentIds: segments.filter(seg =>
              seg.planExerciseInstanceId === planId && seg.slotIndex === slotIndex
            ).map(seg => seg.segmentId).filter(Boolean)
          };
        })
      };
    });

    const totalCounts = activities.reduce((acc, activity) => {
      const c = activity.timingCounts || {};
      acc.expectedWork += numeric(c.expectedWork) || 0;
      acc.timedWork += numeric(c.timedWork) || 0;
      acc.expectedRest += numeric(c.expectedRest) || 0;
      acc.timedRest += numeric(c.timedRest) || 0;
      return acc;
    }, {expectedWork:0,timedWork:0,expectedRest:0,timedRest:0});
    const totalMissingInputs = Array.from(new Set(activities.flatMap(activity => activity.timingMissingInputs || [])));
    const mergedCoverage = totalCounts.expectedWork === 0 ? 'none' :
      (totalCounts.expectedWork === totalCounts.timedWork && totalCounts.expectedRest === totalCounts.timedRest && totalMissingInputs.length === 0 ? 'complete' : 'partial');

    const legacyElapsedMinutes = numeric(log.min);
    const warnings = [];
    if (excludedMeasuredCount) warnings.push('incomplete_or_unchecked_measured_sets_excluded:' + excludedMeasuredCount);
    if (!execution) warnings.push('legacy_log_has_no_execution_timeline');
    if (log.start && !startedAt) warnings.push('legacy_start_is_first_set_tick_not_session_start');
    if (legacyElapsedMinutes != null && totalDurationSeconds == null) warnings.push('legacy_elapsed_minutes_not_used_as_active_duration');
    warnings.push(...estimated.warnings);
    const unresolvedClassifications = activities.filter(activity => activity.classificationNeedsReview).length;
    if (unresolvedClassifications) warnings.push('one_or_more_activity_families_require_review:' + unresolvedClassifications);
    if (hasMeasuredOutput && hasEstimatedOutput) warnings.push('measured_and_estimated_segments_merged_measured_preferred_per_set');
    return {
      schemaVersion: '1.0',
      athlete: clone(args.athlete || null),
      session: {
        sessionId: execution && cleanText(execution.sessionId) || cleanText(args.sessionId),
        status: execution ? (cleanText(execution.state) || 'unknown') : 'legacy_uninstrumented',
        startedAt,
        endedAt,
        totalDurationSeconds,
        legacyElapsedMinutes,
        sessionRpe: numeric(log.rpe) === 0 ? null : numeric(log.rpe),
        segments,
        energyTrackingEnabled: !!(log.energyTracking && log.energyTracking.enabled === true),
        estimatedTimingCoverage: mergedCoverage,
        estimatedTimingCounts: totalCounts,
        estimatedTimingMissingInputs: totalMissingInputs,
        estimatedOnlyTimingCoverage:estimated.coverage,
        activityClassificationStatus: unresolvedClassifications ? 'needs_review' : 'resolved',
        unresolvedActivityClassificationCount: unresolvedClassifications,
        sourceType: hasMeasuredOutput && hasEstimatedOutput ? 'mixed' : (hasMeasuredOutput ? 'measured' : (hasEstimatedOutput ? 'estimated' : 'legacy_uninstrumented'))
      },
      activities,
      legacy: {
        date: log.date || null,
        firstSetTimestamp: log.start || null,
        elapsedMinutes: legacyElapsedMinutes,
        finished: log.fin === true
      },
      warnings
    };
  }

  const MODEL_REGISTRY = [
    {
      modelId:'resistance_lytle_2019_total_bout', modelVersion:'1.1.0',
      activityFamily:'resistance', modelType:'multivariable_regression',
      releaseStatus:'restricted', outputScope:'total_bout_net_only',
      population:{minAgeYears:20,maxAgeYears:58},
      requiredInputs:['session.completed','session.activityClassificationComplete','athlete.heightCm','athlete.ageYears','athlete.bodyComposition.DEXA.fatMassKg','athlete.bodyComposition.DEXA.leanMassKg','seven_protocol_exercises','verified_1rm_per_exercise','actual_loads_and_reps','set_and_rest_timing_provenance','Keiser_pneumatic_equipment','protocol_verification'],
      sourceIds:['doi:10.1249/MSS.0000000000001925'],
      validationMetrics:{rSquared:0.773,standardErrorEstimateKcal:28.5,mae:null,rmse:null,bias:null},
      knownLimitations:['Derived from 52 healthy active adults aged 20-58','Keiser pneumatic resistance equipment only in the derivation study','Seven-exercise total-body protocol only','DEXA body composition used','Net kcal only; not a set-level or gross-energy model','No locally collected GrowFit validation dataset'],
      autoSelectable:false
    },
    {
      modelId:'resistance_compendium_2024_adult', modelVersion:'1.1.0',
      activityFamily:'resistance', modelType:'activity_compendium_met',
      releaseStatus:'restricted', outputScope:'activity_bout_gross_and_net',
      population:{minAgeYears:19,maxAgeYears:59},
      requiredInputs:['session.completed','session.activityClassificationComplete','session.estimatedTimingCounts','athlete.weightKg','athlete.ageYears','explicit_compendium_code','complete_work_and_rest_duration'],
      sourceIds:['doi:10.1016/j.jshs.2023.10.010'],
      validationMetrics:{mae:null,rmse:null,bias:null},
      knownLimitations:['Population activity average, not individualized laboratory measurement','Activity description must be explicitly selected and verified','Resistance energy pathways and individual recovery may not be fully represented','No GrowFit-specific validation dataset'],
      autoSelectable:false
    },
    {
      modelId:'resistance_compendium_2024_older_adult', modelVersion:'1.1.0',
      activityFamily:'resistance', modelType:'activity_compendium_met60',
      releaseStatus:'restricted', outputScope:'activity_bout_gross_and_net',
      population:{minAgeYears:60,maxAgeYears:null},
      requiredInputs:['session.completed','session.activityClassificationComplete','session.estimatedTimingCounts','athlete.weightKg','athlete.ageYears','explicit_older_adult_compendium_code','complete_work_and_rest_duration'],
      sourceIds:['doi:10.1016/j.jshs.2023.10.007'],
      validationMetrics:{mae:null,rmse:null,bias:null},
      knownLimitations:['Older Adult Compendium MET60+ uses 2.7 ml/kg/min baseline','Only published older-adult activity codes are supported','Population activity average, not individualized laboratory measurement','No GrowFit-specific validation dataset'],
      autoSelectable:false
    },
    {
      modelId:'bodyweight_dfam_2022_research', modelVersion:'0.1.0',
      activityFamily:'resistance', modelType:'exercise_specific_research',
      releaseStatus:'research_only', outputScope:'not_enabled',
      population:{minAgeYears:21,maxAgeYears:29},
      requiredInputs:['study_specific_exercise','study_specific_protocol','individual_validation'],
      sourceIds:['doi:10.1519/JSC.0000000000003622'],
      validationMetrics:{mae:null,rmse:null,bias:null},
      knownLimitations:['Small sample of 15 young men','Only selected bodyweight movements and slow cadence protocol','Published per-repetition averages are not universal coefficients'],
      autoSelectable:false
    }
    ,{
      modelId:'bodyweight_duration_patterns_research', modelVersion:'0.1.0',
      activityFamily:'resistance', modelType:'exercise_specific_research',
      releaseStatus:'research_only', outputScope:'not_enabled',
      population:{description:'10 healthy young adults'},
      requiredInputs:['study_specific_exercise','study_specific_duration','individual_validation'],
      sourceIds:['doi:10.1519/JSC.0000000000004919'],
      validationMetrics:{mae:null,rmse:null,bias:null},
      knownLimitations:['Seven movements, 30 and 45 second protocols','No general per-set calorie prediction model'],autoSelectable:false
    },{
      modelId:'isometric_plank_research', modelVersion:'0.1.0',
      activityFamily:'resistance', modelType:'exercise_specific_research',
      releaseStatus:'research_only', outputScope:'not_enabled',
      requiredInputs:['study_specific_plank_protocol','individual_validation'],
      sourceIds:['pmid:36593498'], validationMetrics:{mae:null,rmse:null,bias:null},
      knownLimitations:['Plank-specific continuous and intermittent protocols','No universal isometric calorie coefficient'],autoSelectable:false
    },{
      modelId:'plyometric_jump_research', modelVersion:'0.1.0',
      activityFamily:'resistance', modelType:'exercise_specific_research',
      releaseStatus:'research_only', outputScope:'not_enabled',
      requiredInputs:['study_specific_jump_protocol','individual_validation'],
      sourceIds:['pmid:20168259','pmid:30312215'], validationMetrics:{mae:null,rmse:null,bias:null},
      knownLimitations:['Protocol-specific depth or repeated vertical jumps','No transferable per-jump coefficient'],autoSelectable:false
    },{
      modelId:'locomotion_acsm_treadmill_steady_state', modelVersion:'1.0.0',
      activityFamily:'cardio', modelType:'acsm_vo2_equation',
      releaseStatus:'restricted', outputScope:'continuous_treadmill_bout_gross_and_net',
      population:{minAgeYears:18,maxAgeYears:null},
      requiredInputs:['athlete.weightKg','activity.activityMode','activity.surface=treadmill','activity.speed','activity.grade','activity.steadyState','session.completed','session.durationSeconds'],
      sourceIds:['acsm:walking_running_metabolic_equations','doi:10.1136/bmjsem-2021-001106'],
      validationMetrics:{mae:null,rmse:null,bias:null},
      knownLimitations:['Steady-state treadmill estimate only','Walking equation is restricted to 50-100 m/min','Running equation is restricted to speeds above 134 m/min in this implementation','Not a validated outdoor, trail, downhill, interval, or altitude model','Oxygen consumption is estimated, not measured','No GrowFit-specific validation dataset'],
      autoSelectable:false
    },{
      modelId:'locomotion_compendium_2024_adult', modelVersion:'1.0.0',
      activityFamily:'cardio', modelType:'activity_compendium_met',
      releaseStatus:'restricted', outputScope:'active_bout_gross_and_net',
      population:{minAgeYears:19,maxAgeYears:59},
      requiredInputs:['athlete.weightKg','athlete.ageYears','activity.activityMode','activity.compendiumCode','activity.compendiumMatchVerified','session.completed','session.durationSeconds'],
      sourceIds:['doi:10.1016/j.jshs.2023.10.010'],
      validationMetrics:{mae:null,rmse:null,bias:null},
      knownLimitations:['Population activity average, not individualized measurement','Code and description must be explicitly matched and verified','Duration must represent active movement time','No GrowFit-specific validation dataset'],
      autoSelectable:false
    },{
      modelId:'locomotion_compendium_2024_older_adult', modelVersion:'1.0.0',
      activityFamily:'cardio', modelType:'activity_compendium_met60',
      releaseStatus:'restricted', outputScope:'active_bout_gross_and_net',
      population:{minAgeYears:60,maxAgeYears:null},
      requiredInputs:['athlete.weightKg','athlete.ageYears','activity.activityMode','activity.compendiumCode','activity.compendiumMatchVerified','session.completed','session.durationSeconds'],
      sourceIds:['doi:10.1016/j.jshs.2023.10.007'],
      validationMetrics:{mae:null,rmse:null,bias:null},
      knownLimitations:['Older Adult Compendium uses a 2.7 ml/kg/min baseline','Only listed older-adult codes are supported','Population activity average, not individualized measurement','Duration must represent active movement time','No GrowFit-specific validation dataset'],
      autoSelectable:false
    }
    ,{
      modelId:'cycling_acsm_leg_ergometer', modelVersion:'1.0.0',activityFamily:'cardio',modelType:'acsm_vo2_equation',releaseStatus:'restricted',outputScope:'active_bout_gross_and_net',population:{minAgeYears:19,maxAgeYears:59},requiredInputs:['athlete.ageYears','athlete.weightKg','activity.powerWatts','activity.powerSourceType','activity.cadenceRpm','activity.steadyState','session.durationSeconds'],sourceIds:['acsm:leg_cycling_metabolic_equation','doi:10.14814/phy2.12500'],validationMetrics:{mae:null,rmse:null,bias:null},knownLimitations:['Steady-state stationary leg ergometer only; 50-200 W, 50-60 rpm','Population equation; no individual validation'],autoSelectable:false
    },...['adult','older_adult'].map(pop=>({modelId:'cycling_compendium_2024_'+pop,modelVersion:'1.0.0',activityFamily:'cardio',modelType:pop==='adult'?'activity_compendium_met':'activity_compendium_met60',releaseStatus:'restricted',outputScope:'active_bout_gross_and_net',population:{minAgeYears:pop==='adult'?19:60,maxAgeYears:pop==='adult'?59:null},requiredInputs:['athlete.ageYears','athlete.weightKg','activity.compendiumCode','activity.compendiumMatchVerified','activity.cyclingSetting','session.durationSeconds'],sourceIds:[pop==='adult'?'doi:10.1016/j.jshs.2023.10.010':'doi:10.1016/j.jshs.2023.10.007'],validationMetrics:{mae:null,rmse:null,bias:null},knownLimitations:['Selected activity code must match actual activity','Population average, active duration only'],autoSelectable:false})),
    ...['adult','older_adult'].map(pop=>({modelId:'aerobic_compendium_2024_'+pop,modelVersion:'1.0.0',activityFamily:'cardio',modelType:pop==='adult'?'activity_compendium_met':'activity_compendium_met60',releaseStatus:'restricted',outputScope:'active_bout_gross_and_net',population:{minAgeYears:pop==='adult'?19:60,maxAgeYears:pop==='adult'?59:null},requiredInputs:['athlete.ageYears','athlete.weightKg','activity.activityMode','activity.compendiumCode','activity.compendiumMatchVerified','session.durationSeconds'],sourceIds:[pop==='adult'?'doi:10.1016/j.jshs.2023.10.010':'doi:10.1016/j.jshs.2023.10.007'],validationMetrics:{mae:null,rmse:null,bias:null},knownLimitations:['Population average; explicit activity match; active time only','Older-adult reference has no water activity codes','No GrowFit-specific validation dataset'],autoSelectable:false}))
,...['adult','older_adult'].map(pop=>({modelId:'interval_compendium_2024_'+pop,modelVersion:'1.0.0',activityFamily:'interval',modelType:'segment_compendium_met',releaseStatus:'restricted',outputScope:'recorded_interval_bout_excluding_pauses',population:{minAgeYears:pop==='adult'?19:60,maxAgeYears:pop==='adult'?59:null},requiredInputs:['athlete.ageYears','athlete.weightKg','session.durationSeconds','session.segmentCoverageVerified','segments.explicit_verified_codes_and_durations'],sourceIds:[pop==='adult'?'doi:10.1016/j.jshs.2023.10.010':'doi:10.1016/j.jshs.2023.10.007','https://pacompendium.com/inactivity/'],validationMetrics:{mae:null,rmse:null,bias:null},knownLimitations:['Segment MET proxies do not measure anaerobic energy or elevated recovery metabolism','No whole-bout HIIT code applied to individual segments','No local validation'],autoSelectable:false}))
,...['adult','older_adult'].map(pop=>({modelId:'sport_compendium_2024_'+pop,modelVersion:'1.0.0',activityFamily:'sport',modelType:pop==='adult'?'activity_compendium_met':'activity_compendium_met60',releaseStatus:'restricted',outputScope:'participation_bout_gross_and_net',population:{minAgeYears:pop==='adult'?19:60,maxAgeYears:pop==='adult'?59:null},requiredInputs:['athlete.ageYears','athlete.weightKg','activity.activityMode','activity.compendiumCode','activity.compendiumMatchVerified','session.durationSeconds'],sourceIds:[pop==='adult'?'https://pacompendium.com/sports/':'https://pacompendium.com/older-adult-compendium/'],validationMetrics:{mae:null,rmse:null,bias:null},knownLimitations:['Population average; selected sport and play mode must match','Participation time includes ordinary play stoppages, excludes bench time and extended breaks','No GrowFit-specific validation dataset'],autoSelectable:false}))
,...['adult','older_adult'].map(pop=>({modelId:'mixed_compendium_2024_'+pop,modelVersion:'1.0.0',activityFamily:'mixed',modelType:'whole_bout_compendium_met',releaseStatus:'restricted',outputScope:'mixed_block_gross_and_net',population:{minAgeYears:pop==='adult'?19:60,maxAgeYears:pop==='adult'?59:null},requiredInputs:['athlete.ageYears','athlete.weightKg','activity.activityMode','activity.compendiumCode','activity.compendiumMatchVerified','session.durationSeconds','session.blockDurationVerified'],sourceIds:[pop==='adult'?'https://pacompendium.com/conditioning-exercise/':'https://pacompendium.com/older-adult-compendium/'],validationMetrics:{mae:null,rmse:null,bias:null},knownLimitations:['Whole-bout proxy only; WOD format does not determine intensity','Internal recovery included once, not estimated separately','Not validated specifically for CrossFit or GrowFit'],autoSelectable:false}))
  ];
  const ADULT_RESISTANCE_MET = {
    '02020':{met:7.5,description:'Vigorous calisthenics'},
    '02022':{met:3.8,description:'Moderate calisthenics'},
    '02024':{met:2.8,description:'Light calisthenics, including plank and abdominal exercises'},
    '02032':{met:6.0,description:'Body weight exercise circuit training'},
    '02050':{met:6.0,description:'Resistance (weight lifting - free weight, nautilus or universal-type), power lifting or body building, vigorous effort'},
    '02052':{met:5.0,description:'Resistance (weight) training, squats, deadlift, slow or explosive effort'},
    '02054':{met:3.5,description:'Resistance (weight) training, multiple exercises, 8-15 reps at varied resistance'},
    '02055':{met:5.8,description:'Resistance training circuit, reciprocal supersets, peripheral heart action training'},
    '02056':{met:3.0,description:'Body weight resistance exercises, general'},
    '02057':{met:6.5,description:'Body weight resistance exercises, high intensity'}
  };
  const OLDER_RESISTANCE_MET = {
    '0202260':{met:3.5,description:'Moderate calisthenics for older adults'},
    '0205160':{met:3.0,description:'Resistance (weight) training, squats, light effort'},
    '0205360':{met:2.3,description:'Resistance training, general, light effort'},
    '0205460':{met:4.3,description:'Resistance (weight) training, multiple exercises, 8-15 repetitions at varied resistance'}
  };
  // Small, explicit 2024 Compendium subset for walking, running, and hiking.
  // Codes are never inferred from free-text exercise names.
  const ADULT_LOCOMOTION_MET = {
    '17151':{mode:'walking',met:2.3,description:'Walking, less than 2.0 mph, level, very slow'},
    '17152':{mode:'walking',met:2.8,description:'Walking, 2.0 to 2.4 mph, level, slow pace'},
    '17170':{mode:'walking',met:3.0,description:'Walking, 2.5 mph, firm, level surface'},
    '17190':{mode:'walking',met:3.8,description:'Walking, 2.8 to 3.4 mph, level, moderate pace'},
    '17200':{mode:'walking',met:4.8,description:'Walking, 3.5 to 3.9 mph, level, brisk pace'},
    '17220':{mode:'walking',met:5.5,description:'Walking, 4.0 to 4.4 mph, level, very brisk pace'},
    '17230':{mode:'walking',met:7.0,description:'Walking, 4.5 to 4.9 mph, level, very very brisk'},
    '17080':{mode:'hiking',met:6.0,description:'Hiking, cross country'},
    '17081':{mode:'hiking',met:3.8,description:'Hiking slowly through fields and hillsides, no load'},
    '17082':{mode:'hiking',met:5.3,description:'Hiking at a normal pace through fields and hillsides, no load'},
    '17032':{mode:'hiking',met:5.0,description:'Climbing hills, no load, 5 to 20% grade, very slow pace'},
    '17034':{mode:'hiking',met:5.3,description:'Climbing hills, no load, 1 to 5% grade, moderate-to-brisk pace'},
    '17035':{mode:'hiking',met:7.0,description:'Climbing hills, no load, 6 to 10% grade, moderate-to-brisk pace'},
    '17010':{mode:'hiking',met:7.0,description:'Backpacking'},
    '17012':{mode:'hiking',met:7.8,description:'Backpacking, hiking with a daypack'},
    '12020':{mode:'running',met:7.5,description:'Jogging, general, self-selected pace'},
    '12028':{mode:'running',met:6.5,description:'Running, 4.0 to 4.2 mph'},
    '12029':{mode:'running',met:7.8,description:'Running, 4.3 to 4.8 mph'},
    '12030':{mode:'running',met:8.5,description:'Running, 5.0 to 5.2 mph'},
    '12045':{mode:'running',met:9.0,description:'Running, 5.5 to 5.8 mph'},
    '12050':{mode:'running',met:9.3,description:'Running, 6.0 to 6.3 mph'},
    '12060':{mode:'running',met:10.5,description:'Running, 6.7 mph'},
    '12070':{mode:'running',met:11.0,description:'Running, 7.0 mph'}
  };
  const OLDER_LOCOMOTION_MET = {
    '1715160':{mode:'walking',met:3.0,description:'Walking, less than 1.0 mph, level, very slow'},
    '1715260':{mode:'walking',met:4.0,description:'Walking, 1.0 to 1.9 mph, level, slow pace'},
    '1715360':{mode:'walking',met:3.8,description:'Walking, 2.0 mph, level, slow pace'},
    '1717060':{mode:'walking',met:4.5,description:'Walking, 2.2 to 2.7 mph, level'},
    '1719060':{mode:'walking',met:5.3,description:'Walking, 2.8 to 3.2 mph, level, moderate pace'},
    '1720060':{mode:'walking',met:6.0,description:'Walking, 3.3 to 3.7 mph, level, brisk pace'},
    '1722060':{mode:'walking',met:7.3,description:'Walking, 4.0 to 4.2 mph, level, very brisk'},
    '1723060':{mode:'walking',met:9.0,description:'Walking, 4.5 mph, level, very very brisk'},
    '1726260':{mode:'walking',met:4.0,description:'Walking, leisurely, self-selected pace'},
    '1202860':{mode:'running',met:8.5,description:'Running, 3.6 mph'},
    '1207060':{mode:'running',met:15.8,description:'Running, 7 mph'}
  };
  const LYTLE_EXERCISE_ORDER = ['leg_press','chest_press','leg_curl','lat_pulldown','leg_extension','triceps_pushdown','biceps_curl'];
  const isPositive = v => typeof numeric(v)==='number' && Number.isFinite(numeric(v)) && numeric(v)>0;
  const round1 = v => Math.round(v*10)/10;
  function modelFailure(status, modelId, missingInputs, warnings, reasons) {
    return {
      status, modelId:modelId || null, modelVersion:null,
      grossKcal:null, netKcal:null, range:null, confidence:'low',
      dataQuality:missingInputs && missingInputs.length ? 'insufficient' : 'partial',
      method:null, components:{epocKcal:null},
      assumptions:[], missingInputs:Array.from(new Set(missingInputs || [])),
      warnings:Array.from(new Set(warnings || [])),
      rejectionReasons:Array.from(new Set(reasons || []))
    };
  }
  function getModelRegistry() { return clone(MODEL_REGISTRY); }
  function getModel(modelId) {
    const found=MODEL_REGISTRY.find(x=>x.modelId===modelId);
    return found ? clone(found) : null;
  }
  function equipmentIsKeiser(value) {
    if (Array.isArray(value)) return value.includes('keiser_pneumatic');
    return cleanText(value)==='keiser_pneumatic';
  }
  // This is an eligibility guard, not a calorie model or a name-based classifier.
  function resistanceModes(input) {
    const d=obj(input)?input:{}, session=obj(d.session)?d.session:{};
    const modes=new Set();
    const rows=[d.activity].concat(Array.isArray(d.activities)?d.activities:[],
      Array.isArray(d.segments)?d.segments:(Array.isArray(session.segments)?session.segments:[]));
    rows.forEach(row=>{
      if (!obj(row)) return;
      const mode=cleanText(row.activityMode), kind=cleanText(row.legacyKind || row.kind || row.k);
      const system=cleanText(row.legacySystemId || row.sys);
      if (mode) modes.add(mode);
      if (system && SYSTEM_MODES[system]) modes.add(SYSTEM_MODES[system]);
      if (kind==='plyo') modes.add('plyometric');
      if (kind==='bw') modes.add('bodyweight_resistance');
    });
    return modes;
  }
  function specialResistanceReasons(input, code, lytle) {
    const modes=resistanceModes(input), reasons=[];
    if (modes.has('plyometric')) reasons.push('plyometric_protocol_research_only');
    if (modes.has('isometric') && (lytle || code!=='02024')) reasons.push('isometric_requires_verified_light_calisthenics_code_02024');
    const bodyweight=['bodyweight_resistance','bodyweight_superset','bodyweight_circuit','bodyweight_pyramid'].some(m=>modes.has(m));
    if (bodyweight && (lytle || !['02020','02022','02024','02032','02056','02057','0202260'].includes(code))) reasons.push('bodyweight_activity_code_mismatch');
    return reasons;
  }
  function assessLytleEligibility(input) {
    const d=obj(input)?input:{}, athlete=obj(d.athlete)?d.athlete:{}, body=obj(athlete.bodyComposition)?athlete.bodyComposition:{};
    const activity=obj(d.activity)?d.activity:{}, session=obj(d.session)?d.session:{};
    const activities=Array.isArray(d.activities)?d.activities:[];
    const missing=[], reasons=specialResistanceReasons(d,null,true), warnings=[];
    if (session.energyTrackingEnabled!==true) reasons.push('energy_tracking_not_enabled');
    if (session.completed!==true) reasons.push('session_not_completed');
    if (session.status && !['completed','legacy_uninstrumented'].includes(session.status)) reasons.push('session_status_not_completed');
    if (session.activityClassificationComplete!==true) reasons.push('activity_family_classification_unresolved');
    if ((session.plannedOrActual || activity.plannedOrActual)!=='actual') reasons.push('session_is_not_actual');
    if (cleanText(activity.activityFamily)!=='resistance') reasons.push('activity_family_not_resistance');
    if (numeric(athlete.ageYears)==null) missing.push('athlete.ageYears');
    else if (numeric(athlete.ageYears)<20 || numeric(athlete.ageYears)>58) reasons.push('age_outside_lytle_population_20_58');
    if (!isPositive(athlete.heightCm)) missing.push('athlete.heightCm');
    if (!isPositive(athlete.weightKg)) missing.push('athlete.weightKg');
    const method=cleanText(body.method || body.measurementMethod);
    if (method!=='DEXA') reasons.push('body_composition_must_be_dexa');
    if (body.measurementScope!=='whole_body') reasons.push('body_composition_must_be_whole_body');
    if (body.sourceType!=='measured') reasons.push('body_composition_must_have_measured_provenance');
    if (!isPositive(body.fatMassKg)) missing.push('athlete.bodyComposition.fatMassKg');
    if (!isPositive(body.leanMassKg)) missing.push('athlete.bodyComposition.leanMassKg');
    if (!cleanText(body.measuredAt)) missing.push('athlete.bodyComposition.measuredAt');
    if (isPositive(body.fatMassKg) && isPositive(body.leanMassKg) && isPositive(athlete.weightKg) && numeric(body.fatMassKg)+numeric(body.leanMassKg)>numeric(athlete.weightKg)) reasons.push('dexa_fat_plus_lean_mass_exceeds_body_weight');
    if (!equipmentIsKeiser(activity.equipment)) reasons.push('equipment_outside_lytle_keiser_protocol');
    if (activity.protocolId!=='lytle_2019_total_body' || activity.protocolVerified!==true) reasons.push('lytle_protocol_not_explicitly_verified');
    if (activity.protocolTimingVerified!==true) reasons.push('lytle_two_minute_set_start_timing_not_verified');
    if (!cleanText(activity.protocolVerifiedBy)) missing.push('activity.protocolVerifiedBy');
    if (activities.length!==7) reasons.push('lytle_requires_exactly_seven_exercises');
    let totalVolumeKg=0, totalSets=0, allTimingPresent=true;
    if (activities.length===7) {
      const codes=activities.map(x=>cleanText(x && x.exerciseCode));
      if (codes.some((x,i)=>x!==LYTLE_EXERCISE_ORDER[i])) reasons.push('lytle_exercise_order_or_mapping_mismatch');
      activities.forEach((exercise, exIndex)=>{
        const ex=obj(exercise)?exercise:{}, sets=Array.isArray(ex.sets)?ex.sets:[];
        const warmups=sets.filter(s=>s && s.role==='warmup');
        const working=sets.filter(s=>s && s.role==='working');
        if (warmups.length!==1) reasons.push('exercise_requires_one_warmup_set:'+LYTLE_EXERCISE_ORDER[exIndex]);
        if (working.length<2 || working.length>3) reasons.push('exercise_requires_two_or_three_working_sets:'+LYTLE_EXERCISE_ORDER[exIndex]);
        if (sets.length!==warmups.length+working.length) reasons.push('unsupported_set_role:'+LYTLE_EXERCISE_ORDER[exIndex]);
        sets.forEach((set,setIndex)=>{
          const s=obj(set)?set:{}, path='activities['+exIndex+'].sets['+setIndex+']';
          const load=numeric(s.externalLoadKg), reps=numeric(s.repetitions), oneRm=numeric(ex.oneRmKg);
          if (s.completed!==true) reasons.push('all_lytle_sets_must_be_completed:'+path);
          if (!isPositive(load)) missing.push(path+'.externalLoadKg');
          if (!Number.isInteger(reps) || reps<=0) missing.push(path+'.repetitions');
          if (!isPositive(oneRm)) missing.push('activities['+exIndex+'].oneRmKg');
          if (ex.oneRmVerified!==true) reasons.push('one_rm_must_be_explicitly_verified:activities['+exIndex+']');
          if (!['measured','user_reported'].includes(ex.oneRmSourceType)) reasons.push('one_rm_must_have_measured_or_verified_user_reported_provenance:activities['+exIndex+']');
          if (!['measured','user_reported'].includes(s.sourceType)) reasons.push('set_load_must_be_actual_or_user_reported:'+path);
          if (!['measured','user_reported','estimated'].includes(s.durationSourceType)) reasons.push('set_duration_must_have_reported_or_measured_provenance:'+path);
          if (s.role==='warmup') {
            if (isPositive(oneRm) && isPositive(load) && Math.abs((load/oneRm*100)-60)>1) reasons.push('warmup_load_must_be_60_percent_1rm:'+path);
            if (Number.isInteger(reps) && (reps<1 || reps>12)) reasons.push('warmup_reps_outside_protocol:'+path);
          } else if (s.role==='working') {
            if (isPositive(oneRm) && isPositive(load) && Math.abs((load/oneRm*100)-70)>1) reasons.push('working_load_must_be_70_percent_1rm:'+path);
            if (!Number.isInteger(reps) || reps<8 || reps>12) reasons.push('working_reps_outside_8_12_protocol:'+path);
          }
          if (isPositive(load) && Number.isInteger(reps) && reps>0) {
            totalVolumeKg += load*reps;
            totalSets++;
          }
          if (!isPositive(s.durationSeconds) || numeric(s.durationSeconds)>86400) allTimingPresent=false;
          const finalProtocolSet = exIndex===6 && setIndex===sets.length-1;
          if (!finalProtocolSet) {
            if (!isPositive(s.restAfterSeconds) || numeric(s.restAfterSeconds)>86400) allTimingPresent=false;
            if (!['measured','user_reported','estimated'].includes(s.restSourceType)) reasons.push('rest_duration_must_have_reported_or_measured_provenance:'+path);
            if (s.restRecoveryType !== 'passive_rest') reasons.push('lytle_requires_passive_between_set_recovery:'+path);
          }
        });
      });
    }
    if (!allTimingPresent) reasons.push('lytle_requires_set_duration_and_between_set_rest_for_protocol_review');
    const ranges=[
      ['heightCm',numeric(athlete.heightCm),154.9,193.0],
      ['weightKg',numeric(athlete.weightKg),54.5,130.6],
      ['fatMassKg',numeric(body.fatMassKg),6.0,53.5],
      ['leanMassKg',numeric(body.leanMassKg),32.1,78.2]
    ];
    ranges.forEach(([name,value,min,max])=>{
      if (value!=null && (value<min || value>max)) reasons.push('outside_observed_lytle_sample_range:'+name);
    });
    return {
      eligible:missing.length===0 && reasons.length===0,
      missingInputs:Array.from(new Set(missing)), rejectionReasons:Array.from(new Set(reasons)),
      warnings, totalVolumeKg, totalSets
    };
  }
  function estimateLytle2019(input, eligibility) {
    const d=obj(input)?input:{}, athlete=d.athlete||{}, body=athlete.bodyComposition||{};
    const check=eligibility || assessLytleEligibility(d);
    if (!check.eligible) return modelFailure('insufficient_data','resistance_lytle_2019_total_bout',check.missingInputs,check.warnings,check.rejectionReasons);
    const net=0.874*numeric(athlete.heightCm)
      -0.596*numeric(athlete.ageYears)
      -1.016*numeric(body.fatMassKg)
      +1.638*numeric(body.leanMassKg)
      +2.461*(check.totalVolumeKg*1e-3)
      -110.742;
    if (!Number.isFinite(net) || net<=0) return modelFailure('invalid_input','resistance_lytle_2019_total_bout',[],['lytle_regression_returned_non_positive_or_invalid_value'],['model_output_outside_plausible_domain']);
    return {
      status:'estimated', modelId:'resistance_lytle_2019_total_bout', modelVersion:'1.1.0',
      grossKcal:null, netKcal:round1(net), range:null, confidence:'low', dataQuality:'partial',
      method:'multivariable_regression_total_resistance_bout',
      estimateScope:'total_resistance_bout_net_only',
      components:{resistanceBout:{netKcal:round1(net),totalVolumeKg:round1(check.totalVolumeKg),setCount:check.totalSets},epocKcal:null},
      modelMetrics:{rSquared:0.773,standardErrorEstimateKcal:28.5,standardErrorType:'SEE'},
      assumptions:['Total exercise volume is calculated as the sum of completed sets × repetitions × external load in kg, including the recorded protocol warm-up sets.','The reported SEE is not a 95% prediction interval and is not converted into a confidence range.','No EPOC is added.'],
      missingInputs:[],
      warnings:['restricted_to_lytle_2019_protocol','derived_using_keiser_pneumatic_equipment','not_independently_validated_on_growfit_users','net_only_not_per_set','protocol_match_is_explicitly_attested']
    };
  }
  function compendiumMetRecord(ageYears, code) {
    if (ageYears>=19 && ageYears<=59) {
      const record=ADULT_RESISTANCE_MET[String(code)];
      return record ? Object.assign({modelId:'resistance_compendium_2024_adult',modelVersion:'1.1.0',population:'adult_19_59',baselineMlKgMin:3.5,sourceId:'doi:10.1016/j.jshs.2023.10.010'},record) : null;
    }
    if (ageYears>=60) {
      const record=OLDER_RESISTANCE_MET[String(code)];
      return record ? Object.assign({modelId:'resistance_compendium_2024_older_adult',modelVersion:'1.1.0',population:'older_adult_60_plus',baselineMlKgMin:2.7,sourceId:'doi:10.1016/j.jshs.2023.10.007'},record) : null;
    }
    return null;
  }
  function estimateCompendiumResistance(input) {
    const d=obj(input)?input:{}, athlete=obj(d.athlete)?d.athlete:{}, activity=obj(d.activity)?d.activity:{}, session=obj(d.session)?d.session:{};
    const code=cleanText(activity.compendiumCode), missing=[], warnings=[], reasons=specialResistanceReasons(d,code,false);
    if (session.energyTrackingEnabled!==true) reasons.push('energy_tracking_not_enabled');
    if (session.completed!==true) reasons.push('session_not_completed');
    if (session.status && !['completed','legacy_uninstrumented'].includes(session.status)) reasons.push('session_status_not_completed');
    if (session.activityClassificationComplete!==true) reasons.push('activity_family_classification_unresolved');
    if ((session.plannedOrActual || activity.plannedOrActual)!=='actual') reasons.push('session_is_not_actual');
    if (cleanText(activity.activityFamily)!=='resistance') reasons.push('activity_family_not_resistance');
    const age=numeric(athlete.ageYears), weight=numeric(athlete.weightKg);
    if (age==null) missing.push('athlete.ageYears');
    else if (typeof age!=='number' || !Number.isFinite(age) || age<=0 || age>120) reasons.push('invalid_age_for_compendium_population');
    if (!isPositive(weight)) missing.push('athlete.weightKg');
    if (!code) missing.push('activity.compendiumCode');
    if (!['coach_selected','athlete_selected','verified_import'].includes(activity.compendiumCodeSource)) reasons.push('compendium_code_must_be_explicitly_selected');
    if (activity.compendiumMatchVerified!==true) reasons.push('compendium_activity_match_not_verified');
    if (age!=null && age<19) reasons.push('no_adult_compendium_model_for_under_19');
    const ageValid=typeof age==='number' && Number.isFinite(age) && age>0 && age<=120;
    const record=ageValid && code ? compendiumMetRecord(age,code) : null;
    if (ageValid && code && !record) reasons.push(age>=60 ? 'code_not_available_in_older_adult_compendium' : 'code_not_available_in_adult_compendium');
    const segments=Array.isArray(d.segments)?d.segments:(Array.isArray(session.segments)?session.segments:[]);
    const coverage=cleanText(session.estimatedTimingCoverage || session.timingCoverage || d.timingCoverage);
    if (coverage!=='complete') {
      missing.push('session.complete_work_and_between_set_rest_timing');
      warnings.push('compendium_model_requires_complete_activity_bout_duration');
    }
    const timingCounts=obj(session.estimatedTimingCounts)?session.estimatedTimingCounts:null;
    if (!timingCounts) {
      missing.push('session.estimatedTimingCounts');
    } else {
      const expectedWork=numeric(timingCounts.expectedWork), timedWork=numeric(timingCounts.timedWork);
      const expectedRest=numeric(timingCounts.expectedRest), timedRest=numeric(timingCounts.timedRest);
      if (![expectedWork,timedWork,expectedRest,timedRest].every(v=>typeof v==='number' && Number.isFinite(v) && v>=0)) {
        reasons.push('invalid_timing_coverage_counts');
      } else if (expectedWork<=0 || timedWork!==expectedWork || timedRest!==expectedRest) {
        missing.push('session.complete_work_and_between_set_rest_timing');
      }
    }
    let workSeconds=0, restSeconds=0, invalidSegments=0, workCount=0;
    let warmupCooldownCount=0, passiveRestSegmentCount=0;
    const seenWorkSlots=new Set(), seenRestSlots=new Set(), seenSegmentIds=new Set();
    segments.forEach((seg,index)=>{
      const s=obj(seg)?seg:{}, type=cleanText(s.segmentType), duration=numeric(s.durationSeconds);
      if (type==='pause') return;
      if (s.status && ['active','interrupted','voided','missing_duration','needs_review'].includes(s.status)) {
        reasons.push('segment_status_not_eligible:'+index);
      }
      if (s.activityFamily && s.activityFamily!=='resistance') reasons.push('segment_activity_family_mismatch:'+index);
      if (s.segmentId) {
        if (seenSegmentIds.has(String(s.segmentId))) reasons.push('duplicate_segment_id:'+index);
        seenSegmentIds.add(String(s.segmentId));
      }
      if (type==='work' && s.planExerciseInstanceId!=null && s.slotIndex!=null) {
        const key=String(s.planExerciseInstanceId)+':'+String(s.slotIndex);
        if (seenWorkSlots.has(key)) reasons.push('duplicate_work_segment_for_set:'+index);
        seenWorkSlots.add(key);
      }
      if (type==='passive_rest' && s.planExerciseInstanceId!=null && s.afterSlotIndex!=null) {
        const key=String(s.planExerciseInstanceId)+':'+String(s.afterSlotIndex)+':'+String(s.toPlanExerciseInstanceId||'');
        if (seenRestSlots.has(key)) reasons.push('duplicate_rest_segment_for_interval:'+index);
        seenRestSlots.add(key);
      }
      if (type==='warmup' || type==='cooldown') {
        warmupCooldownCount++;
        if (!isPositive(duration) || duration>86400) {
          invalidSegments++;
          missing.push('segments['+index+'].durationSeconds');
        } else if (!['measured','user_reported','estimated'].includes(s.sourceType)) {
          reasons.push('segment_duration_must_be_measured_or_user_estimated:'+index);
        }
        warnings.push('warmup_or_cooldown_excluded_from_selected_resistance_compendium_bout');
        return;
      }
      if (type==='active_recovery' || type==='mixed_activity') {
        reasons.push('selected_resistance_compendium_code_does_not_cover_active_or_mixed_recovery');
        return;
      }
      if (type!=='work' && type!=='passive_rest') {
        reasons.push('unsupported_segment_type_for_resistance_compendium:'+index);
        return;
      }
      if (!isPositive(duration) || duration>86400) {
        invalidSegments++;
        missing.push('segments['+index+'].durationSeconds');
        return;
      }
      if (!['measured','user_reported','estimated'].includes(s.sourceType)) {
        reasons.push('segment_duration_must_be_measured_or_user_estimated:'+index);
        return;
      }
      if (type==='work') { workSeconds+=duration; workCount++; }
      if (type==='passive_rest') { restSeconds+=duration; passiveRestSegmentCount++; }
    });
    if (timingCounts) {
      const timedWorkCount=numeric(timingCounts.timedWork);
      const timedRestCount=numeric(timingCounts.timedRest);
      if (workCount + warmupCooldownCount !== timedWorkCount) missing.push('session.timed_activity_segment_count_mismatch');
      const activityRows=Array.isArray(d.activities)?d.activities:[];
      let positiveRestRows=0, zeroRestRows=0, invalidRestRows=0;
      activityRows.forEach(exercise=>{
        (Array.isArray(exercise && exercise.sets)?exercise.sets:[]).forEach(set=>{
          if (!set || set.completed!==true || set.restAfterSeconds==null) return;
          const rest=numeric(set.restAfterSeconds);
          if (typeof rest!=='number' || !Number.isFinite(rest) || rest<0 || rest>86400) { invalidRestRows++; return; }
          if (rest===0) zeroRestRows++;
          else {
            positiveRestRows++;
            if (!['measured','user_reported','estimated'].includes(set.restSourceType)) invalidRestRows++;
          }
        });
      });
      const restEvidenceAvailable=activityRows.length>0;
      const observedRestCount=restEvidenceAvailable ? positiveRestRows+zeroRestRows : passiveRestSegmentCount;
      if (restEvidenceAvailable && positiveRestRows!==passiveRestSegmentCount) reasons.push('rest_segment_and_activity_record_count_mismatch');
      if (invalidRestRows) reasons.push('invalid_or_untrusted_rest_interval_record');
      if (observedRestCount!==timedRestCount) missing.push('session.timed_rest_interval_count_mismatch');
    }
    if (!workCount) missing.push('segments.work');
    if (invalidSegments) warnings.push('one_or_more_segment_durations_invalid_or_missing');
    if (missing.length || reasons.length) return modelFailure(
      reasons.length && !missing.length ? 'unsupported_activity' : 'insufficient_data',
      record ? record.modelId : (ageValid ? (age>=60?'resistance_compendium_2024_older_adult':'resistance_compendium_2024_adult') : null),
      missing,warnings,reasons
    );
    if (!record) return modelFailure('unsupported_activity',null,[],warnings,['no_compendium_record_for_age_and_code']);
    const durationSeconds=workSeconds+restSeconds;
    if (!isPositive(durationSeconds)) return modelFailure('insufficient_data',record.modelId,['session.resistance_bout_duration'],warnings,[]);
    const minutes=durationSeconds/60, baseline=record.baselineMlKgMin;
    const gross=record.met*baseline*weight/200*minutes;
    const net=(record.met-1)*baseline*weight/200*minutes;
    return {
      status:'estimated',modelId:record.modelId,modelVersion:record.modelVersion,
      grossKcal:round1(gross),netKcal:round1(net),range:null,confidence:'low',dataQuality:'partial',
      method:'compendium_resistance_met_activity_average',
      estimateScope:'recorded_resistance_bout_including_between_set_passive_rest',
      compendium:{code,met:record.met,description:record.description,population:record.population,baselineMlKgMin:baseline},
      components:{resistanceBout:{durationSeconds:round1(durationSeconds),activeWorkSeconds:round1(workSeconds),passiveRestSeconds:round1(restSeconds),grossKcal:round1(gross),netKcal:round1(net)},epocKcal:null},
      assumptions:['The selected Compendium activity description has been explicitly selected and verified by a coach, athlete, or trusted import.','The duration supplied is the recorded resistance activity bout, including available between-set passive recovery; the Compendium MET is applied to this whole bout as a population activity average.','Warm-up, cool-down, pauses, active recovery, and mixed-activity blocks are not included.','No EPOC or additional anaerobic correction is added.'],
      missingInputs:[],
      warnings:Array.from(new Set(warnings.concat(['population_average_not_individual_measurement','resistance_anaerobic_and_recovery_cost_not_fully_individualized','no_growfit_specific_validation_dataset','no_prediction_interval_available'])))
    };
  }
  function estimateResistance(input) {
    const d=obj(input)?input:{}, activity=obj(d.activity)?d.activity:{};
    if (cleanText(activity.activityFamily)!=='resistance') {
      return modelFailure('unsupported_activity',null,[],[],['activity_family_not_resistance']);
    }
    const lytleCheck=assessLytleEligibility(d);
    if (lytleCheck.eligible) return estimateLytle2019(d,lytleCheck);
    const metCode=cleanText(activity.compendiumCode);
    if (metCode) {
      const met=estimateCompendiumResistance(d);
      if (met.status==='estimated') {
        met.fallbackFrom={modelId:'resistance_lytle_2019_total_bout',reasons:lytleCheck.rejectionReasons,missingInputs:lytleCheck.missingInputs};
        return met;
      }
      if (met.status==='insufficient_data' || met.status==='unsupported_activity') {
        met.fallbackFrom={modelId:'resistance_lytle_2019_total_bout',reasons:lytleCheck.rejectionReasons,missingInputs:lytleCheck.missingInputs};
        return met;
      }
    }
    const status=lytleCheck.rejectionReasons.length && !lytleCheck.missingInputs.length ? 'unsupported_activity' : 'insufficient_data';
    return Object.assign(modelFailure(status,'resistance_lytle_2019_total_bout',lytleCheck.missingInputs,lytleCheck.warnings,lytleCheck.rejectionReasons),{
      fallbackAvailable:false,
      nextRequiredInputs:lytleCheck.missingInputs,
      modelSelection:'no_eligible_restricted_model'
    });
  }

  function validDurationSource(source) {
    return ['measured','user_reported','estimated','derived'].includes(cleanText(source));
  }
  function locomotionFailure(status, modelId, missing, reasons, warnings) {
    return modelFailure(status,modelId,missing,warnings,reasons);
  }
  function estimateAcsmTreadmill(input) {
    const d=obj(input)?input:{}, athlete=obj(d.athlete)?d.athlete:{}, activity=obj(d.activity)?d.activity:{}, session=obj(d.session)?d.session:{};
    const missing=[], reasons=[], warnings=[];
    const modelId='locomotion_acsm_treadmill_steady_state';
    if (cleanText(activity.activityFamily)!=='cardio') reasons.push('activity_family_not_cardio');
    if (cleanText(activity.surface)!=='treadmill') reasons.push('acsm_equation_requires_treadmill');
    const mode=cleanText(activity.activityMode);
    if (!['walking','running'].includes(mode)) reasons.push('acsm_supports_walking_or_running_only');
    if (activity.steadyState!==true) reasons.push('acsm_requires_steady_state_bout');
    if (session.energyTrackingEnabled!==true) missing.push('session.energyTrackingEnabled');
    if (session.completed!==true || cleanText(session.plannedOrActual)!=='actual') reasons.push('session_must_be_completed_actual');
    const age=numeric(athlete.ageYears), weight=numeric(athlete.weightKg);
    if (!isPositive(weight)) missing.push('athlete.valid_weightKg');
    if (!Number.isFinite(age) || age<18) missing.push('athlete.valid_ageYears');
    const speedSource=cleanText(activity.speedSourceType);
    const gradeSource=cleanText(activity.gradeSourceType);
    if (!validDurationSource(speedSource)) missing.push('activity.speedSourceType');
    if (!validDurationSource(gradeSource)) missing.push('activity.gradeSourceType');
    let speedMPerMin=numeric(activity.speedMPerMin);
    if (speedMPerMin==null && isPositive(activity.speedKph)) speedMPerMin=numeric(activity.speedKph)*1000/60;
    const gradeFraction=numeric(activity.gradeFraction!=null?activity.gradeFraction:(activity.gradePercent!=null?numeric(activity.gradePercent)/100:null));
    if (!isPositive(speedMPerMin)) missing.push('activity.speedMPerMin');
    if (typeof gradeFraction!=='number' || !Number.isFinite(gradeFraction) || gradeFraction<0 || gradeFraction>0.15) missing.push('activity.gradeFraction_between_0_and_0.15');
    const duration=numeric(session.durationSeconds);
    if (!isPositive(duration) || duration>86400) missing.push('session.durationSeconds');
    if (!validDurationSource(session.durationSourceType)) missing.push('session.durationSourceType');
    const paused=numeric(session.pausedDurationSeconds);
    if (paused!=null && paused>0) reasons.push('acsm_treadmill_requires_continuous_active_duration_without_pauses');
    if (mode==='walking' && typeof speedMPerMin==='number' && (speedMPerMin<50 || speedMPerMin>100)) {
      reasons.push('walking_speed_outside_acsm_range_50_to_100_m_per_min');
    }
    if (mode==='running' && typeof speedMPerMin==='number' && speedMPerMin<=134) {
      reasons.push('running_speed_below_acsm_range_above_134_m_per_min');
    }
    if (missing.length || reasons.length) return locomotionFailure(
      reasons.length && !missing.length?'unsupported_activity':'insufficient_data',modelId,missing,reasons,warnings
    );
    const grade=gradeFraction;
    const vo2=mode==='walking'
      ? (0.1*speedMPerMin)+(1.8*speedMPerMin*grade)+3.5
      : (0.2*speedMPerMin)+(0.9*speedMPerMin*grade)+3.5;
    const minutes=duration/60;
    const gross=vo2*weight*minutes*5/1000;
    const net=Math.max(0,vo2-3.5)*weight*minutes*5/1000;
    const met=vo2/3.5;
    return {
      status:'estimated',modelId,modelVersion:'1.0.0',
      grossKcal:round1(gross),netKcal:round1(net),range:null,confidence:'low',dataQuality:'partial',
      method:mode==='walking'?'acsm_walking_treadmill_vo2':'acsm_running_treadmill_vo2',
      estimateScope:'continuous_active_treadmill_bout',
      physiology:{vo2MlKgMin:round1(vo2),met:round1(met),speedMPerMin:round1(speedMPerMin),gradeFraction:grade,baselineMlKgMin:3.5},
      components:{activeBout:{durationSeconds:duration,minutes:round1(minutes),grossKcal:round1(gross),netKcal:round1(net)},epocKcal:null},
      assumptions:['ACSM steady-state treadmill equation is applied only within the implemented speed range.','Grade is entered as a fraction; for example 5% is 0.05.','Duration represents continuous active treadmill time and excludes pauses.','Energy conversion uses the conventional approximation of 5 kcal per liter of oxygen.','No EPOC is added.'],
      missingInputs:[],warnings:['oxygen_consumption_is_estimated_not_measured','acsm_equation_is_not_an_outdoor_or_trail_model','no_growfit_specific_validation_dataset','no_prediction_interval_available']
    };
  }
  function estimateCompendiumLocomotion(input) {
    const d=obj(input)?input:{}, athlete=obj(d.athlete)?d.athlete:{}, activity=obj(d.activity)?d.activity:{}, session=obj(d.session)?d.session:{};
    const missing=[], reasons=[], warnings=[];
    const age=numeric(athlete.ageYears), weight=numeric(athlete.weightKg), code=cleanText(activity.compendiumCode), mode=cleanText(activity.activityMode);
    const modelId=Number.isFinite(age)&&age>=60?'locomotion_compendium_2024_older_adult':'locomotion_compendium_2024_adult';
    if (cleanText(activity.activityFamily)!=='cardio') reasons.push('activity_family_not_cardio');
    if (!['walking','running','hiking'].includes(mode)) reasons.push('unsupported_locomotion_mode');
    if (!Number.isFinite(age) || age<19) missing.push('athlete.valid_ageYears');
    if (!isPositive(weight)) missing.push('athlete.valid_weightKg');
    if (!code) missing.push('activity.compendiumCode');
    if (!['coach_selected','athlete_selected','verified_import'].includes(cleanText(activity.compendiumCodeSource)) || activity.compendiumMatchVerified!==true) {
      reasons.push('compendium_activity_match_not_verified');
    }
    if (session.energyTrackingEnabled!==true) missing.push('session.energyTrackingEnabled');
    if (session.completed!==true || cleanText(session.plannedOrActual)!=='actual') reasons.push('session_must_be_completed_actual');
    const duration=numeric(session.durationSeconds);
    if (!isPositive(duration) || duration>86400) missing.push('session.durationSeconds');
    if (!validDurationSource(session.durationSourceType)) missing.push('session.durationSourceType');
    const paused=numeric(session.pausedDurationSeconds);
    if (paused!=null && paused>0) reasons.push('compendium_duration_must_exclude_pauses');
    if (missing.length || reasons.length) return locomotionFailure(
      reasons.length && !missing.length?'unsupported_activity':'insufficient_data',modelId,missing,reasons,warnings
    );
    const older=age>=60, table=older?OLDER_LOCOMOTION_MET:ADULT_LOCOMOTION_MET, record=table[code];
    if (!record) return locomotionFailure('unsupported_activity',modelId,[],['no_compendium_locomotion_record_for_age_and_code'],warnings);
    if (record.mode!==mode) return locomotionFailure('unsupported_activity',modelId,[],['compendium_code_does_not_match_activity_mode'],warnings);
    const baseline=older?2.7:3.5, minutes=duration/60;
    const gross=record.met*baseline*weight/200*minutes;
    const net=Math.max(0,record.met-1)*baseline*weight/200*minutes;
    return {
      status:'estimated',modelId,modelVersion:'1.0.0',grossKcal:round1(gross),netKcal:round1(net),
      range:null,confidence:'low',dataQuality:'partial',method:'compendium_2024_locomotion_met',
      estimateScope:'active_locomotion_bout_only',
      compendium:{code,met:record.met,description:record.description,population:older?'older_adult_60_plus':'adult_19_to_59',baselineMlKgMin:baseline},
      components:{activeBout:{durationSeconds:duration,minutes:round1(minutes),grossKcal:round1(gross),netKcal:round1(net)},epocKcal:null},
      assumptions:['The selected 2024 Compendium activity code is explicitly selected and verified.','Duration represents active movement time and excludes pauses or stops.','Standard MET is a population activity average, not an individual laboratory measurement.','No additional grade, load, altitude, or EPOC correction is applied.'],
      missingInputs:[],warnings:['population_average_not_individual_measurement','duration_must_represent_active_movement_only','no_growfit_specific_validation_dataset','no_prediction_interval_available']
    };
  }
  function estimateWalkingRunning(input) {
    const activity=obj(input && input.activity)?input.activity:{};
    const method=cleanText(activity.method);
    if (method==='acsm_treadmill') return estimateAcsmTreadmill(input);
    if (method==='compendium_2024' || cleanText(activity.compendiumCode)) return estimateCompendiumLocomotion(input);
    return locomotionFailure('unsupported_activity',null,[],['explicit_locomotion_method_required'],[]);
  }

  // Explicit source-matched subset, not a speed-to-calorie or resistance-level conversion.
  const CYCLING_ADULT_MET = {
    '01009':[8.5,'outdoor','Mountain biking, general'],
    '01010':[4,'outdoor','Leisure cycling below 10 mph'],
    '01014':[7,'outdoor','Cycling, general'],
    '01015':[4.3,'outdoor','Self-selected easy pace'],
    '01016':[7,'outdoor','Self-selected moderate pace'],
    '01017':[9,'outdoor','Self-selected vigorous pace'],
    '01020':[6.8,'outdoor','Leisure cycling, 10-11.9 mph'],
    '01030':[8,'outdoor','Leisure cycling, 12-13.9 mph'],
    '01040':[10,'outdoor','Cycling, 14-15.9 mph, fast'],
    '01200':[6.8,'stationary','Stationary cycling, general'],
    '01214':[4,'stationary','Stationary cycling, 50 W'],
    '01220':[6,'stationary','Stationary cycling, 90-100 W'],
    '01228':[8,'stationary','Stationary cycling, 126-150 W'],
    '01232':[10.3,'stationary','Stationary cycling, 151-199 W']
  };
  const CYCLING_OLDER_MET = {
    '0101060':[5.3,'stationary','Stationary cycling, moderate'],
    '0101160':[4.3,'stationary','Stationary cycling, 30-50 W'],
    '0101260':[6.3,'stationary','Stationary cycling, 90-100 W'],
    '0101360':[7.8,'stationary','Stationary cycling, 101-160 W'],
    '0101760':[4.5,'stationary','Stationary cycling, 51-89 W']
  };
  function estimateCycling(input) {
    const d=obj(input)?input:{}, a=obj(d.athlete)?d.athlete:{}, act=obj(d.activity)?d.activity:{}, sess=obj(d.session)?d.session:{};
    const missing=[], reasons=[];
    const age=numeric(a.ageYears), weight=numeric(a.weightKg), duration=numeric(sess.durationSeconds);
    const method=cleanText(act.method), setting=cleanText(act.cyclingSetting);
    const acsm=method==='acsm_cycle_ergometer', met=method==='compendium_2024';
    const older=Number.isFinite(age)&&age>=60;
    const modelId=acsm?'cycling_acsm_leg_ergometer':met?'cycling_compendium_2024_'+(older?'older_adult':'adult'):null;
    if (!acsm&&!met) reasons.push('explicit_cycling_method_required');
    if (act.activityFamily!=='cardio'||act.activityMode!=='cycling') reasons.push('activity_must_be_cardio_cycling');
    if (!['stationary','outdoor'].includes(setting)) missing.push('activity.cyclingSetting');
    if (!Number.isFinite(age)||age<19||age>120) missing.push('athlete.valid_ageYears');
    if (!isPositive(weight)) missing.push('athlete.valid_weightKg');
    if (!isPositive(duration)||duration>86400) missing.push('session.durationSeconds');
    if (!['measured','user_reported','estimated'].includes(sess.durationSourceType)) missing.push('session.durationSourceType');
    if (sess.energyTrackingEnabled!==true) reasons.push('energy_tracking_disabled_or_unconfirmed');
    if (sess.completed!==true||sess.plannedOrActual!=='actual') reasons.push('session_must_be_completed_actual');
    if (sess.pausedDurationSeconds!=null && numeric(sess.pausedDurationSeconds)!==0) reasons.push('duration_must_exclude_pauses');
    let baseline=older?2.7:3.5, vo2=null, record=null, watts=null, cadence=null, compCode=null;
    if (acsm) {
      baseline=3.5;
      if (older) reasons.push('acsm_cycling_age_outside_implemented_range');
      if (setting!=='stationary'||act.ergometerType!=='leg') reasons.push('acsm_requires_stationary_leg_ergometer');
      if (act.steadyState!==true) reasons.push('acsm_requires_steady_state_bout');
      watts=numeric(act.powerWatts); cadence=numeric(act.cadenceRpm);
      if (!['measured','user_reported'].includes(act.powerSourceType)) missing.push('activity.measured_or_reported_device_power');
      if (!Number.isFinite(watts)) missing.push('activity.powerWatts');
      else if (watts<50||watts>200) reasons.push('power_outside_50_to_200_watts');
      if (!Number.isFinite(cadence)) missing.push('activity.cadenceRpm');
      else if (cadence<50||cadence>60) reasons.push('cadence_outside_50_to_60_rpm');
      vo2=7+1.8*6.12*watts/weight;
    } else if (met) {
      compCode=cleanText(act.compendiumCode);
      if (!compCode) missing.push('activity.compendiumCode');
      if (!['coach_selected','athlete_selected','verified_import'].includes(act.compendiumCodeSource)||act.compendiumMatchVerified!==true) reasons.push('compendium_activity_match_not_verified');
      const table=older?CYCLING_OLDER_MET:CYCLING_ADULT_MET;
      if (compCode && own(table,compCode)) record=table[compCode];
      else if (compCode) reasons.push('no_cycling_code_for_age_group');
      if (record && record[1]!==setting) reasons.push('cycling_code_setting_mismatch');
      if (record) vo2=record[0]*baseline;
    }
    if (missing.length||reasons.length) return modelFailure(missing.length?'insufficient_data':'unsupported_activity',modelId,missing,[],reasons);
    const minutes=duration/60, gross=vo2*weight*minutes/200, net=(vo2-baseline)*weight*minutes/200;
    if (!Number.isFinite(gross)||!Number.isFinite(net)||net<0) return modelFailure('invalid_input',modelId,[],[],['non_finite_energy']);
    const result={status:'estimated',modelId,modelVersion:'1.0.0',grossKcal:round1(gross),netKcal:round1(net),range:null,confidence:'low',dataQuality:'partial',method:acsm?'acsm_leg_cycling_vo2':'compendium_2024_cycling_met',estimateScope:'active_cycling_bout_only',components:{activeBout:{durationSeconds:duration,minutes:round1(minutes),grossKcal:round1(gross),netKcal:round1(net)},epocKcal:null},assumptions:['Active time only; no pauses or EPOC.','5 kcal per liter oxygen approximation.'],missingInputs:[],warnings:['no_growfit_specific_validation_dataset','no_prediction_interval_available','population_estimate_not_individual_measurement']};
    if (acsm) result.physiology={vo2MlKgMin:round1(vo2),powerWatts:watts,cadenceRpm:cadence,baselineMlKgMin:baseline};
    else result.compendium={code:compCode,met:record[0],description:record[2],baselineMlKgMin:baseline,population:older?'older_adult_60_plus':'adult_19_to_59'};
    return result;
  }

  // Selected 2024 official Compendium entries only. No free-text inference.
  const AEROBIC_ADULT_MET = {
    '18230':[9.8,'swimming','Fast freestyle laps, vigorous'],
    '18240':[5.8,'swimming','Slow recreational freestyle laps'],
    '18250':[9.5,'swimming','Backstroke training or competition'],
    '18255':[4.8,'swimming','Recreational backstroke'],
    '18260':[10.3,'swimming','Breaststroke training or competition'],
    '18265':[5.3,'swimming','Recreational breaststroke'],
    '18270':[13.8,'swimming','Butterfly, general'],
    '18300':[6,'swimming','Swimming in lake, ocean or river'],
    '18310':[6,'swimming','Leisure swimming, not laps'],
    '18350':[3.5,'swimming','Treading water, moderate'],
    '18355':[5.5,'water_aerobics','Water aerobics, general'],
    '18358':[7.5,'water_aerobics','Water aerobics, high intensity'],
    '02048':[5,'elliptical','Elliptical, moderate'],
    '02049':[9,'elliptical','Elliptical, vigorous'],
    '02065':[9.3,'stair_climber','Stair treadmill ergometer'],
    '02068':[11,'rope_skipping','Rope skipping, general'],
    '02070':[7.3,'rowing','Stationary rowing, general vigorous'],
    '02071':[5,'rowing','Stationary rowing, below 100 W, moderate'],
    '02072':[7.5,'rowing','Stationary rowing, 100-149 W, vigorous'],
    '02073':[11,'rowing','Stationary rowing, 150-199 W, vigorous'],
    '02074':[14,'rowing','Stationary rowing, 200 W or more, very vigorous'],
    '02000':[7.3,'aerobics','Aerobics, general'],
    '02005':[4.8,'aerobic_dance','Low-impact aerobic dance, moderate'],
    '02006':[8,'aerobic_dance','High-impact aerobic dance, vigorous'],
    '02080':[6.8,'ski_machine','Ski machine, general'],
    '02310':[6.5,'zumba','Zumba group class'],
    '02315':[5.5,'zumba','Zumba home video']
  };
  const AEROBIC_OLDER_MET = {
    '0204760':[3,'elliptical','Elliptical, light'],
    '0206260':[5,'conditioning_class','Health club conditioning class'],
    '0206360':[3.8,'conditioning_class','Chair-based health club conditioning class'],
    '0207260':[6.5,'rowing','Stationary rowing, 50-99 W, moderate to vigorous'],
    '0207360':[9,'rowing','Stationary rowing, 100-149 W, vigorous']
  };
  function estimateAerobic(input) {
    const d=obj(input)?input:{}, a=obj(d.athlete)?d.athlete:{}, act=obj(d.activity)?d.activity:{}, sess=obj(d.session)?d.session:{};
    const missing=[], reasons=[];
    const age=numeric(a.ageYears), weight=numeric(a.weightKg), duration=numeric(sess.durationSeconds);
    const older=Number.isFinite(age)&&age>=60, baseline=older?2.7:3.5;
    const modelId='aerobic_compendium_2024_'+(older?'older_adult':'adult');
    if (act.method!=='compendium_2024') reasons.push('explicit_compendium_method_required');
    if (act.activityFamily!=='cardio') reasons.push('activity_must_be_cardio');
    if (!cleanText(act.activityMode)) missing.push('activity.activityMode');
    if (!Number.isFinite(age)||age<19||age>120) missing.push('athlete.valid_ageYears');
    if (!isPositive(weight)) missing.push('athlete.valid_weightKg');
    if (!isPositive(duration)||duration>86400) missing.push('session.durationSeconds');
    if (!['measured','user_reported','estimated'].includes(sess.durationSourceType)) missing.push('session.durationSourceType');
    if (sess.energyTrackingEnabled!==true) reasons.push('energy_tracking_disabled_or_unconfirmed');
    if (sess.completed!==true||sess.plannedOrActual!=='actual') reasons.push('session_must_be_completed_actual');
    if (sess.pausedDurationSeconds!=null && numeric(sess.pausedDurationSeconds)!==0) reasons.push('duration_must_exclude_pauses');
    if (sess.durationIncludesRest===true || sess.durationIncludesPauses===true) reasons.push('duration_must_represent_active_bout');
    const code=cleanText(act.compendiumCode), table=older?AEROBIC_OLDER_MET:AEROBIC_ADULT_MET;
    const record=code&&own(table,code)?table[code]:null;
    if (!code) missing.push('activity.compendiumCode');
    else if (!record) reasons.push('no_aerobic_code_for_age_group');
    if (!['coach_selected','athlete_selected','verified_import'].includes(act.compendiumCodeSource)||act.compendiumMatchVerified!==true) reasons.push('compendium_activity_match_not_verified');
    if (record && record[1]!==act.activityMode) reasons.push('aerobic_code_mode_mismatch');
    if (missing.length||reasons.length) return modelFailure(missing.length?'insufficient_data':'unsupported_activity',modelId,missing,[],reasons);
    const minutes=duration/60, gross=record[0]*baseline*weight*minutes/200, net=(record[0]-1)*baseline*weight*minutes/200;
    if (!Number.isFinite(gross)||!Number.isFinite(net)||net<0||!Number.isFinite(gross*10)||!Number.isFinite(net*10)) return modelFailure('invalid_input',modelId,[],[],['non_finite_energy']);
    return {status:'estimated',modelId,modelVersion:'1.0.0',grossKcal:round1(gross),netKcal:round1(net),range:null,confidence:'low',dataQuality:'partial',method:'compendium_2024_aerobic_met',estimateScope:'active_aerobic_bout_only',components:{activeBout:{durationSeconds:duration,minutes:round1(minutes),grossKcal:round1(gross),netKcal:round1(net)},epocKcal:null},compendium:{code,met:record[0],description:record[2],baselineMlKgMin:baseline,population:older?'older_adult_60_plus':'adult_19_to_59'},assumptions:['Active time only; excludes pauses and EPOC.','5 kcal per liter oxygen approximation.'],missingInputs:[],warnings:['no_growfit_specific_validation_dataset','no_prediction_interval_available','population_estimate_not_individual_measurement']};
  }

  const SPORT_ADULT_MET = {
    '15605':[9.5, "soccer", "Competitive soccer"],
    '15610':[7, "soccer", "Casual soccer"],
    '15615':[3.5, "soccer", "Walking soccer"],
    '15195':[7.8, "futsal", "Futsal"],
    '15040':[8, "basketball", "Basketball game"],
    '15050':[6, "basketball", "Basketball non-game"],
    '15055':[7.5, "basketball", "Basketball general"],
    '15070':[5, "basketball", "Shooting baskets"],
    '15072':[9.3, "basketball", "Basketball drills"],
    '15710':[4, "volleyball", "Volleyball general"],
    '15711':[6, "volleyball", "Indoor competitive volleyball"],
    '15720':[3, "volleyball", "Noncompetitive volleyball, 6-9 players"],
    '15725':[8, "volleyball", "Beach volleyball"],
    '15330':[8, "handball", "Team handball"],
    '15350':[7.8, "field_hockey", "Field hockey"],
    '15360':[8, "ice_hockey", "Ice hockey general"],
    '15362':[10, "ice_hockey", "Competitive ice hockey"],
    '15560':[8.3, "rugby", "Competitive rugby union"],
    '15562':[6.3, "rugby", "Noncompetitive touch rugby"],
    '15620':[5, "baseball_softball", "Baseball or softball general, moderate"],
    '15250':[8, "ultimate", "Ultimate frisbee"],
    '15660':[4, "table_tennis", "Table tennis"],
    '15675':[6.8, "tennis", "Tennis general moderate"],
    '15676':[8, "tennis", "Competitive tennis"],
    '15685':[4.5, "tennis", "Tennis doubles"],
    '15690':[8, "tennis", "Tennis singles"],
    '15025':[9, "badminton", "Competitive badminton match"],
    '15030':[5.5, "badminton", "Social badminton"]
  };
  const SPORT_OLDER_MET = {
    '1552560':[5.3, "pickleball", "Competitive pickleball"]
  };
  function estimateSport(input) {
    const d=obj(input)?input:{}, a=obj(d.athlete)?d.athlete:{}, act=obj(d.activity)?d.activity:{}, sess=obj(d.session)?d.session:{};
    const missing=[], reasons=[];
    const age=numeric(a.ageYears), weight=numeric(a.weightKg), duration=numeric(sess.durationSeconds);
    const older=Number.isFinite(age)&&age>=60, baseline=older?2.7:3.5;
    const modelId='sport_compendium_2024_'+(older?'older_adult':'adult');
    if (act.method!=='compendium_2024') reasons.push('explicit_compendium_method_required');
    if (act.activityFamily!=='sport') reasons.push('activity_must_be_sport');
    if (!cleanText(act.activityMode)) missing.push('activity.activityMode');
    if (!Number.isFinite(age)||age<19||age>120) missing.push('athlete.valid_ageYears');
    if (!isPositive(weight)) missing.push('athlete.valid_weightKg');
    if (!isPositive(duration)||duration>86400) missing.push('session.durationSeconds');
    if (!['measured','user_reported','estimated'].includes(sess.durationSourceType)) missing.push('session.durationSourceType');
    if (sess.participationDurationVerified!==true) reasons.push('personal_participation_duration_not_verified');
    if (sess.energyTrackingEnabled!==true) reasons.push('energy_tracking_disabled_or_unconfirmed');
    if (sess.completed!==true||sess.plannedOrActual!=='actual') reasons.push('session_must_be_completed_actual');
    if (sess.pausedDurationSeconds!=null && numeric(sess.pausedDurationSeconds)!==0) reasons.push('duration_must_exclude_external_breaks');
    if (sess.durationIncludesRest===true || sess.durationIncludesPauses===true || sess.durationIncludesBenchTime===true || sess.durationIncludesHalftime===true) reasons.push('duration_must_represent_participation_bout');
    const code=cleanText(act.compendiumCode), table=older?SPORT_OLDER_MET:SPORT_ADULT_MET;
    const record=code&&own(table,code)?table[code]:null;
    if (!code) missing.push('activity.compendiumCode');
    else if (!record) reasons.push('no_sport_code_for_age_group');
    if (!['coach_selected','athlete_selected','verified_import'].includes(act.compendiumCodeSource)||act.compendiumMatchVerified!==true) reasons.push('compendium_activity_match_not_verified');
    if (record && record[1]!==act.activityMode) reasons.push('sport_code_mode_mismatch');
    if (missing.length||reasons.length) return modelFailure(missing.length?'insufficient_data':'unsupported_activity',modelId,missing,[],reasons);
    const minutes=duration/60, gross=record[0]*baseline*weight*minutes/200, net=(record[0]-1)*baseline*weight*minutes/200;
    if (!Number.isFinite(gross)||!Number.isFinite(net)||net<0||!Number.isFinite(gross*10)||!Number.isFinite(net*10)) return modelFailure('invalid_input',modelId,[],[],['non_finite_energy']);
    return {status:'estimated',modelId,modelVersion:'1.0.0',grossKcal:round1(gross),netKcal:round1(net),range:null,confidence:'low',dataQuality:'partial',method:'compendium_2024_sport_met',estimateScope:'sport_participation_bout_only',components:{participationBout:{durationSeconds:duration,minutes:round1(minutes),grossKcal:round1(gross),netKcal:round1(net)},epocKcal:null},compendium:{code,met:record[0],description:record[2],baselineMlKgMin:baseline,population:older?'older_adult_60_plus':'adult_19_to_59'},assumptions:['Participation time includes ordinary play stoppages; excludes bench time, halftime, extended breaks and EPOC.','5 kcal per liter oxygen approximation.'],missingInputs:[],warnings:['no_growfit_specific_validation_dataset','no_prediction_interval_available','population_estimate_not_individual_measurement']};
  }

  // Phase 4.6.6: one verified mixed conditioning block, not a per-set estimator.
  const MIXED_ADULT_MET = {
    '02032':[6.0,'Bodyweight circuit'],
    '02034':[3.5,'Light circuit'],
    '02035':[5.0,'Moderate circuit'],
    '02040':[7.5,'Vigorous circuit with minimal rest and aerobic movement'],
    '02055':[5.8,'Resistance circuit / reciprocal supersets / PHA'],
    '02210':[7.0,'Moderate high intensity interval exercise'],
    '02214':[11.0,'Vigorous interval exercise such as burpees or Tabata']
  };
  const MIXED_OLDER_MET = {'0203560':[4.5,'Moderate Parcour-type circuit']};
  const MIXED_MODES = ['for_time','rounds_for_time','ladder','chipper','amrap','emom','tabata','death_by','work_rest_interval'];
  function estimateMixed(input) {
    const d=obj(input)?input:{}, a=obj(d.athlete)?d.athlete:{}, act=obj(d.activity)?d.activity:{}, sess=obj(d.session)?d.session:{};
    const age=numeric(a.ageYears), weight=numeric(a.weightKg), duration=numeric(sess.durationSeconds);
    const older=Number.isFinite(age)&&age>=60, baseline=older?2.7:3.5, modelId='mixed_compendium_2024_'+(older?'older_adult':'adult');
    const missing=[], reasons=[];
    if (!Number.isFinite(age)||age<19||age>120) missing.push('athlete.valid_ageYears');
    if (!isPositive(weight)) missing.push('athlete.valid_weightKg');
    if (!isPositive(duration)||duration>86400) missing.push('session.durationSeconds');
    if (!['measured','user_reported','estimated'].includes(sess.durationSourceType)) missing.push('session.durationSourceType');
    if (act.activityFamily!=='mixed'||act.method!=='compendium_2024_whole_block') reasons.push('explicit_mixed_block_method_required');
    if (!MIXED_MODES.includes(act.activityMode)) reasons.push('unsupported_wod_format');
    if (sess.energyTrackingEnabled!==true||sess.completed!==true||sess.plannedOrActual!=='actual') reasons.push('completed_actual_enabled_block_required');
    if (sess.blockDurationVerified!==true||sess.durationIncludesInternalRecovery!==true) reasons.push('verified_elapsed_block_including_internal_recovery_required');
    if (sess.durationIncludesPauses===true||sess.durationIncludesWarmup===true||sess.durationIncludesCooldown===true||sess.durationIncludesExternalBreaks===true|| (sess.pausedDurationSeconds!=null&&numeric(sess.pausedDurationSeconds)!==0)) reasons.push('external_breaks_and_separate_warmup_cooldown_must_be_excluded');
    // One block only: never add interval, set, rest or other child estimates to this result.
    if ((d.segments!=null&&(!Array.isArray(d.segments)||d.segments.length))||(d.activities!=null&&(!Array.isArray(d.activities)||d.activities.length))) reasons.push('whole_block_cannot_be_combined_with_child_segments_or_activities');
    const code=cleanText(act.compendiumCode), table=older?MIXED_OLDER_MET:MIXED_ADULT_MET, record=code&&own(table,code)?table[code]:null;
    if (!code) missing.push('activity.compendiumCode'); else if (!record) reasons.push('no_mixed_code_for_age_group');
    if (!['coach_selected','athlete_selected','verified_import'].includes(act.compendiumCodeSource)||act.compendiumMatchVerified!==true) reasons.push('compendium_whole_block_match_not_verified');
    if (missing.length||reasons.length) return modelFailure(missing.length?'insufficient_data':'unsupported_activity',modelId,missing,[],reasons);
    const minutes=duration/60, gross=record[0]*baseline*weight*minutes/200, net=(record[0]-1)*baseline*weight*minutes/200;
    if (!Number.isFinite(gross*10)||!Number.isFinite(net*10)) return modelFailure('invalid_input',modelId,[],[],['non_finite_energy']);
    return {status:'estimated',modelId,modelVersion:'1.0.0',grossKcal:round1(gross),netKcal:round1(net),range:null,confidence:'low',dataQuality:'partial',method:'compendium_2024_whole_block',estimateScope:'mixed_block_including_internal_recovery',components:{mixedBlock:{durationSeconds:duration,containsInternalRecovery:true,recoveryBreakdownAvailable:false,grossKcal:round1(gross),netKcal:round1(net)},epocKcal:null},compendium:{code,met:record[0],description:record[1],baselineMlKgMin:baseline,population:older?'older_adult_60_plus':'adult_19_to_59'},assumptions:['One explicitly matched conditioning bout including its ordinary internal recovery; no separate set or recovery calories added.','5 kcal per liter oxygen approximation.'],missingInputs:[],warnings:['population_estimate_not_individual_measurement','not_a_crossfit_specific_validated_model','anaerobic_cost_and_recovery_not_independently_measured','no_growfit_specific_validation_dataset','no_prediction_interval_available']};
  }

  // Phase 4.6.4: explicit, non-overlapping interval segments, population MET proxies.
  function estimateIntervalTraining(input) {
    const d=obj(input)?input:{}, a=obj(d.athlete)?d.athlete:{}, act=obj(d.activity)?d.activity:{}, sess=obj(d.session)?d.session:{};
    const age=numeric(a.ageYears), weight=numeric(a.weightKg), total=numeric(sess.durationSeconds), older=Number.isFinite(age)&&age>=60;
    const modelId='interval_compendium_2024_'+(older?'older_adult':'adult'), baseline=older?2.7:3.5;
    const missing=[], reasons=[], sourceOK=x=>['measured','user_reported','estimated'].includes(x);
    if (!Number.isFinite(age)||age<19||age>120) missing.push('athlete.valid_ageYears');
    if (!isPositive(weight)) missing.push('athlete.valid_weightKg');
    if (!isPositive(total)||total>86400) missing.push('session.durationSeconds');
    if (!sourceOK(sess.durationSourceType)) missing.push('session.durationSourceType');
    if (sess.energyTrackingEnabled!==true||sess.completed!==true||sess.plannedOrActual!=='actual') reasons.push('completed_actual_enabled_session_required');
    if (act.activityFamily!=='interval'||act.method!=='compendium_2024_segments') reasons.push('explicit_interval_segment_method_required');
    if (sess.segmentCoverageVerified!==true) reasons.push('complete_nonoverlapping_segment_coverage_required');
    if (!Array.isArray(d.segments)||!d.segments.length) missing.push('segments');
    if (missing.length||reasons.length) return modelFailure(missing.length?'insufficient_data':'unsupported_activity',modelId,missing,[],reasons);
    const quiet=older?{'0702160':[1.3,'sitting','Sitting quietly'],'0704060':[1.5,'standing','Standing quietly']}:{'07021':[1,'sitting','Sitting quietly'],'07040':[1.3,'standing','Standing quietly']};
    const locomotion=older?OLDER_LOCOMOTION_MET:ADULT_LOCOMOTION_MET, cycling=older?CYCLING_OLDER_MET:CYCLING_ADULT_MET, aerobic=older?AEROBIC_OLDER_MET:AEROBIC_ADULT_MET;
    const calisthenics=older?{'0202260':[3.5,'calisthenics','Moderate calisthenics']}:{'02020':[7.5,'calisthenics','Vigorous calisthenics'],'02022':[3.8,'calisthenics','Moderate calisthenics'],'02024':[2.8,'calisthenics','Light calisthenics']};
    const seen=new Set(), rows=[], sums={}, allTypes=['warmup','work','active_recovery','passive_rest','cooldown','pause'];
    let elapsed=0, gross=0, net=0, workCount=0, recoveryCount=0, lastEnd=null, timestampMode=null;
    for (const [i,s] of d.segments.entries()) {
      if (!obj(s)) { reasons.push('invalid_segment:'+i); continue; }
      const type=s.segmentType, id=cleanText(s.segmentId), sec=numeric(s.durationSeconds), code=cleanText(s.compendiumCode), mode=s.activityMode;
      if (!id||seen.has(id)) reasons.push('missing_or_duplicate_segment_id:'+i); else seen.add(id);
      if (!allTypes.includes(type)||!isPositive(sec)||sec>86400||!sourceOK(s.sourceType)||s.containsInternalRecovery===true||s.durationIncludesRest===true||s.durationIncludesPauses===true|| (s.status!=null&&!['completed','recorded','closed','estimated','measured_duration_only'].includes(s.status))) {reasons.push('invalid_segment:'+i);continue;}
      const hasTime=s.startAt!=null||s.endAt!=null||s.startedAt!=null||s.endedAt!=null;
      if (timestampMode===null) timestampMode=hasTime;
      if (timestampMode!==hasTime) reasons.push('mixed_timestamp_coverage');
      if (hasTime) {
        const start=timeMs(s.startAt??s.startedAt), end=timeMs(s.endAt??s.endedAt);
        if (start===null||end===null||end<=start||Math.abs((end-start)/1000-sec)>0.001||(lastEnd!==null&&Math.abs(start-lastEnd)>1)) reasons.push('invalid_or_noncontiguous_timestamps:'+i);
        lastEnd=end;
      }
      elapsed+=sec;
      if (type==='pause') {
        if (code||s.compendiumMatchVerified===true) reasons.push('pause_must_not_have_energy_code:'+i);
        rows.push({segmentId:id,segmentType:type,durationSeconds:sec,grossKcal:null,netKcal:null,excluded:true});
        sums.pause=(sums.pause||0)+sec;continue;
      }
      if (!code||!['coach_selected','athlete_selected','verified_import'].includes(s.compendiumCodeSource)||s.compendiumMatchVerified!==true) {reasons.push('explicit_verified_segment_code_required:'+i);continue;}
      let record=null;
      if (type==='passive_rest') {if (own(quiet,code)) record=quiet[code];}
      else if (own(locomotion,code)) {const r=locomotion[code];record=[r.met,r.mode,r.description];}
      else if (own(cycling,code)) {const r=cycling[code];if (s.cyclingSetting===r[1]) record=[r[0],'cycling',r[2]];}
      else if (own(aerobic,code)) record=aerobic[code];
      else if (own(calisthenics,code)) record=calisthenics[code];
      if (!record||record[1]!==mode) {reasons.push('unsupported_or_mismatched_segment_code:'+i);continue;}
      const factor=baseline*weight*sec/12000, g=record[0]*factor, n=(record[0]-1)*factor;
      gross+=g;net+=n;sums[type]=(sums[type]||0)+sec;
      if (type==='work') workCount++;
      if (type==='active_recovery'||type==='passive_rest') recoveryCount++;
      rows.push({segmentId:id,segmentType:type,durationSeconds:sec,sourceType:s.sourceType,compendiumCode:code,met:record[0],description:record[2],grossKcal:round1(g),netKcal:round1(n)});
    }
    if (Math.abs(elapsed-total)>0.001) reasons.push('segment_duration_total_mismatch');
    if (workCount<2||recoveryCount<1) reasons.push('repeated_work_and_recovery_required');
    // Require recovery between successive work bouts, allowing warmup/cooldown only outside work sequence.
    let hadWork=false, recovered=false, cooled=false;
    for(const s of rows){if(s.segmentType==='warmup'&&hadWork) reasons.push('warmup_after_work');if(s.segmentType==='cooldown') cooled=true;if(s.segmentType==='work'){if(cooled||(hadWork&&!recovered)) reasons.push('invalid_work_recovery_order');hadWork=true;recovered=false;}if(['active_recovery','passive_rest'].includes(s.segmentType)&&hadWork) recovered=true;}
    if (!Number.isFinite(gross*10)||!Number.isFinite(net*10)) reasons.push('non_finite_energy');
    if (reasons.length) return modelFailure('unsupported_activity',modelId,[],[],reasons);
    return {status:'estimated',modelId,modelVersion:'1.0.0',grossKcal:round1(gross),netKcal:round1(net),range:null,confidence:'low',dataQuality:'partial',method:'compendium_2024_interval_segments',estimateScope:'recorded_interval_bout_excluding_pauses',components:{segments:rows,durationByTypeSeconds:sums,epocKcal:null},compendium:{baselineMlKgMin:baseline,population:older?'older_adult_60_plus':'adult_19_to_59'},assumptions:['Sum unrounded segment MET estimates; displayed segment values are rounded.','Quiet resting MET is a proxy, not measured post-exercise recovery.','No whole-bout HIIT code, steady-state ACSM equation, or EPOC is added.'],missingInputs:[],warnings:['short_bout_nonsteady_state_and_anaerobic_cost_not_fully_captured','recovery_metabolic_cost_not_measured','no_growfit_specific_validation_dataset','no_prediction_interval_available']};
  }

  function adaptGrowFitResistanceInput(input) {
    const args = obj(input) ? input : {};
    const log = obj(args.log) ? args.log : {};
    const planDay = obj(args.planDay) ? args.planDay : {};
    const tracking = obj(log.energyTracking) ? log.energyTracking : {};
    const adapted = obj(args.adaptedSession) ? args.adaptedSession : adaptGrowFitSession(args);
    const rawAthlete = obj(args.athlete) ? args.athlete : (obj(adapted.athlete) ? adapted.athlete : {});
    const dataSources = obj(rawAthlete.dataSources) ? rawAthlete.dataSources : {};
    const valueOf = (primary, legacy) => primary != null && primary !== '' ? primary : rawAthlete[legacy];
    const weightRaw = valueOf(rawAthlete.weightKg, 'weight');
    const heightRaw = valueOf(rawAthlete.heightCm, 'height');
    const ageRaw = valueOf(rawAthlete.ageYears, 'age');
    const athlete = {
      athleteId:cleanText(rawAthlete.athleteId || rawAthlete.id),
      weightKg:numeric(weightRaw),
      heightCm:numeric(heightRaw),
      ageYears:numeric(ageRaw),
      profileAsOf:cleanText(rawAthlete.profileAsOf || rawAthlete.weightRecordedAt),
      physiologicalSexForModel:cleanText(rawAthlete.physiologicalSexForModel),
      dataSources:{
        weightKg:cleanText(dataSources.weightKg) || (weightRaw != null && weightRaw !== '' ? 'user_reported' : 'not_provided'),
        heightCm:cleanText(dataSources.heightCm) || (heightRaw != null && heightRaw !== '' ? 'user_reported' : 'not_provided'),
        ageYears:cleanText(dataSources.ageYears) || (ageRaw != null && ageRaw !== '' ? 'user_reported' : 'not_provided'),
        physiologicalSexForModel:cleanText(dataSources.physiologicalSexForModel) || (rawAthlete.physiologicalSexForModel ? 'explicit_model_profile' : 'not_provided')
      }
    };
    // Never turn a Navy estimate, BMI-derived value, or profile percentage into DEXA data.
    if (obj(rawAthlete.bodyComposition)) athlete.bodyComposition = clone(rawAthlete.bodyComposition);

    const allActivities = Array.isArray(adapted.activities) ? adapted.activities : [];
    const resistanceActivities = allActivities.filter(activity => activity && activity.activityFamily === 'resistance');
    const unresolvedActivities = allActivities.filter(activity => activity && activity.classificationNeedsReview === true);
    const resistancePlanIds = new Set(resistanceActivities.map(activity => String(activity.planExerciseInstanceId)));
    const hasArgumentModelSelection = obj(args.modelSelection) && Object.keys(args.modelSelection).length > 0;
    const modelSelectionRoot = hasArgumentModelSelection ? args.modelSelection :
      (obj(tracking.modelSelection) ? tracking.modelSelection : {});
    const modelSelection = obj(modelSelectionRoot.resistance) ? modelSelectionRoot.resistance : modelSelectionRoot;
    const selectionSource = hasArgumentModelSelection ? 'explicit_adapter_argument' :
      (obj(tracking.modelSelection) ? 'session_energy_tracking' : 'not_selected');
    const completed = log.fin === true || (adapted.session && adapted.session.status === 'completed');
    const plannedOrActual = completed ? 'actual' : 'in_progress';

    const resistanceSegments = (adapted.session && Array.isArray(adapted.session.segments) ? adapted.session.segments : [])
      .filter(segment => segment && segment.planExerciseInstanceId != null &&
        resistancePlanIds.has(String(segment.planExerciseInstanceId)));

    const activitySummaries = resistanceActivities.map(activity => activity.timingCounts || {});
    const totalCounts = activitySummaries.reduce((acc, counts) => {
      acc.expectedWork += numeric(counts.expectedWork) || 0;
      acc.timedWork += numeric(counts.timedWork) || 0;
      acc.expectedRest += numeric(counts.expectedRest) || 0;
      acc.timedRest += numeric(counts.timedRest) || 0;
      return acc;
    }, {expectedWork:0,timedWork:0,expectedRest:0,timedRest:0});
    const resistanceMissing = Array.from(new Set(resistanceActivities.flatMap(activity => activity.timingMissingInputs || [])));
    const timingCoverage = totalCounts.expectedWork === 0 ? 'none' :
      (totalCounts.expectedWork === totalCounts.timedWork &&
       totalCounts.expectedRest === totalCounts.timedRest &&
       resistanceMissing.length === 0 ? 'complete' : 'partial');

    const activity = {
      activityId:cleanText(adapted.session && adapted.session.sessionId) || cleanText(args.sessionId),
      exerciseId:null,
      activityFamily:'resistance',
      activityMode:cleanText(modelSelection.activityMode) || 'resistance_session',
      plannedOrActual,
      equipment:clone(modelSelection.equipment || null),
      protocolId:cleanText(modelSelection.protocolId),
      protocolVerified:modelSelection.protocolVerified === true,
      protocolTimingVerified:modelSelection.protocolTimingVerified === true,
      protocolVerifiedBy:cleanText(modelSelection.protocolVerifiedBy),
      compendiumCode:cleanText(modelSelection.compendiumCode),
      compendiumCodeSource:cleanText(modelSelection.compendiumCodeSource),
      compendiumMatchVerified:modelSelection.compendiumMatchVerified === true,
      modelSelectionSource:selectionSource
    };

    const exerciseMetadataRoot = obj(args.exerciseModelMetadata) ? args.exerciseModelMetadata : {};
    const activities = resistanceActivities.map(adaptedActivity => {
      const planId = String(adaptedActivity.planExerciseInstanceId);
      const exercise = (Array.isArray(planDay.ex) ? planDay.ex : [])
        .find(item => item && String(item.id) === planId) || {};
      const trackingExercise = obj(tracking.exercises) && obj(tracking.exercises[planId]) ? tracking.exercises[planId] : {};
      const selectionExercises = obj(modelSelection.exercises) ? modelSelection.exercises : {};
      const selectedExerciseMetadata = obj(selectionExercises[planId]) ? selectionExercises[planId] : {};
      const directExerciseMetadata = obj(exercise.energyModel) ? exercise.energyModel :
        (obj(exercise.modelMetadata) ? exercise.modelMetadata : {});
      const trackingModelMetadata = obj(trackingExercise.modelMetadata) ? trackingExercise.modelMetadata : {};
      const argumentModelMetadata = obj(exerciseMetadataRoot[planId]) ? exerciseMetadataRoot[planId] : {};
      const metadata = Object.assign({}, directExerciseMetadata, trackingModelMetadata, selectedExerciseMetadata, argumentModelMetadata);
      const rawRows = obj(log.sets) && Array.isArray(log.sets[planId]) ? log.sets[planId] : [];
      const slotMeta = obj(args.slotMetadata) && Array.isArray(args.slotMetadata[planId]) ? args.slotMetadata[planId] : [];
      const sets = adaptedActivity.sets.map(adaptedSet => {
        const i = adaptedSet.slotIndex;
        const raw = obj(rawRows[i]) ? rawRows[i] : {};
        const sources = obj(raw.valueSources) ? raw.valueSources : {};
        const meta = obj(slotMeta[i]) ? slotMeta[i] : {};
        const loadSourceType = cleanText(sources.w || raw.loadSourceType);
        const repetitionsSourceType = cleanText(sources.r || raw.repetitionsSourceType);
        const validLoadSource = ['measured','user_reported'].includes(loadSourceType);
        const validRepsSource = ['measured','user_reported'].includes(repetitionsSourceType);
        const rawLoad = numeric(adaptedSet.legacyValues && adaptedSet.legacyValues.w);
        const rawReps = numeric(adaptedSet.legacyValues && adaptedSet.legacyValues.r);
        const roleMap = obj(metadata.setRoles) ? metadata.setRoles : {};
        const role = cleanText(raw.energyModelRole || meta.energyModelRole || meta.role ||
          (Array.isArray(metadata.setRoles) ? metadata.setRoles[i] : roleMap[String(i)]));
        const workSegment = resistanceSegments.find(segment =>
          String(segment.planExerciseInstanceId) === planId && numeric(segment.slotIndex) === i &&
          segment.afterSlotIndex == null);
        const restSegment = resistanceSegments.find(segment =>
          String(segment.planExerciseInstanceId) === planId && numeric(segment.afterSlotIndex) === i &&
          ['passive_rest','active_recovery'].includes(segment.segmentType));
        const timing = obj(adaptedSet.energyTiming) ? adaptedSet.energyTiming : {};
        const duration = numeric(timing.durationSeconds);
        const durationSourceType = cleanText(timing.sourceType) ||
          (timing.recordingMethod === 'app_stopwatch' ? 'measured' : (duration != null ? 'estimated' : 'unknown'));
        const restStat = obj(adaptedActivity.restTiming) ? adaptedActivity.restTiming : {};
        const rawOverride = obj(restStat.restOverrides) ? restStat.restOverrides[String(i)] : null;
        const overrideDuration = obj(rawOverride) ? numeric(rawOverride.durationSeconds) : numeric(rawOverride);
        const restDuration = restSegment ? numeric(restSegment.durationSeconds) :
          (overrideDuration != null ? overrideDuration : null);
        const combinedSourceType = validLoadSource && validRepsSource
          ? (loadSourceType === 'measured' && repetitionsSourceType === 'measured' ? 'measured' : 'user_reported')
          : 'unknown_legacy';
        return {
          role,
          completed:adaptedSet.completed === true,
          repetitions:validRepsSource && Number.isInteger(rawReps) && rawReps > 0 ? rawReps : null,
          externalLoadKg:validLoadSource && isPositive(rawLoad) ? rawLoad : null,
          loadSourceType:validLoadSource ? loadSourceType : 'unknown_legacy',
          repetitionsSourceType:validRepsSource ? repetitionsSourceType : 'unknown_legacy',
          sourceType:combinedSourceType,
          durationSeconds:isPositive(duration) ? duration : null,
          durationSourceType,
          restAfterSeconds:restDuration,
          restRecoveryType:restSegment ? cleanText(restSegment.segmentType) : null,
          restSourceType:restSegment ? cleanText(restSegment.sourceType) :
            (rawOverride ? (obj(rawOverride) ? cleanText(rawOverride.sourceType) : 'estimated') : null),
          slotIndex:i,
          setIndex:meta.set == null ? i : numeric(meta.set),
          stepIndex:meta.step == null ? 0 : numeric(meta.step)
        };
      });
      const oneRmRaw = metadata.oneRmKg != null ? metadata.oneRmKg : exercise.oneRmKg;
      const oneRmSourceType = cleanText(metadata.oneRmSourceType || exercise.oneRmSourceType);
      const oneRmVerified = metadata.oneRmVerified === true || exercise.oneRmVerified === true;
      const oneRmValid = oneRmVerified && ['measured','user_reported'].includes(oneRmSourceType) && isPositive(oneRmRaw);
      return {
        exerciseCode:cleanText(metadata.exerciseCode || exercise.exerciseCode || exercise.energyExerciseCode),
        oneRmKg:oneRmValid ? numeric(oneRmRaw) : null,
        oneRmSourceType:oneRmValid ? oneRmSourceType : 'unknown',
        oneRmVerified,
        planExerciseInstanceId:planId,
        legacyExerciseName:adaptedActivity.legacyExerciseName,
        legacyKind:adaptedActivity.legacyKind,
        legacySystemId:adaptedActivity.legacySystemId,
        activityMode:adaptedActivity.activityMode,
        exerciseId:adaptedActivity.exerciseId,
        equipment:clone(metadata.equipment || null),
        sets
      };
    });

    const canonical = {
      schemaVersion:'1.0',
      athlete,
      session:{
        sessionId:cleanText(adapted.session && adapted.session.sessionId) || cleanText(args.sessionId),
        status:cleanText(adapted.session && adapted.session.status),
        completed,
        energyTrackingEnabled:adapted.session && adapted.session.energyTrackingEnabled === true,
        plannedOrActual,
        totalDurationSeconds:numeric(adapted.session && adapted.session.totalDurationSeconds),
        sessionRpe:numeric(adapted.session && adapted.session.sessionRpe),
        estimatedTimingCoverage:timingCoverage,
        timingCoverage,
        estimatedTimingCounts:totalCounts,
        estimatedTimingMissingInputs:resistanceMissing,
        sourceType:cleanText(adapted.session && adapted.session.sourceType),
        legacyElapsedMinutes:adapted.legacy ? numeric(adapted.legacy.elapsedMinutes) : null,
        activityClassificationComplete:unresolvedActivities.length === 0,
        unresolvedActivityClassificationCount:unresolvedActivities.length
      },
      activity,
      activities,
      segments:resistanceSegments,
      adaptation:{
        source:'GrowFit_4.6.4',
        sourceSessionId:cleanText(adapted.session && adapted.session.sessionId) || cleanText(args.sessionId),
        energyTrackingEnabled:adapted.session && adapted.session.energyTrackingEnabled === true,
        completedSession:completed,
        resistanceActivityCount:resistanceActivities.length,
        excludedNonResistanceActivityCount:allActivities.length - resistanceActivities.length,
        unresolvedActivityClassificationCount:unresolvedActivities.length,
        timingCoverage,
        warnings:Array.from(new Set((adapted.warnings || []).concat(
          resistanceActivities.flatMap(item => item.classificationNeedsReview ? ['activity_classification_needs_review:'+item.planExerciseInstanceId] : [])
        )))
      }
    };

    const lytleEligibility = resistanceActivities.length
      ? assessLytleEligibility(canonical)
      : {eligible:false,missingInputs:[],rejectionReasons:['no_resistance_activities'],warnings:[]};
    const compendiumReadiness = {
      selected:!!activity.compendiumCode,
      selectionVerified:['coach_selected','athlete_selected','verified_import'].includes(activity.compendiumCodeSource) &&
        activity.compendiumMatchVerified === true,
      timingCoverage,
      sessionCompleted:completed,
      energyTrackingEnabled:canonical.session.energyTrackingEnabled,
      missingInputs:[]
    };
    if (!canonical.session.energyTrackingEnabled) compendiumReadiness.missingInputs.push('session.energyTrackingEnabled');
    if (!completed) compendiumReadiness.missingInputs.push('session.completed');
    if (!activity.compendiumCode) compendiumReadiness.missingInputs.push('activity.compendiumCode');
    if (!compendiumReadiness.selectionVerified) compendiumReadiness.missingInputs.push('activity.compendiumCodeSelectionVerification');
    if (timingCoverage !== 'complete') compendiumReadiness.missingInputs.push('session.complete_resistance_timing');
    if (unresolvedActivities.length) compendiumReadiness.missingInputs.push('session.activityClassificationComplete');
    return {
      canonicalInput:canonical,
      readiness:{
        resistanceActivityCount:resistanceActivities.length,
        lytle:{eligible:lytleEligibility.eligible,missingInputs:lytleEligibility.missingInputs,rejectionReasons:lytleEligibility.rejectionReasons},
        compendium:compendiumReadiness
      },
      adaptation:canonical.adaptation,
      adaptedSession:adapted
    };
  }

  function estimateGrowFitResistance(input) {
    const adapted = adaptGrowFitResistanceInput(input);
    let estimate;
    if (!adapted.readiness.resistanceActivityCount) {
      estimate = modelFailure('unsupported_activity',null,[],adapted.adaptation.warnings,['no_resistance_activities_in_session']);
    } else if (adapted.adaptation.unresolvedActivityClassificationCount > 0) {
      estimate = modelFailure('insufficient_data',null,['session.activityClassificationComplete'],adapted.adaptation.warnings,['one_or_more_activity_families_require_review']);
    } else {
      estimate = estimateResistance(adapted.canonicalInput);
    }
    return {
      status:estimate.status,
      modelId:estimate.modelId || null,
      modelVersion:estimate.modelVersion || null,
      estimate,
      readiness:adapted.readiness,
      adaptation:adapted.adaptation,
      canonicalInput:adapted.canonicalInput
    };
  }

  // Phase 5.1: explicit MET selection, separate planned preview and recorded-session estimates.
  const PANEL_VERSION='1.1.0';
  function panelOptions(age, family) {
    age=numeric(age); if (!Number.isInteger(age)||age<19||age>120) return [];
    const older=age>=60, rows=[];
    const add=(table,route,read)=>Object.entries(table).forEach(([code,value])=>rows.push(Object.assign({key:route+':'+code,code,route},read(value))));
    if(family==='resistance') add(older?OLDER_RESISTANCE_MET:ADULT_RESISTANCE_MET,'resistance',v=>({met:v.met,description:v.description}));
    if(family==='cardio') {
      add(older?OLDER_LOCOMOTION_MET:ADULT_LOCOMOTION_MET,'locomotion',v=>({met:v.met,mode:v.mode,description:v.description}));
      add(older?CYCLING_OLDER_MET:CYCLING_ADULT_MET,'cycling',v=>({met:v[0],mode:'cycling',setting:v[1],description:v[2]}));
      add(older?AEROBIC_OLDER_MET:AEROBIC_ADULT_MET,'aerobic',v=>({met:v[0],mode:v[1],description:v[2]}));
    }
    if(family==='sport') add(older?SPORT_OLDER_MET:SPORT_ADULT_MET,'sport',v=>({met:v[0],mode:v[1],description:v[2]}));
    if(family==='mixed') add(older?MIXED_OLDER_MET:MIXED_ADULT_MET,'mixed',v=>({met:v[0],description:v[1]}));
    return rows;
  }
  function panelAthlete(p) {
    p=obj(p)?p:{}; return {ageYears:numeric(p.ageYears??p.age),weightKg:numeric(p.weightKg??p.weight),profileAsOf:cleanText(p.profileAsOf||p.weightRecordedAt)};
  }
  function panelBlocks(day) {
    const exercises=Array.isArray(day&&day.ex)?day.ex:[], blocks=[], resist=[];
    exercises.forEach(e=>{if(!obj(e))return; const c=classifyActivity({legacySystemId:e.sys,legacyKind:e.k||e.kind});
      if(c.family==='resistance') resist.push(e);
      else blocks.push({key:'e:'+String(e.id),family:c.family,mode:c.mode,name:cleanText(e.name)||'تمرین بدون نام',exercises:[e]});
    });
    if(resist.length) {
      const kind=e=>{const m=classifyActivity({legacySystemId:e.sys,legacyKind:e.k||e.kind}).mode;return m==='plyometric'?'plyo':m==='isometric'?'hold':(e.k==='bw'||e.kind==='bw'||String(m).startsWith('bodyweight'))?'body':'weight';};
      const groups=new Set(resist.map(kind));
      // Do not split grouped movements across MET boundaries; keep their transitions intact.
      if(groups.size>1&&!resist.some(e=>e.g)) {
        const runs=[]; let last=null;
        resist.forEach(e=>{const k=kind(e);if(!last||last.kind!==k){last={kind:k,key:'resistance:'+String(e.id),family:'resistance',mode:'resistance_session',name:'بخش مقاومتی: '+(cleanText(e.name)||''),exercises:[]};runs.push(last);}last.exercises.push(e);});
        blocks.unshift(...runs);
      } else blocks.unshift({key:'resistance',family:'resistance',mode:'resistance_session',name:'بخش تمرین مقاومتی',exercises:resist});
    }
    return blocks.map(b=>Object.assign(b,{signature:JSON.stringify(b.exercises.map(e=>[e.id,e.name,e.sys,e.k||e.kind,e.g||null,e.sets,e.reps,e.rest,e.ir,e.x,e.p,e.dist,e.work,e.tempo,e.wod||null]))}));
  }
  function panelIntervalOptions(age, recovery=false) {
    age=numeric(age);if(!Number.isInteger(age)||age<19||age>120)return [];
    const older=age>=60, rows=panelOptions(age,'cardio').filter(o=>!['01305','02210','02214'].includes(o.code));
    const cal=older?[['0202260',3.5,'Moderate calisthenics']]:[['02020',7.5,'Vigorous calisthenics'],['02022',3.8,'Moderate calisthenics'],['02024',2.8,'Light calisthenics']];
    rows.push(...cal.map(([code,met,description])=>({key:'calisthenics:'+code,code,met,description,mode:'calisthenics',route:'calisthenics'})));
    if(recovery)rows.unshift(...(older?[['0702160',1.3,'sitting'],['0704060',1.5,'standing']]:[['07021',1,'sitting'],['07040',1.3,'standing']]).map(([code,met,mode])=>({key:'quiet:'+code,code,met,mode,route:'quiet',description:mode==='sitting'?'استراحت نشسته':'استراحت ایستاده'})));
    return rows;
  }
  function panelChoices(age, block) {
    if(block.family==='interval')return panelIntervalOptions(age);
    if(block.family!=='resistance') return panelOptions(age,block.family);
    const modes=block.exercises.map(e=>({legacySystemId:e.sys,legacyKind:e.k||e.kind,activityMode:classifyActivity({legacySystemId:e.sys,legacyKind:e.k||e.kind}).mode}));
    const hasWeight=modes.some(e=>e.legacyKind==='str'), hasBody=modes.some(e=>e.legacyKind==='bw'||String(e.activityMode||'').startsWith('bodyweight'));
    if(hasWeight&&hasBody)return []; // one population code cannot attest to two different modes
    return panelOptions(age,block.family).filter(o=>!specialResistanceReasons({activities:modes},o.code,false).length&&(!['02054','0205460'].includes(o.code)||block.exercises.length>=2)&&(!hasWeight||!['02020','02022','02024','02032','02056','02057','0202260'].includes(o.code)));
  }
  function panelActualChoices(age,block){
    const opts=panelChoices(age,block);
    if(block.family==='cardio'&&Number.isInteger(numeric(age))&&age>=19&&age<60&&block.exercises[0].sys!=='crec'&&block.exercises[0].sys!=='cwu')opts.push(
      {key:'acsm:walking',route:'acsm',mode:'walking',description:'تردمیل پیاده‌روی (سرعت و شیب)'},
      {key:'acsm:running',route:'acsm',mode:'running',description:'تردمیل دویدن (سرعت و شیب)'},
      {key:'acsm:cycling',route:'acsm',mode:'cycling',description:'دوچرخه ثابت (توان و دور پدال)'});
    return opts;
  }
  function panelSelection(block, athlete, settings, role) {
    const s=own(settings,block.key)?settings[block.key]:null;
    if(!obj(s)||s.signature!==block.signature||s.verified!==true||s.source!==role) return null;
    return (role==='athlete_selected'?panelActualChoices(athlete.ageYears,block):panelChoices(athlete.ageYears,block)).find(o=>o.key===s.choice)||null;
  }
  function panelAggregate(rows, scope) {
    const valid=rows.filter(r=>r.status==='estimated'), sum=k=>valid.length&&valid.every(r=>Number.isFinite(r[k]))?round1(valid.reduce((a,r)=>a+r[k],0)):null;
    return {panelVersion:PANEL_VERSION,coreVersion:VERSION,scope,status:valid.length===0?'unavailable':valid.length===rows.length?'estimated':'partial',grossKcal:sum('grossKcal'),netKcal:sum('netKcal'),estimatedBlocks:valid.length,totalBlocks:rows.length,rows,confidence:'low',range:null,epocKcal:null};
  }
  function previewPanelEnergy(input) {
    const d=obj(input)?input:{}, athlete=panelAthlete(d.athlete), day=d.planDay||{}, settings=day.energyPreview||{};
    const rows=panelBlocks(day).map(b=>{
      const base={key:b.key,name:b.name,family:b.family,status:'unavailable',grossKcal:null,netKcal:null};
      const o=panelSelection(b,athlete,settings,'coach_selected'), setting=settings[b.key]||{}, sec=numeric(setting.durationSeconds);
      if(!o||!isPositive(sec)||sec>86400||!isPositive(athlete.weightKg))return Object.assign(base,{reason:'missing_planned_selection_duration_or_profile'});
      const factor=(athlete.ageYears>=60?2.7:3.5)*athlete.weightKg/12000;
      if(b.family==='interval') {
        const recovery=panelIntervalOptions(athlete.ageYears,true).find(x=>x.key===setting.recoveryChoice), rest=numeric(setting.recoveryDurationSeconds);
        if(!recovery||!isPositive(rest)||sec+rest>86400)return Object.assign(base,{reason:'interval_recovery_selection_and_duration_required'});
        return Object.assign(base,{status:'estimated',grossKcal:round1((o.met*sec+recovery.met*rest)*factor),netKcal:round1(((o.met-1)*sec+(recovery.met-1)*rest)*factor),durationSeconds:sec+rest,method:'planned_interval_met_preview',sourceType:'coach_prescribed'});
      }
      const f=factor*sec;
      if(!Number.isFinite(o.met*f*10))return Object.assign(base,{reason:'invalid_energy'});
      return Object.assign(base,{status:'estimated',grossKcal:round1(o.met*f),netKcal:round1((o.met-1)*f),durationSeconds:sec,compendiumCode:o.code,method:'planned_compendium_2024_preview',sourceType:'coach_prescribed'});
    });
    return panelAggregate(rows,'planned');
  }
  function estimatePanelEnergy(input) {
    const d=obj(input)?input:{}, log=d.log||{}, day=d.planDay||{}, track=log.energyTracking||{}, athlete=panelAthlete(track.panelAthlete), blocks=panelBlocks(day);
    if(track.enabled!==true||log.fin!==true) return Object.assign(panelAggregate([],'actual'),{status:track.enabled===true?'in_progress':'disabled'});
    const settings=track.panelChoices||{}, adapted=adaptGrowFitSession(d), all=adapted.session.segments||[];
    const snapshotOK=track.panelPlanSignature===JSON.stringify(blocks.map(b=>b.signature));
    const ids=blocks.flatMap(b=>b.exercises.map(e=>cleanText(e.id)));
    const globalInvalid=ids.some(id=>!id)||new Set(ids).size!==ids.length||all.some(s=>!s||!ids.includes(cleanText(s.planExerciseInstanceId)))||new Set(all.map(s=>s.segmentId)).size!==all.length||!validateInput(normalizeInput({segments:all})).valid;
    const sourceOK=x=>['measured','user_reported','estimated'].includes(x);
    const actualTimingOK=s=>{
      if(!sourceOK(s.sourceType))return false;
      if(!String(s.segmentId||'').startsWith('est-work-'))return true;
      const rows=log.sets&&log.sets[s.planExerciseInstanceId],row=Array.isArray(rows)?rows[s.slotIndex]:null;
      return !!(row&&row.d===true&&row.energyTiming&&sourceOK(row.energyTiming.sourceType));
    };
    const rows=blocks.map(b=>{
      const base={key:b.key,name:b.name,family:b.family,status:'unavailable',grossKcal:null,netKcal:null};
      const o=panelSelection(b,athlete,settings,'athlete_selected');
      if(!snapshotOK||globalInvalid||!isPositive(athlete.weightKg))return Object.assign(base,{reason:'missing_or_changed_session_snapshot_or_invalid_timeline'});
      if(!o)return Object.assign(base,{reason:'activity_selection_required'});
      const blockSegments=all.filter(s=>b.exercises.some(e=>String(e.id)===String(s.planExerciseInstanceId)));
      if(blockSegments.some(s=>s.segmentType!=='pause'&&s.durationSeconds!=null&&!actualTimingOK(s)))return Object.assign(base,{reason:'untrusted_recorded_timing'});
      const selection={compendiumCode:o.code,compendiumCodeSource:'athlete_selected',compendiumMatchVerified:true};
      let result;
      if(b.family==='resistance') {
        // Retain global unknown-family guard even when calculating a single independent block.
        if(adapted.activities.some(a=>a.classificationNeedsReview===true))return Object.assign(base,{reason:'activity_classification_requires_review'});
        const sub=Object.assign({},adapted,{activities:adapted.activities.filter(a=>b.exercises.some(e=>String(e.id)===String(a.planExerciseInstanceId))),session:Object.assign({},adapted.session,{segments:blockSegments})});
        result=estimateGrowFitResistance(Object.assign({},d,{athlete,adaptedSession:sub,modelSelection:{resistance:selection}})).estimate;
      } else {
        const ex=b.exercises[0], id=String(ex.id), a=adapted.activities.find(x=>String(x.planExerciseInstanceId)===id), seg=all.filter(s=>String(s.planExerciseInstanceId)===id), work=seg.filter(s=>['work','warmup','cooldown','active_recovery','mixed_activity'].includes(s.segmentType)&&s.afterSlotIndex==null);
        if(!a||!a.timingCounts||a.timingCounts.expectedWork<1||work.length!==a.timingCounts.expectedWork||new Set(work.map(s=>s.slotIndex)).size!==work.length||work.some(s=>!isPositive(s.durationSeconds)||!['measured','user_reported','estimated'].includes(s.sourceType)||['active','interrupted','voided','needs_review','missing_duration'].includes(s.status)))return Object.assign(base,{reason:'missing_or_invalid_recorded_duration'});
        if(ex.sys==='cwu'&&work.some(s=>!['warmup','cooldown'].includes(s.segmentType)))return Object.assign(base,{reason:'warmup_cooldown_role_required'});
        if(b.family==='mixed'&&(work.length!==1||work[0].segmentType!=='mixed_activity'||work[0].containsInternalRecovery!==true||seg.length!==1))return Object.assign(base,{reason:'whole_wod_duration_required'});
        if(b.family!=='mixed'&&work.some(s=>s.containsInternalRecovery===true||s.segmentType==='mixed_activity'))return Object.assign(base,{reason:'mixed_duration_not_supported'});
        if(b.family==='interval') {
          const setting=settings[b.key]||{}, recovery=panelIntervalOptions(athlete.ageYears,true).find(x=>x.key===setting.recoveryChoice), rest=seg.filter(s=>s.afterSlotIndex!=null);
          if(!recovery||ex.g||a.timingCounts.expectedRest!==a.timingCounts.timedRest||rest.length!==a.timingCounts.expectedRest||rest.length!==work.length-1||work.some(s=>s.segmentType!=='work')||rest.some(s=>s.segmentType!==(recovery.route==='quiet'?'passive_rest':'active_recovery')))return Object.assign(base,{reason:'interval_recovery_selection_or_coverage_required'});
          const ordered=[];const decorate=(s,opt)=>Object.assign({},s,{compendiumCode:opt.code,activityMode:opt.mode,cyclingSetting:opt.setting,compendiumCodeSource:'athlete_selected',compendiumMatchVerified:true});
          const sorted=work.slice().sort((x,y)=>x.slotIndex-y.slotIndex);
          for(let i=0;i<sorted.length;i++){const w=sorted[i];ordered.push(decorate(w,o));if(i<sorted.length-1){const gaps=rest.filter(r=>r.afterSlotIndex===w.slotIndex);if(gaps.length!==1||sorted[i+1].slotIndex!==w.slotIndex+1)return Object.assign(base,{reason:'interval_gap_mapping_invalid'});ordered.push(decorate(gaps[0],recovery));}}
          const total=ordered.reduce((n,x)=>n+Number(x.durationSeconds),0);
          result=estimateIntervalTraining({athlete,activity:{activityFamily:'interval',method:'compendium_2024_segments'},session:{energyTrackingEnabled:true,completed:true,plannedOrActual:'actual',durationSeconds:total,durationSourceType:'estimated',segmentCoverageVerified:true},segments:ordered});
        } else {
        const sec=work.reduce((n,s)=>n+Number(s.durationSeconds),0), source=work.every(s=>s.sourceType==='measured')?'measured':'estimated';
        const activity=Object.assign({activityFamily:b.family,activityMode:o.mode||b.mode,method:o.route==='mixed'?'compendium_2024_whole_block':'compendium_2024',cyclingSetting:o.setting},selection);
        const session={energyTrackingEnabled:true,completed:true,plannedOrActual:'actual',durationSeconds:sec,durationSourceType:source,pausedDurationSeconds:0,participationDurationVerified:o.route==='sport',blockDurationVerified:o.route==='mixed',durationIncludesInternalRecovery:o.route==='mixed'};
        if(o.route==='acsm'){
          const cfg=settings[b.key]||{};
          if(work.length!==1||seg.length!==1||work[0].segmentType!=='work'||cfg.steadyVerified!==true)return Object.assign(base,{reason:'continuous_steady_state_bout_required'});
          if(o.mode==='cycling')result=estimateCycling({athlete,session,activity:{activityFamily:'cardio',activityMode:'cycling',method:'acsm_cycle_ergometer',cyclingSetting:'stationary',ergometerType:'leg',steadyState:true,powerWatts:cfg.powerWatts,cadenceRpm:cfg.cadenceRpm,powerSourceType:'user_reported'}});
          else result=estimateAcsmTreadmill({athlete,session,activity:{activityFamily:'cardio',activityMode:o.mode,surface:'treadmill',steadyState:true,speedKph:cfg.speedKph,gradePercent:cfg.gradePercent,speedSourceType:'user_reported',gradeSourceType:'user_reported'}});
        } else {
        const fn={locomotion:estimateWalkingRunning,cycling:estimateCycling,aerobic:estimateAerobic,sport:estimateSport,mixed:estimateMixed}[o.route];
        if(!fn)return Object.assign(base,{reason:'unsupported_panel_route'});
        result=fn({athlete,activity,session});
        }
        }
      }
      if(!result||result.status!=='estimated')return Object.assign(base,{reason:'model_requirements_not_met',missingInputs:result&&result.missingInputs||[],rejectionReasons:result&&result.rejectionReasons||[]});
      return Object.assign(base,{status:'estimated',grossKcal:result.grossKcal,netKcal:result.netKcal,modelId:result.modelId,modelVersion:result.modelVersion,method:result.method,compendiumCode:o.code||null,estimateScope:result.estimateScope,warnings:result.warnings});
    });
    return Object.assign(panelAggregate(rows,'actual'),{athlete,recordedDate:log.date||null,coverageNote:'recorded_supported_bouts_only;unrecorded_transitions_and_nonresistance_between_bout_rest_not_included'});
  }

  function prepare(input) {
    const normalized=normalizeInput(input), validation=validateInput(normalized), quality=assessInputQuality(normalized,validation);
    return {
      coreVersion:VERSION,
      status:!validation.valid?'invalid_input':(quality.inputCompleteness==='insufficient'?'insufficient_data':'validated_input'),
      calculationAvailable:false,
      calculationReason:'explicit_model_invocation_required;_automatic_model_routing_is_disabled',
      normalizedInput:normalized,
      classification:validation.classification,
      timeline:validation.timeline,
      validation:{valid:validation.valid,errors:validation.errors,warnings:validation.warnings,missingInputs:validation.missingInputs},
      inputQuality:quality,
      energyAccounting:checkDoubleCounting(normalized.energyAccounting)
    };
  }
  return Object.freeze({
    version:VERSION,
    capabilities:Object.freeze({inputNormalization:true,unitConversion:true,inputValidation:true,activityClassification:true,timelineAggregation:true,inputCompletenessAssessment:true,doubleCountingGuard:true,executionLogAdapter:true,estimatedSetTimingAdapter:true,modelRegistry:true,restrictedResistanceEstimation:true,compendiumMetEstimation:true,energyEstimation:true,automaticModelRouting:false,uiIntegration:true,nutritionIntegration:true,growFitResistanceAdapter:true,explicitGrowFitResistanceEstimation:true,bodyweightCompendiumExtension:true,specialResistanceProtocolGuard:true,acsmWalkingRunningEstimation:true,locomotionCompendiumEstimation:true,cyclingEstimation:true,aerobicCompendiumEstimation:true,intervalCompendiumEstimation:true,sportCompendiumEstimation:true,mixedCompendiumEstimation:true,panelMetIntegration:true,manualNutritionEnergyIntegration:true}),
    panelBlocks, panelChoices, panelActualChoices, panelIntervalOptions, previewPanelEnergy, estimatePanelEnergy, panelAthlete,
    normalizeInput, validateInput, classifyActivity, aggregateTimeline, assessInputQuality, checkDoubleCounting, checkManualNetAddition,
    createExecutionState, getExecutionState, beginExecutionSegment, endExecutionSegment, interruptOpenExecutionSegment, buildEstimatedSegments, adaptGrowFitSession, prepare,
    getModelRegistry, getModel, assessLytleEligibility, estimateLytle2019, estimateCompendiumResistance, estimateResistance,
    adaptGrowFitResistanceInput, estimateGrowFitResistance, estimateWalkingRunning, estimateAcsmTreadmill, estimateCompendiumLocomotion, estimateCycling, estimateAerobic, estimateIntervalTraining, estimateSport, estimateMixed,
    convert:Object.freeze({toSeconds:(v,u)=>convert(v,u,'time'),toMeters:(v,u)=>convert(v,u,'distance'),toKilograms:(v,u)=>convert(v,u,'mass'),toCentimeters:(v,u)=>convert(v,u,'height'),toMetersPerSecond:(v,u)=>convert(v,u,'speed')})
  });
})();
