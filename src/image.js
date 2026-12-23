export const jpeg = (c, q) => new Promise((ok, bad) => c.toBlob(b => b ? ok(b) : bad(new Error('Could not encode photo')), 'image/jpeg', q));
const canvas = (w, h) => Object.assign(document.createElement('canvas'), { width: Math.round(w), height: Math.round(h) });

function fit(ctx, text, max) {
  if (ctx.measureText(text).width <= max) return text;
  while (text.length > 1 && ctx.measureText(text + '…').width > max) text = text.slice(0, -1);
  return text + '…';
}

export const fmtDate = iso => new Date(iso).toLocaleString('en-GB', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });

/** The clean photo that is kept: only resized. */
export async function cleanPhoto(source, sw, sh, edge = 2560) {
  const k = Math.min(1, edge / Math.max(sw, sh)), c = canvas(sw * k, sh * k), x = c.getContext('2d'); x.imageSmoothingQuality = 'high';
  x.drawImage(source, 0, 0, c.width, c.height);
  return { full: await jpeg(c, edge > 2560 ? .93 : .91), w: c.width, h: c.height };
}
const BACK = { navy: ['#0E2148', '#fff', '#D5DEF3'], black: ['#000', '#fff', '#D8D8D8'], white: ['#fff', '#0E2148', '#3C4A6B'] };
/** st: { place: 'on' | 'below', back: 'clear' | 'shade' | 'navy' | 'black' | 'white', size, corner: 'bottom' | 'top' } */
export async function drawStamp(src, info, st) {
  await Promise.all(['700 20px Barlow', '600 20px Barlow', '500 20px Barlow'].map(f => document.fonts.load(f))).catch(() => {});
  const w = src.width, h = src.height, wide = w > h, on = st.place !== 'below', back = on ? (st.back === 'shade' ? 'shade' : 'clear') : (BACK[st.back] ? st.back : 'navy');
  const fs = Math.round(Math.min(w, h) * .0235 * (st.size || 1)), pad = Math.round(fs * .8), lh = Math.round(fs * 1.32);
  const join = r => r.filter(Boolean).join('   ');
  const rows = (wide ? [[info.date, info.project], [info.coords, info.area], [info.company]] : [[info.date], [info.project], [info.coords], [info.area], [info.company]]).map(join).filter(Boolean);
  const text = Math.round(lh * 1.22 + lh * rows.length), box = text + pad * 2;
  const c = canvas(w, on ? h : h + box), x = c.getContext('2d'); x.drawImage(src, 0, 0);
  const top = on && st.corner === 'top', y0 = on ? (top ? 0 : h - box) : h, [bg, ink, soft] = BACK[back] || BACK.black;
  if (back === 'shade') { const far = box * 1.5, g = x.createLinearGradient(0, top ? 0 : h, 0, top ? far : h - far); g.addColorStop(0, 'rgba(0,0,0,.78)'); g.addColorStop(.62, 'rgba(0,0,0,.5)'); g.addColorStop(1, 'rgba(0,0,0,0)'); x.fillStyle = g; x.fillRect(0, top ? 0 : h - far, w, far); }
  else if (back !== 'clear') { x.fillStyle = bg; x.fillRect(0, y0, w, box); }
  let left = pad;
  if (info.map) { const m = Math.max(text, fs * 5.4), my = on ? (top ? pad : h - pad - m) : h + (box - m) / 2; x.drawImage(info.map, pad, my, m, m); if (on) { x.strokeStyle = '#fff'; x.lineWidth = Math.max(2, fs * .1); x.strokeRect(pad, my, m, m); } left += m + pad; }
  let right = pad;
  if (info.logo) {
    const apart = on && !wide; // upright photo: logo goes to the opposite corner so the text keeps the full width
    const white = back !== 'white', g = white ? fs * .35 : 0, k = Math.min(fs * (wide || on ? 9 : 6) / info.logo.width, Math.min(text - g * 2, fs * 3.4) / info.logo.height), lw = info.logo.width * k, l = info.logo.height * k, lx = w - pad - g - lw, ly = on ? (top !== apart ? pad + g : h - pad - g - l) : h + (box - l) / 2;
    if (white) { x.fillStyle = '#fff'; x.fillRect(lx - g, ly - g, lw + g * 2, l + g * 2); }
    x.imageSmoothingQuality = 'high'; x.drawImage(info.logo, lx, ly, lw, l); if (!apart) right = w - lx + g + pad;
  }
  x.textBaseline = 'middle'; x.lineJoin = 'round';
  const max = w - left - right, put = (t, y, weight, size, col) => {
    x.font = `${weight} ${size}px Barlow, sans-serif`;
    const need = x.measureText(t).width; if (need > max) { size = Math.max(size * .72, size * max / need * .99); x.font = `${weight} ${size}px Barlow, sans-serif`; }
    t = fit(x, t, max);
    if (back === 'clear') { x.strokeStyle = 'rgba(8,16,36,.82)'; x.lineWidth = size * .2; x.strokeText(t, left, y); }
    x.fillStyle = back === 'clear' ? '#fff' : col; x.fillText(t, left, y);
  };
  let y = y0 + pad + lh * .6;
  put([info.location, info.activity].filter(Boolean).join(' – '), y, 700, Math.round(fs * 1.18), ink); y += lh * 1.12;
  for (const r of rows) { put(r, y, back === 'clear' ? 600 : 500, fs, soft); y += lh; }
  return c;
}

/** Just the picture, without the stamp strip. */
export async function pictureOnly(photo, blob, maxEdge = 1600) {
  const bmp = await createImageBitmap(blob);
  const k = Math.min(1, maxEdge / Math.max(photo.w, photo.h));
  const c = canvas(photo.w * k, photo.h * k);
  c.getContext('2d').drawImage(bmp, 0, 0, photo.w, photo.h, 0, 0, c.width, c.height);
  bmp.close();
  return c;
}
export const forAI = async (photo, blob) => jpeg(await pictureOnly(photo, blob, 1536), .85);

/** Landscape pairs are stacked, portrait pairs sit side by side, so both stay readable in a chat. */
export async function beforeAfter(a, aBlob, b, bBlob, title) {
  const gap = 12, strip = 76, foot = 84, wide = b.w > b.h;
  const cs = [await pictureOnly(a, aBlob), await pictureOnly(b, bBlob)];
  const size = cs.map(c => wide ? [1440, Math.round(c.height * 1440 / c.width)] : [Math.round(c.width * 1280 / c.height), 1280]);
  const W = wide ? 1440 : size[0][0] + gap + size[1][0], H = wide ? size[0][1] + size[1][1] + strip * 2 + foot : 1280 + strip + foot;
  const c = canvas(W, H), x = c.getContext('2d');
  await document.fonts.load('700 36px Barlow').catch(() => {});
  x.fillStyle = '#0E2148'; x.fillRect(0, 0, W, H); x.textBaseline = 'middle';
  let px = 0, py = 0;
  cs.forEach((im, i) => {
    const [w, h] = size[i];
    x.drawImage(im, px, py, w, h);
    x.fillStyle = '#A9C1FF'; x.font = '700 36px Barlow, sans-serif';
    x.fillText(fit(x, (i ? 'Now: ' : 'Before: ') + fmtDate((i ? b : a).takenAt), w - 48), px + 24, py + h + strip / 2 + 4);
    if (wide) py += h + strip; else px += w + gap;
  });
  x.fillStyle = '#fff'; x.font = '500 38px Barlow, sans-serif';
  x.fillText(fit(x, title, W - 48), 24, H - foot / 2 - 4);
  return jpeg(c, .88);
}
