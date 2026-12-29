// Rebuilds a table from the loose pieces of text inside a PDF.
// Each piece is { s, x, y, w, h, p }: its text, left edge, distance from the top, width, height and page.
import { readHeader, readGrid, readUpiApp, looksLikeUpiApp } from './statement.js';
import { findDate } from './dates.js';

function toLines(items) {
  const sorted = items.filter((i) => i.s.trim()).sort((a, b) => a.p - b.p || a.y - b.y || a.x - b.x);
  const lines = [];
  for (const it of sorted) {
    const l = lines.at(-1);
    if (l && l.p === it.p && Math.abs(l.y - it.y) <= Math.max(2, Math.min(l.h, it.h) * 0.45)) { l.items.push(it); l.h = Math.max(l.h, it.h); } else lines.push({ p: it.p, y: it.y, h: it.h, items: [it] });
  }
  for (const l of lines) { l.items.sort((a, b) => a.x - b.x); l.text = joinItems(l.items); }
  return lines;
}
function joinItems(items) {
  let out = '', end = null;
  for (const i of items) { out += (end === null ? '' : i.x - end > i.h * 0.18 ? ' ' : '') + i.s; end = i.x + i.w; }
  return out.replace(/\s+/g, ' ').trim();
}

/** Groups the pieces of a heading (which may run over two or three lines) into columns. */
function headingCells(lines) {
  const cols = [];
  for (const l of lines) {
    // Words closer together than about one letter belong to the same heading.
    let run = null; const runs = [];
    for (const i of l.items) { if (run && i.x - run.x1 < i.h * 0.9) { run.s += ` ${i.s}`; run.x1 = Math.max(run.x1, i.x + i.w); } else runs.push(run = { s: i.s, x0: i.x, x1: i.x + i.w }); }
    for (const r of runs) {
      const c = cols.find((k) => r.x0 < k.x1 && r.x1 > k.x0);
      if (c) { c.s += ` ${r.s}`; c.x0 = Math.min(c.x0, r.x0); c.x1 = Math.max(c.x1, r.x1); } else cols.push({ ...r });
    }
  }
  return cols.sort((a, b) => a.x0 - b.x0);
}
function findHeading(lines) {
  for (const n of [1, 2, 3]) for (let i = 0; i < lines.length; i++) {
    const part = lines.slice(i, i + n);
    if (part.length < n || part.some((l) => l.p !== part[0].p) || part.at(-1).y - part[0].y > part[0].h * 5) continue;
    if (n > 1 && part.some((l) => findDate(l.text))) continue;
    const cells = headingCells(part), map = readHeader(cells.map((c) => c.s));
    if (map && cells.length >= 4 && !cells.some((c) => /\d{3}/.test(c.s))) {
      // Take in further heading lines, but stop at the first payment.
      let end = i + n;
      while (end < lines.length && end < i + 4 && lines[end].p === part[0].p && lines[end].y - lines[end - 1].y < part[0].h * 1.7 && !/\d/.test(lines[end].text)) end++;
      return { start: i, end, cells: headingCells(lines.slice(i, end)) };
    }
  }
  return null;
}

/** Finds the emptiest vertical strip between each pair of headings, which is where one column ends and the next begins. */
function borders(cells, lines) {
  const items = lines.flatMap((l) => l.items), out = [];
  for (let k = 0; k + 1 < cells.length; k++) {
    const a = (cells[k].x0 + cells[k].x1) / 2, b = (cells[k + 1].x0 + cells[k + 1].x1) / 2;
    let best = { cost: Infinity, x: (cells[k].x1 + cells[k + 1].x0) / 2 }, run = null;
    for (let x = a; x <= b; x += 1) {
      const cost = items.reduce((n, i) => n + (i.x < x && i.x + i.w > x ? 1 : 0), 0) + (cells.some((c) => c.x0 < x && c.x1 > x) ? 3 : 0);
      if (cost < best.cost) { best = { cost, x }; run = { from: x, to: x }; } else if (cost === best.cost && run && x - run.to <= 1.01) { run.to = x; if (run.to - run.from > (best.len || 0)) best = { cost, x: (run.from + run.to) / 2, len: run.to - run.from }; } else if (cost === best.cost) run = { from: x, to: x };
    }
    out.push(best.x);
  }
  return out;
}
const place = (item, edges) => { const mid = item.x + item.w / 2; let c = 0; while (c < edges.length && mid > edges[c]) c++; return c; };

export function readPdfItems(items) {
  if (items.reduce((n, i) => n + i.s.trim().length, 0) < 40) return { kind: 'scan' };
  const lines = toLines(items);
  const text = lines.map((l) => l.text).join('\n');
  if (looksLikeUpiApp(text)) return readUpiApp(lines.map((l) => l.text));

  const head = findHeading(lines);
  if (!head) return { kind: 'unknown', grid: lines.slice(0, 40).map((l) => [l.text]) };
  const map = readHeader(head.cells.map((c) => c.s));
  const headText = head.cells.map((c) => c.s.replace(/\s+/g, '').toLowerCase()).join('');
  const body = lines.slice(head.end).filter((l) => {
    // The heading is usually printed again on every page.
    const t = l.text.replace(/\s+/g, '').toLowerCase();
    return !(t.length > 6 && headText.includes(t)) && !readHeader(headingCells([l]).map((c) => c.s)) && !/^page\s*(no\.?)?\s*:?\s*\d+/i.test(l.text);
  });
  const dated = body.filter((l) => findDate(l.text));
  const edges = borders(head.cells, dated.length >= 3 ? dated : body);
  const table = body.map((l) => {
    const c = head.cells.map(() => []);
    for (const i of l.items) c[place(i, edges)].push(i);
    return { cells: c.map(joinItems), y: l.y, p: l.p, h: l.h };
  });

  const dateCol = map.date ?? map.value, moneyCols = ['debit', 'credit', 'amount', 'balance'].filter((k) => k in map).map((k) => map[k]);
  const isMain = (r) => findDate(r.cells[dateCol]) && moneyCols.some((k) => /\d/.test(r.cells[k]));
  const mains = table.map((r, i) => (isMain(r) ? i : -1)).filter((i) => i >= 0);
  if (!mains.length) return { kind: 'empty', rows: [] };
  const descCol = map.desc ?? map.ref;

  // Some banks print the date beside the middle of a long narration, so part of it sits above the dated line.
  // The first page shows which it is: there, text above the first dated line can't be left over from an earlier page.
  const lead = table.slice(0, mains[0]);
  const centred = lead.length > 0 && table[mains[0]].y - lead[0].y < table[mains[0]].h * 5 && lead.every((r) => r.cells[descCol] && !moneyCols.some((k) => /\d/.test(r.cells[k])));

  const extra = new Map(mains.map((i) => [i, { before: [], after: [] }]));
  for (let m = -1; m < mains.length; m++) {
    const from = m < 0 ? 0 : mains[m] + 1, to = m + 1 < mains.length ? mains[m + 1] : table.length;
    const between = []; for (let i = from; i < to; i++) between.push(i);
    if (!between.length) continue;
    const stop = between.findIndex((i) => /^(opening|closing) balance|^(grand )?total|unless (the )?constituent|computer generated|end of statement|\*{3,}|page \d+ of|summary/i.test(table[i].cells.join(' ').trim()));
    const usable = stop < 0 ? between : between.slice(0, stop);
    let cut = usable.length; // how many belong to the payment above
    if (centred && m + 1 < mains.length) {
      const ys = [m >= 0 ? table[mains[m]] : null, ...usable.map((i) => table[i]), table[mains[m + 1]]];
      let wide = -1; cut = m < 0 ? 0 : Math.floor(usable.length / 2);
      for (let k = m < 0 ? 1 : 0; k + 1 < ys.length; k++) { const gap = ys[k + 1].p === ys[k].p ? ys[k + 1].y - ys[k].y : 1e6; if (gap > wide + 0.8) { wide = gap; cut = k; } }
      if (m < 0) cut = 0;
    }
    usable.forEach((i, k) => {
      const near = k < cut ? mains[m] : mains[m + 1];
      if (near === undefined) return;
      const r = table[i];
      if (r.p === table[near].p ? Math.abs(r.y - table[near].y) > r.h * 9 : false) return;
      extra.get(near)[k < cut ? 'after' : 'before'].push(r);
    });
  }
  const grid = mains.map((i) => {
    const { before, after } = extra.get(i);
    return table[i].cells.map((c, k) => (moneyCols.includes(k) || k === dateCol ? c : glue([...before.map((r) => r.cells[k]), c, ...after.map((r) => r.cells[k])])));
  });
  const top = lines.slice(0, head.start).map((l) => l.text).join('\n');
  return readGrid(grid, { map, startAt: 0, above: top || text.slice(0, 3000) });
}
// A long UPI line wraps in the middle of words and numbers, so pieces of one are joined without a space.
function glue(parts) {
  const p = parts.filter(Boolean);
  return p.reduce((a, b) => (!a ? b : /[/@\-_]$/.test(a) || /^[/@]/.test(b) || (/\/\S*$/.test(a) && /^\S*\//.test(b) && /[\dA-Za-z]$/.test(a) && /\d$/.test(a) === /^\d/.test(b) && a.split(' ').at(-1).length > 12) ? a + b : `${a} ${b}`), '');
}
