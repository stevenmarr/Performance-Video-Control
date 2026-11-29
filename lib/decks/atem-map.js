'use strict';
// Button mappings for the ATEM switcher page. A slot points at a source,
// a macro, or a Control Center memory. The same map is used on every M/E
// unless the ATEM view says bus mapping is per M/E.

const FLEX = 7;
const SLOTS = 16;
const EFFECTS = ['MIX', 'DIP', 'WIPE', 'DVE', 'STING'];
const EFFECT_STYLE = { MIX: 'MIX', DIP: 'DIP', WIPE: 'WIPE', DVE: 'DVE', STING: 'STING' };
const WIPES = ['L-R', 'R-L', 'T-B', 'B-T', 'TL', 'TR', 'BL', 'BR', 'CIRCLE', 'BOX', 'DIAMOND', 'CROSS', 'BARS', 'DIAG', 'CLOCK', 'IRIS', 'SQUARE', 'CORNER'];

function emptyFlex() {
  return [
    Array.from({ length: FLEX }, (_, i) => ({ kind: 'macro', id: i })),
    Array.from({ length: FLEX }, (_, i) => ({ kind: 'memory', id: i + 1 })),
    Array.from({ length: FLEX }, () => ({ kind: 'none', id: 0 })),
    Array.from({ length: FLEX }, () => ({ kind: 'none', id: 0 })),
  ];
}

function cleanSlotList(raw) {
  if (!Array.isArray(raw)) return null;
  const out = [];
  for (let i = 0; i < SLOTS; i++) {
    const n = Number(raw[i]);
    out.push(Number.isInteger(n) ? n : null);
  }
  return out;
}

function cleanFlexItem(raw, fallback) {
  if (raw && raw.kind === 'none') return { kind: 'none', id: 0 };
  if (!raw || (raw.kind !== 'macro' && raw.kind !== 'memory')) return fallback;
  const id = Number(raw.id);
  if (!Number.isInteger(id) || id < 0 || id > 99) return fallback;
  return { kind: raw.kind, id };
}

function cleanMap(raw) {
  const base = { flex: emptyFlex(), slots: null, perMe: {} };
  if (!raw || typeof raw !== 'object') return base;
  if (Array.isArray(raw.flex)) {
    raw.flex.slice(0, 4).forEach((bank, b) => {
      if (!Array.isArray(bank)) return;
      bank.slice(0, FLEX).forEach((item, i) => { base.flex[b][i] = cleanFlexItem(item, base.flex[b][i]); });
    });
  }
  base.slots = cleanSlotList(raw.slots);
  if (raw.perMe && typeof raw.perMe === 'object') {
    for (const [k, v] of Object.entries(raw.perMe)) {
      const list = cleanSlotList(v);
      if (list) base.perMe[String(k)] = list;
    }
  }
  return base;
}

function busSources(view) {
  const mes = (view && view.mes) || [];
  const bus = (mes[0] && mes[0].bus) || (view && view.bus) || [];
  return bus.map((src) => ({
    id: src.id,
    name: String(src.short || src.long || src.id),
    long: String(src.long || src.short || src.id),
  }));
}

function perMe(view) {
  return !!(view && (view.busMap || view.perMeButtonMap));
}

function slotList(map, view, meIndex) {
  const srcs = busSources(view);
  const stored = perMe(view) && map.perMe[String(meIndex)] ? map.perMe[String(meIndex)] : map.slots;
  const slots = [];
  for (let i = 0; i < SLOTS; i++) {
    const id = stored && stored[i] != null ? stored[i] : (srcs[i] ? srcs[i].id : null);
    const hit = srcs.find((s) => s.id === id);
    slots.push(hit || (id == null ? null : { id, name: String(id), long: String(id) }));
  }
  return slots;
}

function assignSlot(map, view, meIndex, slot, sourceId) {
  const next = cleanMap(map);
  const id = sourceId == null ? null : Number(sourceId);
  if (perMe(view)) {
    const list = (next.perMe[String(meIndex)] || slotList(next, view, meIndex).map((s) => (s ? s.id : null))).slice();
    list[slot] = Number.isInteger(id) ? id : null;
    next.perMe[String(meIndex)] = list;
  } else {
    const list = (next.slots || slotList(next, view, meIndex).map((s) => (s ? s.id : null))).slice();
    list[slot] = Number.isInteger(id) ? id : null;
    next.slots = list;
  }
  return next;
}

function assignFlex(map, bank, index, item) {
  const next = cleanMap(map);
  next.flex[bank][index] = cleanFlexItem(item, next.flex[bank][index]);
  return next;
}

function cycle(list, index, delta) {
  if (!list.length) return 0;
  const i = ((index + delta) % list.length + list.length) % list.length;
  return i;
}

function cycleMes(current, count) {
  const n = Math.max(1, Number(count) || 1);
  const patterns = [];
  for (let i = 1; i <= n; i++) patterns.push([i]);
  if (n > 1) patterns.push(Array.from({ length: n }, (_, i) => i + 1));
  const cur = (Array.isArray(current) && current.length ? current : [1]).join(',');
  const idx = patterns.findIndex((p) => p.join(',') === cur);
  return patterns[(idx + 1) % patterns.length];
}

// The M/E select key cycles between "this M/E" and "all M/Es". The set
// always includes the page's own M/E, so another M/E never fires alone.
function toggleMes(current, me, count) {
  const n = Math.max(1, Number(count) || 1);
  const self = Math.max(1, Math.min(n, Number(me) || 1));
  const all = Array.from({ length: n }, (_, i) => i + 1);
  const cur = Array.isArray(current) ? current.map(Number) : [];
  return n > 1 && cur.length <= 1 ? all : [self];
}


function fireMes(ui) {
  const me = Math.max(1, Number(ui && ui.me) || 1);
  const mes = Array.isArray(ui && ui.mes) ? ui.mes.map(Number).filter((m) => m >= 1) : [];
  return mes.length > 1 && mes.includes(me) ? mes : [me];
}

function normalizeStyle(raw) {
  const u = String(raw || 'MIX').toUpperCase();
  if (u === 'STINGER') return 'STING';
  return u;
}

// Styles the encoder may land on. Skip DVE or STING only when the model or
// topology says that hardware is not present. A busy DVE key does not hide DVE.
function availableEffects(view = {}) {
  const have = (n) => n == null || Number(n) > 0;
  const dve = (view.dves && (view.dves.limit != null ? view.dves.limit : view.dves.count))
    ?? (view.profile && view.profile.dve)
    ?? (view.topology && view.topology.DVEs);
  const sting = (view.topology && view.topology.stingers)
    ?? (view.profile && view.profile.stingers);
  const out = ['MIX', 'DIP', 'WIPE'];
  if (have(dve)) out.push('DVE');
  if (have(sting)) out.push('STING');
  return out;
}

// Touch-strip text is the switcher's own rate for the selected type, not a number the page stored.
function transitionReadout(me = {}) {
  const style = normalizeStyle(me.nextStyle || me.style || 'MIX');
  if (me.transitionLabel) return { style, rate: Number(me.transitionRate) || Number(String(me.transitionLabel).replace(/\D/g, '')) || 30, label: me.transitionLabel };
  const named = style === 'DIP' ? me.dipRate : style === 'WIPE' ? me.wipeRate : style === 'DVE' ? me.dveRate : style === 'STING' ? me.stingRate : me.mixRate;
  const rate = Number(named != null ? named : me.mixRate) || 30;
  return { style, rate, label: `${style} ${rate}f` };
}

module.exports = {
  toggleMes, fireMes, normalizeStyle, availableEffects, transitionReadout,
  FLEX, SLOTS, EFFECTS, EFFECT_STYLE, WIPES,
  emptyFlex, cleanMap, busSources, perMe, slotList, assignSlot, assignFlex, cycle, cycleMes,
};
