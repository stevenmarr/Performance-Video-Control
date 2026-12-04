'use strict';
// Picture of the TourBox on SURFACES → TOURBOX. The status card stays on CAMERA CONTROL.
// Saved rows stay {control, held, turn|press|long}. Nothing here fires a camera.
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
  let showAdvanced = false;
  let search = '';
  const undo = [];
  const redo = [];
  let seenImport = 0;
  let seenFlash = 0;

  function esc(s) {
    return String(s == null ? '' : s).replace(/&/g, '&').replace(/</g, '<').replace(/>/g, '>').replace(/"/g, '"');
  }
  function heldKey(held) { return (held || []).map((h) => String(h).toLowerCase()).join('+'); }
  function layerHeld() { return (LAYERS.find((l) => l.id === layer) || LAYERS[0]).held; }
  function findRow(control, held) {
    return ((st && st.bindings) || []).find((b) => b.control === control && heldKey(b.held) === heldKey(held)) || null;
  }
  function short(action) {
    if (!action || !action.action) return '';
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
    return '';
  }
  function viewFor(control, held) {
    const spec = (st.surface.controls || []).find((c) => c.id === control.id) || control;
    const gestures = spec.gestures || [];
    const direct = findRow(control.id, held);
    const tags = gestures.map((ev) => ({ event: ev, label: short(direct && direct[ev]) })).filter((t) => t.label);
    if (tags.length) return { tags, fromHome: false, label: tags.map((t) => t.label).join(' · ') };
    if ((held || []).length) {
      const home = findRow(control.id, []);
      const ht = gestures.map((ev) => ({ event: ev, label: short(home && home[ev]) })).filter((t) => t.label);
      if (ht.length) return { tags: ht, fromHome: true, label: ht.map((t) => t.label).join(' · ') };
    }
    return { tags: [], fromHome: false, label: '' };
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
    if (st.port) bits.push(st.port);
    if (st.error) bits.push(st.error);
    el.textContent = bits.join(' · ');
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

  function paintStage() {
    const stage = $('#tbxStage');
    if (!stage || !st || !st.surface) return;
    const controls = st.surface.controls || [];
    const svg = controls.map((c) => {
      const b = c.box || [];
      if (c.shape === 'circle' || c.shape === 'round') {
        return `<circle cx="${b[0]}" cy="${b[1]}" r="${b[2]}" class="tbx-shape${c.modifier ? ' mod' : ''}" />`;
      }
      return `<rect x="${b[0]}" y="${b[1]}" width="${b[2]}" height="${b[3]}" rx="3" class="tbx-shape${c.modifier ? ' mod' : ''}" />`;
    }).join('');
    const hits = controls.map((c) => {
      const b = c.box || [0, 0, 8, 8];
      const circle = c.shape === 'circle' || c.shape === 'round';
      const style = circle
        ? `left:${b[0] - b[2]}%;top:${b[1] - b[2]}%;width:${b[2] * 2}%;height:${b[2] * 2}%;border-radius:50%`
        : `left:${b[0]}%;top:${b[1]}%;width:${b[2]}%;height:${b[3]}%;border-radius:14px`;
      const view = viewFor(c, layerHeld());
      const tags = view.tags.map((t) => `<i>${esc(t.event === 'long' ? 'hold' : t.event)}</i>`).join('');
      const dim = view.fromHome ? ' from-home' : (!view.label ? ' empty' : '');
      const on = picked === c.id ? ' on' : '';
      const learnOn = st.learn && st.lastTouched && st.lastTouched.control === c.id ? ' learn' : '';
      return `<button type="button" class="tbx-hit${dim}${on}${learnOn}" data-control="${esc(c.id)}" style="${style}"><b>${esc(c.title)}</b><em>${view.label ? esc(view.label) : '—'}</em>${view.fromHome ? '<small>from Home</small>' : ''}${tags ? `<span class="tbx-tags">${tags}</span>` : ''}</button>`;
    }).join('');
    stage.innerHTML = `<svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true"><rect x="1.5" y="4" width="97" height="92" rx="6" class="tbx-body"/>${svg}</svg>${hits}`;
    if (st.learn && st.lastTouched && st.lastTouched.control && st.lastTouched.at !== stage.dataset.touch) {
      stage.dataset.touch = String(st.lastTouched.at || '');
      picked = st.lastTouched.control;
      const held = st.lastTouched.held || [];
      if (held.length === 1 && LAYERS.some((l) => l.id === held[0])) layer = held[0];
    }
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
    return out;
  }

  function paintInspector() {
    const host = $('#tbxInspector');
    if (!host || !st) return;
    const control = (st.surface.controls || []).find((c) => c.id === picked);
    if (!control) { host.innerHTML = '<p class="note">Click a control on the picture.</p>'; return; }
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
          const value = item.op ? `${item.action}|${item.op}` : item.action;
          const cur = action && action.action === item.action && (item.op ? action.op === item.op : !action.op || !item.op);
          const selected = action && action.action === item.action && (!item.op || action.op === item.op) ? ' selected' : '';
          return `<option value="${esc(value)}"${selected}>${esc(item.label)}</option>`;
        }).join('');
        return `<optgroup label="${esc(g.name)}">${opts}</optgroup>`;
      })).join('');
      const extra = extras(ev, action);
      const title = ev === 'long' ? 'Hold (800 ms)' : (ev === 'turn' ? 'Turn' : 'Press');
      return `<section class="tbx-slot" data-event="${ev}"><h4>${title}</h4>
        <input class="tbx-search" data-event="${ev}" placeholder="Search, for example iris" value="${esc(search)}" aria-label="Search actions">
        <select class="tbx-pick" data-event="${ev}" aria-label="${title}">${options}</select>
        ${extra}
        <p class="tbx-say">${esc(sentence(control.id, ev, action))}</p>
        <button type="button" class="btn mini ghost" data-clear="${ev}">Clear</button>
      </section>`;
    }).join('');
    host.innerHTML = `<h3>${esc(control.title)}</h3>
      <p class="note small">${control.modifier ? 'Holding this button selects its layer. You can still give it a press and a hold.' : 'Choose what this control does on the layer you have selected.'}</p>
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
    }
    const note = guarded(action) ? '<p class="tbx-guard">guarded: asks before firing on air</p>' : '';
    return `${bits.join('')}${note}`;
  }
  function selectField(name, value, options) {
    const opts = options.map((o) => `<option value="${esc(o.value)}"${String(o.value) === String(value) ? ' selected' : ''}>${esc(o.label)}</option>`).join('');
    return `<label class="tbx-field-label">${esc(name === 'target' ? 'Which camera' : name === 'dir' ? 'Which way' : name === 'op' ? 'What' : name)} <select class="tbx-field" data-field="${esc(name)}">${opts}</select></label>`;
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
    followHand();
    paintStatus();
    paintLayers();
    paintStage();
    paintInspector();
    paintPresets();
    paintCombos();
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
      const [action, op] = sel.value.split('|');
      const spec = { action };
      if (op) spec.op = op;
      slot.querySelectorAll('select.tbx-field').forEach((f) => {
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

  root.addEventListener('click', (ev) => {
    const hit = ev.target.closest('.tbx-hit');
    if (hit) { picked = hit.getAttribute('data-control'); search = ''; paintInspector(); paintStage(); return; }
    const lay = ev.target.closest('[data-layer]');
    if (lay) { layer = lay.getAttribute('data-layer'); paint(); return; }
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
    if (jump) { picked = jump.getAttribute('data-jump'); paint(); return; }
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
    if (combo) {
      picked = combo.getAttribute('data-combo');
      paintInspector();
    }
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
