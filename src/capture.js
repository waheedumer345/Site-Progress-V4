// Takes the picture from the camera's full-resolution still, not from the preview video. Falls back to the preview if the phone refuses.
let broken = 0;
const late = (p, ms) => Promise.race([p, new Promise((_, no) => setTimeout(() => no(new Error('timeout')), ms))]);
/** Upright copy of source, cut to the preview's shape and to the digital zoom. */
export function upright(source, w, h, turn, aspect = w / h, zoom = 1) {
  let cw = w, ch = h;
  if (w / h > aspect) cw = h * aspect; else ch = w / aspect;
  cw = Math.round(cw / zoom); ch = Math.round(ch / zoom);
  const side = Math.abs(turn) === 90, c = document.createElement('canvas');
  c.width = side ? ch : cw; c.height = side ? cw : ch;
  const x = c.getContext('2d'); x.imageSmoothingQuality = 'high';
  x.translate(c.width / 2, c.height / 2); x.rotate(-turn * Math.PI / 180);
  x.drawImage(source, (w - cw) / 2, (h - ch) / 2, cw, ch, -cw / 2, -ch / 2, cw, ch);
  return c;
}
export async function takePicture({ video, track, turn, zoom, edge, fast, flash }) {
  const vw = video.videoWidth, vh = video.videoHeight, aspect = vw / vh;
  const frame = upright(video, vw, vh, turn, aspect, zoom); // the moment of the tap, kept as the safety net
  if (fast || broken > 1 || !window.ImageCapture) return frame;
  try {
    const still = new ImageCapture(track), caps = await late(still.getPhotoCapabilities(), 1500), long = Math.round(edge * Math.min(zoom, 1.6)), o = {};
    if (caps.imageWidth?.max) { o.imageWidth = Math.max(caps.imageWidth.min || 0, Math.min(caps.imageWidth.max, long)); o.imageHeight = Math.max(caps.imageHeight.min || 0, Math.min(caps.imageHeight.max, Math.round(long * .75))); }
    if (caps.fillLightMode?.includes('off')) o.fillLightMode = flash ? 'flash' : 'off';
    const bmp = await createImageBitmap(await late(still.takePhoto(o), 6000));
    if ((bmp.width > bmp.height) !== (vw > vh) || Math.max(bmp.width, bmp.height) < Math.max(vw, vh) * .9) { bmp.close(); broken++; return frame; }
    const c = upright(bmp, bmp.width, bmp.height, turn, aspect, zoom); bmp.close(); broken = 0;
    return c;
  } catch (e) { console.warn('still photo', e?.message); broken++; return frame; }
  finally { if (video.paused) video.play().catch(() => {}); }
}
