'use strict';
// Plain-English labels, the action picker, map check, and preset import.
// Actions come from mapping.ACTION_CATALOG. This file does not invent a second catalog.
const mapping = require('./mapping');
const { TOURBOX, controlById } = require('./layout');

const LEARN_MS = 10 * 60 * 1000;

const OP_LABEL = {
  iris: 'Iris', irisMode: 'Iris mode', gain: 'Gain', shutterStep: 'Shutter', ndFilter: 'ND',
  masterPed: 'Master ped', pictureLevel: 'Picture level', rGain: 'Red gain', bGain: 'Blue gain',
  rPed: 'Red ped', bPed: 'Blue ped', gPed: 'Green ped', chromaLevel: 'Chroma', gamma: 'Gamma',
  kneePoint: 'Knee point', kneeMode: 'Knee mode', masterDetail: 'Master detail', detail: 'Detail',
  focusMode: 'Focus mode',
};

const TARGET_PHRASE = {
  selected: 'the camera selected on the Stream Deck',
  'msu-a': 'camera A of the pair',
  'msu-b': 'camera B of the pair',
  pair: 'both cameras in the pair',
  gang: 'the ganged pair',
  all: 'every camera',
};

const GROUPS = [
  { id: 'exposure', label: 'Camera exposure' },
  { id: 'focus', label: 'Focus/zoom' },
  { id: 'presets', label: 'Presets/scenes' },
  { id: 'selection', label: 'Selection/gang' },
  { id: 'tourbox', label: 'TourBox itself' },
];

const GROUP_OF = {
  'ptz.step': 'exposure',
  'ptz.toggle': 'exposure',
  'ptz.reset': 'exposure',
  'ptz.dialPair': 'exposure',
  'ptz.resetActiveDial': 'exposure',
  'ptz.rate': 'focus',
  'ptz.oneTouchAF': 'focus',
  'ptz.presetStep': 'presets',
  'ptz.sceneStep': 'presets',
  'ptz.stop': 'selection',
  'ptz.stopAll': 'selection',
  'ptz.copyPaint': 'selection',
  'ptz.compare': 'selection',
  'tourbox.msuPair': 'selection',
  'tourbox.gangToggle': 'selection',
  'tourbox.profile': 'tourbox',
  'tourbox.bank': 'tourbox',
};

const EXPOSURE_OPS = new Set(['iris', 'gain', 'shutterStep', 'ndFilter', 'masterPed', 'pictureLevel', 'chromaLevel']);

const LAYERS = [
  { id: 'home', label: 'Home', held: [] },
  { id: 'side', label: '+Side', held: ['side'] },
  { id: 'top', label: '+Top', held: ['top'] },
  { id: 'tall', label: '+Tall', held: ['tall'] },
  { id: 'short', label: '+Short', held: ['short'] },
];

function opLabel(op) {
  if (!op) return '';
  return OP_LABEL[op] || String(op);
}

function targetPhrase(target) {
  return TARGET_PHRASE[target] || TARGET_PHRASE.selected;
}

function shortLabel(action) {
  if (!action || !action.action || action.action === 'none') return '';
  const id = action.action;
  if (id === 'ptz.step' || id === 'ptz.toggle' || id === 'ptz.reset') {
    const name = opLabel(action.op) || 'Step';
    if (id === 'ptz.reset') return `${name} reset`;
    if (id === 'ptz.toggle') return name;
    return name;
  }
  if (id === 'ptz.rate') return action.axis === 'focus' ? 'Focus' : 'Zoom';
  if (id === 'ptz.dialPair') return 'Dial pair';
  if (id === 'ptz.resetActiveDial') return 'Reset dial';
  if (id === 'ptz.oneTouchAF') return 'One-touch AF';
  if (id === 'ptz.presetStep') return action.dir < 0 ? 'Preset ◀' : 'Preset ▶';
  if (id === 'ptz.sceneStep') return action.dir < 0 ? 'Scene ◀' : 'Scene ▶';
  if (id === 'ptz.stop') return 'Stop';
  if (id === 'ptz.stopAll') return 'Stop all';
  if (id === 'ptz.copyPaint') return 'Copy paint';
  if (id === 'ptz.compare') return 'Compare';
  if (id === 'tourbox.profile') return 'Profile';
  if (id === 'tourbox.bank') return action.bank ? String(action.bank) : 'Bank';
  if (id === 'tourbox.msuPair') return action.dir < 0 ? 'Pair ◀' : 'Pair ▶';
  if (id === 'tourbox.gangToggle') return 'Gang';
  if (id === 'desk.press' || id === 'desk.step') {
    const cap = String(action.cap || '');
    const name = cap.split('.').slice(1).join(' ') || cap;
    return name || 'System';
  }
  const spec = mapping.ACTION_CATALOG.find((a) => a.id === id);
  return spec ? spec.label : '';
}

function isGuarded(action) {
  if (!action) return false;
  if (action.guarded || action.liveGuard) return true;
  if (action.action === 'ptz.sceneStep' || action.action === 'ptz.presetStep') return true;
  if ((action.action === 'ptz.step' || action.action === 'ptz.reset' || action.action === 'ptz.toggle') && EXPOSURE_OPS.has(action.op)) return true;
  return false;
}

function sentence(control, event, action) {
  if (!action || !action.action || action.action === 'none') return 'Nothing is assigned. The control does nothing.';
  const ctrl = controlById(TOURBOX, control);
  const name = (ctrl && ctrl.title) || control || 'This control';
  const what = shortLabel(action);
  const who = targetPhrase(action.target);
  const verb = event === 'turn' ? 'Turning' : (event === 'long' ? 'Holding' : 'Pressing');
  let line;
  if (event === 'turn' && (action.action === 'ptz.step' || action.action === 'ptz.rate' || action.action === 'desk.step')) {
    const thing = action.action === 'ptz.rate' ? (action.axis === 'focus' ? 'focus' : 'zoom')
      : action.action === 'desk.step' ? (what || 'the value').toLowerCase()
      : (opLabel(action.op) || 'the value').toLowerCase();
    const size = Number(action.step) > 0 ? ` Each detent moves ${action.step}.` : '';
    line = `${verb} the ${name.toLowerCase()} changes ${thing} on ${who}. Clockwise raises it. Counter-clockwise lowers it.${size}`;
  } else if (action.action === 'ptz.presetStep' || action.action === 'ptz.sceneStep') {
    const dir = action.dir < 0 ? 'previous' : 'next';
    const noun = action.action === 'ptz.sceneStep' ? 'scene' : 'preset';
    line = `${verb} the ${name.toLowerCase()} recalls the ${dir} ${noun} on ${who}.`;
  } else if (action.action === 'tourbox.profile') {
    line = `${verb} the ${name.toLowerCase()} switches the TourBox to another preset.`;
  } else if (action.action === 'tourbox.gangToggle') {
    line = `${verb} the ${name.toLowerCase()} turns gang on or off.`;
  } else if (action.action === 'tourbox.msuPair') {
    line = `${verb} the ${name.toLowerCase()} steps to the ${action.dir < 0 ? 'previous' : 'next'} camera pair.`;
  } else {
    line = `${verb} the ${name.toLowerCase()} does ${what || 'that action'} on ${who}.`;
  }
  if (isGuarded(action)) line += ' Guarded: asks before firing on air.';
  return line;
}

function sameHeld(a, b) {
  return mapping.heldKey(a) === mapping.heldKey(b);
}

function findRow(profile, control, held) {
  return ((profile && profile.bindings) || []).find((b) => b.control === control && sameHeld(b.held, held)) || null;
}

// What the picture should print for one control on one layer chip.
function layerView(profile, control, held) {
  const direct = findRow(profile, control, held);
  const slots = ['turn', 'press', 'long'].filter((ev) => {
    const spec = controlById(TOURBOX, control);
    return spec && spec.gestures.includes(ev);
  });
  const tags = slots.map((ev) => {
    const action = direct && direct[ev];
    return { event: ev, label: shortLabel(action) || '' };
  }).filter((t) => t.label);
  if (tags.length) {
    return { source: 'layer', label: tags.map((t) => t.label).join(' · '), tags, fromHome: false };
  }
  if ((held || []).length) {
    const home = findRow(profile, control, []);
    const homeTags = slots.map((ev) => ({ event: ev, label: shortLabel(home && home[ev]) || '' })).filter((t) => t.label);
    if (homeTags.length) {
      return { source: 'home', label: homeTags.map((t) => t.label).join(' · '), tags: homeTags, fromHome: true };
    }
  }
  return { source: 'empty', label: '', tags: [], fromHome: false };
}

function pickerRows(catalog) {
  const cat = catalog || mapping.catalog();
  const rows = [];
  for (const action of cat.actions || []) {
    if (!action || action.id === 'none') continue;
    const group = GROUP_OF[action.id] || 'tourbox';
    const groupLabel = (GROUPS.find((g) => g.id === group) || {}).label || 'TourBox itself';
    if ((action.fields || []).includes('op')) {
      for (const op of cat.ops || []) {
        rows.push({
          action: action.id, op, group, groupLabel,
          label: `${opLabel(op)} · ${action.label}`,
          search: `${op} ${opLabel(op)} ${action.label} ${action.id} ${groupLabel}`.toLowerCase(),
        });
      }
    } else {
      rows.push({
        action: action.id, group, groupLabel,
        label: action.label,
        search: `${action.label} ${action.id} ${groupLabel}`.toLowerCase(),
      });
    }
  }
  return rows;
}

function filterRows(rows, query) {
  const q = String(query || '').trim().toLowerCase();
  if (!q) return rows;
  return rows.filter((r) => r.search.includes(q));
}

function actionKey(action) {
  if (!action || !action.action) return '';
  const copy = {};
  for (const k of Object.keys(action).sort()) {
    if (action[k] !== undefined && action[k] !== null && action[k] !== '') copy[k] = action[k];
  }
  return JSON.stringify(copy);
}

function checkMap(profile, held, ctx = {}) {
  const layer = mapping.normHeld(held);
  const issues = [];
  const seen = new Map();
  const cameras = ctx.cameras || ctx.cameraList || [];
  const liveIds = new Set((ctx.liveIds || cameras.filter((c) => c && c.tally).map((c) => c.id)));
  const selectedLive = !!ctx.live;
  const msu = ctx.msu || {};
  for (const control of (ctx.controls || TOURBOX.controls)) {
    const view = layerView(profile, control.id, layer);
    if (!view.label && !view.fromHome) {
      issues.push({ kind: 'empty', control: control.id, text: `${control.title} has nothing assigned on this layer.` });
    }
    const row = findRow(profile, control.id, layer) || (view.fromHome ? findRow(profile, control.id, []) : null);
    if (!row) continue;
    for (const ev of ['turn', 'press', 'long']) {
      const action = row[ev];
      if (!action) continue;
      const key = actionKey(action);
      if (!seen.has(key)) seen.set(key, []);
      seen.get(key).push({ control: control.id, event: ev, title: control.title });
      const target = action.target || 'selected';
      if (target === 'msu-a' && !msu.a) issues.push({ kind: 'missing', control: control.id, text: `${control.title} aims at camera A, and this show has no camera A.` });
      if (target === 'msu-b' && !msu.b) issues.push({ kind: 'missing', control: control.id, text: `${control.title} aims at camera B, and this show has no camera B.` });
      if ((target === 'pair' || target === 'gang') && !msu.a && !msu.b && !cameras.length) {
        issues.push({ kind: 'missing', control: control.id, text: `${control.title} aims at a pair, and this show has no cameras.` });
      }
      if (isGuarded(action)) {
        const onAir = target === 'selected' ? selectedLive : liveIds.size > 0 && (target === 'all' || target === 'gang' || target === 'pair');
        if (onAir) issues.push({ kind: 'live', control: control.id, text: `${control.title} would ask before it fires, because a camera is on air.` });
      }
    }
  }
  for (const [, list] of seen) {
    const uniq = [];
    const got = new Set();
    for (const item of list) {
      if (got.has(item.control)) continue;
      got.add(item.control);
      uniq.push(item);
    }
    if (uniq.length >= 2) {
      const names = uniq.map((i) => i.title).join(' and ');
      issues.push({ kind: 'double', control: uniq[0].control, controls: uniq.map((i) => i.control), text: `${names} do the same thing.` });
    }
  }
  return issues;
}

function cleanRules(list) {
  const out = [];
  for (const raw of list || []) {
    if (!raw || typeof raw !== 'object') continue;
    if (raw.when === 'manual') out.push({ when: 'manual' });
    else if (raw.when === 'deck-page' && raw.page) out.push({ when: 'deck-page', page: String(raw.page).slice(0, 80) });
    else if (raw.when === 'camera' && raw.camera) out.push({ when: 'camera', camera: String(raw.camera).slice(0, 80) });
    else if (raw.when === 'msu-pair') out.push({ when: 'msu-pair', on: !!raw.on });
  }
  return out.slice(0, 8);
}

function importProfile(raw) {
  const warnings = [];
  const src = raw && typeof raw === 'object' ? raw : {};
  const bindings = [];
  for (const row of src.bindings || []) {
    if (!row || typeof row !== 'object') continue;
    const next = { control: row.control, held: row.held };
    let keep = false;
    for (const ev of ['turn', 'press', 'long']) {
      if (!row[ev]) continue;
      const action = row[ev].action;
      if (!action || action === 'none') continue;
      if (!mapping.ACTION_CATALOG.some((a) => a.id === action)) {
        warnings.push(`${row.control || 'control'} ${ev}: unknown action "${action}" was skipped`);
        continue;
      }
      next[ev] = row[ev];
      keep = true;
    }
    if (keep || row.control) bindings.push(next);
  }
  const cleaned = mapping.cleanBindings(bindings);
  if (!(src.bindings || []).length) warnings.push('This file has no assignments.');
  return {
    profile: {
      version: 1,
      id: src.id,
      name: src.name || 'Imported preset',
      system: 'ptz',
      rules: cleanRules(src.rules),
      bindings: cleaned,
    },
    warnings,
  };
}

function learnExpired(since, now, limit = LEARN_MS) {
  const t = Number(since) || 0;
  if (!t) return false;
  return (Number(now) || 0) - t >= limit;
}

function plainPortError(err) {
  const s = String(err || '');
  if (!s) return err || null;
  if (/busy|ebusy|resource busy|locked|in use|eacces|permission denied|access denied/i.test(s)) {
    return 'TourBox Console has the port; quit it, then CLAIM';
  }
  return err;
}

function speedTag(action) {
  if (!action || !action.action || action.action === 'none') return '';
  return action.velocity === false ? 'SLOW' : 'SPEED';
}

// Console 2.2.4 groups. One turn binding is both directions: clockwise raises,
// counter-clockwise lowers. There is no second CCW/CW action.
const CONSOLE_SECTIONS = Object.freeze([
  {
    id: 'rotating',
    title: 'Rotating Section',
    rows: Object.freeze([
      { id: 'knob', control: 'knob', gesture: 'turn', rotary: true, group: 'Knob', title: 'Knob' },
      { id: 'knob-press', control: 'knob', gesture: 'press', rotary: false, group: 'Knob', title: 'Press' },
      { id: 'scroll', control: 'scroll', gesture: 'turn', rotary: true, group: 'Scroll', title: 'Scroll' },
      { id: 'scroll-press', control: 'scroll', gesture: 'press', rotary: false, group: 'Scroll', title: 'Press' },
      { id: 'dial', control: 'dial', gesture: 'turn', rotary: true, group: 'Dial', title: 'Dial' },
      { id: 'dial-press', control: 'dial', gesture: 'press', rotary: false, group: 'Dial', title: 'Press' },
    ]),
  },
  {
    id: 'prime',
    title: 'Prime Four Section',
    rows: Object.freeze([
      { id: 'side', control: 'side', gesture: 'press', rotary: false, group: 'Side', title: 'Side' },
      { id: 'top', control: 'top', gesture: 'press', rotary: false, group: 'Top', title: 'Top' },
      { id: 'tall', control: 'tall', gesture: 'press', rotary: false, group: 'Tall', title: 'Tall' },
      { id: 'short', control: 'short', gesture: 'press', rotary: false, group: 'Short', title: 'Short' },
    ]),
  },
  {
    id: 'kit',
    title: 'Kit Section',
    rows: Object.freeze([
      { id: 'tour', control: 'tour', gesture: 'press', rotary: false, group: 'Tour', title: 'Tour' },
      { id: 'up', control: 'up', gesture: 'press', rotary: false, group: 'Up', title: 'Up' },
      { id: 'down', control: 'down', gesture: 'press', rotary: false, group: 'Down', title: 'Down' },
      { id: 'left', control: 'left', gesture: 'press', rotary: false, group: 'Left', title: 'Left' },
      { id: 'right', control: 'right', gesture: 'press', rotary: false, group: 'Right', title: 'Right' },
      { id: 'c1', control: 'c1', gesture: 'press', rotary: false, group: 'C1', title: 'C1' },
      { id: 'c2', control: 'c2', gesture: 'press', rotary: false, group: 'C2', title: 'C2' },
    ]),
  },
]);

function consoleSections(profile) {
  return CONSOLE_SECTIONS.map((section) => {
    const groups = [];
    for (const row of section.rows) {
      let group = groups.find((g) => g.group === row.group);
      if (!group) {
        group = { group: row.group, rows: [] };
        groups.push(group);
      }
      group.rows.push(row);
    }
    const rows = [];
    for (const group of groups) {
      for (const layer of LAYERS) {
        for (const row of group.rows) {
          const binding = findRow(profile, row.control, layer.held);
          const action = binding && binding[row.gesture];
          const text = shortLabel(action);
          const unset = !text;
          const shown = text || 'Not set';
          const home = layer.id === 'home';
          const title = home ? row.title : (row.title === 'Press' ? `${layer.label} · Press` : `${layer.label} · ${row.group}`);
          const hold = row.gesture === 'press' ? shortLabel(binding && binding.long) : '';
          rows.push({
            key: `${row.id}:${layer.id}`,
            control: row.control,
            gesture: row.gesture,
            rotary: !!row.rotary,
            group: row.group,
            title,
            layer: layer.id,
            layerLabel: layer.label,
            held: layer.held.slice(),
            action: shown,
            ccw: row.rotary ? shown : '',
            cw: row.rotary ? shown : '',
            speed: row.rotary ? speedTag(action) : '',
            hold: hold || '',
            unset,
          });
        }
      }
    }
    return { id: section.id, title: section.title, rows };
  });
}

module.exports = {
  LEARN_MS, OP_LABEL, GROUPS, GROUP_OF, LAYERS, EXPOSURE_OPS, CONSOLE_SECTIONS,
  opLabel, targetPhrase, shortLabel, isGuarded, sentence, layerView, findRow,
  pickerRows, filterRows, checkMap, cleanRules, importProfile, learnExpired, plainPortError, actionKey,
  speedTag, consoleSections,
};
