/* GrowFit Muscle Map Core — v1.0.0
 * Adapted from the supplied prototype with dynamic registry validation and three exercise roles.
 * No medical, activation-intensity, or diagnostic claims are made by this renderer.
 */
(function (global) {
  'use strict';
  const NS = 'http://www.w3.org/2000/svg';
  const ROLE_ORDER = ['stabilizer', 'secondary', 'primary']; // later roles override earlier roles on shared regions
  const ROLE_PRIORITY = Object.freeze({ stabilizer: 1, secondary: 2, primary: 3 });
  const defaults = Object.freeze({
    primary: '#EF4444',
    secondary: '#38BDF8',
    stabilizer: '#A78BFA',
    inspection: '#FBBF24',
    opacity: 0.70
  });
  let nextInstance = 0;

  function inputError(code, message, parameters = {}) {
    return Object.assign(new Error(message), { code, parameters });
  }

  function expandGroup(data, name, stack = []) {
    if (!data || !data.groups || !Object.hasOwn(data.groups, name)) {
      throw inputError('unknown_group', `Unknown map group: ${name}`, { name });
    }
    if (stack.includes(name)) throw inputError('group_cycle', `Cycle in renderMembers: ${[...stack, name].join(' -> ')}`, { name });
    const group = data.groups[name];
    const ids = [...(group.regionIds || [])];
    for (const member of group.renderMembers || []) ids.push(...expandGroup(data, member, [...stack, name]));
    return [...new Set(ids)];
  }

  function validateRegistry(data) {
    if (!data || typeof data !== 'object' || Array.isArray(data)) throw new Error('Muscle map data must be an object.');
    if (!data.schemaVersion || !/^\d+\.\d+\.\d+$/.test(data.schemaVersion)) throw new Error('Invalid map schemaVersion.');
    if (!data.groups || typeof data.groups !== 'object' || Array.isArray(data.groups)) throw new Error('Map groups are missing.');
    if (!data.regions || typeof data.regions !== 'object' || Array.isArray(data.regions)) throw new Error('Map regions are missing.');
    if (!Object.keys(data.groups).length) throw new Error('Map registry has no groups.');

    const svgIds = new Set();
    for (const [id, region] of Object.entries(data.regions)) {
      if (!region || typeof region !== 'object') throw new Error(`Invalid region: ${id}`);
      if (id !== region.svgId || svgIds.has(region.svgId)) throw new Error(`Invalid or duplicate SVG ID: ${id}`);
      svgIds.add(region.svgId);
      if (!['front', 'back'].includes(region.view)) throw new Error(`Invalid view for region: ${id}`);
      if (!['left', 'right', 'midline'].includes(region.side)) throw new Error(`Invalid side for region: ${id}`);
      if (!['surface', 'deep_projection', 'joint_region'].includes(region.kind)) throw new Error(`Invalid kind for region: ${id}`);
      if (!Array.isArray(region.groups)) throw new Error(`Region groups must be an array: ${id}`);
      for (const group of region.groups) if (!Object.hasOwn(data.groups, group)) throw new Error(`Unknown group ${group} in region ${id}`);
    }

    for (const name of Object.keys(data.groups)) {
      const ids = expandGroup(data, name);
      if (!ids.length) throw new Error(`Group has no regions: ${name}`);
      for (const id of ids) if (!Object.hasOwn(data.regions, id)) throw new Error(`Unknown region ${id} in group ${name}`);
    }
    return true;
  }

  function normalizeConfig(config = {}) {
    if (!config || typeof config !== 'object' || Array.isArray(config)) throw inputError('config_object', 'Configuration must be an object.');
    const input = {
      primary: config.primary ?? [],
      secondary: config.secondary ?? [],
      stabilizer: config.stabilizer ?? [],
      side: config.side ?? 'both',
      view: config.view ?? 'both'
    };
    if (!['both', 'left', 'right'].includes(input.side)) throw inputError('invalid_side', 'side must be both, left, or right.');
    if (!['both', 'front', 'back'].includes(input.view)) throw inputError('invalid_view', 'view must be both, front, or back.');
    for (const role of ['primary', 'secondary', 'stabilizer']) {
      if (!Array.isArray(input[role])) throw inputError('role_array', `${role} must be an array.`, { role });
      if (input[role].some(name => typeof name !== 'string')) throw inputError('group_string', `${role} group names must be strings.`, { role });
      input[role] = [...new Set(input[role])];
    }
    return input;
  }

  function resolve(data, config = {}) {
    const input = normalizeConfig(config);
    const resolved = new Map();
    for (const role of ROLE_ORDER) {
      for (const name of input[role]) {
        for (const id of expandGroup(data, name)) {
          const region = data.regions[id];
          if (input.side !== 'both' && region.side !== input.side && region.side !== 'midline') continue;
          if (input.view !== 'both' && region.view !== input.view) continue;
          const previous = resolved.get(id);
          const groups = new Set([...(previous?.groups || []), name]);
          const chosenRole = !previous || ROLE_PRIORITY[role] >= ROLE_PRIORITY[previous.role] ? role : previous.role;
          resolved.set(id, { ...region, id, role: chosenRole, relatedGroups: [...groups].sort() });
        }
      }
    }
    return {
      input,
      regions: [...resolved.values()].sort((a, b) => a.id.localeCompare(b.id, 'en'))
    };
  }

  function svgElement(name, attributes = {}) {
    const element = document.createElementNS(NS, name);
    for (const [key, value] of Object.entries(attributes)) element.setAttribute(key, String(value));
    return element;
  }

  function prefixIds(svg, prefix) {
    const ids = new Map([...svg.querySelectorAll('[id]')].map(element => [element.id, `${prefix}${element.id}`]));
    for (const element of [svg, ...svg.querySelectorAll('*')]) {
      for (const attribute of [...element.attributes]) {
        let value = attribute.value;
        if (attribute.name === 'id' && ids.has(value)) value = ids.get(value);
        else if (['href', 'xlink:href'].includes(attribute.name) && value.startsWith('#')) value = `#${ids.get(value.slice(1)) || value.slice(1)}`;
        else if (['aria-labelledby', 'aria-describedby'].includes(attribute.name)) value = value.split(' ').map(id => ids.get(id) || id).join(' ');
        else value = value.replace(/url\(#([^)]+)\)/g, (match, id) => `url(#${ids.get(id) || id})`);
        element.setAttribute(attribute.name, value);
      }
    }
    return ids;
  }

  class MuscleMap {
    constructor(container, { data, svgs, onInspect } = {}) {
      validateRegistry(data);
      if (!container || !svgs || !svgs.front || !svgs.back) throw new Error('Map container and front/back SVG assets are required.');
      this.container = container;
      this.data = data;
      this.onInspect = onInspect;
      this.instanceId = `gf-muscle-map-${++nextInstance}-`;
      this.views = {};
      this.colors = { ...defaults };
      this.inspection = null;
      this.debug = false;
      container.classList.add('gf-muscle-map');
      container.replaceChildren();

      for (const view of ['front', 'back']) {
        const parsed = new DOMParser().parseFromString(svgs[view], 'image/svg+xml');
        if (parsed.querySelector('parsererror')) throw new Error(`Invalid SVG asset: ${view}`);
        const svg = document.importNode(parsed.documentElement, true);
        const ids = prefixIds(svg, this.instanceId);
        const frame = document.createElement('figure');
        frame.className = 'gf-anatomy-view';
        frame.dataset.view = view;
        const caption = document.createElement('figcaption');
        caption.textContent = view === 'front' ? 'نمای جلو' : 'نمای پشت';
        frame.append(svg, caption);
        container.append(frame);
        const entry = { svg, frame, ids };
        this.views[view] = entry;
        for (const [id, region] of Object.entries(data.regions)) {
          if (region.view === view && !ids.has(region.svgId)) throw new Error(`SVG region is missing: ${id}`);
        }
        if (!svg.querySelector('[data-primary-union]') || !svg.querySelector('[data-secondary-union]') || !svg.querySelector('[data-primary-cutout]') || !svg.querySelector('[data-notations]')) {
          throw new Error(`SVG overlay anchors are missing: ${view}`);
        }
      }
      this.update({});
    }

    setColors(colors = {}) {
      for (const role of ['primary', 'secondary', 'stabilizer', 'inspection']) {
        if (colors[role] !== undefined && !/^#[0-9a-f]{6}$/i.test(colors[role])) throw new Error(`Invalid ${role} color; expected #RRGGBB.`);
      }
      if (colors.opacity !== undefined && (!Number.isFinite(colors.opacity) || colors.opacity < 0 || colors.opacity > 1)) throw new Error('Opacity must be between 0 and 1.');
      this.colors = { ...this.colors, ...colors };
      for (const { svg } of Object.values(this.views)) {
        for (const role of ['primary', 'secondary', 'stabilizer', 'inspection']) svg.style.setProperty(`--${role}-color`, this.colors[role]);
        svg.style.setProperty('--highlight-opacity', this.colors.opacity);
      }
    }

    update(config = {}) {
      return this.renderResolved(resolve(this.data, config));
    }

    renderResolved(next) {
      this.state = next;
      for (const [view, entry] of Object.entries(this.views)) {
        entry.frame.hidden = next.input.view !== 'both' && next.input.view !== view;
        const byRole = Object.fromEntries(['primary', 'secondary', 'stabilizer'].map(role => [role, next.regions.filter(region => region.view === view && region.role === role)]));
        const makeUse = (region, attributes = {}) => svgElement('use', { href: `#${entry.ids.get(region.svgId)}`, ...attributes });
        entry.svg.querySelector('[data-primary-union]').replaceChildren(...byRole.primary.map(region => makeUse(region)));
        entry.svg.querySelector('[data-secondary-union]').replaceChildren(...byRole.secondary.map(region => makeUse(region)));
        entry.svg.querySelector('[data-primary-cutout]').replaceChildren(...byRole.primary.map(region => makeUse(region)));
        const notation = entry.svg.querySelector('[data-notations]');
        notation.replaceChildren();
        for (const region of [...byRole.secondary, ...byRole.primary]) {
          if (region.kind === 'surface') continue;
          const dash = region.kind === 'joint_region' ? '4 9' : '13 9';
          notation.append(
            makeUse(region, { fill: 'none', stroke: '#17212b', 'stroke-width': 5, 'stroke-dasharray': dash }),
            makeUse(region, { fill: 'none', stroke: '#f8fafc', 'stroke-width': 2.4, 'stroke-dasharray': dash })
          );
        }
        for (const region of (next.stretchRegions || []).filter(region => region.view === view)) {
          notation.append(makeUse(region, { fill: 'none', stroke: '#0d9488', 'stroke-width': 6, 'stroke-dasharray': '12 5' }));
        }
        for (const region of byRole.stabilizer) {
          const dash = region.kind === 'surface' ? '7 5' : '3 6';
          notation.append(makeUse(region, { fill: 'none', stroke: 'var(--stabilizer-color, #A78BFA)', 'stroke-width': 5, 'stroke-dasharray': dash, 'stroke-linecap': 'round' }));
        }
      }
      this.renderInspection();
      this.setColors();
      return next;
    }

    inspect(groupOrRegion = null) {
      if (groupOrRegion && !Object.hasOwn(this.data.groups, groupOrRegion) && !Object.hasOwn(this.data.regions, groupOrRegion)) {
        throw new Error(`Unknown map inspection target: ${groupOrRegion}`);
      }
      this.inspection = groupOrRegion;
      this.renderInspection();
      this.onInspect?.(groupOrRegion);
    }

    setDebug(enabled) { this.debug = Boolean(enabled); this.renderInspection(); }

    renderInspection() {
      const selected = this.inspection
        ? new Set(Object.hasOwn(this.data.groups, this.inspection) ? expandGroup(this.data, this.inspection) : [this.inspection])
        : new Set();
      for (const [view, entry] of Object.entries(this.views)) {
        const layer = entry.svg.querySelector('[data-inspection]');
        const debug = entry.svg.querySelector('[data-debug]');
        layer.replaceChildren();
        debug.replaceChildren();
        for (const [id, region] of Object.entries(this.data.regions)) {
          if (region.view !== view || (this.state.input.side !== 'both' && region.side !== this.state.input.side && region.side !== 'midline')) continue;
          const href = `#${entry.ids.get(region.svgId)}`;
          if (selected.has(id)) layer.append(svgElement('use', { href, fill: 'none', stroke: 'var(--inspection-color, #FBBF24)', 'stroke-width': 5 }));
          if (!this.debug) continue;
          debug.append(svgElement('use', { href, fill: 'none', stroke: '#b7c6b4', 'stroke-width': 1.7, 'stroke-dasharray': region.kind === 'surface' ? 'none' : '8 6' }));
          const text = svgElement('text', { x: region.label[0], y: region.label[1], 'text-anchor': 'middle', 'font-size': 11, 'font-family': 'monospace', fill: '#fff', stroke: '#17212b', 'stroke-width': 3, 'paint-order': 'stroke' });
          text.textContent = id;
          debug.append(text);
        }
      }
    }

    exportSVG(view = this.state.input.view) {
      if (!['front', 'back', 'both'].includes(view)) throw new Error('Unknown export view.');
      const pair = svgElement('svg', { xmlns: NS, width: view === 'both' ? 2000 : 1000, height: 1600, viewBox: `0 0 ${view === 'both' ? 2000 : 1000} 1600` });
      let x = 0;
      for (const name of ['front', 'back']) {
        if (view !== 'both' && view !== name) continue;
        const svg = this.views[name].svg.cloneNode(true);
        svg.setAttribute('x', x);
        svg.setAttribute('width', '1000');
        svg.setAttribute('height', '1600');
        pair.append(svg);
        x += 1000;
      }
      return new XMLSerializer().serializeToString(pair);
    }
  }

  global.GrowFitMuscleMapCore = Object.freeze({ MuscleMap, resolve, expandGroup, validateRegistry, normalizeConfig, defaults, rolePriority: ROLE_PRIORITY });
})(globalThis);
