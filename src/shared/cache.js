import { CACHE_TTL } from '../config.js';

// ── CACHE HELPERS ────────────────────────────────────────────
// The Sheet has ~32,000 rows. Parsing all of them on every visit exceeds the free 10 ms CPU limit,
// so the cache is kept as text: line 1 = JSON meta, then one line per row: "<agent lowercased>\t<row as JSON>".
// A visit only searches the text for the realtor's own name(s) and parses just those rows.
export const SHEET_KEY = 'sheet_v2';
export function sheetHdr(mainRows) { return (mainRows[0] || []).map(h => (h || '').toString().trim().toLowerCase()); }
export function rowObj(hdr, row) { const o = {}; hdr.forEach((h, i) => { o[h] = (row[i] || '').toString().trim(); }); return o; }
export const agentPrefix = (row, ai) => String(ai < 0 ? '' : (row[ai] || '')).trim().toLowerCase().replace(/[\t\n\r]/g, ' ');
export function buildSheetText(mainRows, userRows) {
  const hdr = sheetHdr(mainRows), ai = hdr.indexOf('agent');
  const lines = [JSON.stringify({ts: Math.floor(Date.now() / 1000), hdr, userRows})];
  for (let i = 1; i < mainRows.length; i++) lines.push(agentPrefix(mainRows[i], ai) + '\t' + JSON.stringify(mainRows[i]));
  return lines.join('\n');
}
export async function getSheetCache(kv) {
  try {
    const raw = await kv.get(SHEET_KEY);
    if (!raw) return null;
    const nl = raw.indexOf('\n');
    const meta = JSON.parse(nl === -1 ? raw : raw.slice(0, nl));
    if (Date.now() / 1000 - meta.ts > CACHE_TTL) return null;
    return {hdr: meta.hdr, userRows: meta.userRows, body: nl === -1 ? '' : raw.slice(nl + 1)};
  } catch (e) { return null; }
}
// Rows (as objects, in Sheet order) whose Agent contains any of the given lowercase keys.
export function selectRows(sheet, keys) {
  const ks = keys.filter(k => k && !/[\t\n\r]/.test(k));
  if (!ks.length) return [];
  if (sheet.mainRows) {
    const ai = sheet.hdr.indexOf('agent');
    return sheet.mainRows.slice(1).filter(r => { const a = agentPrefix(r, ai); return ks.some(k => a.includes(k)); }).map(r => rowObj(sheet.hdr, r));
  }
  const body = sheet.body, found = new Map();
  for (const k of ks) {
    let pos = body.indexOf(k);
    while (pos !== -1) {
      const ls = body.lastIndexOf('\n', pos) + 1, tab = body.indexOf('\t', ls);
      let le = body.indexOf('\n', pos); if (le === -1) le = body.length;
      if (tab !== -1 && pos < tab && !found.has(ls)) found.set(ls, [tab, le]);
      pos = body.indexOf(k, le + 1);
      if (le >= body.length) break;
    }
  }
  return [...found.keys()].sort((a, b) => a - b).map(ls => { const [tab, le] = found.get(ls); return rowObj(sheet.hdr, JSON.parse(body.slice(tab + 1, le))); });
}
