'use strict';
process.env.RS6_QUIET = '1';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { catalog } = require('../lib/decks/action-catalog');
const { previewSvg } = require('../lib/decks/button-preview');
const { ButtonLibrary } = require('../lib/decks/button-library');
const { resolveKey } = require('../lib/decks/key-class');
const { segmentSvg } = require('../lib/deck-image');
const { keyModel } = require('../lib/decks/look');
const { keySvg } = require('../lib/deck-image');
const { compileUserPage } = require('../lib/decks/page-push');
const { SURFACES } = require('../lib/decks/surfaces');
const { cleanAction, catalog: tourCatalog } = require('../lib/surfaces/tourbox/mapping');
const { formatReadout, gaugeFraction, draftFromAction } = require('../lib/decks/operator-controls');

test('actions are grouped by system and a draft hides the class name from the label', () => {
  const cat = catalog();
  const cut = cat.actions.find((a) => a.id === 'atem.cut');
  assert.ok(cut);
  assert.match(cut.group, /ATEM/);
  const sys = cat.operator.systems.find((s) => /ATEM/.test(s.label));
  assert.ok(sys.actions.some((a) => a.id === 'atem.cut' && a.label && !/class|enum/i.test(a.label)));
  const color = cat.operator.metrics.find((m) => m.id === 'ptz.colorTemp');
  assert.equal(color.style, 'spectrum');
  assert.equal(color.suffix, 'K');
  const draft = draftFromAction(cut);
  assert.equal(draft.actions.press[0].action, 'atem.cut');
  assert.equal(draft.role, 'hot');
  assert.match(draft.name, /Cut/i);
  assert.ok(cat.tourbox.some((s) => s.label === 'PTZ camera' && s.items.some((i) => i.id === 'ptz.colorTemp' && i.continuous)));
});

test('a color gauge and a numeric readout draw in the key preview and on the strip', () => {
  const button = {
    role: 'info',
    element: 'button',
    text: 'COLOR',
    title: 'PTZ',
    display: {
      gauge: { variable: 'ptz.colorTemp', style: 'spectrum' },
      readout: { variable: 'ptz.colorTemp', suffix: 'K', decimals: 0 },
    },
  };
  const pic = previewSvg(button, {}, { 'ptz.colorTemp': 5600 });
  assert.match(pic.svg, /5600K/);
  assert.match(pic.svg, /linearGradient/);
  assert.match(pic.svg, /#ff6a00/);
  assert.equal(formatReadout({ suffix: ' dB', decimals: 1 }, 6), '6.0 dB');
  assert.ok(gaugeFraction({ min: 2000, max: 15000 }, 5600) > 0.2);
  assert.ok(gaugeFraction({ min: 2000, max: 15000 }, 5600) < 0.4);
  const off = previewSvg(button, {}, { 'ptz.colorTemp': 3200 });
  assert.match(off.svg, /3200K/);
  assert.notEqual(pic.svg, off.svg);
  const strip = segmentSvg({ kind: 'gauge', text: '5600K', gaugeMarkup: '<rect class="gauge-mark" width="10" height="4"/>' }, 200, 100);
  assert.match(strip, /5600K/);
  assert.match(strip, /gauge-mark/);
  const model = keyModel({ label: 'COLOR', gaugeMarkup: '<rect id="live-gauge" width="4" height="4"/>', readout: '5600K' });
  const svg = keySvg(model);
  assert.match(svg, /live-gauge/);
  assert.match(svg, /5600K/);
});

test('feedbacks stack, a later one wins, and a disabled one stays off', () => {
  const button = {
    role: 'program',
    text: 'CAM',
    feedbacks: [
      { when: 'onPreview', effect: 'background', style: { bgcolor: '#3DDC84' } },
      { when: 'onProgram', effect: 'text', text: 'ON AIR', style: { bgcolor: '#ff2d2d', color: '#ffffff' }, enabled: false },
    ],
  };
  const resting = resolveKey(button, {}, {});
  assert.equal(resting.style.bgcolor, '#5c2428');
  assert.equal(resting.text, 'CAM');
  const preview = resolveKey(button, { onPreview: true, onProgram: true }, {});
  assert.equal(preview.style.bgcolor, '#3DDC84');
  assert.equal(preview.text, 'CAM');
  button.feedbacks[1].enabled = true;
  const live = resolveKey(button, { onProgram: true }, {});
  assert.equal(live.style.bgcolor, '#ff2d2d');
  assert.equal(live.text, 'ON AIR');
});

test('display, feedback, and the action survive a reload', () => {
  const data = fs.mkdtempSync(path.join(os.tmpdir(), 'opctl-'));
  const lib = new ButtonLibrary({ dataDir: data });
  const made = lib.createButton({
    name: 'PTZ color',
    role: 'info',
    element: 'button',
    text: 'COLOR',
    actions: {},
    feedbacks: [{ when: 'tally', effect: 'border', style: { border: '#ff2d2d' } }],
    display: { gauge: { variable: 'ptz.colorTemp', style: 'spectrum' }, readout: { variable: 'ptz.iris', suffix: '', decimals: 0 } },
  });
  assert.equal(made.display.gauge.style, 'spectrum');
  assert.equal(made.feedbacks[0].effect, 'border');
  const again = new ButtonLibrary({ dataDir: data });
  const loaded = again.button(made.id);
  assert.equal(loaded.name, 'PTZ color');
  assert.equal(loaded.text, 'COLOR');
  assert.equal(loaded.display.gauge.variable, 'ptz.colorTemp');
  assert.equal(loaded.display.readout.variable, 'ptz.iris');
  assert.equal(loaded.feedbacks[0].style.border, '#ff2d2d');
  const page = again.createPage({ name: 'XL', surface: 'plusxl', keys: [{ row: 0, col: 0, buttonId: made.id }] });
  const built = compileUserPage(page, again.byId(), SURFACES.plusxl, { byKey: {} });
  const key = built.keys.find((k) => k.row === 0 && k.col === 0);
  assert.equal(key.label, '48');
  assert.match(key.gaugeMarkup, /linearGradient/);
  assert.match(key.readout, /48/);
  fs.rmSync(data, { recursive: true, force: true });
});

test('an encoder touch strip carries the gauge and a TourBox step keeps its size', () => {
  const data = fs.mkdtempSync(path.join(os.tmpdir(), 'opctl-'));
  const lib = new ButtonLibrary({ dataDir: data });
  const dial = lib.createButton({
    name: 'Iris',
    role: 'toggle',
    element: 'encoder',
    text: 'IRIS',
    actions: { turn: [{ action: 'ptz.iris', options: { delta: 1 } }] },
    display: { gauge: { variable: 'ptz.iris', style: 'arc' }, readout: { variable: 'ptz.iris', decimals: 0 } },
  });
  const touch = lib.createButton({
    name: 'Iris strip',
    role: 'info',
    element: 'touch-segment',
    text: 'IRIS',
    actions: {},
    display: { readout: { variable: 'ptz.iris', decimals: 0 }, gauge: { variable: 'ptz.iris', style: 'bar' } },
  });
  const page = lib.createPage({
    name: 'Dials',
    surface: 'plusxl',
    encoders: [{ col: 0, buttonId: dial.id }],
    touch: [{ col: 0, buttonId: touch.id }],
  });
  const built = compileUserPage(page, lib.byId(), SURFACES.plusxl, { byKey: { ptz: { cameras: [{ id: 'cam1', name: 'A', host: '10.0.0.8' }], selected: 'cam1' } } });
  assert.equal(built.knobs[0].action.path, '/api/sys/ptz/cmd/iris');
  assert.equal(built.dials.every((d) => typeof d === 'string'), true);
  assert.equal(built.strip[0].strip.kind, 'gauge');
  assert.match(built.strip[0].strip.text, /48/);
  const step = cleanAction({ action: 'desk.step', cap: 'ptz.colorTemp', step: '2', dir: -1 }, 'turn');
  assert.equal(step.cap, 'ptz.colorTemp');
  assert.equal(step.step, 2);
  assert.equal(step.dir, -1);
  const kept = cleanAction({ action: 'ptz.step', op: 'iris', target: 'selected' }, 'turn');
  assert.equal(kept.op, 'iris');
  assert.equal(kept.step, undefined);
  const cat = tourCatalog();
  assert.ok(cat.actions.some((a) => a.id === 'ptz.step'));
  assert.ok(cat.systems.some((s) => s.items.some((i) => i.id === 'atem.cut')));
  fs.rmSync(data, { recursive: true, force: true });
});
