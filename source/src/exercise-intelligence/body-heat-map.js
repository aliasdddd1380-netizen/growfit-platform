/* GrowFit schematic body heat map — internal preview only.
 * Colours show relative effective set volume, not measured muscle force, EMG, or injury risk.
 */
(function (global) {
  'use strict';
  const NS = 'http://www.w3.org/2000/svg';
  const ROLE_WEIGHT = Object.freeze({ primary: 1, secondary: 0.5, stabilizer: 0.25 });
  const MAX_EFFECTIVE_SETS = 8;
  const STOPS = [
    [0, [45, 190, 180]],
    [0.35, [163, 230, 53]],
    [0.68, [250, 204, 21]],
    [1, [239, 68, 68]]
  ];
  const normalize = value => String(value ?? '')
    .normalize('NFKC')
    .replace(/[يى]/g, 'ی')
    .replace(/ك/g, 'ک')
    .replace(/[\u200c\u200d\s]+/g, ' ')
    .trim()
    .toLowerCase();

  function candidateFor(exercise, data) {
    const directId = exercise.schematicExerciseId || exercise.exerciseId;
    if (directId && data.byId[directId]) return data.byId[directId];

    const key = normalize(exercise.name);
    const candidates = data.byName[key] || [];
    if (candidates.length === 1) return data.byId[candidates[0]] || null;
    if (candidates.length < 1) return null;

    // Use the legacy category only to disambiguate duplicate names.
    // It is never used to create or infer muscle relations.
    const legacyPrimary = normalize(exercise.m);
    const matching = candidates
      .map(id => data.byId[id])
      .filter(item => legacyPrimary && normalize(item.legacyPrimaryCategory) === legacyPrimary);
    return matching.length === 1 ? matching[0] : null;
  }

  function colorAt(value) {
    const t = Math.max(0, Math.min(1, value));
    let a = STOPS[0], b = STOPS[STOPS.length - 1];
    for (let i = 0; i < STOPS.length - 1; i++) {
      if (t >= STOPS[i][0] && t <= STOPS[i + 1][0]) {
        a = STOPS[i]; b = STOPS[i + 1]; break;
      }
    }
    const p = (t - a[0]) / Math.max(0.0001, b[0] - a[0]);
    const rgb = a[1].map((v, i) => Math.round(v + (b[1][i] - v) * p));
    return `#${rgb.map(v => v.toString(16).padStart(2, '0')).join('')}`;
  }

  function calculate(day, log, helpers = {}) {
    const data = global.GROWFIT_BODY_HEAT_DATA;
    if (!data || !global.GROWFIT_BODY_HEAT_SVGS) return null;
    const nSets = helpers.nSets || (() => 0);
    const doneSetCount = helpers.doneSetCount || (() => 0);
    const isMuscleKind = helpers.isMuscleKind || (() => true);
    const exercises = Array.isArray(day?.ex) ? day.ex : [];
    const setLogs = log?.sets || {};
    const completedMode = exercises.some(ex => isMuscleKind(ex) &&
      doneSetCount(ex, setLogs[ex.id] || []) > 0);

    const muscleLoads = Object.create(null);
    const muscleNames = Object.create(null);
    const groupRegionLoads = Object.create(null);
    const approximateGroups = new Set();
    let mappedExerciseCount = 0;
    let unmappedExerciseCount = 0;
    let ambiguousExerciseCount = 0;
    let usedRelationCount = 0;

    for (const exercise of exercises) {
      if (!isMuscleKind(exercise)) continue;
      const candidate = candidateFor(exercise, data);
      if (!candidate) {
        if (exercise?.name) unmappedExerciseCount++;
        continue;
      }
      const variantId = exercise.variantId || exercise.schematicVariantId || null;
      const relations = candidate.relations.filter(relation =>
        relation.relationshipType === 'activation' &&
        !relation.phaseId &&
        (variantId
          ? relation.variantScope === 'specific_variant' && relation.variantId === variantId
          : relation.variantScope === 'exercise_default')
      );
      if (!relations.length) {
        unmappedExerciseCount++;
        continue;
      }

      const count = completedMode
        ? doneSetCount(exercise, setLogs[exercise.id] || [])
        : nSets(exercise);
      if (!(count > 0)) continue;

      let usedThisExercise = false;
      for (const relation of relations) {
        const weight = ROLE_WEIGHT[relation.role] || 0;
        if (!weight) continue;
        const effectiveSets = count * weight;
        muscleLoads[relation.muscleId] = (muscleLoads[relation.muscleId] || 0) + effectiveSets;
        muscleNames[relation.muscleId] = relation.groupNameFa || relation.muscleId;
        if (relation.approximate) approximateGroups.add(relation.muscleId);
        for (const regionId of relation.regionIds || []) {
          const key = relation.muscleId + '|' + regionId;
          groupRegionLoads[key] = (groupRegionLoads[key] || 0) + effectiveSets;
        }
        usedRelationCount++;
        usedThisExercise = true;
      }
      if (usedThisExercise) mappedExerciseCount++;
    }

    // Shared artwork regions can belong to more than one anatomical group.
    // Use the highest group-specific load rather than double-counting the same SVG region.
    const rawRegionLoads = Object.create(null);
    for (const [key, load] of Object.entries(groupRegionLoads)) {
      const split = key.lastIndexOf('|');
      const regionId = key.slice(split + 1);
      rawRegionLoads[regionId] = Math.max(rawRegionLoads[regionId] || 0, load);
    }
    const regionScores = Object.create(null);
    for (const [regionId, load] of Object.entries(rawRegionLoads)) {
      regionScores[regionId] = Math.min(1, load / MAX_EFFECTIVE_SETS);
    }

    return {
      schematic: true,
      mode: completedMode ? 'done' : 'plan',
      sets: muscleLoads,
      muscleNames,
      rawRegionLoads,
      regionScores,
      mappedExerciseCount,
      unmappedExerciseCount,
      ambiguousExerciseCount,
      usedRelationCount,
      approximateGroupCount: approximateGroups.size,
      totalExercises: exercises.length,
      hasExercise: exercises.length > 0,
      hasMuscle: Object.keys(regionScores).length > 0,
      maxEffectiveSets: MAX_EFFECTIVE_SETS
    };
  }

  function renderSvg(view, scores) {
    const assets = global.GROWFIT_BODY_HEAT_SVGS || {};
    let svg = assets[view];
    if (!svg) throw new Error(`GrowFit body heat SVG is missing: ${view}`);
    const data = global.GROWFIT_BODY_HEAT_DATA;
    const uses = Object.entries(scores || {})
      .filter(([regionId, score]) => score > 0 && data.regionViews[regionId] === view)
      .map(([regionId, score]) => {
        const fill = colorAt(score);
        const opacity = (0.48 + Math.min(1, score) * 0.26).toFixed(2);
        return `<use href="#${regionId}" fill="${fill}" fill-opacity="${opacity}" stroke="#ffffff" stroke-opacity=".26" stroke-width="2" stroke-linejoin="round"/>`;
      }).join('');
    const overlay = `<g data-body-heat-regions="" pointer-events="none" style="mix-blend-mode:multiply">${uses}</g>`;
    const anchor = `<g mask="url(#${view}-body-clip)" data-highlights=""`;
    if (!svg.includes(anchor)) throw new Error(`GrowFit body heat SVG anchor is missing: ${view}`);
    svg = svg.replace(anchor, overlay + anchor);
    svg = svg.replace(/<title id="front-title">[^<]*<\/title>/, '<title id="front-title">نمای جلو</title>')
      .replace(/<title id="back-title">[^<]*<\/title>/, '<title id="back-title">نمای پشت</title>');
    return svg;
  }

  function render(regionScores) {
    return `<div class="gf-body-heat-map" aria-label="نقشه تمرکز عضلات بر اساس ست‌های تمرین">
      <figure>${renderSvg('front', regionScores)}<figcaption>نمای جلو</figcaption></figure>
      <figure>${renderSvg('back', regionScores)}<figcaption>نمای پشت</figcaption></figure>
    </div>`;
  }

  global.GrowFitBodyHeatMap = Object.freeze({
    calculate, render, colorAt, normalize,
    maxEffectiveSets: MAX_EFFECTIVE_SETS,
    roleWeights: ROLE_WEIGHT
  });
})(globalThis);
