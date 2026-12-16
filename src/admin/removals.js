import { SHEET_ID, CACHE_TTL } from '../config.js';
import { esc } from '../shared/security.js';
import { fmt } from './charts.js';
import { googleToken } from './dashboard.js';
import { adminShell } from './shell.js';
import { SIGNS_CSS } from './signs.js';

// ── Removes that closed no install. The Apps Script writes the REMOVALS tab (see shared/status.js, orphanRemovals). ──
// Cache (KV, text): line 1 = JSON meta; then one line per Remove: "<key>\t<JSON [date,address,agent,office,note]>", newest first.
// "Reviewed" is kept in D1 (table removal_reviews) and applies to everyone: what one person checked is not shown again.
export const REMOVALS_KEY = 'removals_v1';
export const REM_PER_PAGE = 50;

export function buildRemovalsText(values) {
  const meta = JSON.parse(values[0][0]);
  return JSON.stringify({ts: Math.floor(Date.now() / 1000), total: meta.total}) + '\n' + values.slice(1).map(r => r[0]).join('\n');
}

export async function loadRemovals(env) {
  const KV = env.WRS_CACHE;
  let stale = null;
  try {
    const raw = await KV.get(REMOVALS_KEY);
    if (raw) { stale = raw; const meta = JSON.parse(raw.slice(0, raw.indexOf('\n') === -1 ? raw.length : raw.indexOf('\n'))); if (Date.now() / 1000 - meta.ts < CACHE_TTL) return raw; }
  } catch (e) { /* ignore */ }
  try {
    const tok = await googleToken(KV, env.GOOGLE_PRIVATE_KEY);
    const res = await fetch(`https://sheets.googleapis.com/v4/spreadsheets/${SHEET_ID}/values/REMOVALS!G1:G`, {headers: {Authorization: 'Bearer ' + tok}});
    const data = await res.json();
    if (data.error) throw new Error('Removals error: ' + JSON.stringify(data.error));
    const text = buildRemovalsText(data.values || []);
    try { await KV.put(REMOVALS_KEY, text); } catch (e) { /* ignore */ }
    return text;
  } catch (e) {
    console.error('wrs-portal removals error:', e && e.message ? e.message : e);
    return stale;
  }
}

// reviewed = Set of keys. Returns {total, items:[{key,date,address,agent,office,note}]} for one page of the chosen list.
export function queryRemovals(text, reviewed, {show = 'todo', q = '', page = 1}) {
  const lines = text.split('\n'), needle = q.toLowerCase(), start = (page - 1) * REM_PER_PAGE, items = [];
  let total = 0;
  for (let i = 1; i < lines.length; i++) {
    const ln = lines[i], t = ln.indexOf('\t');
    if (t === -1) continue;
    const key = ln.slice(0, t);
    if (reviewed.has(key) !== (show === 'done')) continue;
    if (needle && !ln.slice(t + 1).toLowerCase().includes(needle)) continue;
    total++;
    if (total > start && items.length < REM_PER_PAGE) { const [date, address, agent, office, note] = JSON.parse(ln.slice(t + 1)); items.push({key, date, address, agent, office, note}); }
  }
  return {total, items};
}
export function countRemovals(text, reviewed) {
  let todo = 0, done = 0;
  const lines = text.split('\n');
  for (let i = 1; i < lines.length; i++) { const t = lines[i].indexOf('\t'); if (t === -1) continue; if (reviewed.has(lines[i].slice(0, t))) done++; else todo++; }
  return {todo, done};
}

// Number still to check (what the tab shows on every Signs page). null when the list or the table is not available.
export async function removalsToCheck(env, DB) {
  try {
    const text = await loadRemovals(env);
    if (!text) return null;
    const reviewed = new Set(((await DB.prepare('SELECT key FROM removal_reviews').bind().all()).results || []).map(r => r.key));
    return countRemovals(text, reviewed).todo;
  } catch (e) { return null; }
}

// For the dashboard card: how many are left to check and the newest few. null when the list is not available.
export async function removalsSummary(env, DB, n = 4) {
  try {
    const text = await loadRemovals(env);
    if (!text) return null;
    const reviewed = new Set(((await DB.prepare('SELECT key FROM removal_reviews').bind().all()).results || []).map(r => r.key));
    const r = queryRemovals(text, reviewed, {show: 'todo', page: 1});
    return {todo: r.total, items: r.items.slice(0, n).map(i => ({address: i.address, agent: i.agent, days: null, text: i.date}))};
  } catch (e) { return null; }
}

export function parseRemovalsQuery(url) {
  const sp = url.searchParams;
  return {show: sp.get('show') === 'done' ? 'done' : 'todo', q: (sp.get('q') || '').trim().slice(0, 80), page: Math.max(1, Math.min(1000, parseInt(sp.get('p'), 10) || 1))};
}
const qs = o => { const p = Object.entries(o).filter(([, v]) => v !== '' && v != null).map(([k, v]) => k + '=' + encodeURIComponent(v)); return p.length ? '?' + p.join('&') : ''; };

const REM_CSS = `
.rm-n{font-size:13px;color:var(--quiet);max-width:360px}
.rm-b{margin:0}
.rm-top{display:flex;gap:10px;align-items:center;flex-wrap:wrap;margin:0 0 16px}
.rm-top form{display:flex;gap:8px;flex:1;min-width:240px}.rm-top input{margin:0;flex:1}
`;

export function renderRemovals(session, text, counts, query, result, newCount, setupError, signCounts) {
  const sc = (n) => (n == null ? '' : ' <b>' + fmt(n) + '</b>');
  const tabs = '<nav class="sg-tabs" aria-label="Signs"><a href="/admin/signs">On site' + sc(signCounts && signCounts.onsite) + '</a><a href="/admin/signs?view=queue">In queue' + sc(signCounts && signCounts.queue) + '</a><a href="/admin/removals" class="on" aria-current="page">Removals to check' + (counts ? ' <b>' + fmt(counts.todo) + '</b>' : '') + '</a></nav>';
  const head = '<div class="sg-h"><div><h2>Removals to check</h2><div class="sub">Removals that did not close any sign on site: the address or the realtor name is written differently from the install. Fix it in the Sheet, or press Reviewed once it is checked and correct. Updated with the Sheet every 10 minutes.</div></div></div>';
  if (setupError || !text) {
    return adminShell(session, 'signs', '<div class="panel wide">' + head + tabs + '<div class="empty" style="box-shadow:none;padding:30px 0"><h3>' + (setupError ? 'One setup step is missing' : 'The list is not ready yet') + '</h3><p>'
      + (setupError ? 'Run the file <b>db/2026-12-16-removal-reviews.sql</b> once in the Cloudflare D1 console (it creates the table that remembers what was reviewed).' : 'The Sheet has not written the REMOVALS tab. Create an empty tab named <b>REMOVALS</b>, paste the new Code.gs in Apps Script and run wrsRefreshDashboard once.')
      + '</p></div></div><style>' + SIGNS_CSS + '</style>', newCount);
  }
  const {show, q, page} = query, done = show === 'done';
  const pages = Math.max(1, Math.ceil(result.total / REM_PER_PAGE)), from = result.total ? (page - 1) * REM_PER_PAGE + 1 : 0, to = Math.min(result.total, page * REM_PER_PAGE);
  const back = qs({show: done ? 'done' : '', q, p: page > 1 ? page : ''});
  const rows = result.items.map(i => '<tr><td>' + esc(i.date) + '</td><td>' + esc(i.address || '-') + '</td><td><a href="/admin/users?q=' + encodeURIComponent(i.agent) + '">' + esc(i.agent || '-') + '</a></td><td>' + esc(i.office) + '</td>'
    + '<td class="rm-n">' + esc(i.note) + '</td><td><form class="rm-b" method="POST" action="/admin/removals/' + (done ? 'undo' : 'review') + '"><input type="hidden" name="key" value="' + esc(i.key) + '"><input type="hidden" name="back" value="' + esc(back) + '">'
    + '<button class="btn ' + (done ? 'ghost' : 'dark') + ' sm" type="submit">' + (done ? 'Undo' : 'Reviewed') + '</button></form></td></tr>').join('')
    || '<tr><td colspan="6" class="muted">' + (done ? 'Nothing has been marked as reviewed yet.' : 'All removals are checked. Nothing to review.') + '</td></tr>';
  const pager = (label, p, on) => on ? '<a class="btn ghost sm" href="/admin/removals' + qs({show: done ? 'done' : '', q, p: p > 1 ? p : ''}) + '">' + label + '</a>' : '<span class="btn ghost sm" style="opacity:.4">' + label + '</span>';
  const body = '<div class="panel wide">' + head + tabs
    + '<div class="rm-top"><form method="GET" action="/admin/removals">' + (done ? '<input type="hidden" name="show" value="done">' : '') + '<input type="search" name="q" placeholder="Search address, realtor or office" value="' + esc(q) + '" aria-label="Search"><button class="btn dark" type="submit">Search</button></form>'
    + '<div class="acts"><a class="btn ' + (done ? 'ghost' : 'dark') + ' sm" href="/admin/removals">To check ' + fmt(counts.todo) + '</a><a class="btn ' + (done ? 'dark' : 'ghost') + ' sm" href="/admin/removals?show=done">Reviewed ' + fmt(counts.done) + '</a></div></div>'
    + '<div class="tblwrap"><table class="tbl"><thead><tr><th>Removed</th><th>Address</th><th>Realtor</th><th>Office</th><th>Closest sign</th><th></th></tr></thead><tbody>' + rows + '</tbody></table></div>'
    + '<div class="sg-p"><span class="muted">' + (result.total ? fmt(from) + ' to ' + fmt(to) + ' of ' + fmt(result.total) : '0 results') + '</span><div class="acts">' + pager('Previous', page - 1, page > 1) + pager('Next', page + 1, page < pages) + '</div></div></div><style>' + SIGNS_CSS + REM_CSS + '</style>';
  return adminShell(session, 'signs', body, newCount);
}
