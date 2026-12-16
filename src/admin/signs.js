import { CACHE_TTL, SHEET_ID } from '../config.js';
import { esc } from '../shared/security.js';
import { fmt, svcColor } from './charts.js';
import { googleToken } from './dashboard.js';
import { adminShell } from './shell.js';

// ── The lists behind the dashboard cards. The Apps Script writes the SIGNS tab (queue + on site, oldest first). ──
// Cache (KV, text): line 1 = JSON meta; then one line per sign: "<status>\t<days>\t<service lowercase>\t<search text>\t<JSON [date,address,service,agent,office]>".
export const SIGNS_KEY = 'signs_v1';
export const PER_PAGE = 50;

// values = column H of SIGNS: H1 = JSON {counts, services}, H2.. = prepared lines (see shared/signline.js). No per-row work here.
export function buildSignsText(values) {
  const meta = JSON.parse(values[0][0]);
  return JSON.stringify({ts: Math.floor(Date.now() / 1000), counts: meta.counts, services: meta.services}) + '\n' + values.slice(1).map(r => r[0]).join('\n');
}

export async function loadSigns(env) {
  const KV = env.WRS_CACHE;
  let stale = null;
  try {
    const raw = await KV.get(SIGNS_KEY);
    if (raw) { stale = raw; const meta = JSON.parse(raw.slice(0, raw.indexOf('\n'))); if (Date.now() / 1000 - meta.ts < CACHE_TTL) return raw; }
  } catch (e) { /* ignore */ }
  try {
    const tok = await googleToken(KV, env.GOOGLE_PRIVATE_KEY);
    const res = await fetch(`https://sheets.googleapis.com/v4/spreadsheets/${SHEET_ID}/values/SIGNS!H1:H`, {headers: {Authorization: 'Bearer ' + tok}});
    const data = await res.json();
    if (data.error) throw new Error('Signs error: ' + JSON.stringify(data.error));
    const text = buildSignsText(data.values || []);
    try { await KV.put(SIGNS_KEY, text); } catch (e) { /* ignore */ }
    return text;
  } catch (e) {
    console.error('wrs-portal signs error:', e && e.message ? e.message : e);
    return stale;
  }
}

// Filters one view of the cached text. Returns {total, items} where items = the requested page (objects), or with perPage 0 all matching CSV rows (strings).
export function querySigns(text, {view, min = 0, max = 0, service = '', q = '', page = 1, perPage = PER_PAGE}) {
  const lines = text.split('\n'), svc = service.toLowerCase(), needle = q.toLowerCase();
  const start = perPage ? (page - 1) * perPage : 0;
  let total = 0; const picked = [];
  for (let i = 1; i < lines.length; i++) {
    const ln = lines[i], a = ln.indexOf('\t');
    if (a === -1 || ln.slice(0, a) !== view) continue;
    const b = ln.indexOf('\t', a + 1), c = ln.indexOf('\t', b + 1), d = ln.indexOf('\t', c + 1), e = ln.indexOf('\t', d + 1);
    const days = ln.slice(a + 1, b);
    if ((min || max) && days === '') continue;
    if (min && +days < min) continue;
    if (max && +days > max) continue;
    if (svc && ln.slice(b + 1, c) !== svc) continue;
    if (needle && !ln.slice(c + 1, d).includes(needle)) continue;
    total++;
    if (!perPage) picked.push(ln.slice(d + 1, e));
    else if (total > start && picked.length < perPage) picked.push([days, ln.slice(e + 1)]);
  }
  if (!perPage) return {total, items: picked};
  return {total, items: picked.map(([days, js]) => { const [date, address, service, agent, office] = JSON.parse(js); return {days: days === '' ? null : +days, date, address, service, agent, office}; })};
}

export function parseSignsQuery(url, services) {
  const sp = url.searchParams;
  const view = sp.get('view') === 'queue' ? 'queue' : 'onsite';
  const num = v => { const n = parseInt(v, 10); return n > 0 ? Math.min(n, 3650) : 0; };
  const min = num(sp.get('min')), max = num(sp.get('max'));
  const service = services.includes(sp.get('service')) ? sp.get('service') : '';
  const q = (sp.get('q') || '').trim().slice(0, 80);
  const page = Math.max(1, Math.min(1000, parseInt(sp.get('p'), 10) || 1));
  return {view, min, max, service, q, page};
}
const qs = o => { const p = Object.entries(o).filter(([, v]) => v !== '' && v !== 0 && v !== 1 && v != null).map(([k, v]) => k + '=' + encodeURIComponent(v)); return p.length ? '?' + p.join('&') : ''; };

export const signsCsv = csvRows => ['Status,Days,Requested,Address,Service,Realtor,Office'].concat(csvRows).join('\r\n') + '\r\n';

export const SIGNS_CSS = `
.sg-h{display:flex;justify-content:space-between;align-items:flex-end;gap:14px;flex-wrap:wrap;margin-bottom:6px}
.sg-tabs{display:flex;gap:8px;margin:14px 0}
.sg-tabs a{display:inline-flex;gap:8px;align-items:center;padding:9px 16px;border-radius:999px;background:#F2F2F5;font-size:14px;font-weight:600;color:#3a3a3c}
.sg-tabs a.on{background:#0b0b0d;color:#fff}.sg-tabs a b{font-weight:700}
.sg-r{display:flex;gap:8px;align-items:center}.sg-r span{font-size:13px;color:var(--quiet)}.sg-r input{width:100%}
.sg-f{display:grid;grid-template-columns:minmax(180px,1fr) 230px 170px auto;gap:10px;margin:0 0 16px;align-items:center}
.sg-f input,.sg-f select{margin:0}
.sg-p{display:flex;justify-content:space-between;align-items:center;gap:12px;margin-top:14px;flex-wrap:wrap}
.dot{display:inline-block;width:9px;height:9px;border-radius:3px;margin-right:7px;vertical-align:baseline}
@media(max-width:700px){.sg-f{grid-template-columns:1fr 1fr}}
`;

export function renderSigns(session, text, query, result, newCount, remTodo) {
  if (!text) {
    return adminShell(session, 'signs', '<div class="panel wide"><h2>Signs</h2><div class="empty" style="box-shadow:none;padding:30px 0"><h3>The list is not ready yet</h3><p>The Sheet has not written the SIGNS tab. Create an empty tab named <b>SIGNS</b> in the Sheet, paste the newest script, run <b>wrsRefreshDashboard</b> once and reload.</p></div></div>', newCount);
  }
  const meta = JSON.parse(text.slice(0, text.indexOf('\n'))), {view, min, max, service, q, page} = query;
  const keep = {min, max, service, q};
  const pages = Math.max(1, Math.ceil(result.total / PER_PAGE)), from = result.total ? (page - 1) * PER_PAGE + 1 : 0, to = Math.min(result.total, page * PER_PAGE);
  const tab = (v, label, n) => '<a href="/admin/signs' + qs({view: v === 'onsite' ? '' : v}) + '"' + (view === v ? ' class="on" aria-current="page"' : '') + '>' + label + ' <b>' + fmt(n) + '</b></a>';
  const rows = result.items.map(i => '<tr><td>' + esc(i.address || '-') + '</td><td><a href="/admin/users?q=' + encodeURIComponent(i.agent) + '">' + esc(i.agent || '-') + '</a></td><td>' + esc(i.office) + '</td>'
    + '<td><i class="dot" style="background:' + svcColor(i.service) + '"></i>' + esc(i.service) + '</td><td>' + esc(i.date) + '</td>'
    + '<td>' + (i.days === null ? '<span class="muted">no date</span>' : '<span class="chip' + (i.days > 365 ? ' off' : i.days > 90 ? ' warn' : '') + '">' + fmt(i.days) + ' d</span>') + '</td></tr>').join('')
    || '<tr><td colspan="6" class="muted">No signs match these filters.</td></tr>';
  const sel = (name, opts, cur) => '<select name="' + name + '" aria-label="' + name + '">' + opts.map(([v, l]) => '<option value="' + esc(v) + '"' + (String(v) === String(cur) ? ' selected' : '') + '>' + esc(l) + '</option>').join('') + '</select>';
  const pager = (label, p, on) => on ? '<a class="btn ghost sm" href="/admin/signs' + qs({view: view === 'onsite' ? '' : view, ...keep, p}) + '">' + label + '</a>' : '<span class="btn ghost sm" style="opacity:.4">' + label + '</span>';
  const body = '<div class="panel wide"><div class="sg-h"><div><h2>Signs</h2><div class="sub">Installed signs and open requests, oldest first. Updated with the Sheet every 10 minutes.</div></div>'
    + '<a class="btn dark sm" href="/admin/signs.csv' + qs({view: view === 'onsite' ? '' : view, ...keep}) + '">Export CSV</a></div>'
    + '<nav class="sg-tabs" aria-label="Signs">' + tab('onsite', 'On site', meta.counts.onsite) + tab('queue', 'In queue', meta.counts.queue) + '<a href="/admin/removals">Removals to check' + (remTodo == null ? '' : ' <b>' + fmt(remTodo) + '</b>') + '</a></nav>'
    + '<form class="sg-f" method="GET" action="/admin/signs"><input type="hidden" name="view" value="' + view + '">'
    + '<input type="search" name="q" placeholder="Search address, realtor or office" value="' + esc(q) + '" aria-label="Search">'
    + '<div class="sg-r" role="group" aria-label="Age in days"><input type="number" name="min" min="0" max="3650" inputmode="numeric" placeholder="From day" value="' + (min || '') + '" aria-label="From day"><span>to</span><input type="number" name="max" min="0" max="3650" inputmode="numeric" placeholder="To day" value="' + (max || '') + '" aria-label="To day"></div>'
    + sel('service', [['', 'All services']].concat(meta.services.map(s => [s, s])), service)
    + '<button class="btn dark" type="submit">Apply</button></form>'
    + '<div class="tblwrap"><table class="tbl"><thead><tr><th>Address</th><th>Realtor</th><th>Office</th><th>Service</th><th>Requested</th><th>Age</th></tr></thead><tbody>' + rows + '</tbody></table></div>'
    + '<div class="sg-p"><span class="muted">' + (result.total ? fmt(from) + ' to ' + fmt(to) + ' of ' + fmt(result.total) : '0 results') + '</span><div class="acts">' + pager('Previous', page - 1, page > 1) + pager('Next', page + 1, page < pages) + '</div></div></div><style>' + SIGNS_CSS + '</style>';
  return adminShell(session, 'signs', body, newCount);
}
