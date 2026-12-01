/* GrowFit exercise-workspace training-system rules.
 * These rules preserve the current plan schema: group members share `g` and `sys`.
 */
(function (global) {
  'use strict';
  const GROUP_POLICIES = Object.freeze({
    ss:   Object.freeze({ minMembers: 2, targetMode: 'independent', label: 'سوپرست', note: 'معمولاً عضلات مخالف انتخاب می‌شوند؛ برای هر حرکت می‌توانی عضله متفاوت یا یک عضله مشترک انتخاب کنی.' }),
    ts:   Object.freeze({ minMembers: 3, targetMode: 'locked', label: 'تری‌ست', note: 'سه حرکت برای یک عضله یا گروه عضلانی؛ عضله انتخاب‌شده برای اعضای گروه ثابت می‌ماند.' }),
    gs:   Object.freeze({ minMembers: 4, maxMembers: 8, targetMode: 'locked-single', label: 'جاینت‌ست', note: 'چهار حرکت یا بیشتر برای یک عضله؛ در نسخه فعلی چهار حرکت اولیه ساخته می‌شود و می‌توان عضو اضافه کرد.' }),
    pe:   Object.freeze({ minMembers: 2, targetMode: 'locked-single', label: 'پیش‌خستگی', order: 'isolation_then_compound', note: 'حرکت اول تک‌مفصلی و حرکت دوم چندمفصلی، برای همان عضله هدف. نوع حرکت‌ها باید توسط مربی بررسی شود.' }),
    po:   Object.freeze({ minMembers: 2, targetMode: 'locked-single', label: 'پس‌خستگی', order: 'compound_then_isolation', note: 'حرکت اول چندمفصلی و حرکت دوم تک‌مفصلی، برای همان عضله هدف. نوع حرکت‌ها باید توسط مربی بررسی شود.' }),
    cir:  Object.freeze({ minMembers: 5, targetMode: 'independent', label: 'سیرکوئیت', note: 'هر ایستگاه می‌تواند حرکت و عضله هدف متفاوت داشته باشد.' }),
    bss:  Object.freeze({ minMembers: 2, targetMode: 'independent', label: 'سوپرست TRX', note: 'برای هر حرکت TRX می‌توانی عضله متفاوت یا یک عضله مشترک انتخاب کنی.' }),
    bcir: Object.freeze({ minMembers: 5, targetMode: 'independent', label: 'سیرکوئیت TRX', note: 'هر ایستگاه TRX می‌تواند عضله هدف متفاوت داشته باشد.' })
  });

  function isMuscleSystem(key, systems, muscleKinds) {
    const system = systems && systems[key];
    if (!system) return false;
    const kind = system.k || 'str';
    return Array.isArray(muscleKinds) && muscleKinds.includes(kind);
  }

  function policyFor(key) {
    return GROUP_POLICIES[key] || null;
  }

  function requiresSingleTarget(key) {
    const policy = policyFor(key);
    return Boolean(policy && policy.targetMode === 'locked-single');
  }

  function locksTarget(key) {
    const policy = policyFor(key);
    return Boolean(policy && policy.targetMode !== 'independent');
  }

  function targetSelectionError(key, selectedGroups, lockedGroups, slot) {
    const selected = Array.isArray(selectedGroups) ? selectedGroups : [];
    const locked = Array.isArray(lockedGroups) ? lockedGroups : [];
    if (!selected.length) return 'ابتدا عضله هدف را انتخاب کن.';
    if (requiresSingleTarget(key) && selected.length !== 1) {
      return 'برای این سیستم، یک عضله هدف مشخص انتخاب کن.';
    }
    const policy = policyFor(key);
    if (policy && policy.targetMode !== 'independent' && Number(slot) > 0 && locked.length) {
      if (locked.length !== selected.length || locked.some((value, index) => value !== selected[index])) {
        return 'برای حفظ منطق این گروه، همان عضله/گروه انتخاب‌شده در حرکت اول را نگه دار.';
      }
    }
    return '';
  }

  global.GrowFitExerciseWorkspaceRules = Object.freeze({
    groupPolicies: GROUP_POLICIES,
    isMuscleSystem,
    policyFor,
    requiresSingleTarget,
    locksTarget,
    targetSelectionError
  });
})(globalThis);
