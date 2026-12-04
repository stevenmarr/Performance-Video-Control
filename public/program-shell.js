'use strict';
// Programming window shell. It draws a canvas, sources, properties, presets,
// and bail. It does not know Event Master JSON-RPC. An adapter (today: Event
// Master in e2-program.js) hands it a view and performs writes.
(function () {
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"]/g, (c) => ({ '&': '&', '<': '<', '>': '>', '"': '"' }[c]));

  function create(root, api) {
    const state = { zoom: null, panX: 24, panY: 24, drag: null, userZoom: false };
    root.addEventListener('click', onClick);
    root.addEventListener('change', onChange);
    root.addEventListener('pointerdown', onDown);
    root.addEventListener('pointermove', onMove);
    root.addEventListener('pointerup', onUp);
    root.addEventListener('wheel', onWheel, { passive: false });

    function view() { return state.view; }

    function render(next) {
      state.view = next;
      if (!next || !next.ready) {
        root.innerHTML = `<div class="e2p"><p class="e2p-note">${esc(next && next.error ? next.error : 'Connect the Event Master. This window reads that frame. It does not invent a canvas.')}</p><button type="button" class="btn mini" data-refresh="1">Refresh from frame</button></div>`;
        return;
      }
      const frame = next.frame || {};
      const bus = next.bus === 'program' ? 'program' : 'preview';
      const editing = next.editing !== false && bus !== 'program';
      const laid = next.canvas || { destinations: [], width: 1, height: 1 };
      const world = laid.destinations.map((d) => destHtml(d, editing)).join('');
      const sources = (next.sources || []).map((s) => {
        const plate = s.thumb ? `<img alt="" src="${esc(s.thumb)}">` : esc((s.name || '?').slice(0, 3).toUpperCase());
        return `<button type="button" class="e2p-card e2p-src ${s.live ? 'live' : (s.selected ? 'pvw sel' : '')}" draggable="true" data-src="${s.id}"><span class="e2p-plate" style="background:${esc(s.plate || '#333')}">${plate}</span><span><b>${esc(s.name)}</b><small>${esc(s.kind || 'input')}${s.live ? ' · LIVE' : ''}</small></span></button>`;
      }).join('') || '<p class="e2p-note">No sources reported.</p>';
      const presets = (next.presets || []).map((p) => `<button type="button" class="e2p-card ${next.presetId === p.id ? 'sel' : ''}" data-preset="${p.id}"><b>${esc(p.sno != null ? p.sno : p.id)} · ${esc(p.name)}</b><small>${p.locked ? 'LOCKED' : 'open'}${p.dests && p.dests.length ? ' · ' + esc(p.dests.join(' ')) : ''}</small></button>`).join('') || '<p class="e2p-note">No presets reported.</p>';
      const selectedPreset = (next.presets || []).find((p) => p.id === next.presetId);
      const bail = next.bail || { ready: false, reason: 'Set a bail-to look first' };
      const takeN = next.takeCount || 0;
      const takeLine = takeN ? `CUT and AUTO will take ${takeN}: ${esc((next.takeNames || []).join(', '))}` : 'Pick a destination.';
      root.innerHTML = `<div class="e2p ${bus === 'program' ? 'is-pgm' : 'is-pvw'}">
        <div class="e2p-head">
          <h2>PROGRAM</h2>
          <small>${esc(frame.name || '')} ${esc(frame.model || '')} ${esc(frame.version || '')}</small>
          <span class="spacer"></span>
          <button type="button" class="btn mini ${bus === 'preview' ? 'on' : ''}" data-bus="preview">PREVIEW</button>
          <button type="button" class="btn mini ${bus === 'program' ? 'on' : ''}" data-bus="program">PROGRAM</button>
          <button type="button" class="btn mini" data-fit="1">Fit all</button>
          <button type="button" class="btn mini" data-zoom="in">+</button>
          <button type="button" class="btn mini" data-zoom="out">−</button>
          <button type="button" class="btn mini" data-refresh="1">Refresh from frame</button>
        </div>
        ${next.stale ? `<p class="e2p-note">${esc(next.stale)}</p>` : ''}
        ${next.confirm ? `<p class="e2p-note warn">${esc(next.confirm)}</p>` : ''}
        ${bus === 'program' ? '<p class="e2p-note warn">This view is Program. Drag, resize, sources, and dials are off. CUT, AUTO, and BAIL still run. Edits are made on Preview.</p>' : '<p class="e2p-note">Drag a window on Preview. Arrow keys nudge 1 px. Shift+arrow nudges 10 px. A corner keeps aspect lock. An edge stays on the locked axis. Mask is the layer edge. Crop is the cut into the input.</p>'}
        ${next.note ? `<p class="e2p-note">${esc(next.note)}</p>` : ''}
        <div class="e2p-shell">
          <div class="e2p-col"><h3>SOURCES</h3><div class="e2p-list">${sources}</div></div>
          <div class="e2p-stage" data-stage="1"><div class="e2p-world" data-world="1">${world}</div></div>
          <div class="e2p-col"><h3>PROPERTIES</h3>${propsHtml(next, editing)}</div>
        </div>
        <div class="e2p-shell bottom">
          <div class="e2p-col"><h3>PRESETS</h3><p class="e2p-note">Recall uses every destination stored in the preset. There is no IMAG-only recall.</p><div class="e2p-list">${presets}</div>
            <div class="e2p-tools">
              <button type="button" class="btn mini" data-recall="preview">Recall → Preview</button>
              <button type="button" class="btn mini guard" data-recall="program">Recall → Program</button>
              <button type="button" class="btn mini" data-save="pvw">Save Preview</button>
              <button type="button" class="btn mini guard" data-save="pgm">Save from Program</button>
              <button type="button" class="btn mini guard" data-update="1" ${selectedPreset && selectedPreset.locked ? 'disabled' : ''}>Update</button>
              <button type="button" class="btn mini" data-rename="1" ${selectedPreset && selectedPreset.locked ? 'disabled' : ''}>Rename</button>
              <button type="button" class="btn mini guard" data-delete="1" ${selectedPreset && selectedPreset.locked ? 'disabled' : ''}>Delete</button>
            </div>
          </div>
        </div>
        <div class="e2p-foot">
          <span class="e2p-note">${takeLine}</span>
          <button type="button" class="btn hot" data-cut="1">CUT</button>
          <button type="button" class="btn hot" data-take="1">AUTO</button>
          <button type="button" class="btn hot guard" data-bail="1" ${bail.ready ? '' : 'disabled'}>BAIL${bail.ready ? ' · ' + esc(bail.name) : ''}</button>
          <button type="button" class="btn mini" data-bail-set="1">Set bail-to</button>
          <span class="e2p-note">${bail.ready ? '' : esc(bail.reason || 'Set a bail-to look first')}</span>
        </div>
        ${next.unknown && next.unknown.length ? `<p class="e2p-review">${next.unknown.length} field${next.unknown.length === 1 ? '' : 's'} from this frame are not on a dial.</p>` : ''}
      </div>`;
      applyWorld();
      if (state.zoom == null) fit();
    }

    function destHtml(d, editing) {
      const wins = (d.layers || []).map((l) => {
        const handles = l.selected && l.draggable && editing ? ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w'].map((h) => `<i data-edge="${h}" data-layer="${l.id}" data-dest="${esc(d.key)}"></i>`).join('') : '';
        return `<button type="button" class="e2p-win ${l.live ? 'live' : 'pvw'} ${l.selected ? 'sel' : ''} ${l.faint ? 'faint' : ''}" data-layer="${l.id}" data-dest="${esc(d.key)}" data-drag="${l.draggable && editing ? '1' : ''}" style="left:${l.x}px;top:${l.y}px;width:${Math.max(l.w, 8)}px;height:${Math.max(l.h, 8)}px;z-index:${10 + (l.z || 0)}"><b>${esc(l.name)}</b><small>${esc(l.sourceName || l.role || '')}</small>${l.live ? '<em>LIVE</em>' : ''}${handles}</button>`;
      }).join('');
      const aux = d.kind === 'aux' ? `<small>AUX · PVW ${esc(d.pvwSourceName || '—')} · PGM ${esc(d.pgmSourceName || '—')}</small>` : '';
      return `<div class="e2p-dest ${d.live ? 'live' : ''} ${d.selected ? 'sel' : ''} ${d.kind === 'aux' ? 'aux' : ''}" data-dest="${esc(d.key)}" style="left:${d.x}px;top:${d.y}px;width:${d.w}px;height:${d.h}px"><div class="e2p-dest-label"><b>${esc(d.name)}</b>${d.live ? '<em>LIVE</em>' : ''}<label><input type="checkbox" data-arm="${esc(d.key)}" ${d.armed ? 'checked' : ''}> arm</label></div>${aux}${wins}</div>`;
    }

    function propsHtml(next, editing) {
      const banks = (next.banks || []).map((b) => `<button type="button" class="btn mini ${next.selected && next.selected.bank === b.id ? 'on' : ''}" data-bank="${esc(b.id)}">${esc(b.label)}</button>`).join('');
      const dials = (next.encoders || []).map((e) => {
        const active = e.pair[e.active] || e.pair[0];
        if (!active) return '';
        const halves = e.pair.map((part, i) => `<button type="button" class="half ${i === e.active ? 'on' : ''}" data-swap="${e.index}"><span>${esc(part.label)}</span><b>${esc(part.value == null ? '—' : part.value)}</b></button>`).join('');
        return `<div class="e2p-dial"><div class="pair">${halves}</div><input type="number" ${editing ? '' : 'disabled'} data-set="${esc(active.id)}" value="${active.value == null ? '' : active.value}" aria-label="${esc(active.label)}"><div class="e2p-tools"><button type="button" class="btn mini" data-swap="${e.index}">SWAP</button><button type="button" class="btn mini" data-reset="${e.index}">RESET</button></div><p class="e2p-note">${/mask/i.test(active.id) ? 'Mask is the layer edge.' : (/crop/i.test(active.id) ? 'Crop is the cut into the input.' : '')}</p></div>`;
      }).join('') || '<p class="e2p-note">Pick a layer.</p>';
      const sc = next.shortcuts || {};
      const tools = [
        sc.aspect ? `<button type="button" class="btn mini ${next.selected && next.selected.aspectLock ? 'on' : ''}" data-aspect="lock" title="A corner keeps this ratio. An edge resize stays on the locked axis.">ASPECT ${next.selected && next.selected.aspectLock ? 'ON' : 'LOCK'}</button>` : '',
        sc.center ? '<button type="button" class="btn mini" data-aspect="center">CENTER</button>' : '',
        sc.fit ? '<button type="button" class="btn mini" data-aspect="fit">FIT</button>' : '',
        sc.fill ? '<button type="button" class="btn mini" data-aspect="fill">FILL</button>' : '',
        sc.freeze ? '<button type="button" class="btn mini" data-freeze="1">FREEZE</button>' : '',
        sc.invert ? '<button type="button" class="btn mini" data-invert="1">INVERT</button>' : '',
        sc.z ? '<button type="button" class="btn mini" data-z="1">FRONT</button><button type="button" class="btn mini" data-z="-1">BACK</button>' : '',
        sc.clear ? '<button type="button" class="btn mini guard" data-clear="1">CLEAR</button>' : '',
      ].join('');
      const time = next.transTime != null ? `<label class="e2p-note">Transition time <input type="number" data-time="1" value="${esc(next.transTime)}" ${editing ? '' : 'disabled'}></label>` : '';
      const hot = next.layers && next.layers.some((l) => l.selected && l.live);
      return `${hot && editing ? '<p class="e2p-note warn">This layer is on Program. Preview edits do not change Program until CUT or AUTO.</p>' : ''}${time}<div class="e2p-tools">${banks}</div><div class="e2p-list">${dials}</div><div class="e2p-tools">${tools}</div><p class="e2p-note">${next.selected && next.selected.layer == null && next.note ? '' : ''}</p>`;
    }

    function applyWorld() {
      const world = root.querySelector('[data-world]');
      if (!world) return;
      const z = state.zoom == null ? 0.2 : state.zoom;
      world.style.transform = `translate(${state.panX}px, ${state.panY}px) scale(${z})`;
    }

    function fit() {
      const stage = root.querySelector('[data-stage]');
      const laid = state.view && state.view.canvas;
      if (!stage || !laid) return;
      const pad = 32;
      const zw = (stage.clientWidth - pad) / (laid.width || 1);
      const zh = (stage.clientHeight - pad) / (laid.height || 1);
      state.zoom = Math.max(0.02, Math.min(zw, zh, 1));
      state.panX = 16;
      state.panY = 16;
      state.userZoom = false;
      applyWorld();
    }

    function onClick(ev) {
      const t = ev.target.closest('[data-bus],[data-fit],[data-zoom],[data-refresh],[data-src],[data-bank],[data-aspect],[data-freeze],[data-invert],[data-z],[data-clear],[data-recall],[data-save],[data-update],[data-rename],[data-delete],[data-cut],[data-take],[data-bail],[data-bail-set],[data-swap],[data-reset],[data-preset],[data-layer],[data-dest]');
      if (!t || ev.target.closest('[data-edge]') || ev.target.closest('[data-arm]')) return;
      if (t.dataset.bus) return api.act({ op: 'setBus', bus: t.dataset.bus });
      if (t.dataset.fit) return fit();
      if (t.dataset.zoom) {
        state.userZoom = true;
        state.zoom = Math.max(0.02, (state.zoom || 0.2) * (t.dataset.zoom === 'in' ? 1.2 : 0.8));
        applyWorld();
        return;
      }
      if (t.dataset.refresh) return api.act({ op: 'discover' });
      if (t.dataset.src != null && t.dataset.layer == null) return api.act({ op: 'source', id: Number(t.dataset.src) });
      if (t.dataset.preset != null) return api.act({ op: 'selectPreset', id: Number(t.dataset.preset) });
      if (t.dataset.layer != null) {
        return api.act({ op: 'selectDest', dest: t.dataset.dest }).then(() => api.act({ op: 'selectLayer', layer: Number(t.dataset.layer) }));
      }
      if (t.dataset.dest && !t.dataset.layer) return api.act({ op: 'selectDest', dest: t.dataset.dest });
      if (t.dataset.bank) return api.act({ op: 'selectBank', bank: t.dataset.bank });
      if (t.dataset.aspect) return api.act({ op: 'aspect', mode: t.dataset.aspect });
      if (t.dataset.freeze) return api.act({ op: 'freeze' });
      if (t.dataset.invert) return api.act({ op: 'invert' });
      if (t.dataset.z) return api.act({ op: 'z', dir: Number(t.dataset.z) });
      if (t.dataset.clear) return api.act({ op: 'clear' });
      if (t.dataset.recall) return api.act({ op: 'recall', id: state.view && state.view.presetId, target: t.dataset.recall });
      if (t.dataset.save) return save(t.dataset.save === 'pgm');
      if (t.dataset.update) return api.act({ op: 'update', id: state.view && state.view.presetId });
      if (t.dataset.rename) {
        const name = window.prompt('New preset name');
        if (name) return api.act({ op: 'rename', id: state.view && state.view.presetId, name });
        return;
      }
      if (t.dataset.delete) return api.act({ op: 'delete', id: state.view && state.view.presetId });
      if (t.dataset.cut) return api.act({ op: 'cut' });
      if (t.dataset.take) return api.act({ op: 'take' });
      if (t.dataset.bail != null && t.dataset.bailSet == null) return api.act({ op: 'bail' });
      if (t.dataset.bailSet != null) return setBail();
      if (t.dataset.swap != null) return api.act({ op: 'press', encoder: Number(t.dataset.swap), kind: 'toggle' });
      if (t.dataset.reset != null) return api.act({ op: 'press', encoder: Number(t.dataset.reset), kind: 'reset' });
    }

    function save(fromProgram) {
      const name = window.prompt(fromProgram ? 'Save from Program as' : 'Save Preview as', 'Look');
      if (!name) return;
      const armed = (state.view && state.view.armed) || [];
      return api.act({ op: 'save', name, fromProgram: !!fromProgram, destinations: armed.length ? armed : undefined, confirm: true });
    }

    function setBail() {
      const id = state.view && state.view.presetId;
      if (id == null) return api.toast && api.toast('Select a preset first', true);
      const target = window.confirm('Send bail to Program? Cancel means Preview.') ? 'program' : 'preview';
      return api.act({ op: 'setBail', presetId: id, target });
    }

    function onChange(ev) {
      const arm = ev.target.closest('[data-arm]');
      if (arm) {
        ev.stopPropagation();
        return api.act({ op: 'arm', dest: arm.dataset.arm, on: arm.checked });
      }
      const set = ev.target.closest('[data-set]');
      if (set) return api.act({ op: 'set', id: set.dataset.set, value: Number(set.value) });
      const time = ev.target.closest('[data-time]');
      if (time) return api.act({ op: 'transTime', value: Number(time.value) });
    }

    function onDown(ev) {
      if (ev.target.closest('[data-arm]')) return;
      const stage = ev.target.closest('[data-stage]');
      const edge = ev.target.closest('[data-edge]');
      const win = ev.target.closest('.e2p-win');
      if (edge || (win && win.dataset.drag === '1')) {
        const box = (edge || win).getBoundingClientRect();
        state.drag = {
          kind: edge ? 'resize' : 'move',
          edge: edge ? edge.dataset.edge : '',
          pointer: ev.pointerId,
          x: ev.clientX, y: ev.clientY,
          layer: Number((edge || win).dataset.layer),
          dest: (edge || win).dataset.dest,
          left: parseFloat(win.style.left), top: parseFloat(win.style.top),
          w: parseFloat(win.style.width), h: parseFloat(win.style.height),
        };
        state.drag.win = win;
        try { (edge || win).setPointerCapture(ev.pointerId); } catch { /* ignore */ }
        ev.preventDefault();
        return;
      }
      if (stage && ev.target.closest('[data-world]') === stage.querySelector('[data-world]') && !win) {
        state.drag = { kind: 'pan', pointer: ev.pointerId, x: ev.clientX, y: ev.clientY, panX: state.panX, panY: state.panY };
      }
    }

    function onMove(ev) {
      const d = state.drag;
      if (!d || d.pointer !== ev.pointerId) return;
      const z = state.zoom || 0.2;
      const dx = (ev.clientX - d.x) / z;
      const dy = (ev.clientY - d.y) / z;
      if (d.kind === 'pan') {
        state.panX = d.panX + (ev.clientX - d.x);
        state.panY = d.panY + (ev.clientY - d.y);
        applyWorld();
        return;
      }
      if (!d.win) return;
      if (d.kind === 'move') {
        d.win.style.left = `${Math.round(d.left + dx)}px`;
        d.win.style.top = `${Math.round(d.top + dy)}px`;
      } else {
        let left = d.left, top = d.top, w = d.w, h = d.h;
        if (d.edge.includes('e')) w = d.w + dx;
        if (d.edge.includes('s')) h = d.h + dy;
        if (d.edge.includes('w')) { w = d.w - dx; left = d.left + dx; }
        if (d.edge.includes('n')) { h = d.h - dy; top = d.top + dy; }
        d.win.style.left = `${Math.round(left)}px`;
        d.win.style.top = `${Math.round(top)}px`;
        d.win.style.width = `${Math.max(8, Math.round(w))}px`;
        d.win.style.height = `${Math.max(8, Math.round(h))}px`;
        d.next = { hPos: Math.round(left), vPos: Math.round(top), hSize: Math.max(8, Math.round(w)), vSize: Math.max(8, Math.round(h)) };
      }
    }

    function onUp(ev) {
      const d = state.drag;
      if (!d || d.pointer !== ev.pointerId) return;
      state.drag = null;
      if (d.kind === 'pan') return;
      const z = state.zoom || 0.2;
      const dx = Math.round((ev.clientX - d.x) / z);
      const dy = Math.round((ev.clientY - d.y) / z);
      if (d.kind === 'move') {
        if (!dx && !dy) return;
        return api.act({ op: 'window', hPos: Math.round(d.left + dx), vPos: Math.round(d.top + dy), dest: d.dest, layer: d.layer });
      }
      const next = d.next || { hPos: d.left, vPos: d.top, hSize: d.w, vSize: d.h };
      const edge = d.edge.length === 2 ? 'corner' : (d.edge === 'e' || d.edge === 'w' ? 'e' : 's');
      return api.act({ op: 'window', ...next, edge, dest: d.dest, layer: d.layer });
    }

    function onWheel(ev) {
      if (!ev.target.closest('[data-stage]')) return;
      ev.preventDefault();
      state.userZoom = true;
      const factor = ev.deltaY > 0 ? 0.9 : 1.1;
      state.zoom = Math.max(0.02, Math.min(4, (state.zoom || 0.2) * factor));
      applyWorld();
    }

    function nudge(dx, dy, step) {
      return api.act({ op: 'nudge', dx, dy, step });
    }

    return { render, fit, nudge, dragging: () => !!state.drag };
  }

  window.ProgramShell = { create };
})();
