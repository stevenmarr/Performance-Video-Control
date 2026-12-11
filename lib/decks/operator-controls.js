'use strict';
// Operator-facing actions, feedbacks, gauges, and numeric readouts.
// Saved buttons stay key-class records. This file only adds names, defaults,
// and the pictures a Stream Deck key or touch strip draws from `display`.

const EFFECTS = ['background', 'border', 'text', 'icon'];
const GAUGE_STYLES = ['spectrum', 'bar', 'vbar', 'arc'];

// Paint values an operator already watches. Ranges are the camera's, so a
// color-temperature gauge can draw itself before a live number arrives.
const METRICS = [
  { id: 'ptz.colorTemp', group: 'PTZ camera', label: 'Color temperature', unit: 'K', prefix: '', suffix: 'K', min: 2000, max: 15000, decimals: 0, style: 'spectrum', sample: 5600 },
  { id: 'ptz.tint', group: 'PTZ camera', label: 'Tint', unit: '', prefix: '', suffix: '', min: -100, max: 100, decimals: 0, style: 'spectrum', sample: 8 },
  { id: 'ptz.gain', group: 'PTZ camera', label: 'Gain', unit: 'dB', prefix: '', suffix: ' dB', min: -12, max: 36, decimals: 1, style: 'bar', sample: 6 },
  { id: 'ptz.iris', group: 'PTZ camera', label: 'Iris', unit: '', prefix: '', suffix: '', min: 0, max: 99, decimals: 0, style: 'arc', sample: 48 },
  { id: 'ptz.masterPed', group: 'PTZ camera', label: 'Master pedestal', unit: '', prefix: '', suffix: '', min: -100, max: 100, decimals: 0, style: 'bar', sample: 0 },
  { id: 'ptz.varTemp', group: 'PTZ camera', label: 'Variable color temp', unit: 'K', prefix: '', suffix: 'K', min: 2000, max: 15000, decimals: 0, style: 'spectrum', sample: 4300 },
  { id: 'atem.me1.program', group: 'ATEM', label: 'Program source', unit: '', prefix: 'In ', suffix: '', min: 0, max: 40, decimals: 0, style: 'bar', sample: 1 },
  { id: 'hyperdeck.timecode', group: 'HyperDeck', label: 'Timecode', unit: '', prefix: '', suffix: '', min: 0, max: 1, decimals: 0, style: 'bar', sample: '01:02:03:04' },
];

const STATES = [
  { id: 'onProgram', group: 'Switcher', label: 'On program (red)', when: 'onProgram', effect: 'background', style: { bgcolor: '#ff2d2d', color: '#ffffff' } },
  { id: 'onPreview', group: 'Switcher', label: 'On preview (green)', when: 'onPreview', effect: 'background', style: { bgcolor: '#3DDC84', color: '#06210f' } },
  { id: 'transition', group: 'Switcher', label: 'Transition running', when: 'transition', effect: 'background', style: { bgcolor: '#ff6b6b' } },
  { id: 'tally', group: 'PTZ camera', label: 'Tally red', when: 'tally', effect: 'border', style: { border: '#ff2d2d' } },
  { id: 'recording', group: 'HyperDeck', label: 'Recording', when: 'recording', effect: 'text', text: 'REC', style: { bgcolor: '#C42020', color: '#ffffff' } },
  { id: 'connected', group: 'Link', label: 'Link is up', when: 'connected', effect: 'icon', icon: 'on', style: { border: '#3DDC84' } },
];

// Continuous parameters and one-shot actions for a dial or a TourBox control.
// Ids are the same ones the button catalog and the PTZ/ATEM routes already run.
const TOURBOX_SYSTEMS = [
  { label: 'PTZ camera', items: [
    { id: 'ptz.iris', label: 'Iris', continuous: true, step: 1 },
    { id: 'ptz.gain', label: 'Gain', continuous: true, step: 1 },
    { id: 'ptz.colorTemp', label: 'Color temperature', continuous: true, step: 1 },
    { id: 'ptz.varTemp', label: 'Variable color temp', continuous: true, step: 1 },
    { id: 'ptz.masterPed', label: 'Master pedestal', continuous: true, step: 1 },
    { id: 'ptz.zoom', label: 'Zoom', continuous: true, step: 1 },
    { id: 'ptz.focus', label: 'Focus', continuous: true, step: 1 },
    { id: 'ptz.recall', label: 'Recall preset', continuous: false },
  ] },
  { label: 'ATEM', items: [
    { id: 'atem.cut', label: 'Cut', continuous: false },
    { id: 'atem.auto', label: 'Auto', continuous: false },
    { id: 'atem.program', label: 'Program source', continuous: false },
    { id: 'atem.preview', label: 'Preview source', continuous: false },
    { id: 'atem.transitionRate', label: 'Transition rate', continuous: true, step: 1 },
    { id: 'atem.audioMute', label: 'Audio mute', continuous: false },
  ] },
  { label: 'HyperDeck', items: [
    { id: 'hyperdeck.record', label: 'Record', continuous: false },
    { id: 'hyperdeck.play', label: 'Play', continuous: false },
    { id: 'hyperdeck.stop', label: 'Stop', continuous: false },
  ] },
];

const OPTION_LABEL = {
  source: 'Source', me: 'M/E', rate: 'Frames', macro: 'Macro', key: 'Key',
  input: 'Input', aux: 'Aux', window: 'Window', mv: 'Multiview', preset: 'Preset',
  delta: 'Step', steps: 'Step', pattern: 'Pattern', position: 'Position',
};

function metricById(id) {
  return METRICS.find((m) => m.id === id) || null;
}

function roleFor(action) {
  const id = String((action && action.id) || '');
  const given = action && action.role;
  if (given && /^(program|preview|hot|shift|memory|macro|nav|tab|info|toggle)$/.test(given)) return given;
  if (/cut|auto|ftb|take/i.test(id)) return 'hot';
  if (/preview/i.test(id)) return 'preview';
  if (/program/i.test(id)) return 'program';
  if (/macro/i.test(id)) return 'macro';
  return 'toggle';
}

function optionFields(options) {
  if (!options || typeof options !== 'object' || Array.isArray(options)) return [];
  return Object.entries(options).slice(0, 8).map(([id, value]) => ({
    id,
    label: OPTION_LABEL[id] || id,
    value,
  }));
}

function systemsFromActions(actions) {
  const systems = [];
  for (const action of actions || []) {
    const name = action.group || 'System';
    let sys = systems.find((s) => s.label === name);
    if (!sys) {
      sys = { id: String(action.system || name).toLowerCase().replace(/\s+/g, '-'), label: name, actions: [] };
      systems.push(sys);
    }
    sys.actions.push({
      id: action.id,
      label: action.label,
      role: roleFor(action),
      element: action.element || 'button',
      event: action.event || (action.element === 'encoder' ? 'turn' : action.element === 'touch-segment' ? 'touch' : 'press'),
      text: action.text || action.label,
      options: action.options || [],
      bound: action.bound !== false,
    });
  }
  return systems;
}

function mergeMetrics(extra) {
  const out = METRICS.map((m) => ({ ...m }));
  for (const row of extra || []) {
    if (!row || !row.id || out.some((m) => m.id === row.id)) continue;
    out.push({
      id: String(row.id),
      group: row.group || 'System',
      label: row.label || row.id,
      unit: row.unit || '',
      prefix: row.prefix || '',
      suffix: row.suffix || row.unit || '',
      min: Number.isFinite(row.min) ? row.min : 0,
      max: Number.isFinite(row.max) ? row.max : 100,
      decimals: Number.isFinite(row.decimals) ? row.decimals : 0,
      style: GAUGE_STYLES.includes(row.style) ? row.style : 'bar',
      sample: row.sample != null ? row.sample : 50,
    });
  }
  return out;
}

function operatorView(actions, extra) {
  return {
    systems: systemsFromActions(actions),
    metrics: mergeMetrics(extra && extra.metrics),
    states: (STATES.concat(extra && extra.states || [])).slice(0, 80),
    effects: EFFECTS.slice(),
    gaugeStyles: GAUGE_STYLES.slice(),
  };
}

function tourboxSystems() {
  return TOURBOX_SYSTEMS.map((s) => ({ label: s.label, items: s.items.map((i) => ({ ...i })) }));
}

function draftFromAction(action, element) {
  const role = roleFor(action);
  const el = element || action.element || 'button';
  const event = el === 'encoder' ? 'turn' : el === 'touch-segment' ? 'touch' : (action.event || 'press');
  const options = {};
  for (const field of action.options || []) {
    if (field && field.id != null && field.value != null && field.value !== '') options[field.id] = field.value;
  }
  const step = { action: action.id };
  if (Object.keys(options).length) step.options = options;
  const group = action.group || '';
  const label = action.text || action.label || 'Button';
  return {
    name: `${group ? `${group} ` : ''}${action.label || label}`.trim().slice(0, 60),
    role,
    element: el,
    text: String(label).slice(0, 80),
    title: String(group).slice(0, 40),
    caption: '',
    actions: { [event]: [step] },
    feedbacks: [],
    display: {},
    target: { mode: 'follow', system: '', instance: '' },
  };
}

function num(v) {
  if (v == null || v === '') return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

function cleanGauge(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const variable = String(raw.variable || '').slice(0, 80);
  if (!variable) return null;
  const known = metricById(variable);
  const style = GAUGE_STYLES.includes(raw.style) ? raw.style : (known && known.style) || 'bar';
  const gauge = { variable, style };
  const min = num(raw.min);
  const max = num(raw.max);
  if (raw.auto === true) {
    gauge.auto = true;
    if (min != null) gauge.min = min;
    if (max != null) gauge.max = max;
    return gauge;
  }
  gauge.auto = false;
  if (min != null) gauge.min = min;
  else if (known) gauge.min = known.min;
  if (max != null) gauge.max = max;
  else if (known) gauge.max = known.max;
  if (gauge.min == null || gauge.max == null) gauge.auto = true;
  return gauge;
}

function cleanReadout(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const variable = String(raw.variable || '').slice(0, 80);
  if (!variable) return null;
  const known = metricById(variable);
  const readout = {
    variable,
    prefix: String(raw.prefix != null ? raw.prefix : (known && known.prefix) || '').slice(0, 12),
    suffix: String(raw.suffix != null ? raw.suffix : (known && known.suffix) || '').slice(0, 12),
    unit: String(raw.unit != null ? raw.unit : (known && known.unit) || '').slice(0, 12),
  };
  const decimals = num(raw.decimals);
  readout.decimals = decimals == null ? (known && known.decimals != null ? known.decimals : 0) : Math.max(0, Math.min(4, Math.round(decimals)));
  return readout;
}

function cleanDisplay(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const out = {};
  const gauge = cleanGauge(raw.gauge);
  const readout = cleanReadout(raw.readout);
  if (gauge) out.gauge = gauge;
  if (readout) out.readout = readout;
  return out;
}

function lookup(vars, id) {
  if (!vars || !id) return undefined;
  if (vars[id] != null) return vars[id];
  const colon = id.replace(/\./g, ':');
  if (vars[colon] != null) return vars[colon];
  const dot = id.replace(/:/g, '.');
  if (vars[dot] != null) return vars[dot];
  return undefined;
}

function formatReadout(spec, value) {
  if (value == null || value === '') return '—';
  const n = Number(value);
  const decimals = spec && spec.decimals != null ? spec.decimals : 0;
  const body = Number.isFinite(n) && String(value).trim() !== '' && !/[:a-z]/i.test(String(value))
    ? n.toFixed(decimals)
    : String(value);
  const prefix = spec && spec.prefix || '';
  const suffix = spec && (spec.suffix || (!spec.prefix && spec.unit) || '') || '';
  return `${prefix}${body}${suffix}`.slice(0, 24);
}

function gaugeFraction(spec, value) {
  const n = Number(value);
  if (!Number.isFinite(n)) return 0.5;
  let min = spec && spec.min != null ? Number(spec.min) : 0;
  let max = spec && spec.max != null ? Number(spec.max) : 100;
  if (spec && spec.auto && (spec.min == null || spec.max == null)) {
    min = spec.min != null ? Number(spec.min) : Math.min(0, n);
    max = spec.max != null ? Number(spec.max) : Math.max(1, Math.abs(n));
  }
  if (!(max > min)) return 0.5;
  return Math.max(0, Math.min(1, (n - min) / (max - min)));
}

let gaugeSeq = 0;

function gaugeMarkup(spec, fraction, box) {
  const f = Math.max(0, Math.min(1, Number(fraction) || 0));
  const x = box && box.x != null ? box.x : 16;
  const y = box && box.y != null ? box.y : 116;
  const w = box && box.w != null ? box.w : 112;
  const h = box && box.h != null ? box.h : 14;
  const style = spec && spec.style || 'bar';
  const id = `g${++gaugeSeq}`;
  if (style === 'spectrum') {
    const marker = x + 4 + f * (w - 12);
    return `<defs><linearGradient id="${id}" x1="0" y1="0" x2="1" y2="0">
      <stop offset="0" stop-color="#ff6a00"/><stop offset="0.35" stop-color="#ffd2a1"/><stop offset="0.55" stop-color="#fff6ea"/><stop offset="0.75" stop-color="#d6e4ff"/><stop offset="1" stop-color="#6aa6ff"/>
    </linearGradient></defs>
    <rect x="${x}" y="${y}" width="${w}" height="${h}" rx="4" fill="url(#${id})"/>
    <rect x="${marker - 1.5}" y="${y - 2}" width="3" height="${h + 4}" rx="1" fill="#111418"/>`;
  }
  if (style === 'arc') {
    const cx = x + w / 2;
    const cy = y + h;
    const r = Math.min(w / 2 - 2, h * 2.2);
    const start = Math.PI;
    const end = Math.PI + Math.PI * f;
    const x1 = cx + r * Math.cos(start);
    const y1 = cy + r * Math.sin(start);
    const x2 = cx + r * Math.cos(end);
    const y2 = cy + r * Math.sin(end);
    const large = f > 0.5 ? 1 : 0;
    return `<path d="M ${x1} ${y1} A ${r} ${r} 0 0 1 ${cx + r} ${cy}" fill="none" stroke="#2a313b" stroke-width="6" stroke-linecap="round"/>
      <path d="M ${x1} ${y1} A ${r} ${r} 0 ${large} 1 ${x2} ${y2}" fill="none" stroke="#7c8cff" stroke-width="6" stroke-linecap="round"/>`;
  }
  if (style === 'vbar') {
    const bw = Math.min(18, w);
    const bx = x + w - bw;
    const filled = Math.max(2, h * f);
    return `<rect x="${bx}" y="${y}" width="${bw}" height="${h}" rx="4" fill="#14181e"/>
      <rect x="${bx}" y="${y + h - filled}" width="${bw}" height="${filled}" rx="4" fill="#14B8A6"/>`;
  }
  const filled = Math.max(2, (w - 4) * f);
  return `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="4" fill="#14181e"/>
    <rect x="${x + 2}" y="${y + 2}" width="${filled}" height="${Math.max(2, h - 4)}" rx="3" fill="#3D8BFF"/>`;
}

function resolvedValue(spec, vars) {
  const live = lookup(vars, spec && spec.variable);
  if (live != null && live !== '') return live;
  const known = metricById(spec && spec.variable);
  return known ? known.sample : null;
}

function faceExtras(button, vars, box) {
  const display = cleanDisplay(button && button.display);
  const out = { gaugeMarkup: '', readoutText: '', fraction: 0 };
  if (display.readout) {
    out.readoutText = formatReadout(display.readout, resolvedValue(display.readout, vars));
  }
  if (display.gauge) {
    const spec = { ...metricById(display.gauge.variable), ...display.gauge };
    const value = resolvedValue(display.gauge, vars);
    out.fraction = gaugeFraction(spec, value);
    out.gaugeMarkup = gaugeMarkup(spec, out.fraction, box);
    if (!out.readoutText) out.readoutText = formatReadout({ ...spec, decimals: spec.decimals }, value);
  }
  return out;
}

function applyFace(model, button, vars, box) {
  const extras = faceExtras(button, vars, box);
  if (!extras.gaugeMarkup && !extras.readoutText) return { ...model };
  const next = { ...model, gaugeMarkup: extras.gaugeMarkup, fraction: extras.fraction };
  if (extras.readoutText && extras.readoutText !== '—') {
    next.title = model.title || model.value || '';
    next.value = extras.readoutText;
  }
  return next;
}

module.exports = {
  EFFECTS, GAUGE_STYLES, METRICS, STATES, TOURBOX_SYSTEMS,
  metricById, roleFor, optionFields, systemsFromActions, operatorView, tourboxSystems,
  draftFromAction, cleanDisplay, cleanGauge, cleanReadout, formatReadout, gaugeFraction,
  gaugeMarkup, faceExtras, applyFace, lookup,
};
