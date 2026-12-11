'use strict';
// PAGES, a top-level tab. Names a page for one surface type and assigns
// library buttons onto keys, encoders, and touch segments. Push sends the
// selected page to an online Path C deck. It does not open a second deploy path.
(() => {
  const root = document.querySelector('#pagesRoot');
  if (!root || !window.CC) return;
  const { api, toast, run, esc } = window.CC;
  const ORDER = ['mini', 'mk2', 'neo', 'xl', 'plus', 'plusxl'];
  const SHORT = { mini: 'Mini', mk2: 'MK.2', neo: 'Neo', xl: 'XL', plus: '+', plusxl: '+ XL' };

  let view = null;
  let pages = [];
  let buttons = [];
  let pick = { kind: 'type', id: 'plusxl' };
  let pageId = '';
  let chosen = false;
  let previews = new Map();
  let armed = '';
  let held = null;
  let slotQuery = '';
  let confirmDelete = false;
  let confirmPush = false;
  let notice = '';

  const surfaces = () => (view && view.surfaces) || {};
  const byButton = (id) => buttons.find((b) => b.id === id);
  const ELEMENT = { button: 'Key', encoder: 'Dial', 'touch-segment': 'Touch strip' };
  const FIRST = ['Macros', 'Blackmagic ATEM', 'Analog Way Aquilon RS6', 'Barco Event Master', 'PixelHue', 'Panasonic PTZ', 'Blackmagic Videohub', 'Pixera', 'Millumin', 'Page'];
  let catalog = { actions: [] };

  function humanize(s) {
    return String(s || '').replace(/([a-z])([A-Z])/g, '$1 $2').replace(/[._-]+/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
  }
  function plainAction(action) {
    const label = String((action && action.label) || '').trim();
    if (!label || label === action.id) return humanize(String(action.id || '').split('.').pop());
    if (label === label.toLowerCase()) return label.charAt(0).toUpperCase() + label.slice(1);
    return label;
  }
  function groupOf(action) {
    const id = String((action && action.id) || '');
    if (/macro/i.test(id) || /macro/i.test(action && action.label)) return 'Macros';
    if (action.group === 'Page' || id.startsWith('nav.')) return 'Page';
    return action.group || 'Other';
  }
  function roleFor(id) {
    const a = String(id || '');
    if (a === 'atem.cut' || a === 'atem.auto') return 'hot';
    if (a === 'atem.shift' || a.endsWith('.shift')) return 'shift';
    if (a.startsWith('nav.')) return 'nav';
    if (/macro/i.test(a)) return 'macro';
    if (/memory|preset|recall/i.test(a)) return 'memory';
    if (/preview|pvw/i.test(a)) return 'preview';
    if (/program|pgm/i.test(a)) return 'program';
    return 'toggle';
  }
  function optionHtml(selectedId, query) {
    const q = String(query || '').trim().toLowerCase();
    const groups = new Map();
    for (const action of catalog.actions || []) {
      const name = groupOf(action);
      const hay = `${name} ${plainAction(action)} ${action.id}`.toLowerCase();
      if (q && !hay.includes(q) && action.id !== selectedId) continue;
      if (!groups.has(name)) groups.set(name, []);
      groups.get(name).push(action);
    }
    const names = [...groups.keys()].sort((a, b) => {
      const ia = FIRST.indexOf(a);
      const ib = FIRST.indexOf(b);
      if (ia < 0 && ib < 0) return a.localeCompare(b);
      if (ia < 0) return 1;
      if (ib < 0) return -1;
      return ia - ib;
    });
    const empty = `<option value=""${!selectedId ? ' selected' : ''}>Choose an action</option>`;
    return empty + names.map((name) => `<optgroup label="${esc(name)}">${groups.get(name).map((a) => `<option value="${esc(a.id)}"${a.id === selectedId ? ' selected' : ''}>${esc(plainAction(a))}</option>`).join('')}</optgroup>`).join('');
  }

  function reported() {
    const plugin = ((view && view.devices) || []).filter((d) => d && d.id).map((d) => ({
      id: d.id,
      name: d.name || d.model || d.id,
      model: d.model || '',
      surfaceId: d.surfaceId || null,
      online: d.online !== false,
      source: 'plugin',
      warnings: d.warnings || [],
    }));
    const usb = ((view && view.control && view.control.devices) || [])
      .filter((d) => d && d.id && d.id !== 'preview' && d.transport !== 'preview')
      .map((d) => ({
        id: d.id,
        name: d.name || d.model || d.id,
        model: d.model || '',
        surfaceId: d.surfaceId || null,
        online: d.online !== false,
        source: 'usb',
      }));
    const known = ((view && view.known) || []).filter((d) => d && d.id && d.id !== 'preview').map((d) => ({
      id: d.id,
      name: d.name || d.id,
      model: d.model || '',
      surfaceId: d.surfaceId || null,
      online: false,
      source: 'stored',
    }));
    return { plugin, usb, known };
  }

  function selectedDevice() {
    if (pick.kind !== 'device') return null;
    const all = reported();
    return [...all.plugin, ...all.usb, ...all.known].find((d) => d.id === pick.id) || null;
  }

  function surfaceIdOf() {
    const device = selectedDevice();
    if (device) return device.surfaceId || null;
    return surfaces()[pick.id] ? pick.id : null;
  }

  function surfaceOf() {
    const id = surfaceIdOf();
    return id ? surfaces()[id] : null;
  }

  function pagesFor(surfaceId) {
    return pages.filter((p) => p.surface === surfaceId);
  }

  function sizeText(surface) {
    if (!surface) return 'size unknown';
    const knobs = (surface.knobCols || []).length;
    return `${surface.cols}×${surface.rows}${knobs ? ` · ${knobs} encoders` : ''}`;
  }

  function deviceButton(d) {
    const on = pick.kind === 'device' && pick.id === d.id;
    const surface = d.surfaceId ? surfaces()[d.surfaceId] : null;
    const where = d.source === 'usb' ? 'USB' : d.source === 'plugin' ? 'Plugin' : 'Stored';
    return `<button type="button" class="deck-page${on ? ' on' : ''}" data-device="${esc(d.id)}">
      <span><b>${esc(d.name)}</b><small>${esc(d.model || 'model unknown')} · ${esc(sizeText(surface))} · ${esc(where)}</small></span>
      <span class="pages-state ${d.online ? 'on' : 'off'}">${d.online ? 'online' : 'offline'}</span>
    </button>`;
  }

  function group(title, list) {
    const body = list.length ? list.map(deviceButton).join('') : '<p class="note small">None.</p>';
    return `<div class="pages-group"><div class="section-title">${title}</div>${body}</div>`;
  }

  function emptyArt(kind) {
    return `<div class="pages-empty" data-slot="${kind}"></div>`;
  }

  function placedArt(slot, kind, label) {
    if (!slot) return emptyArt(kind, label);
    const svg = previews.get(slot.buttonId);
    const cls = kind === 'encoder' ? 'pages-encoder' : kind === 'touch' ? 'pages-touch' : 'deck-key big art';
    return `<div class="${cls}">${svg || '…'}</div>`;
  }

  function slotButton(kind, row, col, page) {
    const list = kind === 'key' ? (page && page.keys) : kind === 'encoder' ? (page && page.encoders) : (page && page.touch);
    const slot = list && list.find((s) => (kind === 'key' ? s.row === row && s.col === col : s.col === col));
    const label = kind === 'key' ? `${row + 1}·${col + 1}` : kind === 'encoder' ? 'enc' : 'touch';
    const title = kind === 'key' ? `Row ${row + 1}, column ${col + 1}` : kind === 'encoder' ? `Encoder column ${col + 1}` : `Touch column ${col + 1}`;
    const on = held && held.kind === kind && held.col === col && (kind !== 'key' || held.row === row);
    const cls = kind === 'key'
      ? `deck-key big ${slot ? 'art' : 'empty'}${on ? ' on' : ''}`
      : `pages-hit${on ? ' on' : ''}`;
    const body = kind === 'key'
      ? (slot ? (previews.get(slot.buttonId) || '') : '')
      : placedArt(slot, kind, label);
    const rowAttr = kind === 'key' ? ` data-row="${row}"` : '';
    return `<button type="button" class="${cls}" draggable="${slot ? 'true' : 'false'}" data-kind="${kind}" data-col="${col}"${rowAttr} title="${esc(title)}">${body}</button>`;
  }

  // Physical order on the Stream Deck + and + XL: the keys are on top, the
  // touch strip is under the keys, and the encoders (dials) are under the strip.
  // Gaps on the + XL (no knob under the 2nd, 5th and 8th key) stay empty.
  function boardHtml(surface, page) {
    const cols = surface.cols;
    const rows = surface.rows;
    const knobs = surface.knobCols || [];
    const keys = [];
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        keys.push(slotButton('key', r, c, page).replace('class="', `style="grid-column:${c + 1};grid-row:${r + 1}" class="`));
      }
    }
    const grid = `<div class="deck-mini deck-face" style="grid-template-columns:repeat(${cols},minmax(0,1fr));grid-template-rows:repeat(${rows},minmax(72px,1fr))">${keys.join('')}</div>`;
    if (!knobs.length) return grid;
    const row = (kind, cls) => {
      const cells = [];
      for (let c = 0; c < cols; c++) {
        if (!knobs.includes(c)) { cells.push(`<div class="pages-gap" style="grid-column:${c + 1}"></div>`); continue; }
        cells.push(`<div class="pages-slot" style="grid-column:${c + 1}">${slotButton(kind, 0, c, page)}</div>`);
      }
      return `<div class="pages-strip deck-strip ${cls}" style="grid-template-columns:repeat(${cols},minmax(0,1fr))">${cells.join('')}</div>`;
    };
    return grid + row('touch', 'pages-touch-row') + row('encoder', 'pages-encoder-row');
  }

  function slotName(slot) {
    if (!slot || !slot.buttonId) return 'Not set';
    const button = byButton(slot.buttonId);
    return button ? button.name : 'Not set';
  }

  function slotTitle(slot) {
    if (!slot) return 'Stream Deck + XL';
    if (slot.kind === 'key') return `Key · row ${slot.row + 1}, column ${slot.col + 1}`;
    if (slot.kind === 'encoder') return `Dial · column ${slot.col + 1}`;
    return `Touch strip · column ${slot.col + 1}`;
  }

  function wantElement(slot) {
    if (!slot || slot.kind === 'key') return 'button';
    if (slot.kind === 'encoder') return 'encoder';
    return 'touch-segment';
  }

  function metricOptions(cur) {
    const metrics = (catalog.operator && catalog.operator.metrics) || [];
    return `<option value="">None</option>` + metrics.map((m) => `<option value="${esc(m.id)}"${m.id === cur ? ' selected' : ''}>${esc(m.label)}</option>`).join('');
  }

  function primaryId(button) {
    if (!button) return '';
    const ev = button.element === 'encoder' ? 'turn' : button.element === 'touch-segment' ? 'touch' : 'press';
    const list = (button.actions && button.actions[ev]) || [];
    return (list[0] && list[0].action) || '';
  }

  function savedButtons(slot) {
    const want = wantElement(slot);
    const list = buttons.filter((b) => b.element === want);
    if (!list.length) return '';
    return `<div class="section-title">Saved</div><div class="pages-lib">${list.map((b) => `<button type="button" class="btn mini${armed === b.id ? ' on' : ''}" draggable="true" data-lib="${esc(b.id)}">${esc(b.name)}</button>`).join('')}</div>`;
  }

  function inspectorHtml(page) {
    if (!held) {
      return `<aside class="slot-inspector" aria-label="Button">
        <h3>Stream Deck + XL</h3>
        <p class="hint">Click a key, the touch strip, or a dial. Then set its label, color, and what it does.</p>
      </aside>`;
    }
    const occ = page && occupant(page, held);
    const button = occ && byButton(occ.buttonId);
    const title = slotTitle(held);
    const pressNote = held.kind === 'encoder' ? '<p class="hint">Press Not set. Turn left and turn right use this same action.</p>' : '';
    if (!page) {
      return `<aside class="slot-inspector" aria-label="Button"><h3>${esc(title)}</h3><p class="hint">Name the page first. Page, then Create.</p>${pressNote}</aside>`;
    }
    if (!button) {
      return `<aside class="slot-inspector" aria-label="Button">
        <h3>${esc(title)}</h3>
        <p class="hint">Empty. Choose what it does, or use a saved button.</p>
        <label class="bl-action">What it does
          <input data-slot-search value="${esc(slotQuery)}" placeholder="Search cut, iris, macro, route…" autocomplete="off">
          <select data-slot-new aria-label="What it does">${optionHtml('', slotQuery)}</select>
        </label>
        ${savedButtons(held)}
        ${pressNote}
      </aside>`;
    }
    const style = button.style || {};
    const bg = /^#[0-9a-fA-F]{6}$/.test(style.bgcolor || '') ? style.bgcolor : '#22262c';
    const ink = /^#[0-9a-fA-F]{6}$/.test(style.color || '') ? style.color : '#f4f7fb';
    const actionId = primaryId(button);
    return `<aside class="slot-inspector" aria-label="Button">
      <h3>${esc(title)}</h3>
      <p class="hint">${esc(button.name)}</p>
      <label>Label<input data-slot-name value="${esc(button.name)}" autocomplete="off"></label>
      <label>Text on the key<input data-slot-text value="${esc(button.text || '')}" autocomplete="off"></label>
      <label>Key color<span class="color-line"><input type="color" data-slot-bg-pick value="${esc(bg)}" aria-label="Key color"><input data-slot-bg value="${esc(style.bgcolor || '')}" placeholder="Job color" aria-label="Key color hex"></span></label>
      <label>Text color<span class="color-line"><input type="color" data-slot-ink-pick value="${esc(ink)}" aria-label="Text color"><input data-slot-ink value="${esc(style.color || '')}" placeholder="Job color" aria-label="Text color hex"></span></label>
      <label class="bl-action">What it does
        <input data-slot-search value="${esc(slotQuery)}" placeholder="Search cut, iris, macro, route…" autocomplete="off">
        <select data-slot-action aria-label="What it does">${optionHtml(actionId, slotQuery)}</select>
      </label>
      <label>Gauge<select data-slot-gauge>${metricOptions((button.display && button.display.gauge && button.display.gauge.variable) || '')}</select></label>
      <label>Readout<select data-slot-read>${metricOptions((button.display && button.display.readout && button.display.readout.variable) || '')}</select></label>
      ${savedButtons(held)}
      <button type="button" class="btn" data-clear>Clear</button>
      ${pressNote}
    </aside>`;
  }

  // Stream Deck + XL only. The picture is the hardware: 4×9 keys, the touch
  // strip, then the six dials. Clicking a slot opens the inspector. Page data
  // stays {buttonId, row, col} for keys and {buttonId, col} for encoders and touch.
  // One encoder button is both turn directions. Press is not a separate binding.
  function plusxlConsole(surface, page) {
    const cols = surface.cols;
    const rows = surface.rows;
    const knobs = surface.knobCols || [];
    const keys = [];
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) keys.push(slotButton('key', r, c, page));
    }
    const touch = [];
    const dials = [];
    for (let c = 0; c < cols; c++) {
      if (!knobs.includes(c)) {
        touch.push('<div class="xl-gap"></div>');
        dials.push('<div class="xl-gap"></div>');
        continue;
      }
      touch.push(slotButton('touch', 0, c, page));
      dials.push(`<div class="xl-dial">${slotButton('encoder', 0, c, page)}</div>`);
    }
    return `<div class="xl-console" data-xl-console="plusxl">
      <div class="xl-picture" aria-label="Stream Deck + XL">
        <div class="xl-body">
          <div class="xl-keys">${keys.join('')}</div>
          <p class="xl-cap">Touch strip</p>
          <div class="xl-touchbar"><div class="xl-touchline" aria-hidden="true"></div><div class="xl-touch">${touch.join('')}</div></div>
          <p class="xl-cap">Dials</p>
          <div class="xl-dials">${dials.join('')}</div>
        </div>
      </div>
      ${inspectorHtml(page)}
    </div>`;
  }

  function syncPage() {
    const surface = surfaceOf();
    const matching = surface ? pagesFor(surface.id) : [];
    if (pageId && !matching.some((p) => p.id === pageId)) pageId = '';
    if (!pageId && matching[0]) pageId = matching[0].id;
    return matching.find((p) => p.id === pageId) || null;
  }

  function paint() {
    const all = reported();
    const device = selectedDevice();
    const surface = surfaceOf();
    const page = syncPage();
    const sid = surface && surface.id;
    const matching = sid ? pagesFor(sid) : [];
    const typeButtons = ORDER.filter((id) => id !== 'plusxl' && surfaces()[id]).map((id) => {
      const on = pick.kind === 'type' && pick.id === id;
      return `<button type="button" class="btn mini${on ? ' on' : ''}" data-type="${esc(id)}">${esc(SHORT[id] || surfaces()[id].label)}</button>`;
    }).join('');
    const chips = matching.length
      ? matching.map((p) => `<button type="button" class="deck-page${p.id === (page && page.id) ? ' on' : ''}" data-saved="${esc(p.id)}"><b>${esc(p.name)}</b></button>`).join('')
      : '';
    const savedAll = pages.length
      ? pages.map((p) => `<button type="button" class="deck-page${p.id === (page && page.id) ? ' on' : ''}" data-saved="${esc(p.id)}"><span><b>${esc(p.name)}</b><small>${esc(SHORT[p.surface] || p.surface)}</small></span></button>`).join('')
      : '<p class="note small">None yet.</p>';
    const heading = page ? page.name : (surface && surface.id === 'plusxl' ? 'Stream Deck + XL' : (surface ? surface.label : 'Stream Deck + XL'));
    const slots = page ? ((page.keys || []).length + (page.encoders || []).length + (page.touch || []).length) : 0;
    const canPush = !!(page && device && device.source === 'plugin');
    const warnText = device && device.warnings && device.warnings.length ? device.warnings.map((w) => w.message).join(' ') : '';
    const pushLabel = confirmPush ? 'Push anyway' : 'Push to deck';
    const pagePanel = `<details class="page-more"${confirmDelete ? ' open' : ''}>
      <summary>Page</summary>
      <div class="page-panel">
        <label>New page<input id="pageNew" placeholder="Show ATEM" autocomplete="off"></label>
        <button type="button" class="btn" data-create>Create</button>
        ${page ? `<label>Name<input id="pageName" value="${esc(page.name)}" autocomplete="off"></label>
          <div class="bl-row">
            <button type="button" class="btn" data-rename>Rename</button>
            <button type="button" class="btn" data-copy>Copy</button>
            <button type="button" class="btn" data-move="-1" title="Move this page earlier">◀</button>
            <button type="button" class="btn" data-move="1" title="Move this page later">▶</button>
          </div>
          <div class="bl-row">${confirmDelete
            ? `<button type="button" class="btn danger" data-do-delete>Delete page</button><button type="button" class="btn" data-cancel-delete>Cancel</button>`
            : `<button type="button" class="btn" data-ask-delete>Delete</button>`}</div>
          <a class="btn" data-companion-export href="/api/companion/pages/${esc(page.id)}/companionconfig" download>Companion export</a>` : ''}
        <div class="section-title">All pages</div>
        ${savedAll}
      </div>
    </details>`;
    const deckPanel = `<details class="page-more">
      <summary>Deck</summary>
      <div class="page-panel">
        <button type="button" class="btn mini${surface && surface.id === 'plusxl' ? ' on' : ''}" data-type="plusxl">Stream Deck + XL</button>
        ${group('Plugin', all.plugin)}
        ${group('USB', all.usb)}
        ${group('Known, offline', all.known)}
        <details>
          <summary>Other sizes</summary>
          <div class="surface-type">${typeButtons}</div>
          <p class="note small">Other deck models keep the plain grid.</p>
        </details>
      </div>
    </details>`;
    const push = canPush
      ? `<button type="button" class="btn primary" data-push>${pushLabel}</button>`
      : '';
    const library = surface && surface.id !== 'plusxl'
      ? `<div class="pages-lib">${buttons.length ? buttons.map((b) => `<button type="button" class="btn mini${armed === b.id ? ' on' : ''}" draggable="true" data-lib="${esc(b.id)}">${esc(b.name)}</button>`).join('') : '<p class="note small">No saved buttons yet. Make one on Button.</p>'}</div>`
      : '';
    const board = surface ? (surface.id === 'plusxl'
      ? `<div class="pages-board">${plusxlConsole(surface, page)}</div>`
      : `<div class="pages-board">${boardHtml(surface, page)}</div>
      <p class="note small">Other deck models keep the plain grid.</p>`) : '';
    const status = [
      notice,
      warnText,
      canPush && !slots ? 'This page has no buttons yet.' : '',
      armed ? `Placing ${byButton(armed) ? byButton(armed).name : 'button'}. Click a matching control.` : '',
    ].filter(Boolean).map((line) => `<p class="note small" role="status">${esc(line)}</p>`).join('');
    const sizeLabel = surface && surface.id === 'plusxl' ? 'Stream Deck + XL' : (surface ? surface.label : 'Stream Deck + XL');
    root.innerHTML = `<div class="page-studio">
      <div class="page-toolbar">
        <span class="page-size">${esc(chips ? sizeLabel : heading)}</span>
        <div class="page-pages">${chips}</div>
        ${push}
        ${pagePanel}
        ${deckPanel}
      </div>
      ${status}
      ${library}
      ${board}
    </div>`;
  }

  async function fillPreviews() {
    const page = syncPage();
    if (!page) return;
    const ids = new Set();
    for (const slot of [...(page.keys || []), ...(page.encoders || []), ...(page.touch || [])]) {
      if (slot && slot.buttonId) ids.add(slot.buttonId);
    }
    await Promise.all([...ids].filter((id) => !previews.has(id)).map(async (id) => {
      const button = byButton(id);
      if (!button) { previews.set(id, ''); return; }
      try {
        const drawn = await api('POST', '/api/buttons/preview', { button });
        previews.set(id, (drawn && drawn.svg) || '');
      } catch { previews.set(id, ''); }
    }));
  }

  function slotsOf(page) {
    const copy = (list) => (list || []).map((s) => ({ ...s }));
    return { keys: copy(page.keys), encoders: copy(page.encoders), touch: copy(page.touch) };
  }

  function dropSlot(slots, slot) {
    if (slot.kind === 'key') slots.keys = slots.keys.filter((s) => !(s.row === slot.row && s.col === slot.col));
    else if (slot.kind === 'encoder') slots.encoders = slots.encoders.filter((s) => s.col !== slot.col);
    else slots.touch = slots.touch.filter((s) => s.col !== slot.col);
    return slots;
  }

  function putSlot(slots, slot, buttonId) {
    dropSlot(slots, slot);
    if (slot.kind === 'key') slots.keys.push({ buttonId, row: slot.row, col: slot.col });
    else if (slot.kind === 'encoder') slots.encoders.push({ buttonId, col: slot.col });
    else slots.touch.push({ buttonId, col: slot.col });
    return slots;
  }

  function occupant(page, slot) {
    if (!page) return null;
    if (slot.kind === 'key') return (page.keys || []).find((s) => s.row === slot.row && s.col === slot.col) || null;
    if (slot.kind === 'encoder') return (page.encoders || []).find((s) => s.col === slot.col) || null;
    return (page.touch || []).find((s) => s.col === slot.col) || null;
  }

  function readSlot(el) {
    const kind = el.dataset.kind;
    const col = Number(el.dataset.col);
    if (kind === 'key') return { kind, row: Number(el.dataset.row), col };
    return { kind, col };
  }

  function sameSlot(a, b) {
    if (!a || !b || a.kind !== b.kind || a.col !== b.col) return false;
    return a.kind !== 'key' || a.row === b.row;
  }

  function assertFit(button, slot) {
    const surface = surfaceOf();
    const want = slot.kind === 'key' ? 'button' : slot.kind === 'encoder' ? 'encoder' : 'touch-segment';
    if (button.element !== want) {
      const got = button.element === 'button' ? 'key' : button.element === 'touch-segment' ? 'touch segment' : button.element;
      const need = slot.kind === 'key' ? 'key' : slot.kind === 'encoder' ? 'encoder' : 'touch segment';
      const article = (w) => (/^[aeiou]/.test(w) ? 'an' : 'a');
      throw new Error(`${button.name} is ${article(got)} ${got}, not ${article(need)} ${need}`);
    }
    if (slot.kind !== 'key' && !(surface && (surface.knobCols || []).includes(slot.col))) {
      throw new Error(`Column ${slot.col + 1} has no encoder on this surface`);
    }
  }

  function slotLabel(slot) {
    if (slot.kind === 'key') return `row ${slot.row + 1}, column ${slot.col + 1}`;
    if (slot.kind === 'encoder') return `encoder column ${slot.col + 1}`;
    return `touch column ${slot.col + 1}`;
  }

  async function saveSlots(page, slots, message, keep) {
    const saved = await api('PUT', `/api/surface-pages/${page.id}`, slots);
    const i = pages.findIndex((p) => p.id === saved.id);
    if (i >= 0) pages[i] = saved;
    notice = message;
    armed = '';
    held = keep || null;
    slotQuery = '';
    await fillPreviews();
    paint();
  }

  async function place(buttonId, slot, from) {
    const page = syncPage();
    if (!page) { notice = 'Create a page before assigning a button.'; paint(); return; }
    const button = byButton(buttonId);
    if (!button) { notice = 'That button is not in the library.'; paint(); return; }
    assertFit(button, slot);
    const slots = slotsOf(page);
    if (from) dropSlot(slots, from);
    putSlot(slots, slot, button.id);
    const verb = from ? 'Moved' : 'Placed';
    await saveSlots(page, slots, `${verb} ${button.name} on ${slotLabel(slot)}.`, slot);
    await liveApply(syncPage());
  }

  async function liveApply(page) {
    try {
      await api('POST', '/api/surfaces/apply', {
        usb: page ? { pageId: page.id, surface: page.surface } : null,
        companionPages: page ? [{ id: page.id, name: page.name, surface: page.surface }] : [],
        existingCompanionPages: [],
      });
    } catch { /* the page is already saved */ }
  }

  async function assignAction(actionId) {
    if (!actionId || !held) return;
    const action = (catalog.actions || []).find((a) => a.id === actionId);
    const element = wantElement(held);
    const ev = element === 'encoder' ? 'turn' : element === 'touch-segment' ? 'touch' : 'press';
    const label = (action ? plainAction(action) : 'Button').slice(0, 60);
    const made = await api('POST', '/api/buttons', {
      name: label,
      role: roleFor(actionId),
      element,
      text: label.slice(0, 40),
      title: (action && action.group) || '',
      actions: { [ev]: [{ action: actionId }] },
      feedbacks: [],
      display: {},
      target: { mode: 'follow', system: '', instance: '' },
    });
    buttons = buttons.concat(made);
    await place(made.id, held, null);
  }

  async function patchButton(button, patch, repaint) {
    const saved = await api('PUT', `/api/buttons/${button.id}`, { ...button, ...patch });
    buttons = buttons.map((b) => (b.id === saved.id ? saved : b));
    previews.delete(saved.id);
    if (repaint) { await fillPreviews(); paint(); return; }
    try {
      const drawn = await api('POST', '/api/buttons/preview', { button: saved });
      previews.set(saved.id, (drawn && drawn.svg) || '');
      const on = root.querySelector('.xl-console [data-kind].on');
      if (on && drawn && drawn.svg) on.innerHTML = drawn.svg;
    } catch { /* the key keeps its last picture while typing */ }
  }

  function heldButton() {
    const page = syncPage();
    const occ = page && held && occupant(page, held);
    return occ ? byButton(occ.buttonId) : null;
  }

  async function load() {
    const [decks, pageView, lib, cat] = await Promise.all([
      api('GET', '/api/decks'),
      api('GET', '/api/surface-pages'),
      api('GET', '/api/buttons'),
      api('GET', '/api/buttons/catalog'),
    ]);
    view = decks;
    pages = (pageView && pageView.pages) || [];
    buttons = (lib && lib.buttons) || [];
    catalog = cat || { actions: [] };
    const all = reported();
    const live = [...all.plugin, ...all.usb];
    if (!chosen && live[0]) pick = { kind: 'device', id: live[0].id };
    if (pick.kind === 'device' && ![...live, ...all.known].some((d) => d.id === pick.id)) {
      pick = live[0] ? { kind: 'device', id: live[0].id } : { kind: 'type', id: 'plusxl' };
    }
    await fillPreviews();
    paint();
  }

  function readDrag(ev) {
    const raw = (ev.dataTransfer && ev.dataTransfer.getData('text/plain')) || '';
    if (!raw.startsWith('{"from":')) return null;
    try { return JSON.parse(raw); } catch { return null; }
  }

  root.addEventListener('click', (ev) => {
    const device = ev.target.closest('[data-device]');
    if (device) {
      chosen = true;
      pick = { kind: 'device', id: device.dataset.device };
      pageId = '';
      armed = '';
      held = null;
      confirmDelete = false;
      confirmPush = false;
      run(fillPreviews().then(paint));
      return;
    }
    const type = ev.target.closest('[data-type]');
    if (type) {
      chosen = true;
      pick = { kind: 'type', id: type.dataset.type };
      pageId = '';
      armed = '';
      held = null;
      confirmDelete = false;
      confirmPush = false;
      run(fillPreviews().then(paint));
      return;
    }
    const saved = ev.target.closest('[data-saved]');
    if (saved) {
      const next = pages.find((p) => p.id === saved.dataset.saved);
      if (!next) return;
      chosen = true;
      const deviceNow = selectedDevice();
      if (!deviceNow || deviceNow.surfaceId !== next.surface) pick = { kind: 'type', id: next.surface };
      pageId = next.id;
      armed = '';
      held = null;
      confirmDelete = false;
      confirmPush = false;
      run(fillPreviews().then(paint));
      return;
    }
    const pageBtn = ev.target.closest('[data-page]');
    if (pageBtn) {
      pageId = pageBtn.dataset.page;
      armed = '';
      held = null;
      confirmDelete = false;
      confirmPush = false;
      run(fillPreviews().then(paint));
      return;
    }
    if (ev.target.closest('[data-go-buttons]')) {
      const tab = document.querySelector('.subtab[data-surfaces=buttons]');
      if (tab) tab.click();
      return;
    }
    const libBtn = ev.target.closest('[data-lib]');
    if (libBtn) {
      const id = libBtn.dataset.lib;
      if (held) { run(place(id, held, null)); return; }
      armed = armed === id ? '' : id;
      paint();
      return;
    }
    if (ev.target.closest('[data-create]')) {
      const surface = surfaceOf();
      const name = ((root.querySelector('#pageNew') || {}).value || '').trim();
      if (!surface) { toast('Pick a surface type first.', true); return; }
      if (!name) { toast('A name is required', true); return; }
      run((async () => {
        const made = await api('POST', '/api/surface-pages', { name, surface: surface.id });
        pages.push(made);
        pageId = made.id;
        notice = `Saved “${made.name}”. Nothing was pushed.`;
        confirmDelete = false;
      confirmPush = false;
        paint();
      })());
      return;
    }
    if (ev.target.closest('[data-rename]')) {
      const page = syncPage();
      const name = ((root.querySelector('#pageName') || {}).value || '').trim();
      if (!page) return;
      run((async () => {
        const saved = await api('POST', `/api/surface-pages/${page.id}/rename`, { name });
        const i = pages.findIndex((p) => p.id === saved.id);
        if (i >= 0) pages[i] = saved;
        notice = `Renamed to “${saved.name}”.`;
        paint();
      })());
      return;
    }
    if (ev.target.closest('[data-copy]')) {
      const page = syncPage();
      if (!page) return;
      run((async () => {
        const copy = await api('POST', `/api/surface-pages/${page.id}/copy`, {});
        const at = pages.findIndex((p) => p.id === page.id);
        pages.splice(at + 1, 0, copy);
        pageId = copy.id;
        notice = `Copied to “${copy.name}”. The copy uses the same library buttons.`;
        paint();
      })());
      return;
    }
    const move = ev.target.closest('[data-move]');
    if (move) {
      const page = syncPage();
      if (!page) return;
      const same = pages.filter((p) => p.surface === page.surface).map((p) => p.id);
      const i = same.indexOf(page.id);
      const j = i + Number(move.dataset.move);
      if (i < 0 || j < 0 || j >= same.length) return;
      [same[i], same[j]] = [same[j], same[i]];
      run((async () => {
        const out = await api('POST', '/api/surface-pages/order', { ids: same });
        pages = (out && out.pages) || pages;
        paint();
      })());
      return;
    }
    if (ev.target.closest('[data-ask-delete]')) { confirmDelete = true; paint(); return; }
    if (ev.target.closest('[data-cancel-delete]')) { confirmDelete = false; confirmPush = false; paint(); return; }
    if (ev.target.closest('[data-push]')) {
      const page = syncPage();
      const target = selectedDevice();
      if (!page) { toast('Create a page before pushing.', true); return; }
      if (!target || target.source !== 'plugin') { toast('Select an online Path C deck. A surface type is not a connected deck.', true); return; }
      const filled = ((page.keys || []).length + (page.encoders || []).length + (page.touch || []).length);
      if (!filled) { toast('This page has no buttons.', true); return; }
      if (target.warnings && target.warnings.length && !confirmPush) {
        confirmPush = true;
        notice = target.warnings.map((w) => w.message).join(' ');
        paint();
        return;
      }
      confirmPush = false;
      run((async () => {
        const result = await api('POST', '/api/decks/deploy', { deviceId: target.id, pageId: page.id });
        const extra = result.warnings && result.warnings.length ? ` ${result.warnings[0].message}` : '';
        notice = `Pushed “${page.name}” to ${target.name}.${extra}`;
        await load();
      })());
      return;
    }
    if (ev.target.closest('[data-do-delete]')) {
      const page = syncPage();
      if (!page) return;
      run((async () => {
        await api('DELETE', `/api/surface-pages/${page.id}`);
        pages = pages.filter((p) => p.id !== page.id);
        pageId = '';
        confirmDelete = false;
      confirmPush = false;
        notice = `Deleted “${page.name}”. The buttons are still in the library.`;
        paint();
      })());
      return;
    }
    if (ev.target.closest('[data-clear]')) {
      const page = syncPage();
      if (!page || !held) return;
      const stay = held;
      const slots = dropSlot(slotsOf(page), held);
      run(saveSlots(page, slots, 'Cleared.', stay));
      return;
    }
    const hit = ev.target.closest('[data-kind]');
    if (!hit) return;
    const slot = readSlot(hit);
    const page = syncPage();
    if (!page) { notice = 'Create a page before assigning a button.'; paint(); return; }
    const plusxl = surfaceOf() && surfaceOf().id === 'plusxl';
    if (plusxl) {
      if (armed) { run(place(armed, slot, null)); return; }
      held = slot;
      slotQuery = '';
      paint();
      return;
    }
    if (armed) {
      run(place(armed, slot, null));
      return;
    }
    if (held) {
      if (sameSlot(held, slot)) { held = null; paint(); return; }
      const from = occupant(page, held);
      if (!from) { held = null; paint(); return; }
      run(place(from.buttonId, slot, held));
      return;
    }
    const filled = occupant(page, slot);
    if (filled) { held = slot; paint(); }
  });

  root.addEventListener('keydown', (ev) => {
    if (ev.key !== 'ArrowDown' && ev.key !== 'ArrowUp') return;
    const surface = surfaceOf();
    if (!surface || surface.id !== 'plusxl') return;
    const t = ev.target;
    if (t && t.matches && t.matches('input, select, textarea')) return;
    if (!t || !t.closest || !t.closest('.xl-console')) return;
    const order = [];
    for (let r = 0; r < surface.rows; r++) {
      for (let c = 0; c < surface.cols; c++) order.push({ kind: 'key', row: r, col: c });
    }
    for (const c of surface.knobCols || []) order.push({ kind: 'touch', col: c });
    for (const c of surface.knobCols || []) order.push({ kind: 'encoder', col: c });
    let i = order.findIndex((s) => sameSlot(held, s));
    const dir = ev.key === 'ArrowDown' ? 1 : -1;
    if (i < 0) i = 0;
    else i = Math.max(0, Math.min(order.length - 1, i + dir));
    held = order[i];
    ev.preventDefault();
    paint();
    const on = root.querySelector('.xl-console .on');
    if (on && on.focus) on.focus();
  });

  root.addEventListener('change', (ev) => {
    const t = ev.target;
    if (t.dataset.slotNew !== undefined) {
      if (!held || !t.value) return;
      run(assignAction(t.value));
      return;
    }
    if (t.dataset.slotGauge !== undefined || t.dataset.slotRead !== undefined) {
      const button = heldButton();
      if (!button) return;
      const display = { ...(button.display || {}) };
      if (t.dataset.slotGauge !== undefined) {
        if (t.value) display.gauge = { ...(display.gauge || {}), variable: t.value, style: (display.gauge && display.gauge.style) || 'bar' };
        else delete display.gauge;
      }
      if (t.dataset.slotRead !== undefined) {
        if (t.value) display.readout = { ...(display.readout || {}), variable: t.value };
        else delete display.readout;
      }
      run(patchButton(button, { display }, true));
      return;
    }
    if (t.dataset.slotAction !== undefined) {
      const button = heldButton();
      if (!button) return;
      const evName = button.element === 'encoder' ? 'turn' : button.element === 'touch-segment' ? 'touch' : 'press';
      const actions = JSON.parse(JSON.stringify(button.actions || {}));
      const list = (actions[evName] || []).slice();
      if (!t.value) { if (list.length) list.shift(); }
      else if (!list.length) list.push({ action: t.value });
      else list[0] = { ...list[0], action: t.value };
      actions[evName] = list;
      const patch = { actions };
      if (t.value) patch.role = roleFor(t.value);
      notice = '';
      run(patchButton(button, patch, true));
      return;
    }
    if (t.dataset.slotBgPick !== undefined || t.dataset.slotInkPick !== undefined) {
      const button = heldButton();
      if (!button) return;
      const style = { ...(button.style || {}) };
      const key = t.dataset.slotBgPick !== undefined ? 'bgcolor' : 'color';
      style[key] = t.value;
      const hex = t.parentElement && t.parentElement.querySelector('input:not([type=color])');
      if (hex) hex.value = t.value;
      run(patchButton(button, { style }, false));
    }
  });

  root.addEventListener('input', (ev) => {
    const t = ev.target;
    if (t.dataset.slotSearch !== undefined) {
      slotQuery = t.value;
      const select = t.parentElement && t.parentElement.querySelector('select');
      const button = heldButton();
      if (select) select.innerHTML = optionHtml(button ? primaryId(button) : '', slotQuery);
      return;
    }
    const naming = t.dataset.slotName !== undefined;
    const texting = t.dataset.slotText !== undefined;
    const coloring = t.dataset.slotBg !== undefined || t.dataset.slotInk !== undefined;
    if (!naming && !texting && !coloring) return;
    const button = heldButton();
    if (!button) return;
    if (naming) {
      if (!t.value.trim()) return;
      run(patchButton(button, { name: t.value }, false));
      return;
    }
    if (texting) { run(patchButton(button, { text: t.value }, false)); return; }
    const style = { ...(button.style || {}) };
    const key = t.dataset.slotBg !== undefined ? 'bgcolor' : 'color';
    if (t.value) style[key] = t.value;
    else delete style[key];
    run(patchButton(button, { style }, false));
  });

  root.addEventListener('dragstart', (ev) => {
    const libBtn = ev.target.closest('[data-lib]');
    const hit = ev.target.closest('[data-kind]');
    if (libBtn) {
      ev.dataTransfer.setData('text/plain', JSON.stringify({ from: 'library', buttonId: libBtn.dataset.lib }));
      ev.dataTransfer.effectAllowed = 'copy';
      return;
    }
    if (hit && hit.getAttribute('draggable') === 'true') {
      const page = syncPage();
      const slot = readSlot(hit);
      const filled = occupant(page, slot);
      if (!filled) return;
      ev.dataTransfer.setData('text/plain', JSON.stringify({ from: 'slot', buttonId: filled.buttonId, slot }));
      ev.dataTransfer.effectAllowed = 'move';
    }
  });

  root.addEventListener('dragover', (ev) => {
    if (ev.target.closest('[data-kind]')) ev.preventDefault();
  });

  root.addEventListener('drop', (ev) => {
    const hit = ev.target.closest('[data-kind]');
    if (!hit) return;
    ev.preventDefault();
    const payload = readDrag(ev);
    if (!payload || !payload.buttonId) return;
    const slot = readSlot(hit);
    run(place(payload.buttonId, slot, payload.from === 'slot' ? payload.slot : null));
  });

  window.addEventListener('cc:tab', (ev) => { if (ev.detail === 'pages') run(load().catch((e) => toast(e.message || 'Could not load pages'))); });
  // 0.39.1: PAGES is a SURFACES sub-tab now; public/surfaces.js says when it is shown
  window.addEventListener('cc:surfaces', (ev) => { if (ev.detail === 'pages') run(load().catch((e) => toast(e.message || 'Could not load pages'))); });
  if (window.CC.getTab && window.CC.getTab() === 'pages') run(load());
})();
