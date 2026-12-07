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
  const q = D.filter(r => r[0] === 'queue_item'); assert.equal(q[0][2], '2 B St'); assert.equal(q[0][5], 67);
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
  const mine = Object.keys(s.ctx).filter(k => !['SpreadsheetApp', 'Utilities', 'LockService', 'ScriptApp', 'console', 'Date', 'Math', 'Intl', 'JSON', 'Map', 'Set', 'Array', 'Object', 'String', 'Number', 'RegExp', 'Error', 'isNaN'].includes(k));
  assert.deepEqual(mine.sort(), ['wrsInstallTrigger', 'wrsRefreshDashboard']);
  assert.throws(() => runScript(rows, {missingTabs: ['DASHBOARD']}).run(), /Missing tab "DASHBOARD"/);
});
console.log(`\n${passed} apps script tests passed`);
