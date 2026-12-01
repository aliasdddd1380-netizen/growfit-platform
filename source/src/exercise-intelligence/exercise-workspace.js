/* GrowFit integrated schematic exercise picker — coach plan tab only.
 * Muscle relations are draft preview data. Legacy m/s fields are preserved exactly.
 */
(function (global) {
  'use strict';

  const Rules = global.GrowFitExerciseWorkspaceRules;
  const DEPENDENCIES = [
    ['/gf-schematic-map-assets.js', 'MUSCLE_MAP_ASSETS'],
    ['/gf-schematic-map-data.js', 'GROWFIT_MVP_DATA'],
    ['/gf-schematic-map-core.js', 'GrowFitMuscleMapCore'],
    ['/gf-schematic-map-picker.js', 'GrowFitMuscleMapPicker'],
    ['/gf-schematic-engine.js', 'GrowFitSchematicEngine']
  ];

  let mountedRoot = null;
  let picker = null;
  let loading = null;
  let engine = null;
  let recordsById = null;
  let muscleIdByMapKey = null;

  const html = value => String(value == null ? '' : value).replace(/[&<>"']/g, c => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  }[c]));

  function loadScript(src, globalName) {
    if (global[globalName]) return Promise.resolve();
    return new Promise((resolve, reject) => {
      const script = document.createElement('script');
      script.src = src;
      script.async = true;
      script.onload = () => global[globalName] ? resolve() : reject(new Error(`فایل ${src} بارگذاری شد اما داده موردنیاز در دسترس نیست.`));
      script.onerror = () => reject(new Error(`بارگذاری ${src} ناموفق بود.`));
      document.head.appendChild(script);
    });
  }

  function ensureEngine() {
    if (engine) return Promise.resolve(engine);
    if (loading) return loading;
    loading = Promise.all(DEPENDENCIES.map(([src, name]) => loadScript(src, name))).then(() => {
      const assets = global.MUSCLE_MAP_ASSETS;
      const data = global.GROWFIT_MVP_DATA;
      if (!assets?.data || !assets?.svgs || !data?.catalog || !data?.registry) {
        throw new Error('داده‌های نقشه یا کاتالوگ شماتیک ناقص هستند.');
      }
      engine = global.GrowFitSchematicEngine.create({
        ...data,
        mapData: assets.data,
        mode: 'internal_draft_preview'
      });
      recordsById = new Map(data.catalog.records.map(record => [record.exerciseId, record]));
      muscleIdByMapKey = new Map(data.registry.groups.map(group => [group.mapGroupKey, group.id]));
      return engine;
    }).catch(error => {
      loading = null;
      throw error;
    });
    return loading;
  }

  function context() {
    const client = C();
    if (!client?.plan) return null;
    const plan = client.plan;
    const week = Math.min(UI.w || 0, plan.weeks.length - 1);
    const dayIndex = Math.min(UI.d || 0, plan.days.length - 1);
    const day = plan.weeks?.[week]?.[dayIndex];
    if (!day || !Array.isArray(day.ex)) return null;
    const sportKey = dayKey();
    const sport = SPORTS[sportKey] || SPORTS.body;
    return { client, plan, day, week, dayIndex, sportKey, sport };
  }

  function currentState(ctx) {
    const contextKey = `${ctx.client.id}:${ctx.week}:${ctx.dayIndex}`;
    if (!UI.gfExerciseWorkspace || UI.gfExerciseWorkspace.contextKey !== contextKey) {
      UI.gfExerciseWorkspace = {
        contextKey,
        system: '',
        query: '',
        match: 'any',
        selectedGroups: [],
        selectedId: null,
        variantId: null,
        pending: null
      };
    }
    const state = UI.gfExerciseWorkspace;
    const supported = ctx.sport.sys.filter(key => Rules.isMuscleSystem(key, SYS, MUSK));
    if (state.pending && SYS[state.pending.system] && Rules.isMuscleSystem(state.pending.system, SYS, MUSK) && !supported.includes(state.pending.system)) {
      supported.push(state.pending.system);
    }
    if (state.pending && supported.includes(state.pending.system)) state.system = state.pending.system;
    if (!supported.includes(state.system)) {
      state.system = supported.includes(UI.nsys) ? UI.nsys : (supported[0] || '');
    }
    recoverPending(state, ctx.day);
    if (state.pending && supported.includes(state.pending.system)) state.system = state.pending.system;
    return { state, supported };
  }

  function recoverPending(state, day) {
    if (state.pending) return;
    const seen = new Set();
    for (const exercise of day.ex) {
      if (!exercise?.g || seen.has(exercise.g)) continue;
      seen.add(exercise.g);
      const members = day.ex.filter(item => item.g === exercise.g);
      const system = members[0]?.sys;
      const policy = Rules.policyFor(system);
      if (!policy || !SYS[system]?.g || members.some(item => item.sys !== system)) continue;
      const slot = members.findIndex(item => !String(item.name || '').trim());
      if (slot < 0) continue;
      const firstNamed = members.find(item => String(item.name || '').trim());
      const savedGroups = (firstNamed?.schematicSearchGroups || []).slice();
      const lockedGroups = Rules.locksTarget(system) &&
        (!Rules.requiresSingleTarget(system) || savedGroups.length === 1)
        ? savedGroups
        : [];
      state.pending = {
        system,
        group: exercise.g,
        ids: members.map(item => item.id),
        slot,
        lockedGroups,
        manual: false,
        complete: false,
        recovered: true
      };
      if (lockedGroups.length) state.selectedGroups = lockedGroups.slice();
      return;
    }
  }

  function systemOptions(ctx, supported) {
    return supported.map(key => `<option value="${html(key)}"${key === UI.gfExerciseWorkspace.system ? ' selected' : ''}>${html(SYS[key].n)}</option>`).join('');
  }

  function groupStatus(state) {
    const pending = state.pending;
    if (!pending) return '';
    const policy = Rules.policyFor(pending.system);
    const count = pending.ids.length;
    if (pending.complete) {
      return `<div class="gf-ew-status is-complete"><strong>${html(policy.label)} ${html(pending.group)} تکمیل شد.</strong><span>${count} حرکت در گروه ثبت شده است.</span>
        <div class="gf-ew-status-actions">
          ${pending.system === 'gs' && count < (policy.maxMembers || count) ? '<button type="button" class="btn sm" id="gf-ew-add-giant">افزودن حرکت دیگر</button>' : ''}
          <button type="button" class="btn sm pri" id="gf-ew-finish-group">پایان گروه</button>
        </div></div>`;
    }
    return `<div class="gf-ew-status"><strong>${html(policy.label)} ${html(pending.group)} · انتخاب حرکت ${pending.slot + 1} از ${count}</strong>
      <span>${html(policy.note || '')}</span>
      <div class="gf-ew-status-actions"><button type="button" class="btn sm danger" id="gf-ew-cancel-group">لغو گروه ناتمام</button></div></div>`;
  }

  function systemGuidance(system) {
    const policy = Rules.policyFor(system);
    if (!policy) return 'یک عضله را انتخاب کن، حرکت را از فهرست پیدا کن و به برنامه اضافه کن.';
    const rest = 'در گروه‌ها، استراحت بین حرکت‌ها از فیلد «استراحت بین حرکت‌های گروه» گرفته می‌شود و استراحت دور پس از آخرین حرکت تنظیم می‌شود.';
    const order = policy.order === 'isolation_then_compound'
      ? 'ترتیب: تک‌مفصلی ← چندمفصلی؛ هر دو برای همان عضله هدف.'
      : policy.order === 'compound_then_isolation'
        ? 'ترتیب: چندمفصلی ← تک‌مفصلی؛ هر دو برای همان عضله هدف.'
        : '';
    const review = policy.order
      ? 'تشخیص تک‌مفصلی یا چندمفصلی هنوز در کاتالوگ تأیید نهایی نشده؛ ترتیب را خود مربی بررسی کند.'
      : '';
    return [policy.note, order, review, rest].filter(Boolean).join(' ');
  }

  function panelMarkup(ctx, state, supported) {
    const system = state.system;
    const sy = SYS[system] || SYS.st;
    const policy = Rules.policyFor(system);
    const pending = state.pending;
    const hasPending = Boolean(pending && pending.system === system);
    const groupCount = sy.g || 0;
    const canStartGroup = groupCount > 0 && !pending;
    const noSystems = !supported.length;

    return `<section class="card gf-exercise-workspace" aria-label="انتخاب تمرین با شماتیک">
      <div class="gf-ew-head">
        <div><h3>انتخاب تمرین با شماتیک</h3><p class="mut sm">نقشه و جستجوی عضلات در همین تب تمرین؛ انتخاب حرکت، کارت تنظیمات عادی برنامه را می‌سازد.</p></div>
        ${!noSystems ? `<div class="gf-ew-system"><label for="gf-ew-system">سیستم تمرینی</label><select id="gf-ew-system">${systemOptions(ctx, supported)}</select></div>` : ''}
      </div>
      ${noSystems ? '<div class="empty sm">برای نوع تمرین این روز، سیستم مقاومتی/عضلانی در دسترس نیست. از بخش‌های WOD یا هوازی همین صفحه استفاده کن.</div>' : `
        <p class="gf-ew-guidance">${html(systemGuidance(system))}</p>
        ${policy ? (hasPending ? groupStatus(state) : `<div class="gf-ew-group-start"><span>${html(policy.label)} · ${groupCount} حرکت اولیه</span><button type="button" class="btn sm pri" id="gf-ew-start-group">شروع ${html(policy.label)}</button></div>`) : ''}
        <div class="gf-ew-layout">
          <section class="gf-ew-map-panel">
            <div class="gf-ew-section-head"><strong>۱. انتخاب عضله</strong><button type="button" class="btn sm" id="gf-ew-clear">پاک کردن</button></div>
            <div class="gf-ew-map-toolbar">
              <button type="button" data-view="both" aria-pressed="true">جلو و پشت</button>
              <button type="button" data-view="front" aria-pressed="false">جلو</button>
              <button type="button" data-view="back" aria-pressed="false">پشت</button>
            </div>
            <div class="gf-ew-map-lock" id="gf-ew-map-lock"><div id="gf-ew-map" class="gf-ew-map"></div></div>
            <div id="gf-ew-candidates" class="gf-map-candidates" hidden></div>
            <p id="gf-ew-info" class="gf-map-info" aria-live="polite">برای انتخاب، روی عضله در نقشه یا فهرست کلیک کن.</p>
            <details class="gf-ew-muscle-list"><summary>فهرست عضلات</summary><div id="gf-ew-groups" class="gf-map-group-list"></div></details>
          </section>
          <section class="gf-ew-search-panel">
            <div class="gf-ew-section-head"><strong>۲. جستجوی حرکت</strong><span class="gf-ew-count" id="gf-ew-count">ابتدا عضله انتخاب کن</span></div>
            <input type="search" id="gf-ew-query" placeholder="نام حرکت را جستجو کن…" aria-label="جستجوی حرکت">
            <div class="gf-ew-filter-row"><label>تطبیق عضلات<select id="gf-ew-match"><option value="any">حداقل یکی از عضلات</option><option value="all">همه عضلات انتخاب‌شده</option></select></label></div>
            <div id="gf-ew-results" class="gf-ew-results"><div class="empty sm">ابتدا یک یا چند عضله را انتخاب کن.</div></div>
            <div id="gf-ew-detail" class="gf-ew-detail"><div class="empty sm">سپس یک حرکت را انتخاب کن تا جزئیات اجرای پایه نمایش داده شود.</div></div>
            <div class="gf-ew-add-row">
              <button type="button" class="btn pri" id="gf-ew-add-selected" disabled>${policy ? 'افزودن حرکت انتخاب‌شده به گروه' : 'افزودن حرکت انتخاب‌شده به برنامه'}</button>
              <button type="button" class="btn sm" id="gf-ew-manual">افزودن دستی</button>
            </div>
          </section>
        </div>
        <p class="gf-ew-draft-note">داده‌های ارتباط تمرین و عضله در این نسخه پیش‌نمایش داخلی و در وضعیت بازبینی هستند؛ این نقشه تشخیص پزشکی یا تأیید قطعی فعالیت عضله نیست. دسته‌بندی قدیمی حرکت‌ها حفظ می‌شود و با عضلات انتخاب‌شده جایگزین نمی‌شود.</p>
      `}
    </section>`;
  }

  function libraryEntry(record, sportKey) {
    if (!record?.legacy || !Array.isArray(LIB)) return null;
    const index = record.legacy.legacyIndex;
    if (!Number.isInteger(index) || index < 0) return null;
    const entry = LIB[index];
    if (!entry) return null;
    const expectedName = record.names?.fa || '';
    const expectedPrimary = record.legacy.legacyPrimaryCategory || '';
    const expectedSecondary = record.legacy.legacySecondaryCategory || '';
    const expectedTag = record.legacy.effectiveLibraryTag || record.legacy.legacyLibraryTag || 'b';
    if (entry[0] !== expectedName ||
        String(entry[1] || '') !== String(expectedPrimary) ||
        String(entry[2] || '') !== String(expectedSecondary) ||
        String(entry[3] || 'b') !== String(expectedTag)) return null;
    if (!libFor(sportKey).includes(entry)) return null;
    return entry;
  }

  function selectedDetail(state) {
    if (!state.selectedId || !engine) return null;
    return engine.detail(state.selectedId, { variantId: state.variantId });
  }

  function variantMatchesSelection(detail, state) {
    const keys = state.selectedGroups || [];
    const activation = detail.rows.filter(row => row.relationshipType === 'activation').map(row => row.muscleId);
    const selectedIds = keys.map(key => muscleIdByMapKey?.get(key)).filter(Boolean);
    if (!selectedIds.length || !activation.length) return false;
    if (state.match === 'all') return selectedIds.every(id => activation.includes(id));
    return selectedIds.some(id => activation.includes(id));
  }

  function renderSelectedDetail(root, state) {
    const target = root.querySelector('#gf-ew-detail');
    const add = root.querySelector('#gf-ew-add-selected');
    if (!target || !add) return;
    const detail = selectedDetail(state);
    if (!detail) {
      target.innerHTML = '<div class="empty sm">یک حرکت از فهرست انتخاب کن.</div>';
      add.disabled = true;
      return;
    }

    const variantOptions = detail.variants || [];
    const hasVariants = variantOptions.length > 0;
    const variantId = detail.variantId || null;
    const variantHtml = hasVariants
      ? `<label class="gf-ew-variant">نوع اجرا<select id="gf-ew-variant"><option value="">اجرای پایه</option>${variantOptions.map(v => `<option value="${html(v.variantId)}"${v.variantId === variantId ? ' selected' : ''}>${html(v.names?.fa || v.variantKey)}</option>`).join('')}</select></label>`
      : '';
    const roleLabels = { primary: 'اصلی', secondary: 'کمکی', stabilizer: 'تثبیت‌کننده', stretch_target: 'هدف کشش' };
    const roles = detail.rows.map(row => `<span class="gf-ew-role ${html(row.role || 'stretch_target')}">${html(roleLabels[row.role || 'stretch_target'])} · ${html(row.groupName || row.muscleId)}${row.approximate ? ' · تقریبی در سطح گروه' : ''}</span>`).join('');
    const variant = detail.variants.find(item => item.variantId === state.variantId);
    const instruction = variant?.instructions?.fa || detail.profile?.executionFa || 'راهنمای اجرای تأییدشده‌ای برای این حرکت ثبت نشده است.';
    const notes = [];
    if (!detail.rows.length) notes.push('برای این اجرای انتخاب‌شده نگاشت قابل نمایش وجود ندارد.');
    if (detail.groupOnly) notes.push(`${detail.groupOnly} رابطه در سطح گروه و به‌صورت تقریبی ثبت شده است.`);
    if (detail.unresolvedCount) notes.push(`${detail.unresolvedCount} رابطه مبهم/مشروط نمایش داده نمی‌شود.`);
    target.innerHTML = `<div class="gf-ew-detail-head"><strong>${html(detail.exercise.names?.fa || '')}</strong><span class="gf-ew-draft-tag">پیشنهادی</span></div>
      ${variantHtml}
      <p class="gf-ew-execution">${html(instruction)}</p>
      <div class="gf-ew-roles">${roles || '<span class="mut sm">رابطه عضلانی قابل نمایش ثبت نشده است.</span>'}</div>
      ${notes.length ? `<p class="gf-ew-detail-note">${html(notes.join(' '))}</p>` : ''}`;
    const variantSelect = target.querySelector('#gf-ew-variant');
    if (variantSelect) {
      variantSelect.addEventListener('change', () => {
        state.variantId = variantSelect.value || null;
        renderSelectedDetail(root, state);
      });
    }
    const record = recordsById.get(state.selectedId);
    const canUseLibrary = Boolean(libraryEntry(record, context().sportKey));
    const groupNeedsStart = Boolean(SYS[state.system]?.g && (!state.pending || state.pending.system !== state.system));
    add.disabled = !canUseLibrary || !variantMatchesSelection(detail, state) || (state.pending?.complete === true) || groupNeedsStart;
    if (!canUseLibrary) {
      target.insertAdjacentHTML('beforeend', '<p class="gf-ew-detail-note">این رکورد با نسخه فعلی کتابخانه یا رشته ورزشی این روز تطبیق امن ندارد و قابل افزودن نیست.</p>');
    } else if (!variantMatchesSelection(detail, state)) {
      target.insertAdjacentHTML('beforeend', '<p class="gf-ew-detail-note">این واریانت با عضله انتخاب‌شده تطبیق ندارد؛ اجرای پایه یا عضله جستجو را بررسی کن.</p>');
    }
  }

  function renderResults(root, state, ctx) {
    const listNode = root.querySelector('#gf-ew-results');
    const countNode = root.querySelector('#gf-ew-count');
    if (!listNode || !countNode) return;
    const selected = state.selectedGroups || [];
    if (!selected.length) {
      countNode.textContent = 'ابتدا عضله انتخاب کن';
      listNode.innerHTML = '<div class="empty sm">ابتدا یک یا چند عضله را از نقشه یا فهرست انتخاب کن.</div>';
      renderSelectedDetail(root, state);
      return;
    }
    const filters = selected.map(key => ({ key, role: 'primary' }));
    const results = engine.search({
      query: state.query || '',
      groups: filters,
      match: state.match || 'any',
      anyRole: true,
      includeStretch: false
    }).filter(item => {
      const record = recordsById.get(item.exerciseId);
      return Boolean(libraryEntry(record, ctx.sportKey));
    });
    countNode.textContent = `${fa(results.length)} حرکت قابل استفاده`;
    listNode.replaceChildren();
    if (!results.length) {
      listNode.innerHTML = '<div class="empty sm">حرکتی با این فیلتر در کتابخانه فعلی این رشته پیدا نشد.</div>';
    } else {
      for (const item of results) {
        const record = recordsById.get(item.exerciseId);
        const roles = [...new Set(item.rows.map(row => row.role || ''))].filter(Boolean);
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'gf-ew-result';
        button.setAttribute('aria-pressed', String(state.selectedId === item.exerciseId));
        const name = document.createElement('strong');
        name.textContent = item.name;
        const meta = document.createElement('small');
        const legacy = record?.legacy?.legacyPrimaryCategory || 'دسته قدیمی ثبت نشده';
        meta.textContent = `${legacy} · ${roles.length ? roles.map(role => ({primary:'اصلی',secondary:'کمکی',stabilizer:'تثبیت‌کننده'}[role] || role)).join('، ') : 'بدون نقش قابل نمایش'}`;
        button.append(name, meta);
        button.addEventListener('click', () => {
          state.selectedId = item.exerciseId;
          const detail = engine.detail(item.exerciseId);
          state.variantId = detail.variantId || null;
          renderResults(root, state, ctx);
        });
        listNode.append(button);
      }
    }
    renderSelectedDetail(root, state);
  }

  function targetValidation(state) {
    return Rules.targetSelectionError(
      state.system,
      state.selectedGroups,
      state.pending?.lockedGroups || [],
      state.pending?.slot || 0
    );
  }

  function applyRecordToExercise(exercise, record, detail, selectedGroups) {
    exercise.name = record.names.fa;
    exercise.m = record.legacy.legacyPrimaryCategory || 'کل بدن';
    exercise.s = record.legacy.legacySecondaryCategory || '';
    exercise.schematicExerciseId = record.exerciseId;
    exercise.schematicSearchGroups = selectedGroups.slice();
    if (detail.variantId) exercise.schematicVariantId = detail.variantId;
    else delete exercise.schematicVariantId;
  }

  function addSelected(root, state, ctx) {
    const error = targetValidation(state);
    if (error) return toast(error);
    const record = recordsById.get(state.selectedId);
    if (!record) return toast('رکورد تمرین پیدا نشد.');
    const entry = libraryEntry(record, ctx.sportKey);
    if (!entry) return toast('این حرکت با کتابخانه فعلی این رشته تطبیق امن ندارد.');
    const detail = engine.detail(record.exerciseId, { variantId: state.variantId });
    if (!variantMatchesSelection(detail, state)) return toast('واریانت انتخاب‌شده با عضله فیلترشده هم‌خوان نیست.');
    const system = state.system;
    const policy = Rules.policyFor(system);

    if (SYS[system]?.g) {
      const pending = state.pending;
      if (!pending || pending.system !== system) return toast('ابتدا گروه تمرینی را شروع کن.');
      if (pending.complete) return toast('جاینت‌ست فعلی کامل است؛ عضو دیگر اضافه کن یا گروه را پایان بده.');
      const id = pending.ids[pending.slot];
      const target = curEx().find(item => item.id === id);
      if (!target) return toast('جایگاه حرکت پیدا نشد؛ گروه را دوباره بررسی کن.');
      if (policy && policy.targetMode !== 'independent' && pending.slot === 0 && !pending.lockedGroups.length) {
        pending.lockedGroups = state.selectedGroups.slice();
      }
      applyRecordToExercise(target, record, detail, state.selectedGroups);
      let nextSlot = -1;
      for (let index = pending.slot + 1; index < pending.ids.length; index++) {
        const candidate = curEx().find(item => item.id === pending.ids[index]);
        if (candidate && !String(candidate.name || '').trim()) { nextSlot = index; break; }
      }
      if (nextSlot >= 0) {
        pending.slot = nextSlot;
      } else if (system === 'gs') {
        pending.complete = true;
        pending.slot = pending.ids.length;
      } else {
        state.pending = null;
      }
      if (policy?.targetMode === 'independent') {
        state.selectedGroups = [];
      } else {
        state.selectedGroups = (state.pending?.lockedGroups || pending.lockedGroups || []).slice();
      }
    } else {
      const exercise = newEx(system, '');
      applyRecordToExercise(exercise, record, detail, state.selectedGroups);
      curEx().push(exercise);
      state.selectedGroups = [];
    }

    state.selectedId = null;
    state.variantId = null;
    state.query = '';
    save();
    render();
    toast('حرکت به برنامه اضافه شد؛ تنظیمات آن در کارت تمرین قابل ویرایش است.');
  }

  function groupCode() {
    const used = new Set(curEx().map(item => item.g).filter(Boolean));
    return LETTERS.find(letter => !used.has(letter)) || '';
  }

  function startGroup(state, system, manual) {
    const sy = SYS[system];
    if (!sy?.g) return;
    if (state.pending) return toast('ابتدا گروه فعلی را تکمیل یا لغو کن.');
    const code = groupCode();
    if (!code) return toast('در هر روز حداکثر شش گروه با شناسه فعلی A تا F قابل ساخت است.');
    const ids = [];
    for (let index = 0; index < sy.g; index++) {
      const exercise = newEx(system, code);
      exercise.name = '';
      exercise.m = 'کل بدن';
      exercise.s = '';
      delete exercise.schematicExerciseId;
      delete exercise.schematicVariantId;
      delete exercise.schematicSearchGroups;
      curEx().push(exercise);
      ids.push(exercise.id);
    }
    const policy = Rules.policyFor(system);
    const manualTargetIsValid = state.selectedGroups.length > 0 &&
      (!Rules.requiresSingleTarget(system) || state.selectedGroups.length === 1);
    state.pending = {
      system, group: code, ids, slot: 0,
      lockedGroups: manual && policy && policy.targetMode !== 'independent' && manualTargetIsValid ? state.selectedGroups.slice() : [],
      manual: Boolean(manual), complete: false
    };
    if (manual) state.selectedId = null;
    if (!state.selectedGroups.length) state.query = '';
    save();
    render();
    toast(`گروه ${code} ساخته شد؛ حرکت‌ها را به‌ترتیب انتخاب کن.`);
  }

  function addMoreGiant(state) {
    const pending = state.pending;
    if (!pending || pending.system !== 'gs' || !pending.complete) return;
    const policy = Rules.policyFor('gs');
    if (pending.ids.length >= (policy.maxMembers || 8)) return toast('حداکثر هشت حرکت برای این گروه در نسخه فعلی در نظر گرفته شده است.');
    const exercise = newEx('gs', pending.group);
    exercise.name = '';
    exercise.m = 'کل بدن';
    exercise.s = '';
    curEx().push(exercise);
    pending.ids.push(exercise.id);
    pending.slot = pending.ids.length - 1;
    pending.complete = false;
    state.selectedId = null;
    save();
    render();
  }

  function finishGroup(state) {
    if (!state.pending?.complete) return;
    state.pending = null;
    state.selectedGroups = [];
    state.selectedId = null;
    render();
    toast('گروه تمرینی بسته شد.');
  }

  function cancelGroup(state) {
    const pending = state.pending;
    if (!pending) return;
    if (!confirm(`کل گروه ${pending.group} و ${pending.ids.length} جایگاه آن حذف شود؟`)) return;
    const ids = new Set(pending.ids);
    const list = curEx();
    for (let index = list.length - 1; index >= 0; index--) {
      if (ids.has(list[index].id)) list.splice(index, 1);
    }
    state.pending = null;
    state.selectedGroups = [];
    state.selectedId = null;
    save();
    render();
  }

  function manualAdd(state) {
    const system = state.system;
    if (!system) return toast('برای این روز سیستم تمرینی قابل افزودن وجود ندارد.');
    if (SYS[system]?.g) return startGroup(state, system, true);
    const exercise = newEx(system, '');
    if (state.selectedGroups.length) exercise.schematicSearchGroups = state.selectedGroups.slice();
    curEx().push(exercise);
    save();
    render();
    toast('حرکت دستی اضافه شد؛ نام و تنظیمات آن را در کارت تمرین وارد کن.');
  }

  function bindPanel(root, ctx, state, supported) {
    const systemSelect = root.querySelector('#gf-ew-system');
    if (systemSelect) systemSelect.addEventListener('change', () => {
      if (state.pending) {
        systemSelect.value = state.system;
        toast('ابتدا گروه فعلی را تکمیل یا لغو کن.');
        return;
      }
      state.system = systemSelect.value;
      UI.nsys = state.system;
      state.selectedGroups = [];
      state.selectedId = null;
      state.variantId = null;
      state.query = '';
      render();
    });

    const query = root.querySelector('#gf-ew-query');
    const match = root.querySelector('#gf-ew-match');
    if (query) {
      query.value = state.query || '';
      query.addEventListener('input', () => {
        state.query = query.value;
        renderResults(root, state, ctx);
      });
    }
    if (match) {
      match.value = state.match || 'any';
      match.addEventListener('change', () => {
        state.match = match.value;
        renderResults(root, state, ctx);
      });
    }

    const clear = root.querySelector('#gf-ew-clear');
    if (clear) clear.addEventListener('click', () => {
      if (state.pending?.lockedGroups?.length) return toast('عضله هدف این گروه باید برای همه حرکت‌ها ثابت بماند.');
      state.selectedGroups = [];
      state.selectedId = null;
      picker?.clear();
      renderResults(root, state, ctx);
    });

    const add = root.querySelector('#gf-ew-add-selected');
    if (add) add.addEventListener('click', () => addSelected(root, state, ctx));

    const manual = root.querySelector('#gf-ew-manual');
    if (manual) manual.addEventListener('click', () => manualAdd(state));

    const start = root.querySelector('#gf-ew-start-group');
    if (start) start.addEventListener('click', () => startGroup(state, state.system, false));

    const cancel = root.querySelector('#gf-ew-cancel-group');
    if (cancel) cancel.addEventListener('click', () => cancelGroup(state));

    const giant = root.querySelector('#gf-ew-add-giant');
    if (giant) giant.addEventListener('click', () => addMoreGiant(state));

    const finish = root.querySelector('#gf-ew-finish-group');
    if (finish) finish.addEventListener('click', () => finishGroup(state));

    picker = global.GrowFitMuscleMapPicker.mount({
      container: root.querySelector('#gf-ew-map'),
      groupList: root.querySelector('#gf-ew-groups'),
      viewControls: [...root.querySelectorAll('[data-view]')],
      candidatePicker: root.querySelector('#gf-ew-candidates'),
      info: root.querySelector('#gf-ew-info'),
      registry: global.GROWFIT_MVP_DATA.registry,
      data: global.MUSCLE_MAP_ASSETS.data,
      svgs: global.MUSCLE_MAP_ASSETS.svgs,
      onChange: selection => {
        state.selectedGroups = selection.primary.slice();
        renderResults(root, state, ctx);
      }
    });

    picker.setRole('primary');
    (state.selectedGroups || []).forEach(key => picker.selectGroup(key));

    const locked = Boolean(state.pending?.lockedGroups?.length);
    if (locked) {
      const mapLock = root.querySelector('#gf-ew-map-lock');
      const groups = root.querySelector('#gf-ew-groups');
      if (mapLock) mapLock.classList.add('is-locked');
      if (groups) groups.classList.add('is-locked');
      if (clear) clear.disabled = true;
    }
    if (state.pending?.manual && state.pending.slot > 0) {
      const info = root.querySelector('#gf-ew-info');
      if (info) info.textContent = 'گروه به‌صورت دستی ساخته شده است؛ اگر حرکت را در کارت پایین صفحه وارد می‌کنی، پس از ثبت نام حرکت، جایگاه بعدی فعال می‌شود.';
    }
    renderResults(root, state, ctx);
  }

  function mount(root) {
    const ctx = context();
    if (!ctx) return;
    const { state, supported } = currentState(ctx);
    root.innerHTML = panelMarkup(ctx, state, supported);
    if (!supported.length) return;
    bindPanel(root, ctx, state, supported);
  }

  function teardown() {
    if (picker) {
      try { picker.destroy(); } catch (_) {}
      picker = null;
    }
    mountedRoot = null;
  }

  function afterRender() {
    const root = document.getElementById('gf-exercise-workspace-root');
    if (!root) {
      if (mountedRoot) teardown();
      return;
    }
    if (root === mountedRoot) return;
    teardown();
    mountedRoot = root;
    root.innerHTML = '<div class="card gf-ew-loading">در حال آماده‌سازی نقشه عضلات و کتابخانه تمرین…</div>';
    ensureEngine().then(() => {
      if (!root.isConnected) return;
      mount(root);
    }).catch(error => {
      if (!root.isConnected) return;
      root.innerHTML = `<div class="card gf-ew-error">راه‌اندازی انتخابگر تمرین ناموفق بود: ${html(error.message)} <button type="button" class="btn sm" id="gf-ew-retry">تلاش دوباره</button></div>`;
      root.querySelector('#gf-ew-retry')?.addEventListener('click', () => {
        loading = null;
        engine = null;
        mountedRoot = null;
        afterRender();
      });
    });
  }

  function installPlanGuards() {
    if (A.__gfWorkspaceGuards) return;
    A.__gfWorkspaceGuards = true;

    const originalAuto = A.auto;
    A.auto = (index, name) => {
      const exercise = curEx()[index];
      if (exercise) {
        delete exercise.schematicExerciseId;
        delete exercise.schematicVariantId;
        delete exercise.schematicSearchGroups;
      }
      const state = UI.gfExerciseWorkspace;
      const pending = state?.pending;
      if (exercise && pending && pending.ids[pending.slot] === exercise.id && String(name || '').trim()) {
        const policy = Rules.policyFor(pending.system);
        if (policy && policy.targetMode !== 'independent' && pending.slot === 0 && !pending.lockedGroups.length && state.selectedGroups?.length &&
            (!Rules.requiresSingleTarget(pending.system) || state.selectedGroups.length === 1)) {
          pending.lockedGroups = state.selectedGroups.slice();
        }
        let next = -1;
        for (let slot = pending.slot + 1; slot < pending.ids.length; slot++) {
          const candidate = curEx().find(item => item.id === pending.ids[slot]);
          if (candidate && !String(candidate.name || '').trim()) { next = slot; break; }
        }
        if (next >= 0) pending.slot = next;
        else if (pending.system === 'gs') { pending.complete = true; pending.slot = pending.ids.length; }
        else state.pending = null;
      }
      const matched = Array.isArray(LIB) && LIB.some(item => item[0] === name);
      if (typeof originalAuto === 'function' && matched) originalAuto(index, name);
      else { save(); render(); }
    };

    const originalSetSys = A.setSys;
    A.setSys = (index, key) => {
      const exercise = curEx()[index];
      if (exercise?.g && SYS[exercise.sys]?.g) {
        toast('برای حفظ ترتیب و ساختار گروه، سیستم اعضای گروه را جداگانه تغییر نده؛ گروه را حذف و دوباره بساز.');
        render();
        return;
      }
      if (typeof originalSetSys === 'function') originalSetSys(index, key);
    };

    const originalMove = A.mvEx;
    A.mvEx = (index, direction) => {
      const list = curEx();
      const exercise = list[index];
      if (!exercise) return;
      if (!exercise.g) return originalMove(index, direction);
      const members = list.map((item, position) => item.g === exercise.g ? position : -1).filter(position => position >= 0);
      const position = members.indexOf(index);
      const target = members[position + direction];
      if (target == null) return;
      [list[index], list[target]] = [list[target], list[index]];
      save();
      render();
    };

    const originalDelete = A.delEx;
    A.delEx = index => {
      const list = curEx();
      const exercise = list[index];
      if (!exercise?.g || !SYS[exercise.sys]?.g) return originalDelete(index);
      const members = list.filter(item => item.g === exercise.g);
      if (!confirm(`این حرکت عضو گروه ${exercise.g} است. کل گروه با ${members.length} حرکت حذف شود؟`)) return;
      const group = exercise.g;
      for (let position = list.length - 1; position >= 0; position--) {
        if (list[position].g === group) list.splice(position, 1);
      }
      const state = UI.gfExerciseWorkspace;
      if (state?.pending?.group === group) state.pending = null;
      save();
      render();
    };
  }

  installPlanGuards();
  global.GrowFitExerciseWorkspace = Object.freeze({ afterRender });
  afterRender();
})(globalThis);
