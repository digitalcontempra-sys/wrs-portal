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

// Short stable key for a row (used to remember which removals were reviewed). Two 32-bit hashes, 16 hex characters.
export function rowKey(parts) {
  const s = parts.join('|'); let a = 0x811c9dc5, b = 5381;
  for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); a = Math.imul(a ^ c, 16777619) >>> 0; b = (Math.imul(b, 33) + c) >>> 0; }
  return a.toString(16).padStart(8, '0') + b.toString(16).padStart(8, '0');
}

// Removes that happened (they have a driver date) but closed no install: nothing in the Sheet matches them as the same
// realtor, same place, installed on or before the Remove. These are the ones whose address or realtor name was typed differently.
// Returns [{i, key, note}] (i = row index), newest Remove first. note says what is closest, so a person can fix or dismiss it.
// status (optional) = the status of every row, so that a sign still on site is preferred as the closest match.
// onlyOnSite (with status) keeps only the Removes that have a sign on the same street and number still on site: those are the ones
// that leave a sign showing as On site that is probably gone. A Remove with nothing similar in the Sheet changes no count, so it is left out.
export function orphanRemovals(rows, status, onlyOnSite) {
  const idx = new Map();
  for (let i = 0; i < rows.length; i++) {
    const r = rows[i], svc = (r.service || '').trim().toLowerCase();
    if ((svc !== 'for sale' && svc !== 'for rent') || isIgnored(r) || !hasDate(r['driver date'])) continue;
    const p = addrParts(r.address), k = p.num || ('~' + addrKey(r.address));
    if (!idx.has(k)) idx.set(k, []);
    idx.get(k).push({i, agent: agentNorm(r.agent), t: parseDay(r.date), p});
  }
  const out = [];
  for (let i = 0; i < rows.length; i++) {
    const r = rows[i];
    if ((r.service || '').trim().toLowerCase() !== 'remove' || isIgnored(r) || !hasDate(r['driver date'])) continue;
    const p = addrParts(r.address), k = p.num || ('~' + addrKey(r.address)), ag = agentNorm(r.agent), t = parseDay(r.date), list = idx.get(k) || [];
    if (list.some(x => sameAgent(ag, x.agent) && !(t < x.t) && (p.num ? sameSpot(p, x.p) : true))) continue;
    // Why it did not match, from the closest sign: same place first, and among those one that is still on site.
    const near = list.filter(x => !p.num || sameStreet(p.street, x.p.street));
    const pool = near.length ? near : list;
    if (status) pool.sort((a, b) => +(status[b.i] === 'onsite') - +(status[a.i] === 'onsite'));
    const c = pool[0];
    if (onlyOnSite && !(near.length && c && status && status[c.i] === 'onsite')) continue;   // same number with a different street is a coincidence, not a typo
    let note = 'No sign found at this address';
    if (c) {
      const cr = rows[c.i], what = [cr.address, cr.service, cr.date, cr.agent].filter(Boolean).join(' · ');
      const why = !near.length ? 'Same number, different street'
        : !sameAgent(ag, c.agent) ? 'Same address, different realtor'
        : (t < c.t) ? 'Remove is dated before the install'
        : 'Different unit';
      note = why + ': ' + what;
    }
    out.push({i, key: rowKey([ag, String(r.address || '').toLowerCase().replace(/[^a-z0-9]/g, ''), String(r.date || '').toLowerCase().trim()]), note, t});
  }
  return out.sort((a, b) => (isNaN(b.t) ? -1 : b.t) - (isNaN(a.t) ? -1 : a.t));
}
