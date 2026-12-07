export function hasDate(val) { return /\d/.test(val || ''); }

// Orders whose driver date says Cancel or Hold are not shown, and never close an install.
// (A Sold request leaves a Remove on Hold: the sign is still up until that Remove gets a real date.)
export function isIgnored(row) { return /cancel|\bcxl\b|\bhold\b/i.test((row['driver date'] || '')); }

// Keyword form of an address: house number + first street word ("5242 Henderson Hwy" and "5242 Henderson" match).
export function addrKey(a) {
  let t = String(a || '').toLowerCase().replace(/\([^)]*\)/g, ' ').replace(/[.,#*]/g, ' ').replace(/\s+/g, ' ').trim();
  t = t.replace(/^[a-z]\s+(?=\d)/, '');                       // unit letter before the number
  t = t.replace(/(\d+)\s*\/\s*\d+/, '$1');                  // "181/183" -> "181"
  const w = t.split(' ');
  const n = w.findIndex(x => /^\d+[a-z]?$/.test(x));
  if (n === -1 || !w[n + 1]) return t;                         // no number: compare the whole text
  let street = w[n + 1];
  if (/^(st|ste|saint)$/.test(street) && w[n + 2]) street += ' ' + w[n + 2]; // "St Anne"
  return w[n] + ' ' + street;
}
export function agentNorm(a) { return String(a || '').toLowerCase().replace(/[^a-z0-9\s]/g, ' ').replace(/\s+/g, ' ').trim(); }
export function sameAgent(a, b) {
  if (!a || !b) return a === b;
  return a === b || (Math.min(a.length, b.length) >= 5 && (a.includes(b) || b.includes(a)));
}
export const MONTHS = {jan:0,feb:1,mar:2,apr:3,may:4,jun:5,jul:6,aug:7,sep:8,oct:9,nov:10,dec:11};
export function parseDay(s) {
  const m = String(s || '').match(/([A-Za-z]{3})[a-z]*\.?\s+(\d{1,2})\D+(\d{4})/);
  return m && MONTHS[m[1].toLowerCase()] !== undefined ? Date.UTC(+m[3], MONTHS[m[1].toLowerCase()], +m[2]) : NaN;
}
// All Removes by keyword address, built once per request (fast enough for the free CPU limit).
export function buildRemoveIndex(rows) {
  const idx = new Map();
  for (const r of rows) {
    if ((r.service || '').trim().toLowerCase() !== 'remove' || isIgnored(r)) continue;
    if (!hasDate(r['driver date'])) continue; // a Remove still in the queue has not happened: the sign is still up
    const k = addrKey(r.address);
    if (!idx.has(k)) idx.set(k, []);
    idx.get(k).push({agent: agentNorm(r.agent), t: parseDay(r.date)});
  }
  return idx;
}

export function getStatus(row, removeIdx) {
  const svc   = (row.service || '').trim().toLowerCase();
  const colC  = (row['driver date'] || '').trim();
  const isFSR = svc === 'for sale' || svc === 'for rent';
  if (!hasDate(colC)) return 'queue';
  if (isFSR) {
    const agent = agentNorm(row.agent), t = parseDay(row.date);
    const closed = (removeIdx.get(addrKey(row.address)) || []).some(x =>
      sameAgent(x.agent, agent) && !(x.t < t)); // a Remove only closes installs that came before it
    return closed ? 'completed' : 'onsite';
  }
  return 'completed';
}
