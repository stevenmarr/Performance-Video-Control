// Camera lineup wizard. Beside the dock, not a Control Center page.
// Built, waiting for Steven to check.
(function () {
  'use strict';
  const L = window.LineupMath;
  if (!L) return;
  const $ = (s) => document.querySelector(s);
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"]/g, (c) => (
    { '&': '&' + 'amp;', '<': '&' + 'lt;', '>': '&' + 'gt;', '"': '&' + 'quot;' }[c]
  ));

  const ui = { session: null, snap: null, place: null, selected: null, cc: null, split: false, freeze: null, since: 0, busy: false };

  const panel = document.createElement('aside');
  panel.id = 'lineupPanel';
  panel.hidden = true;
  panel.setAttribute('aria-label', 'Camera lineup');
  document.body.appendChild(panel);

  const start = document.createElement('dialog');
  start.id = 'lineupStart';
  start.innerHTML = `
    <form method="dialog">
      <h3 style="margin:0 0 8px">Start a lineup</h3>
      <p class="hint">Pick the cameras, the chart and the targets. Cancel leaves the scopes where they are.</p>
      <label>Show name (optional)<input id="luShow" maxlength="40"></label>
      <label>Your name (optional)<input id="luOp" maxlength="40"></label>
      <label>Cameras, one name per line<textarea id="luCams" rows="4" placeholder="Cam A&#10;Cam B"></textarea></label>
      <p><button type="button" id="luFromCc">FILL FROM CONTROL CENTER</button> <span id="luCcNote" class="hint"></span></p>
      <div id="luCcCams"></div>
      <label>Reference camera<select id="luRef"></select></label>
      <fieldset><legend>Chart</legend>
        <label><input type="radio" name="luChart" value="11-step" checked> 11-step grayscale</label>
        <label><input type="radio" name="luChart" value="cdm"> ChromaDuMonde or CamAlign with CaviBlack</label>
        <label><input type="radio" name="luChart" value="colorchecker"> ColorChecker</label>
      </fieldset>
      <p id="luChartWarn" class="warn" hidden>A ColorChecker is a poor fit for scope painting. Use a grayscale chart or a ChromaDuMonde / CamAlign if you have one. You can still continue after you tick the box.</p>
      <label id="luAckWrap" hidden><input id="luAck" type="checkbox"> I know a ColorChecker is a poor fit, and I want to continue</label>
      <fieldset><legend>White target</legend>
        <label><input type="radio" name="luStd" value="legal" checked> HD legal. Black 0%. White 100% (700 mV)</label>
        <label><input type="radio" name="luStd" value="headroom"> 90% white, so the camera stays out of auto knee</label>
      </fieldset>
      <label>Gamma crossing, 50% to 60%<input id="luCross" type="number" min="50" max="60" step="1" value="50"></label>
      <fieldset><legend>Lineup</legend>
        <label><input type="radio" name="luPre" value="full" checked> Full lineup</label>
        <label><input type="radio" name="luPre" value="quick"> Quick lineup (paint extras, black, white, match, talent)</label>
      </fieldset>
      <p style="display:flex;gap:8px;justify-content:flex-end"><button value="cancel">CANCEL</button><button id="luGo" value="start">START</button></p>
    </form>`;
  document.body.appendChild(start);

  const confirm = document.createElement('dialog');
  confirm.id = 'lineupConfirm';
  confirm.innerHTML = `<form method="dialog"><h3 style="margin:0 0 8px">Confirm before the camera changes</h3><div id="luConfirmBody"></div><p style="display:flex;gap:8px;justify-content:flex-end"><button value="cancel">CANCEL</button><button value="ok">APPLY</button></p></form>`;
  document.body.appendChild(confirm);

  function host() { return window.__scopesHost || null; }
  function stamp() {
    const d = new Date(); const pad = (n) => String(n).padStart(2, '0');
    const off = -d.getTimezoneOffset(); const sign = off >= 0 ? '+' : '-'; const abs = Math.abs(off);
    return { local: `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}${sign}${pad(Math.floor(abs / 60))}:${pad(abs % 60)}`, iso: d.toISOString() };
  }
  function chart() { const n = start.querySelector('input[name=luChart]:checked'); return n ? n.value : '11-step'; }
  function namesFromText() {
    return $('#luCams').value.split(/\n/).map((s) => s.trim()).filter(Boolean).map((name, i) => ({ id: `cam${i + 1}`, name }));
  }
  function selectedCc() {
    return [...start.querySelectorAll('#luCcCams input:checked')].map((n) => ({ id: n.value, name: n.dataset.name || n.value, instance: n.dataset.instance || 'ptz' }));
  }
  function cameraChoices() {
    const cc = selectedCc();
    return cc.length ? cc : namesFromText();
  }
  function fillRef() {
    const cams = cameraChoices();
    const prev = $('#luRef').value;
    $('#luRef').innerHTML = cams.map((c) => `<option value="${esc(c.id)}">${esc(c.name)}</option>`).join('') || '<option value="">Add a camera</option>';
    if (prev && cams.some((c) => c.id === prev)) $('#luRef').value = prev;
  }

  function guide(stepId) {
    const label = stepId === 'S-W3' ? 'Even white field' : stepId === 'S-W6' ? 'Lens capped' : stepId === 'S-W11' ? 'Person, chart struck' : 'Chart filling the frame';
    return `<div class="guide"><svg viewBox="0 0 320 72" aria-hidden="true"><rect x="8" y="8" width="304" height="56" fill="none" stroke="#ffd98a" stroke-dasharray="4 3"/><text x="160" y="42" text-anchor="middle" fill="#9a9a9a" font-size="13">${esc(label)}</text></svg><div>Shot guide. ${esc(label)}. Not a photo of your chart.</div></div>`;
  }

  function live() {
    const h = host(); const s = ui.session;
    const flags = h ? h.get() : { preview: true, noSignal: true, range: 'legal' };
    const stats = {};
    if (h && s) {
      for (const box of s.samples || []) {
        const sum = h.sample(box);
        if (!sum) continue;
        if (box.kind === 'chip') stats.chip = sum;
        else stats[box.kind] = sum;
      }
      const step = L.currentStepId(s);
      if (step === 'S-W3' && stats.white) stats.centre = stats.white;
      const setup = L.scopeSetup(step, s, { hasVariable: true });
      stats.gain = setup.vgain;
    }
    return { stats, flags, rows: s ? L.judge(s, stats, flags) : [] };
  }

  function measuresNow() {
    const { rows } = live();
    const iris = ($('#luIris') && $('#luIris').value) || '';
    return { rows, iris: iris || undefined, at: stamp() };
  }

  function drawExtra(ctx, rects, dpr) {
    const s = ui.session; if (!s) return;
    const step = L.currentStepId(s);
    const setup = step ? L.scopeSetup(step, s, { hasVariable: true }) : null;
    if (ui.freeze && rects) {
      for (const k of ['wfm', 'parade', 'vec', 'ltng']) {
        const r = rects[k]; if (!r) continue;
        ctx.save();
        if (ui.split) { ctx.beginPath(); ctx.rect(r[0] + r[2] / 2, r[1], r[2] / 2, r[3]); ctx.clip(); ctx.globalAlpha = 0.92; }
        else ctx.globalAlpha = 0.42;
        ctx.drawImage(ui.freeze, r[0], r[1], r[2], r[3]);
        ctx.restore();
      }
    }
    if (setup && setup.targetPct != null) {
      const lo = setup.xform ? setup.vLo : null;
      const hi = setup.xform ? setup.vHi : null;
      const yOf = (rect) => {
        const useLo = lo == null ? -0.1 : lo; const useHi = hi == null ? 1.1 : hi;
        const [x, y, w, h] = rect;
        const yy = y + h - (((setup.targetPct / 100) - useLo) / (useHi - useLo)) * h;
        ctx.save(); ctx.strokeStyle = 'rgba(80, 220, 140, 0.95)'; ctx.lineWidth = Math.max(1, dpr);
        ctx.beginPath(); ctx.moveTo(x, yy); ctx.lineTo(x + w, yy); ctx.stroke();
        ctx.fillStyle = 'rgba(80, 220, 140, 0.95)'; ctx.font = `${Math.round(11 * dpr)}px ui-monospace, Menlo, monospace`;
        ctx.fillText(`${setup.targetPct}%`, x + 8 * dpr, yy - 4 * dpr);
        ctx.restore();
      };
      if (rects.wfm) yOf(rects.wfm);
      if (rects.parade) yOf(rects.parade);
    }
    const pic = rects && rects.pic;
    if (!pic || !s.samples) return;
    s.samples.forEach((box, i) => {
      const x = pic[0] + box.x * pic[2]; const y = pic[1] + box.y * pic[3];
      const w = box.w * pic[2]; const h = box.h * pic[3];
      ctx.save(); ctx.strokeStyle = ui.selected === i ? '#fff' : '#ffd98a'; ctx.lineWidth = Math.max(1, dpr);
      ctx.strokeRect(x, y, w, h);
      ctx.fillStyle = '#ffd98a'; ctx.font = `${Math.round(11 * dpr)}px ui-monospace, Menlo, monospace`;
      ctx.fillText(box.kind.toUpperCase(), x + 3 * dpr, y + 12 * dpr);
      ctx.restore();
    });
  }

  function applyStep() {
    const s = ui.session; const h = host(); if (!s || !h) return;
    const step = L.currentStepId(s);
    if (!step) { render(); return; }
    const setup = L.scopeSetup(step, s, { hasVariable: true });
    h.apply({ vgain: setup.vgain, filter: setup.filter, xform: setup.xform, vLo: setup.vLo, vHi: setup.vHi, view: setup.view, wfmGain: setup.wfmGain });
    window.__scopesGrat = {
      skin: setup.skin, iq: setup.iq, bars: setup.bars, barsFixed: setup.barsFixed,
      vLo: setup.xform ? setup.vLo : null, vHi: setup.xform ? setup.vHi : null,
    };
    const dock = h.dock();
    if (dock) {
      dock.hold(true);
      const cols = dock.cols ? dock.cols() : 24;
      dock.replace(L.layoutFor(step, cols));
    }
    h.redraw();
    render();
  }

  function openSession(raw) {
    const h = host();
    ui.snap = h ? h.snapshot() : null;
    ui.session = L.startSession(raw);
    ui.session.startedAt = stamp();
    ui.freeze = null; ui.split = false; ui.cc = null; ui.place = null;
    document.body.classList.add('lineup-on');
    panel.hidden = false;
    window.__scopesDrawExtra = drawExtra;
    applyStep();
  }

  function closeSession() {
    const h = host();
    if (h && ui.snap) h.restore(ui.snap);
    window.__scopesDrawExtra = null;
    window.__scopesGrat = {};
    ui.session = null; ui.snap = null; ui.freeze = null;
    document.body.classList.remove('lineup-on');
    panel.hidden = true;
    if (h) h.redraw();
  }

  function act(action) {
    const s = ui.session; if (!s || ui.busy) return;
    if (!L.currentStepId(s) && action !== 'back') return;
    const before = L.currentStepId(s);
    if (action === 'back' && s.stepIndex === 0 && s.matchIndex === 0) return;
    const measures = action === 'back' ? null : measuresNow();
    L.go(s, action, measures);
    if (action !== 'back') {
      const key = before === 'S-W10' || before === 'S-W11' ? null : before;
      const row = Object.values(s.results).slice(-1)[0];
      if (row && !row.at) row.at = stamp();
      void key;
    }
    ui.cc = null;
    if (!L.currentStepId(s)) render();
    else applyStep();
  }

  function fmtRow(row) {
    const cls = row.state === 'pass' ? 'pass' : row.state === 'fail' ? 'fail' : 'cant';
    const num = row.pct == null || !Number.isFinite(row.pct) ? '' : `${row.pct.toFixed(1)}%`;
    const mv = row.mv == null ? '' : ` · ${row.mv.toFixed(0)} mV`;
    const tgt = row.target == null ? '' : ` target ${row.target}% ±${row.tolerance}`;
    const why = row.reason || row.note || '';
    const title = row.advisory ? 'H.264 preview. A lineup aid, not a legal-gamut number.' : (why || row.label);
    return `<div class="measure" title="${esc(title)}"><span>${esc(row.label)}</span><b class="${cls}">${esc(row.state)}${num ? ' ' + num : ''}${esc(mv)}${esc(tgt)}</b></div>`;
  }

  function render() {
    const s = ui.session; if (!s) { panel.hidden = true; return; }
    const p = L.progress(s);
    const info = L.instructionFor(s);
    const { rows } = live();
    const ref = s.cameras.find((c) => c.id === s.referenceId);
    if (!info) {
      panel.innerHTML = `<h2>Lineup finished</h2><p>The report can be saved. Closing puts the scopes back the way they were. Numbered layouts were not overwritten.</p>
        <div class="rowbtns"><button type="button" id="luSave">SAVE REPORT</button><button type="button" id="luClose">CLOSE</button></div>
        <p id="luSaved" class="hint"></p>`;
      wireChrome();
      return;
    }
    const camLine = p.matching
      ? (p.camera ? `Matching ${esc(p.camera.name)} · ${p.cameraIndex + 1} of ${p.cameraCount}` : 'No other cameras in this lineup')
      : (p.stepId === 'S-W11' && p.camera ? `${esc(p.camera.name)} · ${p.cameraIndex + 1} of ${p.cameraCount}` : `Reference ${esc((ref && ref.name) || '')}`);
    const checks = info.checklist.map((c) => `<label class="tick"><input type="checkbox" data-check="${esc(c.id)}"> ${esc(c.label)}</label>`).join('');
    const samples = (s.samples || []).map((b, i) => `<button type="button" data-box="${i}" ${ui.selected === i ? 'aria-pressed="true"' : ''}>${esc(b.kind)}</button>`).join(' ');
    const ccBlock = (p.stepId === 'S-W5' || p.stepId === 'S-W6' || p.stepId === 'S-W7') ? ccHtml() : '';
    const freezeNote = p.stepId === 'S-W10' ? `<p class="warn">Do not copy scene files.</p>
      <p class="hint">This is a stand-in freeze. The trace is held on top of the live trace. STORE REFERENCE / COMPARE is the later scopes work, and it is not in this build.</p>
      <div class="rowbtns"><button type="button" id="luFreeze">FREEZE REFERENCE</button><button type="button" id="luSplit" aria-pressed="${ui.split}">${ui.split ? 'SPLIT ON' : 'SPLIT'}</button><button type="button" id="luClearFreeze">CLEAR FREEZE</button></div>` : '';
    panel.innerHTML = `
      <div class="strip">${esc(s.preset === 'quick' ? 'Quick' : 'Full')} · ${esc(L.chartLabel(s.chart))} · ${esc(L.standardLabel(s.standard))} · crossing ${s.crossing}%</div>
      <div class="stepname">${esc(info.title)}</div>
      <div class="strip">Step ${p.index + 1} of ${p.count} · ${camLine}</div>
      ${guide(p.stepId)}
      <p>${esc(info.text)}</p>
      ${info.setup && info.setup.gainNote ? `<p class="hint">${esc(info.setup.gainNote)}</p>` : ''}
      <div>${checks}</div>
      ${p.stepId === 'S-W7' ? '<label>Iris note (optional)<input id="luIris" placeholder="f/4"></label>' : ''}
      ${ccBlock}
      ${freezeNote}
      <h3 style="margin:12px 0 4px;font-size:12px;letter-spacing:.06em">MEASUREMENTS</h3>
      <p class="hint" title="H.264 preview. Good enough to line up a camera. Not a legal-gamut measurement.">The H.264 preview chip stays on. These numbers are a lineup aid.</p>
      ${rows.map(fmtRow).join('') || '<p class="hint">Place a sample box.</p>'}
      <div class="rowbtns">
        <button type="button" data-place="white">WHITE BOX</button>
        <button type="button" data-place="black">BLACK BOX</button>
        ${s.chart === 'cdm' ? '<button type="button" data-place="cavi">CAVIBLACK BOX</button>' : ''}
        <button type="button" data-place="gray">GRAY BOX</button>
        <button type="button" data-place="chip">COLOUR BOX</button>
      </div>
      <div class="rowbtns">${samples}
        <button type="button" data-nudge="l" ${ui.selected == null ? 'disabled' : ''}>LEFT</button>
        <button type="button" data-nudge="r" ${ui.selected == null ? 'disabled' : ''}>RIGHT</button>
        <button type="button" data-nudge="u" ${ui.selected == null ? 'disabled' : ''}>UP</button>
        <button type="button" data-nudge="d" ${ui.selected == null ? 'disabled' : ''}>DOWN</button>
      </div>
      <p class="hint">${ui.place ? `Click the picture to drop the ${esc(ui.place)} box.` : 'Sample boxes stay until you close the lineup.'}</p>
      <details><summary>Tolerances (starting points, not a factory limit)</summary>
        ${Object.entries(s.tolerances).map(([k, v]) => `<label>${esc(k)}<input data-tol="${esc(k)}" type="number" step="0.1" min="0" value="${esc(v)}"></label>`).join('')}
      </details>
      <label>Reference<select id="luRefLive">${s.cameras.map((c) => `<option value="${esc(c.id)}" ${c.id === s.referenceId ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}</select></label>
      <label>Crossing<input id="luCrossLive" type="number" min="50" max="60" value="${s.crossing}"></label>
      <div class="rowbtns">
        <button type="button" id="luBack">BACK</button>
        <button type="button" id="luSkip">SKIP</button>
        <button type="button" id="luFail">FAIL</button>
        <button type="button" id="luNext">${p.matching && p.cameraIndex < p.cameraCount - 1 ? 'NEXT CAMERA' : 'NEXT'}</button>
        <button type="button" id="luReset">RESET STEP LAYOUT</button>
      </div>
      <div class="rowbtns"><button type="button" id="luSave">SAVE REPORT</button><button type="button" id="luClose">CLOSE</button></div>
      <p id="luSaved" class="hint"></p>
      <p class="hint">Keys, when you are not typing in a box: Alt + Right arrow is Next, Alt + Left arrow is Back, Alt + Shift + Right arrow is Skip. They do nothing if no lineup is open.</p>`;
    wireChrome();
  }

  function ccHtml() {
    if (!ui.cc) return `<div class="rowbtns"><button type="button" id="luRead">READ CAMERA FROM CONTROL CENTER</button></div><p class="hint">If Control Center is not connected, tick the boxes yourself. You can still go on.</p>`;
    if (ui.cc.error) return `<p class="fail">${esc(ui.cc.error)}</p><div class="rowbtns"><button type="button" id="luRead">TRY AGAIN</button></div>`;
    const rows = (ui.cc.proposal.rows || []).map((r) => {
      if (r.manual || !r.writable) return `<label class="tick"><input type="checkbox" data-manual="${esc(r.id)}"> ${esc(r.label)} — set this on the camera. ${esc(r.currentLabel || '')}</label>`;
      return `<label class="tick"><input type="checkbox" data-apply="${esc(r.id)}" checked> ${esc(r.label)}: ${esc(r.currentLabel)} → ${esc(r.proposedLabel)}</label>`;
    }).join('');
    const actions = (ui.cc.proposal.actions || []).map((a) => a.manual
      ? `<span class="hint">${esc(a.label)} is not on this camera from Control Center.</span>`
      : `<button type="button" data-exec="${esc(a.op)}">${esc(a.label)}</button>`).join(' ');
    return `<div>${rows}</div><div class="rowbtns"><button type="button" id="luApply">APPLY CHECKED</button>${actions}<button type="button" id="luRead">READ AGAIN</button></div>`;
  }

  function nudge(dir) {
    const s = ui.session; if (!s || ui.selected == null) return;
    const box = s.samples[ui.selected]; if (!box) return;
    const step = 0.01;
    if (dir === 'l') box.x = Math.max(0, box.x - step);
    if (dir === 'r') box.x = Math.min(0.9, box.x + step);
    if (dir === 'u') box.y = Math.max(0, box.y - step);
    if (dir === 'd') box.y = Math.min(0.9, box.y + step);
    const h = host(); if (h) h.redraw();
    render();
  }

  function wireChrome() {
    const q = (id) => panel.querySelector(id);
    const on = (id, fn) => { const n = q(id); if (n) n.addEventListener('click', fn); };
    on('#luNext', () => act('next'));
    on('#luBack', () => act('back'));
    on('#luSkip', () => act('skip'));
    on('#luFail', () => act('fail'));
    on('#luClose', () => closeSession());
    on('#luReset', () => applyStep());
    on('#luSave', () => saveReport());
    on('#luRead', () => readCc());
    on('#luApply', () => applyChecked(false));
    on('#luFreeze', () => doFreeze());
    on('#luClearFreeze', () => { ui.freeze = null; if (ui.session) ui.session.referenceFrozen = false; const h = host(); if (h) h.redraw(); render(); });
    on('#luSplit', () => { ui.split = !ui.split; const h = host(); if (h) h.redraw(); render(); });
    panel.querySelectorAll('[data-place]').forEach((b) => b.addEventListener('click', () => { ui.place = b.dataset.place; render(); }));
    panel.querySelectorAll('[data-box]').forEach((b) => b.addEventListener('click', () => { ui.selected = Number(b.dataset.box); render(); }));
    panel.querySelectorAll('[data-nudge]').forEach((b) => b.addEventListener('click', () => nudge(b.dataset.nudge)));
    panel.querySelectorAll('[data-exec]').forEach((b) => b.addEventListener('click', () => runExec(b.dataset.exec, b.textContent)));
    const ref = q('#luRefLive');
    if (ref) ref.addEventListener('change', () => { L.patchSession(ui.session, { referenceId: ref.value }); render(); });
    const cross = q('#luCrossLive');
    if (cross) cross.addEventListener('change', () => { L.patchSession(ui.session, { crossing: cross.value }); applyStep(); });
    panel.querySelectorAll('[data-tol]').forEach((n) => n.addEventListener('change', () => {
      const tolerances = {};
      panel.querySelectorAll('[data-tol]').forEach((x) => { tolerances[x.dataset.tol] = Number(x.value); });
      L.patchSession(ui.session, { tolerances });
      render();
    }));
  }

  async function saveReport() {
    if (!ui.session) return;
    const h = host();
    const report = L.buildReport(ui.session, { preview: h ? h.get().preview : true, at: stamp() });
    const r = await fetch('/api/scopes/lineup/report', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ report }) }).then((x) => x.json());
    const note = panel.querySelector('#luSaved');
    if (!note) return;
    if (r.error) { note.textContent = r.error; return; }
    note.innerHTML = `Saved ${esc(r.json)} and ${esc(r.pdf)} in ${esc(r.folder)}. <button type="button" id="luOpen">SHOW THE FOLDER</button>`;
    const b = panel.querySelector('#luOpen');
    if (b) b.addEventListener('click', () => fetch('/api/scopes/lineup/folder', { method: 'POST' }));
  }

  function currentCam() {
    const cam = L.currentCamera(ui.session);
    return cam || { id: '', instance: 'ptz' };
  }

  async function readCc() {
    const cam = currentCam();
    ui.cc = { error: '' };
    render();
    const r = await fetch('/api/scopes/lineup/cc/read', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ cam: cam.id, instance: cam.instance || 'ptz' }) }).then((x) => x.json());
    ui.cc = r.error ? { error: r.error } : r;
    render();
  }

  function askConfirm(lines) {
    $('#luConfirmBody').innerHTML = lines.map((l) => `<div>${esc(l)}</div>`).join('') || '<div>Nothing to change.</div>';
    confirm.showModal();
    return new Promise((resolve) => {
      const done = () => { confirm.removeEventListener('close', done); resolve(confirm.returnValue === 'ok'); };
      confirm.addEventListener('close', done);
    });
  }

  async function applyChecked() {
    if (!ui.cc || !ui.cc.proposal) return;
    const cam = currentCam();
    const changes = [];
    const lines = [];
    for (const box of panel.querySelectorAll('[data-apply]:checked')) {
      const row = ui.cc.proposal.rows.find((r) => r.id === box.dataset.apply);
      if (!row || !row.op) continue;
      changes.push({ op: row.op, value: row.proposed });
      lines.push(`${row.label}: ${row.currentLabel} → ${row.proposedLabel}`);
    }
    if (!changes.length) return;
    const ok = await askConfirm(lines);
    if (!ok) return;
    const r = await fetch('/api/scopes/lineup/cc/apply', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ cam: cam.id, instance: cam.instance || 'ptz', changes, confirm: true }) }).then((x) => x.json());
    if (r.error) { ui.cc = { error: r.error, proposal: ui.cc.proposal }; render(); return; }
    await readCc();
  }

  async function runExec(op, label) {
    const cam = currentCam();
    const ok = await askConfirm([`${label} on ${cam.name || cam.id}`]);
    if (!ok) return;
    const r = await fetch('/api/scopes/lineup/cc/apply', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ cam: cam.id, instance: cam.instance || 'ptz', changes: [{ op }], confirm: true }) }).then((x) => x.json());
    if (r.error) { ui.cc = { ...(ui.cc || {}), error: r.error }; render(); }
  }

  function doFreeze() {
    const h = host(); const c = h && h.canvas(); if (!c) return;
    const snap = document.createElement('canvas'); snap.width = c.width; snap.height = c.height;
    snap.getContext('2d').drawImage(c, 0, 0);
    ui.freeze = snap;
    if (ui.session) L.patchSession(ui.session, { referenceFrozen: true });
    if (h) h.redraw();
    render();
  }

  function placeAt(ev) {
    if (!ui.place || !ui.session) return;
    const pic = document.querySelector('.pnl[data-k="pic"]');
    if (!pic) return;
    const b = pic.getBoundingClientRect();
    if (ev.clientX < b.left || ev.clientX > b.right || ev.clientY < b.top || ev.clientY > b.bottom) return;
    const x = (ev.clientX - b.left) / b.width - 0.04;
    const y = (ev.clientY - b.top) / b.height - 0.04;
    const samples = (ui.session.samples || []).filter((s) => s.kind !== ui.place);
    samples.push({ id: ui.place, kind: ui.place, name: ui.place, x, y, w: 0.08, h: 0.08 });
    L.patchSession(ui.session, { samples });
    ui.place = null;
    ui.selected = ui.session.samples.length - 1;
    const h = host(); if (h) h.redraw();
    render();
  }

  $('#btnLineup').addEventListener('click', () => { fillRef(); start.showModal(); });
  start.addEventListener('change', (e) => {
    if (e.target.name === 'luChart') {
      const poor = chart() === 'colorchecker';
      $('#luChartWarn').hidden = !poor; $('#luAckWrap').hidden = !poor;
    }
    fillRef();
  });
  start.addEventListener('input', (e) => { if (e.target.id === 'luCams') fillRef(); });
  $('#luFromCc').addEventListener('click', async () => {
    const r = await fetch('/api/scopes/lineup/cc/cameras').then((x) => x.json());
    const note = $('#luCcNote');
    if (!r.connected) { note.textContent = r.error || 'Control Center is not connected. Type the names.'; $('#luCcCams').innerHTML = ''; fillRef(); return; }
    note.textContent = r.cameras.length ? '' : 'Control Center has no cameras. Type the names.';
    $('#luCcCams').innerHTML = r.cameras.map((c) => `<label class="tick"><input type="checkbox" value="${esc(c.id)}" data-name="${esc(c.name)}" data-instance="${esc(c.instance)}" checked> ${esc(c.name)}</label>`).join('');
    fillRef();
  });
  $('#luCcCams').addEventListener('change', fillRef);
  start.addEventListener('close', () => {
    if (start.returnValue !== 'start') return;
    try {
      const cams = cameraChoices();
      openSession({
        preset: (start.querySelector('input[name=luPre]:checked') || {}).value,
        chart: chart(),
        standard: (start.querySelector('input[name=luStd]:checked') || {}).value,
        crossing: $('#luCross').value,
        cameras: cams,
        referenceId: $('#luRef').value,
        ackColorChecker: $('#luAck').checked,
        showName: $('#luShow').value,
        operator: $('#luOp').value,
      });
    } catch (e) {
      const msg = $('#msg'); if (msg) { msg.hidden = false; msg.innerHTML = `<h3>Lineup</h3><div>${esc(e.message)}</div>`; }
    }
  });

  document.addEventListener('click', (e) => {
    if (!ui.place) return;
    if (e.target.closest('#lineupPanel, #lineupStart, button, input, select, textarea')) return;
    placeAt(e);
  }, true);

  document.addEventListener('keydown', (e) => {
    const t = e.target;
    if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable)) return;
    if (!ui.session || !e.altKey) return;
    if (e.key === 'ArrowRight' && e.shiftKey) { e.preventDefault(); act('skip'); }
    else if (e.key === 'ArrowRight') { e.preventDefault(); act('next'); }
    else if (e.key === 'ArrowLeft') { e.preventDefault(); act('back'); }
  });

  setInterval(async () => {
    try {
      const r = await fetch(`/api/scopes/lineup/trigger?since=${ui.since}`).then((x) => x.json());
      for (const ev of r.events || []) { ui.since = ev.id; if (ui.session && ev.action) act(ev.action); }
    } catch { /* scopes server still starting */ }
  }, 700);

  window.__lineup = { ui, act, openSession, closeSession, live };
})();
