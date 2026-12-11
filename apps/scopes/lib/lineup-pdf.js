'use strict';
// A small text PDF. No extra library. Standard Helvetica, which every reader has.
// Built, waiting for Steven to check.

function esc(s) {
  return String(s == null ? '' : s).replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)');
}

function wrap(text, width) {
  const words = String(text || '').split(/\s+/).filter(Boolean);
  const lines = [];
  let cur = '';
  for (const w of words) {
    const next = cur ? `${cur} ${w}` : w;
    if (next.length > width) {
      if (cur) lines.push(cur);
      cur = w.length > width ? w.slice(0, width) : w;
    } else cur = next;
  }
  if (cur) lines.push(cur);
  return lines.length ? lines : [''];
}

function pdfFromLines(lines) {
  const pageW = 612; const pageH = 792; const margin = 54; const leading = 14;
  const size = 11; const usable = Math.floor((pageH - margin * 2) / leading);
  const pages = [];
  let cur = [];
  for (const line of lines) {
    if (cur.length >= usable) { pages.push(cur); cur = []; }
    cur.push(line);
  }
  if (!cur.length) cur.push('');
  pages.push(cur);
  const objects = [];
  const add = (body) => { objects.push(body); return objects.length; };
  const font = add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>');
  const pageIds = [];
  const contentIds = [];
  for (const pageLines of pages) {
    let y = pageH - margin;
    const cmds = ['BT', `/F1 ${size} Tf`];
    for (const line of pageLines) {
      cmds.push(`1 0 0 1 ${margin} ${y} Tm (${esc(line)}) Tj`);
      y -= leading;
    }
    cmds.push('ET');
    const stream = cmds.join('\n');
    const cid = add(`<< /Length ${Buffer.byteLength(stream)} >>\nstream\n${stream}\nendstream`);
    contentIds.push(cid);
    pageIds.push(null);
  }
  const pagesId = add('PAGES');
  pageIds.forEach((_, i) => {
    pageIds[i] = add(`<< /Type /Page /Parent ${pagesId} 0 R /MediaBox [0 0 ${pageW} ${pageH}] /Contents ${contentIds[i]} 0 R /Resources << /Font << /F1 ${font} 0 R >> >> >>`);
  });
  objects[pagesId - 1] = `<< /Type /Pages /Count ${pages.length} /Kids [${pageIds.map((id) => `${id} 0 R`).join(' ')}] >>`;
  const catalog = add(`<< /Type /Catalog /Pages ${pagesId} 0 R >>`);
  let out = '%PDF-1.4\n';
  const xref = [0];
  objects.forEach((body, i) => {
    xref.push(Buffer.byteLength(out));
    out += `${i + 1} 0 obj\n${body}\nendobj\n`;
  });
  const start = Buffer.byteLength(out);
  out += `xref\n0 ${objects.length + 1}\n`;
  out += '0000000000 65535 f \n';
  for (let i = 1; i < xref.length; i++) out += `${String(xref[i]).padStart(10, '0')} 00000 n \n`;
  out += `trailer << /Size ${objects.length + 1} /Root ${catalog} 0 R >>\nstartxref\n${start}\n%%EOF\n`;
  return Buffer.from(out, 'utf8');
}

function linesFromReport(report) {
  const r = report || {};
  const lines = [];
  lines.push('Camera lineup report');
  lines.push(r.showName ? `Show: ${r.showName}` : 'Show: (no name)');
  if (r.operator) lines.push(`Operator: ${r.operator}`);
  lines.push(`Preset: ${r.preset || ''}    Chart: ${r.chartLabel || r.chart || ''}`);
  lines.push(`Standard: ${r.standardLabel || r.standard || ''}    Crossing: ${r.crossing}%`);
  lines.push('These tolerances are starting points, not factory-certified limits.');
  const t = r.tolerances || {};
  lines.push(`White ±${t.whitePct}%   Black ±${t.blackPct}%   Crossing ±${t.crossingPct}%   RGB spread ≤ ${t.rgbSpreadPct}%`);
  lines.push('');
  lines.push('Cameras');
  for (const c of r.cameras || []) lines.push(`- ${c.name || c.id} (${c.role || 'camera'})`);
  lines.push('');
  lines.push('Steps');
  const steps = r.steps || [];
  if (!steps.length) lines.push('No step was marked.');
  for (const s of steps) {
    lines.push(`${s.title || s.stepId} - ${s.cameraName || s.cameraId || ''} - ${s.result || ''}`);
    if (s.at) lines.push(`  Time: ${typeof s.at === 'string' ? s.at : (s.at.local || s.at.iso || '')}`);
    const m = s.measures;
    if (m && Array.isArray(m.ticks) && m.ticks.length) lines.push(`  Ticked: ${m.ticks.join('; ')}`);
    if (m && m.iris) lines.push(`  Iris note: ${m.iris}`);
    if (m && Array.isArray(m.rows)) {
      for (const row of m.rows) {
        const num = row.pct == null ? '' : `${Number(row.pct).toFixed(2)}%`;
        const mv = row.mv == null ? '' : `  ${Number(row.mv).toFixed(1)} mV`;
        lines.push(`  ${row.label}: ${row.state || ''} ${num}${mv}`.trimEnd());
      }
    }
  }
  lines.push('');
  for (const line of wrap(r.note || '', 90)) lines.push(line);
  lines.push('Do not copy scene files.');
  return lines;
}

function pdfFromReport(report) {
  return pdfFromLines(linesFromReport(report));
}

module.exports = { pdfFromReport, pdfFromLines, linesFromReport };
