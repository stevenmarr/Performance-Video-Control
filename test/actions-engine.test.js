'use strict';
// v0.40.0 actions engine. Simulator only: a 2 M/E mock switcher. No hardware.
// ME1 and ME2 mix rate and wipe rate, wipe pattern on both M/Es, transition
// type WIPE, and the catalog the Companion module reads.
process.env.RS6_QUIET = '1';
const test = require('node:test');
const assert = require('node:assert/strict');
const P = require('../lib/drivers/atem-proto');
const { AtemDriver } = require('../lib/drivers/atem');
const { MockAtem } = require('../lib/mocks/atem');
const { SystemManager } = require('../lib/systems');
const { createServer } = require('../lib/server');
const { BUILTIN } = require('../lib/core/sdk');
const native = require('../lib/modules/catalog');
const engine = require('../lib/core/actions-engine');
const { API_FEATURES, API_VERSION } = require('../lib/engine');
const { setup } = require('./helpers');

const until = async (fn, ms = 3000, what = 'condition') => {
  const t0 = Date.now();
  for (;;) {
    const v = fn();
    if (v) return v;
    if (Date.now() - t0 > ms) throw new Error(`timed out waiting for ${what}`);
    await new Promise((r) => setTimeout(r, 15));
  }
};

function payload(buf) {
  return { name: buf.toString('ascii', 4, 8), flag: buf.readUInt8(8), me: buf.readUInt8(9), b2: buf.readUInt8(10), b3: buf.readUInt8(11) };
}

test('ATEM rate commands: dip, wipe, DVE and sting are their own packets, wipe pattern stays the pattern mask', () => {
  const dip = P.OUT.dipRate(0, 30);
  assert.equal(dip.toString('ascii', 4, 8), 'CTDp');
  assert.equal(dip.readUInt8(8), 1);
  assert.equal(dip.readUInt8(9), 0);
  assert.equal(dip.readUInt8(10), 30);
  const wipe = payload(P.OUT.wipeRate(1, 40));
  assert.equal(wipe.name, 'CTWp');
  assert.equal(wipe.flag, 1, 'rate mask, not the pattern mask');
  assert.equal(wipe.me, 1);
  assert.equal(wipe.b2, 40);
  const pat = payload(P.OUT.wipePattern(1, 7));
  assert.equal(pat.flag, 2, 'pattern mask is unchanged');
  assert.equal(pat.me, 1);
  assert.equal(pat.b3, 7);
  const dve = P.OUT.dveRate(1, 12);
  assert.equal(dve.toString('ascii', 4, 8), 'CTDv');
  assert.equal(dve.readUInt16BE(8), 1);
  assert.equal(dve.readUInt8(10), 1);
  assert.equal(dve.readUInt8(11), 12);
  const sting = P.OUT.stingRate(0, 48);
  assert.equal(sting.toString('ascii', 4, 8), 'CTSt');
  assert.equal(sting.readUInt16BE(8), 1 << 8);
  assert.equal(sting.readUInt8(10), 0);
  assert.equal(sting.readUInt16BE(26), 48);
  for (const b of Object.values(P.OUT).map((f) => f(0, 1, 1))) assert.equal(b.readUInt16BE(0), b.length);
});

test('sdk.js and the native catalog are the same ATEM list, not the old six names', () => {
  const sdk = BUILTIN.find((m) => m.id === 'atem');
  const row = native.get('atem');
  const sdkIds = sdk.actions.map((a) => a.id);
  const nativeIds = row.actions.map((a) => a.id);
  assert.deepEqual(sdkIds, nativeIds);
  for (const id of ['cut', 'auto', 'style', 'wipePattern', 'transitionRate', 'transitionRateUp', 'transitionRateDown', 'transitionRateReset', 'wipePatternUp', 'styleUp', 'dipRate', 'wipeRate', 'dveRate', 'stingRate', 'macroRun', 'macroStop']) {
    assert.ok(sdkIds.includes(id), id);
  }
  assert.ok(sdkIds.length > 20);
  const me = row.actions.find((a) => a.id === 'cut').options.find((o) => o.id === 'me');
  assert.ok(me, 'cut takes an M/E');
  assert.ok(API_FEATURES.includes('actionsCatalog'));
  assert.equal(API_VERSION, 9);
});

test('catalog groups and the live variable come from the switcher view, including a camera', () => {
  const systems = {
    listInstances: () => [
      { id: 'atem', type: 'atem', name: 'ATEM 1', status: { connected: true } },
      { id: 'ptz', type: 'ptz', name: 'Cam A', status: { connected: true } },
      { id: 'e2', type: 'e2', name: 'E2', status: { connected: false } },
    ],
    _materialized: () => true,
    view(id) {
      if (id === 'atem') {
        return {
          status: { connected: true },
          mes: [
            { index: 0, style: 'WIPE', nextStyle: 'WIPE', wipe: 4, mixRate: 25, wipeRate: 30, transitionLabel: 'WIPE 30f', transitionRate: 30, program: 1, preview: 2 },
            { index: 1, style: 'MIX', nextStyle: 'MIX', wipe: 0, mixRate: 15, wipeRate: 25, transitionLabel: 'MIX 15f', transitionRate: 15, program: 3, preview: 4 },
          ],
        };
      }
      if (id === 'ptz') return { status: { connected: true }, selected: 'cam1', cameras: [{ id: 'cam1', iris: 40, tally: true, power: 'on' }] };
      return { status: { connected: false } };
    },
  };
  const cat = engine.wiredCatalog(systems);
  assert.equal(cat.version, 1);
  assert.deepEqual(cat.systems.map((s) => s.group), ['production switcher', 'camera', 'high-res switcher']);
  const atem = cat.systems[0];
  const meOpt = atem.actions.find((a) => a.id === 'transitionRate').options.find((o) => o.id === 'me');
  assert.deepEqual(meOpt.choices.map((c) => c.label), ['ME1', 'ME2']);
  assert.equal(atem.variables.find((v) => v.id === 'me1.transition').value, 'WIPE 30f');
  assert.equal(atem.variables.find((v) => v.id === 'me2.transition').value, 'MIX 15f');
  assert.equal(atem.variables.find((v) => v.id === 'me1.wipe').value, 4);
  const ptz = cat.systems[1];
  assert.ok(ptz.actions.some((a) => a.id === 'recall'));
  assert.ok(ptz.actions.some((a) => a.id === 'iris'));
  assert.equal(ptz.actions.length, native.get('ptz').actions.length, 'a camera publishes the actions it already has');
  const flat = engine.flatVariables(cat);
  assert.equal(flat['atem.me1.transition'], 'WIPE 30f');
});

async function twoMe() {
  const m = new MockAtem({ model: 'chd2me' });
  const port = await m.start(0);
  const d = new AtemDriver({ host: '127.0.0.1', port });
  await d.connect();
  await until(() => d.view().mes && d.view().mes.length === 2 && d.view().mes[0].wipeRate != null, 3000, '2 M/E state');
  return { m, d, stop: async () => { d.close(); await m.stop(); } };
}

test('ME1 and ME2: mix rate and wipe rate are separate, and AUTO uses the selected type', async () => {
  const { m, d, stop } = await twoMe();
  try {
    assert.equal(d.view().topology.mixEffects, 2);
    for (const me of [0, 1]) {
      const label = `ME${me + 1}`;
      await d.style('MIX', me);
      await until(() => d.view().mes[me].nextStyle === 'MIX', 2000, `${label} mix`);
      await d.transitionRate(18 + me, me);
      await until(() => d.view().mes[me].mixRate === 18 + me, 2000, `${label} mix rate`);
      assert.equal(d.view().mes[me].transitionLabel, `MIX ${18 + me}f`);
      const mixBeforeWipe = d.view().mes[me].mixRate;
      await d.style('WIPE', me);
      await until(() => d.view().mes[me].nextStyle === 'WIPE', 2000, `${label} wipe`);
      await d.transitionRate(40 + me, me);
      await until(() => d.view().mes[me].wipeRate === 40 + me, 2000, `${label} wipe rate`);
      assert.equal(d.view().mes[me].mixRate, mixBeforeWipe, `${label} mix rate was not the knob`);
      assert.equal(d.view().mes[me].transitionLabel, `WIPE ${40 + me}f`);
      const lastWipe = m.calls('CTWp').at(-1);
      assert.equal(lastWipe.hex.slice(0, 2), '01', 'wipe rate mask');
      assert.equal(parseInt(lastWipe.hex.slice(2, 4), 16), me);
      assert.equal(parseInt(lastWipe.hex.slice(4, 6), 16), 40 + me);
      m.speed = 1;
      await d.auto(me);
      await until(() => d.view().mes[me].inTransition && d.view().mes[me].remainingFrames === 40 + me, 2000, `${label} AUTO length`);
      await until(() => !d.view().mes[me].inTransition, 4000, `${label} AUTO done`);
    }
    // ME2 wipe rate must not have moved ME1
    assert.equal(d.view().mes[0].wipeRate, 40);
    assert.equal(d.view().mes[1].wipeRate, 41);
  } finally { await stop(); }
});

test('wipe pattern and transition type land on the chosen M/E', async () => {
  const { m, d, stop } = await twoMe();
  try {
    await d.style('WIPE', 0);
    await d.wipePattern(7, 0);
    await until(() => d.view().mes[0].nextStyle === 'WIPE' && d.view().mes[0].wipe === 7, 2000, 'ME1 wipe');
    await d.style('WIPE', 1);
    await d.wipePattern(4, 1);
    await until(() => d.view().mes[1].wipe === 4 && d.view().mes[1].nextStyle === 'WIPE', 2000, 'ME2 wipe');
    assert.equal(d.view().mes[0].wipe, 7, 'ME1 pattern stayed');
    const pats = m.calls('CTWp').filter((c) => c.hex.startsWith('02'));
    assert.deepEqual(pats.map((c) => c.hex.slice(0, 8)), ['02000007', '02010004']);
    await d.style('DIP', 1);
    await until(() => d.view().mes[1].nextStyle === 'DIP', 2000, 'ME2 dip');
    await d.transitionRate(22, 1);
    await until(() => d.view().mes[1].nextStyle === 'DIP' && d.view().mes[1].dipRate === 22, 2000, 'ME2 dip rate');
    assert.match(d.view().mes[1].transitionLabel, /^DIP 22f$/);
    await d.transitionRateStep(1, 1);
    await until(() => d.view().mes[1].dipRate === 23, 2000, 'rate up');
    await d.transitionRateStep(-1, 1);
    await until(() => d.view().mes[1].dipRate === 22, 2000, 'rate down');
  } finally { await stop(); }
});

test('GET /api/core/catalog and the snapshot, and a catalog action drives the mock', async () => {
  const ctx = await setup({});
  const m = new MockAtem({ model: 'chd2me' });
  const overrides = { atem: { host: '127.0.0.1', port: await m.start(0), me: 1 } };
  const systems = new SystemManager({ dataDir: ctx.dataDir, engine: ctx.engine, overrides, autoStart: false });
  const server = createServer(ctx.engine, systems);
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${server.address().port}`;
  const call = async (method, p, body) => {
    const r = await fetch(base + p, { method, headers: body ? { 'Content-Type': 'application/json' } : {}, body: body ? JSON.stringify(body) : undefined });
    return { status: r.status, json: await r.json() };
  };
  try {
    assert.equal((await call('POST', '/api/sys/active', { system: 'atem' })).status, 200);
    await until(() => {
      const v = systems.view('atem');
      return v.status && v.status.connected && (v.mes || []).length === 2 && v.mes[0].wipeRate != null && v.mes[1].wipeRate != null;
    }, 3000, 'connected');
    const cat = (await call('GET', '/api/core/catalog')).json;
    assert.equal(cat.version, 1);
    const atem = cat.systems.find((s) => s.id === 'atem');
    assert.ok(atem, 'the wired ATEM is in the catalog');
    assert.equal(atem.group, 'production switcher');
    assert.equal(atem.type, 'atem');
    for (const id of ['cut', 'auto', 'style', 'wipePattern', 'transitionRate', 'transitionRateUp', 'transitionRateDown', 'transitionRateReset']) {
      const action = atem.actions.find((a) => a.id === id);
      assert.ok(action, id);
      assert.ok(action.options.some((o) => o.id === 'me'), `${id} has an M/E`);
    }
    assert.match(String(atem.variables.find((v) => v.id === 'me1.transition').value), /^(MIX|DIP|WIPE|DVE|STING) \d+f$/);
    const ver = (await call('GET', '/api/version')).json;
    assert.ok(ver.features.includes('actionsCatalog'));
    const snap = (await call('GET', '/api/core')).json;
    assert.equal(snap.catalog.systems.find((s) => s.id === 'atem').id, 'atem');
    assert.ok('atem.me1.transition' in snap.variables);

    const view = () => systems.view('atem');
    assert.equal((await call('POST', '/api/core/catalog/atem/style', { style: 'WIPE', me: 1 })).json.ok, true);
    await until(() => view().mes[0].nextStyle === 'WIPE', 2000, 'ME1 type');
    assert.equal((await call('POST', '/api/core/catalog/atem/wipePattern', { pattern: 9, me: 1 })).json.ok, true);
    assert.equal((await call('POST', '/api/core/catalog/atem/transitionRate', { rate: 33, me: 1 })).json.ok, true);
    assert.equal((await call('POST', '/api/core/catalog/atem/style', { style: 'WIPE', me: 2 })).json.ok, true);
    await until(() => view().mes[1].nextStyle === 'WIPE' && view().mes[0].wipe === 9 && view().mes[0].wipeRate === 33, 2000, 'ME1 pattern and rate');
    assert.equal((await call('POST', '/api/core/catalog/atem/wipePattern', { pattern: 2, me: 2 })).json.ok, true);
    assert.equal((await call('POST', '/api/core/catalog/atem/transitionRateUp', { me: 2, delta: 1 })).json.ok, true);
    await until(() => view().mes[1].wipe === 2 && view().mes[1].wipeRate === 26, 2000, 'ME2 pattern and rate');
    const again = (await call('GET', '/api/core/catalog')).json.systems.find((s) => s.id === 'atem');
    assert.equal(again.variables.find((v) => v.id === 'me1.transition').value, 'WIPE 33f');
    assert.equal(again.variables.find((v) => v.id === 'me2.transition').value, 'WIPE 26f');
    assert.equal(again.variables.find((v) => v.id === 'me1.wipe').value, 9);
    assert.equal((await call('POST', '/api/core/catalog/nope/cut', {})).status, 404);
    assert.equal((await call('POST', '/api/core/catalog/atem/not-a-command', {})).status, 404);
  } finally {
    server.closeClients();
    await new Promise((r) => server.close(r));
    systems.close();
    await m.stop();
    await ctx.teardown();
  }
});
