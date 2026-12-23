// Bridges to Android features. In a desktop browser these fall back or do nothing.
import { Capacitor, CapacitorHttp, SystemBars, SystemBarsStyle } from '@capacitor/core';
import { App } from '@capacitor/app';
import { Filesystem, Directory, Encoding } from '@capacitor/filesystem';
import { Share } from '@capacitor/share';
import { LocalNotifications } from '@capacitor/local-notifications';

export const isNative = Capacitor.isNativePlatform();

const toBase64 = blob => new Promise((ok, bad) => {
  const r = new FileReader();
  r.onload = () => ok(r.result.split(',')[1]);
  r.onerror = () => bad(r.error);
  r.readAsDataURL(blob);
});
export { toBase64 };

export const safeName = s => (s || '').replace(/[^\p{L}\p{N} _-]+/gu, ' ').replace(/\s+/g, ' ').trim().slice(0, 60) || 'Untitled';

/** Copy a photo into Documents/SiteProgress so it survives outside the app. */
export async function savePhotoCopy(path, blob) {
  if (!isNative) return false;
  await Filesystem.writeFile({ path: 'SiteProgress/' + path, data: await toBase64(blob), directory: Directory.Documents, recursive: true });
  return true;
}
export async function deletePhotoCopy(path) {
  if (isNative && path) await Filesystem.deleteFile({ path: 'SiteProgress/' + path, directory: Directory.Documents });
}
export async function saveText(path, text) {
  if (!isNative) return;
  await Filesystem.writeFile({ path: 'SiteProgress/' + path, data: text, directory: Directory.Documents, encoding: Encoding.UTF8, recursive: true });
}

/** Public map services ask apps to say who they are, which a web view request cannot do properly. */
export async function get(url, kind) {
  if (isNative) {
    const r = await CapacitorHttp.get({ url, headers: { 'User-Agent': 'SiteProgressCamera/3 (Android site photo app)' }, responseType: kind, connectTimeout: 6000, readTimeout: 8000 });
    if (r.status !== 200) throw new Error(`Map service error ${r.status}`);
    return kind === 'blob' ? (await fetch('data:image/png;base64,' + r.data)).blob() : typeof r.data === 'string' ? JSON.parse(r.data) : r.data;
  }
  const r = await fetch(url, { signal: AbortSignal.timeout(8000) });
  if (!r.ok) throw new Error(`Map service error ${r.status}`);
  return r[kind]();
}
/** Open Android's share sheet (WhatsApp, email, Drive...). items: [{ blob, name }] */
export async function shareImages(items, text) {
  if (isNative) {
    await Filesystem.rmdir({ path: 'share', directory: Directory.Cache, recursive: true }).catch(() => {});
    const files = [];
    for (const { blob, name } of items) {
      // Large files (backups) go across in pieces of 3 MB, a multiple of 3 bytes so the base64 joins cleanly.
      const file = { path: 'share/' + name, directory: Directory.Cache }, step = 3 * 1024 * 1024;
      const { uri } = await Filesystem.writeFile({ ...file, data: await toBase64(blob.slice(0, step)), recursive: true });
      for (let at = step; at < blob.size; at += step) await Filesystem.appendFile({ ...file, data: await toBase64(blob.slice(at, at + step)) });
      files.push(uri);
    }
    await Share.share({ ...(text && { text }), files });
    return;
  }
  const files = items.map(i => new File([i.blob], i.name, { type: i.blob.type || 'image/jpeg' }));
  if (navigator.canShare?.({ files })) return navigator.share({ files, text });
  for (const i of items) { const a = document.createElement('a'); a.href = URL.createObjectURL(i.blob); a.download = i.name; a.click(); }
}
/** White status bar icons over the camera, dark ones elsewhere. */
export function darkScreen(on) {
  if (isNative) SystemBars.setStyle({ style: on ? SystemBarsStyle.Dark : SystemBarsStyle.Default }).catch(() => {});
}

/** Daily reminder at 'HH:MM', or none. Android may deliver it a few minutes late to save battery. */
export async function setReminder(time) {
  if (!isNative) return;
  await LocalNotifications.cancel({ notifications: [{ id: 1 }] }).catch(() => {});
  if (!time) return;
  if ((await LocalNotifications.requestPermissions()).display !== 'granted') throw new Error('Allow notifications for Site Progress in Android settings.');
  const [hour, minute] = time.split(':').map(Number);
  await LocalNotifications.schedule({ notifications: [{ id: 1, title: 'Site photos', body: 'Time to photograph today’s progress and fill in the site log.', schedule: { on: { hour, minute }, allowWhileIdle: true } }] });
}
export function onAndroidBack(fn) {
  if (isNative) App.addListener('backButton', () => { if (!fn()) App.exitApp(); });
}
export function onResume(fn) {
  if (isNative) App.addListener('resume', fn);
}
