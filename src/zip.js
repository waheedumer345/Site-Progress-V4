// Small ZIP writer and reader (no compression: photos are compressed already). Used for backups and Excel files.
const T = new Uint32Array(256).map((_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xEDB88320 ^ (n >>> 1) : n >>> 1; return n; });
const crc = u => { let c = ~0; for (let i = 0; i < u.length; i++) c = T[(c ^ u[i]) & 255] ^ (c >>> 8); return ~c >>> 0; };
const enc = new TextEncoder(), dec = new TextDecoder();
const rec = (n, fn) => { const b = new Uint8Array(n); fn(new DataView(b.buffer)); return b; };
/** entries: [{ name, data: string | () => Promise<Blob> }]. Photos are read one at a time to keep memory low. */
export async function zip(entries, type = 'application/zip', onStep) {
  const parts = [], dir = []; let at = 0;
  for (const [i, e] of entries.entries()) {
    const body = typeof e.data === 'string' ? new Blob([e.data]) : await e.data(), u = new Uint8Array(await body.arrayBuffer());
    const name = enc.encode(e.name), sum = crc(u);
    const common = (v, o) => { v.setUint16(o, 20, true); v.setUint16(o + 2, 0x800, true); v.setUint16(o + 8, 0x21, true); v.setUint32(o + 10, sum, true); v.setUint32(o + 14, u.length, true); v.setUint32(o + 18, u.length, true); v.setUint16(o + 22, name.length, true); };
    parts.push(rec(30, v => { v.setUint32(0, 0x04034b50, true); common(v, 4); }), name, new Blob([u]));
    const off = at;
    dir.push(rec(46, v => { v.setUint32(0, 0x02014b50, true); v.setUint16(4, 20, true); common(v, 6); v.setUint32(42, off, true); }), name);
    at += 30 + name.length + u.length; onStep?.(i + 1, entries.length);
  }
  const size = dir.reduce((a, d) => a + d.length, 0);
  return new Blob([...parts, ...dir, rec(22, v => { v.setUint32(0, 0x06054b50, true); v.setUint16(8, entries.length, true); v.setUint16(10, entries.length, true); v.setUint32(12, size, true); v.setUint32(16, at, true); })], { type });
}
/** Returns Map(name -> Blob) for ZIP files made by zip(). */
export async function unzip(file) {
  const bad = () => new Error('This is not a Site Progress backup file.');
  if (file.size < 22) throw bad();
  const end = new DataView(await file.slice(-22).arrayBuffer());
  if (end.getUint32(0, true) !== 0x06054b50) throw bad();
  const n = end.getUint16(10, true), size = end.getUint32(12, true), start = end.getUint32(16, true);
  const d = new DataView(await file.slice(start, start + size).arrayBuffer()), out = new Map(); let p = 0;
  for (let i = 0; i < n; i++) {
    if (d.getUint32(p, true) !== 0x02014b50 || d.getUint16(p + 10, true) !== 0) throw bad();
    const len = d.getUint32(p + 24, true), nl = d.getUint16(p + 28, true), skip = d.getUint16(p + 30, true) + d.getUint16(p + 32, true), off = d.getUint32(p + 42, true);
    out.set(dec.decode(new Uint8Array(d.buffer, p + 46, nl)), file.slice(off + 30 + nl, off + 30 + nl + len));
    p += 46 + nl + skip;
  }
  return out;
}
const x = s => String(s).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '').replace(/[<>&"]/g, c => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;' }[c]));
const col = i => String.fromCharCode(65 + i);
/** sheets: [{ name, widths, rows }]. Row 1 is the header. { pct: 62 } is written as a percentage. */
export function xlsx(sheets) {
  const cell = (v, r, c) => {
    const ref = col(c) + (r + 1);
    if (v == null || v === '') return '';
    if (v?.pct != null) return `<c r="${ref}" s="2"><v>${v.pct / 100}</v></c>`;
    if (typeof v === 'number') return `<c r="${ref}"><v>${v}</v></c>`;
    return `<c r="${ref}" t="inlineStr"${r ? ' s="3"' : ' s="1"'}><is><t xml:space="preserve">${x(v)}</t></is></c>`;
  };
  const head = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n', ns = 'http://schemas.openxmlformats.org/', main = ns + 'spreadsheetml/2006/main', rel = ns + 'officeDocument/2006/relationships', ct = 'application/vnd.openxmlformats-officedocument.spreadsheetml.';
  return zip([
    { name: '[Content_Types].xml', data: `${head}<Types xmlns="${ns}package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="${ct}sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="${ct}styles+xml"/>${sheets.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="${ct}worksheet+xml"/>`).join('')}</Types>` },
    { name: '_rels/.rels', data: `${head}<Relationships xmlns="${ns}package/2006/relationships"><Relationship Id="rId1" Type="${rel}/officeDocument" Target="xl/workbook.xml"/></Relationships>` },
    { name: 'xl/workbook.xml', data: `${head}<workbook xmlns="${main}" xmlns:r="${rel}"><sheets>${sheets.map((s, i) => `<sheet name="${x(s.name)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('')}</sheets></workbook>` },
    { name: 'xl/_rels/workbook.xml.rels', data: `${head}<Relationships xmlns="${ns}package/2006/relationships">${sheets.map((_, i) => `<Relationship Id="rId${i + 1}" Type="${rel}/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('')}<Relationship Id="rId99" Type="${rel}/styles" Target="styles.xml"/></Relationships>` },
    { name: 'xl/styles.xml', data: `${head}<styleSheet xmlns="${main}"><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font></fonts><fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF0E2148"/></patternFill></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf/></cellStyleXfs><cellXfs count="4"><xf/><xf fontId="1" fillId="2" applyFont="1" applyFill="1"/><xf numFmtId="9" applyNumberFormat="1"/><xf applyAlignment="1"><alignment vertical="top" wrapText="1"/></xf></cellXfs></styleSheet>` },
    ...sheets.map((s, i) => ({ name: `xl/worksheets/sheet${i + 1}.xml`, data: `${head}<worksheet xmlns="${main}"><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><cols>${s.widths.map((w, c) => `<col min="${c + 1}" max="${c + 1}" width="${w}" customWidth="1"/>`).join('')}</cols><sheetData>${s.rows.map((r, ri) => `<row r="${ri + 1}">${r.map((v, c) => cell(v, ri, c)).join('')}</row>`).join('')}</sheetData><autoFilter ref="A1:${col(s.widths.length - 1)}${s.rows.length}"/></worksheet>` }))
  ], 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
}
