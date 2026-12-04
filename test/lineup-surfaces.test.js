'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('http');
const { SURFACES } = require('../lib/decks/surfaces');
const { libraryFor } = require('../lib/decks/pages');
const { cleanAction } = require('../lib/surfaces/tourbox/mapping');
const lineup = require('../lib/lineup-client');

const desk = { armed: ['ptz', 'atem'] };

function ids(surface) {
  return libraryFor(desk, surface).map((p) => p.id);
}

test('lineup page is one + XL page with Next, Back, and Skip, and other models get nothing', () => {
  for (const id of ['mini', 'mk2', 'neo', 'xl', 'plus']) {
    const pages = libraryFor(desk, SURFACES[id]);
    assert.equal(pages.some((p) => p.id === 'lineup-wizard'), false, id);
    const blob = JSON.stringify(pages);
    assert.equal(blob.includes('lineup://'), false, id);
    assert.equal(blob.includes('/api/scopes'), false, id);
  }
  const page = libraryFor(desk, SURFACES.plusxl).find((p) => p.id === 'lineup-wizard');
  assert.ok(page);
  const steps = page.keys.filter((k) => k.action && String(k.action.path).startsWith('lineup://'));
  assert.deepEqual(steps.map((k) => k.label), ['NEXT', 'BACK', 'SKIP']);
  assert.deepEqual(steps.map((k) => k.action.path), ['lineup://next', 'lineup://back', 'lineup://skip']);
  const blob = JSON.stringify(page);
  assert.equal(blob.includes('/api/scopes'), false);
  assert.equal(blob.includes('cam'), false);
});

test('TourBox lineup actions are press-only and do not take a camera target', () => {
  for (const id of ['lineup.next', 'lineup.back', 'lineup.skip']) {
    const press = cleanAction({ action: id }, 'press');
    assert.equal(press.action, id);
    assert.equal(press.target, undefined);
    assert.equal(cleanAction({ action: id }, 'turn'), null);
  }
});

test('lineup client posts to Scopes and explains a dead loopback without throwing past the caller', async () => {
  lineup.setBase('http://127.0.0.1:8092');
  assert.equal(lineup.cleanBase('http://user:secret@192.0.2.10:8092'), lineup.DEFAULT_BASE);
  assert.equal(lineup.cleanBase(''), lineup.DEFAULT_BASE);
  const hits = [];
  const srv = http.createServer((req, res) => {
    hits.push(req.method + ' ' + req.url);
    res.writeHead(200, { 'content-type': 'application/json' });
    res.end('{}');
  });
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  const port = srv.address().port;
  try {
    const out = await lineup.postStep('next', `http://127.0.0.1:${port}`);
    assert.equal(out.step, 'next');
    assert.deepEqual(hits, ['POST /api/scopes/lineup/next']);
    await assert.rejects(lineup.postStep('next', 'http://127.0.0.1:59991'), /Pi/);
  } finally {
    srv.closeAllConnections && srv.closeAllConnections();
    await new Promise((r) => srv.close(r));
  }
});

test('+ XL library still lists the lineup page id and other surfaces do not', () => {
  assert.ok(ids(SURFACES.plusxl).includes('lineup-wizard'));
  assert.equal(ids(SURFACES.xl).includes('lineup-wizard'), false);
});
