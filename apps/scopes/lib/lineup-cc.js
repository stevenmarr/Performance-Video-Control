'use strict';
// Talks to Control Center's existing camera API. No new camera protocol.
// Nothing here copies a scene file, a LUT or a paint preset.
// Built, waiting for Steven to check.

const ALLOWED = new Set(['kneeMode', 'detail', 'gain', 'irisMode', 'masterPed', 'pedestal', 'awb', 'abb']);
const BLOCKED = /scene|paintLoad|paintSave|copy|lut|preset/i;

function camerasFromViews(body) {
  const views = body && body.views && typeof body.views === 'object' ? body.views : {};
  const out = [];
  const seen = new Set();
  for (const [instance, view] of Object.entries(views)) {
    const cams = view && Array.isArray(view.cameras) ? view.cameras : [];
    for (const c of cams) {
      if (!c || !c.id) continue;
      const key = `${instance}:${c.id}`;
      if (seen.has(key)) continue;
      seen.add(key);
      out.push({
        id: String(c.id),
        name: String(c.name || c.id).slice(0, 40),
        instance: String(instance).slice(0, 40),
        model: c.model ? String(c.model).slice(0, 64) : '',
      });
    }
  }
  return out;
}

function opById(catalog, id) {
  const ops = catalog && Array.isArray(catalog.ops) ? catalog.ops : [];
  return ops.find((o) => o && o.id === id) || null;
}

function optionLabel(op, value) {
  if (!op || !Array.isArray(op.options)) return value == null ? '' : String(value);
  const hit = op.options.find((pair) => String(pair[0]) === String(value));
  return hit ? String(hit[1]) : String(value);
}

function gainZero(op) {
  if (!op || !Array.isArray(op.options)) return null;
  const hit = op.options.find((pair) => /0(\.0+)?\s*dB/i.test(String(pair[1])));
  return hit ? String(hit[0]) : null;
}

function row(partial) {
  return {
    id: partial.id,
    label: partial.label,
    manual: !!partial.manual,
    op: partial.op || null,
    current: partial.current == null ? null : partial.current,
    currentLabel: partial.currentLabel || (partial.manual ? 'Set this on the camera' : 'Not reported'),
    proposed: partial.proposed == null ? null : partial.proposed,
    proposedLabel: partial.proposedLabel || '',
    execute: !!partial.execute,
    writable: !!partial.writable,
  };
}

function proposals(status, catalog) {
  const values = status && status.values && typeof status.values === 'object' ? status.values : (status || {});
  const ops = catalog && Array.isArray(catalog.ops) ? catalog : { ops: [] };
  const knee = opById(ops, 'kneeMode');
  const detail = opById(ops, 'detail');
  const gain = opById(ops, 'gain');
  const iris = opById(ops, 'irisMode');
  const ped = opById(ops, 'masterPed') || opById(ops, 'pedestal');
  const awb = opById(ops, 'awb');
  const abb = opById(ops, 'abb');
  const zero = gainZero(gain);
  const kneeVal = values.kneeMode;
  const rows = [
    knee ? row({
      id: 'knee', label: 'Knee', op: 'kneeMode', current: kneeVal, currentLabel: optionLabel(knee, kneeVal),
      proposed: '0', proposedLabel: 'Off', writable: true,
    }) : row({ id: 'knee', label: 'Knee', manual: true }),
    knee ? row({
      id: 'autoKnee', label: 'Auto knee', op: 'kneeMode', current: kneeVal, currentLabel: optionLabel(knee, kneeVal),
      proposed: '0', proposedLabel: 'Off', writable: true,
    }) : row({ id: 'autoKnee', label: 'Auto knee', manual: true }),
    detail ? row({
      id: 'detail', label: 'Detail', op: 'detail', current: values.detail,
      currentLabel: values.detail == null ? 'Not reported' : (values.detail ? 'On' : 'Off'),
      proposed: false, proposedLabel: 'Off', writable: true,
    }) : row({ id: 'detail', label: 'Detail', manual: true }),
    row({ id: 'whiteClip', label: 'White clip', manual: true, currentLabel: 'Not in Control Center. Tick it when you have set it.' }),
    gain && zero != null ? row({
      id: 'gain', label: 'Gain', op: 'gain', current: values.gain, currentLabel: optionLabel(gain, values.gain),
      proposed: zero, proposedLabel: '0 dB', writable: true,
    }) : row({ id: 'gain', label: 'Gain 0 dB', manual: true }),
    iris ? row({
      id: 'autoIris', label: 'Auto iris', op: 'irisMode', current: values.irisMode,
      currentLabel: values.irisMode == null ? 'Not reported' : (values.irisMode ? 'On' : 'Off'),
      proposed: false, proposedLabel: 'Off', writable: true,
    }) : row({ id: 'autoIris', label: 'Auto iris', manual: true }),
    ped ? row({
      id: 'pedestal', label: 'Pedestal', op: ped.id, current: values[ped.id], currentLabel: String(values[ped.id] == null ? 'Not reported' : values[ped.id]),
      proposed: 0, proposedLabel: '0', writable: true,
    }) : row({ id: 'pedestal', label: 'Pedestal', manual: true }),
  ];
  const actions = [];
  if (awb) actions.push({ id: 'awb', label: 'Auto white balance', op: 'awb', execute: true });
  else actions.push({ id: 'awb', label: 'Auto white balance', manual: true });
  if (abb) actions.push({ id: 'abb', label: 'Auto black balance', op: 'abb', execute: true });
  else actions.push({ id: 'abb', label: 'Auto black balance', manual: true });
  return { rows, actions, copySceneFiles: false };
}

function changesFrom(body) {
  const list = body && Array.isArray(body.changes) ? body.changes : [];
  const out = [];
  for (const c of list) {
    if (!c || !c.op) continue;
    const op = String(c.op);
    if (BLOCKED.test(op) || !ALLOWED.has(op)) {
      throw Object.assign(new Error(`Refusing "${op}". The lineup never copies a scene file, LUT or paint preset, and only writes the paint extras on this step.`), { status: 400 });
    }
    out.push({ op, value: c.value, execute: op === 'awb' || op === 'abb' });
  }
  return out;
}

function commandBody(cam, change) {
  const body = { cam: String(cam) };
  body.op = change.op;
  if (!change.execute) body.value = change.value;
  return body;
}

async function ccFetch(base, key, path, opts, fetchImpl) {
  const root = String(base || '').trim().replace(/\/$/, '');
  if (!/^https?:\/\//i.test(root)) throw Object.assign(new Error('Set the Control Center URL in INPUTS first'), { status: 400 });
  const headers = { Accept: 'application/json' };
  if (key) headers['X-Api-Key'] = key;
  const init = { method: (opts && opts.method) || 'GET', headers };
  if (opts && opts.body != null) {
    headers['Content-Type'] = 'application/json';
    init.body = JSON.stringify(opts.body);
  }
  let res;
  try { res = await fetchImpl(`${root}${path}`, init); }
  catch (e) { throw Object.assign(new Error(`Control Center is not reachable (${e.message})`), { status: 502 }); }
  const text = await res.text();
  let json = null;
  try { json = text ? JSON.parse(text) : null; } catch { json = { error: text.slice(0, 200) }; }
  if (!res.ok) {
    const msg = (json && (json.error || json.message)) || `Control Center returned ${res.status}`;
    throw Object.assign(new Error(msg), { status: res.status === 423 ? 423 : 502 });
  }
  return json;
}

async function readCamera(base, key, cam, instance, fetchImpl) {
  const inst = instance || 'ptz';
  const fetchFn = fetchImpl || global.fetch;
  const [status, catalog] = await Promise.all([
    ccFetch(base, key, `/api/sys/${encodeURIComponent(inst)}/cameras/${encodeURIComponent(cam)}/status`, {}, fetchFn),
    ccFetch(base, key, `/api/sys/${encodeURIComponent(inst)}/cameras/${encodeURIComponent(cam)}/catalog`, {}, fetchFn),
  ]);
  return { status, catalog, proposal: proposals(status, catalog) };
}

async function applyChanges(base, key, cam, instance, changes, fetchImpl) {
  const inst = instance || 'ptz';
  const fetchFn = fetchImpl || global.fetch;
  const wrote = [];
  for (const change of changes) {
    const body = commandBody(cam, change);
    await ccFetch(base, key, `/api/sys/${encodeURIComponent(inst)}/cmd/op`, { method: 'POST', body }, fetchFn);
    wrote.push({ op: change.op, value: change.execute ? null : change.value });
  }
  return { ok: true, wrote, copySceneFiles: false };
}

module.exports = {
  ALLOWED, camerasFromViews, proposals, changesFrom, commandBody, readCamera, applyChanges, ccFetch, gainZero,
};
