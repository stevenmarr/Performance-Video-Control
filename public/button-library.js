'use strict';
// BUTTONS. Pick a system action, then set the label, feedback, gauge, and readout.
// The saved record is still a library button. Role, element, and theme stay in Advanced.
(() => {
  const root = document.querySelector('#buttonRoot');
  if (!root || !window.CC) return;
  const { api, toast, run, esc } = window.CC;
  const ROLE_LABEL = { program: 'Program', preview: 'Preview', hot: 'Hot', shift: 'Shift', memory: 'Memory', macro: 'Macro', nav: 'Nav', tab: 'Tab', info: 'Info', toggle: 'Toggle' };
  const EFFECTS = [
    { id: 'background', label: 'Background' },
    { id: 'border', label: 'Border / tally' },
    { id: 'text', label: 'Text' },
    { id: 'icon', label: 'Icon' },
  ];
  const GAUGES = [
    { id: 'spectrum', label: 'Color spectrum' },
    { id: 'bar', label: 'Horizontal bar' },
    { id: 'vbar', label: 'Vertical bar' },
    { id: 'arc', label: 'Arc' },
  ];

  let catalog = { actions: [], operator: { systems: [], metrics: [], states: [] }, flags: ['onProgram', 'onPreview', 'transition', 'shift', 'bankOn', 'held'] };
  let buttons = [];
  let selected = '';
  let flags = {};
  let sim = {};
  let query = '';
  let confirmDelete = false;
  let advanced = false;

  const byId = (id) => buttons.find((b) => b.id === id);
  const metrics = () => (catalog.operator && catalog.operator.metrics) || [];
  const states = () => (catalog.operator && catalog.operator.states) || [];
  const metricOf = (id) => metrics().find((m) => m.id === id);

  function matches(action) {
    const q = query.trim().toLowerCase();
    if (!q) return true;
    return `${action.group || ''} ${action.label || ''} ${action.text || ''}`.toLowerCase().includes(q);
  }

  function groupedActions() {
    const groups = [];
    for (const action of catalog.actions || []) {
      if (!matches(action)) continue;
      let g = groups.find((x) => x.name === (action.group || 'System'));
      if (!g) { g = { name: action.group || 'System', items: [] }; groups.push(g); }
      if (g.items.length < 12) g.items.push(action);
    }
    return groups.slice(0, 14);
  }

  function draftFrom(action) {
    const role = action.role || 'toggle';
    const element = action.element || 'button';
    const event = action.event || 'press';
    const options = {};
    for (const field of action.options || []) if (field && field.id != null && field.value != null && field.value !== '') options[field.id] = field.value;
    const step = { action: action.id };
    if (Object.keys(options).length) step.options = options;
    return {
      name: `${action.group ? `${action.group} ` : ''}${action.label || 'Button'}`.trim().slice(0, 60),
      role,
      element,
      text: action.text || action.label || '',
      title: action.group || '',
      caption: '',
      style: {},
      target: { mode: 'follow', system: '', instance: '' },
      actions: { [event]: [step] },
      feedbacks: [],
      display: {},
    };
  }

  function primaryAction(button) {
    const actions = button && button.actions || {};
    for (const ev of ['press', 'turn', 'touch', 'hold', 'push', 'release']) {
      const row = actions[ev] && actions[ev][0];
      if (row && row.action) return { event: ev, ...row };
    }
    return null;
  }

  function actionTitle(id) {
    const hit = (catalog.actions || []).find((a) => a.id === id);
    if (!hit) return 'Custom action';
    return `${hit.group} · ${hit.label}`;
  }

  function paintList() {
    const list = root.querySelector('#blList');
    if (!list) return;
    list.innerHTML = buttons.length
      ? buttons.map((b) => {
        const hit = primaryAction(b);
        const sub = hit ? actionTitle(hit.action) : 'Monitor';
        return `<button type="button" class="deck-page${b.id === selected ? ' on' : ''}" data-pick="${esc(b.id)}"><b>${esc(b.name)}</b><small>${esc(sub)}</small></button>`;
      }).join('')
      : '<p class="note">No buttons yet. Pick an action on the right.</p>';
  }

  async function refreshPreview() {
    const box = root.querySelector('#blPreview');
    const button = byId(selected);
    if (!box || !button) return;
    const vars = {};
    const display = button.display || {};
    for (const part of [display.gauge, display.readout]) {
      if (!part || !part.variable) continue;
      const known = metricOf(part.variable);
      if (sim[part.variable] != null && sim[part.variable] !== '') vars[part.variable] = sim[part.variable];
      else if (known && known.sample != null) vars[part.variable] = known.sample;
    }
    try {
      const pic = await api('POST', '/api/buttons/preview', { button, flags, vars });
      box.innerHTML = pic.svg || '';
    } catch (e) {
      box.textContent = e.message;
    }
  }

  function metricOptions(current) {
    const rows = metrics();
    const groups = [];
    for (const m of rows) {
      let g = groups.find((x) => x.name === m.group);
      if (!g) { g = { name: m.group || 'System', items: [] }; groups.push(g); }
      g.items.push(m);
    }
    const blank = `<option value="">None</option>`;
    return blank + groups.map((g) => `<optgroup label="${esc(g.name)}">${g.items.map((m) => `<option value="${esc(m.id)}"${m.id === current ? ' selected' : ''}>${esc(m.label)}</option>`).join('')}</optgroup>`).join('');
  }

  function stateOptions() {
    const groups = [];
    for (const s of states()) {
      let g = groups.find((x) => x.name === (s.group || 'State'));
      if (!g) { g = { name: s.group || 'State', items: [] }; groups.push(g); }
      g.items.push(s);
    }
    return `<option value="">Add a state…</option>` + groups.map((g) => `<optgroup label="${esc(g.name)}">${g.items.map((s, i) => `<option value="${esc(s.id)}">${esc(s.label)}</option>`).join('')}</optgroup>`).join('');
  }

  function editorHtml(button) {
    const hit = primaryAction(button);
    const display = button.display || {};
    const gauge = display.gauge || {};
    const readout = display.readout || {};
    const knownGauge = metricOf(gauge.variable);
    const flagBtns = (catalog.flags || []).map((f) => `<button type="button" class="btn mini${flags[f] ? ' on' : ''}" data-flag="${esc(f)}">${esc(f)}</button>`).join('');
    const feedbacks = (button.feedbacks || []).map((f, i) => {
      const effect = f.effect || (f.style && f.style.border && !f.style.bgcolor ? 'border' : f.text ? 'text' : f.icon ? 'icon' : 'background');
      return `<div class="bl-fb${f.enabled === false ? ' off' : ''}" data-fb="${i}">
        <button type="button" class="btn mini" data-fb-up="${i}" aria-label="Move up">↑</button>
        <button type="button" class="btn mini" data-fb-down="${i}" aria-label="Move down">↓</button>
        <label class="chk"><input type="checkbox" data-fb-on="${i}"${f.enabled === false ? '' : ' checked'}> On</label>
        <b>${esc(f.when || f.variable || 'State')}</b>
        <select data-fb-effect="${i}" aria-label="Visual effect">${EFFECTS.map((e) => `<option value="${e.id}"${e.id === effect ? ' selected' : ''}>${e.label}</option>`).join('')}</select>
        <input data-fb-color="${i}" value="${esc((f.style && (f.style.bgcolor || f.style.border || f.style.color)) || '')}" placeholder="#ff2d2d" aria-label="Color">
        <input data-fb-text="${i}" value="${esc(f.text || '')}" placeholder="Label" aria-label="Label override">
        <button type="button" class="btn mini" data-fb-del="${i}">Remove</button>
      </div>`;
    }).join('');
    const options = hit && hit.options ? Object.entries(hit.options).map(([k, v]) => `<label>${esc(k)}<input data-opt="${esc(k)}" value="${esc(v)}"></label>`).join('') : '';
    const simVar = (gauge.variable || readout.variable || '');
    const simVal = simVar && sim[simVar] != null ? sim[simVar] : '';
    return `<div class="bl-head">
        <h2>${esc(button.name)}</h2>
        <span class="spacer"></span>
        <button type="button" class="btn mini" id="blDup">Duplicate</button>
        <button type="button" class="btn mini danger" id="blDel">Delete</button>
      </div>
      <p class="note" id="blAsk" ${confirmDelete ? '' : 'hidden'}>Delete ${esc(button.name)}? Slots that used it become empty. <button type="button" class="btn mini danger" id="blDelYes">Delete</button> <button type="button" class="btn mini" id="blDelNo">Cancel</button></p>
      <div class="bl-preview-row">
        <div id="blPreview" class="bl-preview" aria-label="Live preview"></div>
        <div>
          <p class="note small">Preview. Toggle a state or move the sample to see the feedback, gauge, and readout.</p>
          <div class="deck-pick">${flagBtns}</div>
          ${simVar ? `<label class="bl-sim">Sample ${esc((metricOf(simVar) && metricOf(simVar).label) || simVar)}<input id="blSim" type="number" step="any" value="${esc(simVal)}" data-sim="${esc(simVar)}"></label>` : ''}
        </div>
      </div>
      <div class="bl-fields">
        <label>Name<input data-field="name" value="${esc(button.name)}"></label>
        <label>Label<input data-field="text" value="${esc(button.text || '')}"></label>
        <label>Title<input data-field="title" value="${esc(button.title || '')}"></label>
        <label>Background<input data-style="bgcolor" value="${esc((button.style && button.style.bgcolor) || '')}" placeholder="From the job"></label>
        <label>Text color<input data-style="color" value="${esc((button.style && button.style.color) || '')}" placeholder="From the job"></label>
      </div>
      <h3>Action</h3>
      <p class="note small">${hit ? esc(actionTitle(hit.action)) : 'No press. This button only shows a gauge or a number.'}</p>
      ${options ? `<div class="bl-fields">${options}</div>` : ''}
      <button type="button" class="btn mini" id="blClearAct">Monitor only</button>
      <h3>Feedback</h3>
      <div class="bl-fields"><label>State<select id="blAddState" aria-label="Feedback state">${stateOptions()}</select></label></div>
      ${feedbacks || '<p class="note small">No feedback yet. The key stays on its resting color.</p>'}
      <h3>Display / Readout</h3>
      <div class="bl-fields">
        <label>Gauge<select data-gauge="variable">${metricOptions(gauge.variable || '')}</select></label>
        <label>Gauge style<select data-gauge="style">${GAUGES.map((g) => `<option value="${g.id}"${(gauge.style || (knownGauge && knownGauge.style) || 'bar') === g.id ? ' selected' : ''}>${g.label}</option>`).join('')}</select></label>
        <label>Min<input data-gauge="min" value="${esc(gauge.min != null ? gauge.min : '')}" placeholder="${esc(knownGauge && knownGauge.min != null ? knownGauge.min : 'auto')}"></label>
        <label>Max<input data-gauge="max" value="${esc(gauge.max != null ? gauge.max : '')}" placeholder="${esc(knownGauge && knownGauge.max != null ? knownGauge.max : 'auto')}"></label>
        <label>Readout<select data-read="variable">${metricOptions(readout.variable || '')}</select></label>
        <label>Prefix<input data-read="prefix" value="${esc(readout.prefix || '')}" placeholder=""></label>
        <label>Suffix<input data-read="suffix" value="${esc(readout.suffix || '')}" placeholder="K, dB"></label>
        <label>Decimals<input data-read="decimals" type="number" min="0" max="4" value="${esc(readout.decimals != null ? readout.decimals : '')}"></label>
      </div>
      <p class="note"><button type="button" class="btn mini" id="blAdvanced">${advanced ? 'Hide advanced' : 'Advanced'}</button></p>
      ${advanced ? advancedHtml(button) : ''}`;
  }

  function advancedHtml(button) {
    const roles = Object.keys(ROLE_LABEL).map((r) => `<option value="${esc(r)}"${r === button.role ? ' selected' : ''}>${esc(ROLE_LABEL[r])}</option>`).join('');
    const elements = ['button', 'encoder', 'touch-segment'].map((el) => `<option value="${el}"${button.element === el ? ' selected' : ''}>${el === 'button' ? 'Key' : el === 'encoder' ? 'Encoder' : 'Touch segment'}</option>`).join('');
    return `<div class="bl-fields bl-advanced">
      <label>Element<select data-field="element">${elements}</select></label>
      <label>Role<select data-field="role">${roles}</select></label>
      <label>Look<select data-field="theme"><option value="dark"${button.theme !== 'light' ? ' selected' : ''}>Dark (mission-critical)</option><option value="light"${button.theme === 'light' ? ' selected' : ''}>Light</option></select></label>
      <label>Caption<input data-field="caption" value="${esc(button.caption || '')}"></label>
      <p class="note small">Stored id: ${esc((primaryAction(button) && primaryAction(button).action) || 'none')}</p>
    </div>
    <p class="note small">Advanced is the stored role, element, and action id. The main list is the system action.</p>`;
  }

  function pickerHtml() {
    const groups = groupedActions();
    const body = groups.map((g) => `<section class="op-group"><h4>${esc(g.name)}</h4>${g.items.map((a) => `<button type="button" class="op-action" data-act="${esc(a.id)}"><b>${esc(a.label)}</b></button>`).join('')}</section>`).join('');
    return `<aside class="op-picker" aria-label="System actions">
      <h3>From a system</h3>
      <input id="blSearch" type="search" placeholder="Search actions, for example cut or iris" value="${esc(query)}" aria-label="Search actions">
      <div class="op-actions">${body || '<p class="note small">No matching action.</p>'}</div>
      <button type="button" class="btn mini" data-monitor="1">Monitor only</button>
    </aside>`;
  }

  function paint() {
    const button = byId(selected);
    const editor = button ? editorHtml(button) : '<p class="note">Pick an action to make a button. A monitor has no press. It only shows a gauge or a number.</p>';
    root.innerHTML = `<div class="btn-editor op-desk">
      <div class="deck-list">
        <div id="blList" class="deck-pages"></div>
      </div>
      <div class="deck-stage">${editor}</div>
      ${pickerHtml()}
    </div>`;
    paintList();
    refreshPreview();
  }

  async function create(body) {
    const made = await api('POST', '/api/buttons', body);
    buttons = buttons.concat(made);
    selected = made.id;
    confirmDelete = false;
    paint();
    toast(`${made.name} saved`);
  }

  async function save(patch, repaint) {
    const button = byId(selected);
    if (!button) return;
    const next = { ...button, ...patch };
    const saved = await api('PUT', `/api/buttons/${button.id}`, next);
    buttons = buttons.map((b) => (b.id === saved.id ? saved : b));
    if (repaint) paint();
    else { paintList(); refreshPreview(); }
  }

  function moveFeedback(index, dir) {
    const button = byId(selected);
    const list = (button.feedbacks || []).slice();
    const j = index + dir;
    if (j < 0 || j >= list.length) return null;
    const [row] = list.splice(index, 1);
    list.splice(j, 0, row);
    return list;
  }

  root.addEventListener('click', (ev) => {
    const pick = ev.target.closest('[data-pick]');
    if (pick) { selected = pick.dataset.pick; confirmDelete = false; paint(); return; }
    const act = ev.target.closest('[data-act]');
    if (act) {
      const action = (catalog.actions || []).find((a) => a.id === act.dataset.act);
      if (action) run(create(draftFrom(action)));
      return;
    }
    if (ev.target.closest('[data-monitor]')) {
      run(create({ name: 'Monitor', role: 'info', element: 'button', text: 'MON', title: '', actions: {}, feedbacks: [], display: {} }));
      return;
    }
    const flag = ev.target.closest('[data-flag]');
    if (flag) { flags = { ...flags, [flag.dataset.flag]: !flags[flag.dataset.flag] }; flag.classList.toggle('on', !!flags[flag.dataset.flag]); refreshPreview(); return; }
    if (ev.target.id === 'blAdvanced') { advanced = !advanced; paint(); return; }
    if (ev.target.id === 'blDup') {
      run(api('POST', `/api/buttons/${selected}/duplicate`).then((copy) => { buttons = buttons.concat(copy); selected = copy.id; paint(); toast(`${copy.name} saved`); }));
      return;
    }
    if (ev.target.id === 'blDel') { confirmDelete = true; paint(); return; }
    if (ev.target.id === 'blDelNo') { confirmDelete = false; paint(); return; }
    if (ev.target.id === 'blDelYes') {
      const id = selected;
      run(api('DELETE', `/api/buttons/${id}`).then(() => {
        buttons = buttons.filter((b) => b.id !== id);
        selected = buttons[0] ? buttons[0].id : '';
        confirmDelete = false;
        paint();
        toast('Deleted');
      }));
      return;
    }
    if (ev.target.id === 'blClearAct') { run(save({ actions: {} }, true)); return; }
    const up = ev.target.closest('[data-fb-up]');
    if (up) { const list = moveFeedback(Number(up.dataset.fbUp), -1); if (list) run(save({ feedbacks: list }, true)); return; }
    const down = ev.target.closest('[data-fb-down]');
    if (down) { const list = moveFeedback(Number(down.dataset.fbDown), 1); if (list) run(save({ feedbacks: list }, true)); return; }
    const fbDel = ev.target.closest('[data-fb-del]');
    if (fbDel) {
      const button = byId(selected);
      const index = Number(fbDel.dataset.fbDel);
      run(save({ feedbacks: (button.feedbacks || []).filter((_, i) => i !== index) }, true));
    }
  });

  root.addEventListener('change', (ev) => {
    const t = ev.target;
    const button = byId(selected);
    if (!button) return;
    if (t.id === 'blSearch') { query = t.value; paint(); return; }
    if (t.id === 'blAddState') {
      const state = states().find((s) => s.id === t.value);
      if (!state) return;
      const row = { when: state.when || '', effect: state.effect || 'background', style: { ...(state.style || {}) } };
      if (state.variable) row.variable = state.variable;
      if (state.op) row.op = state.op;
      if (state.value != null) row.value = state.value;
      if (state.text) row.text = state.text;
      if (state.icon) row.icon = state.icon;
      run(save({ feedbacks: (button.feedbacks || []).concat([row]) }, true));
      return;
    }
    if (t.dataset.field) {
      run(save({ [t.dataset.field]: t.value }, t.dataset.field === 'role' || t.dataset.field === 'element'));
      return;
    }
    if (t.dataset.style) {
      const style = { ...(button.style || {}) };
      if (!t.value) delete style[t.dataset.style];
      else style[t.dataset.style] = t.value;
      run(save({ style }, false));
      return;
    }
    if (t.dataset.fbOn != null) {
      const index = Number(t.dataset.fbOn);
      const feedbacks = (button.feedbacks || []).map((f, i) => (i === index ? { ...f, style: { ...(f.style || {}) }, enabled: t.checked } : f));
      if (feedbacks[index] && t.checked) delete feedbacks[index].enabled;
      run(save({ feedbacks }, true));
      return;
    }
    if (t.dataset.fbEffect != null) {
      const index = Number(t.dataset.fbEffect);
      const feedbacks = (button.feedbacks || []).map((f, i) => (i === index ? { ...f, effect: t.value, style: { ...(f.style || {}) } } : f));
      run(save({ feedbacks }, false));
      return;
    }
    if (t.dataset.gauge) {
      const gauge = { ...((button.display && button.display.gauge) || {}) };
      if (t.dataset.gauge === 'variable') { if (t.value) gauge.variable = t.value; else { run(save({ display: { ...(button.display || {}), gauge: undefined } }, true)); return; } }
      else if (t.dataset.gauge === 'style') gauge.style = t.value;
      else if (!t.value) delete gauge[t.dataset.gauge];
      else gauge[t.dataset.gauge] = Number(t.value);
      const known = metricOf(gauge.variable);
      if (known && !gauge.style) gauge.style = known.style;
      run(save({ display: { ...(button.display || {}), gauge } }, true));
      return;
    }
    if (t.dataset.read) {
      const readout = { ...((button.display && button.display.readout) || {}) };
      if (t.dataset.read === 'variable') {
        if (!t.value) { run(save({ display: { ...(button.display || {}), readout: undefined } }, true)); return; }
        readout.variable = t.value;
        const known = metricOf(t.value);
        if (known) {
          if (readout.suffix == null) readout.suffix = known.suffix || '';
          if (readout.decimals == null) readout.decimals = known.decimals;
        }
      } else if (t.dataset.read === 'decimals') readout.decimals = t.value === '' ? 0 : Number(t.value);
      else readout[t.dataset.read] = t.value;
      run(save({ display: { ...(button.display || {}), readout } }, true));
      return;
    }
    if (t.dataset.opt && primaryAction(button)) {
      const hit = primaryAction(button);
      const actions = JSON.parse(JSON.stringify(button.actions || {}));
      const row = actions[hit.event][0];
      row.options = { ...(row.options || {}), [t.dataset.opt]: t.value };
      run(save({ actions }, false));
    }
  });

  root.addEventListener('input', (ev) => {
    const t = ev.target;
    if (t.id === 'blSearch') { query = t.value; const box = root.querySelector('.op-actions'); if (box) box.innerHTML = groupedActions().map((g) => `<section class="op-group"><h4>${esc(g.name)}</h4>${g.items.map((a) => `<button type="button" class="op-action" data-act="${esc(a.id)}"><b>${esc(a.label)}</b></button>`).join('')}</section>`).join('') || '<p class="note small">No matching action.</p>'; return; }
    const button = byId(selected);
    if (!button) return;
    if (t.dataset.sim) { sim = { ...sim, [t.dataset.sim]: t.value }; refreshPreview(); return; }
    if (t.dataset.field === 'text' || t.dataset.field === 'title' || t.dataset.field === 'caption' || t.dataset.field === 'name') {
      if (t.dataset.field === 'name' && !t.value.trim()) return;
      run(save({ [t.dataset.field]: t.value }));
      return;
    }
    if (t.dataset.fbColor != null || t.dataset.fbText != null) {
      const index = Number(t.dataset.fbColor != null ? t.dataset.fbColor : t.dataset.fbText);
      const feedbacks = (button.feedbacks || []).map((f, i) => (i === index ? { ...f, style: { ...(f.style || {}) } } : f));
      const row = feedbacks[index];
      if (!row) return;
      if (t.dataset.fbText != null) { if (t.value) row.text = t.value; else delete row.text; }
      if (t.dataset.fbColor != null) {
        const effect = row.effect || 'background';
        if (!t.value) { delete row.style.bgcolor; delete row.style.border; delete row.style.color; }
        else if (effect === 'border') row.style.border = t.value;
        else if (effect === 'text') row.style.color = t.value;
        else row.style.bgcolor = t.value;
      }
      run(save({ feedbacks }));
    }
  });

  async function load() {
    const [lib, cat] = await Promise.all([api('GET', '/api/buttons'), api('GET', '/api/buttons/catalog')]);
    catalog = cat;
    buttons = lib.buttons || [];
    if (!selected || !byId(selected)) selected = buttons[0] ? buttons[0].id : '';
    paint();
  }

  window.addEventListener('cc:tab', (ev) => { if (ev.detail === 'buttons') run(load()); });
  window.addEventListener('cc:surfaces', (ev) => { if (ev.detail === 'buttons') run(load()); });
  if (window.CC.getTab && window.CC.getTab() === 'buttons') run(load());
})();
