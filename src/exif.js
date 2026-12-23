// Writes date, position and description into the JPEG itself, so Google Photos, Windows and GIS tools can read them.
const le16 = (a, n) => a.push(n & 255, n >> 8 & 255), le32 = (a, n) => a.push(n & 255, n >>> 8 & 255, n >>> 16 & 255, n >>> 24 & 255);
const ascii = s => [...s].map(c => c.charCodeAt(0) < 128 ? c.charCodeAt(0) : 63).concat(0);
const rat = pairs => { const a = []; for (const [n, d] of pairs) { le32(a, n); le32(a, d); } return a; };
const dms = v => { v = Math.abs(v); const d = Math.floor(v), m = Math.floor((v - d) * 60); return rat([[d, 1], [m, 1], [Math.round(((v - d) * 60 - m) * 60 * 10000), 10000]]); };
/** entries: [tag, type, count, bytes]. Offsets count from the start of the TIFF header. */
function ifd(entries, at) {
  const head = [], extra = []; let off = at + 2 + entries.length * 12 + 4; le16(head, entries.length);
  for (const [tag, type, count, bytes] of entries.sort((a, b) => a[0] - b[0])) {
    le16(head, tag); le16(head, type); le32(head, count);
    if (bytes.length <= 4) head.push(...bytes, ...Array(4 - bytes.length).fill(0)); else { le32(head, off); extra.push(...bytes); off += bytes.length; if (bytes.length % 2) { extra.push(0); off++; } }
  }
  le32(head, 0); return head.concat(extra);
}
export async function withExif(blob, { takenAt, gps, text }) {
  const d = new Date(takenAt), z = n => String(n).padStart(2, '0'), when = ascii(`${d.getFullYear()}:${z(d.getMonth() + 1)}:${z(d.getDate())} ${z(d.getHours())}:${z(d.getMinutes())}:${z(d.getSeconds())}`);
  const o = -d.getTimezoneOffset(), zone = ascii(`${o < 0 ? '-' : '+'}${z(Math.floor(Math.abs(o) / 60))}:${z(Math.abs(o) % 60)}`), desc = ascii(text), ptr = n => { const a = []; le32(a, n); return a; };
  const main = (e, g) => [[0x010E, 2, desc.length, desc], [0x0131, 2, 14, ascii('Site Progress')], [0x0132, 2, when.length, when], [0x8769, 4, 1, ptr(e)], ...(gps ? [[0x8825, 4, 1, ptr(g)]] : [])];
  const a = 8 + ifd(main(0, 0), 8).length, ex = ifd([[0x9003, 2, when.length, when], [0x9004, 2, when.length, when], [0x9011, 2, zone.length, zone]], a), b = a + ex.length;
  const pos = gps ? ifd([[0, 1, 4, [2, 3, 0, 0]], [1, 2, 2, ascii(gps.lat < 0 ? 'S' : 'N')], [2, 5, 3, dms(gps.lat)], [3, 2, 2, ascii(gps.lng < 0 ? 'W' : 'E')], [4, 5, 3, dms(gps.lng)], [0x1F, 5, 1, rat([[Math.round((gps.acc || 0) * 100), 100]])]], b) : [];
  const tiff = [0x49, 0x49, 42, 0, 8, 0, 0, 0, ...ifd(main(a, b), 8), ...ex, ...pos], len = tiff.length + 8;
  return new Blob([new Uint8Array([0xFF, 0xD8, 0xFF, 0xE1, len >> 8, len & 255, 0x45, 0x78, 0x69, 0x66, 0, 0, ...tiff]), blob.slice(2)], { type: 'image/jpeg' });
}
