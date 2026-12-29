// Opens a statement file and hands its contents to the readers. Runs in the browser; the file never leaves the device.
import { readGrid } from './statement.js';
import { readPdfItems } from './pdftable.js';
import { unlockWorkbook } from './unlock.js';

const startsWith = (b, ...sig) => sig.every((x, i) => b[i] === x);
const problem = (m, code) => Object.assign(new Error(m), { code });

export async function readStatement(bytes, name, password, { pdfjs, loadXlsx }) {
  if (startsWith(bytes, 0x25, 0x50, 0x44, 0x46) || (/\.pdf$/i.test(name) && new TextDecoder('latin1').decode(bytes.slice(0, 1024)).includes('%PDF'))) return readPdf(bytes, password, pdfjs);
  return readSheet(bytes, name, password, await loadXlsx());
}

async function readPdf(bytes, password, pdfjs) {
  let doc;
  try { doc = await pdfjs.getDocument({ data: bytes.slice(), password: password || undefined, isEvalSupported: false, disableFontFace: true, useSystemFonts: false, stopAtErrors: false, verbosity: 0 }).promise; } catch (e) {
    if (e?.name === 'PasswordException') throw e.code === 2 ? problem('That password did not open the file.', 'PASSWORD') : problem('This file needs a password.', 'PASSWORD_NEEDED');
    throw problem('This PDF could not be opened. It may be damaged.');
  }
  const items = [];
  for (let p = 1; p <= Math.min(doc.numPages, 400); p++) {
    const page = await doc.getPage(p), view = page.getViewport({ scale: 1 });
    for (const i of (await page.getTextContent()).items) {
      if (!i.str?.trim()) continue;
      const [x, y] = view.convertToViewportPoint(i.transform[4], i.transform[5]);
      const h = Math.hypot(i.transform[2], i.transform[3]) || i.height || 8;
      items.push({ s: i.str, x, y, w: i.width, h, p });
    }
    page.cleanup();
  }
  await doc.loadingTask.destroy();
  return readPdfItems(items);
}

function readSheet(bytes, name, password, XLSX) {
  let data = bytes, book;
  if (startsWith(bytes, 0xd0, 0xcf, 0x11, 0xe0)) data = unlockWorkbook(bytes, password, XLSX.CFB) || bytes;
  const isText = !startsWith(data, 0xd0, 0xcf, 0x11, 0xe0) && !startsWith(data, 0x50, 0x4b);
  try {
    // Dates in text files are left as the bank wrote them. Read as US dates they would swap day and month.
    if (isText) {
      const t = new TextDecoder(startsWith(data, 0xff, 0xfe) ? 'utf-16le' : 'utf-8').decode(data);
      book = /<table|<html/i.test(t.slice(0, 5000)) ? XLSX.read(t, { type: 'string', raw: true }) : null;
      if (!book) return pickSheet([textGrid(t)]);
    } else book = XLSX.read(data, { type: 'array', cellDates: true, cellFormula: false, cellHTML: false, password });
  } catch (e) {
    if (/password|encrypt/i.test(e.message)) throw problem(password ? 'This old kind of locked Excel file cannot be opened here. Save a copy without a password and upload that.' : 'This file needs a password.', password ? null : 'PASSWORD_NEEDED');
    throw problem('This file could not be read. Upload the PDF, Excel or CSV statement from your bank.');
  }
  return pickSheet(book.SheetNames.slice(0, 20).map((n) => sheetGrid(book.Sheets[n], XLSX)));
}
const pickSheet = (grids) => { const read = grids.filter((g) => g.length).map((g) => readGrid(g)); return read.sort((a, b) => (b.rows?.length || 0) - (a.rows?.length || 0))[0] || { kind: 'empty', rows: [] }; };

function textGrid(t) {
  const lines = t.replace(/^\uFEFF/, '').split(/\r?\n/);
  const sep = ['\t', ',', ';', '|'].map((s) => [s, lines.slice(0, 200).reduce((n, l) => n + l.split(s).length - 1, 0)]).sort((a, b) => b[1] - a[1])[0][0];
  return lines.map((l) => { const out = []; let cur = '', q = false; for (let i = 0; i < l.length; i++) { const c = l[i]; if (q) { if (c === '"' && l[i + 1] === '"') { cur += '"'; i++; } else if (c === '"') q = false; else cur += c; } else if (c === '"' && !cur.trim()) q = true; else if (c === sep) { out.push(cur.trim()); cur = ''; } else cur += c; } out.push(cur.trim()); return out; });
}
const two = (n) => String(n).padStart(2, '0');
function sheetGrid(sheet, XLSX) {
  if (!sheet?.['!ref']) return [];
  const r = XLSX.utils.decode_range(sheet['!ref']), grid = [];
  for (let y = r.s.r; y <= Math.min(r.e.r, 60000); y++) {
    const row = [];
    for (let x = r.s.c; x <= Math.min(r.e.c, 60); x++) {
      const c = sheet[XLSX.utils.encode_cell({ r: y, c: x })];
      if (!c || c.v == null) row.push('');
      else if (c.v instanceof Date) { const d = new Date(c.v.getTime() + 30000); const t = `${two(d.getUTCHours())}:${two(d.getUTCMinutes())}`; row.push(`${d.getUTCFullYear()}-${two(d.getUTCMonth() + 1)}-${two(d.getUTCDate())}${t === '00:00' ? '' : ` ${t}`}`); } else row.push(c.t === 'n' ? String(Math.abs(c.v) < 1e11 ? Math.round(c.v * 100) / 100 : c.v) : String(c.v));
    }
    grid.push(row);
  }
  return grid;
}
