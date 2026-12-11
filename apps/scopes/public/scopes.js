// Standalone scopes page (public/scopes.html). Not a Control Center tab.
// Transport: WebSocket /api/scopes/ws?src=<key> (lib/stream-relay.js): the camera's H.264 access units, untouched.
// Decode paths, best first:
//   WEBCODECS  VideoDecoder (hardware where the browser has it) -> VideoFrame.copyTo() I420 / NV12 planes -> exact Y′
//   MSE        the same access units wrapped as fragmented MP4 -> hidden <video> -> RGB picture (public/scopes-mse.js)
//   JPEG       camera snapshots through this app (/api/scopes/cameras/:id/snapshot), ~2 fps, cameras only
// WebCodecs needs a secure context (https:// or http://localhost); on plain http://<pi-address> the page uses MSE.
(function () {
  'use strict';
  const $ = (s) => document.querySelector(s);
  const Q = new URLSearchParams(location.search);
  const preferLive = Q.get('prefer') === 'live' || Q.get('prefer') === 'ndi' || /\/lightning(?:\.html)?$/.test(location.pathname);
  const LS = (k, v) => { const key = `cc.scopes.${k}`; if (v === undefined) return localStorage.getItem(key); if (v === null) localStorage.removeItem(key); else localStorage.setItem(key, String(v)); return v; };
  if (Q.get('embed')) document.body.classList.add('embed');
  const BENCH = Q.get('bench') === '1'; // draw cost includes the GPU (1-pixel readback per frame)
  const M = window.ScopesMath;

  // ---------- state ----------
  const ALL_SCOPES = 'pic,wfm,parade,vec,ltng';
  // Older builds saved a four-scope default and left Diamond closed. That saved set is the old default, so open all five once.
  if (!Q.get('show') && (!LS('show') || LS('show') === 'pic,wfm,parade,vec')) LS('show', ALL_SCOPES);
  const st = {
    src: Q.get('src') || LS('src') || '', mode: Q.get('mode') || LS('mode') || 'auto', range: LS('range') || 'auto',
    show: new Set((Q.get('show') || LS('show') || ALL_SCOPES).split(',').filter(Boolean)),
    view: Number(Q.get('view') || LS('view') || 0), gain: Number(LS('gain') || 1), vgain: Number(LS('vgain') || 1), zebra: Number(LS('zebra') || 95),
    fc: LS('fc') || 'arri', guides: new Set((LS('guides') || 'action,title,cross').split(',').filter(Boolean)),
    playing: true, solo: null, cfg: null, active: '', sources: [],
    filter: 0, xform: 0, vLo: -0.1, vHi: 1.1, wfmGain: 1, matrixMode: 'auto',
  };
  const stats = { drawn: 0, decoded: 0, skipped: 0, bytes: 0, resets: 0, decodeMs: [], drawMs: [], uploadMs: [], latMs: [], winStart: performance.now(), fps: 0, kbps: 0, offset: 0, rtt: Infinity, lastLat: null };
  const push = (a, v, n = 60) => { a.push(v); if (a.length > n) a.shift(); };
  const avg = (a) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : NaN);

  // ---------- GL ----------
  const glCanvas = $('#gl'); const ov = $('#ov'); const octx = ov.getContext('2d');
  let G = null;
  try { G = new window.ScopesGL(glCanvas, { preserve: true, analysisWidth: Number(Q.get('aw')) || Number(LS('aw')) || 640 }); } catch (e) { showMsg('WebGL2 unavailable', `${e.message}. The scopes need WebGL 2 (Safari 15+, Chrome 56+, Firefox 51+).`); }
  let rects = {}; let dirty = true; let overlayDirty = true; let scopeDock = null;
  function layout() {
    const stage = $('#stage'); const dpr = window.devicePixelRatio || 1; const W = stage.clientWidth; const H = stage.clientHeight;
    const nw = Math.max(1, Math.round(W * dpr)); const nh = Math.max(1, Math.round(H * dpr));
    for (const c of [glCanvas, ov]) { if (c.width !== nw || c.height !== nh) { c.width = nw; c.height = nh; } }
    if (!scopeDock) document.querySelectorAll('.pnl').forEach((p) => { p.hidden = !st.show.has(p.dataset.k); });
    const vis = [...document.querySelectorAll('.pnl')].filter((p) => !p.hidden);
    if (!scopeDock) {
      const n = vis.length; $('#panels').style.setProperty('--cols', String(n <= 1 ? 1 : n === 2 ? 2 : W > 1500 && n === 3 ? 3 : 2));
      $('#panels').classList.toggle('solo', !!st.solo && st.show.has(st.solo));
    }
    document.querySelectorAll('.pnl').forEach((p) => p.classList.toggle('max', p.dataset.k === st.solo));
    // Row unit stays the dock default (30 px). The stage scrolls vertically when the grid is taller
    // than the window. The GL / overlay canvases stay viewport-sized (sticky), so a taller page
    // does not allocate a giant buffer. --stage-vh sizes those canvases to the visible port.
    stage.style.setProperty('--stage-vh', `${H}px`);
    const sb = stage.getBoundingClientRect(); rects = {};
    for (const p of vis) {
      if (p.offsetParent === null) continue;
      const box = p.querySelector('.dk-body') || p;
      const b = box.getBoundingClientRect(); let r = [(b.left - sb.left) * dpr, (b.top - sb.top) * dpr, b.width * dpr, b.height * dpr];
      const k = p.dataset.k;
      if (k === 'pic') { const ar = st.cfg ? st.cfg.width / st.cfg.height : 16 / 9; r = fit(r, ar); }
      if (k === 'vec') r = fit(r, 1);
      if (k === 'ltng') r = fit(r, 1);
      rects[k] = r.map(Math.round);
    }
    dirty = true; overlayDirty = true;
  }
  const fit = ([x, y, w, h], ar) => { if (w / h > ar) { const nw = h * ar; return [x + (w - nw) / 2, y, nw, h]; } const nh = w / ar; return [x, y + (h - nh) / 2, w, nh]; };
  function drawOverlay() {
    overlayDirty = false; octx.clearRect(0, 0, ov.width, ov.height);
    const dpr = window.devicePixelRatio || 1; const full = G ? G.effFull : false;
    const extra = window.__scopesGrat || {};
    for (const k of ['wfm', 'parade', 'vec', 'ltng']) if (rects[k]) M.drawGraticule(octx, k, rects[k], { full, dpr, vgain: st.vgain, skin: extra.skin !== false, iq: !!extra.iq, bars: extra.bars || 'both', vLo: extra.vLo, vHi: extra.vHi, barsFixed: !!extra.barsFixed });
    if (rects.pic && st.view === 1) { /* the key is the HTML strip on the left of the frame */ }
    if (rects.pic) drawGuides(octx, rects.pic, dpr);
    if (window.__scopesDrawExtra) window.__scopesDrawExtra(octx, rects, dpr);
  }
  function drawGuides(ctx, r, dpr) {
    if (!st.guides.size) return;
    const [x, y, w, h] = r;
    ctx.save();
    ctx.lineWidth = Math.max(1, dpr);
    ctx.font = `${Math.round(9 * dpr)}px ui-monospace, Menlo, monospace`;
    ctx.fillStyle = 'rgba(255,255,255,0.75)';
    ctx.strokeStyle = 'rgba(255,255,255,0.55)';
    const box = (pct, label) => {
      const ix = w * pct; const iy = h * pct;
      ctx.setLineDash([4 * dpr, 3 * dpr]);
      ctx.strokeRect(x + ix, y + iy, w - 2 * ix, h - 2 * iy);
      ctx.setLineDash([]);
      ctx.fillText(label, x + ix + 4 * dpr, y + iy + 12 * dpr);
    };
    // SMPTE: action safe is the outer box, 90% of the frame (5% margin).
    // Title safe is the inner box, 80% of the frame (10% margin).
    if (st.guides.has('action')) box(0.05, 'ACTION 90%');
    if (st.guides.has('title')) box(0.10, 'TITLE 80%');
    if (st.guides.has('cross')) {
      ctx.setLineDash([]);
      ctx.beginPath();
      const cx = x + w / 2; const cy = y + h / 2; const s = 14 * dpr;
      ctx.moveTo(cx - s, cy); ctx.lineTo(cx + s, cy);
      ctx.moveTo(cx, cy - s); ctx.lineTo(cx, cy + s);
      ctx.stroke();
    }
    ctx.restore();
  }
  let layoutRaf = 0;
  const requestLayout = () => { if (layoutRaf) return; layoutRaf = requestAnimationFrame(() => { layoutRaf = 0; layout(); }); };
  if (window.ResizeObserver) new ResizeObserver(requestLayout).observe($('#stage'));
  window.addEventListener('resize', requestLayout);
  $('#stage').addEventListener('scroll', requestLayout, { passive: true });

  // ---------- controls ----------
  function applyOpts() {
    if (!G) return;
    const full = st.range === 'full' ? true : st.range === 'legal' ? false : !!(st.cfg && st.cfg.fullRange);
    const mxPick = st.matrixMode || 'auto';
    let mx = st.cfg && st.cfg.colour && [5, 6].includes(st.cfg.colour.matrix) ? 1 : 0;
    if (mxPick === '601') mx = 1; else if (mxPick === '709') mx = 0; else if (mxPick === '2020') mx = 2;
    G.set({ full, gain: st.gain, vgain: st.vgain, view: st.view, zebra: st.zebra, matrix: mx, fc: st.fc || 'arri', filter: st.filter ? 1 : 0, xform: st.xform ? 1 : 0, vLo: st.vLo, vHi: st.vHi, wfmGain: st.wfmGain || 1 });
    dirty = true; overlayDirty = true;
  }
  function syncUi() {
    document.querySelectorAll('[data-show]').forEach((b) => b.setAttribute('aria-pressed', String(st.show.has(b.dataset.show))));
    document.querySelectorAll('[data-view]').forEach((b) => b.setAttribute('aria-pressed', String(Number(b.dataset.view) === st.view)));
    $('#range').value = st.range; $('#gain').value = st.gain; $('#vgain').value = String(st.vgain); $('#mode').value = st.mode; $('#zebra').value = st.zebra;
    $('#btnPlay').setAttribute('aria-pressed', String(st.playing)); $('#btnPlay').textContent = st.playing ? 'LIVE' : 'STOPPED';
    const lg = $('#legend'); lg.hidden = st.view !== 1;
    const bands = (M.falseBands ? M.falseBands(st.fc) : M.FALSE_COLOR).filter((b) => b.label).slice().reverse();
    const mark = (b) => (b.tick !== undefined ? b.tick : Math.round(b.hi > 400 ? b.lo : b.hi));
    lg.innerHTML = bands.map((b) => `<span title="${b.label}"><b>${mark(b)}</b><i style="background:rgb(${b.rgb.map((v) => Math.round(v * 255)).join(',')})"></i></span>`).join('');
    const fc = $('#fcMode'); if (fc) fc.value = st.fc || 'arri';
    document.querySelectorAll('[data-guide]').forEach((b) => b.setAttribute('aria-pressed', String(st.guides.has(b.dataset.guide))));
  }
  $('#showGrp').addEventListener('click', (e) => {
    const b = e.target.closest('[data-show]'); if (!b) return; const k = b.dataset.show;
    if (st.show.has(k)) { if (st.show.size <= 1) return; st.show.delete(k); if (scopeDock) scopeDock.close(k); }
    else { st.show.add(k); if (scopeDock) scopeDock.reopen(k); }
    LS('show', [...st.show].join(',')); syncUi(); layout();
  });
  $('#viewGrp').addEventListener('click', (e) => { const b = e.target.closest('[data-view]'); if (!b) return; st.view = Number(b.dataset.view); LS('view', st.view); if (st.view && !st.show.has('pic')) { st.show.add('pic'); if (scopeDock) scopeDock.reopen('pic'); layout(); } syncUi(); applyOpts(); });
  document.querySelector('.pnl[data-k=pic]').addEventListener('click', (e) => {
    const b = e.target.closest('[data-guide]'); if (!b) return;
    const k = b.dataset.guide;
    if (st.guides.has(k)) st.guides.delete(k); else st.guides.add(k);
    LS('guides', [...st.guides].join(','));
    syncUi(); overlayDirty = true;
  });
  const fcSel = $('#fcMode'); if (fcSel) fcSel.addEventListener('change', (e) => { st.fc = e.target.value; LS('fc', st.fc); syncUi(); applyOpts(); });
  $('#range').addEventListener('change', (e) => { st.range = e.target.value; LS('range', st.range); applyOpts(); });
  $('#gain').addEventListener('input', (e) => { st.gain = Number(e.target.value); LS('gain', st.gain); applyOpts(); });
  $('#vgain').addEventListener('change', (e) => { st.vgain = Number(e.target.value); LS('vgain', st.vgain); applyOpts(); });
  $('#zebra').addEventListener('change', (e) => { st.zebra = Math.max(50, Math.min(109, Number(e.target.value) || 95)); LS('zebra', st.zebra); applyOpts(); });
  $('#mode').addEventListener('change', (e) => { st.mode = e.target.value; LS('mode', st.mode); start(); });
  $('#src').addEventListener('change', (e) => { st.src = e.target.value; LS('src', st.src); announce(); start(); });
  $('#btnPlay').addEventListener('click', () => { st.playing = !st.playing; syncUi(); if (st.playing) start(); else stop(); });
  // double-click (or double-tap) a panel: that scope alone; again: back to the grid
  $('#stage').addEventListener('dblclick', (e) => {
    const sb = $('#stage').getBoundingClientRect(); const dpr = window.devicePixelRatio || 1; const x = (e.clientX - sb.left) * dpr; const y = (e.clientY - sb.top) * dpr;
    if (st.solo) st.solo = null; else for (const [k, r] of Object.entries(rects)) if (x >= r[0] && x <= r[0] + r[2] && y >= r[1] && y <= r[1] + r[3]) st.solo = k;
    layout();
  });
  for (const p of document.querySelectorAll('.pnl')) p.style.pointerEvents = 'auto';
  // pause while hidden (saves the camera's stream slot and the Pi's bandwidth); resume on return
  document.addEventListener('visibilitychange', () => { if (document.hidden) { if (session) stop(true); } else if (st.playing && !session) start(); });
  function announce() { if (window.parent && window.parent !== window) window.parent.postMessage({ type: 'scopes-src', src: st.src }, location.origin); }
  window.addEventListener('message', (e) => {
    if (e.origin !== location.origin || !e.data || e.data.type !== 'scopes') return;
    if (typeof e.data.src === 'string' && e.data.src) { st.src = e.data.src; LS('src', st.src); const sel = $('#src'); if ([...sel.options].some((o) => o.value === st.src)) sel.value = st.src; announce(); }
    if (e.data.visible === false) stop(true);
    else if (e.data.src) { if (st.playing) start(); }
    else if (st.playing) start();
  });

  function showMsg(title, html) { const m = $('#msg'); if (!title) { m.hidden = true; return; } m.innerHTML = `<h3>${title}</h3><div>${html}</div>`; m.hidden = false; }
  function note(t) { const n = $('#note'); n.textContent = t || ''; n.hidden = !t; }
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

  // ---------- sources ----------
  let livePreferApplied = false;
  // Desktop Video first. Empty groups with no explanation are omitted (no mock-fixture group).
  function sourceMenu(sources, opts) {
    return (window.ScopesSources && window.ScopesSources.sourceMenu(sources, opts)) || '<option value="">no sources</option>';
  }
  async function loadSources() {
    const first = !st.sources.length;
    const r = await fetch('/api/scopes/sources').then((x) => x.json());
    st.sources = r.sources; st.settings = r.settings; st.ndi = r.ndi || null; st.mock = !!r.mock;
    const sel = $('#src');
    sel.innerHTML = sourceMenu(r.sources, { decklinkError: r.decklinkError });
    if (first) {
      if (!r.sources.some((s) => s.key === st.src)) st.src = (r.sources.find((s) => s.kind === 'camera' && s.ok) || r.sources[0] || {}).key || '';
      // The embedded SCOPES tab prefers a Desktop Video ingest when one is already pushing.
      if (!livePreferApplied && preferLive) {
        livePreferApplied = true;
        const live = window.ScopesSources ? window.ScopesSources.preferLiveSource(r.sources) : null;
        const cur = r.sources.find((s) => s.key === st.src);
        if (live && (!cur || (cur.via !== 'decklink' && cur.via !== 'sidecar'))) { st.src = live.key; LS('src', st.src); }
      }
    }
    if ([...sel.options].some((o) => o.value === st.src)) sel.value = st.src;
    if (first) announce();
    return r;
  }

  // ---------- session (one per source / mode) ----------
  let session = null;
  function stop(keepPlaying) {
    const s = session; session = null; if (!s) return;
    s.closed = true; clearInterval(s.pingT); clearInterval(s.jpegT); clearTimeout(s.retryT);
    try { s.ws && s.ws.close(); } catch { /* */ }
    try { if (s.dec && s.dec.state !== 'closed') s.dec.close(); } catch { /* */ }
    if (s.mse) s.mse.reset();
    if (pending) { try { pending.frame.close(); } catch { /* */ } pending = null; }
    if (!keepPlaying) note('');
  }
  const canWebCodecs = () => typeof window.VideoDecoder === 'function' && window.isSecureContext;
  function start() {
    stop(true); showMsg(null); if (!st.playing || !st.src) return;
    const src = st.sources.find((s) => s.key === st.src) || { key: st.src, kind: '' };
    const s = { src, closed: false, path: null, waitKey: true, meta: new Map() }; session = s;
    st.active = st.src; st.cfg = null; resetStats();
    const camId = src.camId || (src.key.startsWith('cam:') ? src.key.slice(4) : null);
    let mode = st.mode;
    if (mode === 'auto') mode = !src.ok && camId ? 'jpeg' : canWebCodecs() ? 'webcodecs' : (window.MediaSource || window.ManagedMediaSource) ? 'mse' : camId ? 'jpeg' : 'none';
    if (mode === 'webcodecs' && !canWebCodecs()) {
      const why = typeof window.VideoDecoder !== 'function' && window.isSecureContext ? 'This browser has no WebCodecs VideoDecoder.' : `WebCodecs needs a secure context (https:// or http://localhost); this page is ${esc(location.origin)}.`;
      if (st.mode === 'webcodecs') { showMsg('WebCodecs unavailable', `${why} Choose DECODE: AUTO to use the MSE fallback${camId ? ' or JPEG snapshots' : ''}.`); return; }
    }
    if (mode === 'none') { showMsg('No H.264 decoder in this browser', 'Neither WebCodecs (needs https:// or localhost) nor Media Source Extensions are available. Pick a camera source to use JPEG snapshots, or open this page in Chrome / Edge / Safari 16.4+ / Firefox 130+.'); return; }
    s.path = mode;
    if (mode === 'webcodecs' && !window.isSecureContext) note('');
    if (mode === 'mse' && !canWebCodecs()) note(`MSE fallback (RGB picture): WebCodecs needs https:// or localhost for exact Y′ values${window.isSecureContext ? '' : ` — this page is ${location.protocol}//${location.host}`}.`);
    if (mode === 'jpeg') { if (!camId) { showMsg('JPEG snapshots are for cameras', 'Pick a camera source, or DECODE: AUTO for this test video.'); return; } startJpeg(s, camId); return; }
    openWs(s);
  }
  function resetStats() { Object.assign(stats, { catchups: 0, drawn: 0, decoded: 0, skipped: 0, bytes: 0, resets: 0, decodeMs: [], drawMs: [], uploadMs: [], latMs: [], winStart: performance.now(), fps: 0, kbps: 0, lastLat: null, frames0: 0, bytes0: 0 }); }
  function openWs(s) {
    const ws = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/api/scopes/ws?src=${encodeURIComponent(s.src.key)}`);
    ws.binaryType = 'arraybuffer'; s.ws = ws;
    ws.onopen = () => { const ping = () => ws.readyState === 1 && ws.send(JSON.stringify({ type: 'ping', t: Date.now() })); ping(); s.pingT = setInterval(ping, 2000); };
    ws.onmessage = (ev) => {
      if (s.closed) return;
      if (typeof ev.data === 'string') {
        const m = JSON.parse(ev.data);
        if (m.type === 'config') onConfig(s, m);
        else if (m.type === 'format') onFormat(m);
        else if (m.type === 'status') onStatus(s, m);
        else if (m.type === 'pong') onPong(m);
        else if (window.__scopesOnText) window.__scopesOnText(m);
        return;
      }
      onAu(s, ev.data);
    };
    ws.onclose = () => { clearInterval(s.pingT); if (!s.closed && session === s) { note('Stream connection lost — reconnecting…'); s.retryT = setTimeout(() => { if (session === s) start(); }, 1500); } };
  }
  function onPong(m) { const t1 = Date.now(); const rtt = t1 - m.t; if (rtt <= stats.rtt * 1.5 || rtt < 20) { stats.rtt = Math.min(rtt, stats.rtt); stats.offset = m.server - (m.t + rtt / 2); } }
  function onStatus(s, m) {
    if (m.state === 'error') showMsg(m.auth ? 'Camera login rejected' : 'Stream error', `${esc(m.error)}${m.auth ? '<br>Check the camera login on the PTZ CAMERAS tab (or under ⚙ INPUTS; factory default admin / 12345).' : ''}<br><small>Retrying…</small>`);
    else if (m.state === 'connecting') note('Connecting to the stream…');
    else if (m.state === 'playing') { showMsg(null); note(s.path === 'mse' && !canWebCodecs() ? $('#note').textContent : ''); }
  }
  const b64 = (t) => Uint8Array.from(atob(t), (c) => c.charCodeAt(0));
  function onFormat(m) {
    const prev = st.cfg || {};
    const width = m.width || prev.width; const height = m.height || prev.height;
    const changed = width !== prev.width || height !== prev.height || (m.fps && m.fps !== prev.fps) || (m.scan && m.scan !== prev.scan);
    st.cfg = { ...prev, width, height, fps: m.fps || prev.fps, scan: m.scan || prev.scan || '', modeName: m.mode || prev.modeName || '' };
    if (changed && width && height) layout();
  }
  async function onConfig(s, cfg) {
    st.cfg = cfg; applyOpts(); layout();
    const desc = b64(cfg.description);
    if (s.path === 'webcodecs') {
      const conf = { codec: cfg.codec, description: desc, codedWidth: cfg.codedWidth || cfg.width, codedHeight: cfg.codedHeight || cfg.height, optimizeForLatency: true, hardwareAcceleration: 'no-preference' };
      let ok = false; try { ok = (await VideoDecoder.isConfigSupported(conf)).supported; } catch { ok = false; }
      if (s.closed) return;
      if (!ok) {
        if (st.mode === 'auto' && (window.MediaSource || window.ManagedMediaSource)) { s.path = 'mse'; note(`WebCodecs cannot decode ${cfg.codec} here; using the MSE fallback.`); }
        else { showMsg('Codec not supported', `This browser's WebCodecs cannot decode ${esc(cfg.codec)} (${cfg.width}×${cfg.height}).`); return; }
      } else {
        s.conf = conf; makeDecoder(s); return;
      }
    }
    if (s.path === 'mse') {
      if (!window.ScopesMse.MsePlayer.supported(cfg.codec)) { showMsg('Codec not supported', `Media Source Extensions in this browser cannot play ${esc(cfg.codec)}.`); return; }
      const v = $('#vid');
      if (!s.mse) { s.mse = new window.ScopesMse.MsePlayer(v, { onError: (e) => note(e) }); hookVideo(s, v); }
      s.mse.configure(cfg, desc);
    }
  }
  function makeDecoder(s) {
    try { if (s.dec && s.dec.state !== 'closed') s.dec.close(); } catch { /* */ }
    s.waitKey = true;
    s.dec = new VideoDecoder({
      output: (frame) => onFrame(s, frame),
      error: (e) => { if (s.closed) return; stats.resets++; note(`Decoder error (${e.message}); waiting for the next key frame`); setTimeout(() => { if (!s.closed) makeDecoder(s); }, 50); },
    });
    s.dec.configure(s.conf);
  }
  function onAu(s, buf) {
    const dv = new DataView(buf); const flags = dv.getUint8(1); const serverMs = dv.getFloat64(4, true); const pts = dv.getFloat64(12, true);
    const key = !!(flags & 1); const catchup = !!(flags & 2); const replay = !!(flags & 4);
    const data = new Uint8Array(buf, 20); stats.bytes += data.length;
    if (s.path === 'webcodecs') {
      const d = s.dec; if (!d || d.state !== 'configured') return;
      if (s.waitKey && !key) return; s.waitKey = false;
      if (d.decodeQueueSize > 6) { stats.skipped++; return; }
      s.meta.set(pts, { serverMs, catchup, replay, t: performance.now() }); if (s.meta.size > 120) s.meta.delete(s.meta.keys().next().value);
      try { d.decode(new EncodedVideoChunk({ type: key ? 'key' : 'delta', timestamp: pts, data })); } catch (e) { s.waitKey = true; }
    } else if (s.path === 'mse' && s.mse) {
      s.mse.push(key, pts, data, { serverMs, replay, t: performance.now() });
    }
  }
  // ---------- frames -> GL ----------
  let pending = null; let busy = false;
  function onFrame(s, frame) {
    const m = s.meta.get(frame.timestamp); if (m) s.meta.delete(frame.timestamp);
    stats.decoded++; if (m) { const dt = performance.now() - m.t; push(stats.decodeMs, dt); if (!m.catchup && !m.replay && dt > 400) s.behind = true; }
    if (s.closed || (m && m.catchup)) { frame.close(); return; }
    if (pending) { pending.frame.close(); stats.skipped++; }
    pending = { frame, m: m || null, s };
  }
  let planeBuf = null;
  async function drawPending() {
    const p = pending; pending = null; busy = true;
    const t0 = performance.now(); const f = p.frame;
    try {
      const fmt = f.format; const w = f.visibleRect ? f.visibleRect.width : f.codedWidth; const h = f.visibleRect ? f.visibleRect.height : f.codedHeight;
      if (fmt === 'I420' || fmt === 'NV12' || fmt === 'I420A') {
        const size = f.allocationSize(); if (!planeBuf || planeBuf.length < size) planeBuf = new Uint8Array(size);
        const layout = await f.copyTo(planeBuf);
        G.uploadPlanes({ format: fmt === 'NV12' ? 'NV12' : 'I420', width: w, height: h, data: planeBuf, layout });
        p.s.exact = true;
        overlayDirty = true;
      } else { G.uploadImage(f, w, h); p.s.exact = false; } // RGB / opaque GPU frames: the browser's conversion
      const t1 = performance.now(); push(stats.uploadMs, t1 - t0);
      G.render(rects, performance.now() / 1000); if (BENCH) G.sync();
      push(stats.drawMs, performance.now() - t0);
      stats.drawn++;
      if (p.m && !p.m.replay) { const lat = Date.now() + stats.offset - p.m.serverMs; stats.lastLat = lat; push(stats.latMs, lat); }
    } catch (e) { note(`draw: ${e.message}`); } finally { f.close(); busy = false; }
    if (overlayDirty) drawOverlay();
    dirty = false;
  }
  function hookVideo(s, v) {
    const step = (now, md) => {
      if (s.closed) return;
      if (v.videoWidth && G) {
        const t0 = performance.now(); G.uploadImage(v, v.videoWidth, v.videoHeight); G.render(rects, t0 / 1000); if (BENCH) G.sync();
        push(stats.drawMs, performance.now() - t0); stats.drawn++; stats.decoded++;
        const m = md && s.mse ? s.mse.metaFor(md.mediaTime) : null; if (m && !m.replay) { const lat = Date.now() + stats.offset - m.serverMs; stats.lastLat = lat; push(stats.latMs, lat); }
        if (overlayDirty) drawOverlay(); dirty = false;
      }
      if (v.requestVideoFrameCallback) v.requestVideoFrameCallback(step); else requestAnimationFrame(() => step(0, null));
    };
    if (v.requestVideoFrameCallback) v.requestVideoFrameCallback(step); else requestAnimationFrame(() => step(0, null));
  }
  function startJpeg(s, camId) {
    note('JPEG snapshots (~2 fps, the camera\'s JPEG encoder: 8-bit, full range).');
    const img = new Image(); st.cfg = { width: 16, height: 9, fullRange: false };
    const tick = async () => {
      if (s.closed || s.busy) return; s.busy = true;
      try {
        const t0 = performance.now(); const r = await fetch(`/api/scopes/cameras/${encodeURIComponent(camId)}/snapshot?t=${Date.now()}`, { cache: 'no-store' }); if (!r.ok) throw new Error(`snapshot ${r.status}`);
        const blob = await r.blob(); stats.bytes += blob.size; const url = URL.createObjectURL(blob); img.src = url; await img.decode(); URL.revokeObjectURL(url);
        const w = img.naturalWidth || 640; const h = img.naturalHeight || 360;
        if (!st.cfg || st.cfg.width !== w) { st.cfg = { width: w, height: h, fullRange: false, codec: 'jpeg' }; layout(); }
        const t1 = performance.now(); G.uploadImage(img, w, h); G.render(rects, t1 / 1000); push(stats.drawMs, performance.now() - t1); push(stats.latMs, performance.now() - t0); stats.drawn++; stats.decoded++;
        if (overlayDirty) drawOverlay(); showMsg(null);
      } catch (e) { showMsg('No snapshot', esc(e.message)); } finally { s.busy = false; }
    };
    tick(); s.jpegT = setInterval(tick, 500);
  }
  function loop() {
    if (G && pending && !busy) drawPending();
    else if (G && dirty && !busy && G.src && session && session.path !== 'mse') { G.render(rects, performance.now() / 1000); if (overlayDirty) drawOverlay(); dirty = false; }
    else if (overlayDirty) drawOverlay();
    requestAnimationFrame(loop);
  }
  requestAnimationFrame(loop);

  // ---------- readout ----------
  function readout() {
    const now = performance.now(); const secs = (now - stats.winStart) / 1000;
    if (secs >= 1) { stats.fps = (stats.drawn - (stats.frames0 || 0)) / secs; stats.kbps = ((stats.bytes - (stats.bytes0 || 0)) * 8) / secs / 1000; stats.frames0 = stats.drawn; stats.bytes0 = stats.bytes; stats.winStart = now; }
    const s = session; const c = st.cfg || {};
    adapt();
    const f1 = (v) => (Number.isFinite(v) ? v.toFixed(1) : '—'); const f0 = (v) => (Number.isFinite(v) ? Math.round(v) : '—');
    const path = s ? ({ webcodecs: `WEBCODECS${s.exact === false ? ' (RGB)' : ' · exact Y′'}`, mse: 'MSE · RGB', jpeg: 'JPEG' }[s.path] || '—') : 'STOPPED';
    const range = G ? (G.effFull ? 'FULL' : 'LEGAL') + (st.range === 'auto' ? ` (auto${c.fullRange === true ? ', VUI full' : c.fullRange === false ? ', VUI legal' : ''})` : '') : '';
    const rate = (() => {
      const fps = Number(c.fps);
      if (!(fps > 0)) return '';
      const named = [[23.976, '23.98'], [24, '24'], [25, '25'], [29.97, '29.97'], [30, '30'], [50, '50'], [59.94, '59.94'], [60, '60']];
      const hit = named.find(([n]) => Math.abs(fps - n) < 0.05);
      return `${hit ? hit[1] : fps.toFixed(2)}${c.scan === 'i' ? 'i' : 'p'}`;
    })();
    const size = c.width && c.height ? `${c.width}×${c.height}` : '';
    const fmt = document.getElementById('fmt');
    if (fmt) fmt.textContent = size || rate ? [size, rate, c.modeName || ''].filter(Boolean).join('  ') : '—';
    $('#ro').innerHTML = [
      `<span class="mode">${path}</span>`,
      size ? `<span>SIZE <b>${size}</b></span>` : '',
      rate ? `<span>RATE <b>${rate}</b></span>` : '',
      c.codec ? `<span>${esc(c.codec)}</span>` : '',
      `<span>FPS <b data-ro="fps">${f1(stats.fps)}</b></span>`,
      `<span>LATENCY <b data-ro="lat">${f0(avg(stats.latMs))}</b> ms</span>`,
      `<span>DECODE <b data-ro="dec">${f1(avg(stats.decodeMs))}</b> ms</span>`,
      `<span>DRAW <b data-ro="draw">${f1(avg(stats.drawMs))}</b> ms</span>`,
      `<span>${f0(stats.kbps)} kb/s</span>`, `<span>${range}</span>`, G ? `<span>DETAIL <b data-ro="aw">${G.analysisSize.join('×')}</b></span>` : '',
      stats.skipped ? `<span>SKIPPED ${stats.skipped}</span>` : '', stats.resets ? `<span>RESETS ${stats.resets}</span>` : '', stats.catchups ? `<span>CATCH-UPS ${stats.catchups}</span>` : '',
    ].filter(Boolean).join('');
  }
  setInterval(readout, 500);
  // DETAIL auto: a GPU that cannot keep up (frames replaced before they were drawn) gets fewer analysis columns
  // (640 -> 480 -> 320 -> 240 -> 160); after 10 s without skips it steps back up. ?aw=<n> fixes it.
  const adaptSt = { skipped: 0, drawn: 0, calmSince: performance.now() };
  function adapt() {
    if (!G || Q.get('aw') || !session || session.path === 'jpeg') return;
    const sk = stats.skipped - adaptSt.skipped; const dr = stats.drawn - adaptSt.drawn; adaptSt.skipped = stats.skipped; adaptSt.drawn = stats.drawn;
    const steps = [160, 240, 320, 480, 640]; const i = steps.indexOf(G.maxAW);
    const late = avg(stats.decodeMs.slice(-10)) > 250;
    if (((dr + sk > 4 && sk / (dr + sk) > 0.25) || late) && i > 0) { G.maxAW = steps[i - 1]; adaptSt.calmSince = performance.now(); dirty = true; }
    else if (sk > 0) adaptSt.calmSince = performance.now();
    else if (performance.now() - adaptSt.calmSince > 10000 && i >= 0 && i < steps.length - 1) { G.maxAW = steps[i + 1]; adaptSt.calmSince = performance.now(); }
  }

  // ---------- settings dialog ----------
  // camera types come from the server (lib/cameras.js modelChoices), so a new model needs no UI change
  let modelChoices = [];
  function modelSel(cur) {
    const list = modelChoices.length ? modelChoices : [{ id: '', label: 'Auto (UE150-class)' }];
    const known = list.some((m) => m.id === (cur || ''));
    return `<select data-f="model" aria-label="Camera type">${list.map((m) => `<option value="${esc(m.id)}" ${(cur || '') === m.id ? 'selected' : ''}>${esc(m.label)}</option>`).join('')}${known ? '' : `<option value="${esc(cur)}" selected>${esc(cur)}</option>`}</select>`;
  }
  function camRow(id, c) {
    const sel = [1, 2, 3, 4].map((n) => `<option ${Number(c.stream) === n ? 'selected' : ''}>${n}</option>`).join('');
    return `<tr data-cam="${esc(id)}"><td><input data-f="name" value="${esc(c.name || id)}"></td><td><input data-f="host" value="${esc(c.host || '')}" placeholder="192.0.2.20"></td>
      <td>${modelSel(c.model)}</td>
      <td><select data-f="stream">${sel}</select></td>
      <td><input data-f="path" value="${esc(c.path || '')}" placeholder="/MediaInput/h264/stream_N"></td>
      <td><input data-f="port" value="${esc(c.port || 554)}" style="width:64px"></td>
      <td><input data-f="httpPort" value="${esc(c.httpPort || 80)}" style="width:64px"></td>
      <td><input data-f="user" value="${esc(c.user || '')}" autocomplete="off" placeholder="admin"></td>
      <td><input data-f="password" type="password" autocomplete="new-password" placeholder="${c.hasPassword ? 'unchanged' : '12345'}"></td>
      <td><button type="button" data-rm="1">REMOVE</button></td></tr>`;
  }
  let camSeq = 1;
  $('#btnSettings').addEventListener('click', async () => {
    const r = await loadSources(); const set = r.settings; const cams = set.cameras || {}; modelChoices = Array.isArray(set.models) ? set.models : modelChoices;
    $('#ccUrl').value = set.controlCenterUrl || '';
    const ccKey = $('#ccKey'); if (ccKey) ccKey.value = '';
    const luKey = $('#luKey'); if (luKey) luKey.value = '';
    const luLan = $('#luLan'); if (luLan) luLan.checked = !!set.lineupLan;
    $('#camTbl tbody').innerHTML = Object.entries(cams).map(([id, c]) => camRow(id, c)).join('') || '<tr class="hint-row"><td colspan="10" class="hint">No cameras yet. Add one, or import from Control Center.</td></tr>';
    $('#testDir').value = set.testDir || ''; $('#custom').value = set.custom || ''; $('#customUser').value = set.customUser || ''; $('#customPassword').value = '';
    $('#dlg').showModal();
  });
  $('#camAdd').addEventListener('click', () => {
    const hint = document.querySelector('#camTbl .hint-row'); if (hint) hint.remove();
    const id = `cam${Date.now().toString(36)}${camSeq++}`;
    $('#camTbl tbody').insertAdjacentHTML('beforeend', camRow(id, { name: 'Camera', host: '', stream: 1, port: 554, httpPort: 80, user: 'admin' }));
  });
  $('#camTbl').addEventListener('click', (ev) => {
    const b = ev.target.closest('[data-rm]'); if (!b) return;
    b.closest('tr').remove();
  });
  $('#camImport').addEventListener('click', async () => {
    const url = $('#ccUrl').value.trim();
    const r = await fetch('/api/scopes/cameras/import', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ url }) }).then((x) => x.json());
    if (r.error) { showMsg('Import failed', esc(r.error)); return; }
    const set = r.settings || {}; const cams = set.cameras || {}; if (Array.isArray(set.models)) modelChoices = set.models;
    $('#camTbl tbody').innerHTML = Object.entries(cams).map(([id, c]) => camRow(id, c)).join('') || '<tr class="hint-row"><td colspan="10" class="hint">No cameras came back from that URL.</td></tr>';
  });
  $('#dlg').addEventListener('close', async () => {
    if ($('#dlg').returnValue !== 'save') return;
    const prev = (st.settings && st.settings.cameras) || {};
    const cameras = {}; const seen = new Set();
    for (const tr of document.querySelectorAll('#camTbl tr[data-cam]')) {
      const id = tr.dataset.cam; seen.add(id); const c = {};
      for (const i of tr.querySelectorAll('[data-f]')) { if (i.dataset.f === 'password' && !i.value) continue; c[i.dataset.f] = (i.dataset.f === 'stream' || i.dataset.f === 'port' || i.dataset.f === 'httpPort') ? Number(i.value) : i.value; }
      if (!c.host) continue;
      cameras[id] = c;
    }
    const removeCameras = Object.keys(prev).filter((id) => !seen.has(id));
    const body = { cameras, removeCameras, testDir: $('#testDir').value, customUser: $('#customUser').value, controlCenterUrl: $('#ccUrl').value.trim() };
    if ($('#ccKey') && $('#ccKey').value) body.controlCenterKey = $('#ccKey').value;
    if ($('#luKey') && $('#luKey').value) body.lineupKey = $('#luKey').value;
    if ($('#luLan')) body.lineupLan = $('#luLan').checked;
    const cu = $('#custom').value; if (!cu.includes('***@')) body.custom = cu;
    if ($('#customPassword').value) body.customPassword = $('#customPassword').value;
    const r = await fetch('/api/scopes/settings', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }).then((x) => x.json());
    if (r.error) { showMsg('Settings not saved', esc(r.error)); return; }
    await loadSources(); start();
  });

  // ---------- test / measurement hooks ----------
  window.__scopes = {
    st, stats, get gl() { return G; }, rects: () => rects, session: () => session,
    // feed a raw I420 frame (bypasses the decoder): the GL maths on known code values
    feedI420(bytes, w, h, { full = false } = {}) { stop(true); st.playing = false; st.cfg = { width: w, height: h, fullRange: full, codec: 'raw I420' }; applyOpts(); layout(); G.uploadI420(bytes, w, h); G.render(rects, 0); G.finish(); drawOverlay(); },
    render() { G.render(rects, 0); G.finish(); },
    // picture-panel colour at a normalised picture position (u, v from the top-left)
    pictureAt(u, v) { const r = rects.pic; G.render(rects, 0); const px = G.readCanvas(Math.round(r[0] + u * (r[2] - 1)), Math.round(r[1] + v * (r[3] - 1))); return [px[0], px[1], px[2]]; },
    waveform() { const t = G.readTarget('wfm'); if (!t) return null; let sum = 0; let nz = 0; for (const v of t.data) { sum += v; if (v > 0) nz++; } return { w: t.w, h: t.h, sum, nonZero: nz }; },
    // Y′ level (%) histogram rows of the waveform: which display rows got samples for columns [c0, c1)
    waveformLevels(c0, c1) { const t = G.readTarget('wfm'); const out = []; for (let y = 0; y < t.h; y++) { let s = 0; for (let x = Math.floor(c0 * t.w); x < Math.ceil(c1 * t.w); x++) s += t.data[y * t.w + x]; if (s > 0) out.push({ level: M.WFM_LO * 100 + ((y + 0.5) / t.h) * (M.WFM_HI - M.WFM_LO) * 100, count: s }); } return out; },
    vectorPeaks(min = 0) { const t = G.readTarget('vec'); const out = []; for (let y = 0; y < t.h; y++) for (let x = 0; x < t.w; x++) { const v = t.data[y * t.w + x]; if (v > min) out.push({ pb: ((x + 0.5) / t.w * 2 - 1) / (M.VEC_SCALE * st.vgain), pr: ((y + 0.5) / t.h * 2 - 1) / (M.VEC_SCALE * st.vgain), count: v }); } return out; },
    // Lightning accumulation: side 'by' (B−Y, left) or 'ry' (R−Y, right), Y in 0..1
    lightningPeaks(min = 0) {
      const t = G.readTarget('ltng'); if (!t) return []; const g = st.vgain || 1; const out = [];
      for (let y = 0; y < t.h; y++) for (let x = 0; x < t.w; x++) {
        const v = t.data[y * t.w + x]; if (v <= min) continue;
        const xClip = ((x + 0.5) / t.w) * 2 - 1; const yClip = ((y + 0.5) / t.h) * 2 - 1;
        const side = xClip < 0 ? 'by' : 'ry'; const cx = side === 'by' ? -0.5 : 0.5;
        const cd = (xClip - cx) / (M.LTNG_X * g); const Y = yClip / M.LTNG_Y + 0.5;
        out.push({ side, y: Y, pb: side === 'by' ? -cd : 0, pr: side === 'ry' ? cd : 0, count: v });
      }
      return out;
    },
    start, stop, loadSources, applyOpts, layout,
  };

  window.__scopesHost = {
    get() {
      const chip = $('#pathChip'); const no = $('#noSig');
      return {
        range: st.range, vgain: st.vgain, gain: st.gain, view: st.view, src: st.src,
        matrix: st.matrixMode || 'auto', filter: st.filter, xform: !!st.xform,
        full: G ? !!G.effFull : st.range === 'full',
        noSignal: !!(no && !no.hidden),
        preview: !(chip && chip.classList.contains('clean')),
      };
    },
    snapshot() {
      return {
        range: st.range, vgain: st.vgain, gain: st.gain, view: st.view, show: [...st.show],
        filter: st.filter || 0, xform: st.xform || 0, vLo: st.vLo, vHi: st.vHi, wfmGain: st.wfmGain || 1,
        matrixMode: st.matrixMode || 'auto', src: st.src,
        dock: scopeDock ? scopeDock.layout() : null,
        grat: window.__scopesGrat || null,
      };
    },
    apply(p) {
      if (!p) return;
      if (p.range) st.range = p.range;
      if (p.vgain != null) st.vgain = Number(p.vgain);
      if (p.gain != null) st.gain = Number(p.gain);
      if (p.view != null) st.view = Number(p.view);
      if (p.filter != null) st.filter = p.filter ? 1 : 0;
      if (p.xform != null) st.xform = p.xform ? 1 : 0;
      if (p.vLo != null) st.vLo = Number(p.vLo);
      if (p.vHi != null) st.vHi = Number(p.vHi);
      if (p.wfmGain != null) st.wfmGain = Number(p.wfmGain);
      if (p.matrixMode) st.matrixMode = p.matrixMode;
      if (p.src) { st.src = p.src; const sel = $('#src'); if (sel && [...sel.options].some((o) => o.value === st.src)) sel.value = st.src; }
      const vg = $('#vgain'); if (vg) {
        if (![...vg.options].some((o) => o.value === String(st.vgain))) {
          const opt = document.createElement('option'); opt.value = String(st.vgain); opt.textContent = `×${st.vgain}`; vg.appendChild(opt);
        }
        vg.value = String(st.vgain);
      }
      if ($('#range')) $('#range').value = st.range;
      syncUi(); applyOpts();
    },
    restore(snap) {
      if (!snap) return;
      this.apply(snap);
      window.__scopesGrat = snap.grat || {};
      if (scopeDock && snap.dock) {
        scopeDock.hold(true);
        scopeDock.replace(snap.dock);
        scopeDock.hold(false);
      }
      LS('vgain', st.vgain); LS('range', st.range); LS('gain', st.gain); LS('view', st.view);
      overlayDirty = true;
    },
    dock() { return scopeDock; },
    sample(box) {
      if (!G || !box) return null;
      const an = G.readAnalysis();
      if (!an || !window.LineupMath) return null;
      const matrix = st.matrixMode && st.matrixMode !== 'auto' ? st.matrixMode : '709';
      return window.LineupMath.summarizeAnalysis(an, box, { full: !!G.effFull, matrix });
    },
    // The fitted picture inside the picture tile, in CSS pixels. Sample boxes use this, not the whole card.
    pictureRect() {
      const r = rects.pic; if (!r) return null;
      const dpr = window.devicePixelRatio || 1;
      const cb = ov.getBoundingClientRect();
      return { left: cb.left + r[0] / dpr, top: cb.top + r[1] / dpr, width: r[2] / dpr, height: r[3] / dpr };
    },
    canvas: () => glCanvas,
    redraw() { overlayDirty = true; dirty = true; applyOpts(); },
  };

  if (window.CCDOCK && $('#panels') && $('#scopeDock')) {
    const P = (id, x, y, w, h) => ({ id, x, y, w, h });
    scopeDock = window.CCDOCK.create($('#panels'), {
      key: 'scopes',
      panels: [
        { id: 'pic', title: 'PICTURE', minW: 6, minH: 8, selector: '[data-k="pic"]' },
        { id: 'wfm', title: 'WAVEFORM', minW: 6, minH: 8, selector: '[data-k="wfm"]' },
        { id: 'parade', title: 'PARADE', minW: 6, minH: 8, selector: '[data-k="parade"]' },
        { id: 'vec', title: 'VECTORSCOPE', minW: 5, minH: 8, selector: '[data-k="vec"]' },
        { id: 'ltng', title: 'DIAMOND', minW: 5, minH: 8, selector: '[data-k="ltng"]' },
      ],
      defaults: {
        xl: [P('pic', 0, 0, 12, 16), P('wfm', 12, 0, 12, 16), P('parade', 0, 16, 12, 16), P('vec', 12, 16, 6, 16), P('ltng', 18, 16, 6, 16)],
        lg: [P('pic', 0, 0, 12, 16), P('wfm', 12, 0, 12, 16), P('parade', 0, 16, 12, 16), P('vec', 12, 16, 6, 16), P('ltng', 18, 16, 6, 16)],
        md: [P('pic', 0, 0, 12, 14), P('wfm', 0, 14, 12, 14), P('parade', 0, 28, 12, 12), P('vec', 0, 40, 6, 12), P('ltng', 6, 40, 6, 12)],
        sm: [P('pic', 0, 0, 2, 12), P('wfm', 0, 12, 2, 12), P('parade', 0, 24, 2, 12), P('vec', 0, 36, 2, 12), P('ltng', 0, 48, 2, 12)],
      },
      bar: $('#scopeDock'),
      onLayout: () => layout(),
    });
    for (const id of ['pic', 'wfm', 'parade', 'vec', 'ltng']) {
      const open = scopeDock.layout().some((it) => it.id === id && !it.closed);
      if (st.show.has(id)) { if (!open) scopeDock.reopen(id, false); }
      else if (open) scopeDock.close(id);
    }
  }

  syncUi(); layout();
  loadSources().then(() => { if (st.playing && !Q.get('idle')) start(); }).catch((e) => showMsg('Cannot list sources', esc(e.message)));
  // A sidecar can connect after the page is open. Refresh the menu; do not restart the live source.
  setInterval(() => { if (!document.hidden) loadSources().catch(() => {}); }, 4000);
})();
