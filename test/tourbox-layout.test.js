'use strict';
// TourBox picture map: layout, plain-English labels, layers, presets, learn timeout.
// Built, waiting for Steven to check on the real box.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const layout = require('../lib/surfaces/tourbox/layout');
const present = require('../lib/surfaces/tourbox/present');
const mapping = require('../lib/surfaces/tourbox/mapping');
const { TourBoxService } = require('../lib/surfaces/tourbox/service');

const IDS = ['knob', 'dial', 'scroll', 'side', 'top', 'tall', 'short', 'up', 'down', 'left', 'right', 'tour', 'c1', 'c2'];

test('TourBox surface description has the 14 real controls', () => {
  const ids = layout.TOURBOX.controls.map((c) => c.id);
  assert.deepEqual(ids.slice().sort(), IDS.slice().sort());
  assert.equal(new Set(ids).size, 14);
  const knob = layout.controlById(layout.TOURBOX, 'knob');
  assert.deepEqual(knob.gestures, ['turn', 'press', 'long']);
  assert.equal(knob.modifier, false);
  for (const id of ['side', 'top', 'tall', 'short']) {
    const c = layout.controlById(layout.TOURBOX, id);
    assert.equal(c.modifier, true);
    assert.ok(!c.gestures.includes('turn'));
  }
  assert.equal(layout.surfaceById('tourbox').id, 'tourbox');
  assert.equal(layout.surfaceById('streamdeck'), null);
});

test('labels, sentences, and Home fallback', () => {
  const rcp = mapping.withIndex(mapping.loadBuiltin('ptz-rcp'));
  const knob = rcp.bindings.find((b) => b.control === 'knob' && !(b.held || []).length);
  assert.equal(present.shortLabel(knob.turn), 'Iris');
  const line = present.sentence('knob', 'turn', knob.turn);
  assert.match(line, /Clockwise raises/);
  assert.match(line, /Counter-clockwise lowers/);
  assert.match(line, /Stream Deck/);
  const home = present.layerView(rcp, 'knob', []);
  assert.equal(home.fromHome, false);
  assert.match(home.label, /Iris/);
  const side = present.layerView(rcp, 'knob', ['side']);
  const direct = rcp.bindings.find((b) => b.control === 'knob' && (b.held || []).join('+') === 'side');
  if (direct && (direct.turn || direct.press || direct.long)) assert.equal(side.fromHome, false);
  else {
    assert.equal(side.fromHome, true);
    assert.match(side.label, /Iris/);
  }
  const empty = present.layerView({ bindings: [] }, 'c2', ['top']);
  assert.equal(empty.label, '');
  assert.equal(empty.fromHome, false);
});

test('picker search finds iris, and check-map flags a hole and a double', () => {
  const rows = present.filterRows(present.pickerRows(), 'iris');
  assert.ok(rows.some((r) => r.op === 'iris'));
  assert.ok(rows.every((r) => /iris/i.test(r.search)));
  const profile = {
    bindings: [
      { control: 'knob', held: [], turn: { action: 'ptz.step', op: 'gain', target: 'selected' } },
      { control: 'dial', held: [], turn: { action: 'ptz.step', op: 'gain', target: 'selected' } },
    ],
  };
  const notes = present.checkMap(profile, [], { live: true, msu: { a: null, b: null }, cameras: [] });
  assert.ok(notes.some((n) => n.kind === 'double'));
  assert.ok(notes.some((n) => n.kind === 'empty' && n.control === 'c1'));
  assert.ok(notes.some((n) => n.kind === 'live' && n.control === 'knob'));
});

test('import skips an unknown action and keeps the rest', () => {
  const out = present.importProfile({
    version: 1,
    name: 'Show',
    extra: true,
    bindings: [
      { control: 'c1', held: [], press: { action: 'ptz.stopAll' } },
      { control: 'c2', held: [], press: { action: 'no.such.action' } },
    ],
  });
  assert.equal(out.profile.bindings.find((b) => b.control === 'c1').press.action, 'ptz.stopAll');
  assert.equal(out.profile.bindings.find((b) => b.control === 'c2').press, undefined);
  assert.ok(out.warnings.length >= 1);
});

test('learn mode expires after 10 minutes and a busy port is plain English', () => {
  assert.equal(present.learnExpired(1_000, 1_000 + present.LEARN_MS - 1), false);
  assert.equal(present.learnExpired(1_000, 1_000 + present.LEARN_MS), true);
  assert.match(present.plainPortError('Resource busy'), /TourBox Console has the port/);
});

test('user presets, factory lock, and a saved binding shape', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tbx-preset-'));
  const svc = new TourBoxService({
    systems: { ptzView: () => ({ cameras: [{ id: 'cam1', name: 'A', tally: false, connected: true }], selected: 'cam1' }) },
    dataDir: dir,
    env: { CC_TOURBOX: '0' },
    now: () => 10_000,
  });
  try {
    await svc.configure({ preset: { op: 'create', from: 'ptz-rcp', name: 'Sunday' } });
    const made = svc.status();
    assert.equal(made.factory, false);
    assert.equal(made.profileName, 'Sunday');
    assert.equal(made.bindings.find((b) => b.control === 'knob' && !(b.held || []).length).turn.op, 'iris');
    await svc.configure({
      binding: { control: 'knob', held: [], turn: { action: 'ptz.step', op: 'gain', target: 'selected' } },
    });
    const shaped = svc.status().bindings.find((b) => b.control === 'knob' && !(b.held || []).length);
    assert.deepEqual(Object.keys(shaped).sort(), ['control', 'held', 'turn']);
    await assert.rejects(() => svc.configure({ preset: { op: 'delete', id: 'ptz-rcp' } }), /cannot be deleted/);
    await svc.configure({ preset: { op: 'delete', id: made.profile } });
    assert.equal(svc.status().profile, 'ptz-rcp');
    const imported = await svc.configure({
      preset: {
        op: 'import',
        profile: { version: 1, name: 'Guest', bindings: [{ control: 'tour', held: [], press: { action: 'made.up' } }, { control: 'c1', held: [], press: { action: 'ptz.stopAll' } }] },
      },
    });
    assert.ok(imported.lastImport.warnings.length >= 1);
    assert.equal(imported.bindings.find((b) => b.control === 'c1').press.action, 'ptz.stopAll');
    await svc.configure({ learn: true });
    svc.now = () => 10_000 + present.LEARN_MS + 5;
    assert.equal(svc.status().learn, false);
    const html = fs.readFileSync(path.join(__dirname, '../public/index.html'), 'utf8');
    assert.match(html, /id="tbxStudio"/);
    assert.match(html, /id="tbxMap"/);
    assert.match(html, /tourbox-map\.js/);
    assert.match(html, /id="tbxPanel"/);
    const page = fs.readFileSync(path.join(__dirname, '../public/tourbox.js'), 'utf8');
    assert.match(page, /bindingFromRow/);
    assert.match(page, /tbx-learn/);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('a deck-page rule switches the preset, and a held control blocks it', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tbx-rule-'));
  const decks = { stacks: { desk: ['ptz-rcp-exp'] } };
  const svc = new TourBoxService({
    systems: { ptzView: () => ({ cameras: [], selected: null }) },
    dataDir: dir,
    decks,
    env: { CC_TOURBOX: '0' },
    now: () => 5_000,
  });
  try {
    await svc.configure({ preset: { op: 'create', from: 'blank', name: 'MSU page' } });
    const id = svc.status().profile;
    await svc.configure({ rules: [{ when: 'deck-page', page: 'ptz-msu' }] });
    await svc.configure({ profile: 'ptz-rcp' });
    decks.stacks.desk[0] = 'ptz-msu';
    const switched = svc.status();
    assert.equal(switched.profile, id);
    assert.match(switched.events.map((e) => e.detail || '').join('\n'), /switched to MSU page/);
    await svc.configure({ profile: 'ptz-rcp' });
    svc.held.add('side');
    decks.stacks.desk[0] = 'ptz-msu';
    assert.equal(svc.status().profile, 'ptz-rcp');
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
