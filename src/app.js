import * as db from './db.js';
import { cleanPhoto, drawStamp, jpeg, beforeAfter, fmtDate } from './image.js';
import { runQueue, effective, testKey, summarise, provider, activeKey } from './ai.js';
import { hasPlan, planSpan, plannedAt, variance, forecast, overall } from './plan.js';
import { h, s as svg, icon, iconBtn, level, toast, hush, guard, picture, forget, sheet, daysAgo, ago, day, longDay, clock, dayKey } from './ui.js';
import { stampSettings, stampedBlob } from './stamp.js';
import { watchTurn } from './motion.js';
import { takePicture } from './capture.js';
import { openViewer } from './viewer.js';
import { SYSTEMS, coords, isGrid, grid, parse, metres, far } from './geo.js';
import { miniMap, placeName, openMap, pin, fitAll, TILES } from './map.js';
import { openMarkup } from './markup.js';
import { zip, unzip, xlsx } from './zip.js';
import { dailyReport } from './report.js';
import * as nat from './native.js';

const root = document.getElementById('app');
const isProgress = p => p.kind !== 'issue';
const newest = (a, b) => b.takenAt.localeCompare(a.takenAt);
const title = l => `${l.name} – ${l.activity}`;
/** Progress of a location = the newest photo that has a figure. */
const progressOf = ps => { const p = ps.find(p => effective(p) != null); return p ? effective(p) : null; };
const pointsOf = ps => ps.filter(p => effective(p) != null).map(p => ({ t: +new Date(p.takenAt), v: effective(p), id: p.id })).reverse();
const wide = p => p.w > p.h;
const signed = n => n > 0 ? `+${n}` : n < 0 ? `−${-n}` : 'no change';

/* ---------- navigation ---------- */
let route = { name: 'home' }, cleanup = null, drawing = 0;
const screens = { home, diary, gallery, issues, issue: issueScreen, more, location: locationScreen, photo: photoScreen, camera, settings, stamp, map: mapScreen, point: pointScreen };
async function draw(moving) {
  const mine = ++drawing;
  const { node, off } = await screens[route.name](route) || {};
  if (mine !== drawing) { off?.(); return; }
  if (!node) return;
  const swap = () => {
    cleanup?.(); cleanup = off || null;
    root.replaceChildren(node);
    nat.darkScreen(route.name === 'camera');
    if (moving) scrollTo(0, 0);
  };
  if (moving && document.startViewTransition && !document.hidden) {
    const v = document.startViewTransition(swap);
    v.ready.catch(() => {}); v.finished.catch(() => {});
    await v.updateCallbackDone;
  } else swap();
}
const show = guard(() => draw(false)), move = guard(() => draw(true));
function go(name, params = {}, replace) {
  route = { name, ...params }; hush();
  history[replace ? 'replaceState' : 'pushState'](route, '');
  return move();
}
addEventListener('popstate', e => { document.querySelector('.zoom')?.close(); route = e.state || { name: 'home' }; hush(); move(); });
const back = () => history.back();
nat.onAndroidBack(() => {
  const d = document.querySelector('dialog[open]');
  if (d) { d.close(); return true; }
  const z = document.querySelector('.zoom');
  if (z) { z.close(); return true; }
  if (route.name === 'home') return false;
  back(); return true;
});
/** Lets a photo grow from its tile into the next screen. */
const morph = el => { document.querySelectorAll('[style*="view-transition-name"]').forEach(x => { x.style.viewTransitionName = ''; }); el.style.viewTransitionName = 'photo'; };
const nav = (t, sub, ...btns) => h('header', { class: 'nav' }, iconBtn('back', 'Back', back), h('div', { class: 't' }, h('h2', {}, t), sub && h('p', { class: 'soft' }, sub)), btns);
const TABS = [['home', 'grid', 'Locations'], ['issues', 'flag', 'Issues'], null, ['diary', 'diary', 'Diary'], ['more', 'more', 'More']];
const tabs = on => h('nav', { class: 'tabs', 'aria-label': 'Main' }, TABS.map(t => !t
  ? h('button', { class: 'snap', 'aria-label': 'Take photo', onclick: shoot }, icon('cam'))
  : h('button', { class: 'tab', 'aria-current': on === t[0] ? 'page' : null, onclick: () => on === t[0] ? scrollTo({ top: 0, behavior: 'smooth' }) : t[0] === 'home' ? back() : go(t[0], {}, on !== 'home') }, icon(t[1]), t[2])));

/* ---------- forms ---------- */
function form(heading, fields, save, extra) {
  const inputs = {}, err = h('p', { class: 'err', role: 'alert', hidden: true });
  const field = f => {
    inputs[f.id] = h(f.long ? 'textarea' : 'input', { type: f.long ? null : f.date ? 'date' : f.number ? 'number' : 'text', min: f.number ? 0 : null, inputmode: f.number ? 'numeric' : null, value: f.value || '', placeholder: f.eg, required: !f.optional, maxlength: f.date || f.number ? null : f.max || (f.long ? 400 : 80) });
    const label = h('label', { class: 'f' }, f.label, f.help && h('small', {}, f.help), inputs[f.id]);
    return f.options ? h('div', { class: 'stack', style: 'gap:10px' }, label, h('div', { class: 'quick', role: 'group', 'aria-label': `Suggestions for ${f.label}` }, f.options.map(o => h('button', { type: 'button', onclick: () => f.choose ? f.choose(inputs, o) : (inputs[f.id].value = o) }, o)))) : label;
  };
  const d = sheet(h('form', { method: 'dialog', onsubmit: guard(async e => {
    e.preventDefault();
    const v = Object.fromEntries(Object.entries(inputs).map(([k, i]) => [k, i.value.trim()]));
    if (!!v.planStart !== !!v.planFinish || (v.planStart && v.planFinish < v.planStart)) {
      err.textContent = v.planStart && v.planFinish ? 'The planned finish must be on or after the start.' : 'Enter both planned dates, or leave both empty.';
      err.hidden = false; return;
    }
    d.dataset.saved = 1; d.close(); await save(v);
  }) }, h('h2', {}, heading), fields.map(f => Array.isArray(f) ? h('div', { class: 'two' }, f.map(field)) : field(f)), err,
    h('div', { class: 'row' }, h('button', { type: 'button', class: 'btn', onclick: () => d.close() }, 'Cancel'), h('button', { class: 'btn main grow' }, 'Save'))), extra?.(() => d.close()));
  return d;
}
const ACTIVITIES = {
  Excavation: 'Excavated to formation level, trimmed and cleaned', Backfilling: 'All layers placed and compacted up to formation level', Blinding: 'Blinding poured and levelled over the full area',
  Formwork: 'All panels fixed, braced and ready for the pour', 'Rebar fixing': 'All bars fixed, tied and spaced, ready for inspection', Concrete: 'Full section poured, finished and curing',
  Blockwork: 'All walls up to slab soffit, openings formed', Plaster: 'All walls plastered and finished smooth', Waterproofing: 'Membrane laid over the full area, laps sealed, protection in place',
  'Pipe laying': 'All pipes laid, jointed and surrounded', Asphalt: 'All courses laid and rolled to final level', Kerbs: 'All kerbs laid, jointed and backed'
};
const locFields = l => [
  { id: 'name', label: 'Location', eg: 'Plot C1.2', value: l?.name },
  { id: 'activity', label: 'Activity', eg: 'Backfilling', value: l?.activity, choose: (inputs, name) => { inputs.activity.value = name; if (!inputs.doneMeans.value || Object.values(ACTIVITIES).includes(inputs.doneMeans.value)) inputs.doneMeans.value = ACTIVITIES[name]; }, options: Object.keys(ACTIVITIES) },
  { id: 'doneMeans', label: 'What does 100% look like?', help: 'Optional. The AI measures against this, so be specific.', eg: 'All layers placed and compacted up to formation level', value: l?.doneMeans, long: true, optional: true },
  [{ id: 'planStart', label: 'Planned start', date: true, optional: true, value: l?.planStart }, { id: 'planFinish', label: 'Planned finish', date: true, optional: true, value: l?.planFinish }],
  { id: 'weight', label: 'Weight in the project', help: 'Optional. For example its cost or quantity. Used for the overall percentage.', number: true, optional: true, value: l?.weight, eg: '1' }
];
function addProject() {
  form('New project', [{ id: 'name', label: 'Project name', eg: 'Backfilling works' }], async v => {
    const p = { id: db.uid(), name: v.name, createdAt: new Date().toISOString() };
    await db.put('projects', p); await setProject(p.id);
  });
}
const setProject = async id => { await db.put('settings', { id: 'current', projectId: id }); await show(); };
/** Camera button on the main screens. A photo needs a location, so ask for one first if there is none. */
const shoot = guard(async () => {
  const { project } = await currentProject();
  if (!project) return addProject();
  if ((await db.by('locations', 'project', project.id)).length) return go('camera');
  addLocation(project.id, l => go('camera', { locationId: l.id }), 'First, where are you?');
});
function addLocation(projectId, then = show, heading = 'New location') {
  form(heading, locFields(), async v => {
    const l = { id: db.uid(), projectId, ...v, createdAt: new Date().toISOString() };
    await db.put('locations', l); await then(l);
  });
}
async function deletePhotos(list) {
  for (const p of list) { await nat.deletePhotoCopy(p.copyPath).catch(() => {}); forget(p.id); }
  const ids = new Set(list.map(p => p.id));
  for (const i of await db.all('issues')) if (ids.has(i.photoId)) await db.remove('issues', i.id);
  await db.removePhotos([...ids]); saveRecords();
}

/* ---------- home ---------- */
async function currentProject() {
  const projects = (await db.all('projects')).sort((a, b) => a.name.localeCompare(b.name));
  const cur = (await db.get('settings', 'current'))?.projectId;
  return { projects, project: projects.find(p => p.id === cur) || projects[0] };
}
async function locationsOf(projectId) {
  const locs = await db.by('locations', 'project', projectId);
  return Promise.all(locs.map(async l => {
    const ps = (await db.by('photos', 'location', l.id)).filter(isProgress).sort(newest);
    return { l, ps, last: ps[0], v: progressOf(ps), src: ps[0] && await picture(ps[0]) };
  }));
}
/** Where a location is: the point the user set, or else where its latest photo was taken. */
const pointOf = (l, ps) => l.point || ps.find(p => p.gps)?.gps || null;
function header(projects, project, ...extra) {
  const pick = () => {
    const d = sheet(h('h2', {}, 'Projects'), h('div', {}, projects.map(p => h('button', { class: 'pick', 'aria-current': p.id === project.id ? 'true' : null, onclick: () => { d.close(); setProject(p.id); } }, h('h3', {}, p.name)))),
      h('button', { class: 'btn', onclick: () => { d.close(); addProject(); } }, icon('plus'), 'New project'));
  };
  return h('header', { class: 'top' }, h('button', { class: 'proj grow', 'aria-label': `Project: ${project.name}. Change project`, onclick: pick }, h('h1', {}, project.name), icon('down')), extra);
}
function planNote(l, ps) {
  const n = variance(l, pointsOf(ps));
  if (n == null) return null;
  return n <= -3 ? h('span', { class: 'late' }, `${-n}% behind plan`) : n >= 3 ? h('span', { class: 'good' }, `${n}% ahead of plan`) : h('span', { class: 'good' }, 'On plan');
}
function overallBar(rows) {
  const o = overall(rows);
  return h('div', { class: 'overall', role: 'img', 'aria-label': `Overall ${o.actual} percent${o.planned == null ? '' : `, planned ${o.planned} percent`}` }, h('div', { class: 'row' }, h('span', { class: 'grow' }, 'Overall'), h('b', { class: 'fig' }, o.actual + '%'), o.planned != null && h('span', { class: o.actual - o.planned <= -3 ? 'late' : 'soft' }, `plan ${o.planned}%`)),
    h('div', { class: 'track' }, h('i', { style: `width:${o.actual}%` }), o.planned != null && h('u', { style: `left:${o.planned}%` })));
}
let filter = 'all';
async function home() {
  const { projects, project } = await currentProject();
  if (!project) return { node: h('div', { class: 'wrap' }, h('div', { class: 'stack', style: 'padding-top:9vh' }, h('div', { style: 'width:132px;height:165px;--v:62', class: 'level big' }, h('div', { style: 'position:absolute;inset:38% 0 0;background:#BFD0F9' }), h('div', { class: 'line' }, h('span', { class: 'tag', style: 'font-size:28px' }, '62%'))),
      h('h1', {}, 'Photograph the work. See how far it has come.'),
      h('p', { class: 'lead', style: 'margin:0' }, 'Every photo is stamped with time and GPS, filed by location, and measured against the last one.'),
      h('button', { class: 'btn main wide', onclick: addProject }, 'Create your first project'), restoreButton('Restore a backup'))) };
  const rows = await locationsOf(project.id);
  rows.sort((a, b) => (b.last?.takenAt || b.l.createdAt).localeCompare(a.last?.takenAt || a.l.createdAt));
  const today = rows.filter(r => r.last && daysAgo(r.last.takenAt) === 0).length;
  const behind = r => { const n = variance(r.l, pointsOf(r.ps)); return n != null && n <= -3; };
  const sets = { all: ['All', rows], due: ['Not today', rows.filter(r => !r.last || daysAgo(r.last.takenAt) > 0)], late: ['Behind plan', rows.filter(behind)] };
  if (rows.length < 4 || !sets[filter][1].length) filter = 'all';
  const chips = rows.length > 3 ? h('div', { class: 'chips', role: 'group', 'aria-label': 'Show' }, Object.entries(sets).map(([k, [t, r]]) => (k === 'all' || r.length > 0) && h('button', { 'aria-pressed': k === filter, onclick: () => { filter = k; show(); } }, `${t} ${r.length}`))) : null;
  return { node: h('div', {}, h('div', { class: 'wrap tabbed' }, header(projects, project, rows.length > 0 && iconBtn('map', 'Show on map', () => go('map'))),
    h('p', { class: 'lead' }, !rows.length ? 'Add the places you photograph, one for each activity.' : today === rows.length ? h('b', {}, rows.length === 1 ? 'Photographed today' : `All ${rows.length} locations photographed today`) : [h('b', {}, `${today} of ${rows.length}`), ' photographed today']),
    rows.length > 1 && overallBar(rows), chips, h('div', { class: 'tiles' + (rows.length === 1 ? ' one' : '') }, sets[filter][1].map(({ l, ps, last, v, src }) => {
      const pic = level(src, v);
      return h('button', { class: 'tile', onclick: () => { morph(pic); go('location', { id: l.id }); } }, pic,
        h('h3', {}, l.name), h('p', {}, l.activity),
        h('p', { class: 'soft' }, last ? [`Last photo ${ago(last.takenAt)}`] : 'No photos yet'), h('p', {}, planNote(l, ps)));
    })),
    h('button', { class: 'btn wide addloc' + (rows.length ? '' : ' main'), onclick: () => addLocation(project.id) }, icon('plus'), 'Add location')),
    tabs('home')) };
}

/* ---------- diary: everything recorded, day by day ---------- */
async function diary() {
  const { projects, project } = await currentProject();
  const rows = await locationsOf(project.id), days = new Map();
  for (const r of rows) for (const p of r.ps) {
    const k = dayKey(p.takenAt);
    if (!days.has(k)) days.set(k, new Map());
    const d = days.get(k);
    if (!d.has(r.l.id)) d.set(r.l.id, { r, ps: [] });
    d.get(r.l.id).ps.push(p);
  }
  const list = [...days].sort((a, b) => b[0].localeCompare(a[0])).slice(0, 60);
  const aiOn = !!activeKey(await db.get('settings', 'ai')), logs = new Map((await db.by('logs', 'project', project.id)).map(l => [l.day, l])), nowKey = dayKey(Date.now());
  for (const k of [nowKey, ...logs.keys()]) if (!days.has(k)) { days.set(k, new Map()); list.push([k, days.get(k)]); }
  list.sort((a, b) => b[0].localeCompare(a[0]));
  const blocks = await Promise.all(list.map(async ([k, d]) => {
    const log = logs.get(k);
    const items = await Promise.all([...d.values()].map(async ({ r, ps }) => {
      const v = progressOf(ps), prior = r.ps.find(p => dayKey(p.takenAt) < k && effective(p) != null), before = prior ? effective(prior) : null;
      return { l: r.l, ps, v, since: prior && day(prior.takenAt), delta: v != null && before != null ? v - before : null, src: await picture(ps[0]), text: ps[0].note || (v == null ? '' : ps[0].ai?.change) || ps[0].ai?.summary || '' };
    }));
    const shareDay = guard(async () => {
      const chosen = items.flatMap(i => i.ps.map(p => ({ i, p }))).slice(0, 30), files = [];
      for (const [n, { i, p }] of chosen.entries()) files.push({ name: `${k} ${nat.safeName(i.l.name)} ${n + 1}.jpg`, blob: await stampedBlob(p) });
      const text = [`${project.name}, ${new Date(items[0].ps[0].takenAt).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })}`, '',
        ...items.map(i => `${title(i.l)}${i.v != null ? `: ${i.v}%` : ''}${i.delta ? ` (${signed(i.delta)} since ${i.since})` : ''}${i.text ? `\n${i.text}` : ''}`)].join('\n');
      await nat.shareImages(files, text);
    });
    return [h('div', { class: 'dayhead' }, h('h2', {}, longDay(k + 'T12:00')), items.length > 0 && h('button', { class: 'btn', 'aria-label': 'Share this day', onclick: shareDay }, icon('share'), 'Share'), (items.length > 0 || log) && h('button', { class: 'btn', 'aria-label': 'PDF report for this day', onclick: () => makeReport(k) }, icon('pdf'), 'PDF')),
      (log || k === nowKey) && h('button', { class: 'log', onclick: () => editLog(project.id, k, log) }, log ? h('div', {}, logRows(log).map(([a, b]) => h('p', {}, h('span', { class: 'soft' }, a + ': '), b))) : h('p', {}, h('b', {}, 'Add today’s site log'), h('br'), h('span', { class: 'soft' }, 'Weather, manpower, plant, delays')), icon(log ? 'edit' : 'plus')),
      (items.length > 0 || log) && !log?.summary && aiOn && daysAgo(k + 'T12:00') <= 1 && h('button', { class: 'btn wide', style: 'margin-bottom:12px', onclick: () => writeSummary(k) }, icon('spark'), 'Write summary with AI'),
      items.map(i => h('button', { class: 'entry', onclick: () => i.ps.length > 1 ? go('location', { id: i.l.id }) : go('photo', { id: i.ps[0].id }) }, level(i.src, i.v, 'small'),
        h('div', {}, h('h3', {}, i.l.name), h('p', { class: 'soft' }, `${i.l.activity}, ${i.ps.length} photo${i.ps.length > 1 ? 's' : ''}`),
          i.delta != null && h('p', { class: i.delta > 0 ? 'good' : 'soft' }, i.delta ? `${signed(i.delta)} points since ${i.since}` : `No change since ${i.since}`),
          i.text && h('p', {}, i.text))))];
  }));
  return { node: h('div', {}, h('div', { class: 'wrap tabbed' }, header(projects, project),
    blocks.map(b => h('section', {}, b)), !list.some(([, d]) => d.size) && h('p', { class: 'lead', style: 'margin-top:20px' }, rows.length ? 'Photos you take appear here, day by day.' : 'This project has no locations yet. Tap the camera to add one and take its first photo.')), tabs('diary')) };
}

/* ---------- location ---------- */
function status(p) {
  if (p.percent != null) return 'Set by you';
  switch (p.ai?.status) {
    case 'pending': return p.ai.message ? `${p.ai.message} Waiting to retry.` : 'Waiting for AI estimate';
    case 'error': return 'AI estimate failed';
    case 'done': return p.ai.percent == null ? 'AI could not judge this photo' : `${p.ai.by || 'AI'} estimate, ${p.ai.confidence} confidence`;
    default: return 'No progress recorded';
  }
}
function chart(l, pts, onPick) {
  const W = 348, H = 168, L = 34, R = 10, T = 8, B = 24, plan = hasPlan(l);
  let [t0, t1] = plan ? planSpan(l) : [pts[0].t, pts.at(-1).t];
  t0 = Math.min(t0, pts[0].t); t1 = Math.max(t1, pts.at(-1).t);
  if (t1 - t0 < 36e5) { t0 -= 18e5; t1 += 18e5; }
  const x = t => L + (t - t0) / (t1 - t0) * (W - L - R), y = v => T + (100 - v) / 100 * (H - T - B);
  const mark = svg('circle', { r: 6, style: 'fill:var(--line);stroke:var(--page);stroke-width:2.5' }), rule = svg('line', { y1: T, y2: H - B, style: 'stroke:var(--line);stroke-width:1;opacity:.45' });
  const same = dayKey(t0) === dayKey(t1), lab = same ? clock : day;
  const el = svg('svg', { class: 'chart', viewBox: `0 0 ${W} ${H}`, role: 'img', 'aria-label': `Progress from ${pts[0].v}% to ${pts.at(-1).v}%. Each figure is listed under Photos.` },
    [0, 50, 100].map(v => [svg('line', { x1: L, x2: W - R, y1: y(v), y2: y(v), style: 'stroke:var(--rule);stroke-width:1' }), Object.assign(svg('text', { x: L - 6, y: y(v) + 4, 'text-anchor': 'end' }), { textContent: v + '%' })]).flat(),
    Object.assign(svg('text', { x: L, y: H - 6 }), { textContent: lab(t0) }), Object.assign(svg('text', { x: W - R, y: H - 6, 'text-anchor': 'end' }), { textContent: lab(plan ? Math.max(planSpan(l)[1] - 1, pts.at(-1).t) : t1) }),
    plan && svg('polyline', { points: [t0, ...planSpan(l), t1].sort((a, b) => a - b).map(t => `${x(t)},${y(plannedAt(l, t))}`).join(' '), style: 'stroke:var(--slate);stroke-width:1.5;stroke-dasharray:4 5' }),
    svg('polygon', { points: `${x(pts[0].t)},${y(0)} ${pts.map(p => `${x(p.t)},${y(p.v)}`).join(' ')} ${x(pts.at(-1).t)},${y(0)}`, style: 'fill:var(--line);stroke:none;opacity:.12' }),
    svg('polyline', { points: pts.map(p => `${x(p.t)},${y(p.v)}`).join(' '), style: 'stroke:var(--line);stroke-width:2.5' }), rule, mark);
  const select = id => {
    const p = pts.find(p => p.id === id);
    for (const e of [mark, rule]) e.style.display = p ? '' : 'none';
    if (p) { mark.setAttribute('cx', x(p.t)); mark.setAttribute('cy', y(p.v)); rule.setAttribute('x1', x(p.t)); rule.setAttribute('x2', x(p.t)); }
  };
  const at = e => { const b = el.getBoundingClientRect(), px = (e.clientX - b.left) / b.width * W; onPick(pts.reduce((a, p) => Math.abs(x(p.t) - px) < Math.abs(x(a.t) - px) ? p : a).id); };
  el.addEventListener('pointerdown', at); el.addEventListener('pointermove', e => { if (e.buttons || e.pointerType === 'mouse') at(e); });
  return { el, select };
}
async function locationScreen({ id }) {
  const l = await db.get('locations', id);
  if (!l) { back(); return; }
  const every = await db.by('photos', 'location', id), locIssues = (await db.by('issues', 'project', l.projectId)).filter(i => i.locationId === id && i.status === 'open');
  const ps = every.filter(isProgress).sort(newest), old = [...ps].reverse();
  const v = progressOf(ps), pts = pointsOf(ps), diff = variance(l, pts), eta = forecast(pts);
  const src = await Promise.all(old.map(picture)), last = ps[0];
  // Compare photos taken the same way round: the newest direction if it has a pair, otherwise the other one.
  const pair = last && [wide(last), !wide(last)].map(w => old.filter(p => wide(p) === w)).find(g => g.length > 1), first = pair?.[0], now = pair?.at(-1);
  const sys = (await stampSettings()).system, spot = pointOf(l, ps), whereMap = h('span', { class: 'mini' }, icon('map'));
  if (spot) miniMap(spot, 0, 260).then(c => { if (c) whereMap.replaceChildren(c); }).catch(() => {});
  const edit = () => form('Edit location', locFields(l), async f => { await db.patch('locations', id, f); show(); }, close =>
    h('button', { type: 'button', class: 'btn bad', onclick: guard(async () => {
      if (!confirm(`Delete “${title(l)}” and its ${every.length} photos? This also removes the copies in your Documents folder.`)) return;
      close(); await deletePhotos(every); await db.remove('locations', id); back();
    }) }, 'Delete location'));

  let timer, mode = 'time', at = old.length - 1, graph;
  const stop = () => { clearInterval(timer); timer = null; play?.replaceChildren(icon('play')); play?.setAttribute('aria-label', 'Play time-lapse'); };
  const stage = h('div', { class: 'stage', style: `view-transition-name:photo;aspect-ratio:${last ? `${last.w}/${last.h}` : '4/3'}` });
  const range = h('input', { type: 'range', class: 'bar', min: 0, max: Math.max(1, old.length - 1), value: at, 'aria-label': 'Move through photos', oninput: () => { stop(); pick(+range.value); } });
  const play = h('button', { class: 'ico', 'aria-label': 'Play time-lapse', onclick: () => {
    if (timer) return stop();
    if (at === old.length - 1) pick(0);
    play.replaceChildren(icon('pause')); play.setAttribute('aria-label', 'Pause');
    timer = setInterval(() => { pick(at + 1); if (at === old.length - 1) stop(); }, 850);
  } }, icon('play'));
  const scrub = h('div', { class: 'scrub' }, play, range);
  stage.addEventListener('click', () => { if (mode === 'time' && last) { stop(); openViewer(old, at, p => fmtDate(p.takenAt)); } });
  function pick(n) {
    const quick = at === n; at = n; range.value = n; range.style.setProperty('--x', n / Math.max(1, old.length - 1) * 100 + '%');
    const p = old[n], pic = level(src[n], effective(p), 'big');
    if (!quick) pic.classList.add('fresh');
    stage.replaceChildren(...[...stage.querySelectorAll('.level')].slice(-1), pic, h('span', { class: 'd', style: 'left:0' }, fmtDate(p.takenAt)));
    stage.style.aspectRatio = `${p.w}/${p.h}`; stage.style.touchAction = ''; graph?.select(p.id);
  }
  function compare() {
    stage.style.touchAction = 'none'; stage.style.aspectRatio = `${now.w}/${now.h}`;
    stage.replaceChildren(h('img', { src: src[old.indexOf(now)], alt: 'Latest photo' }), h('img', { class: 'a', src: src[old.indexOf(first)], alt: 'First photo' }), h('div', { class: 'cut' }),
      h('span', { class: 'd', style: 'left:0' }, day(first.takenAt)), h('span', { class: 'd', style: 'right:0' }, day(now.takenAt)),
      h('input', { type: 'range', min: 0, max: 100, value: 50, 'aria-label': 'Compare first and latest photo', oninput: e => stage.style.setProperty('--p', e.target.value + '%') }));
  }
  const shareBtn = h('button', { class: 'btn wide', hidden: true, onclick: guard(async () => {
    const [a, b] = await Promise.all([db.get('blobs', first.id), db.get('blobs', now.id)]), text = `${title(l)}${v != null ? `: ${v}% complete` : ''}`;
    await nat.shareImages([{ blob: await beforeAfter(first, a.full, now, b.full, text), name: `${nat.safeName(l.name)} before and now.jpg` }], text);
  }) }, icon('share'), 'Share before and now');
  const setMode = m => { mode = m; stop(); segs.forEach(b => b.setAttribute('aria-pressed', b.dataset.m === m)); scrub.hidden = m !== 'time'; shareBtn.hidden = m !== 'compare'; m === 'time' ? pick(at) : compare(); };
  const segs = [['time', 'Time-lapse'], pair && ['compare', 'Before and now']].filter(Boolean).map(([m, t]) => h('button', { 'data-m': m, 'aria-pressed': m === mode, onclick: () => setMode(m) }, t));

  if (pts.length > 1) graph = chart(l, pts, pid => { if (mode !== 'time') setMode('time'); stop(); const n = old.findIndex(p => p.id === pid); if (n !== at) pick(n); });
  if (last) pick(at); else stage.append(level(null));

  const verdict = v == null ? null : v >= 100 ? 'Complete.' : diff == null ? (eta ? `At this pace, complete around ${day(eta)}.` : null)
    : `${diff <= -3 ? `${-diff}% behind plan.` : diff >= 3 ? `${diff}% ahead of plan.` : 'On plan.'}${eta ? ` At this pace, complete around ${day(eta)}.` : ''}`;
  const entries = ps.map((p, i) => { const e = effective(p), prev = progressOf(ps.slice(i + 1)); return h('button', { class: 'entry', onclick: () => go('photo', { id: p.id }) }, level(src[old.length - 1 - i], e, 'small'),
    h('div', {}, h('h3', {}, fmtDate(p.takenAt)), e != null && prev != null && e !== prev && h('p', { class: e > prev ? 'good' : 'soft' }, `${signed(e - prev)} points`),
      h('p', { class: 'soft' }, status(p)), (p.note || p.ai?.summary) && h('p', {}, p.note || (e != null && p.ai.change) || p.ai.summary))); });
  return { off: stop, node: h('div', {}, nav(l.name, l.activity, iconBtn('edit', 'Edit location', edit)), stage,
    h('div', { class: 'wrap tabbed' },
      ps.length > 1 && h('div', { class: 'sec', style: 'margin-top:14px' }, scrub, segs.length > 1 && h('div', { class: 'seg' }, segs), shareBtn),
      !last && h('p', { class: 'lead', style: 'margin-top:18px' }, 'Take the first photo from a spot you can return to. The next ones will line up with it.'),
      (verdict || graph) && h('section', { class: 'sec' }, verdict && h('p', { class: 'verdict' + (diff <= -3 && diff != null ? ' late' : '') }, verdict),
        graph && [graph.el, hasPlan(l) && h('div', { class: 'keys' }, h('span', {}, h('i'), 'Actual'), h('span', {}, h('i', { class: 'pl' }), 'Plan, straight line'))]),
      h('section', { class: 'sec', style: 'gap:8px' }, h('h2', {}, 'Where'), h('button', { class: 'whereis', 'aria-label': 'Set this location on the map', onclick: () => go('point', { id }) }, whereMap, h('span', { class: 'grow' }, spot ? [h('b', {}, coords(spot, sys, false)), h('small', {}, l.point ? 'Point set by you. Tap to move it.' : 'From the latest photo. Tap to set the exact point.')] : [h('b', {}, 'Not set'), h('small', {}, 'Tap to set this location on the map.')]), icon('next'))),
      last && !hasPlan(l) && h('button', { class: 'btn wide', style: 'margin-top:18px', onclick: edit }, 'Add planned dates to compare'),
      locIssues.length > 0 && h('button', { class: 'log', style: 'margin-top:26px', onclick: () => go(locIssues.length === 1 ? 'issue' : 'issues', { id: locIssues[0].id }) }, h('p', {}, h('b', { class: 'late' }, `${locIssues.length} open issue${locIssues.length > 1 ? 's' : ''}`), h('br'), h('span', { class: 'soft' }, locIssues[0].text)), icon('next')),
      last && h('section', { class: 'sec', style: 'gap:4px' }, h('h2', { style: 'margin-bottom:8px' }, 'Photos'), entries)),
    h('div', { class: 'tabs', style: 'grid-template-columns:1fr' }, h('button', { class: 'snap', 'aria-label': 'Take photo', onclick: () => go('camera', { locationId: id }) }, icon('cam')))) };
}

/* ---------- one photo ---------- */
async function photoScreen({ id }) {
  const p = await db.get('photos', id), b = p && await stampedBlob(p);
  if (!p || !b) { back(); return; }
  const sys = (await stampSettings()).system, l = await db.get('locations', p.locationId), url = URL.createObjectURL(b), ai = p.ai || {};
  let v = effective(p);
  const num = h('span', {}), src = h('p', { class: 'soft' }, status(p));
  const paint = () => { num.replaceChildren(v == null ? 'Not set' : String(v), v == null ? '' : h('small', {}, '%')); range.style.setProperty('--x', (v || 0) + '%'); };
  const range = h('input', { type: 'range', class: 'bar', min: 0, max: 100, value: v ?? 0, 'aria-label': 'Percentage complete', oninput: () => { v = +range.value; paint(); }, onchange: guard(async () => {
    await db.patch('photos', id, { percent: v }); src.textContent = 'Set by you'; undo.hidden = ai.percent == null; saveRecords(); toast(`Progress set to ${v}%`);
  }) });
  const undo = h('button', { class: 'btn', hidden: p.percent == null || ai.percent == null, onclick: guard(async () => { await db.patch('photos', id, { percent: null }); saveRecords(); show(); }) }, `Use the AI figure, ${ai.percent}%`);
  paint();
  let saved = p.note || '';
  const saveNote = async () => { const n = note.value.trim(); if (n === saved) return; saved = n; await db.patch('photos', id, { note: n }); saveRecords(); return true; };
  const note = h('textarea', { value: saved, placeholder: 'Delays, plant on site, anything to remember', maxlength: 400, onchange: guard(async () => { if (await saveNote()) toast('Note saved'); }) });
  const ask = guard(async () => {
    if (!activeKey(await db.get('settings', 'ai'))) { await go('settings'); return toast('Turn on AI estimates first'); }
    await db.patch('photos', id, { ai: { status: 'pending' }, percent: null }); await show(); runQueue(onAI);
  });
  const zoom = async () => { const all = (await db.by('photos', 'location', p.locationId)).filter(isProgress).sort(newest).reverse(); openViewer(all, all.findIndex(q => q.id === id), q => fmtDate(q.takenAt)); };
  const share = guard(() => nat.shareImages([{ blob: b, name: `${nat.safeName(l.name)} ${dayKey(p.takenAt)}.jpg` }], `${title(l)}\n${fmtDate(p.takenAt)}${v != null ? `\nProgress: ${v}%` : ''}${note.value.trim() ? `\n${note.value.trim()}` : ''}`));
  return { off: () => { saveNote().catch(console.error); setTimeout(() => URL.revokeObjectURL(url), 600); }, node: h('div', {}, nav(l.name, l.activity, iconBtn('share', 'Share photo', share)),
    h('button', { class: 'shot', 'aria-label': 'Zoom photo', onclick: zoom }, h('img', { src: url, alt: `${title(l)}, ${fmtDate(p.takenAt)}`, style: `aspect-ratio:auto ${p.w}/${Math.round(p.h * 1.08)}` })),
    h('div', { class: 'wrap' },
      h('div', { class: 'acts' }, h('button', { onclick: () => openMarkup(p, show) }, icon('pen'), p.marked ? 'Edit markup' : 'Mark up'), h('button', { onclick: () => raiseIssue(p, '') }, icon('flag'), 'Raise issue'), h('button', { 'aria-pressed': !p.nostamp, onclick: guard(async () => { await db.patch('photos', id, { nostamp: !p.nostamp }); show(); }) }, icon('stamp'), p.nostamp ? 'Show stamp' : 'Hide stamp')),
      h('section', { class: 'sec', style: 'margin-top:22px;gap:4px' }, h('p', { class: 'bignum' + (v == null ? ' unset' : '') }, num), src, range, undo,
        ai.status === 'error' && h('p', { class: 'err' }, ai.message)),
      ai.attention && h('section', { class: 'sec note' }, h('h2', {}, 'Worth checking'), h('p', {}, ai.attention), h('p', { class: 'soft' }, 'Noticed by AI in this photo. It is not a safety inspection.'), h('button', { class: 'btn', onclick: () => raiseIssue(p, ai.attention) }, icon('flag'), 'Raise as issue')),
      (ai.summary || ai.change) && h('section', { class: 'sec' }, h('h2', {}, `What ${ai.by || 'the AI'} sees`), ai.change && h('p', { style: 'font-weight:600' }, ai.change), ai.summary && h('p', {}, ai.summary)),
      ai.status !== 'pending' && h('button', { class: 'btn wide', style: 'margin-top:16px', onclick: ask }, ai.status ? 'Estimate again' : 'Estimate with AI'),
      h('section', { class: 'sec' }, h('label', { class: 'f' }, h('h2', {}, 'Note'), note)),
      h('section', { class: 'sec', style: 'gap:2px' }, h('h2', { style: 'margin-bottom:6px' }, 'Record'), h('p', {}, fmtDate(p.takenAt)), h('p', {}, coords(p.gps, sys)), p.place && h('p', {}, p.place),
        p.gps && h('a', { href: `https://www.google.com/maps/search/?api=1&query=${p.gps.lat},${p.gps.lng}`, target: '_blank', rel: 'noopener', style: 'color:var(--link);font-weight:600;padding:10px 0' }, 'Open in Maps')),
      h('div', { class: 'stack', style: 'margin-top:26px;gap:8px' }, h('button', { class: 'btn main wide', onclick: share }, icon('share'), 'Share to WhatsApp'),
        h('button', { class: 'btn bad wide', onclick: guard(async () => { if (confirm('Delete this photo? The copy in your Documents folder is removed too.')) { await deletePhotos([p]); back(); } }) }, 'Delete photo')))) };
}

/* ---------- camera ---------- */
async function camera({ locationId, kind: startKind, closes }) {
  const { project } = await currentProject();
  const rows = (await locationsOf(project.id)).sort((a, b) => a.l.name.localeCompare(b.l.name));
  const lastUsed = (await db.get('settings', 'lastLocation'))?.locationId;
  if (!rows.length) { back(); return; }
  let loc = (rows.find(r => r.l.id === locationId) || rows.find(r => r.l.id === lastUsed) || rows[0]).l;

  const video = h('video', { autoplay: true, playsinline: true }); video.muted = true;
  const ghost = h('img', { class: 'ghost', alt: '', hidden: true, style: 'opacity:.35' });
  let kind = startKind || 'progress';
  let stream, track, gps = null, busy = false, dead = false, watch, ghostOn = !!(await db.get('settings', 'overlay'))?.on, hasGhost = false, ghostT;
  const name = h('b', {}), gpsLine = h('small', {}, 'Finding GPS'), blink = h('div', { class: 'blink' }), horizon = h('div', { class: 'horizon', hidden: true });
  let phone = 0, turn = 0, hold = 'auto', zoomCaps = null, zoomNow = 1;
  const lastBtn = h('button', { class: 'last', 'aria-label': 'Open last photo' });
  const slider = h('input', { type: 'range', class: 'bar', min: 0, max: 80, value: 35, style: `--x:${35 / .8}%`, 'aria-label': 'Previous photo strength', oninput: e => { ghost.style.opacity = e.target.value / 100; e.target.style.setProperty('--x', e.target.value / .8 + '%'); wakeSlider(); } });
  const ghostCtl = h('div', { class: 'ghostctl glass rest', hidden: true }, slider);
  const ghostBtn = iconBtn('layers', 'Line up with last photo', guard(async () => { ghostOn = !ghostOn; paintGhost(); wakeSlider(); toast(ghostOn ? 'Line up with your last photo' : 'Overlay off', 1500); await db.put('settings', { id: 'overlay', on: ghostOn }); }));
  const wakeSlider = () => { ghostCtl.classList.remove('rest'); clearTimeout(ghostT); ghostT = setTimeout(() => ghostCtl.classList.add('rest'), 4000); };
  const paintGhost = () => {
    ghostBtn.style.visibility = hasGhost ? '' : 'hidden'; ghostBtn.classList.toggle('on', ghostOn); ghostBtn.setAttribute('aria-pressed', ghostOn);
    ghost.hidden = ghostCtl.hidden = !(hasGhost && ghostOn && kind === 'progress'); if (kind !== 'progress') ghostBtn.style.visibility = 'hidden';
  };
  const loadLast = async () => {
    const want = loc.id; name.textContent = title(loc);
    all = (await db.by('photos', 'location', want)).filter(isProgress).sort(newest), p = all[0], held = turn, side = Math.abs(turn) === 90;
    const like = all.find(q => wide(q) === side), src = p && await picture(p), over = like && await picture(like); // overlay only a photo taken the same way round
    if (want !== loc.id || held !== turn) return;
    hasGhost = !!like; if (like) ghost.src = over; ghost.classList.toggle('side', side); ghost.style.setProperty('--t', turn + 'deg'); paintGhost();
    lastBtn.classList.toggle('has', !!p);
    if (p) { lastBtn.replaceChildren(h('img', { src, alt: '' })); lastBtn.onclick = () => go('photo', { id: p.id }); }
  };
  const choose = () => {
    const near = r => { const g = pointOf(r.l, r.ps); return gps && g ? metres(gps, g) : null; };
    const list = rows.map(r => ({ ...r, d: near(r) })).sort((a, b) => (a.d ?? 1e9) - (b.d ?? 1e9));
    const d = sheet(h('h2', {}, 'Which location?'), h('div', {}, list.map(r => h('button', { class: 'pick', 'aria-current': r.l.id === loc.id ? 'true' : null, onclick: guard(async () => { d.close(); loc = r.l; await loadLast(); }) },
      r.src ? h('img', { src: r.src, alt: '' }) : h('span', { class: 'ph' }, icon('cam')), h('div', { class: 'grow' }, h('h3', {}, r.l.name), h('p', { class: 'soft' }, r.l.activity)),
      r.d != null && h('span', { class: 'soft' }, far(r.d))))));
  };

  // Map and place name for the stamp are fetched as soon as the position is known, so taking a photo never waits long.
  let around = null, digital = 1, flash = false, canFlash = false;
  const lookAround = async () => {
    const st = await stampSettings(), here = { ...gps };
    if (around && metres(around.g, here) < 40) return;
    const mine = around = { g: here, map: null, place: '' };
    mine.done = Promise.all([st.map !== false && miniMap(here, st.zoom || 0).then(m => { mine.map = m; }), st.showPlace !== false && placeName(here).then(n => { mine.place = n; })].map(p => p && p.catch(e => console.warn('map', e.message))));
  };
  async function record(source, w, ht) {
    const l = loc, takenAt = new Date().toISOString(), id = db.uid();
    const fix = gps && Date.now() - gps.at < 120000 ? { lat: gps.lat, lng: gps.lng, acc: gps.acc } : null;
    const s = await db.get('settings', 'ai'), st = await stampSettings();
    if (fix) { await lookAround(); await Promise.race([around.done, new Promise(ok => setTimeout(ok, 1500))]); }
    const near = fix ? around : null;
    const out = await cleanPhoto(source, w, ht, st.edge);
    const plain = kind === 'progress', off = l.point && fix ? metres(l.point, fix) : 0;
    const d = new Date(takenAt), z = n => String(n).padStart(2, '0');
    const copyPath = `${nat.safeName(project.name)}/${nat.safeName(title(l))}/${dayKey(d)}_${z(d.getHours())}${z(d.getMinutes())}${z(d.getSeconds())}_${id.slice(0, 4)}.jpg`;
    await db.addPhoto({ id, kind, projectId: project.id, locationId: l.id, takenAt, gps: fix, place: near?.place || '', w: out.w, h: out.h, percent: null, note: '', copyPath, ai: plain && activeKey(s) ? { status: 'pending' } : null }, { full: out.full, ...(near?.map && { map: await jpeg(near.map, .85) }) });
    await db.put('settings', { id: 'lastLocation', locationId: l.id });
    if (plain) toast(off > Math.max(200, fix?.acc * 2) ? `Saved, but you are ${far(off)} from ${l.name}` : `Saved to ${l.name}${fix ? '' : ' without GPS'}`, 5000, { label: 'Undo', run: guard(async () => { const p = await db.get('photos', id); if (p) await deletePhotos([p]); if (!dead) await loadLast(); toast('Photo removed'); }) });
    if (loc.id === l.id) await loadLast();
    stampedBlob({ id }).then(b => nat.savePhotoCopy(copyPath, b)).then(async () => { if (!await db.get('photos', id)) await nat.deletePhotoCopy(copyPath).catch(() => {}); saveRecords(); }).catch(e => { console.error(e); toast('Saved in the app, but the copy to Documents failed', 5000); });
    if (closes) { await db.patch('issues', closes, { status: 'closed', closedAt: takenAt, closePhotoId: id }); saveRecords(); back(); toast('Issue closed'); return; }
    if (!plain) { const p = await db.get('photos', id); raiseIssue(p, '', () => deletePhotos([p]).then(() => toast('Photo discarded'))); return; }
    runQueue(onAI);
  }
  const shutter = h('button', { class: 'shutter', 'aria-label': 'Take photo', disabled: true, onclick: guard(async () => {
    if (busy || !video.videoWidth) return;
    busy = true; shutter.disabled = true;
    try {
      shutter.classList.add('busy');
      const st = await stampSettings(), c = await takePicture({ video, track, turn, zoom: digital, edge: st.edge || 2560, fast: st.edge === 1920, flash: flash && canFlash });
      navigator.vibrate?.(30); blink.classList.remove('go'); void blink.offsetWidth; blink.classList.add('go');
      await record(c, c.width, c.height);
    } finally { busy = false; shutter.disabled = false; shutter.classList.remove('busy'); }
  }) });
  let lit = false, levelAt = 0;
  const torch = iconBtn('torch', 'Torch', guard(async () => {
    if (canFlash) { flash = !flash; torch.classList.toggle('on', flash); torch.setAttribute('aria-pressed', flash); return toast(flash ? 'Flash on' : 'Flash off'); }
    await track.applyConstraints({ advanced: [{ torch: !lit }] });
    lit = !lit; torch.classList.toggle('on', lit); torch.setAttribute('aria-pressed', lit);
  }), { hidden: true, class: 'ico glass' });
  const zooms = h('div', { class: 'zooms glass', hidden: true, role: 'group', 'aria-label': 'Zoom' });
  const setZoom = guard(async n => {
    zoomNow = Math.max(zoomCaps.min, Math.min(zoomCaps.max, n)); zoomLabel.textContent = `${+zoomNow.toFixed(1)}×`; zoomLabel.hidden = zoomNow === 1; clearTimeout(zoomT); zoomT = setTimeout(() => { zoomLabel.hidden = true; }, 1200);
    [...zooms.children].forEach(b => b.setAttribute('aria-pressed', Math.abs(b.dataset.z - zoomNow) < .05));
    if (zoomCaps.digital) { digital = zoomNow; video.style.transform = zoomNow === 1 ? '' : `scale(${zoomNow})`; } else await track.applyConstraints({ advanced: [{ zoom: zoomNow }] });
  });
  const zoomLabel = h('div', { class: 'zoomnow fig', hidden: true }); let zoomT;
  function setZooms(z) {
    if (zoomCaps && !zoomCaps.digital === !!z) return;
    z ||= { min: 1, max: 5, digital: true }; // no optical control offered: enlarge the picture instead
    zoomCaps = z; zoomNow = digital = 1; video.style.transform = '';
    const steps = z ? [z.min < .9 ? Math.max(z.min, .5) : null, 1, 2, 4].filter(n => n && n >= z.min && n <= z.max) : [];
    zooms.hidden = steps.length < 2;
    zooms.replaceChildren(...steps.map(n => h('button', { 'data-z': n, 'aria-pressed': n === 1, 'aria-label': `Zoom ${+n.toFixed(1)} times`, onclick: () => setZoom(n) }, `${+n.toFixed(1)}×`)));
  }
  const holdBtn = h('button', { class: 'ico glass', onclick: () => { hold = { auto: 'landscape', landscape: 'portrait', portrait: 'auto' }[hold]; applyTurn(); toast({ auto: 'Follows how you hold the phone', landscape: 'Always landscape', portrait: 'Always portrait' }[hold], 1600); } });
  function applyTurn() {
    const next = hold === 'auto' ? phone : hold === 'portrait' ? 0 : Math.abs(phone) === 90 ? phone : 90;
    const side = Math.abs(next) === 90, text = hold === 'auto' ? `Auto: ${side ? 'landscape' : 'portrait'}` : hold === 'landscape' ? 'Landscape' : 'Portrait';
    if (holdBtn.dataset.t !== text) { holdBtn.dataset.t = text; holdBtn.replaceChildren(icon('turn')); holdBtn.classList.toggle('on', hold !== 'auto'); holdBtn.setAttribute('aria-label', `Photo direction: ${text}. Change`); }
    if (next === turn) return;
    turn = next; node.style.setProperty('--turn', turn + 'deg'); loadLast().catch(console.error);
  }
  const stopTurn = watchTurn(m => {
    if (m.turn !== phone) { phone = m.turn; applyTurn(); }
    horizon.hidden = m.flat; if (m.flat) return;
    const off = Math.abs(m.lean); if (off >= 1) levelAt = 0; else levelAt ||= Date.now(); horizon.hidden = off > 25 || (levelAt && Date.now() - levelAt > 900);
    horizon.style.setProperty('--r', (phone + m.lean).toFixed(1) + 'deg'); horizon.classList.toggle('flat', Math.abs(m.lean) < 1);
  });
  // Pinch on the picture to zoom.
  const touch = new Map(); let pinch, waiting;
  const gap = () => { const [a, b] = [...touch.values()]; return Math.hypot(a.x - b.x, a.y - b.y); };
  const lift = e => { touch.delete(e.pointerId); pinch = null; };

  const kindSeg = h('div', { class: 'modes', role: 'group', 'aria-label': 'Photo type' }, [['progress', 'Progress'], ['issue', 'Issue']].map(([k, t]) => h('button', { 'aria-pressed': k === kind, onclick: e => { kind = k; [...kindSeg.children].forEach(b => b.setAttribute('aria-pressed', b === e.currentTarget)); paintGhost(); } }, t)));
  const node = h('div', { class: 'cam' }, h('div', { class: 'view', onpointerdown: e => { if (e.target.closest('button,input')) return; touch.set(e.pointerId, { x: e.clientX, y: e.clientY }); if (touch.size === 2) pinch = { d: gap(), z: zoomNow }; }, onpointermove: e => {
      if (!touch.has(e.pointerId)) return; touch.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (!pinch || !zoomCaps || waiting) return; waiting = true; setZoom(pinch.z * gap() / pinch.d).finally(() => { waiting = false; });
    }, onpointerup: lift, onpointercancel: lift }, video, ghost, horizon, zoomLabel, blink,
    h('div', { class: 'camtop' }, iconBtn('back', 'Back', back, { class: 'ico glass' }), h('button', { class: 'where glass', 'aria-label': 'Change location', onclick: choose }, h('span', { class: 'grow' }, name, gpsLine), icon('down')), torch, holdBtn),
    h('div', { class: 'camlow' }, ghostCtl, zooms)),
    h('div', { class: 'deck' }, closes ? h('p', { class: 'modes' }, 'Photograph the fix') : kindSeg, lastBtn, shutter, ghostBtn));

  const fallback = why => {
    const file = h('input', { type: 'file', accept: 'image/*', capture: 'environment', hidden: true, onchange: guard(async e => {
      const f = e.target.files[0]; if (!f) return;
      const bmp = await createImageBitmap(f); await record(bmp, bmp.width, bmp.height); bmp.close(); e.target.value = '';
    }) });
    node.append(h('div', { class: 'msg' }, h('h2', {}, 'Camera preview is off'), h('p', {}, why), file,
      h('button', { class: 'btn main', onclick: () => file.click() }, 'Use the phone’s camera app'), h('button', { class: 'btn', onclick: show }, 'Try again')));
  };
  async function start() {
    if (dead || document.hidden) return;
    try {
      stream?.getTracks().forEach(t => t.stop());
      const s = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: { ideal: 'environment' }, width: { ideal: 2560 }, height: { ideal: 1440 } } });
      if (dead) { s.getTracks().forEach(t => t.stop()); return; }
      stream = s; track = s.getVideoTracks()[0]; video.srcObject = s; await video.play();
      shutter.disabled = false; lit = false; torch.classList.remove('on');
      zoomCaps = null; const mine = track;
      // Android reports torch and zoom only some time after the camera has started.
      const check = async () => {
        if (dead || track !== mine) return;
        const can = track.getCapabilities?.() || {}; setZooms(can.zoom);
        if (can.torch) canFlash = false;
        else if (window.ImageCapture) canFlash = await new ImageCapture(track).getPhotoCapabilities().then(c => !!c.fillLightMode?.includes('flash')).catch(() => false);
        torch.hidden = !can.torch && !canFlash;
      };
      check(); setTimeout(check, 700); setTimeout(check, 2200);
    } catch (e) {
      if (dead) return;
      console.error(e);
      if (!node.querySelector('.msg')) fallback(e.name === 'NotAllowedError' ? 'Allow camera access for Site Progress in Android Settings > Apps > Site Progress > Permissions.' : 'The camera could not be opened. Another app may be using it.');
    }
  }
  const vis = () => { if (document.hidden) stream?.getTracks().forEach(t => t.stop()); else start(); };
  document.addEventListener('visibilitychange', vis);
  // Ask for the camera first, then GPS: Android shows one permission prompt at a time.
  start().finally(() => {
    if (dead) return;
    if (!navigator.geolocation) { gpsLine.textContent = 'GPS not available'; return; }
    watch = navigator.geolocation.watchPosition(
      g => { gps = { lat: g.coords.latitude, lng: g.coords.longitude, acc: g.coords.accuracy, at: Date.now() }; if (gps.acc < 100) lookAround().catch(console.error); gpsLine.textContent = `GPS accurate to ${Math.round(gps.acc)} m`; },
      e => { if (!gps) gpsLine.textContent = e.code === 1 ? 'GPS is off: allow location for this app' : 'No GPS signal yet'; },
      { enableHighAccuracy: true, maximumAge: 10000, timeout: 30000 });
  });
  applyTurn(); await loadLast();
  return { node, off: () => { dead = true; stopTurn(); document.removeEventListener('visibilitychange', vis); stream?.getTracks().forEach(t => t.stop()); if (watch != null) navigator.geolocation.clearWatch(watch); } };
}

/* ---------- maps ---------- */
const position = () => new Promise((ok, bad) => navigator.geolocation.getCurrentPosition(g => ok({ lat: g.coords.latitude, lng: g.coords.longitude, acc: g.coords.accuracy }), () => bad(new Error('Your position is not available. Check that location is on.')), { enableHighAccuracy: true, timeout: 15000, maximumAge: 20000 }));
/** Starts the map once its box is on the page and has a size. */
const whenShown = (el, fn) => { let n = 0; const t = setInterval(() => { if (el.isConnected && el.clientHeight) { clearInterval(t); fn(); } else if (++n > 200) clearInterval(t); }, 30); return () => clearInterval(t); };
async function mapScreen() {
  const { project } = await currentProject(), rows = await locationsOf(project.id), on = rows.map(r => ({ ...r, g: pointOf(r.l, r.ps) })).filter(r => r.g), box = h('div', { class: 'map' }); let m, me;
  const find = guard(async () => { const g = await position(); me?.remove(); me = pin(g).addTo(m); m.setView([g.lat, g.lng], Math.max(16, m.getZoom())); });
  const cancel = whenShown(box, () => { m = openMap(box, on[0]?.g || { lat: 24.45, lng: 54.4 }, on.length ? 16 : 9); for (const r of on) pin(r.g, r.l.name + (r.v == null ? '' : `  ${r.v}%`), variance(r.l, pointsOf(r.ps)) <= -3 ? 'behind' : '', () => go('location', { id: r.l.id })).addTo(m); if (on.length > 1) fitAll(m, on.map(r => r.g)); });
  return { off: () => { cancel(); m?.remove(); }, node: h('div', { class: 'full' }, nav('Map', on.length < rows.length ? `${rows.length - on.length} of ${rows.length} locations have no position yet` : project.name), box, h('button', { class: 'ico aim', 'aria-label': 'Go to my position', onclick: find }, icon('aim'))) };
}
async function pointScreen({ id }) {
  const l = await db.get('locations', id); if (!l) { back(); return; }
  const ps = (await db.by('photos', 'location', id)).filter(isProgress).sort(newest), sys = (await stampSettings()).system, box = h('div', { class: 'map' }), start = pointOf(l, ps);
  let typed, m, at = start || { lat: 24.45, lng: 54.4 }, me;
  const out = h('input', { type: 'text', 'aria-label': 'Coordinates', autocapitalize: 'off', onchange: () => { const g = parse(out.value, sys, at); if (!g) { toast(isGrid(sys) ? 'Type easting and northing, for example 239776 2671961' : 'Type latitude and longitude, for example 24.13869, 54.43935', 4500); return paint(); } typed = g; m.setView([g.lat, g.lng], 17, { animate: false }); at = g; paint(); } });
  const paint = () => { out.value = coords({ lat: at.lat, lng: at.lng }, sys, false); };
  const here = guard(async () => { const g = await position(); me?.remove(); me = pin(g).addTo(m); m.setView([g.lat, g.lng], 18); at = { lat: g.lat, lng: g.lng }; paint(); toast(`Accurate to ${Math.round(g.acc)} m`); });
  const cancel = whenShown(box, () => { m = openMap(box, at, start ? 17 : 9); m.on('move', () => { const c = m.getCenter(); if (typed && metres(typed, c) < 3) return; typed = null; at = { lat: c.lat, lng: c.lng }; paint(); }); if (!start) here(); }); paint();
  return { off: () => { cancel(); m?.remove(); }, node: h('div', { class: 'full' }, nav('Set the point', title(l)), h('div', { class: 'mapwrap' }, box, h('div', { class: 'cross' }), h('button', { class: 'ico aim', 'aria-label': 'Use my position', onclick: here }, icon('aim'))),
    h('div', { class: 'marktools' }, h('p', { class: 'soft' }, 'Move the map under the mark, or type the coordinates.'), out,
      h('div', { class: 'row' }, l.point && h('button', { class: 'btn', onclick: guard(async () => { await db.patch('locations', id, { point: null }); saveRecords(); back(); }) }, 'Clear'), h('button', { class: 'btn main grow', onclick: guard(async () => { await db.patch('locations', id, { point: { lat: at.lat, lng: at.lng } }); saveRecords(); back(); toast('Point saved'); }) }, 'Save point')))) };
}

/* ---------- issues ---------- */
const isLate = i => i.status === 'open' && i.due && i.due < dayKey(Date.now());
const dueText = i => i.due ? isLate(i) ? `Overdue since ${day(i.due + 'T12:00')}` : `Due ${day(i.due + 'T12:00')}` : '';
const issueFields = i => [
  { id: 'text', label: 'What is wrong?', eg: 'Exposed rebar at north wall', value: i?.text, long: true },
  [{ id: 'who', label: 'Assigned to', eg: 'Contractor, name', value: i?.who, optional: true }, { id: 'due', label: 'Fix by', date: true, value: i?.due, optional: true }]
];
/** onCancel runs if the form is closed without saving (used to discard a photo taken only for the issue). */
function raiseIssue(photo, text, onCancel) {
  const d = form('New issue', issueFields({ text }), async v => {
    const i = { id: db.uid(), projectId: photo.projectId, locationId: photo.locationId, photoId: photo.id, status: 'open', createdAt: new Date().toISOString(), ...v };
    await db.put('issues', i); saveRecords(); await go('issue', { id: i.id }, route.name === 'camera'); toast('Issue saved');
  });
  d.addEventListener('close', () => { if (!d.dataset.saved) onCancel?.(); });
}
async function issueRows(projectId) {
  const [list, locs, photos] = await Promise.all([db.by('issues', 'project', projectId), db.by('locations', 'project', projectId), db.all('photos')]);
  return Promise.all(list.map(async i => { const p = photos.find(p => p.id === i.photoId); return { i, l: locs.find(l => l.id === i.locationId), src: p && await picture(p) }; }));
}
let issueTab = 'open';
async function issues() {
  const { projects, project } = await currentProject();
  const all = await issueRows(project.id), open = all.filter(r => r.i.status === 'open').sort((a, b) => (a.i.due || '9').localeCompare(b.i.due || '9')), closed = all.filter(r => r.i.status !== 'open').sort((a, b) => (b.i.closedAt || '').localeCompare(a.i.closedAt || ''));
  const late = open.filter(r => isLate(r.i)).length, list = issueTab === 'open' ? open : closed;
  return { node: h('div', {}, h('div', { class: 'wrap tabbed' }, header(projects, project),
    h('p', { class: 'lead' }, open.length ? [h('b', {}, `${open.length} open issue${open.length > 1 ? 's' : ''}`), late ? [', ', h('span', { class: 'late' }, `${late} overdue`)] : ''] : 'No open issues.'),
    all.length > 0 && h('div', { class: 'chips', role: 'group', 'aria-label': 'Show' }, [['open', `Open ${open.length}`], ['closed', `Closed ${closed.length}`]].map(([k, t]) => h('button', { 'aria-pressed': k === issueTab, onclick: () => { issueTab = k; show(); } }, t))),
    list.map(({ i, l, src }) => h('button', { class: 'entry', onclick: () => go('issue', { id: i.id }) }, level(src, null, 'small'),
      h('div', {}, h('h3', {}, i.text), h('p', { class: 'soft' }, [l && title(l), i.who].filter(Boolean).join(', ')), i.status === 'open' ? i.due && h('p', { class: isLate(i) ? 'late' : 'soft' }, dueText(i)) : h('p', { class: 'good' }, `Closed ${day(i.closedAt)}`)))),
    !all.length && h('div', { class: 'stack', style: 'margin-top:4px' }, h('p', {}, 'Photograph a defect or a hazard, say who should fix it and by when, then send it on WhatsApp. When it is fixed, close it with a second photo.'),
      h('button', { class: 'btn main wide', onclick: () => newIssue(project.id) }, icon('flag'), 'Record an issue')),
    all.length > 0 && h('button', { class: 'btn wide addloc', onclick: () => newIssue(project.id) }, icon('plus'), 'Record an issue')), tabs('issues')) };
}
const newIssue = guard(async projectId => (await db.by('locations', 'project', projectId)).length ? go('camera', { kind: 'issue' }) : addLocation(projectId, l => go('camera', { kind: 'issue', locationId: l.id }), 'First, where is it?'));
async function issueScreen({ id }) {
  const i = await db.get('issues', id), p = i && await db.get('photos', i.photoId);
  if (!i || !p) { back(); return; }
  const l = await db.get('locations', i.locationId), fix = i.closePhotoId && await db.get('photos', i.closePhotoId), open = i.status === 'open';
  const photos = [p, fix].filter(Boolean), srcs = await Promise.all(photos.map(picture));
  const share = guard(async () => nat.shareImages(await Promise.all(photos.map(async (q, n) => ({ blob: await stampedBlob(q), name: `Issue ${nat.safeName(l.name)}${n ? ' fixed' : ''}.jpg` }))),
    [`${open ? 'Issue' : 'Issue closed'}: ${i.text}`, title(l), i.who && `Assigned to: ${i.who}`, open ? dueText(i) : `Closed ${day(i.closedAt)}`].filter(Boolean).join('\n')));
  return { node: h('div', {}, nav('Issue', title(l), iconBtn('edit', 'Edit issue', () => form('Edit issue', issueFields(i), async v => { await db.patch('issues', id, v); saveRecords(); show(); }))),
    photos.map((q, n) => h('button', { class: 'shot', style: 'position:relative;margin-bottom:4px', 'aria-label': 'Zoom photo', onclick: () => openViewer(photos, n, q => fmtDate(q.takenAt)) }, h('img', { src: srcs[n], alt: '', style: `aspect-ratio:auto ${q.w}/${q.h};max-height:66vh;object-fit:contain;background:var(--wash)` }), h('span', { class: 'tagd' }, fix ? n ? 'Fixed' : 'Found' : fmtDate(q.takenAt)))),
    h('div', { class: 'wrap' }, h('div', { class: 'acts' }, h('button', { onclick: () => openMarkup(p, show) }, icon('pen'), p.marked ? 'Edit markup' : 'Mark up'), h('button', { onclick: share }, icon('share'), 'Share')),
      h('section', { class: 'sec', style: 'gap:6px' }, h('p', { class: 'verdict' }, i.text), i.who && h('p', {}, `Assigned to ${i.who}`), open ? i.due && h('p', { class: isLate(i) ? 'late' : '' }, dueText(i)) : h('p', { class: 'good' }, `Closed ${day(i.closedAt)}`), h('p', { class: 'soft' }, `Found ${fmtDate(i.createdAt)}`)),
      h('div', { class: 'stack', style: 'margin-top:28px;gap:10px' },
        open ? [h('button', { class: 'btn main wide', onclick: () => go('camera', { locationId: l.id, kind: 'issue', closes: id }) }, icon('cam'), 'Photograph the fix and close'),
          h('button', { class: 'btn wide', onclick: guard(async () => { await db.patch('issues', id, { status: 'closed', closedAt: new Date().toISOString() }); saveRecords(); await show(); toast('Issue closed'); }) }, 'Close without a photo')]
          : h('button', { class: 'btn wide', onclick: guard(async () => { await db.patch('issues', id, { status: 'open', closedAt: null, closePhotoId: null }); saveRecords(); show(); }) }, 'Reopen issue'),
        h('button', { class: 'btn bad wide', onclick: guard(async () => { if (!confirm('Delete this issue?')) return; const mine = [p, fix].filter(q => q?.kind === 'issue'); await db.remove('issues', id); await deletePhotos(mine); back(); }) }, 'Delete issue')))) };
}

/* ---------- site log and daily report ---------- */
const logRows = g => [['Weather', g.weather], ['Manpower', g.manpower], ['Plant', g.plant], ['Notes', g.notes], ['Summary', g.summary]].filter(r => r[1]);
function editLog(projectId, k, g) {
  form(`Site log, ${day(k + 'T12:00')}`, [
    { id: 'weather', label: 'Weather', value: g?.weather, optional: true, eg: 'Clear, 26 °C', options: ['Clear', 'Hot', 'Windy', 'Dusty', 'Rain'] },
    { id: 'manpower', label: 'Manpower on site', number: true, value: g?.manpower, optional: true, eg: '24' },
    { id: 'plant', label: 'Plant and equipment', value: g?.plant, optional: true, long: true, eg: '1 excavator, 2 rollers, 6 tippers' },
    { id: 'notes', label: 'Work done, delays, visitors', value: g?.notes, optional: true, long: true, eg: 'Material delivery two hours late' },
    ...(g?.summary ? [{ id: 'summary', label: 'Summary for the report', value: g.summary, optional: true, long: true, max: 1500 }] : [])
  ], async v => { const id = `${projectId}_${k}`; if (Object.values(v).some(Boolean)) await db.put('logs', { ...g, id, projectId, day: k, ...v }); else await db.remove('logs', id); saveRecords(); show(); });
}
/** One day (from is empty) or a period. */
async function reportData(k, from) {
  const { project } = await currentProject(), rows = (await locationsOf(project.id)).sort((a, b) => a.l.name.localeCompare(b.l.name)), first = from || k, end = +new Date(k + 'T23:59:59');
  const logs = (await db.by('logs', 'project', project.id)).filter(g => g.day >= first && g.day <= k).sort((a, b) => a.day.localeCompare(b.day)), progress = [], photos = [], then = [];
  const pic = p => async () => createImageBitmap(await fetch(await picture(p)).then(r => r.blob())), head = p => clock(p.takenAt) + (effective(p) != null ? `, ${effective(p)}%` : '');
  for (const r of rows) {
    const upto = r.ps.filter(p => dayKey(p.takenAt) <= k), inside = upto.filter(p => dayKey(p.takenAt) >= first), before = upto.filter(p => dayKey(p.takenAt) < first), v = progressOf(upto), was = progressOf(before) ?? (from && inside.length > 1 ? progressOf([...inside].reverse()) : null);
    then.push({ l: r.l, v });
    if (upto.length || hasPlan(r.l)) progress.push({ name: r.l.name, activity: r.l.activity, planned: hasPlan(r.l) ? Math.round(plannedAt(r.l, end)) : null, actual: v, change: inside.length && v != null && was != null ? v === was ? 'None' : signed(v - was) : '' });
    if (from) { const z = inside[0], a = before[0] || inside.at(-1); if (z && a !== z) for (const [t, p] of [['Before', a], ['Now', z]]) photos.push({ title: `${r.l.name}, ${t.toLowerCase()}`, text: `${fmtDate(p.takenAt)}${effective(p) != null ? `, ${effective(p)}%` : ''}`, bitmap: pic(p) }); }
    else for (const p of [...inside].reverse()) photos.push({ title: title(r.l), text: [head(p), p.note || (effective(p) != null && p.ai?.change) || ''].filter(Boolean).join('. '), bitmap: pic(p) });
  }
  const all = await issueRows(project.id), open = all.filter(({ i }) => dayKey(i.createdAt) <= k && (i.status === 'open' || dayKey(i.closedAt) > k)), closed = all.filter(({ i }) => i.closedAt && dayKey(i.closedAt) >= first && dayKey(i.closedAt) <= k);
  return { project, logs, progress, photos, open, closed, total: then.length > 1 ? overall(then, end) : null };
}
const longDate = k => new Date(k + 'T12:00').toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' });
const factsOf = (d, k, from) => [`Project: ${d.project.name}`, from ? `Period: ${longDate(from)} to ${longDate(k)}` : `Date: ${longDate(k)}`, d.total && `Overall progress ${d.total.actual}%${d.total.planned != null ? `, planned ${d.total.planned}%` : ''}`,
  ...d.progress.map(p => `${p.name}, ${p.activity}: actual ${p.actual ?? 'unknown'}%${p.planned != null ? `, planned ${p.planned}%` : ''}${p.change ? `, change ${p.change} points` : ''}`),
  ...d.logs.map(g => `Site log ${g.day}: ${logRows({ ...g, summary: '' }).map(r => r.join(': ')).join('; ')}`), ...d.open.map(({ i, l }) => `Open issue at ${l?.name}: ${i.text}${i.due ? `, due ${i.due}${i.due < k ? ' (overdue)' : ''}` : ''}`), `Issues closed: ${d.closed.length}`].filter(Boolean).join('\n');
const writeSummary = guard(async k => {
  toast('Writing the summary', 30000);
  const d = await reportData(k), summary = await summarise(factsOf(d, k)), id = `${d.project.id}_${k}`, g = await db.get('logs', id);
  await db.put('logs', { id, projectId: d.project.id, day: k, ...g, summary }); saveRecords(); await show(); toast('Read it before you send the report', 4000);
});
const makeReport = guard(async (k, from) => {
  toast('Preparing the report', 30000);
  const d = await reportData(k, from), st = await stampSettings(); let summary = from ? '' : d.logs[0]?.summary;
  if (from && activeKey(await db.get('settings', 'ai'))) summary = await summarise(factsOf(d, k, from)).catch(() => '');
  const log = from ? d.logs.map(g => [day(g.day + 'T12:00'), [g.weather, g.manpower && `${g.manpower} people`, g.plant, g.notes].filter(Boolean).join('. ')]).filter(r => r[1]) : d.logs[0] ? logRows({ ...d.logs[0], summary: '' }) : [];
  const when = from ? `${longDate(from)} to ${longDate(k)}` : longDate(k);
  const pdf = await dailyReport({ project: d.project.name, company: st.company, logo: st.bitmap, date: when, heading: `${from ? 'Progress report' : 'Daily site report'}, ${when}`, period: !!from, summary, overall: d.total, log, progress: d.progress, photos: d.photos.slice(0, 60),
    issues: d.open.map(({ i, l }) => ({ text: i.text, where: l ? l.name : '', who: i.who, due: i.due && day(i.due + 'T12:00'), late: i.due && i.due < k })) });
  hush(); await nat.shareImages([{ blob: pdf, name: `${from ? 'Progress' : 'Daily'} report ${nat.safeName(d.project.name)} ${k}.pdf` }], '');
});
const makeSheet = guard(async () => {
  const { project } = await currentProject(), rows = await locationsOf(project.id), now = Date.now(), iss = await issueRows(project.id), sys = (await stampSettings()).system, stampT = t => `${dayKey(t)} ${clock(t)}`, P = v => v == null ? '' : { pct: v };
  const file = await xlsx([
    { name: 'Progress', widths: [26, 20, 34, 13, 13, 11, 11, 10, 13, 18, 10], rows: [['Location', 'Activity', 'Coordinates', 'Planned start', 'Planned finish', 'Planned today', 'Actual', 'Variance', 'Weight', 'Last photo', 'Photos'], ...rows.map(({ l, ps, v }) => [l.name, l.activity, pointOf(l, ps) ? coords(pointOf(l, ps), sys, false) : '', l.planStart || '', l.planFinish || '', P(hasPlan(l) ? Math.round(plannedAt(l, now)) : null), P(v), P(variance(l, pointsOf(ps))), Number(l.weight) || 1, ps[0] ? stampT(ps[0].takenAt) : '', ps.length])] },
    { name: 'Photo log', widths: [18, 26, 20, 11, 14, 13, 13, 11, 26, 44, 30], rows: [['Taken', 'Location', 'Activity', 'Progress', 'Source', ...(isGrid(sys) ? ['Easting', 'Northing'] : ['Latitude', 'Longitude']), 'Accuracy m', 'Place', 'What changed', 'Note'], ...rows.flatMap(({ l, ps }) => ps.map(p => [stampT(p.takenAt), l.name, l.activity, P(effective(p)), effective(p) == null ? '' : p.percent != null ? 'Set by user' : p.ai.by || 'AI', ...(!p.gps ? ['', ''] : isGrid(sys) ? [Math.round(grid(p.gps, sys).e * 10) / 10, Math.round(grid(p.gps, sys).n * 10) / 10] : [p.gps.lat, p.gps.lng]), p.gps ? Math.round(p.gps.acc) : '', p.place || '', p.ai?.change || p.ai?.summary || '', p.note || ''])).sort((a, b) => b[0].localeCompare(a[0]))] },
    { name: 'Issues', widths: [44, 26, 22, 12, 10, 18, 18], rows: [['Issue', 'Location', 'Assigned to', 'Fix by', 'Status', 'Found', 'Closed'], ...iss.map(({ i, l }) => [i.text, l?.name || '', i.who || '', i.due || '', i.status === 'open' ? 'Open' : 'Closed', stampT(i.createdAt), i.closedAt ? stampT(i.closedAt) : ''])] }
  ]);
  await nat.shareImages([{ blob: file, name: `Progress ${nat.safeName(project.name)} ${dayKey(now)}.xlsx` }], '');
});

/* ---------- backup ---------- */
const STORES = ['projects', 'locations', 'photos', 'issues', 'logs'];
const backup = guard(async () => {
  const data = { app: 'site-progress', version: 1, made: new Date().toISOString() };
  for (const s of STORES) data[s] = await db.all(s);
  const files = [];
  for (const p of data.photos) {
    files.push({ name: `photos/${p.id}.jpg`, data: async () => (await db.get('blobs', p.id)).full });
    files.push({ name: `maps/${p.id}.jpg`, data: async () => (await db.get('blobs', p.id)).map || new Blob([]) });
    if (p.marked) files.push({ name: `originals/${p.id}.jpg`, data: async () => { const b = await db.get('blobs', p.id); return b.orig || b.full; } });
  }
  const z = await zip([{ name: 'data.json', data: JSON.stringify(data) }, ...files], 'application/zip', (n, all) => { if (n % 5 === 0) toast(`Packing ${n} of ${all}`, 20000); });
  hush(); await nat.shareImages([{ blob: z, name: `Site Progress backup ${dayKey(Date.now())}.zip` }], '');
  await db.put('settings', { id: 'backup', at: Date.now() }); show();
});
function restoreButton(text) {
  const file = h('input', { type: 'file', hidden: true, onchange: guard(async () => {
    const f = file.files[0]; if (!f) return; file.value = '';
    const z = await unzip(f), info = z.get('data.json'); if (!info) throw new Error('This is not a Site Progress backup file.');
    const data = JSON.parse(await info.text()); if (data.app !== 'site-progress') throw new Error('This is not a Site Progress backup file.');
    let added = 0;
    const older = async (s, v) => { const mine = await db.get(s, v.id); return !mine || (mine.updatedAt || '') < (v.updatedAt || ''); };
    for (const p of data.photos) {
      const full = z.get(`photos/${p.id}.jpg`); if (!full || !await older('photos', p)) continue;
      const keep = async b => new Blob([await b.arrayBuffer()], { type: 'image/jpeg' }), orig = z.get(`originals/${p.id}.jpg`);
      forget(p.id); await db.putRaw('blobs', { id: p.id, full: await keep(full), ...(z.get(`maps/${p.id}.jpg`)?.size && { map: await keep(z.get(`maps/${p.id}.jpg`)) }), ...(orig && { orig: await keep(orig) }) }); await db.putRaw('photos', p);
      if (++added % 5 === 0) toast(`Restoring ${added} photos`, 20000);
    }
    for (const s of STORES) if (s !== 'photos') for (const v of data[s] || []) if (await older(s, v)) await db.putRaw(s, v);
    await show(); toast(`Restored ${added} photo${added === 1 ? '' : 's'}`, 4000); saveRecords();
  }) });
  return h('div', {}, file, h('button', { class: 'btn wide', onclick: () => file.click() }, icon('load'), text));
}

/* ---------- more ---------- */
async function more() {
  const { projects, project } = await currentProject(), rows = await locationsOf(project.id), iss = (await db.by('issues', 'project', project.id)).filter(i => i.status === 'open'), ai = await db.get('settings', 'ai'), st = await stampSettings(), bk = await db.get('settings', 'backup'), use = await navigator.storage?.estimate?.().catch(() => null);
  const behind = rows.filter(r => { const n = variance(r.l, pointsOf(r.ps)); return n != null && n <= -3; }).length, photos = rows.reduce((a, r) => a + r.ps.length, 0);
  const logoUrl = st.logo ? URL.createObjectURL(st.logo) : null;
  const item = (ic, t, sub, run, pic) => h('button', { class: 'opt', onclick: run }, pic || icon(ic), h('span', { class: 'grow' }, h('b', {}, t), h('small', {}, sub)), icon('next'));
  const fact = (n, t, bad) => h('div', {}, h('b', { class: 'fig' + (bad && n ? ' late' : '') }, String(n)), h('span', {}, t));
  const pickDay = () => { const i = h('input', { type: 'date', value: dayKey(Date.now()), max: dayKey(Date.now()), required: true }); const d = sheet(h('form', { method: 'dialog', onsubmit: () => makeReport(i.value) }, h('h2', {}, 'Daily report'), h('label', { class: 'f' }, 'Which day?', i), h('button', { class: 'btn main wide' }, 'Create PDF'))); return d; };
  const rem = await db.get('settings', 'reminder');
  const pickTime = () => { const i = h('input', { type: 'time', value: rem?.time || '16:00', required: true }); const set = time => guard(async () => { await nat.setReminder(time()); await db.put('settings', { id: 'reminder', time: time() }); d.close(); await show(); toast(time() ? `Reminder set for ${time()}` : 'Reminder off'); }); const d = sheet(h('h2', {}, 'Daily reminder'), h('label', { class: 'f' }, 'Remind me to take photos at', i), h('div', { class: 'row' }, rem?.time && h('button', { class: 'btn', onclick: set(() => '') }, 'Turn off'), h('button', { class: 'btn main grow', onclick: set(() => i.value) }, 'Set reminder'))); };
  const pickPeriod = () => { const now = Date.now(), a = h('input', { type: 'date', value: dayKey(now - 6 * 864e5), max: dayKey(now), required: true }), z = h('input', { type: 'date', value: dayKey(now), max: dayKey(now), required: true }); sheet(h('form', { method: 'dialog', onsubmit: () => a.value <= z.value ? makeReport(z.value, a.value) : toast('The first day must come before the last') }, h('h2', {}, 'Period report'), h('div', { class: 'quick', role: 'group', 'aria-label': 'Length' }, [['7 days', 6], ['14 days', 13], ['30 days', 29]].map(([t, n]) => h('button', { type: 'button', onclick: () => { a.value = dayKey(new Date(z.value + 'T12:00').getTime() - n * 864e5); } }, t))), h('div', { class: 'two' }, h('label', { class: 'f' }, 'From', a), h('label', { class: 'f' }, 'To', z)), h('button', { class: 'btn main wide' }, 'Create PDF'))); };
  const pickSystem = () => { const d = sheet(h('h2', {}, 'Coordinate system'), h('p', { class: 'soft' }, 'Used on the photo stamp, on screen and in the Excel file.'), h('div', {}, Object.entries(SYSTEMS).map(([k, t]) => h('button', { class: 'pick', 'aria-current': k === (st.system || 'dd') ? 'true' : null, onclick: guard(async () => { const { bitmap, ...keep } = st; d.close(); await db.put('settings', { ...keep, id: 'stamp', v: 2, system: k }); show(); }) }, h('span', { class: 'grow' }, h('h3', {}, t), h('p', { class: 'soft' }, coords({ lat: 24.13869, lng: 54.439354 }, k))))))); };
  const editProject = () => form('Project', [{ id: 'name', label: 'Project name', value: project.name }], async v => { await db.patch('projects', project.id, v); show(); }, close => h('button', { type: 'button', class: 'btn bad', onclick: guard(async () => {
    if (!confirm(`Delete “${project.name}” with all its locations, photos and issues? Copies in your Documents folder are removed too.`)) return;
    close(); for (const r of rows) await deletePhotos(await db.by('photos', 'location', r.l.id));
    for (const s of ['locations', 'issues', 'logs']) for (const v of await db.by(s, 'project', project.id)) await db.remove(s, v.id);
    await db.remove('projects', project.id); saveRecords(); back();
  }) }, 'Delete project'));
  return { node: h('div', {}, h('div', { class: 'wrap tabbed' }, header(projects, project),
    h('div', { class: 'facts' }, fact(rows.length, rows.length === 1 ? 'location' : 'locations'), fact(photos, photos === 1 ? 'photo' : 'photos'), fact(behind, 'behind plan', 1), fact(iss.length, iss.length === 1 ? 'open issue' : 'open issues', 1)),
    h('section', { class: 'opts' }, item('photos', 'All photos', 'Search, choose several, share or delete', () => go('gallery'))),
    h('section', { class: 'opts' }, h('h2', {}, 'Reports'), item('pdf', 'Daily report', 'PDF with site log, progress, issues and photos', pickDay), item('pdf', 'Period report', 'PDF for a week or month, with before and now photos', pickPeriod), item('sheet', 'Progress table', 'Excel file with plan, actual, photo log and issues', makeSheet)),
    h('section', { class: 'opts' }, h('h2', {}, 'Set up'), item('stamp', 'Company name and logo', st.logo || st.company ? `${st.company || 'Logo added'}. Shown on photos and reports` : 'Add your logo to photos and reports', () => go('stamp', { focus: 'logo' }), logoUrl && h('img', { class: 'logo', src: logoUrl, alt: '' })), item('edit', 'This project', 'Rename or delete', editProject), item('cam', 'Photo and stamp', `Size, background, details, ${st.edge > 2560 ? 'maximum' : st.edge === 1920 ? 'fast' : 'standard'} quality`, () => go('stamp')), item('grat', 'Coordinate system', SYSTEMS[st.system || 'dd'], pickSystem), item('bell', 'Daily reminder', rem?.time ? `Every day at ${rem.time}` : 'Off', pickTime), item('spark', 'AI estimates', ai?.on ? `On, ${provider(ai) === 'gemini' ? 'Google Gemini' : 'Anthropic Claude'}` : 'Off', () => go('settings'))),
    h('section', { class: 'opts' }, h('h2', {}, 'Backup'), h('p', { class: bk ? 'soft' : 'late' }, bk ? `Last backup ${ago(bk.at)}.` : 'Never backed up. If this phone is lost, so are the records.'),
      h('div', { class: 'stack', style: 'gap:10px;margin-top:10px' }, h('button', { class: 'btn main wide', onclick: backup }, icon('save'), 'Back up everything'), restoreButton('Restore a backup')),
      h('p', { class: 'soft', style: 'margin-top:12px' }, `Save the file to Google Drive or a computer. It covers all projects, but not your AI key.${use?.usage ? ` The app uses ${(use.usage / 1048576).toFixed(0)} MB.` : ''}`))), tabs('more')), off: () => logoUrl && URL.revokeObjectURL(logoUrl) };
}
async function stamp({ focus }) {
  const st = await stampSettings(), v = { place: st.place, back: st.back, size: st.size, corner: st.corner, zoom: st.zoom || 0, edge: st.edge || 2560, logo: st.logo || null }, brand = focus === 'logo';
  const last = (await db.all('photos')).sort(newest)[0], { project } = await currentProject(), loc = last && await db.get('locations', last.locationId);
  const box = (on) => h('input', { type: 'checkbox', checked: on }), gps = box(st.showGps !== false), mapOn = box(st.map !== false), placeOn = box(st.showPlace !== false), proj = box(st.showProject !== false);
  const tiles = h('input', { type: 'text', value: st.tiles || '', placeholder: TILES, autocapitalize: 'off', spellcheck: 'false' }), company = h('input', { type: 'text', value: st.company || '', maxlength: 60, placeholder: 'Your company' });
  const spot = last?.gps || { lat: 24.13869, lng: 54.439354, acc: 5 }, view = h('img', { class: 'sample', alt: 'Preview of the stamp' }), clear = h('button', { class: 'btn bad', hidden: true, onclick: () => { v.logo = null; paint(); } }, 'Remove');
  let base = last && await createImageBitmap(await fetch(await picture(last)).then(r => r.blob())), url, turn = 0;
  if (!base) { base = Object.assign(document.createElement('canvas'), { width: 1440, height: 810 }); const x = base.getContext('2d'); x.fillStyle = '#8FB4DC'; x.fillRect(0, 0, 1440, 340); x.fillStyle = '#C9A877'; x.fillRect(0, 340, 1440, 470); }
  const paint = guard(async () => {
    const mine = ++turn, plain = document.createElement('canvas'); plain.width = base.width; plain.height = base.height; plain.getContext('2d').drawImage(base, 0, 0);
    const info = { location: loc?.name || 'Plot C1.2', activity: loc?.activity || 'Backfilling', date: fmtDate(last?.takenAt || new Date().toISOString()), project: proj.checked ? project?.name || 'Project name' : '', coords: gps.checked ? coords(spot, st.system) : '', area: placeOn.checked ? last?.place || 'Place name' : '', company: company.value.trim(), logo: v.logo ? await createImageBitmap(v.logo) : null, map: mapOn.checked && v.place !== 'none' ? await miniMap(spot, v.zoom) : null };
    const c = v.place === 'none' ? plain : await drawStamp(plain, info, v), blob = await jpeg(c, .85);
    if (mine !== turn) return; if (url) URL.revokeObjectURL(url); view.src = url = URL.createObjectURL(blob); clear.hidden = !v.logo; view.style.objectPosition = v.place === 'on' && v.corner === 'top' ? 'top' : 'bottom';
    for (const e of [sizeBox, backBox, details]) e.hidden = v.place === 'none'; cornerBox.hidden = v.place !== 'on';
    const want = v.place === 'below' ? 'below' : 'on'; if (backBox.dataset.p !== want) { backBox.dataset.p = want; const opts = want === 'on' ? [['clear', 'None'], ['shade', 'Shaded']] : [['navy', 'Blue'], ['black', 'Black'], ['white', 'White']]; if (!opts.some(o => o[0] === v.back)) { v.back = opts[0][0]; backBox.replaceChildren(pick('Background', 'back', opts)); paint(); } else backBox.replaceChildren(pick('Background', 'back', opts)); }
  });
  const pick = (label, key, opts, note) => { const bs = opts.map(([n, t]) => h('button', { 'aria-pressed': n === v[key], onclick: e => { v[key] = n; bs.forEach(b => b.setAttribute('aria-pressed', b === e.currentTarget)); paint(); } }, t)); return h('div', { role: 'group', 'aria-label': label }, h('b', {}, label), h('div', { class: 'seg', style: 'margin-top:8px' }, bs), note && h('p', { class: 'soft', style: 'margin-top:8px' }, note)); };
  const sizeBox = pick('Text size', 'size', [[.72, 'Small'], [1, 'Medium'], [1.4, 'Large'], [1.8, 'Largest']]), backBox = h('div', {}), cornerBox = pick('Position', 'corner', [['bottom', 'Bottom'], ['top', 'Top']]);
  const check = (i, t) => h('label', { class: 'check' }, i, t), details = h('div', {}, h('b', {}, 'Show'), h('div', { class: 'two' }, check(gps, 'Coordinates'), check(mapOn, 'Map'), check(placeOn, 'Place name'), check(proj, 'Project')));
  const file = h('input', { type: 'file', accept: 'image/*', hidden: true, onchange: guard(async () => { const f = file.files[0]; if (!f) return; const b = await createImageBitmap(f), k = Math.min(1, 800 / Math.max(b.width, b.height)), c = document.createElement('canvas'); c.width = Math.round(b.width * k); c.height = Math.round(b.height * k); const x = c.getContext('2d'); x.imageSmoothingQuality = 'high'; x.drawImage(b, 0, 0, c.width, c.height); v.logo = await new Promise(ok => c.toBlob(ok, 'image/png')); file.value = ''; paint(); }) });
  for (const i of [gps, proj, mapOn, placeOn]) i.addEventListener('change', paint); company.addEventListener('input', paint); paint();
  const save = guard(async () => { await db.put('settings', { id: 'stamp', v: 2, system: st.system, company: company.value.trim(), ...v, showGps: gps.checked, showProject: proj.checked, map: mapOn.checked, showPlace: placeOn.checked, tiles: /^https:.*\{z\}.*\{[xy]\}.*\{[xy]\}/.test(tiles.value.trim()) ? tiles.value.trim() : '' }); back(); toast('Saved. All photos now use this stamp.', 3500); });
  return { off: () => url && URL.revokeObjectURL(url), node: h('div', {}, nav(brand ? 'Company and logo' : 'Photo and stamp'), h('div', { class: 'samplebox' + (brand ? '' : ' near') }, view), h('div', { class: 'wrap' }, h('div', { class: 'stack', style: 'margin-top:18px;gap:24px' },
    brand ? [h('label', { class: 'f' }, 'Company name', company), h('div', {}, h('b', {}, 'Logo'), h('p', { class: 'soft', style: 'margin:2px 0 8px' }, 'A PNG or JPG from your phone. It appears on every photo and on PDF reports.'), h('div', { class: 'row' }, file, h('button', { class: v.logo ? 'btn' : 'btn main', onclick: () => file.click() }, icon('load'), v.logo ? 'Change logo' : 'Upload logo'), clear))]
      : [pick('Stamp', 'place', [['on', 'On photo'], ['below', 'Below'], ['none', 'Off']]), sizeBox, backBox, cornerBox, details,
        pick('Map area', 'zoom', [[0, 'Auto'], [14, 'Wide'], [16, 'Area'], [18, 'Close']], 'The map and place name come from OpenStreetMap, which receives the photo’s position.'),
        pick('Photo quality', 'edge', [[1920, 'Fast'], [2560, 'Standard'], [4096, 'Maximum']], 'Standard and Maximum use the camera’s full still photo. Maximum takes two to three times the space. Fast copies the preview.'),
        h('details', {}, h('summary', {}, 'Use another map'), h('label', { class: 'f', style: 'margin-top:10px' }, 'Tile address', h('small', {}, 'For a map or satellite service you have a licence for. It must contain {z}, {x} and {y}.'), tiles))],
    h('button', { class: 'btn main wide', onclick: save }, 'Save')))) };
}

/* ---------- all photos ---------- */
const chosen = new Set(); let galleryLoc = '';
async function gallery() {
  const { project } = await currentProject(), locs = (await db.by('locations', 'project', project.id)).sort((a, b) => a.name.localeCompare(b.name)), all = (await db.all('photos')).filter(p => p.projectId === project.id).sort(newest);
  if (galleryLoc && !locs.some(l => l.id === galleryLoc)) galleryLoc = ''; chosen.clear();
  const list = all.filter(p => !galleryLoc || p.locationId === galleryLoc), name = new Map(locs.map(l => [l.id, l.name])); let choosing = false;
  const months = Map.groupBy ? Map.groupBy(list, p => dayKey(p.takenAt)) : list.reduce((m, p) => m.set(dayKey(p.takenAt), [...(m.get(dayKey(p.takenAt)) || []), p]), new Map()), cells = new Map();
  const bar = h('div', { class: 'pickbar', hidden: true }), paint = () => { bar.hidden = !choosing; for (const [id, c] of cells) { c.classList.toggle('sel', chosen.has(id)); c.setAttribute('aria-pressed', choosing ? chosen.has(id) : false); } count.textContent = chosen.size ? `${chosen.size} chosen` : 'Tap the photos you want'; for (const b of bar.querySelectorAll('.act')) b.disabled = !chosen.size; toggle.textContent = choosing ? 'Done' : 'Select'; };
  const count = h('b', { class: 'grow' }), toggle = h('button', { class: 'btn', style: 'min-height:44px', onclick: () => { choosing = !choosing; chosen.clear(); paint(); } }, 'Select'), picked = () => list.filter(p => chosen.has(p.id));
  bar.append(count, h('button', { class: 'btn main act', onclick: guard(async () => { const some = picked(); if (some.length > 30) return toast('WhatsApp takes 30 photos at a time. Choose fewer.', 4000); toast('Preparing photos', 20000); const files = []; for (const [n, p] of some.entries()) files.push({ name: `${dayKey(p.takenAt)} ${nat.safeName(name.get(p.locationId))} ${n + 1}.jpg`, blob: await stampedBlob(p) }); hush(); await nat.shareImages(files, project.name); }) }, icon('share'), 'Share'),
    h('button', { class: 'btn bad act', onclick: guard(async () => { const some = picked(); if (!confirm(`Delete ${some.length} photo${some.length > 1 ? 's' : ''}? The copies in your Documents folder are removed too.`)) return; await deletePhotos(some); await show(); toast('Deleted'); }) }, 'Delete'));
  const seen = new IntersectionObserver(es => { for (const e of es) if (e.isIntersecting) { seen.unobserve(e.target); picture(e.target.photo).then(src => { e.target.querySelector('img').src = src; }).catch(console.error); } }, { rootMargin: '600px' });
  const cell = p => { const v = effective(p), c = h('button', { class: 'cell', 'aria-label': `${name.get(p.locationId)}, ${fmtDate(p.takenAt)}`, onclick: () => { if (choosing) { chosen.has(p.id) ? chosen.delete(p.id) : chosen.add(p.id); paint(); } else openViewer(list, list.indexOf(p), q => `${name.get(q.locationId)}, ${fmtDate(q.takenAt)}`); } }, h('img', { alt: '' }), p.kind === 'issue' ? h('span', { class: 'mk late' }, 'Issue') : v != null && h('span', { class: 'mk' }, v + '%'), h('i', {}, icon('check'))); c.photo = p; cells.set(p.id, c); seen.observe(c); return c; };
  const node = h('div', {}, nav('All photos', `${list.length} photo${list.length === 1 ? '' : 's'}`, list.length > 0 && toggle), h('div', { class: 'wrap', style: 'padding-bottom:calc(var(--bot) + 110px)' },
    locs.length > 1 && h('div', { class: 'quick', style: 'margin-top:8px' }, [['', 'All locations'], ...locs.map(l => [l.id, l.name])].map(([id, t]) => h('button', { class: id === galleryLoc ? 'now' : '', 'aria-pressed': id === galleryLoc, onclick: () => { galleryLoc = id; show(); } }, t))),
    [...months].map(([k, ps]) => h('section', {}, h('h2', { class: 'gday' }, longDay(k + 'T12:00')), h('div', { class: 'cells' }, ps.map(cell)))), !list.length && h('p', { class: 'lead', style: 'margin-top:20px' }, 'No photos here yet.')), bar);
  paint(); return { node, off: () => seen.disconnect() };
}

/* ---------- settings ---------- */
const SERVICES = {
  gemini: { field: 'geminiKey', name: 'Google Gemini (free)', key: 'Google API key', eg: 'AQ.… or AIza…',
    about: 'Free up to a daily limit. Photos over the limit wait and are checked later. Google may use free-tier photos to improve its products, so do not use it for confidential sites. Get a key at aistudio.google.com.' },
  claude: { field: 'key', name: 'Anthropic Claude (paid)', key: 'Anthropic API key', eg: 'sk-ant-…',
    about: 'You pay Anthropic for each photo. Set a monthly spending limit. Get a key at platform.claude.com.' }
};
async function settings() {
  const s = await db.get('settings', 'ai') || { id: 'ai', on: false };
  let who = provider(s);
  const keys = { gemini: s.geminiKey || '', claude: s.key || '' };
  const key = h('input', { type: 'password', autocomplete: 'off', autocapitalize: 'off', spellcheck: 'false', oninput: () => { keys[who] = key.value.trim(); } });
  const on = h('input', { type: 'checkbox', checked: s.on });
  const about = h('p', {}), keyName = h('span', {}), msg = h('p', { role: 'status' });
  const paint = () => { const v = SERVICES[who]; about.textContent = v.about; keyName.textContent = v.key; key.placeholder = v.eg; key.value = keys[who]; msg.textContent = ''; };
  const radios = Object.entries(SERVICES).map(([id, v]) => h('label', { class: 'check' },
    h('input', { type: 'radio', name: 'service', value: id, checked: id === who, onchange: () => { who = id; paint(); } }), v.name));
  paint();
  const save = guard(async e => {
    const btn = e.currentTarget;
    let next = { ...s, id: 'ai', on: on.checked, provider: who, key: keys.claude, geminiKey: keys.gemini };
    msg.className = 'err';
    if (next.on && !keys[who]) { msg.textContent = 'Paste your API key to turn on AI estimates.'; return; }
    if (next.on) {
      btn.disabled = true; msg.className = 'soft'; msg.textContent = 'Checking the key…';
      try { next = { ...next, ...await testKey(next) }; }
      catch (x) {
        if (!x.retry) { msg.className = 'err'; msg.textContent = x.message || 'The key could not be checked.'; return; }
        toast(x.limit ? 'Saved. The free limit is used up for now, so photos will wait.' : 'No connection, so the key was saved but not checked', 4000);
      } finally { btn.disabled = false; }
    }
    await db.put('settings', next);
    msg.className = 'soft'; msg.textContent = next.on ? 'AI estimates are on. New photos are assessed automatically.' : 'Saved. AI estimates are off.';
    runQueue(onAI);
  });
  return { node: h('div', {}, nav('AI estimates'), h('div', { class: 'wrap' },
    h('section', { class: 'stack', style: 'margin-top:12px' }, 
      h('p', {}, 'Each new photo, plus the previous one from the same location, is sent to the service you choose, which estimates the percentage complete.'),
      h('label', { class: 'check' }, on, 'Estimate progress automatically'),
      h('div', { role: 'radiogroup', 'aria-label': 'AI service' }, radios), about,
      h('label', { class: 'f' }, keyName, h('small', {}, 'Stored only on this phone.'), key),
      h('button', { class: 'btn main wide', onclick: save }, 'Save'), msg))) };
}

/* ---------- background work ---------- */
async function onAI(id) {
  saveRecords();
  if (route.name === 'camera') {
    const p = await db.get('photos', id);
    if (p?.ai?.status !== 'done') return;
    const l = await db.get('locations', p.locationId);
    for (let n = 0; n < 12 && document.querySelector('#toast.show'); n++) await new Promise(ok => setTimeout(ok, 500)); // do not cover Undo or a warning
    if (route.name !== 'camera') return;
    toast(p.ai.percent == null ? `${l.name}: AI could not judge this photo` : `${l.name}: about ${p.ai.percent}% complete`, 4500);
    return;
  }
  if (document.querySelector('dialog[open]')) return;
  const busy = /INPUT|TEXTAREA/.test(document.activeElement?.tagName);
  if (['home', 'diary', 'location', 'more'].includes(route.name) || (route.name === 'photo' && route.id === id && !busy)) show();
}
/** Plain-text copy of all records beside the photos, never including the API key. */
let recT;
function saveRecords() {
  if (!nat.isNative) return;
  clearTimeout(recT);
  recT = setTimeout(async () => {
    try {
      let inst = await db.get('settings', 'install');
      if (!inst) { inst = { id: 'install', tag: db.uid().slice(0, 8) }; await db.put('settings', inst); }
      const [projects, locations, photos, issues, logs] = await Promise.all(['projects', 'locations', 'photos', 'issues', 'logs'].map(db.all));
      await nat.saveText(`records-${inst.tag}.json`, JSON.stringify({ projects, locations, photos, issues, logs }, null, 1));
    } catch (e) { console.error('records copy', e); }
  }, 1500);
}
addEventListener('online', () => runQueue(onAI));
nat.onResume(() => runQueue(onAI));
navigator.storage?.persist?.().catch(() => {});
history.replaceState(route, '');
show(); runQueue(onAI);
