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

  const ui = {
    session: null, snap: null, place: null, selected: null, cc: null,
    split: false, freeze: null, since: 0, busy: false, ticks: {}, iris: {},
  };
  const CC_ROWS = {
    'S-W3': ['gain', 'autoIris'],
    'S-W5': ['knee', 'autoKnee', 'detail', 'whiteClip', 'gain', 'autoIris'],
    'S-W6': ['pedestal'],
    'S-W7': [],
  };
  const CC_ACTIONS = { 'S-W6': ['abb'], 'S-W7': ['awb'] };
  const TOL_KEY = 'scopes.lineupTolerances';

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
      <p id="luErr" class="warn" hidden></p>
      <label>Show name (optional)<input id="luShow" maxlength="40"></label>
      <label>Your name (optional)<input id="luOp" maxlength="40"></label>
      <label>Cameras, one name per line<textarea id="luCams" rows="4" placeholder="Cam A&#10;Cam B"></textarea></label>
      <p><button type="button" id="luFromCc">FILL FROM CONTROL CENTER</button> <span id="luCcNote" class="hint"></span></p>
      <div id="luCcCams"></div>
      <p class="hint">Untick a camera to leave it out. You can edit a name from Control Center. If it is not connected, type the names.</p>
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
      <p id="luTolNote" class="hint"></p>
      <p style="display:flex;gap:8px;justify-content:flex-end;flex-wrap:wrap">
        <button type="button" id="luOpenSaved">OPEN A SAVED REPORT</button>
        <button value="cancel">CANCEL</button>
        <button id="luGo" value="start">START</button>
      </p>
    </form>`;
  document.body.appendChild(start);

  const confirm = document.createElement('dialog');
  confirm.id = 'lineupConfirm';
  confirm.innerHTML = `<form method="dialog"><h3 style="margin:0 0 8px">Confirm before the camera changes</h3><div id="luConfirmBody"></div><p style="display:flex;gap:8px;justify-content:flex-end"><button value="cancel">CANCEL</button><button value="ok">APPLY</button></p></form>`;
  document.body.appendChild(confirm);

  const reportDlg = document.createElement('dialog');
  reportDlg.id = 'lineupReport';
  reportDlg.innerHTML = `<form method="dialog"><h3 style="margin:0 0 8px">Saved lineup</h3><div id="luReportBody"></div><p style="display:flex;gap:8px;justify-content:flex-end"><button type="button" id="luReportFolder">SHOW THE FOLDER</button><button value="close">CLOSE</button></p></form>`;
  document.body.appendChild(reportDlg);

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
    return [...start.querySelectorAll('#luCcCams .tick')].filter((row) => {
      const box = row.querySelector('input[type=checkbox]');
      return box && box.checked;
    }).map((row) => {
      const box = row.querySelector('input[type=checkbox]');
      const name = row.querySelector('input[type=text]');
      return {
        id: box.value,
        name: (name && name.value.trim()) || box.dataset.name || box.value,
        instance: box.dataset.instance || 'ptz',
      };
    });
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
  function savedTolerances() {
    let raw = null;
    try { raw = JSON.parse(localStorage.getItem('cc.scopes.lineupTolerances') || 'null'); } catch { raw = null; }
    if (window.CCPREFS) {
      const v = window.CCPREFS.get(TOL_KEY, null);
      if (v && typeof v === 'object') raw = v;
    }
    return raw;
  }
  function rememberTolerances(tolerances) {
    try { localStorage.setItem('cc.scopes.lineupTolerances', JSON.stringify(tolerances)); } catch { /* private mode */ }
    if (window.CCPREFS) window.CCPREFS.set(TOL_KEY, tolerances);
  }
  function placePanel() {
    const bar = document.querySelector('.bar');
    const ro = document.querySelector('.ro');
    panel.style.top = `${bar ? bar.offsetHeight : 48}px`;
    panel.style.bottom = `${ro ? ro.offsetHeight : 28}px`;
  }
  function tickKey() {
    const s = ui.session; if (!s) return '';
    const id = L.currentStepId(s);
    const cam = L.currentCamera(s);
    return id ? `${id}:${cam ? cam.id : ''}` : '';
  }
  function showErr(msg) {
    const n = $('#luErr'); if (!n) return;
    n.hidden = !msg; n.textContent = msg || '';
  }

  function guide(stepId) {
    const scenes = {
      'S-W3': { title: 'Even white field', draw: '<rect x="28" y="16" width="264" height="64" fill="#f4f4f4"/><text x="160" y="52" text-anchor="middle" fill="#333" font-size="13">Even white field</text>' },
      'S-W4': { title: 'Chart filling the frame', draw: '<rect x="36" y="14" width="248" height="68" fill="#1c1c1c" stroke="#ffd98a"/><path d="M48 24 h10 M48 24 v10 M272 24 h-10 M272 24 v10 M48 72 h10 M48 72 v-10 M272 72 h-10 M272 72 v-10" stroke="#ffd98a" fill="none"/><rect x="70" y="36" width="180" height="8" fill="#bbb"/><rect x="70" y="48" width="140" height="8" fill="#888"/><rect x="70" y="60" width="90" height="8" fill="#444"/>' },
      'S-W5': { title: 'Knee and clip out of the way', draw: '<path d="M40 70 L160 28 L280 28" fill="none" stroke="#666" stroke-dasharray="4 3"/><path d="M40 70 L280 24" fill="none" stroke="#ffd98a"/><text x="160" y="88" text-anchor="middle" fill="#9a9a9a" font-size="12">Straight white, not a bent highlight</text>' },
      'S-W6': { title: 'Lens capped', draw: '<rect x="28" y="16" width="264" height="64" fill="#050505" stroke="#444"/><text x="160" y="52" text-anchor="middle" fill="#9a9a9a" font-size="13">Lens capped</text>' },
      'S-W7': { title: 'White chip on the target line', draw: '<rect x="36" y="18" width="248" height="60" fill="#1c1c1c" stroke="#666"/><rect x="120" y="30" width="80" height="36" fill="#f2f2f2"/><text x="160" y="52" text-anchor="middle" fill="#333" font-size="11">WHITE</text>' },
      'S-W8': { title: 'Gray X at the session midpoint', draw: '<path d="M50 20 L270 76 M270 20 L50 76" stroke="#ffd98a" fill="none"/><line x1="40" y1="48" x2="280" y2="48" stroke="#3fbf6a"/><text x="160" y="44" text-anchor="middle" fill="#3fbf6a" font-size="11">crossing</text>' },
      'S-W9': { title: 'Mid-sat chips in the boxes', draw: '<circle cx="160" cy="48" r="30" fill="none" stroke="#665522"/><rect x="188" y="28" width="14" height="14" fill="none" stroke="#ffd98a"/><rect x="118" y="54" width="14" height="14" fill="none" stroke="#ffd98a"/><text x="160" y="92" text-anchor="middle" fill="#9a9a9a" font-size="12">Chips inside the boxes</text>' },
      'S-W10': { title: 'Live trace on the frozen reference', draw: '<path d="M40 60 C100 20 140 20 280 50" stroke="#3fbf6a" fill="none"/><path d="M40 68 C100 28 140 28 280 58" stroke="#ffd98a" fill="none" opacity="0.8"/><text x="160" y="92" text-anchor="middle" fill="#9a9a9a" font-size="12">Match the overlay. Do not copy scene files.</text>' },
      'S-W11': { title: 'Person, chart struck', draw: '<circle cx="160" cy="36" r="14" fill="none" stroke="#ffd98a"/><path d="M132 78 Q160 52 188 78" fill="none" stroke="#ffd98a"/><text x="160" y="96" text-anchor="middle" fill="#9a9a9a" font-size="12">Person, chart struck</text>' },
    };
    const scene = scenes[stepId] || { title: 'Chart filling the frame', draw: '<rect x="36" y="18" width="248" height="60" fill="none" stroke="#ffd98a" stroke-dasharray="4 3"/>' };
    return `<div class="guide"><svg viewBox="0 0 320 100" role="img" aria-label="${esc(scene.title)}">${scene.draw}</svg><div>Shot guide. ${esc(scene.title)}. Not a photo of your chart.</div></div>`;
  }

  function live() {
    const h = host(); const s = ui.session;
    const flags = h ? h.get() : { preview: true, noSignal: true, range: 'legal' };
    const stats = {};
    const chips = [];
    if (h && s) {
      for (const box of s.samples || []) {
        const sum = h.sample(box);
        if (!sum) continue;
        if (box.kind === 'chip') chips.push(sum);
        else stats[box.kind] = sum;
      }
      if (chips.length) stats.chips = chips;
      const step = L.currentStepId(s);
      if (step === 'S-W3' && stats.white) { stats.centre = stats.white; stats.shade = stats.white; }
      if (step === 'S-W11') flags.talent = true;
      const setup = step ? L.scopeSetup(step, s, { hasVariable: true }) : null;
      if (setup) stats.gain = setup.vgain;
    }
    return { stats, flags, rows: s ? L.judge(s, stats, flags) : [] };
  }

  function measuresNow() {
    const { rows } = live();
    const key = tickKey();
    const irisEl = panel.querySelector('#luIris');
    const iris = (irisEl && irisEl.value) || ui.iris[key] || '';
    const step = ui.session ? L.instructionFor(ui.session) : null;
    const ticked = step ? step.checklist.filter((c) => ui.ticks[key] && ui.ticks[key][c.id]).map((c) => c.label) : [];
    return { rows, iris: iris || undefined, ticks: ticked, at: stamp() };
  }

  function drawExtra(ctx, rects, dpr) {
    const s = ui.session; if (!s) return;
    const step = L.currentStepId(s);
    const setup = step ? L.scopeSetup(step, s, { hasVariable: true }) : null;
    if (ui.freeze && rects && step === 'S-W10') {
      const keys = ['wfm', 'parade', 'vec', 'ltng'];
      ctx.save();
      ctx.beginPath();
      let any = false;
      for (const k of keys) {
        const r = rects[k]; if (!r) continue;
        any = true;
        if (ui.split) ctx.rect(r[0] + r[2] / 2, r[1], r[2] / 2, r[3]);
        else ctx.rect(r[0], r[1], r[2], r[3]);
      }
      if (any) {
        ctx.clip();
        if (!ui.split) { ctx.globalCompositeOperation = 'screen'; ctx.globalAlpha = 0.95; }
        ctx.drawImage(ui.freeze, 0, 0, ctx.canvas.width, ctx.canvas.height);
        if (ui.split) {
          ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = 1;
          ctx.fillStyle = 'rgba(255,217,138,0.95)';
          ctx.font = `${Math.round(11 * dpr)}px ui-monospace, Menlo, monospace`;
          for (const k of keys) {
            const r = rects[k]; if (!r) continue;
            ctx.fillText('REF', r[0] + r[2] / 2 + 6 * dpr, r[1] + 16 * dpr);
          }
        }
      }
      ctx.restore();
    }
    if (setup && setup.targetPct != null && rects) {
      const lo = setup.xform ? setup.vLo : null;
      const hi = setup.xform ? setup.vHi : null;
      const yOf = (rect) => {
        const useLo = lo == null ? -0.1 : lo; const useHi = hi == null ? 1.1 : hi;
        const [x, y, w, h] = rect;
        const yy = y + h - (((setup.targetPct / 100) - useLo) / (useHi - useLo)) * h;
        ctx.save(); ctx.strokeStyle = 'rgba(80, 220, 140, 0.95)'; ctx.lineWidth = Math.max(1, dpr);
        ctx.beginPath(); ctx.moveTo(x, yy); ctx.lineTo(x + w, yy); ctx.stroke();
        ctx.fillStyle = 'rgba(80, 220, 140, 0.95)'; ctx.font = `${Math.round(11 * dpr)}px ui-monospace, Menlo, monospace`;
        const label = step === 'S-W8' ? `CROSS ${setup.targetPct}%` : `${setup.targetPct}%`;
        ctx.fillText(label, x + 8 * dpr, Math.max(y + 14 * dpr, yy - 4 * dpr));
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
      ctx.fillText((box.name || box.kind).toUpperCase(), x + 3 * dpr, y + 12 * dpr);
      ctx.restore();
    });
  }

  function applyStep(opts) {
    const s = ui.session; const h = host(); if (!s || !h) return;
    const step = L.currentStepId(s);
    if (!step) { render(opts); return; }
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
    render(opts);
  }

  function openSession(raw) {
    const h = host();
    ui.snap = h ? h.snapshot() : null;
    ui.session = L.startSession(raw);
    ui.session.startedAt = stamp();
    ui.freeze = null; ui.split = false; ui.cc = null; ui.place = null; ui.ticks = {}; ui.iris = {}; ui.selected = null;
    document.body.classList.add('lineup-on');
    panel.hidden = false;
    placePanel();
    window.__scopesDrawExtra = drawExtra;
    applyStep({ scroll: 'top' });
  }

  function closeSession() {
    const h = host();
    if (h && ui.snap) h.restore(ui.snap);
    window.__scopesDrawExtra = null;
    window.__scopesGrat = {};
    ui.session = null; ui.snap = null; ui.freeze = null; ui.cc = null;
    document.body.classList.remove('lineup-on');
    panel.hidden = true;
    if (h) h.redraw();
  }

  function act(action) {
    const s = ui.session; if (!s || ui.busy) return;
    if (!L.currentStepId(s) && action !== 'back') return;
    if (action === 'back' && s.stepIndex === 0 && s.matchIndex === 0) return;
    const before = L.currentStepId(s);
    const measures = action === 'back' ? null : measuresNow();
    L.go(s, action, measures);
    if (action !== 'back') {
      const row = Object.values(s.results).slice(-1)[0];
      if (row && row.stepId === before && !row.at) row.at = stamp();
    }
    ui.cc = null;
    if (!L.currentStepId(s)) render({ scroll: 'top' });
    else applyStep({ scroll: 'top' });
  }

  function stateWord(state) {
    if (state === 'pass') return 'pass';
    if (state === 'fail') return 'fail';
    if (state === 'hint') return 'hint';
    return "can't measure";
  }

  function fmtRow(row) {
    const cls = row.state === 'pass' ? 'pass' : row.state === 'fail' ? 'fail' : 'cant';
    const num = row.pct == null || !Number.isFinite(row.pct) ? '' : `${row.pct.toFixed(1)}%`;
    const mv = row.mv == null ? '' : ` · ${row.mv.toFixed(0)} mV`;
    const tgt = row.target == null ? '' : ` target ${row.target}% ±${row.tolerance}`;
    const why = row.reason || row.note || '';
    const title = row.advisory ? 'H.264 preview. A lineup aid, not a legal-gamut number.' : (why || row.label);
    return `<div class="measure" title="${esc(title)}"><span>${esc(row.label)}</span><b class="${cls}">${esc(stateWord(row.state))}${num ? ' ' + num : ''}${esc(mv)}${esc(tgt)}</b></div>`;
  }

  function refreshMeasures() {
    const box = panel.querySelector('#luMeasures');
    if (!box || !ui.session) return;
    const { rows } = live();
    const html = rows.map(fmtRow).join('') || '<p class="hint">Place a sample box.</p>';
    if (ui.measureHtml !== html) { ui.measureHtml = html; box.innerHTML = html; }
    const glare = panel.querySelector('#luGlare');
    if (glare) {
      const hit = rows.find((r) => r.id === 'glare');
      glare.hidden = !hit;
      glare.textContent = hit ? 'Check for glare. The white chip looks spiky. This is not chart recognition.' : '';
    }
  }

  function render(opts) {
    const s = ui.session; if (!s) { panel.hidden = true; return; }
    const keep = panel.scrollTop;
    const p = L.progress(s);
    const info = L.instructionFor(s);
    const ref = s.cameras.find((c) => c.id === s.referenceId);
    if (!info) {
      panel.innerHTML = `<h2>Save the lineup report?</h2>
        <p>The lineup is finished. Saving writes a JSON file and a PDF. Closing puts the scopes back the way they were. Numbered layouts were not overwritten.</p>
        <div class="rowbtns"><button type="button" id="luSave">SAVE REPORT</button><button type="button" id="luClose">CLOSE</button></div>
        <p id="luSaved" class="hint"></p>`;
      panel.scrollTop = 0;
      return;
    }
    const key = tickKey();
    const ticks = ui.ticks[key] || {};
    let camLine = 'No camera';
    if (p.matching && !p.camera) camLine = 'No other cameras in this lineup';
    else if (p.camera) {
      const role = p.matching ? 'matching' : (p.stepId === 'S-W11' ? 'talent' : 'reference');
      const n = p.cameraCount ? `${p.cameraIndex + 1} of ${p.cameraCount}` : '';
      camLine = `${p.camera.name} · ${role}${n ? ' · ' + n : ''}`;
    }
    const checks = info.checklist.map((c) => `<label class="tick"><input type="checkbox" data-check="${esc(c.id)}" ${ticks[c.id] ? 'checked' : ''}> ${esc(c.label)}</label>`).join('');
    const samples = (s.samples || []).map((b, i) => `<button type="button" data-box="${i}" ${ui.selected === i ? 'aria-pressed="true"' : ''}>${esc(b.name || b.kind)}</button>`).join(' ');
    const ccBlock = CC_ROWS[p.stepId] || CC_ACTIONS[p.stepId] ? ccHtml(p.stepId) : '';
    const board = L.matchBoard(s);
    const boardHtml = board.length ? `<h3 style="margin:12px 0 4px;font-size:12px;letter-spacing:.06em">CAMERAS</h3>${board.map((c) => {
      const word = c.result === 'open' ? 'still open' : c.result;
      const cls = c.result === 'passed' ? 'pass' : c.result === 'failed' ? 'fail' : 'cant';
      return `<div class="measure"><span>${esc(c.name)}</span><b class="${cls}">${esc(word)}</b></div>`;
    }).join('')}` : '';
    const freezeNote = p.stepId === 'S-W10' ? `<p class="warn">Do not copy scene files.</p>
      <p class="hint">This is a stand-in freeze. The held trace sits on the live trace. STORE REFERENCE / COMPARE is not in this build. Split puts the reference on the right half.</p>
      <div class="rowbtns"><button type="button" id="luFreeze">FREEZE REFERENCE</button><button type="button" id="luSplit" aria-pressed="${ui.split}">${ui.split ? 'SPLIT ON' : 'SPLIT'}</button><button type="button" id="luClearFreeze">CLEAR FREEZE</button></div>` : '';
    const tolFields = Object.keys(L.DEFAULT_TOLERANCES).map((k) => {
      const label = (L.TOLERANCE_LABELS && L.TOLERANCE_LABELS[k]) || k;
      return `<label>${esc(label)}<input data-tol="${esc(k)}" type="number" step="0.1" min="0" value="${esc(s.tolerances[k])}"></label>`;
    }).join('');
    const measureHead = p.stepId === 'S-W11'
      ? 'Hints only. Pass or fail on a person is the ticks above, not a skin percentage.'
      : 'The H.264 preview chip stays on. These numbers are a lineup aid.';
    const nextLabel = p.matching && p.camera && p.cameraIndex < p.cameraCount - 1 ? 'NEXT CAMERA' : (p.stepId === 'S-W11' && p.camera && p.cameraIndex < p.cameraCount - 1 ? 'NEXT CAMERA' : 'NEXT');
    panel.innerHTML = `
      <div class="strip">${esc(s.preset === 'quick' ? 'Quick' : 'Full')} · ${esc(L.chartLabel(s.chart))} · ${esc(L.standardLabel(s.standard))} · crossing ${s.crossing}% · reference ${esc((ref && ref.name) || '')}</div>
      <div class="stepname">${esc(info.title)}</div>
      <div class="strip">Step ${p.index + 1} of ${p.count} · ${esc(camLine)}</div>
      ${guide(p.stepId)}
      <p>${esc(info.text)}</p>
      ${info.setup && info.setup.gainNote ? `<p class="hint">${esc(info.setup.gainNote)}</p>` : ''}
      <div>${checks}</div>
      ${p.stepId === 'S-W7' ? `<label>Iris note (optional)<input id="luIris" placeholder="f/4" value="${esc(ui.iris[key] || '')}"></label>` : ''}
      ${ccBlock}
      ${freezeNote}
      ${boardHtml}
      <h3 style="margin:12px 0 4px;font-size:12px;letter-spacing:.06em">MEASUREMENTS</h3>
      <p class="hint" title="H.264 preview. Good enough to line up a camera. Not a legal-gamut measurement.">${esc(measureHead)}</p>
      <p id="luGlare" class="warn" hidden></p>
      <div id="luMeasures"></div>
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
      <p class="hint">${ui.place ? `Click the picture to drop the ${esc(ui.place)} box.` : 'Sample boxes stay until you close the lineup. Colour boxes can be more than one.'}</p>
      <details><summary>Tolerances (starting points, not a factory limit)</summary>
        ${tolFields}
        <button type="button" id="luSaveTol">SAVE AS MY STARTING POINTS</button>
      </details>
      <label>Reference<select id="luRefLive">${s.cameras.map((c) => `<option value="${esc(c.id)}" ${c.id === s.referenceId ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}</select></label>
      <label>Crossing<input id="luCrossLive" type="number" min="50" max="60" value="${s.crossing}"></label>
      <div class="rowbtns">
        <button type="button" id="luBack">BACK</button>
        <button type="button" id="luSkip">SKIP</button>
        <button type="button" id="luFail">MARK FAILED</button>
        <button type="button" id="luNext">${nextLabel}</button>
        <button type="button" id="luReset">RESET STEP LAYOUT</button>
      </div>
      <div class="rowbtns"><button type="button" id="luSave">SAVE REPORT</button><button type="button" id="luClose">CLOSE</button></div>
      <p id="luSaved" class="hint"></p>
      <p class="hint">Keys, when you are not typing in a box: Alt + Right arrow is Next, Alt + Left arrow is Back, Alt + Shift + Right arrow is Skip. They do nothing if no lineup is open.</p>`;
    refreshMeasures();
    panel.scrollTop = opts && opts.scroll === 'top' ? 0 : keep;
  }

  function ccHtml(stepId) {
    if (!ui.cc) return `<div class="rowbtns"><button type="button" id="luRead">READ CAMERA FROM CONTROL CENTER</button></div><p class="hint">If Control Center is not connected, tick the boxes yourself. You can still go on.</p>`;
    if (ui.cc.error) return `<p class="fail">${esc(ui.cc.error)}</p><div class="rowbtns"><button type="button" id="luRead">TRY AGAIN</button></div>`;
    const want = CC_ROWS[stepId] || [];
    const rows = (ui.cc.proposal.rows || []).filter((r) => want.includes(r.id)).map((r) => {
      if (r.manual || !r.writable) return `<label class="tick"><input type="checkbox" data-manual="${esc(r.id)}"> ${esc(r.label)} — set this on the camera</label>`;
      return `<label class="tick"><input type="checkbox" data-apply="${esc(r.id)}" checked> ${esc(r.label)}: ${esc(r.currentLabel)} → ${esc(r.proposedLabel)}</label>`;
    }).join('');
    const wantAct = CC_ACTIONS[stepId] || [];
    const actions = (ui.cc.proposal.actions || []).filter((a) => wantAct.includes(a.id)).map((a) => a.manual
      ? `<span class="hint">${esc(a.label)} is not on this camera from Control Center.</span>`
      : `<button type="button" data-exec="${esc(a.op)}">${esc(a.label)}</button>`).join(' ');
    const apply = rows.includes('data-apply') ? '<button type="button" id="luApply">APPLY CHECKED</button>' : '';
    return `<div>${rows}</div><div class="rowbtns">${apply}${actions}<button type="button" id="luRead">READ AGAIN</button></div>`;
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

  panel.addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (!b || !ui.session) return;
    if (b.id === 'luNext') act('next');
    else if (b.id === 'luBack') act('back');
    else if (b.id === 'luSkip') act('skip');
    else if (b.id === 'luFail') act('fail');
    else if (b.id === 'luClose') closeSession();
    else if (b.id === 'luReset') applyStep();
    else if (b.id === 'luSave') saveReport();
    else if (b.id === 'luRead') readCc();
    else if (b.id === 'luApply') applyChecked();
    else if (b.id === 'luFreeze') doFreeze();
    else if (b.id === 'luClearFreeze') { ui.freeze = null; if (ui.session) ui.session.referenceFrozen = false; const h = host(); if (h) h.redraw(); render(); }
    else if (b.id === 'luSplit') { ui.split = !ui.split; const h = host(); if (h) h.redraw(); render(); }
    else if (b.id === 'luSaveTol') {
      const tolerances = {};
      panel.querySelectorAll('[data-tol]').forEach((x) => { tolerances[x.dataset.tol] = Number(x.value); });
      L.patchSession(ui.session, { tolerances });
      rememberTolerances(ui.session.tolerances);
      const n = panel.querySelector('#luSaved'); if (n) n.textContent = 'Saved as your starting points for the next lineup.';
    }
    else if (b.id === 'luOpen') fetch('/api/scopes/lineup/folder', { method: 'POST' });
    else if (b.dataset.place) { ui.place = b.dataset.place; render(); }
    else if (b.dataset.box) { ui.selected = Number(b.dataset.box); render(); }
    else if (b.dataset.nudge) nudge(b.dataset.nudge);
    else if (b.dataset.exec) runExec(b.dataset.exec, b.textContent);
  });
  panel.addEventListener('change', (e) => {
    const t = e.target; if (!ui.session) return;
    if (t.matches('[data-check]')) {
      const key = tickKey();
      const cur = { ...(ui.ticks[key] || {}) };
      if (t.checked) cur[t.dataset.check] = true; else delete cur[t.dataset.check];
      ui.ticks[key] = cur;
      return;
    }
    if (t.matches('[data-tol]')) {
      const tolerances = {};
      panel.querySelectorAll('[data-tol]').forEach((x) => { tolerances[x.dataset.tol] = Number(x.value); });
      L.patchSession(ui.session, { tolerances });
      refreshMeasures();
      return;
    }
    if (t.id === 'luRefLive') { L.patchSession(ui.session, { referenceId: t.value }); render(); }
    if (t.id === 'luCrossLive') { L.patchSession(ui.session, { crossing: t.value }); applyStep(); }
  });
  panel.addEventListener('input', (e) => {
    if (e.target.id === 'luIris' && ui.session) ui.iris[tickKey()] = e.target.value;
  });

  async function saveReport() {
    if (!ui.session) return;
    const h = host();
    const report = L.buildReport(ui.session, { preview: h ? h.get().preview : true, at: stamp() });
    const r = await fetch('/api/scopes/lineup/report', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ report }) }).then((x) => x.json());
    const note = panel.querySelector('#luSaved');
    if (!note) return;
    if (r.error) { note.textContent = r.error; return; }
    note.innerHTML = `Saved ${esc(r.json)} and ${esc(r.pdf)} in ${esc(r.folder)}. <button type="button" id="luOpen">SHOW THE FOLDER</button>`;
  }

  function currentCam() {
    const cam = L.currentCamera(ui.session);
    return cam || { id: '', instance: 'ptz', name: '' };
  }

  async function readCc() {
    const cam = currentCam();
    ui.cc = { error: '' };
    render();
    const r = await fetch('/api/scopes/lineup/cc/read', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ cam: cam.id, instance: cam.instance || 'ptz' }) }).then((x) => x.json());
    ui.cc = r.error ? { error: r.error, proposal: null } : r;
    if (ui.cc.proposal && ui.session) {
      const key = tickKey();
      ui.ticks[key] = { ...(ui.ticks[key] || {}), ...L.ticksFromProposal(L.currentStepId(ui.session), ui.cc.proposal) };
    }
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

  function pictureClientRect() {
    const h = host();
    if (h && h.pictureRect) {
      const r = h.pictureRect();
      if (r && r.width > 8 && r.height > 8) return r;
    }
    const pic = document.querySelector('.pnl[data-k="pic"]');
    return pic ? pic.getBoundingClientRect() : null;
  }

  function placeAt(ev) {
    if (!ui.place || !ui.session) return;
    const b = pictureClientRect();
    if (!b) return;
    if (ev.clientX < b.left || ev.clientX > b.left + b.width || ev.clientY < b.top || ev.clientY > b.top + b.height) return;
    const x = (ev.clientX - b.left) / b.width - 0.04;
    const y = (ev.clientY - b.top) / b.height - 0.04;
    let samples = (ui.session.samples || []).slice();
    if (ui.place === 'chip') {
      const n = samples.filter((s) => s.kind === 'chip').length + 1;
      samples.push({ id: `chip${n}`, kind: 'chip', name: `colour ${n}`, x, y, w: 0.08, h: 0.08 });
    } else {
      samples = samples.filter((s) => s.kind !== ui.place);
      samples.push({ id: ui.place, kind: ui.place, name: ui.place, x, y, w: 0.08, h: 0.08 });
    }
    L.patchSession(ui.session, { samples });
    ui.place = null;
    ui.selected = ui.session.samples.length - 1;
    const h = host(); if (h) h.redraw();
    render();
  }

  function reportSummary(rep) {
    const cams = (rep.cameras || []).map((c) => `${esc(c.name || c.id)} (${esc(c.role || 'camera')})`).join(', ') || 'No cameras';
    const steps = (rep.steps || []).map((s) => {
      const when = s.at && typeof s.at === 'object' ? (s.at.local || s.at.iso || '') : (s.at || '');
      const nums = s.measures && Array.isArray(s.measures.rows)
        ? s.measures.rows.filter((row) => row.pct != null && Number.isFinite(Number(row.pct))).map((row) => `${row.label} ${Number(row.pct).toFixed(1)}%`).join(', ')
        : '';
      return `<div class="measure"><span>${esc(s.title || s.stepId)} · ${esc(s.cameraName || '')}${when ? ' · ' + esc(when) : ''}</span><b> ${esc(s.result || '')}</b></div>${nums ? `<p class="hint">${esc(nums)}</p>` : ''}`;
    }).join('') || '<p class="hint">No step was marked.</p>';
    return `<p>${esc(rep.showName || 'No show name')} · ${esc(rep.operator || '')}</p>
      <p>${esc(rep.preset || '')} · ${esc(rep.chartLabel || '')} · ${esc(rep.standardLabel || '')} · crossing ${esc(rep.crossing)}%</p>
      <p>${cams}</p>${steps}<p class="hint">Read only. This does not start a live lineup. ${esc(rep.note || '')}</p>`;
  }

  async function showSaved(name) {
    const sum = $('#luRepSum'); if (!sum) return;
    const r = await fetch(`/api/scopes/lineup/file?name=${encodeURIComponent(name)}`).then((x) => x.json());
    try { sum.innerHTML = reportSummary(L.readReport(r)); }
    catch (e) { sum.textContent = e.message; }
  }

  async function openSaved() {
    if (start.open) { start.returnValue = ''; start.close(); }
    const body = $('#luReportBody');
    const r = await fetch('/api/scopes/lineup/reports').then((x) => x.json());
    const jsons = (r.reports || []).filter((n) => n.endsWith('.json'));
    if (!jsons.length) {
      body.innerHTML = `<p>No saved lineup yet.</p><p class="hint">${esc(r.folder || '')}</p>`;
    } else {
      body.innerHTML = `<label>Report<select id="luRepPick">${jsons.map((n) => `<option value="${esc(n)}">${esc(n)}</option>`).join('')}</select></label><div id="luRepSum"></div><p class="hint">${esc(r.folder || '')}</p>`;
      const pick = $('#luRepPick');
      pick.addEventListener('change', () => showSaved(pick.value));
      showSaved(pick.value);
    }
    if (!reportDlg.open) reportDlg.showModal();
  }

  reportDlg.addEventListener('close', () => {
    if (!ui.session && !start.open) start.showModal();
  });

  function draftSession() {
    return {
      preset: (start.querySelector('input[name=luPre]:checked') || {}).value,
      chart: chart(),
      standard: (start.querySelector('input[name=luStd]:checked') || {}).value,
      crossing: $('#luCross').value,
      cameras: cameraChoices(),
      referenceId: $('#luRef').value,
      ackColorChecker: $('#luAck').checked,
      showName: $('#luShow').value,
      operator: $('#luOp').value,
      tolerances: savedTolerances() || undefined,
    };
  }

  $('#btnLineup').addEventListener('click', () => {
    if (ui.session) { panel.hidden = false; placePanel(); const n = panel.querySelector('#luNext'); if (n) n.focus(); return; }
    const note = $('#luTolNote');
    if (note) note.textContent = savedTolerances()
      ? 'Your saved starting points will be used. You can change them during the lineup. They are not a factory limit.'
      : 'Default starting points. You can change them during the lineup. They are not a factory limit.';
    fillRef(); showErr(''); start.showModal();
  });
  start.addEventListener('change', (e) => {
    if (e.target.name === 'luChart') {
      const poor = chart() === 'colorchecker';
      $('#luChartWarn').hidden = !poor; $('#luAckWrap').hidden = !poor;
    }
    fillRef();
  });
  start.addEventListener('input', (e) => { if (e.target.id === 'luCams' || (e.target.closest && e.target.closest('#luCcCams'))) fillRef(); });
  start.querySelector('form').addEventListener('submit', (e) => {
    const btn = e.submitter;
    if (!btn || btn.value !== 'start') return;
    try { L.startSession(draftSession()); showErr(''); }
    catch (err) { e.preventDefault(); showErr(err.message); }
  });
  $('#luFromCc').addEventListener('click', async () => {
    const r = await fetch('/api/scopes/lineup/cc/cameras').then((x) => x.json());
    const note = $('#luCcNote');
    if (!r.connected) { note.textContent = r.error || 'Control Center is not connected. Type the names.'; $('#luCcCams').innerHTML = ''; fillRef(); return; }
    note.textContent = r.cameras.length ? 'Edit a name or untick a camera.' : 'Control Center has no cameras. Type the names.';
    $('#luCcCams').innerHTML = r.cameras.map((c) => `<label class="tick"><input type="checkbox" value="${esc(c.id)}" data-name="${esc(c.name)}" data-instance="${esc(c.instance)}" checked><input type="text" value="${esc(c.name)}" maxlength="40" aria-label="Camera name"></label>`).join('');
    fillRef();
  });
  $('#luCcCams').addEventListener('change', fillRef);
  $('#luOpenSaved').addEventListener('click', () => openSaved());
  $('#luReportFolder').addEventListener('click', () => fetch('/api/scopes/lineup/folder', { method: 'POST' }));
  start.addEventListener('close', () => {
    const go = start.returnValue === 'start';
    start.returnValue = '';
    if (!go) return;
    try { openSession(draftSession()); }
    catch (err) {
      const msg = $('#msg'); if (msg) { msg.hidden = false; msg.innerHTML = `<h3>Lineup</h3><div>${esc(err.message)}</div>`; }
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

  window.addEventListener('resize', () => { if (ui.session) placePanel(); });

  setInterval(() => {
    if (!ui.session || !panel.querySelector('#luMeasures')) return;
    try { refreshMeasures(); } catch { /* analysis buffer not ready yet */ }
  }, 500);

  setInterval(async () => {
    try {
      const r = await fetch(`/api/scopes/lineup/trigger?since=${ui.since}`).then((x) => x.json());
      for (const ev of r.events || []) { ui.since = ev.id; if (ui.session && ev.action) act(ev.action); }
    } catch { /* scopes server still starting */ }
  }, 700);

  window.__lineup = { ui, act, openSession, closeSession, live };
})();
