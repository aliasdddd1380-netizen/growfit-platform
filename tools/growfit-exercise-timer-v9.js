/* GrowFit v9 — per-set execution timer + coach-defined energy mode.
   Loads after the main GrowFit inline app script. No network calls. */
(function () {
  'use strict';

  if (window.__GROWFIT_SET_TIMER_V9__) return;
  window.__GROWFIT_SET_TIMER_V9__ = true;

  const MODES = [
    ['auto', 'تعیین نشده / خودکار'],
    ['strength', 'قدرتی و مقاومتی'],
    ['cardio', 'هوازی پیوسته'],
    ['interval', 'تناوبی و اینتروال'],
    ['isometric', 'ایزومتریک و نگه‌داشتنی'],
    ['plyometric', 'پلایومتریک و انفجاری'],
    ['mixed', 'ترکیبی و WOD']
  ];
  const MODE_LABEL = Object.fromEntries(MODES);
  const root = () => document.getElementById('app');
  const currentKey = () => String(UI.w) + '-' + String(UI.d);
  const toFa = value => String(value).replace(/\d/g, d => '۰۱۲۳۴۵۶۷۸۹'[Number(d)]);
  const toEn = value => String(value == null ? '' : value)
    .replace(/[۰-۹]/g, d => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d)))
    .replace(/[٠-٩]/g, d => String(d.charCodeAt(0) - 1632));
  const fmt = seconds => {
    const n = Math.max(0, Math.floor(Number(seconds) || 0));
    return toFa(String(Math.floor(n / 60)).padStart(2, '0') + ':' + String(n % 60).padStart(2, '0'));
  };
  const safeToast = message => {
    try { if (typeof toast === 'function') toast(message); } catch (_) {}
  };

  function addStyles() {
    if (document.getElementById('gf-energy-v9-style')) return;
    const style = document.createElement('style');
    style.id = 'gf-energy-v9-style';
    style.textContent = `
      .gf-energy-config{margin-top:12px;padding:11px 12px;border:1px solid var(--line);border-radius:14px;background:var(--s2)}
      .gf-energy-config>label,.gf-wod-mode>label{display:block;font-size:12px;color:var(--mut);margin:0 0 6px}
      .gf-energy-config select,.gf-wod-mode select{width:100%;min-height:40px;border:1px solid var(--line);border-radius:10px;background:var(--s1);color:var(--tx);padding:7px 10px;font:inherit}
      .gf-energy-help{font-size:11px;line-height:1.8;color:var(--mut);margin:7px 0 0}
      .gf-wod-mode{grid-column:1/-1;min-width:0;margin-top:5px;padding:7px;border-radius:9px;background:rgba(198,244,50,.055)}
      .gf-set-timer{display:flex;flex-direction:column;gap:8px;margin:9px 0 13px;padding:10px 12px;border:1px solid var(--line);border-radius:13px;background:var(--s2)}
      .gf-set-head{display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap}
      .gf-set-mode{font-size:11px;color:var(--mut)}
      .gf-set-status{font-size:12px;color:var(--tx);font-weight:650}
      .gf-set-elapsed{font-variant-numeric:tabular-nums;font-size:17px;font-weight:800;direction:ltr;display:inline-block}
      .gf-set-actions{display:flex;gap:8px;align-items:center;flex-wrap:wrap}
      .gf-set-btn{min-height:38px;padding:8px 14px;border-radius:11px;border:1px solid var(--line);background:var(--s1);color:var(--tx);font:inherit;font-size:12px;font-weight:700;cursor:pointer}
      .gf-set-btn.primary{background:var(--grad);border-color:transparent;color:#101010}
      .gf-set-btn.stop{border-color:var(--err);color:var(--err)}
      .gf-set-manual{border-top:1px solid var(--line);padding-top:7px}
      .gf-set-manual summary{font-size:11px;color:var(--mut);cursor:pointer}
      .gf-set-manual-row{display:flex;gap:8px;align-items:center;margin-top:8px;flex-wrap:wrap}
      .gf-set-manual-row input{width:110px;max-width:100%;min-height:38px;border:1px solid var(--line);border-radius:10px;background:var(--s1);color:var(--tx);padding:7px 9px;font:inherit;text-align:center}
      .srow.gf-timer-enabled{grid-template-columns:minmax(34px,auto) 1fr 1fr!important}
      .shead.gf-timer-enabled{grid-template-columns:minmax(34px,auto) 1fr 1fr!important}
      .gf-legacy-hidden{display:none!important}
      .gf-active-set-banner{position:fixed;z-index:9999;left:12px;right:12px;bottom:82px;max-width:620px;margin:0 auto;padding:12px 14px;border:1px solid var(--line);border-radius:16px;background:var(--s1);box-shadow:0 12px 36px rgba(0,0,0,.38);display:flex;align-items:center;justify-content:space-between;gap:10px}
      .gf-active-set-banner .gf-banner-copy{min-width:0;display:flex;flex-direction:column;gap:3px}
      .gf-active-set-banner small{font-size:11px;color:var(--mut)}
      .gf-active-set-banner strong{font-size:13px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
      @media(max-width:520px){.gf-set-manual-row input{flex:1;width:80px}.gf-set-btn{flex:1}.gf-active-set-banner{bottom:76px}}
    `;
    document.head.appendChild(style);
  }

  function makeModeSelect(value, onChange, className) {
    const select = document.createElement('select');
    if (className) select.className = className;
    MODES.forEach(([key, label]) => {
      const option = document.createElement('option');
      option.value = key;
      option.textContent = label;
      select.appendChild(option);
    });
    select.value = MODE_LABEL[value] ? value : 'auto';
    select.addEventListener('change', () => onChange(select.value));
    return select;
  }

  function enhanceCoach() {
    if (typeof DB === 'undefined' || DB.role !== 'coach' || typeof curEx !== 'function') return;
    let exercises;
    try { exercises = curEx(); } catch (_) { return; }
    if (!Array.isArray(exercises) || !exercises.length) return;

    // Only program exercise cards belong to curEx(); correction cards also use
    // the .card.ex class, so scope by the actual plan data path.
    const cards = Array.from(root().querySelectorAll('.card.ex')).filter(card => {
      return !!card.querySelector('[data-p^="c.plan.weeks."][data-p$=".name"]');
    });
    cards.forEach((card, index) => {
      const exercise = exercises[index];
      if (!exercise) return;

      if (!card.querySelector('.gf-energy-config')) {
        const box = document.createElement('div');
        box.className = 'gf-energy-config';
        const label = document.createElement('label');
        label.textContent = 'نوع اجرای این حرکت برای محاسبه انرژی';
        const select = makeModeSelect(exercise.energyMode || 'auto', value => {
          exercise.energyMode = value;
          save();
          safeToast('نوع اجرای حرکت ذخیره شد');
        });
        const help = document.createElement('p');
        help.className = 'gf-energy-help';
        help.textContent = 'نام حرکت به‌تنهایی کافی نیست؛ مثلاً برپی می‌تواند با رویکرد قدرتی، هوازی یا تناوبی اجرا شود. نوع واقعی اجرا را مشخص کن.';
        box.append(label, select, help);
        card.appendChild(box);
      }

      // WOD sub-movements can each carry their own classification for later energy aggregation.
      if (exercise.wod && Array.isArray(exercise.wod.mv)) {
        const rows = card.querySelectorAll('.wmv');
        rows.forEach((row, movementIndex) => {
          const movement = exercise.wod.mv[movementIndex];
          if (!movement || row.querySelector('.gf-wod-mode')) return;
          const box = document.createElement('div');
          box.className = 'gf-wod-mode';
          const label = document.createElement('label');
          label.textContent = 'نوع اجرای این حرکت در WOD';
          const select = makeModeSelect(movement.energyMode || 'auto', value => {
            movement.energyMode = value;
            save();
            safeToast('نوع اجرای حرکت WOD ذخیره شد');
          });
          box.append(label, select);
          row.appendChild(box);
        });
      }
    });
  }

  function getDayByKey(key) {
    const parts = String(key).split('-').map(Number);
    if (parts.length !== 2 || !S().plan || !S().plan.weeks[parts[0]]) return null;
    const day = S().plan.weeks[parts[0]][parts[1]];
    return day ? { week: parts[0], dayIndex: parts[1], day } : null;
  }

  function getExerciseContext(key, id, index, create) {
    const loc = getDayByKey(key);
    if (!loc) return null;
    const exercise = (loc.day.ex || []).find(item => item.id === id);
    if (!exercise) return null;
    const log = create ? lg() : ((S().logs || {})[key] || { sets: {} });
    if (create && key !== currentKey()) return null;
    const setArray = (log.sets || {})[id] || [];
    const setData = create ? slot(log, id, index) : (setArray[index] || {});
    return { key, week: loc.week, day: loc.day, exercise, log, setData, index, id };
  }

  function findActiveSet() {
    const logs = (S().logs || {});
    for (const key of Object.keys(logs)) {
      const log = logs[key] || {};
      const sets = log.sets || {};
      for (const id of Object.keys(sets)) {
        const arr = sets[id] || [];
        for (let index = 0; index < arr.length; index++) {
          const item = arr[index];
          if (item && Number(item.startedAt) > 0 && !item.endedAt) {
            return { key, id, index, item, log };
          }
        }
      }
    }
    return null;
  }

  function fillPlannedValues(ctx) {
    if (!ctx || kindOf(ctx.exercise) === 'wod') return;
    try {
      const planned = slotsOf(ctx.exercise, effW(ctx.exercise, ctx.week))[ctx.index];
      if (!planned) return;
      if (ctx.setData.w === '' || ctx.setData.w == null) ctx.setData.w = planned.w == null ? '' : planned.w;
      if (ctx.setData.r === '' || ctx.setData.r == null) ctx.setData.r = planned.r == null ? '' : planned.r;
    } catch (_) {}
  }

  function closePreviousRest(log, now) {
    const last = log.lastSet;
    if (!last) return;
    const previous = log.sets && log.sets[last.id] && log.sets[last.id][last.index];
    if (previous && Number(previous.restStartedAt) > 0 && !previous.restEndedAt) {
      previous.restEndedAt = now;
      previous.restDurationSec = Math.max(0, Math.round((now - Number(previous.restStartedAt)) / 1000));
      previous.restSource = 'measured';
      // Bridge the measured gap into the energy engine's existing restOverrides contract.
      const tracking = log.energyTracking || (log.energyTracking = {schemaVersion:1, enabled:false, exercises:{}});
      tracking.exercises = tracking.exercises || {};
      const exerciseTracking = tracking.exercises[last.id] || (tracking.exercises[last.id] = {restOverrides:{}});
      exerciseTracking.restOverrides = exerciseTracking.restOverrides || {};
      exerciseTracking.restOverrides[String(last.index)] = {
        durationSeconds: previous.restDurationSec,
        sourceType: 'measured',
        recordingMethod: 'app_stopwatch'
      };
    }
    log.lastSet = null;
  }

  function startSet(id, index) {
    if (typeof DB === 'undefined' || DB.role !== 'student') return;
    const key = currentKey();
    const ctx = getExerciseContext(key, id, index, true);
    if (!ctx) return safeToast('حرکت یا ست پیدا نشد');

    const active = findActiveSet();
    if (active) {
      if (active.key === key && active.id === id && active.index === index) return;
      return safeToast('یک ست دیگر هنوز تایمر فعال دارد؛ ابتدا همان را پایان بده');
    }
    if (ctx.setData.d && Number(ctx.setData.durationSec) > 0) {
      return safeToast('این ست قبلاً ثبت شده؛ برای اصلاح، زمان دستی را وارد کن');
    }

    const now = Date.now();
    closePreviousRest(ctx.log, now);
    ctx.setData.d = false;
    ctx.setData.startedAt = now;
    ctx.setData.endedAt = null;
    ctx.setData.durationSec = null;
    ctx.setData.energyTiming = null;
    ctx.setData.timerSource = 'stopwatch';
    ctx.setData.executionModeSnapshot = ctx.exercise.energyMode || 'auto';
    ctx.setData.exerciseNameSnapshot = ctx.exercise.name || '';
    ctx.setData.captureVersion = 1;
    if (!ctx.log.start) ctx.log.start = now;

    try { if (typeof stopTimer === 'function') stopTimer(); } catch (_) {}
    save();
    render();
    safeToast('تایمر ست شروع شد');
  }

  function endSet(id, index, key) {
    if (typeof DB === 'undefined' || DB.role !== 'student') return;
    key = key || currentKey();
    const ctx = getExerciseContext(key, id, index, false);
    if (!ctx) return safeToast('ست فعال پیدا نشد');

    // For a banner ending a set from another week/day, write directly to that log.
    const active = ctx.setData;
    if (!Number(active.startedAt) || active.endedAt) return safeToast('این ست در حال اجرا نیست');

    const now = Date.now();
    active.endedAt = now;
    active.durationSec = Math.max(1, Math.round((now - Number(active.startedAt)) / 1000));
    active.d = true;
    active.timerSource = 'stopwatch';
    active.energyTiming = {
      durationSeconds: active.durationSec,
      sourceType: 'measured',
      recordingMethod: 'app_stopwatch',
      status: 'completed',
      startedAt: new Date(active.startedAt).toISOString(),
      endedAt: new Date(active.endedAt).toISOString()
    };
    active.executionModeSnapshot = ctx.exercise.energyMode || 'auto';
    active.exerciseNameSnapshot = ctx.exercise.name || '';
    active.captureVersion = 1;
    active.restStartedAt = now;
    ctx.log.lastSet = { id, index };
    fillPlannedValues(ctx);

    let rest = 0;
    if (kindOf(ctx.exercise) !== 'wod') {
      try {
        const planned = slotsOf(ctx.exercise, effW(ctx.exercise, ctx.week))[index];
        rest = planned ? Number(planned.rest) || 0 : 0;
      } catch (_) {}
      if (ctx.exercise.g) {
        const members = (ctx.day.ex || []).filter(item => item.g === ctx.exercise.g);
        if (members.length && members[members.length - 1].id !== ctx.exercise.id) {
          rest = Number(ctx.exercise.ir) || 0;
        }
      }
    }

    save();
    render();
    if (rest > 0 && key === currentKey() && UI.sTab === 'train') {
      try { if (typeof startTimer === 'function') startTimer(rest); } catch (_) {}
    }
    safeToast('زمان واقعی ست ثبت شد');
  }

  function manualSet(id, index, rawSeconds) {
    if (typeof DB === 'undefined' || DB.role !== 'student') return;
    const seconds = Math.round(Number(toEn(rawSeconds)));
    if (!Number.isFinite(seconds) || seconds < 1 || seconds > 7200) {
      return safeToast('زمان را بین ۱ تا ۷۲۰۰ ثانیه وارد کن');
    }
    const ctx = getExerciseContext(currentKey(), id, index, true);
    if (!ctx) return safeToast('حرکت یا ست پیدا نشد');
    if (Number(ctx.setData.startedAt) > 0 && !ctx.setData.endedAt) {
      return safeToast('تایمر این ست هنوز فعال است؛ ابتدا پایان ست را بزن');
    }

    ctx.setData.durationSec = seconds;
    ctx.setData.startedAt = null;
    ctx.setData.endedAt = Date.now();
    ctx.setData.d = true;
    ctx.setData.timerSource = 'manual_estimate';
    ctx.setData.energyTiming = {
      durationSeconds: seconds,
      sourceType: 'estimated',
      recordingMethod: 'user_estimated',
      status: 'completed'
    };
    ctx.setData.executionModeSnapshot = ctx.exercise.energyMode || 'auto';
    ctx.setData.exerciseNameSnapshot = ctx.exercise.name || '';
    ctx.setData.captureVersion = 1;
    fillPlannedValues(ctx);
    if (!ctx.log.start) ctx.log.start = ctx.setData.endedAt;

    save();
    render();
    safeToast('زمان تقریبی ست ثبت شد');
  }

  function createButton(text, className, handler) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'gf-set-btn ' + (className || '');
    button.textContent = text;
    button.addEventListener('click', handler);
    return button;
  }

  function createManualEntry(ctx) {
    const details = document.createElement('details');
    details.className = 'gf-set-manual';
    const summary = document.createElement('summary');
    summary.textContent = Number(ctx.setData.durationSec) > 0
      ? 'اصلاح زمان ثبت‌شده'
      : 'اگر تایمر را فراموش کردی، زمان تقریبی را وارد کن';
    const row = document.createElement('div');
    row.className = 'gf-set-manual-row';
    const input = document.createElement('input');
    input.type = 'number';
    input.min = '1';
    input.max = '7200';
    input.step = '1';
    input.inputMode = 'numeric';
    input.placeholder = 'ثانیه';
    if (Number(ctx.setData.durationSec) > 0) input.value = String(ctx.setData.durationSec);
    const saveButton = createButton('ثبت زمان', 'secondary', () => manualSet(ctx.id, ctx.index, input.value));
    row.append(input, saveButton);
    details.append(summary, row);
    return details;
  }

  function enhanceStudentRow(row) {
    const check = row.querySelector('.ck[onclick]');
    if (!check) return;
    const match = (check.getAttribute('onclick') || '').match(/A\.tick\(\s*['"]([^'"]+)['"]\s*,\s*(\d+)\s*\)/);
    if (!match) return;

    const id = match[1];
    const index = Number(match[2]);
    const ctx = getExerciseContext(currentKey(), id, index, false);
    if (!ctx) return;

    check.classList.add('gf-legacy-hidden');
    row.classList.add('gf-timer-enabled');
    const heading = row.previousElementSibling;
    if (heading && heading.classList.contains('shead')) heading.classList.add('gf-timer-enabled');

    const next = row.nextElementSibling;
    if (next && next.classList.contains('gf-set-timer')) return;

    const item = ctx.setData;
    const active = Number(item.startedAt) > 0 && !item.endedAt;
    const done = !!item.d;
    const duration = Number(item.durationSec) || 0;
    const mode = ctx.exercise.energyMode || 'auto';

    const box = document.createElement('div');
    box.className = 'gf-set-timer';
    const head = document.createElement('div');
    head.className = 'gf-set-head';
    const modeText = document.createElement('span');
    modeText.className = 'gf-set-mode';
    modeText.textContent = 'نوع اجرا: ' + (MODE_LABEL[mode] || MODE_LABEL.auto);
    const status = document.createElement('span');
    status.className = 'gf-set-status';

    if (active) {
      status.textContent = 'در حال اجرا';
      const elapsed = document.createElement('strong');
      elapsed.className = 'gf-set-elapsed';
      elapsed.dataset.startedAt = String(item.startedAt);
      elapsed.textContent = fmt((Date.now() - Number(item.startedAt)) / 1000);
      status.append(' · ', elapsed);
    } else if (done && duration > 0) {
      status.textContent = 'ثبت شد: ' + fmt(duration) + (item.timerSource === 'manual_estimate' ? ' · دستی' : ' · تایمر');
    } else if (done) {
      status.textContent = 'ست قبلاً ثبت شده؛ زمان ثبت نشده';
    } else {
      status.textContent = kindOf(ctx.exercise) === 'wod' ? 'آماده ثبت زمان بلوک WOD' : 'آماده شروع ست';
    }
    head.append(modeText, status);

    const actions = document.createElement('div');
    actions.className = 'gf-set-actions';
    if (active) {
      actions.append(createButton('پایان ست', 'stop', () => endSet(id, index, currentKey())));
    } else if (!done || !duration) {
      actions.append(createButton(kindOf(ctx.exercise) === 'wod' ? 'شروع تایمر WOD' : 'شروع ست', 'primary', () => startSet(id, index)));
    }
    box.append(head, actions, createManualEntry(ctx));
    row.insertAdjacentElement('afterend', box);
  }

  function enhanceActiveBanner() {
    const app = root();
    if (!app || typeof DB === 'undefined' || DB.role !== 'student') return;
    const active = findActiveSet();
    const onSameTrainingView = active && active.key === currentKey() && UI.sTab === 'train';
    const old = app.querySelector('.gf-active-set-banner');
    if (!active || onSameTrainingView) {
      if (old) old.remove();
      return;
    }
    if (old) return;

    const ctx = getExerciseContext(active.key, active.id, active.index, false);
    const name = active.item.exerciseNameSnapshot || (ctx && ctx.exercise.name) || 'تمرین در حال اجرا';
    const banner = document.createElement('div');
    banner.className = 'gf-active-set-banner';
    const copy = document.createElement('div');
    copy.className = 'gf-banner-copy';
    const small = document.createElement('small');
    small.textContent = 'تایمر یک ست هنوز فعال است';
    const strong = document.createElement('strong');
    strong.textContent = name;
    const elapsed = document.createElement('span');
    elapsed.className = 'gf-set-elapsed';
    elapsed.dataset.startedAt = String(active.item.startedAt);
    elapsed.textContent = fmt((Date.now() - Number(active.item.startedAt)) / 1000);
    copy.append(small, strong, elapsed);
    const end = createButton('پایان ست', 'stop', () => endSet(active.id, active.index, active.key));
    banner.append(copy, end);
    app.appendChild(banner);
  }

  function enhanceStudent() {
    if (typeof DB === 'undefined' || DB.role !== 'student') return;
    if (UI.sTab === 'train') {
      root().querySelectorAll('.srow').forEach(enhanceStudentRow);
    }
    enhanceActiveBanner();
  }

  function enhance() {
    const app = root();
    if (!app) return;
    try {
      if (typeof DB !== 'undefined' && DB.role === 'coach') enhanceCoach();
      if (typeof DB !== 'undefined' && DB.role === 'student') enhanceStudent();
    } catch (error) {
      console.warn('GrowFit v9 timer enhancement:', error);
    }
  }

  // Public actions are useful for future UI integrations and QA.
  A.gfStartSet = startSet;
  A.gfEndSet = endSet;
  A.gfManualSet = manualSet;
  A.gfFindActiveSet = findActiveSet;

  // Do not allow the workout to be finalized while a stopwatch is still running.
  if (typeof A.finish === 'function') {
    const originalFinish = A.finish;
    A.finish = function () {
      if (findActiveSet()) return safeToast('ابتدا تایمر ست در حال اجرا را پایان بده');
      return originalFinish.apply(this, arguments);
    };
  }

  addStyles();
  const app = root();
  if (app) {
    const observer = new MutationObserver(() => enhance());
    observer.observe(app, { childList: true, subtree: true });
  }
  enhance();
  window.addEventListener('pageshow', enhance);
  window.setInterval(() => {
    document.querySelectorAll('.gf-set-elapsed[data-started-at]').forEach(el => {
      const start = Number(el.dataset.startedAt);
      if (start > 0) el.textContent = fmt((Date.now() - start) / 1000);
    });
  }, 500);
})();
