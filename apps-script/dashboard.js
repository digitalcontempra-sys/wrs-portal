// ── Dashboard refresh. Reads 'Infinity List' and writes ONLY the tabs ACTIVE, DASHBOARD and SNAPSHOTS. ──
const SRC_TAB = 'Infinity List', ACTIVE_TAB = 'ACTIVE', DASH_TAB = 'DASHBOARD', SNAP_TAB = 'SNAPSHOTS', SIGNS_TAB = 'SIGNS', REMOVALS_TAB = 'REMOVALS', GEO_TAB = 'GEO';
const GEO_DAILY_CALLS = 1000, GEO_BUDGET_MS = 100000, GEO_HEAD = ['key', 'address', 'lat', 'lng', 'locality', 'status', 'calls', 'when'];
const clockMs = function () { return Date.now(); }; // replaced in tests
const TZ = 'America/Winnipeg', RECENT_DAYS = 90, DAY_MS = 86400000;
const BUCKETS = [['0-30 days', 0, 30], ['31-90 days', 31, 90], ['91-180 days', 91, 180], ['181-365 days', 181, 365], ['Over 1 year', 366, 1e9]];
const nowFn = function () { return new Date(); }; // replaced in tests

function todayUtc_() {
  const p = Utilities.formatDate(nowFn(), TZ, 'yyyy-MM-dd').split('-');
  return Date.UTC(+p[0], +p[1] - 1, +p[2]);
}
function isoDay_(t) { return new Date(t).toISOString().slice(0, 10); }
function dayOf_(r) {
  let t = parseDay(r.date);
  if (isNaN(t)) { const m = String(r.date || '').match(/^(\d{4})-(\d{2})-(\d{2})/); if (m) t = Date.UTC(+m[1], +m[2] - 1, +m[3]); }
  return t;
}
function ageDays_(r, today) {
  const t = dayOf_(r);
  if (isNaN(t) || t > today || new Date(t).getUTCFullYear() < 2020) return null; // blank or mistyped date
  return Math.round((today - t) / DAY_MS);
}
function median_(a) { if (!a.length) return 0; const s = a.slice().sort(function (x, y) { return x - y; }); const m = s.length >> 1; return s.length % 2 ? s[m] : Math.round((s[m - 1] + s[m]) / 2); }

// Pure: rows (objects keyed by lowercase header) -> statuses, ages and the DASHBOARD table.
function analyze_(rows, today) {
  const removeIdx = buildRemoveIndex(rows);
  const status = [], age = [];
  for (let i = 0; i < rows.length; i++) {
    status.push(isIgnored(rows[i]) ? 'ignored' : getStatus(rows[i], removeIdx));
    age.push(ageDays_(rows[i], today));
  }
  const onsite = [], queue = [];
  let bad = 0, r7 = 0, r30 = 0, rPrev = 0;
  const weeks = [], svc30 = new Map();
  const dow = new Date(today).getUTCDay(), mondayNow = today - ((dow + 6) % 7) * DAY_MS;
  for (let w = 0; w < 12; w++) weeks.push(0);
  for (let i = 0; i < rows.length; i++) {
    if (age[i] === null) bad++;
    if (status[i] === 'onsite') onsite.push(i);
    else if (status[i] === 'queue') queue.push(i);
    if (status[i] === 'ignored' || age[i] === null) continue;
    if (age[i] <= 6) r7++;
    if (age[i] <= 29) { r30++; const s = String(rows[i].service || '').trim() || '(none)'; svc30.set(s, (svc30.get(s) || 0) + 1); }
    else if (age[i] <= 59) rPrev++;
    const t = dayOf_(rows[i]), mon = t - ((new Date(t).getUTCDay() + 6) % 7) * DAY_MS;
    const k = Math.round((mondayNow - mon) / (7 * DAY_MS));
    if (k >= 0 && k < 12) weeks[11 - k]++;
  }
  const svcAll = new Set(); queue.concat(onsite).forEach(function (i) { const v = String(rows[i].service || '').trim(); if (v) svcAll.add(v); });
  const onAges = onsite.map(function (i) { return age[i]; }).filter(function (a) { return a !== null; });
  const queueAges = queue.map(function (i) { return age[i]; }).filter(function (a) { return a !== null; });
  const pendRemove = queue.filter(function (i) { return String(rows[i].service || '').trim().toLowerCase() === 'remove'; });
  const agents = new Map(), offices = new Map();
  onsite.forEach(function (i) {
    const r = rows[i], ak = agentNorm(r.agent) || '(no agent)', ok = String(r.office || '').trim().toLowerCase() || '(no office)';
    let a = agents.get(ak); if (!a) agents.set(ak, a = {name: String(r.agent || '').trim() || '(no agent)', n: 0, old: 0, off: new Map()});
    a.n++; a.old = Math.max(a.old, age[i] || 0); a.off.set(r.office, (a.off.get(r.office) || 0) + 1);
    let o = offices.get(ok); if (!o) offices.set(ok, o = {name: String(r.office || '').trim() || '(no office)', n: 0, old: 0, ag: new Set()});
    o.n++; o.old = Math.max(o.old, age[i] || 0); o.ag.add(ak);
  });
  const top = function (m) { return Array.from(m.values()).sort(function (x, y) { return y.n - x.n || String(x.name).localeCompare(String(y.name)); }).slice(0, 10); };
  const bestOffice = function (m) { let b = '', c = -1; m.forEach(function (v, k) { if (v > c) { c = v; b = k; } }); return b; };
  const T = [['kind', 'key', 'value', 'extra1', 'extra2', 'extra3', 'extra4']];
  const add = function () { const a = Array.prototype.slice.call(arguments); while (a.length < 7) a.push(''); T.push(a); };
  add('meta', 'generated_at', Utilities.formatDate(nowFn(), TZ, "yyyy-MM-dd'T'HH:mm:ss"));
  add('meta', 'report_day', isoDay_(today)); add('meta', 'source_rows', rows.length); add('meta', 'bad_dates', bad);
  add('kpi', 'onsite_total', onsite.length); add('kpi', 'queue_total', queue.length);
  add('kpi', 'queue_oldest_days', queueAges.length ? Math.max.apply(null, queueAges) : 0);
  add('kpi', 'queue_gt30', queueAges.filter(function (a) { return a > 30; }).length);
  add('kpi', 'pending_removes', pendRemove.length);
  add('kpi', 'pending_removes_gt30', pendRemove.filter(function (i) { return age[i] !== null && age[i] > 30; }).length);
  add('kpi', 'requests_7d', r7); add('kpi', 'requests_30d', r30); add('kpi', 'requests_prev_30d', rPrev);
  add('kpi', 'agents_with_onsite', agents.size);
  add('kpi', 'onsite_gt90', onAges.filter(function (a) { return a > 90; }).length);
  add('kpi', 'onsite_gt365', onAges.filter(function (a) { return a > 365; }).length);
  add('kpi', 'onsite_median_days', median_(onAges)); add('kpi', 'onsite_oldest_days', onAges.length ? Math.max.apply(null, onAges) : 0);
  BUCKETS.forEach(function (b) { add('bucket', b[0], onAges.filter(function (a) { return a >= b[1] && a <= b[2]; }).length); });
  add('bucket', 'No valid date', onsite.length - onAges.length);
  weeks.forEach(function (n, w) { add('weekly', isoDay_(mondayNow - (11 - w) * 7 * DAY_MS), n); });
  Array.from(svc30.entries()).sort(function (a, b) { return b[1] - a[1]; }).slice(0, 8).forEach(function (e) { add('service30', e[0], e[1]); });
  const bySvc = new Map(); onsite.forEach(function (i) { const s = String(rows[i].service || '').trim() || '(none)'; bySvc.set(s, (bySvc.get(s) || 0) + 1); });
  bySvc.forEach(function (n, s) { add('onsite_service', s, n); });
  // Age of on-site signs by service: five bucket counts (value + extra1..4, same buckets as above) and the median age
  const ageSvc = new Map();
  onsite.forEach(function (i) {
    if (age[i] === null) return;
    const s = String(rows[i].service || '').trim() || '(none)';
    let e = ageSvc.get(s); if (!e) ageSvc.set(s, e = {b: BUCKETS.map(function () { return 0; }), ages: []});
    BUCKETS.forEach(function (b, j) { if (age[i] >= b[1] && age[i] <= b[2]) e.b[j]++; });
    e.ages.push(age[i]);
  });
  ageSvc.forEach(function (e, s) { add('onsite_age_service', s, e.b[0], e.b[1], e.b[2], e.b[3], e.b[4]); add('onsite_service_med', s, median_(e.ages)); });
  top(agents).forEach(function (a, i) { add('top_agent', i + 1, a.name, a.n, bestOffice(a.off), a.old); });
  top(offices).forEach(function (o, i) { add('top_office', i + 1, o.name, o.n, o.ag.size, o.old); });
  // Lists for the "Needs attention" tabs (10 each, oldest first). Rows: kind, rank, address, agent, service, days, office
  const oldest = function (list) { return list.slice().sort(function (a, b) { return (age[b] === null ? -1 : age[b]) - (age[a] === null ? -1 : age[a]); }); };
  const emit = function (kind, list) {
    list.slice(0, 10).forEach(function (i, n) { add(kind, n + 1, rows[i].address, rows[i].agent, rows[i].service, age[i] === null ? '' : age[i], rows[i].office); });
  };
  emit('attn_queue', oldest(queue.filter(function (i) { return age[i] !== null && age[i] > 30; })));
  emit('attn_remove', oldest(pendRemove));
  emit('attn_old', oldest(onsite));
  // SIGNS: queue + on site only, oldest first. Columns A-G are for people; column H is the cache the portal reads
  // (H1 = counts and services, H2.. = one prepared line per sign). Do not edit column H.
  const signs = [['status', 'days', 'date', 'address', 'service', 'agent', 'office', JSON.stringify({counts: {onsite: onsite.length, queue: queue.length}, services: Array.from(svcAll).sort()})]];
  oldest(queue.concat(onsite)).forEach(function (i) {
    const d = age[i] === null ? '' : age[i];
    signs.push([status[i], d, rows[i].date, rows[i].address, rows[i].service, rows[i].agent, rows[i].office, signLine(status[i], d, rows[i].date, rows[i].address, rows[i].service, rows[i].agent, rows[i].office)]);
  });
  // REMOVALS: Removes that closed no install. Columns A-F are for people; column G is the cache the portal reads
  // (G1 = count, G2.. = "<key><TAB><JSON line>"). Do not edit column G.
  const orph = orphanRemovals(rows, status, true);
  const removals = [['date', 'realtor', 'address', 'office', 'driver date', 'closest sign', JSON.stringify({total: orph.length})]];
  orph.forEach(function (o) {
    const r = rows[o.i];
    removals.push([r.date, r.agent, r.address, r.office, r['driver date'], o.note, o.key + '\t' + JSON.stringify([r.date, r.address, r.agent, r.office, o.note])]);
  });
  return {status: status, age: age, table: T, signs: signs, removals: removals, onsiteAddrs: onsite.map(function (i) { return rows[i].address; }), kpi: {onsite: onsite.length, queue: queue.length, r7: r7, r30: r30, agents: agents.size,
    gt90: onAges.filter(function (a) { return a > 90; }).length, gt365: onAges.filter(function (a) { return a > 365; }).length, pend: pendRemove.length}};
}

// ── Map data: geocode On site addresses a few at a time (Google's Maps service in Apps Script), remember every answer in the
// optional GEO tab, and count signs per community area. The tab is only ever appended to, so a hand-fixed row is kept.
// A sign counts as "Surroundings" when Google says it is outside Winnipeg (Headingley, East St. Paul...) or outside all areas.
const geoKey_ = function (a) { return String(a || '').toLowerCase().replace(/\s+/g, ' ').trim(); };
const GEO_BOX = {s: 49.62, w: -97.55, n: 50.15, e: -96.80};

function geocodeOne_(address) {
  const vars = geoVariants(address).filter(function (v) { return !v.wide; }).slice(0, 2);
  let calls = 0;
  for (let k = 0; k < vars.length; k++) {
    const res = Maps.newGeocoder().setRegion('ca').setBounds(GEO_BOX.s, GEO_BOX.w, GEO_BOX.n, GEO_BOX.e).geocode(vars[k].q);
    calls++;
    if (res.status === 'OVER_QUERY_LIMIT') { const e = new Error('geocode quota'); e.quota = true; e.calls = calls; throw e; }
    if (res.status !== 'OK' && res.status !== 'ZERO_RESULTS') { const e = new Error('geocoder ' + res.status); e.calls = calls; throw e; }
    const r = res.results && res.results[0];
    if (!r || !r.geometry || r.geometry.location_type === 'APPROXIMATE') continue; // a whole street or district is too vague to place a sign
    const lat = r.geometry.location.lat, lng = r.geometry.location.lng;
    if (!(lat > GEO_BOX.s && lat < GEO_BOX.n && lng > GEO_BOX.w && lng < GEO_BOX.e)) continue;
    let loc = '';
    (r.address_components || []).forEach(function (c) { if (!loc && c.types && c.types.indexOf('locality') >= 0) loc = c.long_name; });
    return {ok: true, lat: lat, lng: lng, locality: loc, calls: calls};
  }
  return {ok: false, calls: calls};
}

function geoStep_(ss, onsiteAddrs) {
  const sh = ss.getSheetByName(GEO_TAB);
  if (!sh) return null; // optional: without the tab there is simply no map
  const t0 = clockMs();
  const day = Utilities.formatDate(nowFn(), TZ, 'yyyy-MM-dd');
  let vals = sh.getLastRow() ? sh.getDataRange().getValues() : [];
  if (!vals.length) { sh.getRange(1, 1, 1, GEO_HEAD.length).setValues([GEO_HEAD]); vals = [GEO_HEAD]; }
  const known = new Map();
  let callsToday = 0;
  for (let i = 1; i < vals.length; i++) {
    const r = vals[i], key = String(r[0] || '');
    if (key) known.set(key, {lat: parseFloat(r[2]), lng: parseFloat(r[3]), loc: String(r[4] || ''), status: String(r[5] || '')});
    if (String(r[7] || '').slice(0, 10) === day) callsToday += Number(r[6]) || 0;
  }
  const want = new Map();
  onsiteAddrs.forEach(function (a) { const k = geoKey_(a); if (k && !want.has(k)) want.set(k, String(a)); });
  const fresh = [];
  let stop = '';
  const pend = [];
  want.forEach(function (a, k) { if (!known.has(k)) pend.push([k, a]); });
  for (let n = 0; n < pend.length; n++) {
    if (callsToday >= GEO_DAILY_CALLS) { stop = 'daily limit'; break; }
    if (clockMs() - t0 > GEO_BUDGET_MS) break;
    const k = pend[n][0], a = pend[n][1];
    let g;
    try { g = geocodeOne_(a); }
    catch (e) { callsToday += e.calls || 0; stop = e.quota ? 'quota' : String(e.message || e); break; }
    callsToday += g.calls;
    const when = Utilities.formatDate(nowFn(), TZ, 'yyyy-MM-dd HH:mm');
    const row = g.ok ? [k, a, g.lat, g.lng, g.locality, 'ok', g.calls, when] : [k, a, '', '', '', 'none', g.calls, when];
    fresh.push(row);
    known.set(k, {lat: g.ok ? g.lat : NaN, lng: g.ok ? g.lng : NaN, loc: g.locality || '', status: row[5]});
  }
  if (fresh.length) {
    const first = sh.getLastRow() + 1;
    sh.getRange(first, 1, fresh.length, GEO_HEAD.length).setNumberFormat('@'); // addresses typed text; dates stay text
    sh.getRange(first, 1, fresh.length, GEO_HEAD.length).setValues(fresh);
  }
  const area = AREAS.map(function () { return 0; });
  let other = 0, unplaced = 0, located = 0, waiting = 0;
  onsiteAddrs.forEach(function (a) {
    const g = known.get(geoKey_(a));
    if (!g) { waiting++; return; }
    if (!isFinite(g.lat) || !isFinite(g.lng) || g.status === 'none') { unplaced++; return; }
    located++;
    const loc = g.loc.toLowerCase();
    const idx = areaOf(g.lat, g.lng);
    if ((loc && loc !== 'winnipeg') || idx < 0) other++; else area[idx]++;
  });
  return {area: area, other: other, located: located, unplaced: unplaced, pending: waiting, callsToday: callsToday, stop: stop};
}

function tab_(ss, name) {
  const sh = ss.getSheetByName(name); // never create tabs here: a new tab would become the active one and the form writes to the active tab
  if (!sh) throw new Error('Missing tab "' + name + '". Create an empty tab with that exact name and run again.');
  return sh;
}
function writeTab_(ss, name, values) {
  const sh = tab_(ss, name);
  sh.clearContents();
  if (values.length) sh.getRange(1, 1, values.length, values[0].length).setValues(values);
  return sh;
}

// SIGNS is optional: without the tab the refresh still works and the portal just shows no list.
function writeSigns_(ss, values) {
  const sh = ss.getSheetByName(SIGNS_TAB);
  if (!sh) return 0;
  sh.clearContents();
  sh.getRange(1, 3, values.length, 6).setNumberFormat('@'); // keep dates, addresses and the cache lines as typed text
  sh.getRange(1, 1, values.length, values[0].length).setValues(values);
  sh.setFrozenRows(1);
  return values.length - 1;
}

// REMOVALS is optional, like SIGNS.
function writeRemovals_(ss, values) {
  const sh = ss.getSheetByName(REMOVALS_TAB);
  if (!sh) return -1;
  sh.clearContents();
  sh.getRange(1, 1, values.length, 7).setNumberFormat('@');
  sh.getRange(1, 1, values.length, values[0].length).setValues(values);
  sh.setFrozenRows(1);
  return values.length - 1;
}

function runRefresh_() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const src = ss.getSheetByName(SRC_TAB);
  if (!src) throw new Error('Tab not found: ' + SRC_TAB);
  const values = src.getDataRange().getDisplayValues();
  const hdr = values[0].map(function (h) { return String(h || '').trim().toLowerCase(); });
  const rows = [];
  for (let i = 1; i < values.length; i++) {
    if (values[i].every(function (c) { return c === '' || c === null; })) continue;
    const o = {}; for (let j = 0; j < hdr.length; j++) o[hdr[j]] = String(values[i][j] == null ? '' : values[i][j]).trim();
    o.__i = i; rows.push(o);
  }
  const today = todayUtc_();
  const res = analyze_(rows, today);
  let geo = null;
  try { geo = geoStep_(ss, res.onsiteAddrs); } catch (e) { console.log('map step failed: ' + e); } // the map must never stop the dashboard
  if (geo) {
    const addG = function (k, key, v) { res.table.push([k, key, v, '', '', '', '']); };
    AREAS.forEach(function (a, i) { addG('area', a.id, geo.area[i]); });
    addG('area', 'other', geo.other); addG('geo', 'located', geo.located); addG('geo', 'unplaced', geo.unplaced);
    addG('geo', 'pending', geo.pending); addG('geo', 'calls_today', geo.callsToday);
  }
  // ACTIVE = queue + on site + the last RECENT_DAYS days of requests (the history stays in Infinity List)
  const act = [values[0].concat(['status', 'days'])];
  rows.forEach(function (r, i) {
    const st = res.status[i], a = res.age[i];
    if (st === 'queue' || st === 'onsite' || (a !== null && a <= RECENT_DAYS)) act.push(values[r.__i].concat([st, a === null ? '' : a]));
  });
  writeTab_(ss, ACTIVE_TAB, act);
  const nSigns = writeSigns_(ss, res.signs);
  const nRem = writeRemovals_(ss, res.removals);
  const dash = writeTab_(ss, DASH_TAB, res.table);
  dash.setFrozenRows(1);
  // SNAPSHOTS: one row per day (the run overwrites today's row), for trends
  const snap = tab_(ss, SNAP_TAB);
  const head = ['date', 'onsite', 'queue', 'requests_7d', 'requests_30d', 'agents_onsite', 'onsite_gt90', 'onsite_gt365', 'pending_removes'];
  const k = res.kpi, line = [isoDay_(today), k.onsite, k.queue, k.r7, k.r30, k.agents, k.gt90, k.gt365, k.pend];
  const last = snap.getLastRow();
  if (last === 0) snap.getRange(1, 1, 1, head.length).setValues([head]);
  snap.getRange(1, 1, Math.max(snap.getMaxRows(), 1), 1).setNumberFormat('@');
  const lastDay = last > 1 ? String(snap.getRange(last, 1).getDisplayValue()) : '';
  const row = lastDay === line[0] ? last : Math.max(last, 1) + 1;
  snap.getRange(row, 1, 1, line.length).setValues([line]);
  return {rows: rows.length, active: act.length - 1, signs: nSigns, removals: nRem, onsite: k.onsite, queue: k.queue, map: geo ? {located: geo.located, unplaced: geo.unplaced, pending: geo.pending, stop: geo.stop} : null};
}

// Entry point (run from the editor or by the trigger). It never touches 'Infinity List'.
function refreshDashboard() {
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(30000)) return;
  try { const r = runRefresh_(); console.log(JSON.stringify(r)); return r; } finally { lock.releaseLock(); }
}
// Run once to refresh every 10 minutes.
function installTrigger() {
  ScriptApp.getProjectTriggers().forEach(function (t) { if (t.getHandlerFunction() === 'wrsRefreshDashboard') ScriptApp.deleteTrigger(t); });
  ScriptApp.newTrigger('wrsRefreshDashboard').timeBased().everyMinutes(10).create();
}
