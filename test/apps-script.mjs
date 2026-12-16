import assert from 'node:assert/strict';
import {runScript} from './gas-mock.mjs';
const HDR = ['Date', 'Billed', 'Driver Date', 'X', 'Address', 'Service', 'Agent', 'Office', 'Additional', 'PS', 'SR', 'OOT', 'Rep'];
const R = (date, drv, addr, svc, agent, office) => [date, '', drv, '', addr, svc, agent, office, '', '', '', '', ''];
const rows = [HDR,
  R('Nov 20, 2026', 'NOV 22-RP', '1 A St', 'For Sale', 'Ann Lee', 'Remax'),
  R('Jan 6, 2025', 'JAN 10-RP', '2 B St', 'For Sale', 'Bob Roe', 'RLP'),
  R('Sep 1, 2026', 'SEP 3-RP', '3 C St', 'For Sale', 'Ann Lee', 'Remax'),
  R('Sep 20, 2026', 'SEP 22-RP', '3 C Street', 'Remove', 'Ann Lee', 'Remax'),
  R('Dec 1, 2026', '', '4 D St', 'Fix', 'Cy Doe', 'RLP'),
  R('Oct 1, 2026', '', '2 B St', 'Remove', 'Bob Roe', 'RLP'),
  R('Nov 1, 2026', 'HOLD', '5 E St', 'Remove', 'Ann Lee', 'Remax'),
  R('Nov 2, 2206', 'NOV 5-RP', '6 F St', 'For Sale', 'Dee Fox', 'Remax'),
  ['', '', '', '', '', '', '', '', '', '', '', '', ''],
];
let passed = 0;
const t = (name, fn) => { fn(); passed++; console.log('  ok  ' + name); };
const kv = tab => Object.fromEntries(tab.data.filter(r => r[0] === 'kpi').map(r => [r[1], r[2]]));

t('apps script: statuses, KPIs and ACTIVE match the portal rules', () => {
  const s = runScript(rows); const out = s.run();
  const k = kv(s.tabs.get('DASHBOARD'));
  assert.equal(k.onsite_total, 3); assert.equal(k.queue_total, 2); assert.equal(k.pending_removes, 1); assert.equal(k.pending_removes_gt30, 1);
  assert.equal(k.onsite_gt90, 1); assert.equal(k.onsite_gt365, 1); assert.equal(k.onsite_oldest_days, 700); assert.equal(k.agents_with_onsite, 3);
  assert.equal(k.queue_oldest_days, 67); assert.equal(k.requests_7d, 1); assert.equal(k.requests_30d, 2);
  const meta = Object.fromEntries(s.tabs.get('DASHBOARD').data.filter(r => r[0] === 'meta').map(r => [r[1], r[2]]));
  assert.equal(meta.source_rows, 8); assert.equal(meta.bad_dates, 1); assert.equal(meta.report_day, '2026-12-07');
  const act = s.tabs.get('ACTIVE').data; assert.deepEqual(act[0].slice(-2), ['status', 'days']);
  const byAddr = Object.fromEntries(act.slice(1).map(r => [r[4], r[13]]));
  assert.equal(byAddr['1 A St'], 'onsite'); assert.equal(byAddr['2 B St'] !== undefined, true); assert.equal(byAddr['5 E St'], 'ignored');
  assert.ok(!('3 C St' in byAddr)); // closed install older than 90 days is history, not in ACTIVE
  assert.equal(out.rows, 8);
});
t('apps script: buckets, weekly series, tops and queue list', () => {
  const s = runScript(rows); s.run(); const D = s.tabs.get('DASHBOARD').data;
  const bucket = Object.fromEntries(D.filter(r => r[0] === 'bucket').map(r => [r[1], r[2]]));
  assert.deepEqual(bucket, {'0-30 days': 1, '31-90 days': 0, '91-180 days': 0, '181-365 days': 0, 'Over 1 year': 1, 'No valid date': 1});
  const weekly = D.filter(r => r[0] === 'weekly'); assert.equal(weekly.length, 12); assert.equal(weekly[11][1], '2026-12-07'); assert.equal(weekly[11][2], 0); assert.equal(weekly[10][1], '2026-11-30'); assert.equal(weekly[10][2], 1); assert.equal(weekly[8][1], '2026-11-16'); assert.equal(weekly[8][2], 1);
  const ta = D.filter(r => r[0] === 'top_agent'); assert.equal(ta.length, 3);
  assert.ok(!D.some(r => r[0] === 'queue_item'));
});
t('apps script: attention lists (oldest first, 10 max) and the SIGNS tab', () => {
  const s = runScript(rows); const out = s.run(); const D = s.tabs.get('DASHBOARD').data;
  const q = D.filter(r => r[0] === 'attn_queue'); assert.equal(q.length, 1); assert.equal(q[0][2], '2 B St'); assert.equal(q[0][5], 67);
  const rm = D.filter(r => r[0] === 'attn_remove'); assert.equal(rm.length, 1); assert.equal(rm[0][4], 'Remove');
  const old = D.filter(r => r[0] === 'attn_old'); assert.deepEqual(old.map(r => r[2]), ['2 B St', '1 A St', '6 F St']); assert.equal(old[2][5], '');
  const sg = s.tabs.get('SIGNS').data; assert.deepEqual(sg[0].slice(0, 7), ['status', 'days', 'date', 'address', 'service', 'agent', 'office']);
  assert.deepEqual(JSON.parse(sg[0][7]), {counts: {onsite: 3, queue: 2}, services: ['Fix', 'For Sale', 'Remove']});
  assert.match(sg[1][7], /^onsite\t700\tfor sale\t2 b st bob roe rlp for sale\tOn site,700,"Jan 6, 2025",2 B St,For Sale,Bob Roe,RLP\t\[/);
  assert.equal(sg.length, 6); assert.equal(out.signs, 5);
  assert.deepEqual(sg.slice(1).map(r => r[3]), ['2 B St', '2 B St', '1 A St', '4 D St', '6 F St']);
  assert.equal(sg[1][0], 'onsite'); assert.equal(sg[1][1], 700); assert.equal(sg[2][0], 'queue'); assert.equal(sg[5][1], '');
  assert.ok(s.tabs.get('SIGNS').numberFormats > 0);
});
t('apps script: the SIGNS tab is optional (refresh works without it); top lists stop at 10', () => {
  const s = runScript(rows, {missingTabs: ['SIGNS']}); const out = s.run(); assert.equal(out.signs, 0); assert.equal(out.onsite, 3);
  const many = [HDR]; for (let i = 0; i < 25; i++) many.push(R('Nov 20, 2026', 'NOV 22-RP', i + ' X St', 'For Sale', 'Agent ' + i, 'Office ' + i));
  const s2 = runScript(many); s2.run(); const D = s2.tabs.get('DASHBOARD').data;
  assert.equal(D.filter(r => r[0] === 'top_agent').length, 10); assert.equal(D.filter(r => r[0] === 'top_office').length, 10); assert.equal(D.filter(r => r[0] === 'attn_old').length, 10);
});
t('apps script: SNAPSHOTS gets one row per day (a second run the same day overwrites it)', () => {
  const s = runScript(rows); s.run(); s.run();
  const snap = s.tabs.get('SNAPSHOTS').data; assert.equal(snap.length, 2); assert.equal(snap[1][0], '2026-12-07'); assert.equal(snap[1][1], 3);
  const s2 = runScript(rows, {existingTabs: {SNAPSHOTS: [['date', 'onsite'], ['2026-12-06', 10]]}}); s2.run();
  assert.equal(s2.tabs.get('SNAPSHOTS').data.length, 3);
});
t('apps script: never writes to Infinity List; trigger is installed once, every 10 minutes', () => {
  const s = runScript(rows); const before = JSON.stringify(s.tabs.get('Infinity List').data); s.run();
  assert.equal(JSON.stringify(s.tabs.get('Infinity List').data), before);
  s.install(); s.install(); assert.equal(s.triggers.length, 1); assert.equal(s.triggers[0].n, 10);
});
t('apps script: only wrsRefreshDashboard and wrsInstallTrigger are global (cannot clash with the form code); missing tab gives a clear error', () => {
  const s = runScript(rows);
  const mine = Object.keys(s.ctx).filter(k => !['SpreadsheetApp', 'Maps', '__clock', 'Utilities', 'LockService', 'ScriptApp', 'console', 'Date', 'Math', 'Intl', 'JSON', 'Map', 'Set', 'Array', 'Object', 'String', 'Number', 'RegExp', 'Error', 'isNaN'].includes(k));
  assert.deepEqual(mine.sort(), ['wrsInstallTrigger', 'wrsRefreshDashboard']);
  assert.throws(() => runScript(rows, {missingTabs: ['DASHBOARD']}).run(), /Missing tab "DASHBOARD"/);
});
t('apps script: age of on-site signs by service (five buckets + median) for the "Signs on site by service" card', () => {
  const s = runScript(rows); s.run();
  const d = s.tabs.get('DASHBOARD').data;
  const row = d.filter(r => r[0] === 'onsite_age_service').find(r => r[1] === 'For Sale');
  assert.ok(row); assert.equal([row[2], row[3], row[4], row[5], row[6]].reduce((a, b) => a + Number(b), 0), 2); // 3 on-site For Sale signs, one has an impossible date (2206) and is left out of the ages
  assert.equal(Number(row[6]) >= 1, true);                                                                   // the Jan 2025 sign is over a year old
  const med = d.find(r => r[0] === 'onsite_service_med' && r[1] === 'For Sale'); assert.ok(med && Number(med[2]) > 0);
});
// ── map: geocoding into GEO and counting signs per community area ──
const GH = ['key', 'address', 'lat', 'lng', 'locality', 'status', 'calls', 'when'];
const geoRows = [HDR,
  R('Nov 1, 2026', 'NOV 3-RP', '1 Main St', 'For Sale', 'A', 'X'),
  R('Nov 2, 2026', 'NOV 3-RP', '2 Oaks Ave', 'For Sale', 'B', 'X'),
  R('Nov 3, 2026', 'NOV 3-RP', '3 Paul Rd', 'For Sale', 'C', 'X'),
  R('Nov 4, 2026', 'NOV 3-RP', '4 Nowhere St', 'For Sale', 'D', 'X'),
  R('Nov 5, 2026', 'NOV 3-RP', '5 Vague St', 'For Sale', 'E', 'X'),
  R('Nov 6, 2026', 'NOV 3-RP', '3 Paul Rd', 'For Rent', 'C', 'X'),
];
const ok = (lat, lng, loc, type = 'ROOFTOP') => ({status: 'OK', results: [{geometry: {location: {lat, lng}, location_type: type}, address_components: [{long_name: loc, types: ['locality']}]}]});
const fakeMaps = q => {
  if (q.startsWith('1 ')) return ok(49.8955, -97.1385, 'Winnipeg');          // Downtown
  if (q.startsWith('2 ')) return ok(50.0096, -97.1142, 'Winnipeg');          // Seven Oaks
  if (q.startsWith('3 ')) return ok(49.99, -97.03, 'East St. Paul');         // inside River East's outline but a different town
  if (q.startsWith('5 ')) return ok(49.9, -97.1, 'Winnipeg', 'APPROXIMATE'); // only "somewhere in the city"
  return {status: 'ZERO_RESULTS', results: []};
};
const areaOfDash = s => Object.fromEntries(s.tabs.get('DASHBOARD').data.filter(r => r[0] === 'area' || r[0] === 'geo').map(r => [r[1], r[2]]));

t('map: addresses are geocoded once, saved in GEO, and signs are counted per area (other towns and vague matches are not forced into an area)', () => {
  const s = runScript(geoRows, {maps: fakeMaps}); const out = s.run();
  const g = s.tabs.get('GEO').data;
  assert.deepEqual(g[0], GH); assert.equal(g.length, 1 + 5);                 // 5 unique addresses
  assert.equal(g.find(r => r[0] === '3 paul rd')[4], 'East St. Paul'); assert.equal(g.find(r => r[0] === '4 nowhere st')[5], 'none'); assert.equal(g.find(r => r[0] === '5 vague st')[5], 'none');
  const a = areaOfDash(s);
  assert.equal(a.W11, 1); assert.equal(a.W08, 1); assert.equal(a.other, 2);   // both "3 Paul Rd" signs count as surroundings
  assert.equal(a.located, 4); assert.equal(a.unplaced, 2); assert.equal(a.pending, 0);
  assert.equal(out.map.unplaced, 2);
  const before = s.calls.length; s.run();
  assert.equal(s.calls.length, before);                                      // nothing is asked twice, not even the failures
  assert.equal(s.tabs.get('GEO').data.length, 6);
});
t('map: a row fixed by hand in GEO is used as it is (no Google call)', () => {
  const s = runScript(geoRows, {maps: fakeMaps, existingTabs: {GEO: [GH, ['4 nowhere st', '4 Nowhere St', 49.8955, -97.1385, 'Winnipeg', 'ok', 0, '2026-12-01 10:00']]}});
  s.run();
  assert.ok(!s.calls.some(q => q.startsWith('4 '))); assert.equal(areaOfDash(s).W11, 2);
});
t('map: the daily call limit and the time budget stop the batch, the rest waits; the dashboard is still written', () => {
  const s = runScript(geoRows, {maps: fakeMaps, dailyCalls: 2}); const out = s.run();
  assert.equal(s.tabs.get('GEO').data.length, 1 + 2); assert.equal(areaOfDash(s).pending, 4); assert.equal(out.map.stop, 'daily limit'); // 4 signs still wait
  assert.equal(s.tabs.get('DASHBOARD').data.filter(r => r[0] === 'kpi').length > 5, true);
  let c = 0; const slow = runScript(geoRows, {maps: fakeMaps, clock: () => (c += 60000)}); slow.run();
  assert.equal(slow.tabs.get('GEO').data.length, 1 + 1);                     // 100 s budget, the clock jumps 60 s per look: one address fits
});
t('map: quota error or missing Maps permission never breaks the refresh and stores nothing for the failed address', () => {
  const q = runScript(geoRows, {maps: () => ({status: 'OVER_QUERY_LIMIT'})}); const o = q.run();
  assert.equal(q.tabs.get('GEO').data.length, 1); assert.equal(o.map.stop, 'quota'); assert.equal(areaOfDash(q).pending, 6);
  const n = runScript(geoRows); const o2 = n.run();                           // Maps throws "Authorization is required"
  assert.match(o2.map.stop, /Authorization/); assert.equal(n.tabs.get('DASHBOARD').data.filter(r => r[0] === 'kpi').length > 5, true);
});
t('map: without a GEO tab nothing about the map is written and the refresh still works', () => {
  const s = runScript(geoRows, {maps: fakeMaps, missingTabs: ['GEO']}); const out = s.run();
  assert.equal(out.map, null); assert.ok(!s.tabs.get('DASHBOARD').data.some(r => r[0] === 'area'));
});

t('apps script: a Remove closes the install even when the address is typed differently (unit prefix, suffix, spelling)', () => {
  const data = [HDR,
    R('Nov 26, 2025', 'NOV 27-HG', '2-393 Wellington', 'For Sale', 'Addison Herosian', 'REAL'),
    R('Apr 16, 2026', 'APR 17-RP', '2-393 Wellington Cres', 'Remove', 'Addison Herosian', 'REAL'),
    R('Mar 7, 2026', 'MAR 8-RP', '465 Prichard Ave', 'For Sale', 'Lila Adhikari', 'RLP'),
    R('Mar 26, 2026', 'MAR 27-RP', '465 Pritchard', 'Remove', 'Lila Adhikari', 'RLP'),
    R('Mar 7, 2026', 'MAR 8-RP', '3-393 Wellington', 'For Sale', 'Addison Herosian', 'REAL'),
    R('Mar 10, 2026', 'MAR 11-RP', '9 Other St', 'For Sale', 'Cy Doe', 'RLP'),
  ];
  const s = runScript(data); s.run();
  const k = kv(s.tabs.get('DASHBOARD'));
  assert.equal(k.onsite_total, 2); // 3-393 Wellington (other unit) and 9 Other St are still up
});

t('apps script: REMOVALS lists Removes that closed nothing, with the closest sign; the tab is optional', () => {
  const data = [HDR,
    R('Jan 5, 2026', 'JAN 6-RP', '10 Oak St', 'For Sale', 'Ann Lee', 'Remax'),
    R('Feb 1, 2026', 'FEB 2-RP', '10 Oak Street', 'Remove', 'Ann Lee', 'Remax'),            // closes it
    R('Oct 1, 2026', 'OCT 2-RP', '12 Oak St', 'Remove', 'Ann Lee', 'Remax'),               // nothing at 12
    R('Jan 9, 2026', 'JAN 10-RP', '20 Elm St', 'For Sale', 'Bob Roe', 'RLP'),
    R('Mar 1, 2026', 'MAR 2-RP', '20 Elm St', 'Remove', 'Rob Lee', 'RLP'),                 // other realtor
    R('Jan 9, 2026', 'JAN 10-RP', '30 Pine St', 'For Rent', 'Cy Doe', 'RLP'),
    R('Mar 5, 2026', 'MAR 6-RP', '30 Maple Rd', 'Remove', 'Cy Doe', 'RLP'),                // other street
    R('Dec 1, 2026', 'DEC 2-RP', '40 Fir St', 'For Sale', 'Dee Fox', 'Remax'),
    R('Nov 1, 2026', 'NOV 2-RP', '40 Fir St', 'Remove', 'Dee Fox', 'Remax'),               // before the install
    R('Nov 5, 2026', '', '50 Late St', 'Remove', 'Dee Fox', 'Remax'),                      // still in the queue: not a removal yet
    R('Nov 6, 2026', 'HOLD', '60 Hold St', 'Remove', 'Dee Fox', 'Remax'),
  ];
  const s = runScript(data); const out = s.run(); const T = s.tabs.get('REMOVALS').data;
  assert.deepEqual(T[0].slice(0, 6), ['date', 'realtor', 'address', 'office', 'driver date', 'closest sign']); assert.equal(JSON.parse(T[0][6]).total, 3); assert.equal(out.removals, 3);   // 12 Oak St has no similar sign: nothing to fix, so it is not listed
  assert.deepEqual(T.slice(1).map(r => r[2]), ['40 Fir St', '30 Maple Rd', '20 Elm St']);   // newest Remove first
  const note = a => T.find(r => r[2] === a)[5];
  assert.match(note('20 Elm St'), /^Same address, different realtor: 20 Elm St · For Sale · Jan 9, 2026 · Bob Roe$/);
  assert.match(note('30 Maple Rd'), /^Same number, different street: 30 Pine St/);
  assert.match(note('40 Fir St'), /^Remove is dated before the install/);
  const line = T[2][6]; assert.match(line, /^[0-9a-f]{16}\t\["Mar 5, 2026","30 Maple Rd","Cy Doe","RLP","Same number, different street: 30 Pine St[^"]*"\]$/);
  assert.equal(new Set(T.slice(1).map(r => r[6].split('\t')[0])).size, 3);                   // distinct keys
  const s2 = runScript(data, {missingTabs: ['REMOVALS']}); assert.equal(s2.run().removals, -1);
});

console.log(`\n${passed} apps script tests passed`);
