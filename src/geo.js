// Coordinate systems. Transverse Mercator on WGS84 (Krueger series, better than a millimetre near the zone).
const a = 6378137, f = 1 / 298.257223563, n = f / (2 - f), rad = Math.PI / 180;
const A = a / (1 + n) * (1 + n ** 2 / 4 + n ** 4 / 64);
const al = [n / 2 - 2 * n ** 2 / 3 + 5 * n ** 3 / 16, 13 * n ** 2 / 48 - 3 * n ** 3 / 5, 61 * n ** 3 / 240];
export const zoneOf = lng => Math.min(60, Math.floor((lng + 180) / 6) + 1);
const utm = (z, south) => ({ lon0: z * 6 - 183, k: .9996, fe: 500000, fn: south ? 1e7 : 0 });
export const SYSTEMS = {
  dd: 'WGS 84, decimal degrees', dms: 'WGS 84, degrees minutes seconds', utm: 'UTM, zone chosen automatically', utm39: 'UTM zone 39N', utm40: 'UTM zone 40N (UAE)', dltm: 'Dubai Local TM (DLTM)'
};
const params = (sys, lat, lng) => sys === 'dltm' ? { lon0: 55 + 1 / 3, k: 1, fe: 500000, fn: 0 } : sys === 'utm39' ? utm(39) : sys === 'utm40' ? utm(40) : utm(zoneOf(lng), lat < 0);
export function project(lat, lng, p) {
  const s = Math.sin(lat * rad), e = 2 * Math.sqrt(n) / (1 + n), t = Math.sinh(Math.atanh(s) - e * Math.atanh(e * s)), l = (lng - p.lon0) * rad;
  const x = Math.atan2(t, Math.cos(l)), y = Math.atanh(Math.sin(l) / Math.sqrt(1 + t * t));
  let E = y, N = x;
  al.forEach((c, i) => { const j = 2 * (i + 1); E += c * Math.cos(j * x) * Math.sinh(j * y); N += c * Math.sin(j * x) * Math.cosh(j * y); });
  return { e: p.fe + p.k * A * E, n: p.fn + p.k * A * N };
}
function unproject(e, nn, p) {
  let lat = (nn - p.fn) / 111000, lng = p.lon0 + (e - p.fe) / (111320 * Math.cos(lat * rad)); const d = 1e-5;
  for (let i = 0; i < 8; i++) {
    const o = project(lat, lng, p), u = project(lat + d, lng, p), v = project(lat, lng + d, p);
    const a1 = (u.e - o.e) / d, b1 = (v.e - o.e) / d, a2 = (u.n - o.n) / d, b2 = (v.n - o.n) / d, det = a1 * b2 - a2 * b1, de = e - o.e, dn = nn - o.n;
    lat += (de * b2 - dn * b1) / det; lng += (a1 * dn - a2 * de) / det;
  }
  return { lat, lng };
}
const dms = (v, pos, neg) => { let s = Math.round(Math.abs(v) * 36000) / 10; const d = Math.floor(s / 3600); s -= d * 3600; const m = Math.floor(s / 60); return `${d}°${String(m).padStart(2, '0')}'${(s - m * 60).toFixed(1).padStart(4, '0')}"${v < 0 ? neg : pos}`; };
export const isGrid = sys => sys !== 'dd' && sys !== 'dms' && !!sys;
export function grid(g, sys) { return project(g.lat, g.lng, params(sys, g.lat, g.lng)); }
export function coords(g, sys = 'dd', acc = true) {
  if (!g) return 'GPS not available';
  const tail = acc && g.acc != null ? ` (±${Math.round(g.acc)} m)` : '';
  if (sys === 'dms') return `${dms(g.lat, 'N', 'S')} ${dms(g.lng, 'E', 'W')}${tail}`;
  if (!isGrid(sys)) return `${g.lat.toFixed(6)}, ${g.lng.toFixed(6)}${tail}`;
  const p = grid(g, sys), name = sys === 'dltm' ? 'DLTM' : `UTM ${sys === 'utm' ? zoneOf(g.lng) : sys.slice(3)}${g.lat < 0 && sys === 'utm' ? 'S' : 'N'}`;
  return `${name}  E\u00a0${Math.round(p.e)}  N\u00a0${Math.round(p.n)}${tail}`;
}
/** Reads what the user typed: "24.1387, 54.4394" always works; "239776 2671961" is read in the chosen grid. */
export function parse(text, sys, near) {
  const all = (text.match(/\d+(\.\d+)?/g) || []).map(Number);
  if (/[°'"]/.test(text)) return all.length === 6 ? { lat: (all[0] + all[1] / 60 + all[2] / 3600) * (/S/i.test(text) ? -1 : 1), lng: (all[3] + all[4] / 60 + all[5] / 3600) * (/W/i.test(text) ? -1 : 1) } : null;
  const v = (text.replace(/(\d),(?=\d{3}(\D|$))/g, '$1').match(/-?\d+(\.\d+)?/g) || []).map(Number).slice(-2);
  if (v.length < 2) return null;
  let g;
  if (Math.abs(v[0]) <= 90 && Math.abs(v[1]) <= 180) g = { lat: v[0], lng: v[1] };
  else if (isGrid(sys)) g = unproject(v[0], v[1], params(sys, near?.lat ?? 24, near?.lng ?? 55)); else return null;
  return isFinite(g.lat) && isFinite(g.lng) && Math.abs(g.lat) <= 85 && Math.abs(g.lng) <= 180 ? g : null;
}
export const metres = (p, q) => { const x = (q.lng - p.lng) * rad * Math.cos((p.lat + q.lat) / 2 * rad), y = (q.lat - p.lat) * rad; return Math.hypot(x, y) * 6371000; };
export const far = m => m < 1000 ? `${Math.round(m)} m` : `${(m / 1000).toFixed(1)} km`;
