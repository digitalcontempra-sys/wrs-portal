import { CACHE_TTL, SHEET_ID } from '../config.js';
import { getGoogleToken } from '../shared/sheets.js';
import { esc } from '../shared/security.js';
import { icon } from '../ui/icons.js';
import { AGE_RAMP, COLORS, areaChart, donut, fmt, hbars, ring, sparkline, split, svcColor } from './charts.js';
import { adminShell } from './shell.js';
import { noteHTML } from './views.js';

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
  const last = obj(body[body.length - 1]), series = {onsite: [], queue: []};
  for (const r of body.slice(-30)) { const o = obj(r); series.onsite.push(o.onsite || 0); series.queue.push(o.queue || 0); }
  for (let i = body.length - 2; i >= 0; i--) { const o = obj(body[i]); if (o.date < last.date) return {prev: o, last, series}; }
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
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const dayLabel = d => { const m = String(d).match(/^\d{4}-(\d{2})-(\d{2})$/); return m ? MON[+m[1] - 1] + ' ' + (+m[2]) : String(d); };

// delta text with an arrow, never colour alone. lowerIsBetter flips the tone, not the arrow.
function delta(cur, prev, label, lowerIsBetter) {
  if (prev === undefined || prev === null) return '';
  const d = cur - prev;
  if (d === 0) return '<span class="dl">no change ' + esc(label) + '</span>';
  const good = lowerIsBetter ? d < 0 : d > 0;
  return '<span class="dl ' + (good ? 'up' : 'dn') + '">' + (d > 0 ? '&#9650; +' : '&#9660; &minus;') + fmt(Math.abs(d)) + ' ' + esc(label) + '</span>';
}

const DASH_CSS = `
.dash{display:grid;gap:16px;max-width:1240px}
.dh{display:flex;justify-content:space-between;align-items:flex-end;gap:14px;flex-wrap:wrap}
.dh h2{margin:0;font-size:26px;letter-spacing:-.02em;color:#fff}.dh .sub{margin:3px 0 0;color:#a7b0ba}
.finder{display:flex;flex:1 1 300px;max-width:420px;background:#fff;border-radius:999px;padding:5px}
.finder input{margin:0;flex:1;border:0;background:transparent;padding:9px 16px}.finder input:focus{outline:none;box-shadow:none}
.finder button{border:0;border-radius:999px;background:#0b0b0d;color:#fff;font-weight:600;font-size:14px;padding:0 20px;cursor:pointer}.finder button:hover{background:#2b2b30}
.g{display:grid;grid-template-columns:repeat(12,minmax(0,1fr));gap:16px;align-items:start}
.c3{grid-column:span 3}.c4{grid-column:span 4}.c5{grid-column:span 5}.c6{grid-column:span 6}.c7{grid-column:span 7}.c8{grid-column:span 8}
.card{background:#fff;border-radius:18px;padding:20px 22px;color:inherit;position:relative;min-width:0}
.card h3{margin:0;font-size:16px;letter-spacing:-.01em}.card .sub{margin:2px 0 14px;font-size:13px;color:var(--quiet)}
a.card:hover{box-shadow:0 0 0 2px #fff inset,0 0 0 2px rgba(255,255,255,.35)}
.k{display:flex;flex-direction:column;gap:2px;padding:18px 20px}
.k .top{display:flex;justify-content:space-between;align-items:center}
.k .lb{font-size:13px;font-weight:600;color:var(--quiet)}
.k .bub{width:34px;height:34px;border-radius:12px;display:grid;place-items:center}
.k .bub svg{width:18px;height:18px;fill:none;stroke:currentColor;stroke-width:1.9;stroke-linecap:round;stroke-linejoin:round}
.k .row{display:flex;justify-content:space-between;align-items:flex-end;gap:8px}
.k .nu{font-size:36px;font-weight:700;letter-spacing:-.03em;line-height:1.1;margin-top:6px}
.k .ft{font-size:13px;color:#3a3a3c}
.spark{width:112px;height:36px;flex:none}
.dl{font-size:12.5px;font-weight:600;color:var(--quiet);display:block;margin-top:2px}
.dl.up{color:var(--green-ink)}.dl.dn{color:var(--red-ink)}
.k.alert{background:#FFF1CC;box-shadow:0 0 0 2px #EF9F27 inset}
.pulse{position:absolute;top:18px;right:62px;width:11px;height:11px;border-radius:50%;background:#C98A0B;animation:pl 1.8s infinite}
@keyframes pl{0%{box-shadow:0 0 0 0 rgba(201,138,11,.55)}70%{box-shadow:0 0 0 10px rgba(201,138,11,0)}100%{box-shadow:0 0 0 0 rgba(201,138,11,0)}}
@media(prefers-reduced-motion:reduce){.pulse{animation:none}}
.chart{width:100%;height:auto;display:block}
.ax{font-size:11px;fill:#6e6e73}.vl{font-size:12px;font-weight:700;fill:#1d1d1f}
.donut{width:190px;height:190px;flex:none}.dbig{font-size:30px;font-weight:700;fill:#1d1d1f}.dsm{font-size:11.5px;fill:#6e6e73}
.ring{width:112px;height:112px}.rbig{font-size:23px;font-weight:700;fill:#1d1d1f}
.splitw{display:flex;gap:22px;align-items:center;flex-wrap:wrap}
.rings{display:flex;gap:18px;justify-content:space-around;flex-wrap:wrap}
.rg{display:flex;flex-direction:column;align-items:center;text-align:center;gap:6px;max-width:150px}
.rg b{font-size:15px}.rg span{font-size:12.5px;color:var(--quiet);line-height:1.35}
.leg{display:grid;gap:7px;flex:1;min-width:170px}
.leg div{display:grid;grid-template-columns:12px 1fr auto 40px;gap:9px;align-items:center;font-size:13.5px}
.leg i{width:12px;height:12px;border-radius:4px}.leg b{text-align:right}.leg em{font-style:normal;color:var(--quiet);text-align:right;font-size:12.5px}
.sp{display:flex;gap:30px;flex-wrap:wrap;margin-bottom:12px}
.spi b{display:block;font-size:32px;font-weight:700;letter-spacing:-.03em;line-height:1.1}
.spi span{display:flex;gap:7px;align-items:center;font-size:13.5px;margin-top:3px}.spi i{width:12px;height:12px;border-radius:4px}.spi em{font-style:normal;color:var(--quiet);font-size:12.5px}
.stk{display:flex;gap:2px;height:14px;border-radius:999px;overflow:hidden}.stk span{min-width:4px}
.hb{display:grid;grid-template-columns:118px 1fr 52px;gap:10px;align-items:center;margin:8px 0;font-size:13.5px}
.hb .tr{background:#ECECF0;border-radius:999px;height:10px;overflow:hidden}
.hb .fl{display:block;height:100%;border-radius:0 999px 999px 0}
.hb .v{text-align:right;font-weight:700}
.attn{display:grid;gap:8px}
.attn a,.attn div{display:flex;justify-content:space-between;gap:12px;align-items:center;padding:11px 14px;border-radius:12px;background:#F4F4F6;color:inherit;font-size:14px}
.attn .n{font-weight:700;white-space:nowrap}
.attn .hot{background:#FFF1CC;color:#6a4300}
.mini{display:inline-block;height:8px;border-radius:999px;background:#1D4ED8;vertical-align:middle;margin-left:8px;min-width:3px}
.stale{margin:0}
@media(max-width:1000px){.c3{grid-column:span 6}.c4,.c5,.c6,.c7,.c8{grid-column:span 12}}
@media(max-width:560px){.c3{grid-column:span 12}.hb{grid-template-columns:96px 1fr 46px}.donut{width:160px;height:160px}}
`;

const tbl = (head, rows) => '<div class="tblwrap"><table class="tbl"><thead><tr>' + head.map(h => '<th>' + h + '</th>').join('') + '</tr></thead><tbody>'
  + (rows.join('') || '<tr><td colspan="' + head.length + '" class="muted">Nothing to show.</td></tr>') + '</tbody></table></div>';

export function renderDashboard(session, cache, stats, nowMs) {
  const d = cache && cache.dash, newCount = stats.newMaint;
  if (!d) {
    return adminShell(session, 'dash', '<div class="panel wide"><h2>Dashboard</h2><div class="empty" style="box-shadow:none;padding:30px 0"><h3>No data yet</h3><p>The Sheet has not written the DASHBOARD tab yet. In the Sheet\'s Apps Script, run <b>wrsRefreshDashboard</b> once, then reload this page.</p></div></div>', newCount);
  }
  const k = d.kpi, prev = cache.snap && cache.snap.prev, ser = cache.snap && cache.snap.series, age = minutesOld(d.meta.generated_at, nowMs);
  const since = prev ? 'since ' + prev.date.slice(5) : '';
  const share = (a, b) => b ? Math.round(a / b * 100) : 0;
  const weeks = d.weekly.map(w => ({label: dayLabel(w.day), n: w.n}));
  const stale = age !== null && age > 45
    ? '<div class="notice err stale" role="alert"><span>This data is ' + esc(ago(age)) + '. The Sheet refresh may have stopped; check the trigger in Apps Script.</span></div>' : '';
  const bub = (ic, bg, fg) => '<span class="bub" style="background:' + bg + ';color:' + fg + '">' + icon(ic) + '</span>';

  const kpis = '<div class="g">'
    + '<section class="card k c3" aria-label="Signs on site"><div class="top"><span class="lb">Signs on site</span>' + bub('pin', '#E6EDFF', '#1E40AF') + '</div>'
    + '<div class="row"><div class="nu">' + fmt(k.onsite_total) + '</div>' + sparkline(ser && ser.onsite, COLORS.blue) + '</div><div class="ft">' + fmt(k.agents_with_onsite) + ' realtors</div>' + delta(k.onsite_total, prev && prev.onsite, since) + '</section>'
    + '<section class="card k c3" aria-label="In queue"><div class="top"><span class="lb">In queue</span>' + bub('clock', '#E8F5DC', '#2F6B12') + '</div>'
    + '<div class="row"><div class="nu">' + fmt(k.queue_total) + '</div>' + sparkline(ser && ser.queue, COLORS.green) + '</div><div class="ft">' + (k.queue_total ? 'oldest ' + fmt(k.queue_oldest_days) + ' days' : 'queue is empty') + '</div>' + delta(k.queue_total, prev && prev.queue, since, true) + '</section>'
    + '<section class="card k c3" aria-label="Requests"><div class="top"><span class="lb">Requests, last 30 days</span>' + bub('calendar', '#FFF1CC', '#854D0E') + '</div>'
    + '<div class="row"><div class="nu">' + fmt(k.requests_30d) + '</div>' + sparkline(weeks.map(w => w.n), COLORS.amber) + '</div><div class="ft">' + fmt(k.requests_7d) + ' in the last 7 days</div>' + delta(k.requests_30d, k.requests_prev_30d, 'vs previous 30 days') + '</section>'
    + (newCount
      ? '<a class="card k c3 alert" href="/admin/maintenance"><span class="pulse" aria-hidden="true"></span><div class="top"><span class="lb">Maintenance requests</span>' + bub('wrench', '#FFF1CC', '#854D0E') + '</div><div class="nu">' + newCount + '</div><div class="ft">new, waiting for you</div></a>'
      : '<a class="card k c3" href="/admin/maintenance"><div class="top"><span class="lb">Maintenance requests</span>' + bub('wrench', '#ECECF0', '#6e6e73') + '</div><div class="nu">0</div><div class="ft">nothing new</div></a>')
    + '</div>';

  const att = [];
  if (k.queue_gt30) att.push('<a class="hot" href="#queue"><span>In queue for more than 30 days</span><span class="n">' + fmt(k.queue_gt30) + '</span></a>');
  if (k.pending_removes) att.push('<a href="#queue"><span>Removals not done yet' + (k.pending_removes_gt30 ? ' (' + fmt(k.pending_removes_gt30) + ' for more than 30 days)' : '') + '</span><span class="n">' + fmt(k.pending_removes) + '</span></a>');
  att.push('<div><span>On site for more than 1 year</span><span class="n">' + fmt(k.onsite_gt365) + '</span></div>');
  att.push('<div><span>On site for more than 90 days</span><span class="n">' + fmt(k.onsite_gt90) + '</span></div>');

  const buckets = d.buckets.map((b, i) => ({label: b.label, n: b.n, color: b.label === 'No valid date' ? '#C9D3D3' : AGE_RAMP[Math.min(i, AGE_RAMP.length - 1)]}));
    const maxA = Math.max(1, ...d.topAgents.map(a => a.n)), maxO = Math.max(1, ...d.topOffices.map(o => o.n));
  const bar = (n, max) => '<span class="mini" style="width:' + Math.max(3, Math.round(n / max * 70)) + 'px"></span>';

  const body = '<div class="dash">' + noteHTML('ok', stats.note) + stale
    + '<div class="dh"><div><h2>Dashboard</h2><div class="sub">Updated ' + esc(ago(age)) + '. Signs shown are installed and not yet removed, as recorded in the Sheet.</div></div>'
    + '<form class="finder" method="GET" action="/admin/users"><input type="search" name="q" placeholder="Find a realtor, office or Sheet name" aria-label="Find a realtor"><button type="submit">Search</button></form></div>'
    + kpis
    + '<div class="g">'
    + '<section class="card c8"><h3>Requests per week</h3><p class="sub">New orders entered in the Sheet, last 12 weeks. Weeks start on Monday; the last point is the week in progress.</p>' + areaChart(weeks, COLORS.blue, 'requests') + '</section>'
    + '<section class="card c4"><h3>Where the list stands</h3><p class="sub">Two shares worth moving.</p><div class="rings">'
    + '<div class="rg">' + ring(share(stats.portalUsers, k.agents_with_onsite), COLORS.blue) + '<b>Portal access</b><span>' + fmt(stats.portalUsers) + ' of ' + fmt(k.agents_with_onsite) + ' realtors with signs on site</span></div>'
    + '<div class="rg">' + ring(share(k.onsite_gt365, k.onsite_total), COLORS.amber) + '<b>Over 1 year</b><span>' + fmt(k.onsite_gt365) + ' of ' + fmt(k.onsite_total) + ' signs on site</span></div></div>'
    + '<div style="text-align:center;margin-top:14px"><a class="btn ghost sm" href="/admin/users">Manage users</a></div></section>'
    + '</div>'
    + '<div class="g">'
    + '<section class="card c6"><h3>How long signs have been on site</h3><p class="sub">Median ' + fmt(k.onsite_median_days) + ' days. Oldest ' + fmt(k.onsite_oldest_days) + ' days. Darker means older.</p>'
    + '<div class="splitw">' + donut(buckets, 190, 26, fmt(k.onsite_total), 'on site') + '<div class="leg">' + buckets.map(b => '<div><i style="background:' + b.color + '"></i><span>' + esc(b.label) + '</span><b>' + fmt(b.n) + '</b><em>' + share(b.n, k.onsite_total) + '%</em></div>').join('') + '</div></div></section>'
    + '<section class="card c6"><h3>Needs attention</h3><p class="sub">Where the Sheet may be out of date or work is waiting.</p><div class="attn">' + att.join('') + '</div></section>'
    + '</div>'
    + '<div class="g">'
    + '<section class="card c6"><h3>On site by service</h3><p class="sub">Signs on site today.</p>' + split(d.onsiteService.map(s => ({label: s.label, n: s.n, color: svcColor(s.label)}))) + '</section>'
    + '<section class="card c6"><h3>Requests by service</h3><p class="sub">Last 30 days.</p>' + hbars(d.service30.map(x => ({label: x.label, n: x.n, color: svcColor(x.label)})), COLORS.blue) + '</section>'
    + '</div>'
    + '<div class="g">'
    + '<section class="card c6"><h3>Realtors with the most signs on site</h3><p class="sub">The ones to talk to first.</p>'
    + tbl(['Realtor', 'Office', 'On site', 'Oldest'], d.topAgents.map(a => '<tr><td><a href="/admin/users?q=' + encodeURIComponent(a.name) + '">' + esc(a.name) + '</a></td><td>' + esc(a.office) + '</td><td><b>' + fmt(a.n) + '</b>' + bar(a.n, maxA) + '</td><td>' + fmt(a.oldest) + ' d</td></tr>')) + '</section>'
    + '<section class="card c6"><h3>Offices with the most signs on site</h3><p class="sub">Where your signs are concentrated.</p>'
    + tbl(['Office', 'On site', 'Realtors', 'Oldest'], d.topOffices.map(o => '<tr><td>' + esc(o.name) + '</td><td><b>' + fmt(o.n) + '</b>' + bar(o.n, maxO) + '</td><td>' + fmt(o.agents) + '</td><td>' + fmt(o.oldest) + ' d</td></tr>')) + '</section>'
    + '</div>'
    + '<section class="card" id="queue"><h3>Oldest requests in the queue</h3><p class="sub">Showing the ' + d.queue.length + ' oldest of ' + fmt(k.queue_total) + '.</p>'
    + tbl(['Address', 'Realtor', 'Service', 'Waiting'], d.queue.map(q => '<tr><td>' + esc(q.address) + '</td><td>' + esc(q.agent) + '</td><td>' + esc(q.service) + '</td><td>' + (q.days === null ? '<span class="muted">no date</span>' : '<span class="chip' + (q.days > 30 ? ' warn' : '') + '">' + fmt(q.days) + ' d</span>') + '</td></tr>')) + '</section>'
    + '</div><style>' + DASH_CSS + '</style>';
  return adminShell(session, 'dash', body, newCount);
}
