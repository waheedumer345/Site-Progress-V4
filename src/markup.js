// Draw on a photo: arrow, circle, pen or text. The untouched original is always kept.
import * as db from './db.js';
import { darkScreen } from './native.js';
import { pictureOnly } from './image.js';
import { h, iconBtn, forget, guard, sheet } from './ui.js';
const COLORS = [['Red', '#E5261B'], ['Yellow', '#FFD60A'], ['White', '#FFFFFF'], ['Blue', '#1550E6']];
export async function openMarkup(photo, done) {
  const b = await db.get('blobs', photo.id), bmp = await pictureOnly(photo, b.full, 9999);
  const c = h('canvas', { width: bmp.width, height: bmp.height, 'aria-label': 'Photo to draw on' }), x = c.getContext('2d'), u = Math.max(bmp.width, bmp.height) / 100;
  const marks = []; let tool = 'arrow', color = COLORS[0][1], live;
  const stroke = (m, w, col) => {
    x.strokeStyle = x.fillStyle = col; x.lineWidth = w; x.lineCap = x.lineJoin = 'round'; const [p, q] = [m.p[0], m.p.at(-1)];
    x.beginPath();
    if (m.tool === 'pen') { x.moveTo(p.x, p.y); m.p.forEach(t => x.lineTo(t.x, t.y)); x.stroke(); }
    if (m.tool === 'circle') { x.ellipse((p.x + q.x) / 2, (p.y + q.y) / 2, Math.abs(q.x - p.x) / 2, Math.abs(q.y - p.y) / 2, 0, 0, 7); x.stroke(); }
    if (m.tool === 'arrow') { const a = Math.atan2(q.y - p.y, q.x - p.x), l = u * 4; x.moveTo(p.x, p.y); x.lineTo(q.x, q.y); for (const s of [-.5, .5]) { x.moveTo(q.x, q.y); x.lineTo(q.x - l * Math.cos(a + s), q.y - l * Math.sin(a + s)); } x.stroke(); }
  };
  const paint = () => {
    x.drawImage(bmp, 0, 0);
    for (const m of live ? [...marks, live] : marks) {
      const dark = m.color === '#FFFFFF' || m.color === '#FFD60A' ? '#0E2148' : '#FFFFFF';
      if (m.tool === 'text') { x.font = `700 ${u * 3.6}px Barlow, sans-serif`; x.textBaseline = 'middle'; const w = x.measureText(m.text).width, X = Math.max(0, Math.min(c.width - w - u * 2.4, m.p[0].x)); x.fillStyle = m.color; x.fillRect(X, m.p[0].y - u * 2.7, w + u * 2.4, u * 5.4); x.fillStyle = dark; x.fillText(m.text, X + u * 1.2, m.p[0].y); }
      else { stroke(m, u * 1.15, dark); stroke(m, u * .7, m.color); }
    }
    undo.disabled = save.disabled = !marks.length;
  };
  const at = e => { const r = c.getBoundingClientRect(); return { x: (e.clientX - r.left) / r.width * c.width, y: (e.clientY - r.top) / r.height * c.height }; };
  const finish = () => { if (!live) return; const [p, q] = [live.p[0], live.p.at(-1)]; if (live.p.length > 1 && Math.hypot(p.x - q.x, p.y - q.y) + live.p.length > u * 2) marks.push(live); live = null; paint(); };
  c.addEventListener('pointerdown', e => {
    if (tool === 'text') {
      const p = at(e), i = h('input', { type: 'text', maxlength: 40, required: true, placeholder: 'Crack, 2 mm' });
      const d = sheet(h('form', { method: 'dialog', onsubmit: () => { if (i.value.trim()) marks.push({ tool, color, p: [p], text: i.value.trim() }); paint(); } }, h('label', { class: 'f' }, 'Text on photo', i), h('button', { class: 'btn main wide' }, 'Add text')));
      return d;
    }
    c.setPointerCapture(e.pointerId); live = { tool, color, p: [at(e)] };
  });
  c.addEventListener('pointermove', e => { if (live) { live.p.push(at(e)); paint(); } });
  c.addEventListener('pointerup', finish); c.addEventListener('pointercancel', () => { live = null; paint(); });
  const press = (list, on) => list.forEach(b => b.setAttribute('aria-pressed', b === on));
  const tools = [['arrow', 'Arrow'], ['circle', 'Circle'], ['pen', 'Pen'], ['text', 'Text']].map(([k, t]) => h('button', { 'aria-pressed': k === tool, onclick: e => { tool = k; press(tools, e.currentTarget); } }, t));
  const dots = COLORS.map(([n, v]) => h('button', { class: 'dot', style: `--c:${v}`, 'aria-label': n, 'aria-pressed': v === color, onclick: e => { color = v; press(dots, e.currentTarget); } }));
  const undo = h('button', { class: 'btn', onclick: () => { marks.pop(); paint(); } }, 'Undo');
  const store = async (full, orig) => { await db.patch('blobs', photo.id, { full, orig, mid: null }); await db.patch('photos', photo.id, { marked: !!orig }); forget(photo.id); close(); await done(); };
  const save = h('button', { class: 'btn main grow', onclick: guard(async () => { save.disabled = true; await store(await new Promise(ok => c.toBlob(ok, 'image/jpeg', .9)), b.orig || b.full); }) }, 'Save markup');
  const el = h('div', { class: 'zoom mark', role: 'dialog', 'aria-label': 'Mark up photo' }, h('div', { class: 'sheetc' }, c),
    h('div', { class: 'marktools' }, h('div', { class: 'row' }, h('div', { class: 'seg grow' }, tools)), h('div', { class: 'row', style: 'justify-content:center' }, dots),
      h('div', { class: 'row' }, undo, b.orig && h('button', { class: 'btn', onclick: guard(() => store(b.orig, null)) }, 'Remove all'), save)), iconBtn('close', 'Close without saving', () => close()));
  function close() { el.remove(); darkScreen(false); }
  el.close = close; document.body.append(el); darkScreen(true); paint();
}
