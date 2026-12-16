// Runs apps-script/Code.gs in a sandbox with a tiny fake of the Google Apps Script services.
import fs from 'node:fs';
import vm from 'node:vm';
export function runScript(values, {fixedNow = '2026-12-07T18:00:00Z', existingTabs = {}, missingTabs = [], maps = null, clock = null, dailyCalls = null} = {}) {
  let code = fs.readFileSync(new URL('../apps-script/Code.gs', import.meta.url), 'utf8');
  code = code.replace(/const nowFn = .*\n/, `const nowFn = function () { return new Date('${fixedNow}'); };\n`);
  code = code.replace(/const clockMs = .*\n/, 'const clockMs = function () { return __clock(); };\n');
  if (dailyCalls !== null) code = code.replace(/GEO_DAILY_CALLS = \d+/, 'GEO_DAILY_CALLS = ' + dailyCalls);
  const tabs = new Map();
  const mkSheet = (name, data) => {
    const s = {name, data: data || [], numberFormats: 0, frozen: 0,
      getDataRange: () => ({getDisplayValues: () => s.data.map(r => r.map(c => String(c ?? ''))), getValues: () => s.data.map(r => r.slice())}),
      clearContents: () => { s.data = []; },
      getLastRow: () => s.data.length, getMaxRows: () => Math.max(s.data.length, 1000),
      setFrozenRows: n => { s.frozen = n; },
      getRange: (r, c, nr = 1, nc = 1) => ({
        setValues: vals => { for (let i = 0; i < nr; i++) { s.data[r - 1 + i] = s.data[r - 1 + i] || []; for (let j = 0; j < nc; j++) s.data[r - 1 + i][c - 1 + j] = vals[i][j]; } },
        getDisplayValue: () => String((s.data[r - 1] || [])[c - 1] ?? ''),
        setNumberFormat: () => { s.numberFormats++; },
      }),
    };
    tabs.set(name, s); return s;
  };
  mkSheet('Infinity List', values);
  for (const n of ['ACTIVE', 'DASHBOARD', 'SNAPSHOTS', 'SIGNS', 'REMOVALS', 'GEO']) mkSheet(n, existingTabs[n] || []);
  for (const n of missingTabs) tabs.delete(n);
  const ss = {getSheetByName: n => tabs.get(n) || null, insertSheet: () => { throw new Error('the script must not create tabs'); }};
  const fmt = (d, tz, f) => {
    const p = Object.fromEntries(new Intl.DateTimeFormat('en-CA', {timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23'}).formatToParts(d).map(x => [x.type, x.value]));
    if (f === 'yyyy-MM-dd HH:mm') return `${p.year}-${p.month}-${p.day} ${p.hour}:${p.minute}`;
    return f.startsWith('yyyy-MM-dd\'T') ? `${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}:${p.second}` : `${p.year}-${p.month}-${p.day}`;
  };
  const triggers = [];
  const calls = [];
  const MapsMock = {newGeocoder: () => { const g = {setRegion: () => g, setBounds: () => g, geocode: q => { calls.push(q); if (!maps) throw new Error('Authorization is required to perform that action.'); return maps(q); }}; return g; }};
  let t = 0;
  const ctx = vm.createContext({
    Maps: MapsMock, __clock: clock || (() => (t += 10)),
    SpreadsheetApp: {getActiveSpreadsheet: () => ss}, Utilities: {formatDate: fmt},
    LockService: {getScriptLock: () => ({tryLock: () => true, releaseLock() {}})},
    ScriptApp: {getProjectTriggers: () => triggers, deleteTrigger: t => { triggers.splice(triggers.indexOf(t), 1); },
      newTrigger: fn => ({timeBased: () => ({everyMinutes: n => ({create: () => { triggers.push({fn, n, getHandlerFunction: () => fn}); }})})})},
    console: {log() {}}, Date, Math, Intl, JSON, Map, Set, Array, Object, String, Number, RegExp, Error, isNaN,
  });
  vm.runInContext(code, ctx);
  return {tabs, triggers, ctx, calls, run: () => vm.runInContext('wrsRefreshDashboard()', ctx), install: () => vm.runInContext('wrsInstallTrigger()', ctx)};
}
