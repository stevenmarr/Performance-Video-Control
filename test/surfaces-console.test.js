'use strict';
// Surfaces console: TourBox Elite map and Stream Deck + XL list.
// Built, waiting for Steven to check on the real box and the real deck.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const layout = require('../lib/surfaces/tourbox/layout');
const present = require('../lib/surfaces/tourbox/present');

const read = (p) => fs.readFileSync(path.join(__dirname, '..', p), 'utf8');

function outside(label, body) {
  const [x, y, w, h] = body;
  return label[0] < x - 0.5 || label[0] > x + w + 0.5 || label[1] < y - 0.5 || label[1] > y + h + 0.5;
}

test('the Elite drawing is true to scale and names sit off the body', () => {
  const body = layout.TOURBOX.picture.body;
  assert.ok(body[2] / body[3] > 1.1 && body[2] / body[3] < 1.2);
  const knob = layout.controlById(layout.TOURBOX, 'knob');
  const side = layout.controlById(layout.TOURBOX, 'side');
  const scroll = layout.controlById(layout.TOURBOX, 'scroll');
  assert.ok(knob.box.length === 3 && knob.box[2] <= 6, 'knob is a modest dial');
  assert.ok(side.box[3] < 16, 'side is not a tall pill');
  assert.ok(scroll.box[3] < side.box[3], 'scroll is the short wheel');
  for (const control of layout.TOURBOX.controls) {
    assert.ok(control.label, `${control.id} has a leader label`);
    assert.ok(outside(control.label, body), `${control.id} label overlaps the body`);
  }
  assert.equal(layout.surfaceById('streamdeck'), null);
});

test('preset settings list every control and layer, one turn both ways', () => {
  const slow = {
    bindings: [
      { control: 'knob', held: [], turn: { action: 'ptz.step', op: 'iris', target: 'selected', velocity: false } },
      { control: 'scroll', held: ['side'], turn: { action: 'ptz.step', op: 'gain', target: 'selected' } },
    ],
  };
  const sections = present.consoleSections(slow);
  assert.deepEqual(sections.map((s) => s.title), ['Rotating Section', 'Prime Four Section', 'Kit Section']);
  const rotating = sections[0].rows;
  const knob = rotating.find((r) => r.key === 'knob:home');
  assert.equal(knob.rotary, true);
  assert.equal(knob.ccw, 'Iris');
  assert.equal(knob.cw, 'Iris');
  assert.equal(knob.speed, 'SLOW');
  assert.equal(knob.ccw, knob.cw);
  const scrollSide = rotating.find((r) => r.control === 'scroll' && r.gesture === 'turn' && r.layer === 'side');
  assert.equal(scrollSide.speed, 'SPEED');
  assert.equal(scrollSide.action, 'Gain');
  const empty = rotating.find((r) => r.key === 'dial:home');
  assert.equal(empty.action, 'Not set');
  assert.equal(empty.ccw, 'Not set');
  assert.equal(empty.speed, '');
  const press = rotating.find((r) => r.key === 'scroll-press:home');
  assert.equal(press.title, 'Press');
  assert.equal(press.gesture, 'press');
  for (const id of ['side', 'top', 'tall', 'short']) {
    assert.ok(sections[1].rows.some((r) => r.control === id && r.layer === 'home'));
  }
  for (const id of ['tour', 'up', 'down', 'left', 'right', 'c1', 'c2']) {
    assert.equal(sections[2].rows.filter((r) => r.control === id).length, 5);
  }
  assert.ok(sections[0].rows.every((r) => r.gesture === 'turn' || r.gesture === 'press'));
  assert.equal(new Set(sections.flatMap((s) => s.rows.map((r) => r.layer))).size, 5);
});

test('the Surfaces page keeps the map ids and does not print the port error in the toolbar', () => {
  const html = read('public/index.html');
  const page = read('public/tourbox-map.js');
  const css = read('public/ui.css');
  assert.match(html, /id="tbxStudio"/);
  assert.match(html, /id="tbxMap"/);
  assert.match(html, /id="tbxSettings"/);
  assert.match(html, /id="tbxPortChip"/);
  assert.match(html, /id="tbxStudioLog"/);
  assert.match(html, /id="tbxPresets"/);
  assert.match(page, /Rotating Section/);
  assert.match(page, /Prime Four Section/);
  assert.match(page, /Kit Section/);
  assert.match(page, /data-row-clear/);
  assert.match(page, /ArrowDown/);
  assert.doesNotMatch(page, /if \(st\.error\) bits\.push\(st\.error\)/);
  assert.match(page, /tbxPortChip/);
  assert.match(page, /tbxStudioLog/);
  assert.match(css, /\.tbx-label/);
  assert.match(css, /aspect-ratio:\s*1\s*\/\s*1/);
  const card = read('public/tourbox.js');
  assert.doesNotMatch(card, /if \(st\.error\) bits\.push\(st\.error\)/);
  assert.match(card, /port  \$\{st\.error\}/);
});

test('only the Stream Deck + XL gets the console picture and list', () => {
  const ui = read('public/surface-pages.js');
  const board = ui.slice(ui.indexOf('function boardHtml'), ui.indexOf('function syncPage'));
  assert.match(board, /return grid \+ row\('touch', 'pages-touch-row'\) \+ row\('encoder', 'pages-encoder-row'\)/);
  assert.match(ui, /function plusxlConsole/);
  assert.match(ui, /surface\.id === 'plusxl'/);
  assert.match(ui, /surface\.id !== 'plusxl'/);
  assert.match(ui, /Press Not set/);
  assert.match(ui, /data-xl-console="plusxl"/);
  assert.match(ui, /Touch strip/);
  assert.match(ui, /xl-keys/);
  assert.match(ui, /Other deck models keep the plain grid/);
  const css = read('public/style.css');
  assert.match(css, /\.xl-console/);
  assert.match(css, /grid-template-columns:repeat\(9/);
});
