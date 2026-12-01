/* GrowFit Muscle Map Picker — accessible group/role selection and shared-region disambiguation. */
(function (global) {
  'use strict';
  const roleLabels = { primary: 'اصلی', secondary: 'کمکی', stabilizer: 'تثبیت‌کننده' };
  const roleOrder = ['primary', 'secondary', 'stabilizer'];

  function groupsForRegion(data, regionId) {
    return [...(data.regions[regionId]?.groups || [])];
  }

  function mount({ container, groupList, roleControls, viewControls, candidatePicker, info, registry, data, svgs, onChange, onInspect } = {}) {
    if (!global.GrowFitMuscleMapCore) throw new Error('GrowFitMuscleMapCore must be loaded before the picker.');
    if (!registry || !Array.isArray(registry.groups)) throw new Error('Canonical muscle registry is required.');
    const metaByKey = new Map(registry.groups.map(item => [item.mapGroupKey, item]));
    const map = new global.GrowFitMuscleMapCore.MuscleMap(container, { data, svgs });
    const selected = { primary: new Set(), secondary: new Set(), stabilizer: new Set() };
    let activeRole = 'primary';
    let view = 'both';
    let side = 'both';
    let pendingRegion = candidatePicker || null;

    function names(keys) {
      return keys.map(key => metaByKey.get(key)?.name?.fa || key);
    }

    function snapshot() {
      return {
        primary: [...selected.primary],
        secondary: [...selected.secondary],
        stabilizer: [...selected.stabilizer],
        activeRole,
        view,
        side
      };
    }

    function announce(message) {
      if (info) info.textContent = message;
    }

    function emit() {
      const state = snapshot();
      const resolved = map.update({ primary: state.primary, secondary: state.secondary, stabilizer: state.stabilizer, view, side });
      renderGroups();
      onChange?.(state, resolved);
      const total = state.primary.length + state.secondary.length + state.stabilizer.length;
      announce(total ? `عضلات انتخاب‌شده: ${total} گروه. نقش فعال: ${roleLabels[activeRole]}.` : 'هنوز گروه عضلانی انتخاب نشده است.');
    }

    function renderGroups() {
      if (!groupList) return;
      groupList.replaceChildren();
      for (const item of registry.groups) {
        const key = item.mapGroupKey;
        const role = roleOrder.find(r => selected[r].has(key));
        const special = !item.relationEligible;
        const button = document.createElement('button');
        button.type = 'button';
        button.className = `gf-muscle-option${role ? ' is-selected role-' + role : ''}${special ? ' is-special' : ''}`;
        button.dataset.group = key;
        button.setAttribute('aria-pressed', String(Boolean(role)));
        button.disabled = false;
        const name = document.createElement('span');
        name.className = 'gf-muscle-option-name';
        name.textContent = item.name?.fa || key;
        const meta = document.createElement('small');
        meta.textContent = special ? (item.entityType === 'composite_group' ? 'ترکیبی · فقط نمایش/فیلتر' : 'ناحیه مفصلی · بدون نقش عضلانی') : (role ? `عضله ${roleLabels[role]}` : 'انتخاب برای ' + roleLabels[activeRole]);
        button.append(name, meta);
        if (!button.disabled) button.addEventListener('click', () => {
          if (special) {
            map.inspect(key);
            announce(item.descriptionFa || item.name.fa);
            return;
          }
          toggleGroup(key);
        });
        groupList.append(button);
      }
    }

    function setRole(next) {
      if (!roleOrder.includes(next)) return;
      activeRole = next;
      if (roleControls) roleControls.forEach(button => button.setAttribute('aria-pressed', String(button.dataset.role === activeRole)));
      announce(`نقش انتخاب فعال: ${roleLabels[activeRole]}.`);
    }

    function toggleGroup(key) {
      const item = metaByKey.get(key);
      if (!item) return;
      if (!item.relationEligible) {
        map.inspect(key);
        announce(item.descriptionFa || item.name.fa);
        return;
      }
      map.inspect(null);
      const wasSelected = selected[activeRole].has(key);
      for (const role of roleOrder) selected[role].delete(key);
      if (!wasSelected) selected[activeRole].add(key);
      emit();
    }

    function chooseRegionGroup(key) {
      if (!pendingRegion) return;
      pendingRegion.hidden = true;
      const chosen = pendingRegion.dataset.regionId;
      pendingRegion.dataset.regionId = '';
      if (key) {
        toggleGroup(key);
        const region = data.regions[chosen];
        announce(`گروه انتخاب‌شده: ${metaByKey.get(key)?.name?.fa || key}`);
      }
    }

    function showCandidates(regionId, candidates) {
      if (!pendingRegion) return;
      pendingRegion.replaceChildren();
      pendingRegion.dataset.regionId = regionId;
      const title = document.createElement('strong');
      title.textContent = 'این ناحیه در چند گروه آناتومیک مشترک است؛ گروه موردنظر را انتخاب کن.';
      pendingRegion.append(title);
      candidates.forEach(key => {
        const button = document.createElement('button');
        button.type = 'button';
        button.textContent = metaByKey.get(key)?.name?.fa || key;
        button.addEventListener('click', () => chooseRegionGroup(key));
        pendingRegion.append(button);
      });
      const cancel = document.createElement('button');
      cancel.type = 'button';
      cancel.className = 'gf-candidate-cancel';
      cancel.textContent = 'انصراف';
      cancel.addEventListener('click', () => chooseRegionGroup(''));
      pendingRegion.append(cancel);
      pendingRegion.hidden = false;
    }

    for (const [viewName, entry] of Object.entries(map.views)) {
      entry.svg.setAttribute('role', 'group');
      entry.svg.setAttribute('aria-label', viewName === 'front' ? 'نقشه تعاملی نمای جلو' : 'نقشه تعاملی نمای پشت');
      const layer = document.createElementNS('http://www.w3.org/2000/svg', 'g');
      layer.classList.add('gf-explorer-regions');
      entry.svg.append(layer);
      const regions = Object.entries(data.regions).filter(([, region]) => region.view === viewName);
      const sizes = new Map();
      for (const [id, region] of regions) {
        const path = entry.svg.querySelector(`#${CSS.escape(entry.ids.get(region.svgId))}`);
        if (!path) throw new Error(`Selectable SVG region not found: ${id}`);
        const box = path.getBBox();
        sizes.set(id, box.width * box.height);
      }
      // Draw large hit areas first; smaller contours remain clickable above them.
      regions.sort(([a], [b]) => sizes.get(b) - sizes.get(a));
      for (const [id, region] of regions) {
        const use = document.createElementNS('http://www.w3.org/2000/svg', 'use');
        use.setAttribute('href', `#${entry.ids.get(region.svgId)}`);
        use.setAttribute('fill', 'rgba(0,0,0,0.001)');
        use.setAttribute('stroke', 'transparent');
        use.setAttribute('pointer-events', 'all');
        use.dataset.regionId = id;
        use.setAttribute('tabindex', '0');
        use.setAttribute('role', 'button');
        use.setAttribute('aria-label', `ناحیه آناتومیک، ${region.view === 'front' ? 'نمای جلو' : 'نمای پشت'}، ${region.side === 'left' ? 'سمت چپ' : region.side === 'right' ? 'سمت راست' : 'مرکز'}${region.kind === 'deep_projection' ? '، نمایش عمقی' : region.kind === 'joint_region' ? '، ناحیه مفصلی' : ''}`);
        layer.append(use);
      }
      const activate = event => {
        const target = event.target.closest('[data-region-id]');
        if (!target) return;
        // Several anatomical contours can occupy the same screen point (e.g. trapezius/rhomboid).
        // Collect the complete hit stack so the user is never forced into the first SVG layer.
        const hitIds = [...new Set(((Number.isFinite(event.clientX) && Number.isFinite(event.clientY)) ? (document.elementsFromPoint?.(event.clientX, event.clientY) || [target]) : [target])
          .map(element => element.closest?.('[data-region-id]')?.dataset.regionId)
          .filter(Boolean))];
        if (!hitIds.includes(target.dataset.regionId)) hitIds.unshift(target.dataset.regionId);
        const regionId = hitIds[0];
        const region = data.regions[regionId];
        const candidates = [...new Set(hitIds.flatMap(id => groupsForRegion(data, id)))]
          .filter(key => metaByKey.get(key)?.relationEligible);
        if (!candidates.length) {
          map.inspect(regionId);
          announce(region?.kind === 'joint_region' ? 'این ناحیه مفصلی است و به‌عنوان عضله ثبت نمی‌شود.' : 'این ناحیه فقط برای نمایش آناتومیک است و نقش عضلانی قابل تخصیص ندارد.');
          onInspect?.(regionId, region);
          return;
        }
        if (candidates.length > 1) {
          showCandidates(regionId, candidates);
          return;
        }
        toggleGroup(candidates[0]);
      };
      layer.addEventListener('click', activate);
      layer.addEventListener('keydown', event => {
        if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); activate(event); }
      });
    }

    if (roleControls) roleControls.forEach(button => button.addEventListener('click', () => setRole(button.dataset.role)));
    if (viewControls) viewControls.forEach(button => button.addEventListener('click', () => {
      if (!['both', 'front', 'back'].includes(button.dataset.view)) return;
      view = button.dataset.view;
      viewControls.forEach(b => b.setAttribute('aria-pressed', String(b === button)));
      emit();
    }));

    const clear = () => {
      for (const role of roleOrder) selected[role].clear();
      map.inspect(null);
      emit();
    };
    renderGroups();
    emit();
    return {
      map,
      clear,
      setRole,
      getSelection: snapshot,
      selectGroup: toggleGroup,
      selectSide(next) { if (['both', 'left', 'right'].includes(next)) { side = next; emit(); } },
      destroy() { container.replaceChildren(); if (groupList) groupList.replaceChildren(); }
    };
  }

  global.GrowFitMuscleMapPicker = Object.freeze({ mount, groupsForRegion });
})(globalThis);
