import { CACHE_TTL, SHEET_ID } from '../config.js';
import { getGoogleToken } from '../shared/sheets.js';
import { esc } from '../shared/security.js';
import { pageShell } from '../ui/layout.js';
import { adminTabs, noteHTML } from './views.js';

// ── DATA: the Apps Script writes ~90 precomputed rows to the DASHBOARD tab; this page only reads those. ──
export const DASH_KEY = 'dash_v1';
const TOKEN_KEY = 'gtok_v1';

const num = v => { const n = Number(String(v == null ? '' : v).replace(/,/g, '')); return isFinite(n) ? n : 0; };

// Sheets may hand a date back as 2026-12-07, 12/7/2026 or a serial number; normalise to YYYY-MM-DD.
export function isoDay(v) {
  const s = String(v == null ? '' : v).trim();
  if (/^\d{4}-\d{2}-\d{2}/.test(s)) return s.slice(0, 10);
  let m = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  if (m) return m[3] + '-' + m[1].padStart(2, '0') + '-' + m[2].padStart(2, '0');
  if (/^\d{5}$/.test(s)) return new Date(Date.UTC(1899, 11, 30) + Number(s) * 86400000).toISOString().slice(0, 10);
  return s;
}

export function parseDashboard(rows) {
  if (!rows || rows.length < 2) return null;
  const d = {meta: {}, kpi: {}, buckets: [], weekly: [], service30: [], onsiteService: [], topAgents: [], topOffices: [], queue: []};
  for (const r of rows.slice(1)) {
    const [kind, key, value, e1, e2, e3, e4] = r.map(x => (x == null ? '' : String(x)));
    if (kind === 'meta') d.meta[key] = value;
    else if (kind === 'kpi') d.kpi[key] = num(value);
    else if (kind === 'bucket') d.buckets.push({label: key, n: num(value)});
    else if (kind === 'weekly') d.weekly.push({day: isoDay(key), n: num(value)});
    else if (kind === 'service30') d.service30.push({label: key, n: num(value)});
    else if (kind === 'onsite_service') d.onsiteService.push({label: key, n: num(value)});
    else if (kind === 'top_agent') d.topAgents.push({name: value, n: num(e1), office: e2, oldest: num(e3)});
    else if (kind === 'top_office') d.topOffices.push({name: value, n: num(e1), agents: num(e2), oldest: num(e3)});
    else if (kind === 'queue_item') d.queue.push({address: value, agent: e1, service: e2, days: e3 === '' ? null : num(e3), office: e4});
  }
  return d.kpi.onsite_total === undefined ? null : d;
}

// SNAPSHOTS: one row per day. Returns {prev} = the newest row from an earlier day than the latest (for trend arrows).
export function parseSnapshots(rows) {
  if (!rows || rows.length < 3) return null;
  const hdr = rows[0].map(h => String(h).trim().toLowerCase()), body = rows.slice(1).filter(r => r && r[0]);
  const obj = r => { const o = {date: isoDay(r[0])}; hdr.forEach((h, i) => { if (i) o[h] = num(r[i]); }); return o; };
  const last = obj(body[body.length - 1]);
  for (let i = body.length - 2; i >= 0; i--) { const o = obj(body[i]); if (o.date < last.date) return {prev: o, last}; }
  return null;
}

async function googleToken(KV, privateKeyB64) {
  try { const c = await KV.get(TOKEN_KEY); if (c) return c; } catch (e) { /* fall through */ }
  const tok = await getGoogleToken(privateKeyB64);
  try { await KV.put(TOKEN_KEY, tok, {expirationTtl: 3000}); } catch (e) { /* ignore */ }
  return tok;
}

// Cached for CACHE_TTL seconds. On a Sheets error the last good copy is served; null means "no data yet".
export async function loadDashboard(env) {
  const KV = env.WRS_CACHE;
  let stale = null;
  try {
    const raw = await KV.get(DASH_KEY);
    if (raw) { const c = JSON.parse(raw); stale = c; if (Date.now() / 1000 - c.ts < CACHE_TTL) return c; }
  } catch (e) { /* ignore */ }
  try {
    const tok = await googleToken(KV, env.GOOGLE_PRIVATE_KEY);
    const url = `https://sheets.googleapis.com/v4/spreadsheets/${SHEET_ID}/values:batchGet?ranges=DASHBOARD&ranges=SNAPSHOTS&majorDimension=ROWS`;
    const res = await fetch(url, {headers: {Authorization: 'Bearer ' + tok}});
    const data = await res.json();
    if (data.error) throw new Error('Dashboard error: ' + JSON.stringify(data.error));
    const [dash, snap] = (data.valueRanges || []).map(v => v.values || []);
    const c = {ts: Math.floor(Date.now() / 1000), dash: parseDashboard(dash), snap: parseSnapshots(snap)};
    try { await KV.put(DASH_KEY, JSON.stringify(c)); } catch (e) { /* ignore */ }
    return c;
  } catch (e) {
    console.error('wrs-portal dashboard error:', e && e.message ? e.message : e);
    return stale;
  }
}

// ── VIEW ──
const fmt = n => Number(n).toLocaleString('en-US');
function winnipegOffsetMin(ms) {
  const p = new Intl.DateTimeFormat('en-US', {timeZone: 'America/Winnipeg', timeZoneName: 'longOffset'}).formatToParts(new Date(ms)).find(x => x.type === 'timeZoneName');
  const m = p && p.value.match(/GMT([+-])(\d{2}):?(\d{2})?/);
  return m ? (m[1] === '-' ? -1 : 1) * (Number(m[2]) * 60 + Number(m[3] || 0)) : -360;
}
export function minutesOld(generatedAt, nowMs) {
  const t = Date.parse(String(generatedAt) + 'Z');
  if (isNaN(t)) return null;
  return Math.round((nowMs - (t - winnipegOffsetMin(t) * 60000)) / 60000);
}
const ago = m => m === null ? 'unknown' : m < 1 ? 'just now' : m < 60 ? m + ' min ago' : m < 1440 ? Math.round(m / 60) + ' h ago' : Math.round(m / 1440) + ' days ago';

// delta text with an arrow, never colour alone. lowerIsBetter flips the tone, not the arrow.
function delta(cur, prev, label, lowerIsBetter) {
  if (prev === undefined || prev === null) return '';
  const d = cur - prev;
  if (d === 0) return '<span class="dl">no change ' + esc(label) + '</span>';
  const good = lowerIsBetter ? d < 0 : d > 0;
  return '<span class="dl ' + (good ? 'up' : 'dn') + '">' + (d > 0 ? '&#9650; +' : '&#9660; &minus;') + fmt(Math.abs(d)) + ' ' + esc(label) + '</span>';
}

const DASH_CSS = `
.dash{display:grid;gap:18px}
.dh{display:flex;justify-content:space-between;align-items:flex-end;gap:12px;flex-wrap:wrap}
.dh h2{margin:0}.dh .sub{margin:2px 0 0}
.finder{display:flex;gap:8px;flex:1 1 320px;max-width:460px}.finder input{margin:0;flex:1}
.kpis{display:grid;grid-template-columns:repeat(4,1fr);gap:12px}
.kpi{background:#fff;border:1px solid var(--line);border-radius:var(--r);padding:16px 18px;display:block;color:inherit;position:relative}
a.kpi:hover{border-color:#c9c9d0}
.kpi .lb{font-size:13px;color:var(--quiet);font-weight:600}
.kpi .nu{font-size:34px;font-weight:700;letter-spacing:-.02em;line-height:1.15;margin:4px 0 2px}
.kpi .ft{font-size:13px;color:#3a3a3c}
.dl{font-size:12.5px;font-weight:600;color:var(--quiet);display:block;margin-top:2px}
.dl.up{color:var(--green-ink)}.dl.dn{color:var(--red-ink)}
.card{background:#fff;border:1px solid var(--line);border-radius:var(--r);padding:18px 20px}
.card h3{margin:0 0 2px;font-size:16px}.card .sub{margin:0 0 14px;font-size:13px}
.cols{display:grid;grid-template-columns:1fr 1fr;gap:18px}
.attn{display:grid;gap:8px}
.attn a,.attn div{display:flex;justify-content:space-between;gap:12px;align-items:center;padding:11px 14px;border-radius:var(--r-sm);background:var(--gray-soft);color:inherit;font-size:14px}
.attn .n{font-weight:700;white-space:nowrap}
.attn .hot{background:var(--amber-soft);color:var(--amber-ink)}
.hb{display:grid;grid-template-columns:104px 1fr 56px;gap:10px;align-items:center;margin:7px 0;font-size:13.5px}
.hb .tr{background:var(--gray-soft);border-radius:999px;height:10px;overflow:hidden}
.hb .fl{display:block;height:100%;background:var(--blue-ink);border-radius:0 999px 999px 0;min-width:2px}
.hb .v{text-align:right;font-weight:700}
.wk{display:flex;align-items:flex-end;gap:6px;height:150px;border-bottom:1px solid var(--line);padding-top:18px}
.wk .c{flex:1;display:flex;flex-direction:column;justify-content:flex-end;align-items:center;height:100%;min-width:0}
.wk .b{width:100%;max-width:28px;background:var(--blue-ink);border-radius:4px 4px 0 0;min-height:2px}
.wk .c.cur .b{opacity:.45}
.wk .t{font-size:11.5px;font-weight:700;margin-bottom:3px}
.wkl{display:flex;gap:6px;margin-top:6px}.wkl span{flex:1;text-align:center;font-size:11px;color:var(--quiet);min-width:0}
.ucard{display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap}
.pulse{position:absolute;top:14px;right:14px;width:11px;height:11px;border-radius:50%;background:var(--amber-ink)}
@keyframes pl{0%{box-shadow:0 0 0 0 rgba(133,79,11,.55)}70%{box-shadow:0 0 0 10px rgba(133,79,11,0)}100%{box-shadow:0 0 0 0 rgba(133,79,11,0)}}
.pulse{animation:pl 1.8s infinite}
@media(prefers-reduced-motion:reduce){.pulse{animation:none}}
.kpi.alert{border-color:var(--amber-ink);background:var(--amber-soft)}
.stale{margin:0}
@media(max-width:900px){.kpis{grid-template-columns:1fr 1fr}.cols{grid-template-columns:1fr}}
@media(max-width:520px){.kpis{grid-template-columns:1fr}.hb{grid-template-columns:84px 1fr 48px}.wkl span:not(:nth-child(3n+1)){visibility:hidden}}
`;

function bars(items, skipZero) {
  const list = skipZero ? items.filter(i => i.n > 0) : items, max = Math.max(1, ...list.map(i => i.n));
  return list.map(i => '<div class="hb"><span>' + esc(i.label) + '</span><span class="tr"><span class="fl" style="width:' + Math.max(1, Math.round(i.n / max * 100)) + '%"></span></span><span class="v">' + fmt(i.n) + '</span></div>').join('')
    || '<p class="muted">Nothing to show.</p>';
}
function weekly(items) {
  const max = Math.max(1, ...items.map(i => i.n));
  const lab = d => { const m = String(d).match(/^\d{4}-(\d{2})-(\d{2})$/); return m ? ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'][+m[1] - 1] + ' ' + (+m[2]) : esc(d); };
  return '<div class="wk" role="img" aria-label="Requests per week">' + items.map((i, k) =>
    '<div class="c' + (k === items.length - 1 ? ' cur' : '') + '" title="Week of ' + esc(lab(i.day)) + ': ' + i.n + ' requests"><span class="t">' + fmt(i.n) + '</span><span class="b" style="height:' + Math.max(1, Math.round(i.n / max * 100)) + '%"></span></div>').join('') + '</div>'
    + '<div class="wkl">' + items.map(i => '<span>' + lab(i.day) + '</span>').join('') + '</div>'
    + '<p class="muted" style="margin:8px 0 0">Weeks start on Monday. The last bar is the week in progress.</p>';
}
function table(head, rows) {
  return '<div class="tblwrap"><table class="tbl"><thead><tr>' + head.map(h => '<th>' + h + '</th>').join('') + '</tr></thead><tbody>' + (rows.join('') || '<tr><td colspan="' + head.length + '" class="muted">Nothing to show.</td></tr>') + '</tbody></table></div>';
}

export function renderDashboard(session, cache, stats, nowMs) {
  const d = cache && cache.dash, newCount = stats.newMaint;
  const tabs = adminTabs('dash', newCount);
  if (!d) {
    return pageShell(session, 'admin', 0, 0, 0, '<div class="panel wide">' + tabs
      + '<h2>Dashboard</h2><div class="empty" style="box-shadow:none;padding:30px 0"><h3>No data yet</h3><p>The Sheet has not written the DASHBOARD tab yet. In the Sheet\'s Apps Script, run <b>wrsRefreshDashboard</b> once, then reload this page.</p></div></div>');
  }
  const k = d.kpi, prev = cache.snap && cache.snap.prev, age = minutesOld(d.meta.generated_at, nowMs);
  const since = prev ? 'since ' + prev.date.slice(5) : '';
  const portalPct = k.agents_with_onsite ? Math.round(stats.portalUsers / k.agents_with_onsite * 100) : 0;
  const stale = age !== null && age > 45
    ? '<div class="notice err stale" role="alert"><span>This data is ' + esc(ago(age)) + '. The Sheet refresh may have stopped; check the trigger in Apps Script.</span></div>' : '';

  const kpis = '<section class="kpis" aria-label="Key numbers">'
    + '<div class="kpi"><div class="lb">Signs on site</div><div class="nu">' + fmt(k.onsite_total) + '</div><div class="ft">' + fmt(k.agents_with_onsite) + ' realtors</div>' + delta(k.onsite_total, prev && prev.onsite, since) + '</div>'
    + '<div class="kpi"><div class="lb">In queue</div><div class="nu">' + fmt(k.queue_total) + '</div><div class="ft">' + (k.queue_total ? 'oldest ' + fmt(k.queue_oldest_days) + ' days' : 'queue is empty') + '</div>' + delta(k.queue_total, prev && prev.queue, since, true) + '</div>'
    + '<div class="kpi"><div class="lb">Requests, last 30 days</div><div class="nu">' + fmt(k.requests_30d) + '</div><div class="ft">' + fmt(k.requests_7d) + ' in the last 7 days</div>' + delta(k.requests_30d, k.requests_prev_30d, 'vs previous 30 days') + '</div>'
    + (newCount
      ? '<a class="kpi alert" href="/admin/maintenance"><span class="pulse" aria-hidden="true"></span><div class="lb">Maintenance requests</div><div class="nu">' + newCount + '</div><div class="ft">new, waiting for you</div></a>'
      : '<a class="kpi" href="/admin/maintenance"><div class="lb">Maintenance requests</div><div class="nu">0</div><div class="ft">nothing new</div></a>')
    + '</section>';

  const att = [];
  if (k.queue_gt30) att.push('<a class="hot" href="#queue"><span>In queue for more than 30 days</span><span class="n">' + fmt(k.queue_gt30) + '</span></a>');
  if (k.pending_removes) att.push('<a href="#queue"><span>Removals not done yet' + (k.pending_removes_gt30 ? ' (' + fmt(k.pending_removes_gt30) + ' for more than 30 days)' : '') + '</span><span class="n">' + fmt(k.pending_removes) + '</span></a>');
  att.push('<div><span>On site for more than 1 year</span><span class="n">' + fmt(k.onsite_gt365) + '</span></div>');
  att.push('<div><span>On site for more than 90 days</span><span class="n">' + fmt(k.onsite_gt90) + '</span></div>');

  const body = '<div class="panel wide dash">' + tabs + noteHTML('ok', stats.note) + stale
    + '<div class="dh"><div><h2>Dashboard</h2><div class="sub">Updated ' + esc(ago(age)) + '. Signs shown are installed and not yet removed, as recorded in the Sheet.</div></div>'
    + '<form class="finder" method="GET" action="/admin/users"><input type="search" name="q" placeholder="Find a realtor, office or Sheet name" aria-label="Find a realtor"><button class="btn dark" type="submit">Search</button></form></div>'
    + kpis
    + '<div class="cols">'
    + '<section class="card"><h3>Needs attention</h3><p class="sub muted">Where the Sheet may be out of date or work is waiting.</p><div class="attn">' + att.join('') + '</div></section>'
    + '<section class="card"><h3>Portal access</h3><p class="sub muted">Realtors who can sign in, against realtors with signs on site.</p>'
    + '<div class="ucard"><div><div style="font-size:30px;font-weight:700;line-height:1.1">' + fmt(stats.portalUsers) + '</div><div class="muted">of ' + fmt(k.agents_with_onsite) + ' realtors with signs on site (' + portalPct + '%)</div></div>'
    + '<a class="btn ghost sm" href="/admin/users">Manage users</a></div></section>'
    + '</div>'
    + '<div class="cols">'
    + '<section class="card"><h3>How long signs have been on site</h3><p class="sub muted">Median ' + fmt(k.onsite_median_days) + ' days. Oldest ' + fmt(k.onsite_oldest_days) + ' days.</p>' + bars(d.buckets) + '</section>'
    + '<section class="card"><h3>Requests per week</h3><p class="sub muted">New orders entered in the Sheet, last 12 weeks.</p>' + weekly(d.weekly) + '</section>'
    + '</div>'
    + '<div class="cols">'
    + '<section class="card"><h3>On site by service</h3><p class="sub muted">Signs on site today.</p>' + bars(d.onsiteService) + '</section>'
    + '<section class="card"><h3>Requests by service</h3><p class="sub muted">Last 30 days.</p>' + bars(d.service30) + '</section>'
    + '</div>'
    + '<div class="cols">'
    + '<section class="card"><h3>Realtors with the most signs on site</h3><p class="sub muted">The ones to talk to first.</p>'
    + table(['Realtor', 'Office', 'On site', 'Oldest'], d.topAgents.map(a => '<tr><td><a href="/admin/users?q=' + encodeURIComponent(a.name) + '">' + esc(a.name) + '</a></td><td>' + esc(a.office) + '</td><td><b>' + fmt(a.n) + '</b></td><td>' + fmt(a.oldest) + ' d</td></tr>')) + '</section>'
    + '<section class="card"><h3>Offices with the most signs on site</h3><p class="sub muted">Where your signs are concentrated.</p>'
    + table(['Office', 'On site', 'Realtors', 'Oldest'], d.topOffices.map(o => '<tr><td>' + esc(o.name) + '</td><td><b>' + fmt(o.n) + '</b></td><td>' + fmt(o.agents) + '</td><td>' + fmt(o.oldest) + ' d</td></tr>')) + '</section>'
    + '</div>'
    + '<section class="card" id="queue"><h3>Oldest requests in the queue</h3><p class="sub muted">Showing the ' + d.queue.length + ' oldest of ' + fmt(k.queue_total) + '.</p>'
    + table(['Address', 'Realtor', 'Service', 'Waiting'], d.queue.map(q => '<tr><td>' + esc(q.address) + '</td><td>' + esc(q.agent) + '</td><td>' + esc(q.service) + '</td><td>' + (q.days === null ? '<span class="muted">no date</span>' : '<span class="chip' + (q.days > 30 ? ' warn' : '') + '">' + fmt(q.days) + ' d</span>') + '</td></tr>')) + '</section>'
    + '</div><style>' + DASH_CSS + '</style>';
  return pageShell(session, 'admin', 0, 0, 0, body);
}
