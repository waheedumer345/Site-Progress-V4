// Daily report. Pages are drawn on a canvas and placed in a PDF, so any language prints correctly.
const W = 1240, H = 1754, M = 84, F = 'Barlow, sans-serif';
async function toPdf(pages) {
  const enc = new TextEncoder(), parts = [], off = []; let at = 0;
  const add = p => { const u = typeof p === 'string' ? enc.encode(p) : p; parts.push(u); at += u.length ?? u.size; };
  const obj = (n, body, bin) => { off[n] = at; add(`${n} 0 obj\n${body}`); if (bin) { add('stream\n'); add(bin); add('\nendstream'); } add('\nendobj\n'); };
  add('%PDF-1.4\n%\u00e2\u00e3\n');
  obj(1, '<</Type/Catalog/Pages 2 0 R>>'); obj(2, `<</Type/Pages/Count ${pages.length}/Kids[${pages.map((_, i) => `${3 + i * 3} 0 R`).join(' ')}]>>`);
  for (const [i, c] of pages.entries()) {
    const b = await new Promise(ok => c.toBlob(ok, 'image/jpeg', .86)), n = 3 + i * 3, draw = 'q 595.28 0 0 841.89 0 0 cm /I Do Q';
    obj(n, `<</Type/Page/Parent 2 0 R/MediaBox[0 0 595.28 841.89]/Resources<</XObject<</I ${n + 1} 0 R>>>>/Contents ${n + 2} 0 R>>`);
    obj(n + 1, `<</Type/XObject/Subtype/Image/Width ${W}/Height ${H}/ColorSpace/DeviceRGB/BitsPerComponent 8/Filter/DCTDecode/Length ${b.size}>>`, new Uint8Array(await b.arrayBuffer()));
    obj(n + 2, `<</Length ${draw.length}>>`, enc.encode(draw));
  }
  const xref = at, n = off.length;
  add(`xref\n0 ${n}\n0000000000 65535 f \n${off.slice(1).map(o => String(o).padStart(10, '0') + ' 00000 n \n').join('')}trailer\n<</Size ${n}/Root 1 0 R>>\nstartxref\n${xref}\n%%EOF`);
  return new Blob(parts, { type: 'application/pdf' });
}
/** d: { project, company, logo, date, log:[[label,text]], progress:[{name,activity,planned,actual,change}], photos:[{bitmap(),w,h,title,text}], issues:[{text,where,who,due,late}] } */
export async function dailyReport(d) {
  await Promise.all(['400', '600', '700'].map(w => document.fonts.load(`${w} 24px Barlow`))).catch(() => {});
  const pages = []; let c, x, y;
  const type = (w, s, col = '#0E2148') => { x.font = `${w} ${s}px ${F}`; x.fillStyle = col; };
  const wrap = (t, max) => {
    const out = [];
    for (const para of String(t).split('\n')) { let line = ''; for (const w of para.split(' ')) { const n = line ? line + ' ' + w : w; if (line && x.measureText(n).width > max) { out.push(line); line = w; } else line = n; } out.push(line); }
    return out;
  };
  const lines = (t, lx, ly, max, lh, cap = 99) => { let ls = wrap(t, max); if (ls.length > cap) { ls = ls.slice(0, cap); ls[cap - 1] += '…'; } ls.forEach((l, i) => x.fillText(l, lx, ly + i * lh)); return ls.length * lh; };
  const page = () => { c = Object.assign(document.createElement('canvas'), { width: W, height: H }); x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, W, H); x.textBaseline = 'top'; pages.push(c); y = M; };
  const need = h => { if (y + h > H - 110) page(); };
  const head = (t, h = 150) => { need(h); y += 26; type(700, 32); x.fillText(t, M, y); y += 52; };
  const rule = col => { x.fillStyle = col || '#CDD6E6'; x.fillRect(M, y, W - 2 * M, 2); };
  page();
  if (d.logo) { const k = Math.min(260 / d.logo.width, 100 / d.logo.height); x.drawImage(d.logo, W - M - d.logo.width * k, y, d.logo.width * k, d.logo.height * k); }
  type(700, 54); y += lines(d.project, M, y, W - 2 * M - 300, 60, 2) + 8;
  type(600, 28, '#1550E6'); x.fillText(d.heading, M, y); y += 42;
  if (d.company) { type(400, 26, '#526080'); x.fillText(d.company, M, y); y += 38; }
  y += 14; rule('#1550E6');
  if (d.summary) { head('Summary'); type(400, 26); y += lines(d.summary, M, y, W - 2 * M, 38) + 6; }
  if (d.overall) { need(90); y += 20; const bw = W - 2 * M - 330; type(700, 26); x.fillText('Overall', M, y + 2); x.fillStyle = '#E8EEFC'; x.fillRect(M + 130, y, bw, 34); x.fillStyle = '#1550E6'; x.fillRect(M + 130, y, bw * d.overall.actual / 100, 34); if (d.overall.planned != null) { x.fillStyle = '#0E2148'; x.fillRect(M + 128 + bw * d.overall.planned / 100, y - 8, 4, 50); } type(700, 30); x.fillText(d.overall.actual + '%', M + 150 + bw, y); if (d.overall.planned != null) { type(400, 22, '#526080'); x.fillText(`plan ${d.overall.planned}%`, M + 230 + bw, y + 6); } y += 48; }
  if (d.log.length) { head('Site log'); for (const [k, v] of d.log) { type(400, 25); const hgt = wrap(v, 780).length * 34; need(hgt + 14); type(600, 25, '#526080'); x.fillText(k, M, y); type(400, 25); lines(v, M + 270, y, 780, 34); y += hgt + 12; } }
  const table = (heads, xs, rows) => {
    const top = () => { type(600, 22, '#526080'); heads.forEach((t, i) => x.fillText(t, M + xs[i], y)); y += 34; rule('#0E2148'); y += 12; };
    top();
    for (const r of rows) {
      const wid = i => (xs[i + 1] ?? W - 2 * M) - xs[i] - 20; let hh = 0;
      type(400, 25); r.forEach((v, i) => { hh = Math.max(hh, wrap(v.t ?? v, wid(i)).length * 33); });
      if (y + hh > H - 120) { page(); top(); }
      r.forEach((v, i) => { type(v.b ? 700 : 400, 25, v.c || '#0E2148'); lines(v.t ?? v, M + xs[i], y, wid(i), 33); });
      y += hh + 10; rule(); y += 12;
    }
  };
  if (d.progress.length) { head('Progress'); table(['Location', 'Activity', 'Planned', 'Actual', d.period ? 'In period' : 'Change'], [0, 330, 650, 790, 920], d.progress.map(p => [{ t: p.name, b: 1 }, p.activity, p.planned == null ? '–' : p.planned + '%', { t: p.actual == null ? '–' : p.actual + '%', b: 1, c: p.planned != null && p.actual != null && p.actual - p.planned <= -3 ? '#A8330F' : '' }, p.change || '–'])); }
  if (d.issues.length) { head('Open issues'); table(['Issue', 'Location', 'Assigned to', 'Due'], [0, 470, 720, 910], d.issues.map(i => [{ t: i.text, b: 1 }, i.where, i.who || '–', { t: i.due || '–', c: i.late ? '#A8330F' : '' }])); }
  if (d.photos.length) {
    head(d.period ? 'Before and now' : 'Photos', 690); const cw = (W - 2 * M - 32) / 2, ih = 470;
    for (let i = 0; i < d.photos.length; i += 2) {
      need(ih + 130);
      for (const [j, p] of d.photos.slice(i, i + 2).entries()) {
        const px = M + j * (cw + 32), im = await p.bitmap(), k = Math.min(cw / im.width, ih / im.height), w = im.width * k, h = im.height * k;
        x.fillStyle = '#E8EEFC'; x.fillRect(px, y, cw, ih); x.drawImage(im, px + (cw - w) / 2, y + (ih - h) / 2, w, h); im.close?.();
        type(700, 24); lines(p.title, px, y + ih + 12, cw, 30, 1); type(400, 22, '#526080'); lines(p.text, px, y + ih + 44, cw, 29, 2);
      }
      y += ih + 124;
    }
  }
  pages.forEach((p, i) => { x = p.getContext('2d'); type(400, 20, '#526080'); x.fillText(`${d.project}, ${d.date}`, M, H - 66); const t = `Page ${i + 1} of ${pages.length}`; x.fillText(t, W - M - x.measureText(t).width, H - 66); });
  return toPdf(pages);
}
