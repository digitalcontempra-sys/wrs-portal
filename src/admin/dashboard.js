import { clockParts } from './clock.js';
import { AREA_IDS, AREA_NAMES, OUTSIDE_FILL, areaMap, shade } from './areamap.js';
import { CACHE_TTL, SHEET_ID } from '../config.js';
import { getGoogleToken } from '../shared/sheets.js';
import { esc } from '../shared/security.js';
import { icon } from '../ui/icons.js';
import { AGE_RAMP, columnChart, donut, fmt, split, svcColor } from './charts.js';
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
  const d = {meta: {}, kpi: {}, buckets: [], weekly: [], service30: [], onsiteService: [], topAgents: [], topOffices: [], attn: {queue: [], remove: [], old: []}, areas: {}, areaOther: 0, geo: null, ageSvc: [], svcMed: {}};
  for (const r of rows.slice(1)) {
    const [kind, key, value, e1, e2, e3, e4] = r.map(x => (x == null ? '' : String(x)));
    if (kind === 'meta') d.meta[key] = value;
    else if (kind === 'kpi') d.kpi[key] = num(value);
    else if (kind === 'bucket') d.buckets.push({label: key, n: num(value)});
    else if (kind === 'weekly') d.weekly.push({day: isoDay(key), n: num(value)});
    else if (kind === 'service30') d.service30.push({label: key, n: num(value)});
    else if (kind === 'onsite_service') d.onsiteService.push({label: key, n: num(value)});
    else if (kind === 'onsite_age_service') d.ageSvc.push({label: key, b: [num(value), num(e1), num(e2), num(e3), num(e4)]});
    else if (kind === 'onsite_service_med') d.svcMed[key] = num(value);
    else if (kind === 'top_agent') d.topAgents.push({name: value, n: num(e1), office: e2, oldest: num(e3)});
    else if (kind === 'top_office') d.topOffices.push({name: value, n: num(e1), agents: num(e2), oldest: num(e3)});
    else if (kind === 'area') { if (key === 'other') d.areaOther = num(value); else d.areas[key] = num(value); d.geo = d.geo || {}; }
    else if (kind === 'geo') { d.geo = d.geo || {}; d.geo[key] = num(value); }
    else if (kind === 'attn_queue' || kind === 'attn_remove' || kind === 'attn_old') d.attn[kind.slice(5)].push({address: value, agent: e1, service: e2, days: e3 === '' ? null : num(e3), office: e4});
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

export async function googleToken(KV, privateKeyB64) {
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
.dash{display:grid;gap:18px}
.dh{display:flex;justify-content:space-between;align-items:flex-end;gap:14px;flex-wrap:wrap}
.dh h2{margin:0;color:#fff}.dh .sub{margin:4px 0 0;color:#a9b4c4}
.finder{display:flex;flex:1 1 300px;max-width:440px;background:rgba(255,255,255,.94);border-radius:999px;padding:5px;box-shadow:0 6px 20px rgba(0,0,0,.25)}
.finder input{margin:0;flex:1;border:0;background:transparent;padding:9px 16px}.finder input:focus{outline:none;box-shadow:none}
.cta{display:inline-flex;align-items:center;justify-content:center;gap:8px;height:38px;padding:0 17px;border-radius:999px;font-size:13.5px;font-weight:600;white-space:nowrap;border:1px solid transparent;cursor:pointer;transition:transform .12s,box-shadow .2s}
.cta svg{width:16px;height:16px;fill:none;stroke:currentColor;stroke-width:2;stroke-linecap:round;stroke-linejoin:round}
.cta.solid{background:#0b0b0d;color:#fff}.cta.solid:hover{box-shadow:0 0 0 3px rgba(29,78,216,.25);transform:translateY(-1px)}
.cta.line{background:#fff;color:#0b0b0d;border-color:#cfcfd6}.cta.line:hover{border-color:#0b0b0d}
.finder .cta{height:36px}
.card{background:rgba(255,255,255,.94);-webkit-backdrop-filter:blur(16px) saturate(140%);backdrop-filter:blur(16px) saturate(140%);border:1px solid rgba(255,255,255,.65);border-radius:22px;padding:22px 24px;color:inherit;position:relative;min-width:0;box-shadow:0 14px 34px rgba(0,0,0,.30),inset 0 1px 0 rgba(255,255,255,.9)}
.card h3{margin:0;font-size:16px;font-weight:700;letter-spacing:-.01em}
.card .sub{margin:3px 0 16px;font-size:13px;font-weight:400;color:var(--quiet)}
.kpis{display:grid;grid-template-columns:repeat(6,minmax(0,1fr));gap:16px;align-items:stretch}
@media(max-width:1649px){.kpis{grid-template-columns:repeat(3,minmax(0,1fr))}}
.k .nu small{font-size:24px;font-weight:600;color:#6b7280;letter-spacing:0}.k .ft.one{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.k{display:flex;flex-direction:column;padding:12px 22px 12px;color:inherit}
.k .top{display:flex;justify-content:space-between;align-items:center;margin-bottom:-2px}
.k .lb{font-size:15px;font-weight:500;color:#48484a}
.k .bub{width:30px;height:30px;border-radius:11px;display:grid;place-items:center}
.k .bub svg{width:18px;height:18px;fill:none;stroke:currentColor;stroke-width:1.9;stroke-linecap:round;stroke-linejoin:round}
.k .row{display:flex;justify-content:space-between;align-items:flex-end;gap:8px;margin-top:0}
.k .nu{font-size:48px;font-weight:700;letter-spacing:-.035em;line-height:1}
.k .ft{font-size:17px;font-weight:500;color:#2c2c2e;margin-top:0;line-height:1.12}.k .ft.one{font-size:15px;font-weight:400}
.k .ck b{display:block;font-size:22px;font-weight:700;color:#1d1d1f;margin-top:0;line-height:1.15}.k .ck span{display:block;font-size:17px;line-height:1.15}
.dl-w{min-height:14px;font-size:12.5px;white-space:nowrap}.k .cta{height:30px;padding:0 14px;font-size:13px}
.k .kf{margin-top:auto;padding-top:4px;font-size:14px;font-weight:600;color:var(--blue-ink);display:flex;justify-content:space-between;align-items:center}
.k .kf.q{color:var(--quiet);font-weight:500}
/* clock digits: DSEG7 Classic Bold Italic by keshikan (SIL OFL 1.1), digits and colon only */
@font-face{font-family:Seg7;font-weight:700;font-style:italic;font-display:swap;src:url(data:font/woff2;base64,d09GMgABAAAAAAJ4AAsAAAAAB/wAAAItAAEAAAAAAAAAAAAAAAAAAAAAAAAAAAAABmAAPBEICosoiA8BNgIkAzQLHAAEIAUGByAbhgUAjsN0aycHTg0VteA1H35/77n4HEA2maWIcUtbKMrKD56Hy73GHBiHiy7aIOGJZAtwU2BpYOmaNAGz9X2ey+mNlXVRemYh3prWBm1j1r1f2xaFbQxwbYUo0DDzRiYZPt9U3W0rtBOcGdFzDJDSyT9mx/Q7OWluuGkoQCFlMIkED1OroypxQBp/3TdAfjNw8lxT2lSiAFhBEwYyFjlsSXGegHqJiMhCuK7JXbbEyhFBUBIAKL0C9AG8AGkBqIUGvNQCYlCI7EsOEcTgkEAMJpGIqyK2WEmJuWKMLZg+/2uirV2iKS8IyMottC9Q0ErL7QxQsstUrNJRyPXNLiixy5Vrpxd0+Cra5yg1rW9tS8tUTM8h9lQwdExvvkcgfmb83rIvvB32MiCPbmYBoMbZYBrYSxvSbfJU+wve2pPl48nT1c0BnTUrTmmtDH7fuXJAS34WO8YZhbpGk+qXs6i/Z/e3qAgxfl2qzezeUSVnsY0gPHjjqZh+1U9Hu82GF7JmlOI6dzriqe7J4kzutxrZkkyqc/6jzvI7Rg91GA9kLQMOvhlMH3WgjdKGvNp9++04Hab/ouKjcQ2PhVa4QxiHE+Lb1gdDxkPL621l47OtyEZfWNpofIqOttzO34lZiSvw32x7fuIvmcV0J/BVuLzxA/rTygxSUKbxWDmuCEJzAxUymHol0ggzngHKDu5J6j6OoCaolJ5geYFnNCEAlOCMJBI0tWIwQPiUWT2yCAA=) format('woff2')}
#ck-t{font-family:Seg7,'Courier New',monospace;font-weight:700;font-style:italic;letter-spacing:.02em}
@font-face{font-family:Seg14;font-weight:700;font-style:italic;font-display:swap;src:url(data:font/woff2;base64,d09GMgABAAAAAAI8AAsAAAAABJAAAAHyAAEAAAAAAAAAAAAAAAAAAAAAAAAAAAAABmAATBEICoRghBQBNgIkAxALDAAEIAUGByAbdwNAnoWx82IIjMqaTqW4uBdZZPd9PajnDMw7mHtBoiCDQmbyl+If2fHw9HV7tztz/STgQLMAc6gG94v2euRU7QHr12JTq1ARz7eWvxXwnW22zJaBT8+12TtAj2iZyGybBDk4JOaQnN/gVijrJj+DymReEQP/JVH2yrPkIDeF8mWOlnRktmGDixLFJ1AjapTgyQy70HKgcCwo+B8WlF4AGRG3VBSiRAg4G4jX4locCF0tyCAuAgAVkEAL1hXILvhQMqbGYZ9kG9LHUZPGf7UhNVpQbbyec4vmUk5EYemMtVlwv1pmWerAW61ZVUyFdWWlfaNvFVmVvdC6JZ4R6suJqg5NoaiskrFK/ary4zWVjHOqrRLWcaokUw8A+t5nGGiy8zM35BFx7itOvM5oS9tr2Gi4mprg4BH/fSnes29D1VZ34b4SFyF5q0svD8IjweWMynBFU2+/YIY9Hi6RdtBwRXXY47QtbV+01dlyiZurG2IrTGK/lJZo74kWw3rul/0qRx9f7WxyHVHs+W5Mdu2VkCSRpO3I6onoeegasyjO/tXGh56YfiSaxXH1zfscxm/q9n4/bjRO+K9lik8AL3zurgLAx4SXc0gSmD/9pKzmqftrhuBA0pg26FhWsfrg6gHEyLcqAyofNJ272W/ViggCwgg=) format('woff2')}
#ck-p{font-family:Seg14,'Courier New',monospace;font-weight:700;font-style:italic;letter-spacing:.04em;font-size:19px;margin-left:2px}
.cl{font-style:normal;animation:clb 1s steps(1) infinite}@keyframes clb{50%{opacity:.12}}@media (prefers-reduced-motion:reduce){.cl{animation:none}}
.k.kc .nu{font-size:52px;white-space:nowrap}.k.kc .nu small{font-size:28px}.k.kc .kf{margin-top:0;padding-top:4px;font-size:13px;white-space:nowrap;color:#48484a;font-weight:600}
a.k:hover{box-shadow:0 14px 34px rgba(0,0,0,.30),0 0 0 3px rgba(74,120,230,.55),0 0 28px rgba(74,120,230,.45)}
.spark{width:104px;height:36px;flex:none}
.dl{font-size:14px;font-weight:600;color:var(--quiet);display:block;margin-top:3px}
.dl.up{color:var(--green-ink)}.dl.dn{color:var(--red-ink)}
.pbar{height:7px;border-radius:999px;background:#ECECF0;margin-top:4px;overflow:hidden}.pbar i{display:block;height:100%;background:var(--blue);border-radius:999px}
.mt{border-color:rgba(239,159,39,.9);box-shadow:0 14px 34px rgba(0,0,0,.30),0 0 0 2px #EF9F27,0 0 30px rgba(239,159,39,.45)}
.mt .req{display:grid;gap:7px;margin:10px 0 2px}
.mt .req div{font-size:13px;line-height:1.35;display:flex;gap:8px;justify-content:space-between}
.mt .req span{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;min-width:0}.mt .req em{font-style:normal;color:var(--quiet);flex:none;font-size:12px}
.pulse{display:inline-block;width:11px;height:11px;border-radius:50%;background:#C98A0B;margin-left:10px;vertical-align:middle;animation:pl 1.8s infinite}
@keyframes pl{0%{box-shadow:0 0 0 0 rgba(201,138,11,.6)}70%{box-shadow:0 0 0 11px rgba(201,138,11,0)}100%{box-shadow:0 0 0 0 rgba(201,138,11,0)}}
@media(prefers-reduced-motion:reduce){.pulse{animation:none}}
.body{display:grid;grid-template-columns:minmax(0,1fr);gap:18px;grid-template-areas:"hero" "rail" "main"}
.hero{grid-area:hero;display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:18px;align-items:stretch}
.stack{display:flex;flex-direction:column;gap:18px;min-width:0}.stack>.card{flex:1}
@media(max-width:1499px){.hero{grid-template-columns:minmax(0,1fr)}.stack{flex-direction:row}.stack>.card{min-width:0;flex:1 1 0}}
@media(max-width:900px){.stack{flex-direction:column}}
.main-col{grid-area:main;display:grid;gap:18px;min-width:0}
.rail{grid-area:rail;align-self:start}
@media(min-width:1500px){.body{grid-template-columns:minmax(0,1fr) 370px;grid-template-areas:"hero hero" "charts rail" "tables ."}.main-col{display:contents}.main-col>.g.eq{grid-area:charts}.main-col>.g:not(.eq){grid-area:tables}.rail{align-self:stretch;display:flex;flex-direction:column}.rail .pane{flex:1;flex-direction:column}.rail .pane .cta{margin-top:auto}}
.g{display:grid;grid-template-columns:repeat(12,minmax(0,1fr));gap:18px;align-items:start}
.g.eq{align-items:stretch}.g.eq>.card{display:flex;flex-direction:column}.g.eq>.card>.splitw{margin:auto 0}
.c5{grid-column:span 5}.c6{grid-column:span 6}.c7{grid-column:span 7}
.chart{width:100%;height:auto;display:block}
.ax{font-size:11px;fill:#6e6e73}.vl{font-size:12.5px;font-weight:700;fill:#1d1d1f}
.donut{width:190px;height:190px;flex:none}.dbig{font-size:30px;font-weight:700;fill:#1d1d1f}.dsm{font-size:11.5px;fill:#6e6e73}

.mapc{container-type:inline-size;display:flex;flex-direction:column}.mapc .mapi{flex:1;align-items:center}
.mapi{display:grid;grid-template-columns:minmax(0,1.9fr) minmax(0,1fr);gap:22px;align-items:start}
@container (max-width:640px){.mapi{grid-template-columns:minmax(0,1fr)}.mapw{max-width:460px;margin:0 auto}}
.amap{width:100%;height:auto;display:block;font-family:inherit}
.arl{margin-top:0}.mapt .mapnote{margin-top:12px;font-size:12.5px}
.ar{display:grid;grid-template-columns:14px minmax(0,1fr) auto 42px;gap:10px;align-items:center;padding:5px 0;border-bottom:1px solid #EEF0F4;font-size:14px}
.ar i{width:14px;height:14px;border-radius:4px}.ar.sur i{border:1px solid #C9D0DE}
.ar span small{display:block;font-size:12px;color:#6b7280;font-weight:400}.ar b{font-weight:700}.ar em{font-style:normal;color:#6b7280;text-align:right}
.mapnote{margin:10px 0 0;padding:10px 12px;border-radius:12px;background:#FFF7E0;color:#6B4A00;font-size:13px;line-height:1.45}
.ageb{margin-top:18px;padding-top:14px;border-top:1px solid #EEF0F4}.ageb h4{font-size:13px;font-weight:500;color:#6b7280;margin:0 0 10px}
.agr{margin-bottom:12px}.agh{display:flex;justify-content:space-between;gap:10px;font-size:13px;margin-bottom:5px}.agh span{color:#6b7280}
.agbar{display:flex;gap:2px;height:14px;border-radius:7px;overflow:hidden}.agbar i{min-width:2px}
.agn{display:flex;gap:2px;margin-top:3px;font-size:11px;color:#4b5563}.agn span{text-align:center;min-width:2px;overflow:hidden}
.agl{display:flex;flex-wrap:wrap;gap:4px 14px;font-size:12px;color:#4b5563}.agl i{display:inline-block;width:10px;height:10px;border-radius:3px;margin-right:5px}
.splitw{display:flex;gap:22px;align-items:center;flex-wrap:wrap}
.leg{display:grid;gap:8px;flex:1;min-width:170px}
.leg div{display:grid;grid-template-columns:12px 1fr auto 40px;gap:9px;align-items:center;font-size:13.5px}
.leg i{width:12px;height:12px;border-radius:4px}.leg b{text-align:right}.leg em{font-style:normal;color:var(--quiet);text-align:right;font-size:12.5px}
.sp{display:flex;gap:30px;flex-wrap:wrap;margin-bottom:12px}
.spi b{display:block;font-size:32px;font-weight:700;letter-spacing:-.03em;line-height:1.1}
.spi span{display:flex;gap:7px;align-items:center;font-size:13.5px;margin-top:3px}.spi i{width:12px;height:12px;border-radius:4px}.spi em{font-style:normal;color:var(--quiet);font-size:12.5px}
.stk{display:flex;gap:2px;height:14px;border-radius:999px;overflow:hidden}.stk span{min-width:4px}
.sb{display:grid;gap:11px}
.sbr{display:grid;grid-template-columns:112px minmax(0,1fr);gap:12px;align-items:center}
.sbl{font-size:13.5px;font-weight:500}
.sbt{display:flex;align-items:center;gap:10px;min-width:0}
.sbf{display:block;height:20px;border-radius:7px;flex:none}
.sbv{font-size:13.5px;white-space:nowrap}.sbv b{font-weight:700}.sbv em{font-style:normal;color:var(--quiet);font-size:12.5px}
.mini{display:inline-block;height:8px;border-radius:999px;background:#1D4ED8;vertical-align:middle;margin-left:8px;min-width:3px}
.at{position:relative}
.at input{position:absolute;opacity:0;width:1px;height:1px}
.at .tabs{display:grid;gap:5px;margin:0 0 10px}
.at .tabs label{display:flex;justify-content:space-between;align-items:center;gap:10px;padding:6px 14px;border-radius:13px;background:#F2F2F5;font-size:13.5px;font-weight:500;cursor:pointer;color:#3a3a3c}
.at .tabs label b{font-weight:700}
.at .pane{display:none}
#at1:checked~.tabs label[for=at1],#at2:checked~.tabs label[for=at2],#at3:checked~.tabs label[for=at3],#at4:checked~.tabs label[for=at4]{background:#0b0b0d;color:#fff}
#at1:focus-visible~.tabs label[for=at1],#at2:focus-visible~.tabs label[for=at2],#at3:focus-visible~.tabs label[for=at3],#at4:focus-visible~.tabs label[for=at4]{outline:3px solid #4A78E6;outline-offset:2px}
#at1:checked~.p1,#at2:checked~.p2,#at3:checked~.p3,#at4:checked~.p4{display:flex;flex-direction:column}.pane .it:nth-child(n+4){display:none}.at .pane{min-height:188px}
.pane .it{display:flex;justify-content:space-between;gap:10px;align-items:center;padding:5px 0;border-bottom:1px solid var(--line);font-size:13.5px}
.pane .it div{min-width:0}.pane .it b{display:block;font-weight:600;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.pane .it small{color:var(--quiet);font-size:12.5px}
.pane .ok{padding:14px 0;color:var(--quiet);font-size:13.5px}
.pane .cta{margin-top:14px;width:100%}
.stale{margin:0}

@media(max-width:1000px){.kpis{grid-template-columns:repeat(2,minmax(0,1fr))}}
@media(max-width:1000px){.c5,.c6,.c7{grid-column:span 12}}
@media(max-width:560px){.kpis{grid-template-columns:1fr}.sbr{grid-template-columns:92px minmax(0,1fr)}.donut{width:160px;height:160px}}
`;

const tbl = (head, rows) => '<div class="tblwrap"><table class="tbl"><thead><tr>' + head.map(h => '<th>' + h + '</th>').join('') + '</tr></thead><tbody>'
  + (rows.join('') || '<tr><td colspan="' + head.length + '" class="muted">Nothing to show.</td></tr>') + '</tbody></table></div>';
const arrow = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6"/></svg>';

export function renderDashboard(session, cache, stats, nowMs) {
  const d = cache && cache.dash, newCount = stats.newMaint;
  if (!d) {
    return adminShell(session, 'dash', '<div class="panel wide"><h2>Dashboard</h2><div class="empty" style="box-shadow:none;padding:30px 0"><h3>No data yet</h3><p>The Sheet has not written the DASHBOARD tab yet. In the Sheet\'s Apps Script, run <b>wrsRefreshDashboard</b> once, then reload this page.</p></div></div>', newCount);
  }
  const k = d.kpi, prev = cache.snap && cache.snap.prev, age = minutesOld(d.meta.generated_at, nowMs);
  const since = prev ? 'since ' + prev.date.slice(5) : '';
  const share = (a, b) => b ? Math.round(a / b * 100) : 0;
  const weeks = d.weekly.map(w => ({label: dayLabel(w.day), n: w.n}));
  const stale = age !== null && age > 45
    ? '<div class="notice err stale" role="alert"><span>This data is ' + esc(ago(age)) + '. The Sheet refresh may have stopped; check the trigger in Apps Script.</span></div>' : '';
  const bub = (ic, bg, fg) => '<span class="bub" style="background:' + bg + ';color:' + fg + '">' + icon(ic) + '</span>';
  const kpiTop = (label, ic, bg, fg) => '<div class="top"><span class="lb">' + label + '</span>' + bub(ic, bg, fg) + '</div>';

  // Maintenance: small like the others; it lights up (amber glow and pulse) only when something is waiting.
  const lm = (stats.latestMaint || [])[0];
  const maint = '<section class="card k' + (newCount ? ' mt' : '') + '" aria-label="Maintenance requests">' + kpiTop('Maintenance requests', 'wrench', '#FFF1CC', '#854D0E')
    + '<div class="row"><div class="nu">' + newCount + (newCount ? '<span class="pulse" aria-hidden="true"></span>' : '') + '</div></div>'
    + (newCount && lm ? '<div class="ft one"><b>' + esc(lm.username) + '</b> ' + esc(String(lm.address || lm.message).slice(0, 50)) + '</div>' : '<div class="ft">No new requests from realtors.</div>')
    + '<div class="kf"><a class="cta ' + (newCount ? 'solid' : 'line') + '" href="/admin/maintenance">Open inbox' + arrow + '</a></div></section>';

  // Today in Winnipeg: rendered here, then kept ticking in the browser with the same function.
  const cp = clockParts(nowMs);
  const clock = '<section class="card k kc" aria-label="Today in Winnipeg">' + kpiTop('Today in Winnipeg', 'calendar', '#E6EDFF', '#1E40AF')
    + '<div class="row"><div class="nu"><span id="ck-t"><span id="ck-h">' + esc(cp.time.split(':')[0]) + '</span><i class="cl">:</i><span id="ck-m">' + esc(cp.time.split(':')[1]) + '</span></span> <small id="ck-p">' + esc(cp.ampm) + '</small></div></div>'
    + '<div class="ft ck"><b id="ck-w">' + esc(cp.weekday) + '</b><span id="ck-d">' + esc(cp.date) + '</span></div>'
    + '<div class="kf q"><span id="ck-k">Week ' + cp.week + ' &middot; ' + cp.left + ' days left in ' + cp.year + '</span></div>'
    + '<script>(function(){var cp=' + clockParts.toString() + ';function s(i,v){var e=document.getElementById(i);if(e)e.textContent=v}function tick(){var c=cp(Date.now());var q=c.time.split(":");s("ck-h",q[0]);s("ck-m",q[1]);s("ck-p",c.ampm);s("ck-w",c.weekday);s("ck-d",c.date);s("ck-k","Week "+c.week+" \u00b7 "+c.left+" days left in "+c.year)}setInterval(tick,15000);document.addEventListener("visibilitychange",tick)})();</script></section>';

  const linkCard = (href, label, ic, bg, fg, n, spark, ft, dl, cta) => '<a class="card k" href="' + href + '" target="_blank" rel="noopener" aria-label="' + esc(label) + ': ' + fmt(n) + '. Opens the list in a new tab">' + kpiTop(label, ic, bg, fg)
    + '<div class="row"><div class="nu">' + fmt(n) + '</div>' + spark + '</div><div class="ft">' + ft + '</div><div class="dl-w">' + dl + '</div><div class="kf"><span>' + cta + '</span>&rsaquo;</div></a>';
  const onsite = linkCard('/admin/signs', 'Signs on site', 'pin', '#E6EDFF', '#1E40AF', k.onsite_total, '', fmt(k.agents_with_onsite) + ' realtors', delta(k.onsite_total, prev && prev.onsite, since), 'View all signs on site');
  const queue = linkCard('/admin/signs?view=queue', 'In queue', 'clock', '#E8F5DC', '#2F6B12', k.queue_total, '', k.queue_total ? 'oldest ' + fmt(k.queue_oldest_days) + ' days' : 'queue is empty', delta(k.queue_total, prev && prev.queue, since, true), 'View all requests in queue');
  const reqs = '<section class="card k" aria-label="Requests">' + kpiTop('Requests, last 30 days', 'calendar', '#FFF1CC', '#854D0E')
    + '<div class="row"><div class="nu">' + fmt(k.requests_30d) + '</div></div><div class="ft">' + fmt(k.requests_7d) + ' in the last 7 days</div><div class="dl-w">' + delta(k.requests_30d, k.requests_prev_30d, 'vs previous 30 days') + '</div><div class="kf q">Weekly detail below</div></section>';
  const pct = share(stats.portalUsers, k.agents_with_onsite);
  const portal = '<section class="card k" aria-label="Portal access">' + kpiTop('Portal access', 'user', '#ECECF0', '#3a3a3c')
    + '<div class="row"><div class="nu">' + fmt(stats.portalUsers) + '</div></div><div class="ft" title="Realtors with signs on site">of ' + fmt(k.agents_with_onsite) + ' realtors (' + pct + '%)</div><div class="pbar" role="img" aria-label="' + pct + ' percent"><i style="width:' + Math.max(pct, 1) + '%"></i></div>'
    + '<div class="kf"><a class="cta line" href="/admin/users">Add users' + arrow + '</a></div></section>';

  // Needs attention: three tabs, 10 rows each, and a button to the full filtered list.
  const pane = (cls, items, n, href, label) => '<div class="pane ' + cls + '">' + (items.length ? items.map(i => '<div class="it"><div><b>' + esc(i.address || '-') + '</b><small>' + esc(i.agent) + '</small></div>' + (i.text ? '<span class="chip">' + esc(i.text) + '</span>' : i.days === null ? '<span class="muted">no date</span>' : '<span class="chip' + (i.days > 365 ? ' off' : i.days > 30 ? ' warn' : '') + '">' + fmt(i.days) + ' d</span>') + '</div>').join('') : '<div class="ok">Nothing here right now.</div>')
    + '<a class="cta solid" href="' + href + '" target="_blank" rel="noopener">' + label + ' (' + fmt(n) + ')' + arrow + '</a></div>';
  const rem = stats.removals || null;
  const attn = '<section class="card at rail" aria-label="Needs attention"><h3>Needs attention</h3><p class="sub">Pick a list. The oldest are shown.</p>'
    + '<input type="radio" name="at" id="at1" checked><input type="radio" name="at" id="at2"><input type="radio" name="at" id="at3">' + (rem ? '<input type="radio" name="at" id="at4">' : '')
    + '<div class="tabs" role="presentation"><label for="at1">In queue over 30 days <b>' + fmt(k.queue_gt30) + '</b></label><label for="at2">Removals in queue <b>' + fmt(k.pending_removes) + '</b></label><label for="at3">On site over 1 year <b>' + fmt(k.onsite_gt365) + '</b></label>' + (rem ? '<label for="at4">Removals to check <b>' + fmt(rem.todo) + '</b></label>' : '') + '</div>'
    + pane('p1', d.attn.queue, k.queue_gt30, '/admin/signs?view=queue&min=30', 'View all') + pane('p2', d.attn.remove, k.pending_removes, '/admin/signs?view=queue&service=Remove', 'View all') + pane('p3', d.attn.old, k.onsite_gt365, '/admin/signs?min=365', 'View all') + (rem ? pane('p4', rem.items, rem.todo, '/admin/removals', 'View all') : '') + '</section>';

  const buckets = d.buckets.filter(b => b.n > 0 || b.label !== 'No valid date').map((b, i) => ({label: b.label, n: b.n, color: b.label === 'No valid date' ? '#C9D3D3' : AGE_RAMP[Math.min(i, AGE_RAMP.length - 1)]}));
  const maxA = Math.max(1, ...d.topAgents.map(a => a.n)), maxO = Math.max(1, ...d.topOffices.map(o => o.n));
  const bar = (n, max) => '<span class="mini" style="width:' + Math.max(3, Math.round(n / max * 70)) + 'px"></span>';

    // Map of Winnipeg by community area. Colours only tell neighbours apart; every number is printed.
  let mapCard;
  if (!d.geo) {
    mapCard = '<section class="card"><h3>Signs on site by area</h3><p class="sub">Not set up yet. In the Sheet, create an empty tab named <b>GEO</b>, then run <b>wrsRefreshDashboard</b> once in Apps Script and accept the new Maps permission. The map fills in over a few days.</p></section>';
  } else {
    const counts = AREA_IDS.map(id => d.areas[id] || 0), placed = counts.reduce((a, b) => a + b, 0) + d.areaOther, top = Math.max(0, ...counts);
    const rows = counts.map((n, i) => ({i, n})).sort((a, b) => b.n - a.n).map(r => '<div class="ar"><i style="background:' + shade(r.n, top) + '"></i><span>' + esc(AREA_NAMES[r.i]) + '</span><b>' + fmt(r.n) + '</b><em>' + share(r.n, placed) + '%</em></div>').join('')
      + '<div class="ar sur"><i style="background:' + OUTSIDE_FILL + '"></i><span>Outside the city<small>Headingley, East and West St. Paul, Oakbank, Lorette and other towns</small></span><b>' + fmt(d.areaOther) + '</b><em>' + share(d.areaOther, placed) + '%</em></div>';
    mapCard = '<section class="card mapc" aria-label="Signs on site by area"><h3>Signs on site by area</h3><p class="sub">Winnipeg\'s twelve community areas. Darker blue means more signs; the percent is of the signs located so far.</p><div class="mapi"><div class="mapw">' + areaMap(counts, d.areaOther) + '</div><div class="mapt"><div class="arl">' + rows + '</div></div></div></section>';
  }

  // Age of the signs by service: one 100% bar per service, same five colours as the donut.
  const AGE_LBL = ['0-30 days', '31-90 days', '91-180 days', '181-365 days', 'Over 1 year'];
  const ageBlock = d.ageSvc.length
    ? '<div class="ageb"><h4>How old, by service</h4>' + d.ageSvc.map(r => {
      const t = r.b.reduce((a, b) => a + b, 0) || 1;
      return '<div class="agr"><div class="agh"><b>' + esc(r.label) + '</b><span>' + fmt(t) + ' signs, median ' + fmt(d.svcMed[r.label] || 0) + ' days</span></div>'
        + '<div class="agbar" role="img" aria-label="' + esc(r.label) + ' by age: ' + r.b.map((n, i) => AGE_LBL[i] + ' ' + Math.round(n / t * 100) + '%').join(', ') + '">' + r.b.map((n, i) => n ? '<i style="flex:' + n + ';background:' + AGE_RAMP[i] + '" title="' + AGE_LBL[i] + ': ' + fmt(n) + '"></i>' : '').join('') + '</div>'
        + '<div class="agn">' + r.b.map((n, i) => n ? '<span style="flex:' + n + '">' + (n / t >= 0.07 ? Math.round(n / t * 100) + '%' : '') + '</span>' : '').join('') + '</div></div>';
    }).join('') + '<div class="agl">' + AGE_LBL.map((l, i) => '<span><i style="background:' + AGE_RAMP[i] + '"></i>' + l + '</span>').join('') + '</div></div>' : '';

  const hero = '<div class="hero">' + mapCard
    + '<div class="stack">'
    + '<section class="card"><h3>Requests per week</h3><p class="sub">New orders entered in the Sheet. The lighter column is the week in progress.</p>' + columnChart(weeks, 'requests', {h: 148}) + '</section>'
    + '<section class="card"><h3>Requests by service</h3><p class="sub">Last 30 days, share of all requests.</p>' + columnChart(d.service30.map(x => ({label: x.label, n: x.n, color: svcColor(x.label), sub: share(x.n, k.requests_30d) + '%'})), 'requests', {live: false, color: true, sub: true, h: 148, aria: 'by service, last 30 days'}) + '</section>' + '</div></div>';

  const main = '<div class="main-col">'
    + '<div class="g eq"><section class="card c6"><h3>How long signs have been on site</h3><p class="sub">Median ' + fmt(k.onsite_median_days) + ' days, oldest ' + fmt(k.onsite_oldest_days) + ' days. Darker means older.</p>'
    + '<div class="splitw">' + donut(buckets, 190, 26, fmt(k.onsite_total), 'on site') + '<div class="leg">' + buckets.map(b => '<div><i style="background:' + b.color + '"></i><span>' + esc(b.label) + '</span><b>' + fmt(b.n) + '</b><em>' + share(b.n, k.onsite_total) + '%</em></div>').join('') + '</div></div></section>'
    + '<section class="card c6"><h3>Signs on site by service</h3><p class="sub">What is installed today, and how old it is.</p>' + split(d.onsiteService.map(s => ({label: s.label, n: s.n, color: svcColor(s.label)}))) + ageBlock + '</section></div>'
    + '<div class="g"><section class="card c6"><h3>Top 10 realtors</h3><p class="sub">Most signs on site. The ones to talk to first.</p>'
    + tbl(['Realtor', 'Office', 'On site', 'Oldest'], d.topAgents.slice(0, 10).map(a => '<tr><td><a href="/admin/users?q=' + encodeURIComponent(a.name) + '">' + esc(a.name) + '</a></td><td>' + esc(a.office) + '</td><td><b>' + fmt(a.n) + '</b>' + bar(a.n, maxA) + '</td><td>' + fmt(a.oldest) + ' d</td></tr>')) + '</section>'
    + '<section class="card c6"><h3>Top 10 offices</h3><p class="sub">Where your signs are concentrated.</p>'
    + tbl(['Office', 'On site', 'Realtors', 'Oldest'], d.topOffices.slice(0, 10).map(o => '<tr><td>' + esc(o.name) + '</td><td><b>' + fmt(o.n) + '</b>' + bar(o.n, maxO) + '</td><td>' + fmt(o.agents) + '</td><td>' + fmt(o.oldest) + ' d</td></tr>')) + '</section></div></div>';

  const body = '<div class="dash">' + noteHTML('ok', stats.note) + stale
    + '<div class="dh"><div><h2>Dashboard Estate Signs</h2><div class="sub">Updated ' + esc(ago(age)) + '. Signs shown are installed and not yet removed, as recorded in the Sheet.</div></div>'
    + '<form class="finder" method="GET" action="/admin/users"><input type="search" name="q" placeholder="Find a realtor, office or Sheet name" aria-label="Find a realtor"><button class="cta solid" type="submit">Search</button></form></div>'
    + '<div class="kpis">' + clock + onsite + queue + reqs + portal + maint + '</div>'
    + '<div class="body">' + hero + main + attn + '</div></div><style>' + DASH_CSS + '</style>';
  return adminShell(session, 'dash', body, newCount);
}
