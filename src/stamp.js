// The stamp is drawn when a photo is shown or shared. The stored photo stays clean, so its style can change at any time.
import * as db from './db.js';
import { pictureOnly, drawStamp, jpeg, fmtDate } from './image.js';
import { coords } from './geo.js';
import { miniMap } from './map.js';
import { withExif } from './exif.js';
let logoFor, logoBmp;
export async function stampSettings() {
  const st = await db.get('settings', 'stamp') || {};
  if (st.logo && logoFor !== st.updatedAt) { logoBmp = await createImageBitmap(st.logo).catch(() => null); logoFor = st.updatedAt; }
  // Versions before 4.1 saved a fixed map size and had no styles.
  return { place: 'on', back: 'clear', size: 1, corner: 'bottom', ...st, ...(st.v ? {} : { zoom: 0, showPlace: st.place !== false, place: 'on' }), bitmap: st.logo ? logoBmp : null };
}
export async function stampInfo(p, st, loc, project, map) {
  return { location: loc?.name || '', activity: loc?.activity || '', date: fmtDate(p.takenAt), project: st.showProject === false ? '' : project?.name, coords: st.showGps === false ? '' : coords(p.gps, st.system),
    area: st.showPlace === false ? '' : p.place, company: st.company, logo: st.bitmap, map: st.map === false ? null : map };
}
const kept = new Map();
export async function stampedBlob(p) {
  p = await db.get('photos', p.id); const st = await stampSettings(), [loc, project] = await Promise.all([db.get('locations', p.locationId), db.get('projects', p.projectId)]);
  const key = [p.id, p.marked, p.nostamp, p.place, st.updatedAt, loc?.name, loc?.activity, project?.name].join('|');
  if (kept.has(key)) return kept.get(key);
  const b = await db.get('blobs', p.id); let c = await pictureOnly(p, b.full, 9999);
  if (st.place !== 'none' && !p.nostamp) {
    let map = null;
    if (st.map !== false && p.gps) map = await Promise.race([miniMap(p.gps, st.zoom), new Promise(ok => setTimeout(() => ok(null), b.map ? 500 : 1500))]).catch(() => null) || (b.map ? await createImageBitmap(b.map) : null);
    c = await drawStamp(c, await stampInfo(p, st, loc, project, map), st);
  }
  const out = await withExif(await jpeg(c, .92), { takenAt: p.takenAt, gps: p.gps, text: [loc?.name, loc?.activity, project?.name].filter(Boolean).join(', ') });
  kept.set(key, out); if (kept.size > 8) kept.delete(kept.keys().next().value);
  return out;
}
