'use strict';
// Control Center is a client of the Scopes app. It does not host Scopes.
// Lineup Next / Back / Skip POST to the Scopes process. The default address
// is this computer. If Control Center runs on the Pi, 127.0.0.1 is the Pi.

const DEFAULT_BASE = 'http://127.0.0.1:8092';
const STEPS = Object.freeze(['next', 'back', 'skip']);

let base = DEFAULT_BASE;

function cleanBase(raw) {
  const s = String(raw == null ? '' : raw).trim().replace(/\/+$/, '');
  if (!s) return DEFAULT_BASE;
  let u;
  try { u = new URL(s); } catch { return DEFAULT_BASE; }
  if (u.protocol !== 'http:' && u.protocol !== 'https:') return DEFAULT_BASE;
  if (u.username || u.password) return DEFAULT_BASE;
  if (u.pathname !== '/' && u.pathname !== '') return DEFAULT_BASE;
  return u.origin;
}

function setBase(raw) {
  base = cleanBase(raw);
  return base;
}

function getBase() {
  return base;
}

function plainError(err, root) {
  const code = (err && err.cause && err.cause.code) || (err && err.code) || '';
  if (code === 'ECONNREFUSED' || code === 'ENOTFOUND' || code === 'EHOSTUNREACH' || code === 'ETIMEDOUT' || code === 'ECONNRESET' || (err && err.name === 'AbortError')) {
    return `Scopes is not answering at ${root}. If Control Center is on the Pi, 127.0.0.1 is the Pi, not the Mac that runs Scopes. Type the Mac address in the lineup box. Nothing on the show was changed.`;
  }
  const msg = err && err.message ? String(err.message) : 'no answer';
  return `Lineup did not move (${msg}). Nothing on the show was changed.`;
}

async function postStep(step, rawBase) {
  const which = String(step || '');
  if (!STEPS.includes(which)) {
    const err = new Error('Unknown lineup step');
    err.status = 400;
    throw err;
  }
  const root = cleanBase(rawBase == null ? base : rawBase);
  const url = `${root}/api/scopes/lineup/${which}`;
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 2500);
  if (timer.unref) timer.unref();
  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: '{}',
      signal: ctrl.signal,
    });
    if (!res.ok) {
      const err = new Error(`Scopes answered ${res.status}. The lineup step was not taken.`);
      err.status = res.status >= 400 && res.status < 600 ? res.status : 502;
      throw err;
    }
    return { ok: true, step: which };
  } catch (e) {
    if (e && e.status && e.message && e.message.startsWith('Scopes answered')) throw e;
    const err = new Error(plainError(e, root));
    err.status = 502;
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

module.exports = { DEFAULT_BASE, STEPS, cleanBase, setBase, getBase, postStep, plainError };
