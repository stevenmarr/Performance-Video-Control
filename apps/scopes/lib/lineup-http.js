'use strict';
// Lineup HTTP: triggers, reports, and the Control Center hook.
// Triggers accept loopback with no key. A LAN caller needs the key.
// The key is never written into a report or a log line.
const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');
const { pdfFromReport } = require('./lineup-pdf');
const cc = require('./lineup-cc');
const L = require('../public/lineup-math');

function loopback(addr) {
  const a = String(addr || '').replace(/^::ffff:/, '');
  return a === '127.0.0.1' || a === '::1' || a === 'localhost';
}

function safeName(name) {
  const base = path.basename(String(name || ''));
  if (!/^[\w.-]{1,80}\.(json|pdf)$/.test(base)) return null;
  return base;
}

function stamp(d) {
  const pad = (n) => String(n).padStart(2, '0');
  const off = -d.getTimezoneOffset();
  const sign = off >= 0 ? '+' : '-';
  const abs = Math.abs(off);
  const local = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}${sign}${pad(Math.floor(abs / 60))}:${pad(abs % 60)}`;
  return { local, iso: d.toISOString() };
}

function fileStamp(d) {
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}-${pad(d.getHours())}${pad(d.getMinutes())}`;
}

function slug(s) {
  return String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40);
}

function createLineup({ cfg, save, dataDir, log = () => {} }) {
  const events = [];
  let seq = 0;
  const dir = () => path.join(dataDir, 'lineups');

  function authorized(req) {
    if (loopback(req.socket && req.socket.remoteAddress)) return true;
    if (!cfg.lineupLan) return false;
    const key = cfg.lineupKey;
    if (!key) return false;
    const got = req.headers['x-scopes-key'] || '';
    return got === key;
  }

  function deny(res) {
    res.writeHead(403, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
    res.end(JSON.stringify({ error: 'Lineup triggers accept this Mac only, unless you turn on LAN access and set a key.' }));
  }

  function push(action) {
    const ev = { id: ++seq, action, at: new Date().toISOString() };
    events.push(ev);
    if (events.length > 30) events.shift();
    return ev;
  }

  function readBody(req, limit) {
    return new Promise((resolve, reject) => {
      let raw = '';
      req.on('data', (c) => {
        raw += c;
        if (raw.length > (limit || 200000)) { req.destroy(); reject(Object.assign(new Error('Body too large'), { status: 400 })); }
      });
      req.on('end', () => {
        try { resolve(raw ? JSON.parse(raw) : {}); }
        catch { reject(Object.assign(new Error('Invalid JSON body'), { status: 400 })); }
      });
      req.on('error', reject);
    });
  }

  function send(res, status, obj) {
    res.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
    res.end(JSON.stringify(obj));
  }

  async function handle(req, res, url) {
    if (!url.pathname.startsWith('/api/scopes/lineup')) return false;
    const open = url.pathname === '/api/scopes/lineup/next'
      || url.pathname === '/api/scopes/lineup/back'
      || url.pathname === '/api/scopes/lineup/skip'
      || url.pathname === '/api/scopes/lineup/trigger';
    if (open && !authorized(req)) { deny(res); return true; }

    if (req.method === 'POST' && (url.pathname === '/api/scopes/lineup/next' || url.pathname === '/api/scopes/lineup/back' || url.pathname === '/api/scopes/lineup/skip')) {
      const action = url.pathname.slice(url.pathname.lastIndexOf('/') + 1);
      send(res, 200, push(action));
      return true;
    }
    if (req.method === 'GET' && url.pathname === '/api/scopes/lineup/trigger') {
      const since = Number(url.searchParams.get('since') || 0);
      send(res, 200, { events: events.filter((e) => e.id > since) });
      return true;
    }
    if (req.method === 'GET' && url.pathname === '/api/scopes/lineup/reports') {
      let names = [];
      try { names = fs.readdirSync(dir()).filter((n) => /\.(json|pdf)$/.test(n)).sort().reverse(); } catch { names = []; }
      send(res, 200, { folder: dir(), reports: names });
      return true;
    }
    if (req.method === 'GET' && url.pathname === '/api/scopes/lineup/file') {
      const name = safeName(url.searchParams.get('name'));
      if (!name) { send(res, 400, { error: 'Bad file name' }); return true; }
      const abs = path.join(dir(), name);
      if (!abs.startsWith(dir())) { send(res, 400, { error: 'Bad file name' }); return true; }
      fs.readFile(abs, (err, buf) => {
        if (err) { send(res, 404, { error: 'Not found' }); return; }
        const type = name.endsWith('.pdf') ? 'application/pdf' : 'application/json';
        res.writeHead(200, { 'Content-Type': type, 'Cache-Control': 'no-store' });
        res.end(buf);
      });
      return true;
    }
    if (req.method === 'POST' && url.pathname === '/api/scopes/lineup/folder') {
      const folder = dir();
      fs.mkdirSync(folder, { recursive: true });
      if (process.platform === 'darwin') {
        try { spawn('open', [folder], { detached: true, stdio: 'ignore' }).unref(); } catch (e) { log('warn', `Lineup folder: ${e.message}`); }
        send(res, 200, { folder, opened: true });
      } else send(res, 200, { folder, opened: false });
      return true;
    }
    if (req.method === 'POST' && url.pathname === '/api/scopes/lineup/report') {
      try {
        const body = await readBody(req);
        const report = body && body.report;
        if (!report || typeof report !== 'object' || Array.isArray(report)) throw Object.assign(new Error('Report JSON is missing'), { status: 400 });
        const clean = L.scrub(report);
        const when = new Date();
        const times = stamp(when);
        clean.savedAt = times;
        if (Array.isArray(clean.steps)) {
          for (const s of clean.steps) if (s && !s.at) s.at = times;
        }
        const folder = dir();
        fs.mkdirSync(folder, { recursive: true });
        const base = `${fileStamp(when)}${slug(clean.showName) ? `-${slug(clean.showName)}` : ''}`;
        const jsonName = `${base}.json`;
        const pdfName = `${base}.pdf`;
        let jsonText = JSON.stringify(clean, null, 2);
        for (const secret of [cfg.lineupKey, cfg.controlCenterKey]) {
          if (secret) jsonText = jsonText.split(secret).join('[redacted]');
        }
        fs.writeFileSync(path.join(folder, jsonName), jsonText);
        fs.writeFileSync(path.join(folder, pdfName), pdfFromReport(JSON.parse(jsonText)));
        send(res, 200, { ok: true, folder, json: jsonName, pdf: pdfName });
      } catch (e) {
        send(res, e.status || 400, { error: e.message });
      }
      return true;
    }
    if (req.method === 'GET' && url.pathname === '/api/scopes/lineup/cc/cameras') {
      try {
        const body = await cc.ccFetch(cfg.controlCenterUrl, cfg.controlCenterKey, '/api/sys/views', {}, global.fetch);
        send(res, 200, { cameras: cc.camerasFromViews(body), connected: true });
      } catch (e) {
        send(res, 200, { cameras: [], connected: false, error: e.message });
      }
      return true;
    }
    if (req.method === 'POST' && url.pathname === '/api/scopes/lineup/cc/read') {
      try {
        const body = await readBody(req);
        const cam = String(body.cam || '');
        if (!cam) throw Object.assign(new Error('Name the camera'), { status: 400 });
        const got = await cc.readCamera(cfg.controlCenterUrl, cfg.controlCenterKey, cam, body.instance || 'ptz');
        send(res, 200, { connected: true, proposal: got.proposal });
      } catch (e) {
        send(res, e.status || 502, { error: e.message, connected: false });
      }
      return true;
    }
    if (req.method === 'POST' && url.pathname === '/api/scopes/lineup/cc/apply') {
      try {
        const body = await readBody(req);
        const changes = cc.changesFrom(body);
        if (!body.confirm) {
          send(res, 200, { confirm: false, preview: changes, note: 'Nothing was written. Confirm to send these changes.' });
          return true;
        }
        const cam = String(body.cam || '');
        if (!cam) throw Object.assign(new Error('Name the camera'), { status: 400 });
        const result = await cc.applyChanges(cfg.controlCenterUrl, cfg.controlCenterKey, cam, body.instance || 'ptz', changes);
        send(res, 200, result);
      } catch (e) {
        send(res, e.status || 502, { error: e.message });
      }
      return true;
    }
    send(res, 404, { error: 'No lineup route' });
    return true;
  }

  return { handle, push, loopback, dir };
}

module.exports = { createLineup, loopback };
