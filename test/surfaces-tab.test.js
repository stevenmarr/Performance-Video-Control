'use strict';
// UI presence checks for the SURFACES tab (designer Phase B).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const html = fs.readFileSync(path.join(__dirname, '..', 'public', 'index.html'), 'utf8');
const app = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');

test('SURFACES tab replaces BUTTONS, PAGES and Control Devices', () => {
  assert.match(html, /data-tab="surfaces"/);
  assert.match(html, /id="pane-surfaces"/);
  assert.match(html, /data-surfaces="pages"/);
  assert.match(html, /data-surfaces="buttons"/);
  assert.match(html, /data-surfaces="devices"/);
  assert.match(html, /data-surfaces="tourbox"/);
  assert.match(html, /data-surfaces="selftest"/);
  assert.doesNotMatch(html, /data-tab="decks"/);
  assert.doesNotMatch(html, /data-tab="buttons"/);
  assert.doesNotMatch(html, /data-tab="pages"/);
  assert.match(app, /'surfaces'/);
  assert.doesNotMatch(app, /'decks', 'buttons', 'pages'/);
});

test('Page Builder elements are present', () => {
  assert.match(html, /id="surfacesPages"/);
  assert.match(html, /LIVE ON DECK|live-pill|WHAT CHANGED/);
});

test('the button editor asks for the action, not a button class', () => {
  const ui = fs.readFileSync(path.join(__dirname, '..', 'public', 'button-library.js'), 'utf8');
  assert.match(ui, /What it does/);
  assert.match(ui, /data-field="theme"/);
  assert.doesNotMatch(ui, /<label>Role/);
  assert.doesNotMatch(ui, /<label>Element/);
  assert.doesNotMatch(ui, /Role default/);
});

test('a Stream Deck + XL slot opens an inspector instead of a class list', () => {
  const ui = fs.readFileSync(path.join(__dirname, '..', 'public', 'surface-pages.js'), 'utf8');
  assert.match(ui, /slot-inspector/);
  assert.match(ui, /What it does/);
  assert.doesNotMatch(ui, /\$\{esc\(ELEMENT\[b\.element\]/);
});
