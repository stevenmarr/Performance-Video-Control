'use strict';
// BUTTONS, inside SURFACES. A button is a label, a color, and an action.
// Role and element stay on the saved record so older pages still load.
// The operator never picks a button class.
(() => {
  const root = document.querySelector('#buttonRoot');
  if (!root || !window.CC) return;
  const { api, toast, run, esc } = window.CC;
  const CONTROL_LABEL = { button: 'Key', encoder: 'Dial', 'touch-segment': 'Touch strip' };
  const EVENT_LABEL = { press: 'Press', release: 'Release', hold: 'Hold', turn: 'Turn', push: 'Push', touch: 'Touch' };
  const FLAG_LABEL = { onProgram: 'On air', onPreview: 'Preview', transition: 'Transition', shift: 'Shift', bankOn: 'Bank', held: 'Held' };
  const SEED = {
    program: [{ when: 'onProgram', style: { bgcolor: '#ff2d2d', color: '#ffffff' } }],
    preview: [{ when: 'onPreview', style: { bgcolor: '#3DDC84', color: '#06210f' } }],
    hot: [{ when: 'transition', style: { bgcolor: '#ff6b6b' } }],
    shift: [{ when: 'shift', style: { bgcolor: '#E0B030', color: '#1a1404' } }],
  };
  const TEMPLATES = [
    { name: 'Program', role: 'program', text: '$(atem:name)', label: 'Program source' },
    { name: 'Preview', role: 'preview', text: '$(atem:name)', label: 'Preview source' },
    { name: 'CUT', role: 'hot', text: 'CUT', label: 'Cut', actions: { press: [{ action: 'atem.cut' }] } },
    { name: 'TRANS', role: 'hot', text: 'TRANS', label: 'Auto', actions: { press: [{ action: 'atem.auto' }] } },
    { name: 'Shift', role: 'shift', text: 'SHIFT', label: 'Shift' },
    { name: 'Memory', role: 'memory', text: 'MEM', label: 'Memory' },
    { name: 'Macro', role: 'macro', text: 'MACRO', label: 'Macro' },
  ];
  const FIRST = ['Macros', 'Blackmagic ATEM', 'Analog Way Aquilon RS6', 'Barco Event Master', 'PixelHue', 'Panasonic PTZ', 'Blackmagic Videohub', 'Pixera', 'Millumin', 'Page'];

  let catalog = { actions: [], roles: ['program', 'preview', 'hot', 'shift', 'memory', 'macro', 'nav', 'tab', 'info', 'toggle'], elements: ['button', 'encoder', 'touch-segment'], events: { button: ['press', 'release', 'hold'], encoder: ['turn', 'push'], 'touch-segment': ['touch'] }, flags: ['onProgram', 'onPreview', 'transition', 'shift', 'bankOn', 'held'] };
  let buttons = [];
  let selected = '';
  let flags = {};
  let confirmDelete = false;
  let actionQuery = '';

  const same = (a, b) => JSON.stringify(a || []) === JSON.stringify(b || []);
  const byId = (id) => buttons.find((b) => b.id === id);
  const eventsOf = (element) => (catalog.events && catalog.events[element]) || [];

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

  function primaryEvent(button) {
    if (button.element === 'encoder') return 'turn';
    if (button.element === 'touch-segment') return 'touch';
    return 'press';
  }

  function primaryActionId(button) {
    const list = (button.actions && button.actions[primaryEvent(button)]) || [];
    return (list[0] && list[0].action) || '';
  }

  function roleFor(id, fallback) {
    const a = String(id || '');
    if (a === 'atem.cut' || a === 'atem.auto') return 'hot';
    if (a === 'atem.shift' || a.endsWith('.shift')) return 'shift';
    if (a.startsWith('nav.')) return 'nav';
    if (/macro/i.test(a)) return 'macro';
    if (/memory|preset|recall/i.test(a)) return 'memory';
    if (/preview|pvw/i.test(a)) return 'preview';
    if (/program|pgm/i.test(a)) return 'program';
    return fallback && catalog.roles.includes(fallback) ? fallback : 'toggle';
  }

  function summary(button) {
    const id = primaryActionId(button);
    const action = catalog.actions.find((a) => a.id === id);
    if (action) return plainAction(action);
    return CONTROL_LABEL[button.element] || 'Key';
  }

  function draftFrom(template) {
    const role = template.role;
    return {
      name: template.label || template.name,
      role,
      element: 'button',
      text: template.text || '',
      title: '',
      caption: '',
      style: {},
      target: { mode: 'follow', system: '', instance: '' },
      actions: template.actions || {},
      feedbacks: (SEED[role] || []).map((f) => ({ when: f.when, style: { ...f.style } })),
      template: template.name.toLowerCase(),
    };
  }

  function optionHtml(selectedId, query) {
    const q = String(query || '').trim().toLowerCase();
    const groups = new Map();
    for (const action of catalog.actions) {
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
    const empty = `<option value=""${!selectedId ? ' selected' : ''}>Nothing yet</option>`;
    return empty + names.map((name) => `<optgroup label="${esc(name)}">${groups.get(name).map((a) => `<option value="${esc(a.id)}"${a.id === selectedId ? ' selected' : ''} title="${esc(a.id)}">${esc(plainAction(a))}</option>`).join('')}</optgroup>`).join('');
  }

  function paintList() {
    const list = root.querySelector('#blList');
    if (!list) return;
    if (!buttons.length) {
      list.innerHTML = '<p class="note">No buttons yet. Start with Program source or Cut.</p>';
      return;
    }
    const groups = new Map();
    for (const button of buttons) {
      const id = primaryActionId(button);
      const action = catalog.actions.find((a) => a.id === id);
      const name = action ? groupOf(action) : 'No action yet';
      if (!groups.has(name)) groups.set(name, []);
      groups.get(name).push(button);
    }
    const names = [...groups.keys()].sort((a, b) => {
      const ia = FIRST.indexOf(a);
      const ib = FIRST.indexOf(b);
      if (ia < 0 && ib < 0) return a.localeCompare(b);
      if (ia < 0) return 1;
      if (ib < 0) return -1;
      return ia - ib;
    });
    list.innerHTML = names.map((name) => `<div class="bl-group"><div class="section-title">${esc(name)}</div>${groups.get(name).map((b) => `<button type="button" class="deck-page${b.id === selected ? ' on' : ''}" data-pick="${esc(b.id)}"><b>${esc(b.name)}</b><small>${esc(summary(b))}</small></button>`).join('')}</div>`).join('');
  }

  function actionBound(id) {
    const hit = catalog.actions.find((a) => a.id === id);
    return hit ? hit.bound : false;
  }

  async function refreshPreview() {
    const box = root.querySelector('#blPreview');
    const button = byId(selected);
    if (!box || !button) return;
    try {
      const pic = await api('POST', '/api/buttons/preview', { button, flags });
      box.innerHTML = pic.svg || '';
    } catch (e) {
      box.textContent = e.message;
    }
  }

  function paint() {
    const button = byId(selected);
    const starters = TEMPLATES.map((t) => `<button type="button" class="btn mini" data-new="${esc(t.name)}">${esc(t.label)}</button>`).join('');
    const editor = button ? editorHtml(button) : '<p class="note">Select a button, or start a new one. Put it on a key from Page.</p>';
    root.innerHTML = `<div class="btn-editor">
      <aside class="btn-rail">
        <div class="section-title">Start from</div>
        <div class="btn-starters">${starters}</div>
        <div id="blList" class="deck-pages"></div>
      </aside>
      <div class="deck-stage">${editor}</div>
    </div>`;
    paintList();
    refreshPreview();
  }

  function editorHtml(button) {
    const controls = (catalog.elements || []).map((el) => `<option value="${esc(el)}"${el === button.element ? ' selected' : ''}>${esc(CONTROL_LABEL[el] || el)}</option>`).join('');
    const style = button.style || {};
    const barMode = style.bar === null ? 'none' : (typeof style.bar === 'string' && style.bar ? 'custom' : 'job');
    const target = button.target || { mode: 'follow' };
    const actionId = primaryActionId(button);
    const flagBtns = (catalog.flags || []).map((f) => `<button type="button" class="btn mini${flags[f] ? ' on' : ''}" data-flag="${esc(f)}">${esc(FLAG_LABEL[f] || f)}</button>`).join('');
    const events = eventsOf(button.element).map((ev) => eventHtml(button, ev)).join('');
    const feedbacks = (button.feedbacks || []).map((f, i) => feedbackRow(f, i)).join('');
    const unbound = [];
    for (const ev of eventsOf(button.element)) {
      for (const action of (button.actions && button.actions[ev]) || []) {
        if (action.action && !actionBound(action.action)) unbound.push(action.action);
      }
    }
    const bg = /^#[0-9a-fA-F]{6}$/.test(style.bgcolor || '') ? style.bgcolor : '#22262c';
    const ink = /^#[0-9a-fA-F]{6}$/.test(style.color || '') ? style.color : '#f4f7fb';
    return `<div class="bl-head">
        <h2>${esc(button.name)}</h2>
        <span class="spacer"></span>
        <button type="button" class="btn mini" id="blDup">Duplicate</button>
        <button type="button" class="btn mini danger" id="blDel">Delete</button>
      </div>
      <p class="note" id="blAsk" ${confirmDelete ? '' : 'hidden'}>Delete ${esc(button.name)}? Keys that used it become empty. <button type="button" class="btn mini danger" id="blDelYes">Delete</button> <button type="button" class="btn mini" id="blDelNo">Cancel</button></p>
      <div class="bl-work">
        <div>
          <div id="blPreview" class="bl-preview" aria-label="Button preview"></div>
          <p class="note small">This is how the key looks.</p>
        </div>
        <div class="bl-essentials">
          <label>Label<input data-field="name" value="${esc(button.name)}" autocomplete="off"></label>
          <label>Text on the key<input data-field="text" value="${esc(button.text || '')}" placeholder="CUT" autocomplete="off"></label>
          <label>Where it sits<select data-field="element">${controls}</select></label>
          <label>Key color<span class="color-line"><input type="color" data-style="bgcolor" value="${esc(bg)}" aria-label="Key color"><input data-style="bgcolor" value="${esc(style.bgcolor || '')}" placeholder="Job color" aria-label="Key color hex"></span></label>
          <label>Text color<span class="color-line"><input type="color" data-style="color" value="${esc(ink)}" aria-label="Text color"><input data-style="color" value="${esc(style.color || '')}" placeholder="Job color" aria-label="Text color hex"></span></label>
          <label class="bl-action">What it does
            <input data-action-search value="${esc(actionQuery)}" placeholder="Search cut, iris, macro, route…" autocomplete="off">
            <select data-primary aria-label="What it does">${optionHtml(actionId, actionQuery)}</select>
          </label>
          <div class="bl-target">
            <span>Which system</span>
            <div class="deck-pick">
              <button type="button" class="btn mini${target.mode !== 'fixed' ? ' on' : ''}" data-target="follow">Whichever is open</button>
              <button type="button" class="btn mini${target.mode === 'fixed' ? ' on' : ''}" data-target="fixed">A specific one</button>
            </div>
          </div>
          ${target.mode === 'fixed' ? `<label>System<input data-target-system value="${esc(target.system || '')}" placeholder="atem" autocomplete="off"></label><label>Which one<input data-target-instance value="${esc(target.instance || '')}" placeholder="atem-1" autocomplete="off"></label>` : ''}
        </div>
      </div>
      <details class="bl-more">
        <summary>More</summary>
        <div class="bl-fields">
          <label>Appearance<select data-field="theme"><option value="dark"${button.theme !== 'light' ? ' selected' : ''}>Dark</option><option value="light"${button.theme === 'light' ? ' selected' : ''}>Light</option></select></label>
          <label>Title<input data-field="title" value="${esc(button.title || '')}" autocomplete="off"></label>
          <label>Caption<input data-field="caption" value="${esc(button.caption || '')}" autocomplete="off"></label>
          <label>Top bar<select data-bar="${esc(barMode)}">
            <option value="job"${barMode === 'job' ? ' selected' : ''}>Match the job</option>
            <option value="none"${barMode === 'none' ? ' selected' : ''}>No bar</option>
            <option value="custom"${barMode === 'custom' ? ' selected' : ''}>Custom</option>
          </select></label>
          <label>Bar color<input data-style="bar" value="${esc(barMode === 'custom' ? style.bar : '')}" placeholder="#E0B030" ${barMode === 'custom' ? '' : 'disabled'}></label>
          <label>Border<input data-style="border" value="${esc(style.border || '')}" placeholder="None"></label>
        </div>
        <p class="note small">Preview as if</p>
        <div class="deck-pick">${flagBtns}</div>
        <p class="note small">Sample text such as $(atem:name) reads as Constellation. These preview states are not saved.</p>
        ${unbound.length ? `<p class="note">Stored, and not sent yet: ${esc([...new Set(unbound)].join(', '))}.</p>` : ''}
        <h3>Also on press, hold, or turn</h3>
        ${events}
        <h3>When the look should change</h3>
        <button type="button" class="btn mini" id="blAddFb">Add a condition</button>
        ${feedbacks}
        <p class="note small">A hold does not also fire the short press.</p>
      </details>`;
  }

  function feedbackRow(f, i) {
    const known = catalog.flags || [];
    const extra = f.when && !known.includes(f.when) ? `<option value="${esc(f.when)}" selected>${esc(f.when)}</option>` : '';
    const opts = [`<option value=""${!f.when ? ' selected' : ''}>Choose</option>`].concat(known.map((flag) => `<option value="${esc(flag)}"${f.when === flag ? ' selected' : ''}>${esc(FLAG_LABEL[flag] || flag)}</option>`)).join('') + extra;
    return `<div class="bl-row" data-fb="${i}"><select data-fb-when="${i}" aria-label="When">${opts}</select><input data-fb-bg="${i}" value="${esc((f.style && f.style.bgcolor) || '')}" placeholder="Key color" aria-label="Key color"><input data-fb-ink="${i}" value="${esc((f.style && f.style.color) || '')}" placeholder="Text color" aria-label="Text color"><button type="button" class="btn mini" data-fb-del="${i}">Remove</button></div>`;
  }

  function eventHtml(button, ev) {
    const list = (button.actions && button.actions[ev]) || [];
    const rows = list.map((action, i) => `<div class="bl-row" data-act="${esc(ev)}:${i}">
      <select data-act-id="${esc(ev)}:${i}" aria-label="Action">${optionHtml(action.action, '')}</select>
      <select data-act-inst="${esc(ev)}:${i}" aria-label="Which system">
        <option value=""${!action.instance ? ' selected' : ''}>This button's system</option>
        <option value="$(target)"${action.instance === '$(target)' ? ' selected' : ''}>Whichever is open</option>
        <option value="fixed"${action.instance && action.instance !== '$(target)' ? ' selected' : ''}>A specific one</option>
      </select>
      ${action.instance && action.instance !== '$(target)' ? `<input data-act-fixed="${esc(ev)}:${i}" value="${esc(action.instance)}" placeholder="atem-1" aria-label="Which one">` : ''}
      <button type="button" class="btn mini" data-act-del="${esc(ev)}:${i}">Remove</button>
    </div>`).join('');
    const hold = ev === 'hold' ? '<p class="note small">Hold does not also fire Press.</p>' : '';
    return `<section><h4>${esc(EVENT_LABEL[ev] || ev)}</h4>${rows}<button type="button" class="btn mini" data-act-add="${esc(ev)}">Add</button>${hold}</section>`;
  }

  async function create(template) {
    const body = draftFrom(template);
    const made = await api('POST', '/api/buttons', body);
    buttons = buttons.concat(made);
    selected = made.id;
    confirmDelete = false;
    actionQuery = '';
    paint();
    toast(`${made.name} saved`);
  }

  async function save(patch, repaint) {
    const button = byId(selected);
    if (!button) return;
    const next = { ...button, ...patch };
    if (patch.role && patch.role !== button.role && same(button.feedbacks, SEED[button.role] || [])) {
      next.feedbacks = (SEED[patch.role] || []).map((f) => ({ when: f.when, style: { ...f.style } }));
    }
    if (patch.element && patch.element !== button.element) {
      const allow = new Set(eventsOf(patch.element));
      const actions = {};
      for (const ev of Object.keys(button.actions || {})) if (allow.has(ev)) actions[ev] = button.actions[ev];
      next.actions = actions;
    }
    const saved = await api('PUT', `/api/buttons/${button.id}`, next);
    buttons = buttons.map((b) => (b.id === saved.id ? saved : b));
    if (repaint) paint();
    else { paintList(); refreshPreview(); }
  }

  function applyPrimary(button, actionId) {
    const evName = primaryEvent(button);
    const actions = JSON.parse(JSON.stringify(button.actions || {}));
    const list = (actions[evName] || []).slice();
    if (!actionId) {
      if (list.length) list.shift();
      actions[evName] = list;
      return save({ actions }, true);
    }
    if (!list.length) list.push({ action: actionId });
    else list[0] = { ...list[0], action: actionId };
    actions[evName] = list;
    const patch = { actions };
    const nextRole = roleFor(actionId, button.role);
    if (nextRole !== button.role && same(button.feedbacks, SEED[button.role] || [])) {
      patch.role = nextRole;
      patch.feedbacks = (SEED[nextRole] || []).map((f) => ({ when: f.when, style: { ...f.style } }));
    }
    return save(patch, true);
  }

  root.addEventListener('click', (ev) => {
    const pick = ev.target.closest('[data-pick]');
    if (pick) { selected = pick.dataset.pick; confirmDelete = false; actionQuery = ''; paint(); return; }
    const neu = ev.target.closest('[data-new]');
    if (neu) {
      const template = TEMPLATES.find((t) => t.name === neu.dataset.new);
      if (template) run(create(template));
      return;
    }
    const flag = ev.target.closest('[data-flag]');
    if (flag) { flags = { ...flags, [flag.dataset.flag]: !flags[flag.dataset.flag] }; flag.classList.toggle('on', !!flags[flag.dataset.flag]); refreshPreview(); return; }
    if (ev.target.id === 'blDup') {
      run(api('POST', `/api/buttons/${selected}/duplicate`).then((copy) => { buttons = buttons.concat(copy); selected = copy.id; actionQuery = ''; paint(); toast(`${copy.name} saved`); }));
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
    const target = ev.target.closest('[data-target]');
    if (target) {
      const button = byId(selected);
      if (!button) return;
      const mode = target.dataset.target;
      run(save({ target: { mode, system: mode === 'fixed' ? (button.target && button.target.system) || '' : '', instance: mode === 'fixed' ? (button.target && button.target.instance) || '' : '' } }, true));
      return;
    }
    const add = ev.target.closest('[data-act-add]');
    if (add) {
      const button = byId(selected);
      const evName = add.dataset.actAdd;
      const actions = { ...(button.actions || {}) };
      const list = (actions[evName] || []).slice();
      list.push({ action: (catalog.actions[0] && catalog.actions[0].id) || 'atem.cut' });
      actions[evName] = list;
      run(save({ actions }, true));
      return;
    }
    const del = ev.target.closest('[data-act-del]');
    if (del) {
      const [evName, index] = del.dataset.actDel.split(':');
      const button = byId(selected);
      const actions = { ...(button.actions || {}) };
      actions[evName] = (actions[evName] || []).filter((_, i) => i !== Number(index));
      run(save({ actions }, true));
      return;
    }
    if (ev.target.id === 'blAddFb') {
      const button = byId(selected);
      run(save({ feedbacks: (button.feedbacks || []).concat([{ when: '', style: {} }]) }, true));
      return;
    }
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
    if (t.dataset.primary !== undefined) { run(applyPrimary(button, t.value)); return; }
    if (t.dataset.field) {
      run(save({ [t.dataset.field]: t.value }, t.dataset.field === 'element'));
      return;
    }
    if (t.dataset.style) {
      const style = { ...(button.style || {}) };
      const key = t.dataset.style;
      if (!t.value) delete style[key];
      else style[key] = t.value;
      if (t.type === 'color' && t.parentElement) {
        const hex = t.parentElement.querySelector('input:not([type=color])');
        if (hex) hex.value = t.value;
      }
      run(save({ style }, false));
      return;
    }
    if (t.dataset.bar !== undefined && t.tagName === 'SELECT') {
      const style = { ...(button.style || {}) };
      if (t.value === 'job') delete style.bar;
      else if (t.value === 'none') style.bar = null;
      else style.bar = typeof style.bar === 'string' && style.bar ? style.bar : '#E0B030';
      run(save({ style }, true));
      return;
    }
    if (t.dataset.targetSystem !== undefined || t.dataset.targetInstance !== undefined) {
      const cur = button.target || { mode: 'fixed', system: '', instance: '' };
      run(save({ target: { mode: 'fixed', system: t.dataset.targetSystem !== undefined ? t.value : cur.system, instance: t.dataset.targetInstance !== undefined ? t.value : cur.instance } }, false));
      return;
    }
    if (t.dataset.fbWhen !== undefined) {
      const index = Number(t.dataset.fbWhen);
      const feedbacks = (button.feedbacks || []).map((f, i) => (i === index ? { when: t.value, style: { ...(f.style || {}) } } : f));
      run(save({ feedbacks }, false));
      return;
    }
    const act = t.dataset.actId || t.dataset.actInst;
    if (act) {
      const [evName, index] = act.split(':');
      const actions = JSON.parse(JSON.stringify(button.actions || {}));
      const row = actions[evName][Number(index)];
      if (t.dataset.actId) row.action = t.value;
      if (t.dataset.actInst) {
        if (t.value === 'fixed') row.instance = row.instance && row.instance !== '$(target)' ? row.instance : 'atem-1';
        else if (t.value) row.instance = t.value;
        else delete row.instance;
      }
      run(save({ actions }, !!t.dataset.actInst));
    }
  });

  root.addEventListener('input', (ev) => {
    const t = ev.target;
    if (t.dataset.actionSearch !== undefined) {
      actionQuery = t.value;
      const select = t.parentElement && t.parentElement.querySelector('[data-primary]');
      const button = byId(selected);
      if (select && button) select.innerHTML = optionHtml(primaryActionId(button), actionQuery);
      return;
    }
    if (!t.dataset.fbBg && !t.dataset.fbInk && !t.dataset.actFixed && !t.dataset.field) return;
    const button = byId(selected);
    if (!button) return;
    if (t.dataset.field === 'text' || t.dataset.field === 'title' || t.dataset.field === 'caption' || t.dataset.field === 'name') {
      const patch = { [t.dataset.field]: t.value };
      if (t.dataset.field === 'name' && !t.value.trim()) return;
      run(save(patch));
      return;
    }
    if (t.dataset.actFixed) {
      const [evName, index] = t.dataset.actFixed.split(':');
      const actions = JSON.parse(JSON.stringify(button.actions || {}));
      actions[evName][Number(index)].instance = t.value;
      run(save({ actions }, false));
      return;
    }
    const index = Number(t.dataset.fbBg || t.dataset.fbInk);
    const feedbacks = (button.feedbacks || []).map((f, i) => (i === index ? { when: f.when, style: { ...(f.style || {}) } } : f));
    const row = feedbacks[index];
    if (!row) return;
    if (t.dataset.fbBg !== undefined) { if (t.value) row.style.bgcolor = t.value; else delete row.style.bgcolor; }
    if (t.dataset.fbInk !== undefined) { if (t.value) row.style.color = t.value; else delete row.style.color; }
    run(save({ feedbacks }));
  });

  async function load() {
    const [lib, cat] = await Promise.all([api('GET', '/api/buttons'), api('GET', '/api/buttons/catalog')]);
    catalog = cat;
    buttons = lib.buttons || [];
    if (!selected || !byId(selected)) selected = buttons[0] ? buttons[0].id : '';
    paint();
  }

  window.addEventListener('cc:tab', (ev) => { if (ev.detail === 'buttons') run(load()); });
  // 0.39.1: BUTTONS is a SURFACES sub-tab now; public/surfaces.js says when it is shown
  window.addEventListener('cc:surfaces', (ev) => { if (ev.detail === 'buttons') run(load()); });
  if (window.CC.getTab && window.CC.getTab() === 'buttons') run(load());
})();
