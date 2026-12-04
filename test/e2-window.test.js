'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { normalize } = require('../lib/e2/schema');
const { ProgramSession } = require('../lib/e2/session');
const { layout } = require('../lib/e2/canvas');
const { buildProgramPages } = require('../lib/e2/pages');
const { SURFACES } = require('../lib/decks/surfaces');
const { cleanAction } = require('../lib/surfaces/tourbox/mapping');

const fixture = (name) => JSON.parse(fs.readFileSync(path.join(__dirname, 'fixtures', 'e2', name), 'utf8'));

function sessionFrom(name) {
  const session = new ProgramSession({ rpc: async () => { throw new Error('offline'); } });
  session.model = normalize(fixture(name));
  session._keepSelection();
  return session;
}

test('multi-dest canvas is to scale and aux is labelled, not a layer window', () => {
  const model = normalize(fixture('multi-dest.json'));
  const laid = layout(model.destinations, 'preview', { dest: 'S1', layer: null, armed: [] });
  assert.deepEqual(laid.destinations.map((d) => d.name), ['Main Wall', 'IMAG', 'DSMs', 'Confidence', 'Stream']);
  const wall = laid.destinations[0];
  const imag = laid.destinations[1];
  assert.ok(wall.w > imag.w, 'a larger raster is drawn wider');
  const aux = laid.destinations.find((d) => d.kind === 'aux');
  assert.equal(aux.kind, 'aux');
  assert.equal(aux.layers.length, 0);
  const single = layout(normalize(fixture('single-dest-v92.json')).destinations, 'preview', {});
  assert.ok(single.destinations[0].w > 0);
});

test('program view blocks a window write and preview drag sends Window only', async () => {
  const calls = [];
  const session = sessionFrom('multi-dest.json');
  session.rpc = async (method, params) => { calls.push({ method, params }); return {}; };
  session.sel.bus = 'program';
  await assert.rejects(session.act({ op: 'window', hPos: 10, vPos: 10, hSize: 100, vSize: 100 }), /Preview/);
  assert.equal(calls.length, 0);
  session.sel.bus = 'preview';
  const pip = session.model.destinations[0].layers.find((l) => l.name === 'Layer3');
  await session.act({ op: 'window', dest: 'S1', layer: pip.id, hPos: 30, vPos: 40, hSize: 200, vSize: 100 });
  const win = calls.find((c) => c.method === 'changeContent');
  assert.ok(win);
  assert.equal(win.params.Layers[0].PvwMode, 1);
  assert.equal(win.params.Layers[0].Window.HPos, 30);
  assert.equal(win.params.Layers[0].Mask, undefined);
  assert.equal(win.params.Layers[0].LastSrcIdx, undefined);
});

test('nudge is 1 px and shift step is 10, still preview window only', async () => {
  const calls = [];
  const session = sessionFrom('multi-dest.json');
  session.rpc = async (method, params) => { calls.push({ method, params }); return {}; };
  const pip = session.model.destinations[0].layers.find((l) => l.name === 'Layer3');
  session.sel.dest = 'S1';
  session.sel.layer = pip.id;
  const start = pip.pvw.window.hPos;
  await session.act({ op: 'nudge', dx: 1, dy: 0, step: 1 });
  await session.act({ op: 'nudge', dx: 1, dy: 0, step: 10 });
  const last = calls[calls.length - 1].params.Layers[0].Window.HPos;
  assert.equal(last, start + 11);
});

test('arm two destinations, else the selected one, and say how many', async () => {
  const session = sessionFrom('multi-dest.json');
  let view = await session.act({ op: 'selectDest', dest: 'S1' });
  assert.equal(view.takeCount, 1);
  view = await session.act({ op: 'arm', dest: 'S1', on: true });
  view = await session.act({ op: 'arm', dest: 'S2', on: true });
  assert.equal(view.takeCount, 2);
  assert.deepEqual(view.takeNames, ['Main Wall', 'IMAG']);
});

test('bail stays quiet until a look is set, then the second press recalls to Program', async () => {
  const calls = [];
  const session = sessionFrom('multi-dest.json');
  session.rpc = async (method, params) => { calls.push({ method, params }); return {}; };
  session.discover = async () => session.view();
  let view = await session.act({ op: 'bail' });
  assert.match(view.confirm, /Set a bail-to look first/);
  assert.equal(calls.length, 0);
  const preset = session.model.presets[0];
  view = await session.act({ op: 'setBail', presetId: preset.id, name: preset.name, target: 'program' });
  assert.equal(view.bail.ready, true);
  view = await session.act({ op: 'bail' });
  assert.match(view.confirm, /Program/);
  assert.equal(calls.filter((c) => c.method === 'activatePreset').length, 0);
  view = await session.act({ op: 'bail' });
  const recall = calls.find((c) => c.method === 'activatePreset');
  assert.equal(recall.params.type, 1);
  assert.equal(recall.params.id, preset.id);
});

test('setBus does not call the frame', async () => {
  const session = sessionFrom('single-dest-v92.json');
  let called = false;
  session.rpc = async () => { called = true; };
  const view = await session.act({ op: 'setBus', bus: 'program' });
  assert.equal(view.bus, 'program');
  assert.equal(view.editing, false);
  assert.equal(called, false);
});

test('Stream Deck + XL preset page has BAIL and other surfaces get no program pages', () => {
  const session = sessionFrom('multi-dest.json');
  const pages = buildProgramPages(SURFACES.plusxl, session.view(), 'e2');
  const preset = pages.find((p) => p.designId === 'e2-program-preset');
  assert.ok(preset.keys.some((k) => k.label === 'BAIL'));
  assert.equal(buildProgramPages(SURFACES.xl, session.view(), 'e2').length, 0);
  assert.equal(buildProgramPages(SURFACES.plus, session.view(), 'e2').length, 0);
});

test('TourBox Event Master actions exist and are not paint steps', () => {
  assert.equal(cleanAction({ action: 'e2.turn', encoder: 1 }, 'turn').action, 'e2.turn');
  assert.equal(cleanAction({ action: 'e2.cut' }, 'press').action, 'e2.cut');
  assert.equal(cleanAction({ action: 'e2.bail' }, 'press').action, 'e2.bail');
  assert.equal(cleanAction({ action: 'e2.reset' }, 'press'), null);
  const shell = fs.readFileSync(path.join(__dirname, '../public/program-shell.js'), 'utf8');
  assert.equal(shell.includes('PvwMode'), false);
  assert.equal(shell.includes('changeContent'), false);
});

test('a failed poll keeps the canvas', async () => {
  const session = sessionFrom('multi-dest.json');
  session.discover = async () => { throw new Error('no route'); };
  const view = await session.act({ op: 'poll' });
  assert.equal(view.ready, true);
  assert.match(view.stale, /last good read/);
  assert.ok(view.canvas.destinations.length >= 5);
});
