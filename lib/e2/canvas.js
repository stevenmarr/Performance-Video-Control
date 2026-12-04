'use strict';
// Place screen destinations and aux tiles for the programming window.
// Input is the normalized model (size, windows, names). No JSON-RPC field names.

const GAP = 80;
const AUX_W = 640;
const AUX_H = 160;

function screenBox(dest, index) {
  const w = dest.size && dest.size.h ? dest.size.h : 1920;
  const h = dest.size && dest.size.v ? dest.size.v : 1080;
  return { w, h, index };
}

function sourceName(modelSources, id, fallback) {
  if (id == null) return '';
  return fallback || '';
}

function layerBox(layer, bus, selectedId) {
  const pvw = layer.pvw || {};
  const pgm = layer.pgm || {};
  const live = !!(pgm.active);
  const viewingProgram = bus === 'program';
  const side = viewingProgram ? pgm : pvw;
  const selected = layer.id === selectedId;
  const boxes = [];
  const solid = side.active && side.window && layer.role !== 'background';
  const faint = !solid && selected && side.window && layer.role !== 'background';
  const hotOnly = !viewingProgram && live && !pvw.active && pgm.window && layer.role !== 'background';
  if (solid || faint) {
    boxes.push({
      id: layer.id,
      name: layer.name,
      role: layer.role,
      x: side.window.hPos || 0,
      y: side.window.vPos || 0,
      w: side.window.hSize || 0,
      h: side.window.vSize || 0,
      z: side.z == null ? 0 : side.z,
      live,
      selected,
      faint: !!faint,
      sourceName: '',
      sourceId: side.sourceId,
      draggable: !viewingProgram && layer.role !== 'background' && !!pvw.window && (pvw.active || selected),
    });
  } else if (hotOnly) {
    boxes.push({
      id: layer.id,
      name: layer.name,
      role: layer.role,
      x: pgm.window.hPos || 0,
      y: pgm.window.vPos || 0,
      w: pgm.window.hSize || 0,
      h: pgm.window.vSize || 0,
      z: pgm.z == null ? 0 : pgm.z,
      live: true,
      selected,
      faint: false,
      sourceName: '',
      sourceId: pgm.sourceId,
      draggable: false,
      programOnly: true,
    });
  }
  return boxes;
}

function layout(destinations, bus, sel) {
  const list = destinations || [];
  const screens = list.filter((d) => d.kind !== 'aux');
  const auxes = list.filter((d) => d.kind === 'aux');
  let x = 0;
  let maxH = 0;
  const placed = [];
  screens.forEach((dest, i) => {
    const box = screenBox(dest, i);
    const layers = [];
    for (const layer of dest.layers || []) {
      layers.push(...layerBox(layer, bus, sel && sel.layer));
    }
    layers.sort((a, b) => a.z - b.z || a.id - b.id);
    placed.push({
      key: dest.key,
      name: dest.name,
      kind: 'screen',
      x, y: 0, w: box.w, h: box.h,
      live: !!dest.live,
      selected: !!(sel && sel.dest === dest.key),
      armed: !!(sel && (sel.armed || []).includes(dest.key)),
      layers,
    });
    x += box.w + GAP;
    if (box.h > maxH) maxH = box.h;
  });
  let ax = 0;
  const yAux = screens.length ? maxH + GAP : 0;
  for (const dest of auxes) {
    const aux = dest.aux || {};
    placed.push({
      key: dest.key,
      name: dest.name,
      kind: 'aux',
      x: ax, y: yAux, w: AUX_W, h: AUX_H,
      live: aux.pgmSourceId != null,
      selected: !!(sel && sel.dest === dest.key),
      armed: !!(sel && (sel.armed || []).includes(dest.key)),
      aux: true,
      pvwSourceId: aux.pvwSourceId,
      pgmSourceId: aux.pgmSourceId,
      layers: [],
    });
    ax += AUX_W + GAP;
  }
  const width = Math.max(x, ax, 1);
  const height = Math.max((screens.length ? maxH : 0) + (auxes.length ? (screens.length ? GAP : 0) + AUX_H : 0), 1);
  return { gap: GAP, width, height, destinations: placed };
}

module.exports = { layout, GAP, sourceName };
