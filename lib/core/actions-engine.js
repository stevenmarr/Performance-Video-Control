'use strict';
// One catalog of actions, variables and feedbacks for every system that is
// wired on the desk. Companion reads this on connect (GET /api/core/catalog)
// and subscribes to live values through the existing /api/core snapshot
// (GET /api/core?since=<rev>&timeout=<ms>). The module does not keep its own
// copy of the list. lib/core/sdk.js uses the same action ids.

const GROUPS = {
  ptz: 'camera',
  rs6: 'high-res switcher',
  e2: 'high-res switcher',
  pixelhue: 'high-res switcher',
  atem: 'production switcher',
};

const num = (id, label, def) => ({ id, type: 'number', label, default: def });
const str = (id, label, def = '') => ({ id, type: 'string', label, default: def });
const meOpt = num('me', 'M/E', 1);
const styleOpt = {
  id: 'style', type: 'dropdown', label: 'Type', default: 'MIX',
  choices: ['MIX', 'DIP', 'WIPE', 'DVE', 'STING'].map((id) => ({ id, label: id })),
};

// Merged ATEM list: sdk.js (cut, auto, program, preview, macro run/stop),
// the native button catalog, the Companion module's direct actions, and the
// + XL encoder roles (type, wipe, rate). Every transition op takes an M/E.
const ATEM_ROWS = [
  ['cut', 'Cut', 'hot', { text: 'CUT', options: [meOpt] }],
  ['auto', 'Auto transition', 'hot', { text: 'TRANS', options: [meOpt] }],
  ['program', 'Program source', 'program', { options: [num('source', 'Source', 1), meOpt] }],
  ['preview', 'Preview source', 'preview', { options: [num('source', 'Source', 1), meOpt] }],
  ['ftb', 'Fade to black', 'hot', { text: 'FTB', confirm: true, options: [meOpt] }],
  ['style', 'Transition type', 'toggle', { options: [styleOpt, meOpt], description: 'Set the transition type on an M/E: MIX, DIP, WIPE, DVE or STING.' }],
  ['styleUp', 'Transition type up', 'toggle', { options: [meOpt], element: 'encoder', event: 'turn', command: 'styleUp', description: 'Next transition type on this M/E.' }],
  ['styleDown', 'Transition type down', 'toggle', { options: [meOpt], element: 'encoder', event: 'turn', command: 'styleDown', description: 'Previous transition type on this M/E.' }],
  ['transitionRate', 'Transition rate', 'toggle', { options: [num('rate', 'Frames', 30), meOpt], element: 'encoder', event: 'turn', description: 'Set the rate for the transition type selected on this M/E. The next AUTO uses it.' }],
  ['transitionRateUp', 'Transition rate up', 'toggle', { options: [meOpt, num('delta', 'Steps', 1)], element: 'encoder', event: 'turn', description: 'Raise the rate of the transition type selected on this M/E.' }],
  ['transitionRateDown', 'Transition rate down', 'toggle', { options: [meOpt, num('delta', 'Steps', 1)], element: 'encoder', event: 'turn', description: 'Lower the rate of the transition type selected on this M/E.' }],
  ['transitionRateReset', 'Transition rate reset', 'toggle', { options: [meOpt], description: 'Reset this M/E transition rate to 30 frames for the selected type.' }],
  ['mixRate', 'Mix rate', 'toggle', { options: [num('rate', 'Frames', 30), meOpt], element: 'encoder', event: 'turn' }],
  ['dipRate', 'Dip rate', 'toggle', { options: [num('rate', 'Frames', 30), meOpt] }],
  ['wipeRate', 'Wipe rate', 'toggle', { options: [num('rate', 'Frames', 30), meOpt] }],
  ['dveRate', 'DVE rate', 'toggle', { options: [num('rate', 'Frames', 30), meOpt] }],
  ['stingRate', 'Sting rate', 'toggle', { options: [num('rate', 'Frames', 30), meOpt] }],
  ['wipePattern', 'Wipe pattern', 'toggle', { options: [num('pattern', 'Pattern', 0), meOpt], description: 'Select the wipe pattern on this M/E.' }],
  ['wipePatternUp', 'Wipe pattern up', 'toggle', { options: [meOpt, num('delta', 'Steps', 1)], element: 'encoder', event: 'turn', description: 'Next wipe pattern on this M/E.' }],
  ['wipePatternDown', 'Wipe pattern down', 'toggle', { options: [meOpt, num('delta', 'Steps', 1)], element: 'encoder', event: 'turn', description: 'Previous wipe pattern on this M/E.' }],
  ['transitionPosition', 'T-bar', 'toggle', { options: [num('position', 'Position', 0), meOpt], element: 'encoder', event: 'turn' }],
  ['ftbRate', 'Fade to black rate', 'toggle', { options: [num('rate', 'Frames', 30), meOpt] }],
  ['nextSelection', 'Next transition', 'toggle', { options: [str('selection', 'Selection', '1'), meOpt] }],
  ['uskOnAir', 'Upstream key on air', 'program', { text: 'KEY', options: [num('key', 'Key', 0), meOpt] }],
  ['uskTie', 'Upstream key tie', 'preview', { text: 'TIE', options: [num('key', 'Key', 0), meOpt] }],
  ['dskOnAir', 'Downstream key on air', 'program', { text: 'DSK', options: [num('key', 'Key', 0)] }],
  ['dskTie', 'Downstream key tie', 'preview', { options: [num('key', 'Key', 0)] }],
  ['dskAuto', 'Downstream key auto', 'hot', { text: 'DSK\nAUTO', options: [num('key', 'Key', 0)] }],
  ['dskRate', 'Downstream key rate', 'toggle', { options: [num('key', 'Key', 0), num('rate', 'Frames', 30)] }],
  ['aux', 'Aux source', 'toggle', { options: [num('aux', 'Aux', 0), num('source', 'Source', 1)] }],
  ['route', 'Route output', 'toggle', { options: [str('output', 'Output', '1'), num('source', 'Source', 1)] }],
  ['macroRun', 'Run macro', 'macro', { options: [num('macro', 'Macro', 0)] }],
  ['macroStop', 'Stop macro', 'macro', { text: 'STOP' }],
  ['macroRecord', 'Record macro', 'macro', { confirm: true, options: [num('macro', 'Macro', 0)] }],
  ['macroStopRecord', 'Stop macro record', 'macro'],
  ['macroContinue', 'Continue macro', 'macro'],
  ['macroUserWait', 'Macro user wait', 'macro'],
  ['audioMute', 'Audio mute', 'toggle', { options: [num('input', 'Input', 1)] }],
  ['audioMuteAll', 'Mute all audio', 'toggle', { confirm: true, text: 'MUTE\nALL' }],
  ['audioDeskZero', 'Desk zero', 'hot', { confirm: true, text: 'DESK\nZERO', defaults: {} }],
  ['audioSolo', 'Audio solo', 'toggle', { options: [num('input', 'Input', 1)] }],
  ['mvSource', 'Multiview window', 'toggle', { options: [num('mv', 'Multiview', 0), num('window', 'Window', 0), num('source', 'Source', 1)] }],
  ['ssLayoutRecall', 'SuperSource layout', 'memory', { options: [str('layout', 'Layout', 'quad')] }],
  ['layoutRecall', 'Recall layout', 'memory', { options: [str('preset', 'Layout', '')] }],
  ['mvSalvoRecall', 'Multiview salvo', 'memory', { options: [str('salvo', 'Salvo', '')] }],
];

function rowToNative(row) {
  const [id, label, role, extra] = row;
  const x = extra || {};
  return {
    id, label, role: role || 'toggle', text: x.text || label,
    confirm: !!x.confirm, confirmMode: x.confirmMode || '',
    element: x.element, event: x.event,
    options: x.options || [],
    native: { command: x.command || id, defaults: x.defaults || null },
    description: x.description || label,
  };
}

function atemNativeActions() {
  return ATEM_ROWS.map(rowToNative);
}

function atemSdkActions() {
  return ATEM_ROWS.map(([id, label, , extra]) => ({
    id,
    description: (extra && extra.description) || label,
    timeoutMs: 8000,
  }));
}

function groupOf(type) {
  return GROUPS[type] || 'other';
}

function meChoicesFrom(view) {
  const n = (view && view.mes && view.mes.length) || (view && view.topology && view.topology.mixEffects) || 1;
  const count = Math.max(1, n);
  return Array.from({ length: count }, (_, i) => ({ id: i + 1, label: `ME${i + 1}` }));
}

function withMeChoices(options, choices) {
  return (options || []).map((o) => (o.id === 'me' ? { ...o, type: 'dropdown', choices, default: choices[0] ? choices[0].id : 1 } : o));
}

function catalogAction(native, choices) {
  return {
    id: native.id,
    label: native.label,
    description: native.description || native.label,
    options: choices ? withMeChoices(native.options, choices) : (native.options || []),
    encoder: native.element === 'encoder' || native.event === 'turn',
    command: (native.native && native.native.command) || native.id,
  };
}

function styleName(me) {
  return String((me && (me.nextStyle || me.style)) || 'MIX').toUpperCase();
}

function rateOfMe(me) {
  if (!me) return null;
  if (me.transitionRate != null && me.transitionRate !== '') return Number(me.transitionRate);
  const style = styleName(me);
  const named = style === 'DIP' ? me.dipRate : style === 'WIPE' ? me.wipeRate : style === 'DVE' ? me.dveRate : style === 'STING' ? me.stingRate : me.mixRate;
  return named == null ? (me.mixRate == null ? null : Number(me.mixRate)) : Number(named);
}

function atemLive(view) {
  const variables = [];
  const feedbacks = [];
  const bag = {};
  const mes = (view && view.mes) || [];
  const connected = !!(view && (view.connected || (view.status && view.status.connected) || view.product || view.program != null));
  variables.push({ id: 'connected', label: 'Connected', value: connected });
  bag.connected = connected;
  feedbacks.push({ id: 'connected', label: 'Link is up', value: connected, variable: 'connected' });
  mes.forEach((me, i) => {
    const n = (me.index != null ? me.index : i) + 1;
    const style = styleName(me);
    const rate = rateOfMe(me);
    const label = me.transitionLabel || (rate == null ? style : `${style} ${rate}f`);
    const put = (id, name, value) => { variables.push({ id, label: name, value }); bag[id] = value; };
    put(`me${n}.transition`, `ME${n} transition`, label);
    put(`me${n}.transitionRate`, `ME${n} transition rate`, rate);
    put(`me${n}.style`, `ME${n} transition type`, style);
    put(`me${n}.wipe`, `ME${n} wipe pattern`, me.wipe == null ? 0 : me.wipe);
    put(`me${n}.program`, `ME${n} program`, me.program);
    put(`me${n}.preview`, `ME${n} preview`, me.preview);
    put(`me${n}.mixRate`, `ME${n} mix rate`, me.mixRate);
    put(`me${n}.dipRate`, `ME${n} dip rate`, me.dipRate);
    put(`me${n}.wipeRate`, `ME${n} wipe rate`, me.wipeRate);
    put(`me${n}.dveRate`, `ME${n} DVE rate`, me.dveRate);
    put(`me${n}.stingRate`, `ME${n} sting rate`, me.stingRate);
    const onAir = !!me.inTransition;
    feedbacks.push({ id: `me${n}.onAir`, label: `ME${n} transition running`, value: onAir, variable: `me${n}.transition` });
    feedbacks.push({ id: `me${n}.selected`, label: `ME${n} program source`, value: me.program, variable: `me${n}.program` });
  });
  if (!mes.length && view) {
    const style = styleName(view);
    const rate = rateOfMe(view);
    const label = view.transitionLabel || (rate == null ? style : `${style} ${rate}f`);
    variables.push({ id: 'me1.transition', label: 'ME1 transition', value: label });
    variables.push({ id: 'me1.transitionRate', label: 'ME1 transition rate', value: rate });
    variables.push({ id: 'me1.style', label: 'ME1 transition type', value: style });
    variables.push({ id: 'me1.wipe', label: 'ME1 wipe pattern', value: view.wipe || 0 });
    feedbacks.push({ id: 'me1.onAir', label: 'ME1 transition running', value: !!view.inTransition, variable: 'me1.transition' });
  }
  return { variables, feedbacks, bag };
}

function genericLive(type, view) {
  const variables = [];
  const feedbacks = [];
  const connected = !!(view && view.status && view.status.connected) || !!(view && view.connected);
  variables.push({ id: 'connected', label: 'Connected', value: connected });
  feedbacks.push({ id: 'connected', label: 'Link is up', value: connected, variable: 'connected' });
  if (!view || typeof view !== 'object') return { variables, feedbacks };
  if (type === 'ptz') {
    const cams = view.cameras || [];
    const sel = view.selected || (cams[0] && cams[0].id) || '';
    variables.push({ id: 'selected', label: 'Selected camera', value: sel });
    const cam = cams.find((c) => c.id === sel) || cams[0];
    if (cam) {
      variables.push({ id: 'iris', label: 'Iris', value: cam.iris == null ? '' : cam.iris });
      variables.push({ id: 'gain', label: 'Gain', value: cam.gain == null ? '' : cam.gain });
      variables.push({ id: 'tally', label: 'Red tally', value: !!cam.tally });
      variables.push({ id: 'power', label: 'Power', value: cam.power == null ? '' : cam.power });
      feedbacks.push({ id: 'tally', label: 'Camera on program', value: !!cam.tally, variable: 'tally' });
      feedbacks.push({ id: 'power', label: 'Power on', value: cam.power === true || cam.power === 'on', variable: 'power' });
    }
  } else {
    for (const key of ['preset', 'preview', 'program', 'transport', 'cue', 'column']) {
      if (view[key] != null && typeof view[key] !== 'object') {
        variables.push({ id: key, label: key, value: view[key] });
      }
    }
    if (view.program != null) feedbacks.push({ id: 'program', label: 'On program', value: view.program, variable: 'program' });
    if (view.preview != null) feedbacks.push({ id: 'preview', label: 'On preview', value: view.preview, variable: 'preview' });
  }
  return { variables, feedbacks };
}

function actionsFor(type, view) {
  if (type === 'atem') {
    const choices = meChoicesFrom(view);
    return atemNativeActions().map((a) => catalogAction(a, choices));
  }
  let row = null;
  try { row = require('../modules/catalog').byNative(type) || require('../modules/catalog').get(type); } catch { row = null; }
  const list = (row && row.actions) || [];
  return list.map((a) => catalogAction(a, null));
}

function systemRow(slot, view) {
  const type = slot.type;
  const live = type === 'atem' ? atemLive(view) : genericLive(type, view);
  const connected = !!(slot.status && slot.status.connected) || !!(view && view.status && view.status.connected);
  if (live.variables[0] && live.variables[0].id === 'connected') live.variables[0].value = connected;
  if (live.feedbacks[0] && live.feedbacks[0].id === 'connected') live.feedbacks[0].value = connected;
  return {
    id: slot.id,
    name: slot.name || slot.id,
    type,
    group: groupOf(type),
    connected,
    actions: actionsFor(type, view),
    variables: live.variables,
    feedbacks: live.feedbacks,
  };
}

function wiredCatalog(systems) {
  const systemsOut = [];
  if (!systems || typeof systems.listInstances !== 'function') return { version: 1, systems: systemsOut };
  let instances = [];
  try { instances = systems.listInstances() || []; } catch { instances = []; }
  for (const slot of instances) {
    if (!slot || !slot.id || !slot.type) continue;
    let show = true;
    try { if (typeof systems._materialized === 'function') show = systems._materialized(slot); } catch { show = true; }
    if (show === false) continue;
    let view = null;
    try { view = typeof systems.view === 'function' ? systems.view(slot.id) : null; } catch { view = null; }
    systemsOut.push(systemRow(slot, view));
  }
  return { version: 1, systems: systemsOut };
}

function fail(status, message) {
  return Object.assign(new Error(message), { status });
}

async function run(systems, instanceId, actionId, body) {
  if (!systems) throw fail(409, 'Control Center is not ready');
  const catalog = wiredCatalog(systems);
  const sys = catalog.systems.find((s) => s.id === instanceId);
  if (!sys) throw fail(404, `No wired system "${instanceId}"`);
  const action = sys.actions.find((a) => a.id === actionId);
  if (!action) throw fail(404, `"${sys.name}" has no action "${actionId}"`);
  const opts = { ...(body || {}), instance: instanceId };
  const cmd = action.command || actionId;
  if (cmd === 'recall' && typeof systems.recall === 'function') return systems.recall(instanceId, opts.preset, opts);
  if (cmd === 'take' && typeof systems.take === 'function') return systems.take(instanceId);
  if ((cmd === 'cut' && sys.type !== 'atem') && typeof systems.cut === 'function') return systems.cut(instanceId);
  const fn = systems[sys.type];
  if (typeof fn !== 'function') throw fail(404, `No driver command for ${sys.type}`);
  return fn.call(systems, cmd, opts);
}

function flatVariables(catalog) {
  const out = {};
  for (const s of (catalog && catalog.systems) || []) {
    for (const v of s.variables || []) out[`${s.id}.${v.id}`] = v.value;
  }
  return out;
}

module.exports = {
  GROUPS, groupOf, atemNativeActions, atemSdkActions, wiredCatalog, run, flatVariables, rateOfMe, styleName,
};
