'use strict';
// Picture of the TourBox on SURFACES → TOURBOX. The status card stays on CAMERA CONTROL.
// Saved rows stay {control, held, turn|press|long}. One turn binding is both directions.
// Nothing here fires a camera.
(() => {
  const root = document.querySelector('#tbxStudio');
  const CC = window.CC;
  if (!root || !CC) return;
  const { api, toast } = CC;
  const $ = (s) => root.querySelector(s) || document.querySelector(s);
  const LAYERS = [
    { id: 'home', label: 'Home', held: [] },
    { id: 'side', label: '+Side', held: ['side'] },
    { id: 'top', label: '+Top', held: ['top'] },
    { id: 'tall', label: '+Tall', held: ['tall'] },
    { id: 'short', label: '+Short', held: ['short'] },
  ];
  const SECTIONS = [
    { id: 'rotating', title: 'Rotating Section', rows: [
      { id: 'knob', control: 'knob', gesture: 'turn', rotary: true, group: 'Knob', title: 'Knob' },
      { id: 'knob-press', control: 'knob', gesture: 'press', rotary: false, group: 'Knob', title: 'Press' },
      { id: 'scroll', control: 'scroll', gesture: 'turn', rotary: true, group: 'Scroll', title: 'Scroll' },
      { id: 'scroll-press', control: 'scroll', gesture: 'press', rotary: false, group: 'Scroll', title: 'Press' },
      { id: 'dial', control: 'dial', gesture: 'turn', rotary: true, group: 'Dial', title: 'Dial' },
      { id: 'dial-press', control: 'dial', gesture: 'press', rotary: false, group: 'Dial', title: 'Press' },
    ] },
    { id: 'prime', title: 'Prime Four Section', rows: [
      { id: 'side', control: 'side', gesture: 'press', rotary: false, group: 'Side', title: 'Side' },
      { id: 'top', control: 'top', gesture: 'press', rotary: false, group: 'Top', title: 'Top' },
      { id: 'tall', control: 'tall', gesture: 'press', rotary: false, group: 'Tall', title: 'Tall' },
      { id: 'short', control: 'short', gesture: 'press', rotary: false, group: 'Short', title: 'Short' },
    ] },
    { id: 'kit', title: 'Kit Section', rows: [
      { id: 'tour', control: 'tour', gesture: 'press', rotary: false, group: 'Tour', title: 'Tour' },
      { id: 'up', control: 'up', gesture: 'press', rotary: false, group: 'Up', title: 'Up' },
      { id: 'down', control: 'down', gesture: 'press', rotary: false, group: 'Down', title: 'Down' },
      { id: 'left', control: 'left', gesture: 'press', rotary: false, group: 'Left', title: 'Left' },
      { id: 'right', control: 'right', gesture: 'press', rotary: false, group: 'Right', title: 'Right' },
      { id: 'c1', control: 'c1', gesture: 'press', rotary: false, group: 'C1', title: 'C1' },
      { id: 'c2', control: 'c2', gesture: 'press', rotary: false, group: 'C2', title: 'C2' },
    ] },
  ];
  const OP = {
    iris: 'Iris', irisMode: 'Iris mode', gain: 'Gain', shutterStep: 'Shutter', ndFilter: 'ND',
    masterPed: 'Master ped', pictureLevel: 'Picture level', rGain: 'Red gain', bGain: 'Blue gain',
    rPed: 'Red ped', bPed: 'Blue ped', gPed: 'Green ped', chromaLevel: 'Chroma', gamma: 'Gamma',
    kneePoint: 'Knee point', kneeMode: 'Knee mode', masterDetail: 'Master detail', detail: 'Detail', focusMode: 'Focus mode',
  };
  const WHO = { selected: 'the camera selected on the Stream Deck', 'msu-a': 'camera A of the pair', 'msu-b': 'camera B of the pair', pair: 'both cameras in the pair', gang: 'the ganged pair', all: 'every camera' };
  const GROUP = { 'ptz.step': 'Camera exposure', 'ptz.toggle': 'Camera exposure', 'ptz.reset': 'Camera exposure', 'ptz.dialPair': 'Camera exposure', 'ptz.resetActiveDial': 'Camera exposure', 'ptz.rate': 'Focus/zoom', 'ptz.oneTouchAF': 'Focus/zoom', 'ptz.presetStep': 'Presets/scenes', 'ptz.sceneStep': 'Presets/scenes', 'ptz.stop': 'Selection/gang', 'ptz.stopAll': 'Selection/gang', 'ptz.copyPaint': 'Selection/gang', 'ptz.compare': 'Selection/gang', 'tourbox.msuPair': 'Selection/gang', 'tourbox.gangToggle': 'Selection/gang', 'tourbox.profile': 'TourBox itself', 'tourbox.bank': 'TourBox itself' };
  let st = null;
  let layer = 'home';
  let picked = null;
  let pickedGesture = 'press';
  let showAdvanced = false;
  let search = '';
  let stick = false;
  const undo = [];
  const redo = [];
  let seenImport = 0;
  let seenFlash = 0;

  function esc(s) {
    return String(s == null ? '' : s).replace(/&/g, '&').replace(/</g, '<').replace(/>/g, '>').replace(/"/g, '"');
  }
  function heldKey(held) { return (held || []).map((h) => String(h).toLowerCase()).join('+'); }
  function layerHeld() { return (LAYERS.find((l) => l.id === layer) || LAYERS[0]).held; }
  function layerById(id) { return LAYERS.find((l) => l.id === id) || LAYERS[0]; }
  function findRow(control, held) {
    return ((st && st.bindings) || []).find((b) => b.control === control && heldKey(b.held) === heldKey(held)) || null;
  }
  function short(action) {
    if (!action || !action.action || action.action === 'none') return '';
    const id = action.action;
    if (id === 'ptz.step' || id === 'ptz.toggle') return OP[action.op] || 'Step';
    if (id === 'ptz.reset') return `${OP[action.op] || 'Value'} reset`;
    if (id === 'ptz.rate') return action.axis === 'focus' ? 'Focus' : 'Zoom';
    if (id === 'ptz.oneTouchAF') return 'One-touch AF';
    if (id === 'ptz.presetStep') return action.dir < 0 ? 'Preset ◀' : 'Preset ▶';
    if (id === 'ptz.sceneStep') return action.dir < 0 ? 'Scene ◀' : 'Scene ▶';
    if (id === 'ptz.stop') return 'Stop';
    if (id === 'ptz.stopAll') return 'Stop all';
    if (id === 'ptz.copyPaint') return 'Copy paint';
    if (id === 'ptz.dialPair') return 'Dial pair';
    if (id === 'ptz.resetActiveDial') return 'Reset dial';
    if (id === 'tourbox.profile') return 'Profile';
    if (id === 'tourbox.bank') return action.bank || 'Bank';
    if (id === 'tourbox.msuPair') return action.dir < 0 ? 'Pair ◀' : 'Pair ▶';
    if (id === 'tourbox.gangToggle') return 'Gang';
    if (id === 'ptz.compare') return 'Compare';
    if (id === 'desk.press' || id === 'desk.step') {
      const cap = String(action.cap || '');
      const name = cap.split('.').slice(1).join(' ');
      return name || 'System';
    }
    const spec = ((st && st.catalog && st.catalog.actions) || []).find((a) => a.id === id);
    return spec ? spec.label : '';
  }
  function speedOf(action) {
    if (!short(action)) return '';
    return action.velocity === false ? 'SLOW' : 'SPEED';
  }
  function sentence(control, event, action) {
    const title = ((st.surface.controls || []).find((c) => c.id === control) || {}).title || control;
    if (!action || !action.action) return 'Nothing is assigned. The control does nothing.';
    const who = WHO[action.target] || WHO.selected;
    const verb = event === 'turn' ? 'Turning' : (event === 'long' ? 'Holding' : 'Pressing');
    let line;
    if (event === 'turn' && (action.action === 'ptz.step' || action.action === 'ptz.rate')) {
      const thing = action.action === 'ptz.rate' ? (action.axis === 'focus' ? 'focus' : 'zoom') : (OP[action.op] || 'the value').toLowerCase();
      line = `${verb} the ${title.toLowerCase()} changes ${thing} on ${who}. Clockwise raises it. Counter-clockwise lowers it.`;
    } else line = `${verb} the ${title.toLowerCase()} does ${short(action) || 'that action'} on ${who}.`;
    if (action.guarded || action.liveGuard || action.action === 'ptz.sceneStep' || /iris|gain|shutter|nd|picture|chroma/i.test(action.op || '')) line += ' Guarded: asks before firing on air.';
    return line;
  }
  function guarded(action) {
    if (!action) return false;
    return !!(action.guarded || action.liveGuard || action.action === 'ptz.sceneStep' || action.action === 'ptz.presetStep' || /^(iris|gain|shutterStep|ndFilter|masterPed|pictureLevel|chromaLevel)$/.test(action.op || ''));
  }
  function listRows() {
    const out = [];
    for (const section of SECTIONS) {
      const groups = [];
      for (const row of section.rows) {
        let g = groups.find((x) => x.group === row.group);
        if (!g) { g = { group: row.group, rows: [] }; groups.push(g); }
        g.rows.push(row);
      }
      for (const g of groups) {
        for (const lay of LAYERS) {
          for (const row of g.rows) {
            const binding = findRow(row.control, lay.held);
            const action = binding && binding[row.gesture];
            const text = short(action);
            const home = lay.id === 'home';
            const title = home ? row.title : (row.title === 'Press' ? `${lay.label} · Press` : `${lay.label} · ${row.group}`);
            out.push({
              key: `${row.id}:${lay.id}`,
              section: section.id,
              sectionTitle: section.title,
              control: row.control,
              gesture: row.gesture,
              rotary: !!row.rotary,
              group: row.group,
              title,
              layer: lay.id,
              held: lay.held,
              action: text || 'Not set',
              unset: !text,
              ccw: text || 'Not set',
              cw: text || 'Not set',
              speed: row.rotary ? speedOf(action) : '',
              hold: row.gesture === 'press' ? short(binding && binding.long) : '',
            });
          }
        }
      }
    }
    return out;
  }

  async function post(body) {
    try { st = await api('POST', '/api/surfaces/tourbox', body); paint(); }
    catch (e) { if (toast) toast(e.message, true); }
  }

  function snapshot(control, held) {
    const row = findRow(control, held);
    return JSON.parse(JSON.stringify(row || { control, held: held.slice() }));
  }
  function pushUndo(before) {
    undo.push(before);
    if (undo.length > 20) undo.shift();
    redo.length = 0;
  }

  function paintStatus() {
    const el = $('#tbxPageStatus');
    if (!el || !st) return;
    const bits = [st.state ? String(st.state).toUpperCase() : 'OFF'];
    if (st.profileName) bits.push(st.profileName);
    if (st.cameraName) bits.push(st.cameraName);
    else bits.push('No camera selected');
    if (st.port && !st.error) bits.push(st.port);
    el.textContent = bits.join(' · ');
    const chip = $('#tbxPortChip');
    if (chip) {
      chip.hidden = !st.error;
      if (st.error) chip.title = String(st.error);
      else chip.removeAttribute('title');
    }
    const slog = $('#tbxStudioLog');
    if (slog) slog.textContent = st.error ? String(st.error) : '';
    const live = $('#tbxPageLive');
    if (live) { live.hidden = !st.live; }
    const banner = $('#tbxLiveBanner');
    if (banner) banner.hidden = !st.live;
    const learn = $('#tbxLearnBanner');
    if (learn) learn.hidden = !st.learn;
    if (st.hudFlash && st.hudFlash.until !== seenFlash && toast) {
      seenFlash = st.hudFlash.until;
      toast(`TourBox: ${st.hudFlash.name}`);
    }
    if (st.lastImport && st.lastImport.at !== seenImport) {
      seenImport = st.lastImport.at;
      const w = (st.lastImport.warnings || []).join(' ');
      if (toast) toast(w ? `Imported with a warning: ${w}` : `Imported ${st.lastImport.name}`);
    }
  }

  function followHand() {
    if (!st || !st.learn) return;
    const heldNow = new Set(st.held || []);
    const mods = ['side', 'top', 'tall', 'short'].filter((m) => heldNow.has(m));
    if (mods.length === 1) layer = mods[0];
    else if (!mods.length) layer = 'home';
  }
  function paintLayers() {
    const host = $('#tbxLayers');
    if (!host) return;
    host.innerHTML = LAYERS.map((l) => {
      return `<button type="button" class="tbx-layer${l.id === layer ? ' on' : ''}" data-layer="${l.id}">${esc(l.label)}</button>`;
    }).join('');
  }

  function isCircle(c) { return ((c && c.box) || []).length === 3; }
  function centerOf(c) {
    const b = c.box || [0, 0, 0, 0];
    if (isCircle(c)) return [b[0], b[1]];
    return [b[0] + b[2] / 2, b[1] + b[3] / 2];
  }
  function icon(id) {
    const common = 'width="16" height="16" viewBox="0 0 16 16" aria-hidden="true"';
    if (id === 'knob' || id === 'dial') return `<svg ${common}><circle cx="8" cy="8" r="5.2" fill="none" stroke="currentColor" stroke-width="1.4"/></svg>`;
    if (id === 'scroll') return `<svg ${common}><rect x="5.5" y="1.5" width="5" height="13" rx="2.5" fill="none" stroke="currentColor" stroke-width="1.4"/></svg>`;
    if (id === 'side' || id === 'tall' || id === 'short' || id === 'top') return `<svg ${common}><rect x="3" y="3" width="10" height="10" rx="3" fill="none" stroke="currentColor" stroke-width="1.4"/></svg>`;
    return `<svg ${common}><circle cx="8" cy="8" r="3.2" fill="none" stroke="currentColor" stroke-width="1.4"/></svg>`;
  }
  function marks(c) {
    const b = c.box || [];
    if ((c.id === 'knob' || c.id === 'dial') && b.length === 3) {
      const n = c.id === 'dial' ? 12 : 8;
      let lines = '';
      for (let i = 0; i < n; i++) {
        const a = (Math.PI * 2 * i) / n;
        const r0 = b[2] * (c.id === 'dial' ? 0.42 : 0.55);
        const r1 = b[2] * 0.86;
        lines += `<line x1="${b[0] + Math.cos(a) * r0}" y1="${b[1] + Math.sin(a) * r0}" x2="${b[0] + Math.cos(a) * r1}" y2="${b[1] + Math.sin(a) * r1}" class="tbx-mark"/>`;
      }
      return lines;
    }
    if (c.id === 'scroll' && b.length === 4) {
      const x = b[0] + b[2] / 2;
      return `<line x1="${x}" y1="${b[1] + 1.4}" x2="${x}" y2="${b[1] + b[3] - 1.4}" class="tbx-mark"/>`;
    }
    if ((c.id === 'tall' || c.id === 'short') && b.length === 4) {
      const n = c.id === 'tall' ? 3 : 2;
      let out = '';
      for (let i = 0; i < n; i++) {
        const y = b[1] + (b[3] * (i + 1)) / (n + 1);
        out += `<line x1="${b[0] + 1.1}" y1="${y}" x2="${b[0] + b[2] - 1.1}" y2="${y}" class="tbx-mark"/>`;
      }
      return out;
    }
    return '';
  }

  function paintStage() {
    const stage = $('#tbxStage');
    if (!stage || !st || !st.surface) return;
    const controls = st.surface.controls || [];
    const picture = st.surface.picture || { viewBox: '0 0 100 100', body: [26, 22, 48, 42] };
    const body = picture.body || [26, 22, 48, 42];
    const shapes = controls.map((c) => {
      const b = c.box || [];
      const on = picked === c.id ? ' on' : '';
      const mod = c.modifier ? ' mod' : '';
      if (isCircle(c)) {
        return `<circle cx="${b[0]}" cy="${b[1]}" r="${b[2]}" class="tbx-shape${mod}${on}"/>${marks(c)}`;
      }
      const rx = c.shape === 'pill' || c.shape === 'round' ? Math.min(b[2], b[3]) / 2 : 1.2;
      return `<rect x="${b[0]}" y="${b[1]}" width="${b[2]}" height="${b[3]}" rx="${rx}" class="tbx-shape${mod}${on}"/>${marks(c)}`;
    }).join('');
    const leaders = controls.map((c) => {
      if (!c.label) return '';
      const [cx, cy] = centerOf(c);
      return `<line x1="${c.label[0]}" y1="${c.label[1]}" x2="${cx}" y2="${cy}" class="tbx-leader"/>`;
    }).join('');
    const labels = controls.map((c) => {
      if (!c.label) return '';
      const on = picked === c.id ? ' on' : '';
      const learnOn = st.learn && st.lastTouched && st.lastTouched.control === c.id ? ' learn' : '';
      return `<button type="button" class="tbx-label${on}${learnOn}" data-control="${esc(c.id)}" style="left:${c.label[0]}%;top:${c.label[1]}%">${esc(c.title)}</button>`;
    }).join('');
    const hits = controls.map((c) => {
      const b = c.box || [0, 0, 8, 8];
      const style = isCircle(c)
        ? `left:${b[0]}%;top:${b[1]}%;width:${Math.max(b[2] * 2, 8)}%;height:${Math.max(b[2] * 2, 8)}%;transform:translate(-50%,-50%)`
        : `left:${b[0]}%;top:${b[1]}%;width:${b[2]}%;height:${b[3]}%`;
      return `<button type="button" class="tbx-shape-hit" data-control="${esc(c.id)}" style="${style}" aria-label="${esc(c.title)}"></button>`;
    }).join('');
    stage.innerHTML = `<svg viewBox="${esc(picture.viewBox || '0 0 100 100')}" preserveAspectRatio="xMidYMid meet" aria-hidden="true"><rect x="${body[0]}" y="${body[1]}" width="${body[2]}" height="${body[3]}" rx="8" class="tbx-body"/>${shapes}${leaders}</svg>${hits}${labels}`;
    if (st.learn && st.lastTouched && st.lastTouched.control && st.lastTouched.at !== stage.dataset.touch) {
      stage.dataset.touch = String(st.lastTouched.at || '');
      picked = st.lastTouched.control;
      const spec = controls.find((c) => c.id === picked);
      pickedGesture = spec && (spec.gestures || []).includes('turn') ? 'turn' : 'press';
      const held = st.lastTouched.held || [];
      if (held.length === 1 && LAYERS.some((l) => l.id === held[0])) layer = held[0];
      stick = true;
    }
  }

  function paintSettings() {
    const host = $('#tbxSettings');
    if (!host || !st) return;
    const rows = listRows();
    let html = '<h3>Preset Settings</h3>';
    let section = '';
    let group = '';
    for (const row of rows) {
      if (row.section !== section) {
        if (section) html += '</section>';
        section = row.section;
        group = '';
        html += `<section class="tbx-sec"><h4>${esc(row.sectionTitle)}</h4>`;
      }
      if (row.group !== group && row.layer === 'home' && row.gesture !== 'press') {
        group = row.group;
        if (row.section === 'rotating') html += `<h4>${esc(row.group)}</h4>`;
      }
      const on = picked === row.control && layer === row.layer && pickedGesture === row.gesture;
      const unset = row.unset ? ' unset' : '';
      const acts = row.rotary
        ? `<span class="tbx-act${unset}">↺ ${esc(row.ccw)}</span><span class="tbx-act${unset}">↻ ${esc(row.cw)}</span><span class="tbx-speed">${esc(row.speed)}</span>`
        : `<span class="tbx-act${unset}" style="grid-column: span 2">${esc(row.action)}${row.hold ? ` · Hold: ${esc(row.hold)}` : ''}</span><span></span>`;
      html += `<div class="tbx-row${row.layer === 'home' ? '' : ' layer'}${on ? ' on' : ''}" role="option" tabindex="0" aria-selected="${on ? 'true' : 'false'}" data-rowkey="${esc(row.key)}" data-control="${esc(row.control)}" data-layer="${esc(row.layer)}" data-gesture="${esc(row.gesture)}"><span class="tbx-ico">${icon(row.control)}</span><span class="tbx-name">${esc(row.title)}</span>${acts}<button type="button" class="tbx-x" data-row-clear="1" aria-label="Clear ${esc(row.title)}">×</button></div>`;
    }
    if (section) html += '</section>';
    host.innerHTML = html;
  }

  function rowsFor(event) {
    const cat = (st && st.catalog) || {};
    const q = search.trim().toLowerCase();
    const out = [];
    for (const action of cat.actions || []) {
      if (!action || action.id === 'none') continue;
      if (action.events && !action.events.includes(event)) continue;
      const group = GROUP[action.id] || 'TourBox itself';
      if ((action.fields || []).includes('op')) {
        for (const op of cat.ops || []) {
          const label = `${OP[op] || op}`;
          const blob = `${label} ${op} ${action.label} ${group}`.toLowerCase();
          if (q && !blob.includes(q)) continue;
          out.push({ action: action.id, op, group, label });
        }
      } else {
        const blob = `${action.label} ${action.id} ${group}`.toLowerCase();
        if (q && !blob.includes(q)) continue;
        out.push({ action: action.id, group, label: action.label });
      }
    }
    for (const sys of cat.systems || []) {
      for (const item of sys.items || []) {
        if (!item || !item.id) continue;
        if (event === 'turn' && !item.continuous) continue;
        if (event !== 'turn' && item.continuous) continue;
        const blob = `${sys.label} ${item.label} ${item.id}`.toLowerCase();
        if (q && !blob.includes(q)) continue;
        out.push({
          action: item.continuous ? 'desk.step' : 'desk.press',
          cap: item.id,
          step: item.step || 1,
          group: sys.label,
          label: item.label,
        });
      }
    }
    return out;
  }

  function paintInspector() {
    const host = $('#tbxInspector');
    if (!host || !st) return;
    const control = (st.surface.controls || []).find((c) => c.id === picked);
    if (!control) { host.innerHTML = '<p class="note">Click a control on the picture or a row in the list.</p>'; return; }
    const row = findRow(control.id, layerHeld()) || { control: control.id, held: layerHeld() };
    const slots = (control.gestures || []).map((ev) => {
      const action = row[ev] || null;
      const choices = rowsFor(ev);
      const groups = [];
      for (const choice of choices) {
        if (!groups.length || groups[groups.length - 1].name !== choice.group) groups.push({ name: choice.group, items: [] });
        groups[groups.length - 1].items.push(choice);
      }
      const options = [`<option value="">— nothing —</option>`].concat(groups.map((g) => {
        const opts = g.items.map((item) => {
          const value = item.op ? `${item.action}|${item.op}` : item.cap ? `${item.action}|${item.cap}|${item.step || 1}` : item.action;
          const selected = action && action.action === item.action && (item.op ? action.op === item.op : item.cap ? action.cap === item.cap : !action.op) ? ' selected' : '';
          return `<option value="${esc(value)}"${selected}>${esc(item.label)}</option>`;
        }).join('');
        return `<optgroup label="${esc(g.name)}">${opts}</optgroup>`;
      })).join('');
      const extra = extras(ev, action);
      const title = ev === 'long' ? 'Hold (800 ms)' : (ev === 'turn' ? 'Turn' : 'Press');
      const on = ev === pickedGesture ? ' on' : '';
      return `<section class="tbx-slot${on}" data-event="${ev}"><h4>${title}</h4>
        <input class="tbx-search" data-event="${ev}" placeholder="Search, for example iris" value="${esc(search)}" aria-label="Search actions">
        <select class="tbx-pick" data-event="${ev}" aria-label="${title}">${options}</select>
        ${extra}
        <p class="tbx-say">${esc(sentence(control.id, ev, action))}</p>
        <button type="button" class="btn mini ghost" data-clear="${ev}">Clear</button>
      </section>`;
    }).join('');
    const lay = layerById(layer);
    host.innerHTML = `<h3>${esc(control.title)} · ${esc(lay.label)}</h3>
      <p class="note small">${control.modifier ? 'Holding this button selects its layer. You can still give it a press and a hold.' : 'Choose what this control does on the layer you have selected. A turn uses one action: clockwise raises it, counter-clockwise lowers it.'}</p>
      ${slots}
      <button type="button" class="btn mini ghost" id="tbxResetControl">Reset this control to factory</button>
      <button type="button" class="btn mini ghost" id="tbxAdvanced">${showAdvanced ? 'Hide advanced' : 'Advanced'}</button>
      ${showAdvanced ? `<pre class="note small">${esc(JSON.stringify(row, null, 2))}</pre>` : ''}`;
  }

  function extras(event, action) {
    if (!action) return '';
    const cat = st.catalog || {};
    const spec = (cat.actions || []).find((a) => a.id === action.action);
    if (!spec) return '';
    const bits = [];
    for (const f of spec.fields || []) {
      if (f === 'op') continue;
      if (f === 'target') bits.push(selectField('target', action.target || 'selected', (cat.targets || []).map((t) => ({ value: t, label: WHO[t] || t }))));
      else if (f === 'axis') bits.push(selectField('axis', action.axis || 'zoom', [{ value: 'zoom', label: 'Zoom' }, { value: 'focus', label: 'Focus' }]));
      else if (f === 'dir') bits.push(selectField('dir', action.dir < 0 ? '-1' : '1', [{ value: '1', label: 'Next' }, { value: '-1', label: 'Previous' }]));
      else if (f === 'bank') bits.push(selectField('bank', action.bank || '', (cat.banks || []).map((b) => ({ value: b, label: b }))));
      else if (f === 'profile') bits.push(selectField('profile', action.profile || '', (st.profiles || []).map((p) => ({ value: p.id, label: p.name || p.id }))));
      else if (f === 'velocity') bits.push(selectField('velocity', action.velocity === false ? 'slow' : 'speed', [{ value: 'speed', label: 'SPEED' }, { value: 'slow', label: 'SLOW' }]));
    }
    if (event === 'turn' && action.action !== 'desk.step' && !bits.some((b) => b.includes('data-field="velocity"'))) {
      bits.push(selectField('velocity', action.velocity === false ? 'slow' : 'speed', [{ value: 'speed', label: 'SPEED' }, { value: 'slow', label: 'SLOW' }]));
    }
    if (action.action === 'desk.step' || action.action === 'ptz.step') {
      const shown = action.action === 'desk.step' ? (action.step || 1) : (action.step || '');
      bits.push(`<label class="tbx-field-label">Step size <input class="tbx-field" data-field="step" type="number" min="1" max="100" value="${esc(shown)}" placeholder="1" aria-label="Step size"></label>`);
      bits.push(selectField('dir', action.dir < 0 ? '-1' : '1', [{ value: '1', label: 'Clockwise raises' }, { value: '-1', label: 'Clockwise lowers' }]));
    }
    const note = guarded(action) ? '<p class="tbx-guard">guarded: asks before firing on air</p>' : '';
    return `${bits.join('')}${note}`;
  }
  function selectField(name, value, options) {
    const labels = { target: 'Which camera', dir: 'Which way', op: 'What', velocity: 'Speed' };
    const opts = options.map((o) => `<option value="${esc(o.value)}"${String(o.value) === String(value) ? ' selected' : ''}>${esc(o.label)}</option>`).join('');
    return `<label class="tbx-field-label">${esc(labels[name] || name)} <select class="tbx-field" data-field="${esc(name)}">${opts}</select></label>`;
  }

  function paintPresets() {
    const host = $('#tbxPresets');
    if (!host || !st) return;
    const list = (st.profiles || []).map((p) => `<button type="button" class="tbx-preset${p.id === st.profile ? ' on' : ''}" data-preset="${esc(p.id)}">${esc(p.name || p.id)}${p.factory ? ' <small>factory</small>' : ''}</button>`).join('');
    const rule = ((st.rules || [])[0]) || { when: 'manual' };
    host.innerHTML = `<h3>Presets</h3>${list}
      <div class="tbx-preset-actions">
        <button type="button" class="btn mini" id="tbxNewBlank">+ Blank</button>
        <button type="button" class="btn mini ghost" id="tbxNewCopy">+ Copy</button>
        <button type="button" class="btn mini ghost" id="tbxDup">Duplicate</button>
        <button type="button" class="btn mini ghost" id="tbxRename">Rename</button>
        <button type="button" class="btn mini ghost" id="tbxDelete">Delete</button>
        <button type="button" class="btn mini ghost" id="tbxExport">Export</button>
        <label class="btn mini ghost">Import<input id="tbxImport" type="file" accept="application/json,.json" hidden></label>
      </div>
      <label class="tbx-field-label">Use this preset when
        <select id="tbxRule" aria-label="Auto switch">
          <option value="manual"${rule.when === 'manual' ? ' selected' : ''}>Manual only</option>
          <option value="deck-page"${rule.when === 'deck-page' ? ' selected' : ''}>Stream Deck is on a page</option>
          <option value="camera"${rule.when === 'camera' ? ' selected' : ''}>Selected camera is…</option>
          <option value="msu-pair"${rule.when === 'msu-pair' ? ' selected' : ''}>MSU pair mode</option>
        </select>
      </label>
      <input id="tbxRuleArg" placeholder="${rule.when === 'camera' ? 'Camera id' : 'Deck page id'}" value="${esc(rule.page || rule.camera || '')}" ${rule.when === 'deck-page' || rule.when === 'camera' ? '' : 'hidden'}>
      <label class="chk" id="tbxRuleOnWrap" ${rule.when === 'msu-pair' ? '' : 'hidden'}><input type="checkbox" id="tbxRuleOn"${rule.on ? ' checked' : ''}> Pair mode on</label>
      <p class="note small">The box will not change preset while you are holding a control. A manual change wins until the next time a rule matches.</p>`;
  }

  function paintCombos() {
    const host = $('#tbxCombos');
    if (!host || !st) return;
    const combos = (st.bindings || []).filter((b) => (b.held || []).length > 1);
    if (!combos.length) { host.hidden = true; host.innerHTML = ''; return; }
    host.hidden = false;
    host.innerHTML = `<h3>Combos</h3>` + combos.map((b) => `<button type="button" class="btn mini ghost" data-combo="${esc(b.control)}" data-held="${esc((b.held || []).join(','))}">${esc(b.control)} while ${esc((b.held || []).join(' + '))}</button>`).join('');
  }

  function paint() {
    if (!st) return;
    const active = document.activeElement;
    const focusKey = active && active.getAttribute && active.getAttribute('data-rowkey');
    const settings = $('#tbxSettings');
    const scroll = settings ? settings.scrollTop : 0;
    followHand();
    paintStatus();
    paintLayers();
    paintStage();
    paintSettings();
    paintInspector();
    paintPresets();
    paintCombos();
    const box = $('#tbxSettings');
    if (box) box.scrollTop = scroll;
    if (stick && box) {
      const on = box.querySelector('.tbx-row.on');
      if (on) on.scrollIntoView({ block: 'nearest' });
      stick = false;
    }
    if (focusKey && box) {
      const again = box.querySelector(`[data-rowkey="${focusKey}"]`);
      if (again && active !== again) again.focus({ preventScroll: true });
    }
  }

  function currentBindingFromInspector() {
    const control = picked;
    const held = layerHeld();
    const prev = findRow(control, held) || { control, held: held.slice() };
    const row = { control, held: held.slice(), turn: prev.turn, press: prev.press, long: prev.long };
    root.querySelectorAll('.tbx-slot').forEach((slot) => {
      const ev = slot.getAttribute('data-event');
      const sel = slot.querySelector('select.tbx-pick');
      if (!sel || !sel.value) { delete row[ev]; return; }
      const parts = sel.value.split('|');
      const action = parts[0];
      const spec = { action };
      if (action === 'desk.press' || action === 'desk.step') {
        spec.cap = parts[1] || '';
        if (parts[2]) spec.step = Number(parts[2]) || 1;
        if (action === 'desk.step') spec.dir = 1;
      } else if (parts[1]) spec.op = parts[1];
      slot.querySelectorAll('.tbx-field').forEach((f) => {
        if (f.dataset.field === 'velocity') { spec.velocity = f.value !== 'slow'; return; }
        if (f.dataset.field === 'step') {
          if (String(f.value || '') !== '') spec.step = Number(f.value) || 1;
          return;
        }
        if (!f.value) return;
        if (f.dataset.field === 'dir') spec.dir = Number(f.value);
        else spec[f.dataset.field] = f.value;
      });
      if (!spec.target && (action.startsWith('ptz.') || action === 'ptz.step')) {
        const cat = ((st.catalog || {}).actions || []).find((a) => a.id === action);
        if (cat && (cat.fields || []).includes('target')) spec.target = 'selected';
      }
      row[ev] = spec;
    });
    return row;
  }

  function selectControl(id, gesture, nextLayer) {
    picked = id;
    if (nextLayer) layer = nextLayer;
    const spec = ((st && st.surface && st.surface.controls) || []).find((c) => c.id === id);
    pickedGesture = gesture || (spec && (spec.gestures || []).includes('turn') ? 'turn' : 'press');
    search = '';
    stick = true;
    paint();
  }

  root.addEventListener('click', (ev) => {
    const clearer = ev.target.closest('[data-row-clear]');
    if (clearer) {
      const rowEl = clearer.closest('.tbx-row');
      if (!rowEl) return;
      const control = rowEl.getAttribute('data-control');
      const nextLayer = rowEl.getAttribute('data-layer');
      const gesture = rowEl.getAttribute('data-gesture');
      const held = layerById(nextLayer).held.slice();
      picked = control;
      layer = nextLayer;
      pickedGesture = gesture;
      pushUndo(snapshot(control, held));
      const prev = findRow(control, held) || { control, held };
      const row = { control, held: held.slice(), turn: prev.turn, press: prev.press, long: prev.long };
      delete row[gesture];
      post({ binding: row });
      return;
    }
    const rowEl = ev.target.closest('.tbx-row');
    if (rowEl) {
      selectControl(rowEl.getAttribute('data-control'), rowEl.getAttribute('data-gesture'), rowEl.getAttribute('data-layer'));
      return;
    }
    const hit = ev.target.closest('.tbx-label, .tbx-shape-hit');
    if (hit) { selectControl(hit.getAttribute('data-control')); return; }
    const lay = ev.target.closest('[data-layer]');
    if (lay) {
      layer = lay.getAttribute('data-layer');
      stick = true;
      paint();
      return;
    }
    if (ev.target.id === 'tbxUndo') {
      const item = undo.pop();
      if (!item) return;
      redo.push(snapshot(item.control, item.held || []));
      post({ binding: item });
      return;
    }
    if (ev.target.id === 'tbxRedo') {
      const item = redo.pop();
      if (!item) return;
      undo.push(snapshot(item.control, item.held || []));
      post({ binding: item });
      return;
    }
    if (ev.target.id === 'tbxTableToggle') {
      const wrap = $('#tbxMapWrap');
      if (!wrap) return;
      wrap.hidden = !wrap.hidden;
      ev.target.setAttribute('aria-pressed', String(!wrap.hidden));
      return;
    }
    if (ev.target.id === 'tbxGuideBtn') { window.open('/tourbox-guide.html', 'tbx-guide', 'noopener'); return; }
    if (ev.target.id === 'tbxHudBtn') { window.open('/tourbox-guide.html?hud=1', 'tbx-hud', 'noopener,width=420,height=280'); return; }
    if (ev.target.id === 'tbxCheckBtn') {
      const box = $('#tbxCheck');
      const notes = (st && st.mapCheck && st.mapCheck[layer]) || [];
      box.hidden = false;
      box.innerHTML = notes.length ? notes.map((n) => `<button type="button" data-jump="${esc(n.control)}">${esc(n.text)}</button>`).join('') : '<p class="note">Nothing to flag on this layer.</p>';
      return;
    }
    const jump = ev.target.closest('[data-jump]');
    if (jump) { selectControl(jump.getAttribute('data-jump')); return; }
    const preset = ev.target.closest('[data-preset]');
    if (preset) { post({ profile: preset.getAttribute('data-preset') }); return; }
    if (ev.target.id === 'tbxNewBlank') { post({ preset: { op: 'create', from: 'blank', name: 'New preset' } }); return; }
    if (ev.target.id === 'tbxNewCopy') { post({ preset: { op: 'create', from: st.profile } }); return; }
    if (ev.target.id === 'tbxDup') { post({ preset: { op: 'duplicate' } }); return; }
    if (ev.target.id === 'tbxRename') {
      const name = window.prompt('New name for this preset', (st && st.profileName) || '');
      if (name) post({ preset: { op: 'rename', id: st.profile, name } });
      return;
    }
    if (ev.target.id === 'tbxDelete') {
      if (st && st.factory) { if (toast) toast('Factory presets cannot be deleted. Reset restores them.', true); return; }
      if (!window.confirm('Delete this preset? If it is the one in use, the box falls back to RCP.')) return;
      post({ preset: { op: 'delete', id: st.profile } });
      return;
    }
    if (ev.target.id === 'tbxExport') {
      const blob = new Blob([JSON.stringify({ version: 1, id: st.profile, name: st.profileName, rules: st.rules || [], bindings: st.bindings || [] }, null, 2)], { type: 'application/json' });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = `${st.profile || 'tourbox'}.json`;
      a.click();
      return;
    }
    if (ev.target.id === 'tbxResetControl' && picked) {
      pushUndo(snapshot(picked, layerHeld()));
      post({ resetControl: { control: picked, held: layerHeld() } });
      return;
    }
    if (ev.target.id === 'tbxAdvanced') { showAdvanced = !showAdvanced; paintInspector(); return; }
    const clear = ev.target.closest('[data-clear]');
    if (clear && picked) {
      const before = snapshot(picked, layerHeld());
      pushUndo(before);
      const row = currentBindingFromInspector();
      delete row[clear.getAttribute('data-clear')];
      post({ binding: row });
      return;
    }
    const combo = ev.target.closest('[data-combo]');
    if (combo) selectControl(combo.getAttribute('data-combo'));
  });

  root.addEventListener('keydown', (ev) => {
    if (ev.key !== 'ArrowDown' && ev.key !== 'ArrowUp' && ev.key !== 'ArrowLeft' && ev.key !== 'ArrowRight') return;
    const t = ev.target;
    if (t && (t.matches && t.matches('input, select, textarea'))) return;
    if (t && t.closest && t.closest('.tbx-inspector, .tbx-presets')) return;
    const flat = listRows();
    if (!flat.length) return;
    let i = flat.findIndex((r) => r.control === picked && r.layer === layer && r.gesture === pickedGesture);
    const dir = (ev.key === 'ArrowDown' || ev.key === 'ArrowRight') ? 1 : -1;
    if (i < 0) i = 0;
    else i = Math.max(0, Math.min(flat.length - 1, i + dir));
    const row = flat[i];
    ev.preventDefault();
    selectControl(row.control, row.gesture, row.layer);
  });

  root.addEventListener('change', (ev) => {
    const t = ev.target;
    if (t.id === 'tbxRule' || t.id === 'tbxRuleArg' || t.id === 'tbxRuleOn') {
      const when = ($('#tbxRule') || {}).value || 'manual';
      const arg = ($('#tbxRuleArg') || {}).value || '';
      const rule = { when };
      if (when === 'deck-page') rule.page = arg || (st && st.deckPage) || '';
      if (when === 'camera') rule.camera = arg;
      if (when === 'msu-pair') rule.on = !!($('#tbxRuleOn') && $('#tbxRuleOn').checked);
      post({ rules: [rule] });
      return;
    }
    if (t.id === 'tbxImport' && t.files && t.files[0]) {
      const file = t.files[0];
      file.text().then((text) => {
        let json = {};
        try { json = JSON.parse(text); } catch { if (toast) toast('That file is not JSON.', true); return; }
        post({ preset: { op: 'import', profile: json } });
      });
      t.value = '';
      return;
    }
    if (!picked) return;
    if (t.classList.contains('tbx-search')) { search = t.value; paintInspector(); const again = root.querySelector(`.tbx-search[data-event="${t.dataset.event}"]`); if (again) { again.focus(); again.setSelectionRange(again.value.length, again.value.length); } return; }
    if (t.classList.contains('tbx-pick') || t.classList.contains('tbx-field')) {
      const before = snapshot(picked, layerHeld());
      pushUndo(before);
      post({ binding: currentBindingFromInspector() });
    }
  });

  async function tick() {
    const pane = document.querySelector('#surfacesTourbox');
    const visible = pane && !pane.hidden;
    const fast = visible || (st && st.learn);
    try { st = await api('GET', '/api/surfaces/tourbox'); paint(); } catch { /* restarting */ }
    setTimeout(tick, fast ? 200 : 800);
  }
  tick();
})();
