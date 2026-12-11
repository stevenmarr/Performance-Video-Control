// Camera lineup wizard. Plain functions, no DeckLink, no WebGL.
// Built, waiting for Steven to check. Not measured on a show camera.
(function (root) {
  'use strict';

  const VERSION = 1;
  const CHARTS = ['11-step', 'cdm', 'colorchecker'];
  const PRESETS = ['quick', 'full'];
  const FULL_STEPS = ['S-W3', 'S-W4', 'S-W5', 'S-W6', 'S-W7', 'S-W8', 'S-W9', 'S-W10', 'S-W11'];
  const QUICK_STEPS = ['S-W5', 'S-W6', 'S-W7', 'S-W10', 'S-W11'];

  const DEFAULT_TOLERANCES = {
    whitePct: 1,
    blackPct: 1,
    caviPct: 1,
    crossingPct: 2,
    rgbSpreadPct: 1.5,
    shadingPct: 1.5,
    vectorBox: 0.03,
    centre: 0.02,
  };

  // Plain names for the tolerance editor. The raw keys stay in the JSON.
  const TOLERANCE_LABELS = {
    whitePct: 'White chip ± %',
    blackPct: 'Black / pedestal ± %',
    caviPct: 'CaviBlack ± %',
    crossingPct: 'Gamma crossing ± %',
    rgbSpreadPct: 'RGB tracking spread, max − min %',
    shadingPct: 'White-field tilt ± %',
    vectorBox: 'Vector box size (Pb and Pr)',
    centre: 'Vector distance from centre',
  };

  const STEPS = {
    'S-W3': {
      title: 'White shading',
      short: 'Flatten the lens on an even white field before the chart.',
      instruction: 'Point the camera at an even white field (a white card, a lit cyc, or a shading box). Iris about f/4 to f/5.6. Gain 0 dB. Each RGB trace should be flat across the frame: no hump, no tilt, no colour shading. On the vectorscope at maximum gain the trace is a small dot on centre. If it is not flat, use white shading / lens sawtooth on the CCU. This step does not turn those knobs.',
      checklist: [
        { id: 'gain0', label: 'Gain 0 dB' },
        { id: 'noAutoIris', label: 'Auto iris off' },
        { id: 'even', label: 'Even white field' },
        { id: 'iris', label: 'Iris around f/4 to f/5.6' },
      ],
      skippable: true,
    },
    'S-W4': {
      title: 'Light and frame the chart',
      short: 'Even light, chart filling the frame, no glare.',
      instruction: 'Either light the chart with two matched lamps at 45 degrees (about 2000 lux, 3200 K, lamps about 3 m out), or use the show lighting the cameras will actually see. Fill the frame to the registration marks. Tilt or flag to kill glare.',
      checklist: [
        { id: 'marks', label: 'Chart fills the frame to the registration marks' },
        { id: 'glare', label: 'No visible glare' },
        { id: 'even', label: 'Light looks even' },
      ],
      skippable: true,
    },
    'S-W5': {
      title: 'Paint extras off',
      short: 'Knee, detail and white clip out of the way. Gain 0 dB. Auto iris off.',
      instruction: 'Turn these off before you trust a white chip. Put them back after the lineup if the show needs them. Knee off. Auto knee off. Detail (enhancement / contour) off. White clip off, or pushed above 100%. Gain 0 dB. Auto iris off. You cannot get a trustworthy white chip with auto knee still on.',
      checklist: [
        { id: 'knee', label: 'Knee off' },
        { id: 'autoKnee', label: 'Auto knee off' },
        { id: 'detail', label: 'Detail off' },
        { id: 'whiteClip', label: 'White clip off, or above 100%' },
        { id: 'gain0', label: 'Gain 0 dB' },
        { id: 'autoIris', label: 'Auto iris off' },
      ],
      skippable: true,
    },
    'S-W6': {
      title: 'Black',
      short: 'Cap the lens. Master black at 0%.',
      instruction: 'Cap the lens or close the iris. Set master black / pedestal to 0%. Run auto black balance. Then reopen for the next step. The waveform is zoomed on the black band with a 0% line. On a ChromaDuMonde or CamAlign, CaviBlack in the gray step is the true-black check. This step is still the capped-lens pedestal.',
      checklist: [
        { id: 'capped', label: 'Lens capped or iris closed' },
        { id: 'pedestal', label: 'Pedestal at 0%' },
        { id: 'abb', label: 'Auto black balance done' },
      ],
      skippable: true,
    },
    'S-W7': {
      title: 'Exposure and white',
      short: 'Iris the white chip to the line, then white-balance.',
      instruction: 'Open the iris until the white chip sits on the target line. Run auto white balance. Then repeat black and white once: cap or close the iris, then open to the white chip again. This does not copy a scene file.',
      checklist: [
        { id: 'iris', label: 'Iris at the target' },
        { id: 'awb', label: 'Auto white balance done' },
        { id: 'repeat', label: 'Black and white repeated once' },
      ],
      skippable: true,
    },
    'S-W8': {
      title: 'Gray tracking and gamma',
      short: 'Diamond is a straight vertical line. The gray X crosses at your midpoint.',
      instruction: 'On a straight gray ramp, or the chart\'s crossed 11-step X, the Diamond display is a straight vertical line. The X crosses at the midpoint you picked for this session. If the Diamond bends, straighten it with flare, master gamma and RGB gamma on the paint panel. On a ChromaDuMonde or CamAlign, CaviBlack is the true black (flare does not lift it the way a normal black chip can).',
      checklist: [
        { id: 'diamond', label: 'Diamond is a straight vertical line' },
        { id: 'cross', label: 'Gray X crosses at the session midpoint' },
        { id: 'cavi', label: 'CaviBlack at 0% (only if the chart has it)' },
      ],
      skippable: true,
    },
    'S-W9': {
      title: 'Colour and matrix',
      short: 'Linear matrix first, then the multi-axis matrix.',
      instruction: 'Set the vectorscope gain, then the linear matrix, then the multi-axis / 12-axis matrix. Skin is checked on a person in the last step, not from a face on this chart. Do not match the matrix by copying another camera\'s scene file.',
      checklist: [
        { id: 'gain', label: 'Vectorscope gain set for this chart' },
        { id: 'linear', label: 'Linear matrix set' },
        { id: 'multi', label: 'Multi-axis matrix set' },
      ],
      skippable: true,
    },
    'S-W10': {
      title: 'Match the other cameras',
      short: 'Match the other cameras to the frozen reference. Do not copy scene files.',
      instruction: 'On the reference camera, freeze the waveform, Diamond and vectorscope. Then punch each other camera into the DeckLink input and match black, white, the gamma crossing and the vectors to that overlay. Do not copy scene files, LUTs or paint presets.',
      checklist: [
        { id: 'frozen', label: 'Reference traces are frozen' },
        { id: 'black', label: 'Black matches' },
        { id: 'white', label: 'White matches' },
        { id: 'cross', label: 'Gamma crossing matches' },
        { id: 'vector', label: 'Vectors match' },
      ],
      skippable: true,
    },
    'S-W11': {
      title: 'Finish on talent',
      short: 'Strike the chart. Trim iris and pedestal on a person.',
      instruction: 'Strike the chart. Frame a person. Trim iris and pedestal. Check skin on the I-line (the skin-tone line). Punch through the cameras on the multiview. Pass or fail here is your call, not a fake skin-percentage.',
      checklist: [
        { id: 'struck', label: 'Chart is out' },
        { id: 'trim', label: 'Iris and pedestal trimmed' },
        { id: 'skin', label: 'Skin checked on the I-line' },
        { id: 'punch', label: 'Punched through the cameras' },
      ],
      skippable: true,
    },
  };

  function stepsFor(preset) {
    const ids = preset === 'quick' ? QUICK_STEPS : FULL_STEPS;
    return ids.map((id) => ({ id, title: STEPS[id].title }));
  }

  function clone(v) { return JSON.parse(JSON.stringify(v)); }

  function tolerancesOf(raw) {
    const t = { ...DEFAULT_TOLERANCES };
    if (!raw || typeof raw !== 'object') return t;
    for (const k of Object.keys(DEFAULT_TOLERANCES)) {
      const n = Number(raw[k]);
      if (Number.isFinite(n) && n >= 0 && n < 100) t[k] = n;
    }
    return t;
  }

  function cleanName(s, fallback) {
    const t = String(s || '').trim().slice(0, 40);
    return t || fallback;
  }

  function normalizeCameras(list, referenceId) {
    if (!Array.isArray(list) || !list.length) throw Object.assign(new Error('Add at least one camera'), { status: 400 });
    const cams = [];
    const seen = new Set();
    for (const c of list) {
      const id = String((c && c.id) || '').trim().slice(0, 40);
      if (!id || seen.has(id)) continue;
      seen.add(id);
      cams.push({ id, name: cleanName(c && c.name, id), instance: cleanName(c && c.instance, 'ptz') });
    }
    if (!cams.length) throw Object.assign(new Error('Add at least one camera'), { status: 400 });
    const ref = referenceId && cams.some((c) => c.id === referenceId) ? referenceId : cams[0].id;
    return { cameras: cams, referenceId: ref };
  }

  function startSession(input) {
    const src = input && typeof input === 'object' ? input : {};
    const preset = src.preset === 'quick' ? 'quick' : src.preset === 'full' ? 'full' : null;
    if (!preset) throw Object.assign(new Error('Pick a quick or a full lineup'), { status: 400 });
    const chart = CHARTS.includes(src.chart) ? src.chart : null;
    if (!chart) throw Object.assign(new Error('Pick a chart'), { status: 400 });
    if (chart === 'colorchecker' && !src.ackColorChecker) {
      throw Object.assign(new Error('A ColorChecker is a poor fit for scope painting. Acknowledge that before you continue.'), { status: 400 });
    }
    const standard = src.standard === 'headroom' ? 'headroom' : src.standard === 'legal' ? 'legal' : null;
    if (!standard) throw Object.assign(new Error('Pick HD legal or 90% white'), { status: 400 });
    let crossing = src.crossing == null ? 50 : Number(src.crossing);
    if (!Number.isFinite(crossing)) crossing = 50;
    crossing = Math.round(Math.min(60, Math.max(50, crossing)));
    const { cameras, referenceId } = normalizeCameras(src.cameras, src.referenceId);
    const ids = preset === 'quick' ? QUICK_STEPS : FULL_STEPS;
    return {
      version: VERSION,
      preset,
      chart,
      standard,
      crossing,
      cameras,
      referenceId,
      tolerances: tolerancesOf(src.tolerances),
      operator: cleanName(src.operator, ''),
      showName: cleanName(src.showName, ''),
      stepIndex: 0,
      matchIndex: 0,
      order: ids.slice(),
      results: {},
      samples: [],
      referenceFrozen: false,
      startedAt: src.startedAt || null,
      ackColorChecker: chart === 'colorchecker',
    };
  }

  function others(session) {
    return session.cameras.filter((c) => c.id !== session.referenceId);
  }

  function currentStepId(session) {
    return session.order[session.stepIndex] || null;
  }

  function currentCamera(session) {
    const id = currentStepId(session);
    if (id === 'S-W10' || id === 'S-W11') {
      const list = id === 'S-W10' ? others(session) : session.cameras;
      return list[session.matchIndex] || null;
    }
    return session.cameras.find((c) => c.id === session.referenceId) || session.cameras[0];
  }

  function resultKey(session, stepId, cam) {
    const cameraId = cam ? cam.id : (currentCamera(session) || {}).id || '';
    if (stepId === 'S-W10' || stepId === 'S-W11') return `${stepId}:${cameraId}`;
    return stepId;
  }

  function progress(session) {
    const stepId = currentStepId(session);
    const step = stepId ? STEPS[stepId] : null;
    const onMatch = stepId === 'S-W10' || stepId === 'S-W11';
    const list = stepId === 'S-W10' ? others(session) : session.cameras;
    const cam = currentCamera(session);
    const refIndex = Math.max(0, session.cameras.findIndex((c) => c.id === session.referenceId));
    return {
      stepId,
      title: step ? step.title : 'Finished',
      index: session.stepIndex,
      count: session.order.length,
      camera: cam,
      cameraIndex: onMatch ? session.matchIndex : refIndex,
      cameraCount: onMatch ? list.length : session.cameras.length,
      reference: session.cameras.find((c) => c.id === session.referenceId) || null,
      matching: stepId === 'S-W10',
      finished: !stepId,
    };
  }

  function matchBoard(session) {
    const id = currentStepId(session);
    if (id !== 'S-W10' && id !== 'S-W11') return [];
    const list = id === 'S-W10' ? others(session) : session.cameras;
    return list.map((c) => {
      const row = session.results[`${id}:${c.id}`];
      return { id: c.id, name: c.name, result: row ? row.result : 'open' };
    });
  }

  function record(session, result, measures) {
    const stepId = currentStepId(session);
    if (!stepId) return session;
    if (!['passed', 'failed', 'skipped'].includes(result)) throw Object.assign(new Error('Result is passed, failed or skipped'), { status: 400 });
    const cam = currentCamera(session);
    const key = resultKey(session, stepId, cam);
    session.results[key] = {
      stepId,
      result,
      cameraId: cam ? cam.id : '',
      cameraName: cam ? cam.name : '',
      measures: measures || null,
      at: null,
    };
    return session;
  }

  function advance(session) {
    const stepId = currentStepId(session);
    if (stepId === 'S-W10') {
      const list = others(session);
      if (session.matchIndex < list.length - 1) { session.matchIndex += 1; return session; }
    }
    if (stepId === 'S-W11') {
      if (session.matchIndex < session.cameras.length - 1) { session.matchIndex += 1; return session; }
    }
    session.stepIndex += 1;
    session.matchIndex = 0;
    return session;
  }

  function retreat(session) {
    const stepId = currentStepId(session);
    if ((stepId === 'S-W10' || stepId === 'S-W11') && session.matchIndex > 0) {
      session.matchIndex -= 1;
      return session;
    }
    if (session.stepIndex <= 0) return session;
    session.stepIndex -= 1;
    const prev = currentStepId(session);
    if (prev === 'S-W10') session.matchIndex = Math.max(0, others(session).length - 1);
    else if (prev === 'S-W11') session.matchIndex = Math.max(0, session.cameras.length - 1);
    else session.matchIndex = 0;
    return session;
  }

  function go(session, action, measures) {
    if (!session || session.version !== VERSION) throw Object.assign(new Error('No lineup session'), { status: 400 });
    if (action === 'back') return retreat(session);
    const stepId = currentStepId(session);
    // Nothing to match: do not invent a pass for a camera that is not there.
    if ((action === 'next' || action === 'pass') && stepId === 'S-W10' && !others(session).length) {
      record(session, 'skipped', measures || null);
      return advance(session);
    }
    if (action === 'skip') { record(session, 'skipped', measures || null); return advance(session); }
    if (action === 'fail') { record(session, 'failed', measures || null); return advance(session); }
    if (action === 'next' || action === 'pass') { record(session, 'passed', measures || null); return advance(session); }
    throw Object.assign(new Error('Unknown lineup action'), { status: 400 });
  }

  function patchSession(session, patch) {
    const p = patch || {};
    if (p.crossing != null) {
      const n = Number(p.crossing);
      if (Number.isFinite(n)) session.crossing = Math.round(Math.min(60, Math.max(50, n)));
    }
    if (p.tolerances) session.tolerances = tolerancesOf({ ...session.tolerances, ...p.tolerances });
    if (p.referenceId && session.cameras.some((c) => c.id === p.referenceId)) {
      session.referenceId = p.referenceId;
      session.matchIndex = 0;
    }
    if (typeof p.operator === 'string') session.operator = cleanName(p.operator, '');
    if (typeof p.showName === 'string') session.showName = cleanName(p.showName, '');
    if (p.referenceFrozen != null) session.referenceFrozen = !!p.referenceFrozen;
    if (Array.isArray(p.samples)) session.samples = p.samples.slice(0, 12).map(normalizeSample).filter(Boolean);
    return session;
  }

  function normalizeSample(s) {
    if (!s || typeof s !== 'object') return null;
    const kind = ['white', 'black', 'cavi', 'gray', 'chip'].includes(s.kind) ? s.kind : null;
    if (!kind) return null;
    const num = (v, d) => { const n = Number(v); return Number.isFinite(n) ? n : d; };
    return {
      id: cleanName(s.id, kind),
      kind,
      name: cleanName(s.name, kind),
      x: Math.min(0.98, Math.max(0, num(s.x, 0.4))),
      y: Math.min(0.98, Math.max(0, num(s.y, 0.4))),
      w: Math.min(0.5, Math.max(0.02, num(s.w, 0.08))),
      h: Math.min(0.5, Math.max(0.02, num(s.h, 0.08))),
    };
  }

  function whiteTarget(session) { return session && session.standard === 'headroom' ? 90 : 100; }

  function vectorGainFor(chart, hasVariable) {
    if (chart === 'cdm' && hasVariable) return { gain: 1.875, note: 'ChromaDuMonde / CamAlign mid-sat chips. Gain is ×1.875 so those chips can sit in the 75% boxes. The boxes stay put. The trace is magnified.' };
    if (chart === 'cdm') return { gain: 2, note: 'Variable ×1.875 is not on this build. Using ×2. Treat the boxes as a guide.' };
    return { gain: 2, note: 'Vectorscope gain ×2.' };
  }

  function scopeSetup(stepId, session, opts) {
    const hasVariable = !opts || opts.hasVariable !== false;
    const white = whiteTarget(session);
    const vg = vectorGainFor(session.chart, hasVariable);
    const base = {
      filter: 1, xform: 0, vLo: -0.1, vHi: 1.1, vgain: 1, view: 0,
      bars: 'both', barsFixed: false, skin: true, iq: false, targetPct: null, wfmGain: 1, gainNote: '',
    };
    if (stepId === 'S-W3') return { ...base, vgain: 10, filter: 1 };
    if (stepId === 'S-W4') return { ...base, filter: 0, targetPct: white };
    if (stepId === 'S-W5') return { ...base, filter: 0, targetPct: white };
    if (stepId === 'S-W6') return { ...base, xform: 1, vLo: 0, vHi: 0.10, targetPct: 0 };
    if (stepId === 'S-W7') return { ...base, targetPct: white };
    if (stepId === 'S-W8') return { ...base, targetPct: session.crossing };
    if (stepId === 'S-W9') return { ...base, vgain: vg.gain, bars: '75', barsFixed: session.chart === 'cdm', gainNote: vg.note };
    if (stepId === 'S-W10') return { ...base, vgain: session.chart === 'cdm' ? vg.gain : 2, barsFixed: session.chart === 'cdm', targetPct: white, gainNote: vg.note };
    if (stepId === 'S-W11') return { ...base, filter: 0, vgain: 2, skin: true, iq: true };
    return base;
  }

  const TILES = {
    'S-W3': ['parade', 'vec'],
    'S-W4': ['pic', 'wfm'],
    'S-W5': ['pic', 'wfm'],
    'S-W6': ['wfm', 'parade'],
    'S-W7': ['wfm', 'pic'],
    'S-W8': ['ltng', 'wfm'],
    'S-W9': ['vec', 'pic'],
    'S-W10': ['wfm', 'ltng', 'vec'],
    'S-W11': ['pic', 'vec', 'wfm'],
  };
  const ALL_TILES = ['pic', 'wfm', 'parade', 'vec', 'ltng'];

  function layoutFor(stepId, cols) {
    const prescribed = TILES[stepId] || ['pic', 'wfm'];
    const wide = Math.max(2, cols | 0);
    const items = [];
    const place = (id, x, y, w, h) => items.push({ id, x, y, w, h, closed: false });
    // Steps that do not list the picture still keep it, so a sample box has somewhere to sit.
    if (!prescribed.includes('pic') && wide >= 8) {
      const scopes = prescribed;
      const scopeH = 14;
      const w = Math.floor(wide / scopes.length);
      scopes.forEach((id, i) => place(id, i * w, 0, i === scopes.length - 1 ? wide - w * (scopes.length - 1) : w, scopeH));
      place('pic', 0, scopeH, wide, 10);
    } else if (wide >= 12 && prescribed.length === 2) {
      const w = Math.ceil(wide / 2);
      place(prescribed[0], 0, 0, w, 18);
      place(prescribed[1], w, 0, wide - w, 18);
    } else if (wide >= 12 && prescribed.length === 3) {
      const w = Math.floor(wide / 3);
      prescribed.forEach((id, i) => place(id, i * w, 0, i === prescribed.length - 1 ? wide - w * (prescribed.length - 1) : w, 18));
    } else {
      const ids = prescribed.includes('pic') ? prescribed : prescribed.concat('pic');
      ids.forEach((id, i) => place(id, 0, i * 12, wide, 12));
    }
    const open = new Set(items.map((t) => t.id));
    for (const id of ALL_TILES) if (!open.has(id)) items.push({ id, x: 0, y: 0, w: Math.min(6, wide), h: 8, closed: true });
    return items;
  }

  const MATRICES = {
    601: { kr: 0.299, kb: 0.114, prR: 1.402, pbG: -0.344136, prG: -0.714136, pbB: 1.772 },
    709: { kr: 0.2126, kb: 0.0722, prR: 1.5748, pbG: -0.1873, prG: -0.4681, pbB: 1.8556 },
    2020: { kr: 0.2627, kb: 0.0593, prR: 1.4746, pbG: -0.16455, prG: -0.57135, pbB: 1.8814 },
  };

  function matrixName(name) {
    const k = String(name || '709').replace(/^bt\.?/i, '');
    return MATRICES[k] ? k : '709';
  }

  function levelsFromCodes(yCode, cbCode, crCode, opts) {
    const full = !!(opts && opts.full);
    const y = full ? yCode / 255 : (yCode - 16) / 219;
    const pb = full ? (cbCode - 128) / 255 : (cbCode - 128) / 224;
    const pr = full ? (crCode - 128) / 255 : (crCode - 128) / 224;
    const m = MATRICES[matrixName(opts && opts.matrix)];
    const r = y + m.prR * pr;
    const g = y + m.pbG * pb + m.prG * pr;
    const b = y + m.pbB * pb;
    return { y, pb, pr, r, g, b, pct: y * 100, rPct: r * 100, gPct: g * 100, bPct: b * 100 };
  }

  function mvOf(pct, range) {
    if (range === 'full') return null;
    return (pct / 100) * 700;
  }

  function summarizePixels(pixels, opts) {
    if (!pixels || !pixels.length) return null;
    let y = 0; let r = 0; let g = 0; let b = 0; let pb = 0; let pr = 0;
    let min = Infinity; let max = -Infinity;
    const left = []; const right = []; const top = []; const bottom = [];
    for (const p of pixels) {
      const L = levelsFromCodes(p.y, p.cb, p.cr, opts);
      y += L.pct; r += L.rPct; g += L.gPct; b += L.bPct; pb += L.pb; pr += L.pr;
      if (L.pct < min) min = L.pct;
      if (L.pct > max) max = L.pct;
      if (p.u != null && p.v != null) {
        (p.u < 0.5 ? left : right).push(L);
        (p.v < 0.5 ? top : bottom).push(L);
      }
    }
    const n = pixels.length;
    const mean = (arr, key) => (arr.length ? arr.reduce((s, v) => s + v[key], 0) / arr.length : null);
    return {
      n,
      pct: y / n,
      rPct: r / n,
      gPct: g / n,
      bPct: b / n,
      pb: pb / n,
      pr: pr / n,
      min,
      max,
      spread: max - min,
      rgbSpread: Math.max(r / n, g / n, b / n) - Math.min(r / n, g / n, b / n),
      flat: {
        left: mean(left, 'pct'), right: mean(right, 'pct'),
        top: mean(top, 'pct'), bottom: mean(bottom, 'pct'),
        rLeft: mean(left, 'rPct'), rRight: mean(right, 'rPct'),
        gLeft: mean(left, 'gPct'), gRight: mean(right, 'gPct'),
        bLeft: mean(left, 'bPct'), bRight: mean(right, 'bPct'),
      },
    };
  }

  // readPixels row 0 is the top of the picture. The analyze pass writes source row 0
  // (the top of the frame) into the bottom of the framebuffer, and readPixels returns that bottom first.
  function summarizeAnalysis(an, box, opts) {
    if (!an || !an.data || !an.w || !an.h || !box) return null;
    const x0 = Math.max(0, Math.min(an.w - 1, Math.floor(box.x * an.w)));
    const x1 = Math.max(x0 + 1, Math.min(an.w, Math.ceil((box.x + box.w) * an.w)));
    const y0 = Math.max(0, Math.min(an.h - 1, Math.floor(box.y * an.h)));
    const y1 = Math.max(y0 + 1, Math.min(an.h, Math.ceil((box.y + box.h) * an.h)));
    const pixels = [];
    for (let y = y0; y < y1; y++) {
      for (let x = x0; x < x1; x++) {
        const i = (y * an.w + x) * 4;
        pixels.push({ y: an.data[i], cb: an.data[i + 1], cr: an.data[i + 2], u: (x + 0.5) / an.w, v: (y + 0.5) / an.h });
      }
    }
    return summarizePixels(pixels, opts);
  }

  // 75% BT.709 bar targets. Gain magnifies the trace against boxes that stay at these positions
  // when the wizard asks for fixed boxes (ChromaDuMonde mid-sat at ×1.875).
  const BAR75 = [
    ['R', 1, 0, 0], ['Mg', 1, 0, 1], ['B', 0, 0, 1], ['Cy', 0, 1, 1], ['G', 0, 1, 0], ['Yl', 1, 1, 0],
  ].map(([name, r, g, b]) => {
    const amp = 0.75;
    const y = 0.2126 * r * amp + 0.7152 * g * amp + 0.0722 * b * amp;
    return { name, amp, pb: (b * amp - y) / 1.8556, pr: (r * amp - y) / 1.5748 };
  });

  function nearestBar(pb, pr) {
    let best = null; let d = Infinity;
    for (const t of BAR75) {
      const dist = Math.hypot(pb - t.pb, pr - t.pr);
      if (dist < d) { d = dist; best = t; }
    }
    return best ? { ...best, distance: d } : null;
  }

  function judgeLevel(pct, target, tol, opts) {
    const preview = !!(opts && opts.preview);
    const range = opts && opts.range === 'full' ? 'full' : 'legal';
    if (opts && opts.noSignal) return { state: 'cant-measure', reason: 'NO SIGNAL', preview };
    if (pct == null || !Number.isFinite(pct)) return { state: 'cant-measure', reason: 'No sample box', preview };
    const delta = pct - target;
    const state = Math.abs(delta) <= tol ? 'pass' : 'fail';
    return {
      state, preview, advisory: preview, pct, target, tolerance: tol, delta,
      mv: mvOf(pct, range), targetMv: mvOf(target, range),
      note: preview ? 'H.264 preview. Good enough to line up a camera. Not a legal-gamut measurement.' : '',
    };
  }

  function shadeDelta(sample) {
    const flat = sample && sample.flat;
    if (!flat) return null;
    const diffs = [];
    const push = (a, b) => { if (a != null && b != null) diffs.push(Math.abs(a - b)); };
    push(flat.left, flat.right);
    push(flat.top, flat.bottom);
    push(flat.rLeft, flat.rRight);
    push(flat.gLeft, flat.gRight);
    push(flat.bLeft, flat.bRight);
    return diffs.length ? Math.max(...diffs) : null;
  }

  function chipRow(session, chip, flags, tol, index) {
    const gain = chip.gain || flags.gain || vectorGainFor(session.chart, true).gain;
    const scaled = { pb: chip.pb * gain, pr: chip.pr * gain };
    const near = nearestBar(scaled.pb, scaled.pr);
    const inside = near && Math.abs(scaled.pb - near.pb) <= tol.vectorBox && Math.abs(scaled.pr - near.pr) <= tol.vectorBox;
    const poor = session.chart === 'colorchecker';
    return {
      id: index === 0 ? 'vector' : `vector${index + 1}`,
      label: poor ? 'Colour chip (ColorChecker)' : `Vector chip vs 75% ${near ? near.name : ''}`.trim(),
      state: flags.noSignal ? 'cant-measure' : poor ? 'cant-measure' : (inside ? 'pass' : 'fail'),
      reason: poor ? 'A ColorChecker is not a DSC box. Do not treat these patches as the boxes.' : '',
      distance: near ? near.distance : null, box: tol.vectorBox, gain, preview: !!flags.preview, advisory: !!flags.preview,
    };
  }

  function judge(session, stats, flags) {
    const f = flags || {};
    const t = session.tolerances || DEFAULT_TOLERANCES;
    const range = f.range === 'full' ? 'full' : 'legal';
    const base = { preview: !!f.preview, noSignal: !!f.noSignal, range };
    const rows = [];
    const white = stats && stats.white;
    const black = stats && stats.black;
    const cavi = stats && stats.cavi;
    const gray = stats && stats.gray;
    rows.push({ id: 'white', label: 'White chip', ...judgeLevel(white ? white.pct : null, whiteTarget(session), t.whitePct, base) });
    rows.push({ id: 'black', label: 'Black', ...judgeLevel(black ? black.pct : null, 0, t.blackPct, base) });
    if (session.chart === 'cdm') rows.push({ id: 'cavi', label: 'CaviBlack', ...judgeLevel(cavi ? cavi.pct : null, 0, t.caviPct, base) });
    rows.push({ id: 'crossing', label: 'Gray crossing', ...judgeLevel(gray ? gray.pct : null, session.crossing, t.crossingPct, base) });
    if (f.noSignal || !gray) {
      rows.push({ id: 'rgb', label: 'RGB tracking', state: 'cant-measure', reason: f.noSignal ? 'NO SIGNAL' : 'No sample box', preview: !!f.preview });
    } else {
      const spread = gray.rgbSpread;
      rows.push({
        id: 'rgb', label: 'RGB tracking', state: spread <= t.rgbSpreadPct ? 'pass' : 'fail',
        pct: spread, target: 0, tolerance: t.rgbSpreadPct, preview: !!f.preview, advisory: !!f.preview,
        note: f.preview ? 'H.264 preview. Good enough to line up a camera. Not a legal-gamut measurement.' : '',
      });
    }
    if (stats && stats.shade) {
      const delta = shadeDelta(stats.shade);
      const tilted = delta != null && delta > t.shadingPct;
      rows.push({
        id: 'shade', label: 'Field flatness',
        state: f.noSignal ? 'cant-measure' : delta == null ? 'cant-measure' : (tilted ? 'fail' : 'pass'),
        pct: delta, target: 0, tolerance: t.shadingPct, preview: !!f.preview, advisory: !!f.preview,
        reason: delta == null ? 'No sample box' : '',
        note: tilted
          ? 'The field is tilted. Use white shading or lens sawtooth on the CCU. This step does not turn those knobs.'
          : 'Left to right and top to bottom on the white field.',
      });
    }
    if (stats && stats.centre) {
      const d = Math.hypot(stats.centre.pb, stats.centre.pr);
      rows.push({
        id: 'centre', label: 'Vector near centre', state: f.noSignal ? 'cant-measure' : (d <= t.centre ? 'pass' : 'fail'),
        distance: d, tolerance: t.centre, preview: !!f.preview, advisory: !!f.preview, qualitative: true,
        note: 'A hint. A small dot on centre is what you want at maximum gain.',
      });
    }
    const chips = stats && Array.isArray(stats.chips) && stats.chips.length ? stats.chips : (stats && stats.chip ? [stats.chip] : []);
    const gain = stats && stats.gain;
    chips.forEach((chip, i) => rows.push(chipRow(session, { ...chip, gain: chip.gain || gain }, { ...f, gain }, t, i)));
    if (white && white.spread != null && white.spread > 8) {
      rows.push({ id: 'glare', label: 'Check for glare', state: 'fail', pct: white.spread, note: 'The white chip is spiky. Check for glare. This is not automatic chart recognition.' });
    }
    if (f.talent) {
      for (const row of rows) {
        if (row.state === 'pass' || row.state === 'fail') {
          row.state = 'hint';
          row.note = row.note || 'A hint only. On a person, pass or fail is your call.';
        }
      }
    }
    return rows;
  }

  // Pre-tick a checklist row only when Control Center actually reported the lineup value.
  function ticksFromProposal(stepId, proposal) {
    const rows = proposal && Array.isArray(proposal.rows) ? proposal.rows : [];
    const by = {};
    for (const r of rows) if (r && r.id) by[r.id] = r;
    const known = (row) => !!(row && !row.manual && row.current != null && row.current !== '');
    const off = (row) => known(row) && (row.current === false || row.current === 0 || row.current === '0' || /^off$/i.test(String(row.currentLabel || '')));
    const knee = by.knee;
    const kneeIsOff = known(knee) && (String(knee.current) === '0' || /^off$/i.test(String(knee.currentLabel || '')));
    const autoKneeIsOff = known(knee) && !/auto/i.test(String(knee.currentLabel || ''));
    const gainAtZero = known(by.gain) && by.gain.proposed != null && String(by.gain.current) === String(by.gain.proposed);
    const pedAtZero = known(by.pedestal) && Number(by.pedestal.current) === 0;
    const ticks = {};
    if (stepId === 'S-W3' || stepId === 'S-W5') {
      if (gainAtZero) ticks.gain0 = true;
      if (off(by.autoIris)) ticks[stepId === 'S-W3' ? 'noAutoIris' : 'autoIris'] = true;
    }
    if (stepId === 'S-W5') {
      if (kneeIsOff) ticks.knee = true;
      if (autoKneeIsOff) ticks.autoKnee = true;
      if (off(by.detail)) ticks.detail = true;
    }
    if (stepId === 'S-W6' && pedAtZero) ticks.pedestal = true;
    return ticks;
  }

  function chartLabel(chart) {
    if (chart === 'cdm') return 'ChromaDuMonde / CamAlign with CaviBlack';
    if (chart === 'colorchecker') return 'ColorChecker (poor fit for scope painting)';
    return '11-step grayscale';
  }

  function standardLabel(standard) {
    return standard === 'headroom' ? '90% white headroom' : 'HD legal (0% black, 100% = 700 mV)';
  }

  const SECRET = /password|secret|api[-_ ]?key|authorization|token/i;

  function scrub(value) {
    if (Array.isArray(value)) return value.map(scrub);
    if (value && typeof value === 'object') {
      const out = {};
      for (const [k, v] of Object.entries(value)) {
        if (SECRET.test(k) || k === 'host' || k === 'url') continue;
        out[k] = scrub(v);
      }
      return out;
    }
    if (typeof value === 'string' && /\b\d{1,3}(\.\d{1,3}){3}\b/.test(value)) return value.replace(/\b\d{1,3}(\.\d{1,3}){3}\b/g, '[ip]');
    return value;
  }

  function buildReport(session, extras) {
    const x = extras || {};
    const cameras = session.cameras.map((c) => ({
      id: c.id,
      name: c.name,
      role: c.id === session.referenceId ? 'reference' : 'match',
    }));
    const steps = [];
    for (const [key, row] of Object.entries(session.results || {})) {
      steps.push({
        key,
        stepId: row.stepId,
        title: (STEPS[row.stepId] || {}).title || row.stepId,
        result: row.result,
        cameraId: row.cameraId,
        cameraName: row.cameraName,
        measures: row.measures || null,
        at: row.at || x.at || null,
      });
    }
    return scrub({
      version: VERSION,
      kind: 'lineup',
      showName: session.showName || '',
      operator: session.operator || '',
      preset: session.preset,
      chart: session.chart,
      chartLabel: chartLabel(session.chart),
      standard: session.standard,
      standardLabel: standardLabel(session.standard),
      crossing: session.crossing,
      tolerances: session.tolerances,
      cameras,
      steps,
      preview: x.preview !== false,
      note: 'H.264 preview numbers are a lineup aid, not a legal-gamut certificate. Built, waiting for Steven to check.',
      copySceneFiles: false,
    });
  }

  function readReport(raw) {
    const j = typeof raw === 'string' ? JSON.parse(raw) : raw;
    if (!j || typeof j !== 'object') throw new Error('Report is not JSON');
    return {
      version: j.version || 1,
      kind: j.kind || 'lineup',
      showName: j.showName || '',
      operator: j.operator || '',
      preset: j.preset || '',
      chartLabel: j.chartLabel || j.chart || '',
      standardLabel: j.standardLabel || j.standard || '',
      crossing: j.crossing,
      tolerances: j.tolerances && typeof j.tolerances === 'object' ? j.tolerances : {},
      cameras: Array.isArray(j.cameras) ? j.cameras : [],
      steps: Array.isArray(j.steps) ? j.steps : [],
      note: j.note || '',
      savedAt: j.savedAt || null,
    };
  }

  function instructionFor(session) {
    const id = currentStepId(session);
    const step = STEPS[id];
    if (!step) return null;
    let text = step.instruction;
    if (id === 'S-W4' || id === 'S-W9') text += ` Chart: ${chartLabel(session.chart)}.`;
    if (session.chart === 'colorchecker' && (id === 'S-W4' || id === 'S-W9')) {
      text += ' A ColorChecker is a poor fit for scope painting. A grayscale chart or a ChromaDuMonde / CamAlign is better. Macbeth patches are not DSC boxes.';
    }
    if (id === 'S-W7') text = text.replace('the target line', session.standard === 'headroom' ? 'the 90% line' : 'the 100% line');
    const setup = scopeSetup(id, session, { hasVariable: true });
    if (setup.gainNote) text += ` ${setup.gainNote}`;
    if (id === 'S-W10') {
      const list = others(session);
      if (!list.length) text += ' This lineup has only the reference camera, so there is nobody else to match. You can skip this step.';
      else if (!session.referenceFrozen) text += ' Freeze the reference before you punch the next camera.';
    }
    return { ...step, id, text, setup };
  }

  const api = {
    VERSION, CHARTS, PRESETS, FULL_STEPS, QUICK_STEPS, DEFAULT_TOLERANCES, TOLERANCE_LABELS, STEPS, BAR75,
    stepsFor, startSession, go, patchSession, progress, matchBoard, ticksFromProposal, currentStepId, currentCamera, others,
    whiteTarget, vectorGainFor, scopeSetup, layoutFor, levelsFromCodes, mvOf, summarizePixels, summarizeAnalysis,
    judge, judgeLevel, nearestBar, chartLabel, standardLabel, buildReport, readReport, scrub, instructionFor, normalizeSample,
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.LineupMath = api;
})(typeof window !== 'undefined' ? window : globalThis);
