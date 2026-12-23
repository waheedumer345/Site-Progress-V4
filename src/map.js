// Maps from OpenStreetMap. Tiles are fetched only when shown or stamped, and kept on the phone for 30 days.
// Policy: https://operations.osmfoundation.org/policies/tiles/
import L from 'leaflet';
import * as db from './db.js';
import { get as httpGet } from './native.js';
export const TILES = 'https://tile.openstreetmap.org/{z}/{x}/{y}.png', CREDIT = '© OpenStreetMap contributors';
const source = async () => (await db.get('settings', 'stamp'))?.tiles || TILES;
const busy = new Map();
async function tile(z, x, y) {
  const n = 2 ** z; x = ((x % n) + n) % n; if (y < 0 || y >= n) throw new Error('off map');
  const url = (await source()).replace('{z}', z).replace('{x}', x).replace('{y}', y);
  const old = await db.get('tiles', url);
  if (old && Date.now() - old.at < 30 * 864e5) return old.blob;
  if (!busy.has(url)) busy.set(url, httpGet(url, 'blob').then(async blob => { await db.putRaw('tiles', { id: url, blob, at: Date.now() }); return blob; }).finally(() => busy.delete(url)));
  try { return await busy.get(url); } catch (e) { if (old) return old.blob; throw e; }
}
const world = (g, z) => { const s = 256 * 2 ** z, r = Math.sin(g.lat * Math.PI / 180); return { x: (g.lng + 180) / 360 * s, y: (.5 - Math.log((1 + r) / (1 - r)) / (4 * Math.PI)) * s }; };
/** Square map picture centred on g, with a pin. Null if there is no map data (no signal and nothing saved). */
export async function miniMap(g, z = 0, px = 420) {
  if (z) return drawMap(g, z, px);
  // Automatic: step out until the map shows something. Remote sites are nearly blank close up.
  let last = null;
  for (const step of [16, 14, 12]) { const c = await drawMap(g, step, px); if (!c) return last; last = c; if (busyness(c) > .1) return c; }
  return last;
}
function busyness(c) {
  const n = 48, t = Object.assign(document.createElement('canvas'), { width: n, height: n }), x = t.getContext('2d', { willReadFrequently: true });
  x.drawImage(c, 0, 0, c.width, c.height * .9, 0, 0, n, n); const d = x.getImageData(0, 0, n, n).data, seen = new Map();
  for (let i = 0; i < d.length; i += 4) { const k = (d[i] >> 4) << 8 | (d[i + 1] >> 4) << 4 | d[i + 2] >> 4; seen.set(k, (seen.get(k) || 0) + 1); }
  return 1 - Math.max(...seen.values()) / (n * n) - .035; // the pin itself is about 3.5 percent
}
async function drawMap(g, z, px) {
  const span = 288, c = world(g, z), x0 = c.x - span / 2, y0 = c.y - span / 2, k = px / span, jobs = [];
  for (let tx = Math.floor(x0 / 256); tx * 256 < x0 + span; tx++) for (let ty = Math.floor(y0 / 256); ty * 256 < y0 + span; ty++) jobs.push(tile(z, tx, ty).then(createImageBitmap).then(im => ({ im, tx, ty })));
  let got; try { got = await Promise.all(jobs); } catch { return null; }
  const cv = Object.assign(document.createElement('canvas'), { width: px, height: px }), x = cv.getContext('2d');
  for (const { im, tx, ty } of got) { x.drawImage(im, (tx * 256 - x0) * k, (ty * 256 - y0) * k, 256 * k, 256 * k); im.close(); }
  const m = px / 2, r = px * .055;
  x.fillStyle = '#1550E6'; x.strokeStyle = '#fff'; x.lineWidth = px * .014; x.lineJoin = 'round';
  x.beginPath(); x.moveTo(m, m); x.lineTo(m - r * .82, m - r * 1.6); x.arc(m, m - r * 2.2, r, Math.PI * .8, Math.PI * .2); x.closePath(); x.stroke(); x.fill();
  x.fillStyle = '#fff'; x.beginPath(); x.arc(m, m - r * 2.2, r * .4, 0, 7); x.fill();
  const own = await source() === TILES, fs = px * .047; x.font = `500 ${fs}px Barlow, sans-serif`; x.textBaseline = 'middle';
  if (own) { const w = x.measureText(CREDIT).width; x.fillStyle = '#ffffffd9'; x.fillRect(px - w - fs, px - fs * 1.5, w + fs, fs * 1.5); x.fillStyle = '#0E2148'; x.fillText(CREDIT, px - w - fs / 2, px - fs * .72); }
  return cv;
}
/** Name of the area, looked up once per 100 m or so and then remembered. */
export async function placeName(g) {
  const id = `place2 ${g.lat.toFixed(3)} ${g.lng.toFixed(3)}`, old = await db.get('settings', id);
  if (old) return old.name;
  const j = await httpGet(`https://nominatim.openstreetmap.org/reverse?format=jsonv2&zoom=14&accept-language=en&lat=${g.lat.toFixed(4)}&lon=${g.lng.toFixed(4)}`, 'json'), a = j.address || {};
  const name = [...new Set([a.neighbourhood, a.suburb, a.quarter, a.industrial, a.village, a.town, a.city, a.municipality, a.county, a.state].filter(Boolean))].slice(0, 2).join(', ') || a.country || '';
  await db.put('settings', { id, name }); return name;
}
const Saved = L.GridLayer.extend({ createTile(p, done) {
  const i = document.createElement('img'); i.alt = '';
  tile(p.z, p.x, p.y).then(b => { i.onload = () => { URL.revokeObjectURL(i.src); done(null, i); }; i.src = URL.createObjectURL(b); }, e => done(e, i));
  return i;
} });
/** Interactive map inside el, which must be on the page already. */
export function openMap(el, center, zoom = 16) {
  const m = L.map(el, { zoomControl: false, attributionControl: true }).setView([center.lat, center.lng], zoom);
  m.attributionControl.setPrefix(false);
  source().then(s => new Saved({ maxZoom: 19, attribution: s === TILES ? CREDIT : '' }).addTo(m));
  return m;
}
export const pin = (g, label, cls, onclick) => { const mk = L.marker([g.lat, g.lng], { icon: L.divIcon({ className: 'pinbox', html: label ? Object.assign(document.createElement('span'), { className: 'pin ' + (cls || ''), textContent: label }) : '<span class="me"></span>', iconSize: [0, 0] }), keyboard: !!onclick, alt: label || 'You are here', interactive: !!onclick }); if (onclick) mk.on('click', onclick); return mk; };
export const fitAll = (m, gs) => m.fitBounds(L.latLngBounds(gs.map(g => [g.lat, g.lng])), { padding: [50, 60], maxZoom: 17 });
