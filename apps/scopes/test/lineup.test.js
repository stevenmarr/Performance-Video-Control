'use strict';
// Lineup wizard. No DeckLink. No GPU.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const http = require('http');
const L = require('../public/lineup-math.js');
const { pdfFromReport } = require('../lib/lineup-pdf');
const cc = require('../lib/lineup-cc');
const { createLineup } = require('../lib/lineup-http');
const { attachScopes } = require('../lib/service');

const cams = [{ id: 'a', name: 'Cam A' }, { id: 'b', name: 'Cam B' }];

function session(extra) {
  return L.startSession({
    preset: 'full', chart: '11-step', standard: 'legal', crossing: 50,
    cameras: cams, referenceId: 'a', ackColorChecker: true, ...extra,
  });
}

test('quick lineup skips shading, framing, gamma and matrix', () => {
  const quick = L.stepsFor('quick').map((s) => s.id);
  const full = L.stepsFor('full').map((s) => s.id);
  assert.deepEqual(quick, ['S-W5', 'S-W6', 'S-W7', 'S-W10', 'S-W11']);
  assert.deepEqual(full, ['S-W3', 'S-W4', 'S-W5', 'S-W6', 'S-W7', 'S-W8', 'S-W9', 'S-W10', 'S-W11']);
  assert.equal(L.STEPS['S-W3'].skippable, true);
});

test('skip records the step and back does not wipe it', () => {
  const s = session();
  assert.equal(L.currentStepId(s), 'S-W3');
  L.go(s, 'skip');
  assert.equal(s.results['S-W3'].result, 'skipped');
  assert.equal(L.currentStepId(s), 'S-W4');
  L.go(s, 'back');
  assert.equal(L.currentStepId(s), 'S-W3');
  assert.equal(s.results['S-W3'].result, 'skipped');
});

test('a full session can change the reference and the crossing without losing a result', () => {
  const s = session();
  L.go(s, 'next', { rows: [{ id: 'white', state: 'pass' }] });
  L.patchSession(s, { crossing: 60, referenceId: 'b', tolerances: { whitePct: 2 } });
  assert.equal(s.crossing, 60);
  assert.equal(s.referenceId, 'b');
  assert.equal(s.tolerances.whitePct, 2);
  assert.equal(s.results['S-W3'].result, 'passed');
  assert.equal(s.stepIndex, 1);
});

test('ColorChecker needs an acknowledgement, and the warning stays available', () => {
  assert.throws(() => L.startSession({ preset: 'full', chart: 'colorchecker', standard: 'legal', cameras: cams }), /poor fit/);
  const s = session({ chart: 'colorchecker', ackColorChecker: true });
  assert.equal(s.ackColorChecker, true);
  const nine = L.instructionFor({ ...s, stepIndex: s.order.indexOf('S-W9'), order: s.order, chart: 'colorchecker', standard: 'legal', crossing: 50 });
  assert.match(nine.text, /not DSC boxes/);
});

test('match walks the other cameras and never offers a scene-file copy', () => {
  const s = session({ preset: 'quick' });
  while (L.currentStepId(s) !== 'S-W10') L.go(s, 'next');
  assert.equal(L.currentCamera(s).id, 'b');
  L.go(s, 'next');
  assert.equal(L.currentStepId(s), 'S-W11');
  const text = fs.readFileSync(path.join(__dirname, '../public/lineup.js'), 'utf8');
  assert.doesNotMatch(text, /paintLoad|copy scene file from|scene file onto/i);
  assert.match(text, /Do not copy scene files/);
  assert.match(text, /drawImage\(ui\.freeze, 0, 0/);
  assert.match(text, /'screen'/);
  assert.equal(L.buildReport(s).copySceneFiles, false);
});

test('white, black and gray pass or fail against the session tolerance', () => {
  const s = session();
  const legal = (pct) => ({ y: 16 + 219 * (pct / 100), cb: 128, cr: 128 });
  const white = L.summarizePixels([legal(100), legal(100)], { full: false, matrix: '709' });
  const off = L.summarizePixels([legal(97)], { full: false, matrix: '709' });
  const black = L.summarizePixels([legal(0)], { full: false, matrix: '709' });
  const gray = L.summarizePixels([legal(50), legal(50)], { full: false, matrix: '709' });
  const pass = L.judge(s, { white, black, gray }, { preview: true, range: 'legal' });
  assert.equal(pass.find((r) => r.id === 'white').state, 'pass');
  assert.ok(Math.abs(pass.find((r) => r.id === 'white').mv - 700) < 1);
  assert.equal(pass.find((r) => r.id === 'white').advisory, true);
  const fail = L.judge(s, { white: off, black, gray }, { preview: true, range: 'legal' });
  assert.equal(fail.find((r) => r.id === 'white').state, 'fail');
  const none = L.judge(s, {}, { noSignal: true, preview: true });
  assert.equal(none.find((r) => r.id === 'white').state, 'cant-measure');
  const head = session({ standard: 'headroom' });
  const at90 = L.summarizePixels([legal(90)], { full: false, matrix: '709' });
  assert.equal(L.judge(head, { white: at90 }, { preview: true, range: 'legal' }).find((r) => r.id === 'white').state, 'pass');
});

test('ChromaDuMonde uses ×1.875 and a 75% red chip can pass', () => {
  assert.equal(L.vectorGainFor('cdm', true).gain, 1.875);
  assert.equal(L.vectorGainFor('cdm', false).gain, 2);
  assert.match(L.vectorGainFor('11-step', true).note, /×2/);
  const y = 0.2126 * 0.75;
  const pb = (0 - y) / 1.8556;
  const pr = (0.75 - y) / 1.5748;
  const chip = { pb: pb / 1.875, pr: pr / 1.875, pct: 40, rPct: 40, gPct: 40, bPct: 40, rgbSpread: 0 };
  const s = session({ chart: 'cdm' });
  const row = L.judge(s, { chip, gain: 1.875 }, { preview: true }).find((r) => r.id === 'vector');
  assert.equal(row.state, 'pass');
  const poor = L.judge(session({ chart: 'colorchecker', ackColorChecker: true }), { chip, gain: 1 }, { preview: true }).find((r) => r.id === 'vector');
  assert.equal(poor.state, 'cant-measure');
});

test('a report is version 1, drops an address, and still reads with an unknown field', () => {
  const s = session();
  s.showName = 'Sunday';
  s.operator = 'Steven';
  L.go(s, 'skip');
  const report = L.buildReport(s, { preview: true });
  report.steps[0].at = { local: '2026-12-04T10:00:00-06:00', iso: '2026-12-04T16:00:00.000Z' };
  report.note = report.note + ' host 192.0.2.10';
  report.password = 'nope';
  const clean = L.scrub(report);
  assert.equal(clean.password, undefined);
  assert.doesNotMatch(JSON.stringify(clean), /192\.0\.2\.10/);
  assert.equal(clean.version, 1);
  const read = L.readReport(JSON.stringify({ ...clean, futureKnob: 1 }));
  assert.equal(read.showName, 'Sunday');
  assert.equal(read.steps[0].result, 'skipped');
  assert.equal(read.futureKnob, undefined);
  assert.equal(read.tolerances.whitePct, 1);
  const pdf = pdfFromReport(clean);
  assert.equal(pdf.slice(0, 4).toString(), '%PDF');
  assert.match(pdf.toString('utf8'), /Sunday/);
});

test('layouts put the step tiles on the dock and close the others', () => {
  const lay = L.layoutFor('S-W8', 24);
  const open = lay.filter((t) => !t.closed).map((t) => t.id);
  assert.deepEqual(open, ['ltng', 'wfm', 'pic']);
  assert.equal(L.scopeSetup('S-W6', session()).vHi, 0.10);
  assert.equal(L.scopeSetup('S-W7', session({ standard: 'headroom' })).targetPct, 90);
});

test('Control Center proposals stay on the existing paint ops and refuse a scene copy', () => {
  const catalog = { ops: [
    { id: 'kneeMode', options: [['0', 'OFF'], ['1', 'MANUAL'], ['2', 'AUTO']] },
    { id: 'detail', type: 'toggle' },
    { id: 'gain', options: [['08', '0dB'], ['0A', '6dB']] },
    { id: 'irisMode', type: 'toggle' },
    { id: 'masterPed', type: 'range' },
    { id: 'awb' },
    { id: 'abb' },
    { id: 'paintLoad' },
  ]};
  const prop = cc.proposals({ values: { kneeMode: '2', detail: true, gain: '0A', irisMode: true, masterPed: 12 } }, catalog);
  const knee = prop.rows.find((r) => r.id === 'knee');
  assert.equal(knee.currentLabel, 'AUTO');
  assert.equal(knee.proposedLabel, 'Off');
  assert.equal(prop.rows.find((r) => r.id === 'whiteClip').manual, true);
  assert.equal(prop.rows.find((r) => r.id === 'gain').proposed, '08');
  assert.equal(prop.copySceneFiles, false);
  assert.throws(() => cc.changesFrom({ changes: [{ op: 'paintLoad', value: 1 }] }), /scene file/);
  assert.throws(() => cc.changesFrom({ changes: [{ op: 'scene', value: 1 }] }), /scene file/);
  const changes = cc.changesFrom({ changes: [{ op: 'kneeMode', value: '0' }] });
  assert.deepEqual(cc.commandBody('cam1', changes[0]), { cam: 'cam1', op: 'kneeMode', value: '0' });
  const camsFrom = cc.camerasFromViews({ views: { ptz: { cameras: [{ id: 'cam1', name: 'Wide', host: '192.0.2.9' }] } } });
  assert.equal(camsFrom[0].name, 'Wide');
  assert.equal(camsFrom[0].host, undefined);
});

function mockRes() {
  const res = { status: 0, body: '', writeHead(s) { this.status = s; }, end(b) { this.body = b; this.json = JSON.parse(b); } };
  return res;
}

test('lineup triggers are loopback unless a key is set, and a report file has no key', async () => {
  const data = fs.mkdtempSync(path.join(os.tmpdir(), 'scopes-lu-'));
  const cfg = { lineupLan: true, lineupKey: 'secret-key', controlCenterKey: 'secret-key' };
  const lu = createLineup({ cfg, save() {}, dataDir: data, log() {} });
  const blocked = mockRes();
  await lu.handle({ method: 'POST', socket: { remoteAddress: '192.0.2.8' }, headers: {} }, blocked, new URL('http://x/api/scopes/lineup/next'));
  assert.equal(blocked.status, 403);
  assert.doesNotMatch(blocked.body, /secret-key/);
  const ok = mockRes();
  await lu.handle({ method: 'POST', socket: { remoteAddress: '127.0.0.1' }, headers: {} }, ok, new URL('http://x/api/scopes/lineup/next'));
  assert.equal(ok.status, 200);
  assert.equal(ok.json.action, 'next');
  const lan = mockRes();
  await lu.handle({ method: 'POST', socket: { remoteAddress: '192.0.2.8' }, headers: { 'x-scopes-key': 'secret-key' } }, lan, new URL('http://x/api/scopes/lineup/back'));
  assert.equal(lan.status, 200);
  const srv = http.createServer((req, res) => { res.writeHead(404); res.end(); });
  const sc = attachScopes(srv, { dataDir: data, log() {} });
  await new Promise((resolve) => srv.listen(0, '127.0.0.1', resolve));
  const port = srv.address().port;
  const settings = await fetch(`http://127.0.0.1:${port}/api/scopes/settings`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ controlCenterKey: 'secret-key', lineupKey: 'secret-key', lineupLan: false }),
  });
  const pub = await settings.json();
  assert.equal(pub.controlCenterHasKey, true);
  assert.equal(pub.lineupHasKey, true);
  assert.equal(JSON.stringify(pub).includes('secret-key'), false);
  const report = L.buildReport(session(), { preview: true });
  report.note = `${report.note || ''} host 192.0.2.10 secret-key`;
  const posted = await fetch(`http://127.0.0.1:${port}/api/scopes/lineup/report`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ report }),
  });
  const body = await posted.json();
  assert.equal(posted.status, 200, JSON.stringify(body));
  const json = fs.readFileSync(path.join(data, 'lineups', body.json), 'utf8');
  assert.doesNotMatch(json, /secret-key/);
  assert.doesNotMatch(json, /192\.0\.2\.10/);
  assert.match(json, /\[redacted\]/);
  assert.equal(json.includes('"version": 1'), true);
  const pdf = fs.readFileSync(path.join(data, 'lineups', body.pdf));
  assert.equal(pdf.slice(0, 4).toString(), '%PDF');
  assert.doesNotMatch(pdf.toString('latin1'), /secret-key/);
  const off = await fetch(`http://127.0.0.1:${port}/api/scopes/lineup/next`, { method: 'POST' });
  assert.equal(off.status, 200);
  if (typeof srv.closeAllConnections === 'function') srv.closeAllConnections();
  await sc.close();
  await new Promise((resolve) => srv.close(resolve));
  fs.rmSync(data, { recursive: true, force: true });
});

test('confirm false does not write, and confirm true posts the existing op', async () => {
  const hits = [];
  const ccServer = http.createServer((req, res) => {
    let raw = '';
    req.on('data', (c) => { raw += c; });
    req.on('end', () => {
      hits.push({ url: req.url, raw });
      if (req.url === '/api/sys/ptz/cameras/cam1/status') {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ id: 'cam1', values: { kneeMode: '1', detail: false, gain: '08', irisMode: false, masterPed: 0 } }));
        return;
      }
      if (req.url === '/api/sys/ptz/cameras/cam1/catalog') {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ ops: [
          { id: 'kneeMode', options: [['0', 'OFF'], ['1', 'MANUAL']] },
          { id: 'detail' }, { id: 'gain', options: [['08', '0dB']] }, { id: 'irisMode' }, { id: 'masterPed' }, { id: 'awb' },
        ] }));
        return;
      }
      if (req.url === '/api/sys/ptz/cmd/op') {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ ok: true }));
        return;
      }
      res.writeHead(404); res.end();
    });
  });
  await new Promise((resolve) => ccServer.listen(0, '127.0.0.1', resolve));
  const base = `http://127.0.0.1:${ccServer.address().port}`;
  const read = await cc.readCamera(base, '', 'cam1', 'ptz');
  assert.equal(read.proposal.rows.find((r) => r.id === 'knee').currentLabel, 'MANUAL');
  const preview = cc.changesFrom({ confirm: false, changes: [{ op: 'kneeMode', value: '0' }] });
  assert.equal(preview.length, 1);
  assert.equal(hits.some((h) => h.url === '/api/sys/ptz/cmd/op'), false);
  await cc.applyChanges(base, '', 'cam1', 'ptz', preview);
  assert.equal(hits.filter((h) => h.url === '/api/sys/ptz/cmd/op').length, 1);
  assert.match(hits.filter((h) => h.url === '/api/sys/ptz/cmd/op')[0].raw, /kneeMode/);
  if (typeof ccServer.closeAllConnections === 'function') ccServer.closeAllConnections();
  await new Promise((resolve) => ccServer.close(resolve));
});

test('a sample box at the top of the picture reads the top row of the analysis buffer', () => {
  const w = 4; const h = 4; const data = new Uint8Array(w * h * 4);
  for (let x = 0; x < w; x++) {
    const top = x * 4; data[top] = 235; data[top + 1] = 128; data[top + 2] = 128;
    const bot = ((h - 1) * w + x) * 4; data[bot] = 16; data[bot + 1] = 128; data[bot + 2] = 128;
  }
  const hi = L.summarizeAnalysis({ data, w, h }, { x: 0, y: 0, w: 1, h: 0.25 }, { full: false, matrix: '709' });
  const lo = L.summarizeAnalysis({ data, w, h }, { x: 0, y: 0.75, w: 1, h: 0.25 }, { full: false, matrix: '709' });
  assert.ok(hi.pct > 90, `top box ${hi.pct}`);
  assert.ok(lo.pct < 5, `bottom box ${lo.pct}`);
});

test('paint-extras layout stays flat, and black stays zoomed with low pass', () => {
  assert.equal(L.scopeSetup('S-W5', session()).filter, 0);
  assert.equal(L.scopeSetup('S-W6', session()).filter, 1);
  assert.equal(L.scopeSetup('S-W6', session()).vHi, 0.10);
  assert.equal(L.scopeSetup('S-W3', session()).vgain, 10);
});

test('a one-camera lineup skips match instead of passing a camera that is not there', () => {
  const s = session({ cameras: [{ id: 'a', name: 'Only' }], referenceId: 'a', preset: 'quick' });
  while (L.currentStepId(s) !== 'S-W10') L.go(s, 'next');
  assert.equal(L.matchBoard(s).length, 0);
  L.go(s, 'next');
  assert.equal(L.currentStepId(s), 'S-W11');
  assert.equal(s.results['S-W10:'].result, 'skipped');
});

test('match lists the other cameras and keeps a pass when you move to the next one', () => {
  const s = session({
    cameras: [{ id: 'a', name: 'A' }, { id: 'b', name: 'B' }, { id: 'c', name: 'C' }],
    referenceId: 'a', preset: 'quick',
  });
  while (L.currentStepId(s) !== 'S-W10') L.go(s, 'next');
  assert.deepEqual(L.matchBoard(s).map((c) => c.result), ['open', 'open']);
  L.go(s, 'fail');
  assert.equal(L.currentCamera(s).id, 'c');
  assert.deepEqual(L.matchBoard(s).map((c) => [c.name, c.result]), [['B', 'failed'], ['C', 'open']]);
  assert.equal(L.progress(s).cameraIndex, 1);
  assert.equal(L.progress(s).cameraCount, 2);
});

test('white shading passes a flat field near centre and fails a tilt', () => {
  const flat = { pct: 80, pb: 0.004, pr: 0.004, flat: { left: 80, right: 80.4, top: 79.8, bottom: 80.1, rLeft: 80, rRight: 80.2, gLeft: 80, gRight: 80, bLeft: 80, bRight: 80.3 } };
  const tilt = { pct: 80, pb: 0.08, pr: 0.08, flat: { left: 70, right: 92, top: 80, bottom: 80, rLeft: 70, rRight: 92, gLeft: 80, gRight: 80, bLeft: 80, bRight: 80 } };
  const ok = L.judge(session(), { shade: flat, centre: flat }, { preview: true });
  assert.equal(ok.find((r) => r.id === 'shade').state, 'pass');
  assert.equal(ok.find((r) => r.id === 'centre').state, 'pass');
  const bad = L.judge(session(), { shade: tilt, centre: tilt }, { preview: true });
  assert.equal(bad.find((r) => r.id === 'shade').state, 'fail');
  assert.match(bad.find((r) => r.id === 'shade').note, /CCU/);
  assert.equal(bad.find((r) => r.id === 'centre').state, 'fail');
});

test('talent numbers are hints, and a second colour chip is judged on its own', () => {
  const legal = (pct) => ({ y: 16 + 219 * (pct / 100), cb: 128, cr: 128 });
  const white = L.summarizePixels([legal(100)], { full: false, matrix: '709' });
  const talent = L.judge(session(), { white }, { preview: true, talent: true, range: 'legal' });
  assert.equal(talent.find((r) => r.id === 'white').state, 'hint');
  const y = 0.2126 * 0.75;
  const inside = { pb: ((0 - y) / 1.8556) / 1.875, pr: ((0.75 - y) / 1.5748) / 1.875 };
  const outside = { pb: 0.2, pr: 0.2 };
  const rows = L.judge(session({ chart: 'cdm' }), { chips: [inside, outside], gain: 1.875 }, { preview: true });
  assert.equal(rows.find((r) => r.id === 'vector').state, 'pass');
  assert.equal(rows.find((r) => r.id === 'vector2').state, 'fail');
});

test('Control Center values pre-tick only the rows that already match the lineup', () => {
  const catalog = { ops: [
    { id: 'kneeMode', options: [['0', 'OFF'], ['1', 'MANUAL'], ['2', 'AUTO']] },
    { id: 'detail', type: 'toggle' },
    { id: 'gain', options: [['08', '0dB'], ['0A', '6dB']] },
    { id: 'irisMode', type: 'toggle' },
    { id: 'masterPed', type: 'range' },
  ]};
  const lined = cc.proposals({ values: { kneeMode: '0', detail: false, gain: '08', irisMode: false, masterPed: 0 } }, catalog);
  assert.deepEqual(L.ticksFromProposal('S-W5', lined), {
    knee: true, autoKnee: true, detail: true, gain0: true, autoIris: true,
  });
  assert.deepEqual(L.ticksFromProposal('S-W3', lined), { gain0: true, noAutoIris: true });
  assert.deepEqual(L.ticksFromProposal('S-W6', lined), { pedestal: true });
  const auto = cc.proposals({ values: { kneeMode: '2', detail: true, gain: '0A', irisMode: true, masterPed: 12 } }, catalog);
  assert.deepEqual(L.ticksFromProposal('S-W5', auto), {});
  const manual = cc.proposals({ values: { kneeMode: '1', detail: false, gain: '08', irisMode: false, masterPed: 0 } }, catalog);
  const mid = L.ticksFromProposal('S-W5', manual);
  assert.equal(mid.knee, undefined);
  assert.equal(mid.autoKnee, true);
  for (const key of Object.keys(L.DEFAULT_TOLERANCES)) {
    assert.equal(typeof L.TOLERANCE_LABELS[key], 'string');
    assert.notEqual(L.TOLERANCE_LABELS[key], key);
  }
});
