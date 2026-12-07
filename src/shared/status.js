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
// Address as three parts: building number, unit (if any) and first street word.
// "2-393 Wellington Cres" and "393 Wellington" both give number 393 and street "wellington" (the first also has unit 2).
export function addrParts(a) {
  let t = String(a || '').toLowerCase().replace(/\([^)]*\)/g, ' ').replace(/[.,#*]/g, ' ').replace(/\s+/g, ' ').trim();
  t = t.replace(/^(unit|apt|suite)\s+/, '');
  let unit = '', m = t.match(/^(\w{1,4})\s*-\s*(\d+[a-z]?)\s+(.*)$/);   // "2-393 wellington": unit 2 of building 393
  if (m) { unit = m[1]; t = m[2] + ' ' + m[3]; }
  else if ((m = t.match(/^(\d+[a-z]?)\s+(?:unit|apt|suite)\s+(\w+)\s+(.*)$/))) { unit = m[2]; t = m[1] + ' ' + m[3]; }
  t = t.replace(/^[a-z]\s+(?=\d)/, '').replace(/(\d+)\s*\/\s*\d+/, '$1');
  const w = t.split(' '), n = w.findIndex(x => /^\d+[a-z]?$/.test(x));
  if (n === -1 || !w[n + 1]) return {num: '', unit, street: t};
  let street = w[n + 1];
  if (/^(st|ste|saint)$/.test(street) && w[n + 2]) street += ' ' + w[n + 2]; // "St Anne"
  return {num: w[n], unit, street};
}
function editDistance(a, b) {
  if (Math.abs(a.length - b.length) > 2) return 9;
  let prev = [];
  for (let j = 0; j <= b.length; j++) prev.push(j);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    for (let j = 1; j <= b.length; j++) cur.push(Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)));
    prev = cur;
  }
  return prev[b.length];
}
// Same street name, allowing: one word split in two ("Golden Boy" / "Goldenboy"), one wrong letter, two wrong letters in long names.
export function sameStreet(a, b) {
  if (a === b) return true;
  const m = Math.min(a.length, b.length);
  if (m < 5) return false;
  return a.startsWith(b) || b.startsWith(a) || editDistance(a, b) <= 1 || (m >= 7 && editDistance(a, b) <= 2);
}
// Two parts describe the same place: same building number, same street, and units that do not contradict each other.
function sameSpot(p, x) { return p.num === x.num && sameStreet(p.street, x.street) && (!p.unit || !x.unit || p.unit === x.unit); }

// All Removes by building number, built once per request (fast enough for the free CPU limit).
// An address with no readable number is compared as a whole text.
export function buildRemoveIndex(rows) {
  const idx = new Map();
  for (const r of rows) {
    if ((r.service || '').trim().toLowerCase() !== 'remove' || isIgnored(r)) continue;
    if (!hasDate(r['driver date'])) continue; // a Remove still in the queue has not happened: the sign is still up
    const p = addrParts(r.address), k = p.num || ('~' + addrKey(r.address));
    if (!idx.has(k)) idx.set(k, []);
    idx.get(k).push({agent: agentNorm(r.agent), t: parseDay(r.date), num: p.num, unit: p.unit, street: p.street, key: k});
  }
  return idx;
}

export function getStatus(row, removeIdx) {
  const svc   = (row.service || '').trim().toLowerCase();
  const colC  = (row['driver date'] || '').trim();
  const isFSR = svc === 'for sale' || svc === 'for rent';
  if (!hasDate(colC)) return 'queue';
  if (isFSR) {
    const agent = agentNorm(row.agent), t = parseDay(row.date), p = addrParts(row.address);
    const k = p.num || ('~' + addrKey(row.address));
    const closed = (removeIdx.get(k) || []).some(x =>
      sameAgent(x.agent, agent) && !(x.t < t) // a Remove only closes installs that came before it
      && (p.num ? sameSpot(p, x) : true));
    return closed ? 'completed' : 'onsite';
  }
  return 'completed';
}
