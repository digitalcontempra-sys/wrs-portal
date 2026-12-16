import assert from 'node:assert/strict';
import fs from 'node:fs';
import {createRequire} from 'node:module';
import worker from '../worker.js';
import {signLine} from '../src/shared/signline.js';
import {addrParts, buildRemoveIndex, getStatus, sameStreet} from '../src/shared/status.js';

// ---- test fixtures --------------------------------------------------------
const kp = await crypto.subtle.generateKey(
  {name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256'},
  true, ['sign', 'verify']);
const pkcs8 = new Uint8Array(await crypto.subtle.exportKey('pkcs8', kp.privateKey));
const KEY_B64 = btoa(String.fromCharCode(...pkcs8));
const SECRET = 'test-secret-0123456789-abcdef';

const HDR = ['date', 'b', 'driver date', 'd', 'address', 'service', 'agent', 'office', 'additional', 'j', 'k', 'l', 'source', 'billing', 'files'];
const mkRow = (agent, address, service, driver, additional) =>
  ['Dec 1 2026', '', driver, '', address, service, agent, 'Main', additional, '', '', '', ''];

function makeKV() {
  const m = new Map();
  return {
    get: async k => (m.has(k) ? m.get(k) : null),
    put: async (k, v) => { m.set(k, v); },
    delete: async k => { m.delete(k); },
    _m: m,
  };
}

function setup({users, rows, sheetError = false}) {
  const calls = {appends: [], puts: []}; globalThis.__appends = calls.appends;
  globalThis.fetch = async (url, opts = {}) => {
    url = String(url);
    const json = o => new Response(JSON.stringify(o), {headers: {'Content-Type': 'application/json'}});
    if (url.includes('oauth2.googleapis.com')) return json({access_token: 'tok'});
    if (sheetError) return json({error: {message: 'SECRET INTERNAL DETAIL'}});
    if (url.includes(':append')) { calls.appends.push(JSON.parse(opts.body).values[0]); return json({ok: true}); }
    if (opts.method === 'PUT') { calls.puts.push(JSON.parse(opts.body).values[0]); return json({ok: true}); }
    if (url.includes('values:batchGet')) { calls.dash = (calls.dash || 0) + 1; if (globalThis.__dashFail) return json({error: {message: 'boom'}}); return json({valueRanges: [{values: globalThis.__dash || []}, {values: globalThis.__snap || []}]}); }
    if (url.includes('/values/SIGNS')) { calls.signs = (calls.signs || 0) + 1; if (globalThis.__signsFail) return json({error: {message: 'no tab'}}); return json({values: globalThis.__signs || []}); }
    if (url.includes('/values/REMOVALS')) { if (globalThis.__remFail) return json({error: {message: 'no tab'}}); return json({values: globalThis.__rem || []}); }
    if (url.includes('/values/USERS')) return json({values: [['username', 'password', 'agent_match', 'office'], ...users]});
    if (url.includes('/values/Infinity')) return json({values: [HDR, ...rows]});
    return json({});
  };
  return {kv: makeKV(), calls};
}

const ctx = {waitUntil: p => p};
const call = (env, path, {method = 'GET', cookie, form, data, ip = '1.1.1.1', origin} = {}) => {
  const headers = {'CF-Connecting-IP': ip};
  if (method === 'POST') headers.Origin = origin ?? 'https://wrs.test';
  if (cookie) headers.Cookie = cookie;
  const init = {method, headers};
  if (form) { init.body = new URLSearchParams(form); }
  if (data) { init.body = data; }
  return worker.fetch(new Request('https://wrs.test' + path, init), env, ctx);
};
const envOf = kv => ({GOOGLE_PRIVATE_KEY: KEY_B64, SESSION_SECRET: SECRET, WRS_CACHE: kv});
const cookieFrom = res => (res.headers.get('Set-Cookie') || '').split(';')[0];

const USERS = [
  ['Alice', 'pw1234', 'alice smith', 'Winnipeg'],
  ['Eve', 'pw5678', '', 'Brandon'],
  ['Pwless', '', 'bob jones', 'X'],
  ['Xss', 'pw9999', 'alice smith', '"><script>alert(1)</script>'],
];
const ROWS = [
  mkRow('Alice Smith', '<img src=x onerror=alert(1)>', 'For Sale', 'DEC 1-HG', '</script><script>alert(7)</script>'),
  mkRow('Bob Jones', '999 Secret Ave', 'For Sale', '', 'bob private note'),
];

let passed = 0;
const t = async (name, fn) => { await fn(); passed++; console.log('  ok  ' + name); };

// ---- tests ----------------------------------------------------------------
await t('missing SESSION_SECRET -> 500 and no data', async () => {
  const {kv} = setup({users: USERS, rows: ROWS});
  const r = await call({GOOGLE_PRIVATE_KEY: KEY_B64, WRS_CACHE: kv}, '/');
  assert.equal(r.status, 500);
  assert.match(await r.text(), /SESSION_SECRET/);
});

await t('no cookie -> login page', async () => {
  const {kv} = setup({users: USERS, rows: ROWS});
  const r = await call(envOf(kv), '/');
  assert.match(await r.text(), /Sign in/);
});

await t('FORGED legacy cookie (unsigned base64, empty agent_match) is rejected', async () => {
  const {kv} = setup({users: USERS, rows: ROWS});
  const forged = 'wrs_session=' + encodeURIComponent(btoa(JSON.stringify({username: 'Alice', agent_match: '', office: 'x'})));
  const body = await (await call(envOf(kv), '/', {cookie: forged})).text();
  assert.match(body, /Sign in/);
  assert.doesNotMatch(body, /999 Secret Ave/);
});

await t('wrong password -> no cookie', async () => {
  const {kv} = setup({users: USERS, rows: ROWS});
  const r = await call(envOf(kv), '/login', {method: 'POST', form: {username: 'Alice', password: 'nope'}});
  assert.equal(r.headers.get('Set-Cookie'), null);
  assert.match(await r.text(), /Incorrect/);
});

await t('empty password cannot log into an account with empty password', async () => {
  const {kv} = setup({users: USERS, rows: ROWS});
  const r = await call(envOf(kv), '/login', {method: 'POST', form: {username: 'Pwless', password: ''}});
  assert.equal(r.headers.get('Set-Cookie'), null);
});

let aliceCookie;
await t('valid login -> signed cookie with HttpOnly + Secure + SameSite', async () => {
  const {kv} = setup({users: USERS, rows: ROWS});
  const r = await call(envOf(kv), '/login', {method: 'POST', form: {username: 'alice', password: 'pw1234'}});
  assert.equal(r.status, 302);
  const sc = r.headers.get('Set-Cookie');
  assert.match(sc, /HttpOnly/); assert.match(sc, /Secure/); assert.match(sc, /SameSite=Lax/);
  aliceCookie = cookieFrom(r);
  assert.match(aliceCookie, /^wrs_session=[\w-]+\.[\w-]+$/);
});

await t('Alice sees only her rows; hostile data is escaped; security headers present', async () => {
  const {kv} = setup({users: USERS, rows: ROWS});
  const r = await call(envOf(kv), '/', {cookie: aliceCookie});
  const body = await r.text();
  assert.equal(r.status, 200);
  assert.doesNotMatch(body, /999 Secret Ave/);
  assert.doesNotMatch(body, /bob private note/);
  assert.match(body, /For Sale/);
  assert.doesNotMatch(body, /<\/script><script>alert\(7\)/);   // no script break-out
  assert.match(body, /\\u003c\/script\\u003e/);                // escaped in embedded JSON
  assert.match(r.headers.get('Content-Security-Policy'), /frame-ancestors 'none'/);
  assert.equal(r.headers.get('X-Frame-Options'), 'DENY');
  assert.equal(r.headers.get('Cache-Control'), 'no-store');
});

await t('client-side renderer escapes sheet values (real browser)', async () => {
  let chromium; try { ({chromium} = createRequire(import.meta.url)('playwright')); } catch (e) { console.log('      (skipped: playwright not installed)'); return; }
  const {kv} = setup({users: USERS, rows: ROWS});
  const body = await (await call(envOf(kv), '/', {cookie: aliceCookie})).text();
  const br = await chromium.launch(); const pg = await br.newPage();
  let dialogs = 0; pg.on('dialog', d => { dialogs++; d.dismiss(); });
  await pg.setContent(body);
  const html = await pg.$eval('#cards', e => e.innerHTML);
  await br.close();
  assert.equal(dialogs, 0);
  assert.doesNotMatch(html, /<img src=x/);
  assert.match(html, /&lt;img src=x onerror=alert\(1\)&gt;/);
});

await t('tampered signature / payload rejected', async () => {
  const {kv} = setup({users: USERS, rows: ROWS});
  const [name, val] = aliceCookie.split('=');
  const [payload, sig] = val.split('.');
  const bad1 = `${name}=${payload}.${sig.slice(0, -2)}AA`;
  const evePayload = btoa(JSON.stringify({u: 'Eve', exp: 9999999999})).replace(/=/g, '');
  const bad2 = `${name}=${evePayload}.${sig}`;
  for (const c of [bad1, bad2]) {
    assert.match(await (await call(envOf(kv), '/', {cookie: c})).text(), /Sign in/);
  }
});

await t('expired signed cookie rejected', async () => {
  const {kv} = setup({users: USERS, rows: ROWS});
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey('raw', enc.encode(SECRET), {name: 'HMAC', hash: 'SHA-256'}, false, ['sign']);
  const b64u = u8 => btoa(String.fromCharCode(...u8)).replace(/=/g, '').replace(/\+/g, '-').replace(/\//g, '_');
  const payload = b64u(enc.encode(JSON.stringify({u: 'Alice', exp: 1000})));
  const sig = b64u(new Uint8Array(await crypto.subtle.sign('HMAC', key, enc.encode(payload))));
  assert.match(await (await call(envOf(kv), '/', {cookie: `wrs_session=${payload}.${sig}`})).text(), /Sign in/);
});

await t('user with EMPTY agent_match sees nothing (not everything)', async () => {
  const {kv} = setup({users: USERS, rows: ROWS});
  const login = await call(envOf(kv), '/login', {method: 'POST', form: {username: 'Eve', password: 'pw5678'}});
  const body = await (await call(envOf(kv), '/', {cookie: cookieFrom(login)})).text();
  assert.doesNotMatch(body, /999 Secret Ave/);
  assert.match(body, /window\._data=\[\];/);   // empty dataset embedded in the page
});

await t('/debug no longer exists', async () => {
  const {kv} = setup({users: USERS, rows: ROWS});
  const r = await call(envOf(kv), '/debug', {cookie: aliceCookie});
  assert.equal(r.status, 404);
});

await t('office with HTML is escaped on the profile page and top bar', async () => {
  const {kv} = setup({users: USERS, rows: ROWS});
  const login = await call(envOf(kv), '/login', {method: 'POST', form: {username: 'Xss', password: 'pw9999'}});
  for (const p of ['/profile', '/request', '/']) {
    const body = await (await call(envOf(kv), p, {cookie: cookieFrom(login)})).text();
    assert.doesNotMatch(body, /"><script>alert\(1\)<\/script>/);
    assert.match(body, /&quot;&gt;&lt;script&gt;/);
  }
});

await t('submit: formulas neutralised, invalid service rejected, long text truncated', async () => {
  const {kv, calls} = setup({users: USERS, rows: ROWS});
  const e = envOf(kv);
  await call(e, '/submit', {method: 'POST', cookie: aliceCookie, form: {service: 'Hack', address: '1 Main'}});
  assert.equal(calls.appends.length, 0);
  await call(e, '/submit', {method: 'POST', cookie: aliceCookie, form: {service: 'Add', address: '=HYPERLINK("http://evil","x")', instructions: '+cmd|calc' + 'x'.repeat(2000)}});
  assert.equal(calls.appends.length, 1);
  const row = calls.appends[0];
  assert.ok(row[4].startsWith("'="));
  assert.ok(row[8].startsWith("'+"));
  assert.ok(row[8].length <= 1002);
  assert.equal(row[6], 'Alice');
});

await t('profile: wrong current password blocked; formula-like new password stored as text', async () => {
  const {kv, calls} = setup({users: USERS, rows: ROWS});
  const e = envOf(kv);
  const bad = await call(e, '/profile', {method: 'POST', cookie: aliceCookie, form: {current_password: 'x', new_password: 'abcd', confirm_password: 'abcd', office: 'Z'}});
  assert.match(bad.headers.get('Location'), /error=current/);
  assert.equal(calls.puts.length, 0);
  const ok = await call(e, '/profile', {method: 'POST', cookie: aliceCookie, form: {current_password: 'pw1234', new_password: '=abc1', confirm_password: '=abc1', office: 'Z'}});
  assert.match(ok.headers.get('Location'), /success=1/);
  assert.equal(ok.headers.get('Set-Cookie'), null);   // cookie never rewritten from user input
  assert.deepEqual(calls.puts[0], ['Alice', "'=abc1", 'alice smith', 'Z']);
});

await t('login throttling: 10 bad attempts then even the right password gets 429', async () => {
  const {kv} = setup({users: USERS, rows: ROWS});
  const e = envOf(kv);
  for (let i = 0; i < 10; i++) await call(e, '/login', {method: 'POST', ip: '9.9.9.9', form: {username: 'Alice', password: 'bad' + i}});
  const r = await call(e, '/login', {method: 'POST', ip: '9.9.9.9', form: {username: 'Alice', password: 'pw1234'}});
  assert.equal(r.status, 429);
  const other = await call(e, '/login', {method: 'POST', ip: '8.8.8.8', form: {username: 'Alice', password: 'pw1234'}});
  assert.equal(other.status, 302);   // a different IP is unaffected
});

await t('Google/Sheets errors are not leaked to the browser', async () => {
  const {kv} = setup({users: USERS, rows: ROWS, sheetError: true});
  const origErr = console.error; console.error = () => {};
  const r = await call(envOf(kv), '/', {cookie: aliceCookie});
  console.error = origErr;
  assert.equal(r.status, 500);
  assert.doesNotMatch(await r.text(), /SECRET INTERNAL DETAIL|Sheet error/);
});

await t('/geo: no cookie -> 401; bad token -> every address skipped, no outside lookups', async () => {
  const {kv} = setup({users: USERS, rows: ROWS});
  const e = envOf(kv);
  const post = (cookie, b) => worker.fetch(new Request('https://wrs.test/geo', {method: 'POST', headers: cookie ? {Cookie: cookie, 'Content-Type': 'application/json'} : {}, body: JSON.stringify(b)}), e, ctx);
  assert.equal((await post(null, {addresses: ['1 Main']})).status, 401);
  let outside = 0; const f = globalThis.fetch; globalThis.fetch = async (u, o) => { if (String(u).includes('nominatim')) outside++; return f(u, o); };
  const r = await (await post(aliceCookie, {addresses: ['1 Main'], all: ['1 Main'], tok: 'forged'})).json();
  assert.equal(r[0].status, 'skip'); assert.equal(outside, 0);
});

await t('geocoder: expands abbreviations and retries variants (22 oakmont cres)', async () => {
  const rows = [mkRow('Alice Smith', '22 oakmont cres', 'For Sale', 'SEP 18-RP', '')];
  const {kv} = setup({users: USERS, rows});
  const e = envOf(kv);
  const f = globalThis.fetch; const qs = [];
  globalThis.fetch = async (u, o) => { u = String(u); if (u.includes('nominatim')) { const q = decodeURIComponent(u.split('q=')[1]); qs.push(q); return new Response(JSON.stringify(q.includes('Crescent') ? [{lat:'49.9',lon:'-97.1',place_rank:30}] : []), {headers:{'Content-Type':'application/json'}}); } return f(u, o); };
  const page = await (await call(e, '/onsite', {cookie: aliceCookie})).text();
  const tok = page.match(/var TOK="([^"]+)"/)[1];
  const r = await (await worker.fetch(new Request('https://wrs.test/geo', {method:'POST', headers:{Cookie: aliceCookie,'Content-Type':'application/json'}, body: JSON.stringify({addresses:['22 oakmont cres'], all:['22 oakmont cres'], tok})}), e, ctx)).json();
  assert.equal(r[0].status, 'ok'); assert.ok(qs[0].startsWith('22 oakmont Crescent'));
});

await t('geocoder: falls back to all of Manitoba, but only trusts an exact house number there', async () => {
  const mk = (addr) => setup({users: USERS, rows: [mkRow('Alice Smith', addr, 'For Sale', 'SEP 18-RP', '')]});
  const run = async (addr, wideHit) => {
    const {kv} = mk(addr); const e = envOf(kv);
    const f = globalThis.fetch; const qs = [];
    globalThis.fetch = async (u, o) => { u = String(u); if (u.includes('nominatim')) { const q = decodeURIComponent(u.split('q=')[1]); qs.push(q); const wide = !q.includes('Winnipeg'); return new Response(JSON.stringify(wide ? [wideHit] : []), {headers:{'Content-Type':'application/json'}}); } return f(u, o); };
    const page = await (await call(e, '/onsite', {cookie: aliceCookie})).text();
    const tok = page.match(/var TOK="([^"]+)"/)[1];
    const r = await (await worker.fetch(new Request('https://wrs.test/geo', {method:'POST', headers:{Cookie: aliceCookie,'Content-Type':'application/json'}, body: JSON.stringify({addresses:[addr], all:[addr], tok})}), e, ctx)).json();
    globalThis.fetch = f; return {r: r[0], qs};
  };
  const ok = await run('22 Oakmont Crescent', {lat:'49.8',lon:'-97.4',place_rank:30,address:{house_number:'22'}});
  assert.equal(ok.r.status, 'ok'); assert.ok(ok.qs.some(q => q === '22 Oakmont Crescent, Manitoba, Canada'));
  const vague = await run('22 Oakmont Crescent', {lat:'49.8',lon:'-97.4',place_rank:26,address:{road:'Oakmont Crescent'}});
  assert.equal(vague.r.status, 'none');
});

await t('status rules: keyword Remove closes install; Hold/Cancel hidden and never close; Remove must be later', async () => {
  const R = (date, drv, addr, svc, agent) => [date, '', drv, '', addr, svc, agent, 'Main', '', '', '', '', ''];
  const rows = [
    R('Oct 1 2026', 'OCT 3-RP', '5242 Henderson Hwy', 'For Sale', 'Alice Smith / Kuzmates'),
    R('Nov 1 2026', 'NOV 2-RP', '5242 Henderson', 'Remove', 'Alice Smith'),                 // keyword match -> closes
    R('Oct 5 2026', 'OCT 6-RP', '10 Oak Street', 'For Sale', 'Alice Smith'),
    R('Oct 20 2026', 'OCT 30-Hold', '10 Oak St', 'Remove', 'Alice Smith'),                  // on hold -> does NOT close, hidden
    R('Oct 7 2026', 'OCT 30-Cancel', '77 Gone Road', 'Fix', 'Alice Smith'),                 // cancelled -> hidden
    R('Nov 10 2026', 'NOV 12-RP', '9 Relist Bay', 'Remove', 'Alice Smith'),                  // older Remove
    R('Dec 1 2026', 'DEC 2-RP', '9 Relist Bay', 'For Sale', 'Alice Smith'),                  // relisted later -> still on site
    R('Nov 5 2026', 'NOV 6-RP', '3 Pending Court', 'For Sale', 'Alice Smith'),
    R('Nov 30 2026', '', '3 Pending Court', 'Remove', 'Alice Smith'),                      // Remove still in queue -> sign stays On Site
  ];
  const {kv} = setup({users: USERS, rows});
  const e = envOf(kv);
  const grab = async p => JSON.parse((await (await call(e, p, {cookie: aliceCookie})).text()).match(/window\._data=(\[[\s\S]*?\]);/)[1].replace(/\\u003c/g, '<'));
  const active = (await grab('/')).filter(r => r._status === 'onsite').map(r => r.address).sort();
  assert.deepEqual(active, ['10 Oak Street', '3 Pending Court', '9 Relist Bay']);
  const hist = (await grab('/history')).map(r => r.address);
  assert.ok(hist.includes('5242 Henderson Hwy'));
  const all = JSON.stringify([...await grab('/'), ...await grab('/history')]);
  assert.ok(!all.includes('77 Gone Road')); assert.ok(!all.includes('10 Oak St"'));
});

// ---- D1 mode (SQLite stands in for Cloudflare D1) ----
import {pbkdf2Sync, randomBytes} from 'node:crypto';
const {DatabaseSync} = createRequire(import.meta.url)('node:sqlite');
const SCHEMA = fs.readFileSync(new URL('../db/schema.sql', import.meta.url), 'utf8');
const hashPw = (pw, it = 20000) => { const salt = randomBytes(16); return 'pbkdf2$sha256$' + it + '$' + salt.toString('base64') + '$' + pbkdf2Sync(pw, salt, it, 32, 'sha256').toString('base64'); };
function makeDB() {
  const d = new DatabaseSync(':memory:'); d.exec(SCHEMA);
  const wrap = sql => ({bind: (...a) => ({
    first: async () => d.prepare(sql).get(...a) || null,
    all: async () => ({results: d.prepare(sql).all(...a)}),
    run: async () => { d.prepare(sql).run(...a); return {success: true}; },
  })});
  return {prepare: wrap, _d: d};
}
const addUser = (DB, u, pw, extra = {}) => DB._d.prepare('INSERT INTO users (username,password_hash,must_change,role,agent_match,office,active) VALUES (?,?,?,?,?,?,?)')
  .run(u, hashPw(pw), extra.must ?? 0, extra.role ?? 'realtor', extra.am ?? '', extra.office ?? 'Main', extra.active ?? 1);
const dEnv = (kv, DB) => ({...envOf(kv), DB});

await t('D1: login with hashed password; wrong password and inactive user rejected; stats and audit written', async () => {
  const {kv} = setup({users: [], rows: ROWS}); const DB = makeDB();
  addUser(DB, 'Alice', 'longpass1', {am: 'alice smith'}); addUser(DB, 'Gone', 'longpass1', {am: 'alice smith', active: 0});
  const e = dEnv(kv, DB);
  assert.equal((await call(e, '/login', {method: 'POST', form: {username: 'alice', password: 'nope'}})).status, 200);
  assert.equal((await call(e, '/login', {method: 'POST', form: {username: 'Gone', password: 'longpass1'}})).status, 200);
  const ok = await call(e, '/login', {method: 'POST', form: {username: 'alice', password: 'longpass1'}});
  assert.equal(ok.status, 302); const ck = cookieFrom(ok);
  const home = await (await call(e, '/', {cookie: ck})).text();
  assert.match(home, /Alice/);
  assert.ok(!home.includes('999 Secret Ave'));
  assert.equal(DB._d.prepare("select login_count c from users where username='Alice'").get().c, 1);
  assert.ok(DB._d.prepare("select count(*) n from audit_log where action in ('login','login_fail')").get().n >= 3);
});

await t('D1: must_change forces /set-password; rules (8 chars, not the temporary one); then portal opens', async () => {
  const {kv} = setup({users: [], rows: ROWS}); const DB = makeDB(); addUser(DB, 'Newbie', 'temp12345', {am: 'alice smith', must: 1});
  const e = dEnv(kv, DB);
  const ck = cookieFrom(await call(e, '/login', {method: 'POST', form: {username: 'Newbie', password: 'temp12345'}}));
  const r = await call(e, '/', {cookie: ck}); assert.equal(r.status, 302); assert.equal(r.headers.get('Location'), '/set-password');
  assert.equal((await call(e, '/geo', {method: 'POST', cookie: ck})).status !== 500, true);
  for (const [np, cf, msg] of [['short', 'short', /at least 8/], ['longenough1', 'different11', /do not match/], ['temp12345', 'temp12345', /different password/]]) {
    const b = await (await call(e, '/set-password', {method: 'POST', cookie: ck, form: {new_password: np, confirm_password: cf}})).text(); assert.match(b, msg);
  }
  const done = await call(e, '/set-password', {method: 'POST', cookie: ck, form: {new_password: 'brandnew99', confirm_password: 'brandnew99', email: 'a@b.ca'}});
  assert.equal(done.status, 302); const ck2 = cookieFrom(done);
  assert.equal((await call(e, '/', {cookie: ck2})).status, 200);
  assert.ok(!(await (await call(e, '/', {cookie: ck})).text()).includes('id="clkT"')); // the old cookie no longer works
  assert.ok((await (await call(e, '/', {cookie: ck2})).text()).includes('id="clkT"'));
  assert.equal(DB._d.prepare("select must_change m, email e from users where username='Newbie'").get().e, 'a@b.ca');
  assert.equal((await call(e, '/login', {method: 'POST', form: {username: 'Newbie', password: 'temp12345'}})).status, 200); // temp no longer works
});

await t('D1: old session dies when session_version changes; admin needs 12 chars', async () => {
  const {kv} = setup({users: [], rows: ROWS}); const DB = makeDB(); addUser(DB, 'Alice', 'longpass1', {am: 'alice smith'}); addUser(DB, 'Boss', 'temp12345', {role: 'admin', must: 1});
  const e = dEnv(kv, DB);
  const ck = cookieFrom(await call(e, '/login', {method: 'POST', form: {username: 'Alice', password: 'longpass1'}}));
  assert.match(await (await call(e, '/', {cookie: ck})).text(), /Alice/);
  DB._d.exec("update users set session_version = session_version + 1 where username='Alice'");
  assert.ok(!(await (await call(e, '/', {cookie: ck})).text()).includes('id="clkT"'));
  const bk = cookieFrom(await call(e, '/login', {method: 'POST', form: {username: 'Boss', password: 'temp12345'}}));
  assert.match(await (await call(e, '/set-password', {method: 'POST', cookie: bk, form: {new_password: 'only10chars', confirm_password: 'only10chars'}})).text(), /at least 12/);
});

await t('D1: aliases widen what a realtor sees; profile password change needs the current one', async () => {
  const {kv} = setup({users: [], rows: [...ROWS, mkRow('Zed Other', '55 Alias Lane', 'For Sale', 'OCT 1-RP', '')]}); const DB = makeDB(); addUser(DB, 'Alice', 'longpass1', {am: 'alice smith'});
  const e = dEnv(kv, DB);
  let ck = cookieFrom(await call(e, '/login', {method: 'POST', form: {username: 'Alice', password: 'longpass1'}}));
  assert.ok(!(await (await call(e, '/onsite', {cookie: ck})).text()).includes('55 Alias Lane'));
  DB._d.exec("insert into agent_aliases (user_id, alias) values (1, 'zed other')"); await kv.delete('sheet_v2');
  assert.ok((await (await call(e, '/onsite', {cookie: ck})).text()).includes('55 Alias Lane'));
  assert.match((await call(e, '/profile', {method: 'POST', cookie: ck, form: {office: 'X', current_password: 'bad', new_password: 'newpassword1', confirm_password: 'newpassword1'}})).headers.get('Location'), /error=current/);
  const ok = await call(e, '/profile', {method: 'POST', cookie: ck, form: {office: 'New Office', current_password: 'longpass1', new_password: 'newpassword1', confirm_password: 'newpassword1'}});
  assert.match(ok.headers.get('Location'), /success=1/); ck = cookieFrom(ok);
  assert.equal(DB._d.prepare("select office o from users where id=1").get().o, 'New Office');
  assert.equal((await call(e, '/login', {method: 'POST', form: {username: 'Alice', password: 'newpassword1'}})).status, 302);
});

// ---- admin panel + maintenance ---------------------------------------------
const adminSetup = async () => {
  const {kv} = setup({users: [], rows: ROWS}); const DB = makeDB();
  addUser(DB, 'Portal Admin', 'adminpass1234', {role: 'admin'}); addUser(DB, 'Alice', 'longpass1', {am: 'alice smith', office: 'Winnipeg'});
  const e = dEnv(kv, DB);
  const login = async (u, p) => cookieFrom(await call(e, '/login', {method: 'POST', form: {username: u, password: p}}));
  return {e, DB, kv, adm: await login('Portal Admin', 'adminpass1234'), ali: await login('Alice', 'longpass1'), login};
};

await t('admin: realtor and anonymous cannot reach /admin; admin sees the user list', async () => {
  const {e, adm, ali} = await adminSetup();
  assert.match(await (await call(e, '/admin')).text(), /Sign in/);
  assert.equal((await call(e, '/admin', {cookie: ali})).status, 403);
  assert.equal((await call(e, '/admin/users/1/reset', {method: 'POST', cookie: ali})).status, 403);
  const r = await call(e, '/admin/users', {cookie: adm}); assert.equal(r.status, 200);
  const b = await r.text(); assert.match(b, /Alice/); assert.match(b, /Portal Admin/);
  const s = await (await call(e, '/admin/users?q=winni', {cookie: adm})).text(); assert.match(s, /Alice/); assert.ok(!s.includes('<a href="/admin/users/1"><b>Portal Admin'));
});

await t('admin: create user shows temp password once, forces change, aliases saved, duplicate and bad names rejected', async () => {
  const {e, DB, adm, login} = await adminSetup();
  const r = await call(e, '/admin/users/create', {method: 'POST', cookie: adm, form: {username: 'New Realtor', office: 'Brandon', agent_match: 'new realtor', aliases: 'N Realtor\nnew r', portal_activo: '1'}});
  assert.equal(r.status, 200); const b = await r.text();
  const pw = b.match(/class="pw">([^<]+)</)[1]; assert.equal(pw.length, 12);
  const row = DB._d.prepare("select * from users where username='New Realtor'").get();
  assert.equal(row.must_change, 1); assert.equal(row.portal_activo, 1); assert.ok(row.password_hash.startsWith('pbkdf2$')); assert.ok(!row.password_hash.includes(pw));
  assert.equal(DB._d.prepare('select count(*) n from agent_aliases where user_id=?').get(row.id).n, 2);
  const ck = await login('New Realtor', pw); assert.ok(ck.startsWith('wrs_session='));
  assert.equal((await call(e, '/', {cookie: ck})).headers.get('Location'), '/set-password');
  assert.match(await (await call(e, '/admin/users/create', {method: 'POST', cookie: adm, form: {username: 'new realtor'}})).text(), /already exists/);
  assert.match(await (await call(e, '/admin/users/create', {method: 'POST', cookie: adm, form: {username: '<b>'}})).text(), /2 to 60 characters/);
  assert.equal(DB._d.prepare('select count(*) n from users').get().n, 3);
  assert.ok(DB._d.prepare("select count(*) n from audit_log where action='admin_user_created'").get().n === 1);
});

await t('admin: edit, deactivate, reactivate, reset (old sessions die, must_change), self-protection, XSS escaped', async () => {
  const {e, DB, adm, ali} = await adminSetup();
  const ed = await call(e, '/admin/users/2/edit', {method: 'POST', cookie: adm, form: {office: '<script>x</script>', agent_match: 'alice smith', aliases: 'zed other, zed other\nAL', portal_activo: '1'}});
  assert.equal(ed.status, 302);
  assert.equal(DB._d.prepare('select count(*) n from agent_aliases where user_id=2').get().n, 2);
  const page = await (await call(e, '/admin/users/2', {cookie: adm})).text(); assert.ok(!page.includes('<script>x</script>')); assert.match(page, /&lt;script&gt;/);
  assert.match(await (await call(e, '/admin/users', {cookie: adm})).text(), /Portal on/);
  assert.equal((await call(e, '/admin/users/2/active', {method: 'POST', cookie: adm, form: {to: '0'}})).status, 302);
  assert.ok(!(await (await call(e, '/', {cookie: ali})).text()).includes('id="clkT"'));
  assert.equal((await call(e, '/login', {method: 'POST', form: {username: 'Alice', password: 'longpass1'}})).status, 200);
  await call(e, '/admin/users/2/active', {method: 'POST', cookie: adm, form: {to: '1'}});
  const ck = cookieFrom(await call(e, '/login', {method: 'POST', form: {username: 'Alice', password: 'longpass1'}}));
  const rs = await call(e, '/admin/users/2/reset', {method: 'POST', cookie: adm}); const pw = (await rs.text()).match(/class="pw">([^<]+)</)[1];
  assert.ok(!(await (await call(e, '/', {cookie: ck})).text()).includes('id="clkT"'));
  assert.equal((await call(e, '/login', {method: 'POST', form: {username: 'Alice', password: 'longpass1'}})).status, 200);
  const ck2 = cookieFrom(await call(e, '/login', {method: 'POST', form: {username: 'Alice', password: pw}})); assert.equal((await call(e, '/', {cookie: ck2})).headers.get('Location'), '/set-password');
  assert.equal((await call(e, '/admin/users/1/active', {method: 'POST', cookie: adm, form: {to: '0'}})).status, 400);
  assert.equal((await call(e, '/admin/users/1/reset', {method: 'POST', cookie: adm})).status, 400);
  assert.equal(DB._d.prepare('select active a from users where id=1').get().a, 1);
  assert.equal((await call(e, '/admin/users/999', {cookie: adm})).status, 404);
});

await t('admin: cross-site POST refused', async () => {
  const {e, DB, adm} = await adminSetup();
  const r = await call(e, '/admin/users/2/active', {method: 'POST', cookie: adm, form: {to: '0'}, origin: 'https://evil.example'});
  assert.equal(r.status, 403); assert.equal(DB._d.prepare('select active a from users where id=2').get().a, 1);
});

await t('maintenance: realtor sends, admin sees it in the inbox and resolves it; limits and escaping', async () => {
  const {e, DB, adm, ali} = await adminSetup();
  assert.match(await (await call(e, '/maintenance', {cookie: ali})).text(), /Request maintenance/);
  assert.match(await (await call(e, '/', {cookie: ali})).text(), /Request Maintenance/);
  assert.equal((await call(e, '/maintenance', {method: 'POST', cookie: ali, form: {message: '  '}})).status, 400);
  const ok = await call(e, '/maintenance', {method: 'POST', cookie: ali, form: {address: '5 Elm St', message: '<img src=x onerror=alert(1)> post leaning'}});
  assert.equal(ok.status, 302);
  const inbox = await (await call(e, '/admin/maintenance', {cookie: adm})).text();
  assert.match(inbox, /Alice/); assert.match(inbox, /5 Elm St/); assert.ok(!inbox.includes('<img src=x')); assert.match(inbox, /New \(1\)/);
  assert.equal((await call(e, '/admin/maintenance', {cookie: ali})).status, 403);
  assert.equal((await call(e, '/admin/maintenance/1/resolve', {method: 'POST', cookie: ali})).status, 403);
  await call(e, '/admin/maintenance/1/resolve', {method: 'POST', cookie: adm});
  assert.equal(DB._d.prepare('select status s from maintenance_requests').get().s, 'resolved');
  assert.match(await (await call(e, '/admin/maintenance?s=resolved', {cookie: adm})).text(), /Resolved/);
  for (let i = 0; i < 12; i++) await call(e, '/maintenance', {method: 'POST', cookie: ali, form: {message: 'm' + i}});
  assert.equal(DB._d.prepare('select count(*) n from maintenance_requests').get().n, 10);
});

const DASH = [['kind','key','value','extra1','extra2','extra3','extra4'],
  ['meta','generated_at','2026-12-07T11:57:19'],['kpi','onsite_total','3161'],['kpi','queue_total','131'],['kpi','queue_oldest_days','544'],['kpi','queue_gt30','90'],
  ['kpi','pending_removes','80'],['kpi','pending_removes_gt30','60'],['kpi','requests_7d','210'],['kpi','requests_30d','900'],['kpi','requests_prev_30d','1000'],
  ['kpi','agents_with_onsite','1161'],['kpi','onsite_gt90','2350'],['kpi','onsite_gt365','1302'],['kpi','onsite_median_days','400'],['kpi','onsite_oldest_days','780'],
  ['bucket','0-30 days','300'],['bucket','Over 1 year','1302'],['weekly','12/7/2026','50'],['weekly','2026-11-30','120'],
  ['service30','For Sale','500'],['onsite_service','For Rent','57'],
  ['top_agent','1','<b>Evil</b> Agent','40','Main','700'],['top_office','1','Big Office','200','30','500'],['attn_queue','1','1 Old St','Bob Jones','Remove','544','Main'],['attn_remove','1','2 Rem St','Bob Jones','Remove','544','Main'],['attn_old','1','<i>Old</i> Sign','Ann','For Sale','700','Main']];
const SNAP = [['date','onsite','queue'],['2026-12-05','3100','140'],['2026-12-06','3150','133'],['2026-12-07','3161','131']];
await t('dashboard: KPIs, trend arrows, escaping, 5-minute cache, stale copy on error, empty state', async () => {
  globalThis.__dash = DASH; globalThis.__snap = SNAP; globalThis.__dashFail = false;
  const {e, adm, ali, kv} = await adminSetup();
  assert.equal((await call(e, '/admin', {cookie: ali})).status, 403);
  const b = await (await call(e, '/admin', {cookie: adm})).text();
  assert.match(b, /Signs on site/); assert.match(b, />3,161</); assert.match(b, />131</); assert.match(b, /oldest 544 days/);
  assert.match(b, /&#9650; \+11 since 12-06/); assert.match(b, /&#9660; &minus;2 since 12-06/);
  assert.match(b, /&#9660; &minus;100 vs previous 30 days/);
  assert.match(b, /Dec 7/); assert.match(b, />1 of 1161|of 1,161 realtors/);
  assert.ok(!b.includes('<b>Evil</b>')); assert.match(b, /&lt;b&gt;Evil/);
  assert.ok(!/class="pulse"/.test(b));
  assert.match(b, /<a class="card k" href="\/admin\/signs" target="_blank" rel="noopener"/); assert.match(b, /href="\/admin\/signs\?view=queue"[^>]*target="_blank"/);
  assert.match(b, /View all signs on site/); assert.match(b, /id="at1"/); assert.match(b, /View all<\/a>|View all \(90\)/);
  assert.match(b, /href="\/admin\/signs\?view=queue&min=30"/); assert.match(b, /href="\/admin\/signs\?view=queue&service=Remove"/); assert.match(b, /href="\/admin\/signs\?min=365"/);
  assert.ok(!b.includes('Where the list stands')); assert.ok(!b.includes('<i>Old</i>')); assert.match(b, /&lt;i&gt;Old/); assert.match(b, /No new requests/);
  assert.ok(!/Oldest requests in the queue/.test(b));
  await call(e, '/maintenance', {method: 'POST', cookie: ali, form: {message: 'leaning'}});
  const withM = await (await call(e, '/admin', {cookie: adm})).text(); assert.match(withM, /class="pulse"/); assert.match(withM, /Open inbox/); assert.match(withM, /<b>Alice<\/b> leaning/);
  const key = [...kv._m.keys()].find(k => k === 'dash_v1'); assert.ok(key);
  const old = JSON.parse(kv._m.get('dash_v1')); old.ts -= 1000; kv._m.set('dash_v1', JSON.stringify(old));
  globalThis.__dashFail = true;
  const st = await call(e, '/admin', {cookie: adm}); assert.equal(st.status, 200); assert.match(await st.text(), />3,161</);
  const many = DASH.concat(Array.from({length: 15}, (_, i) => ['top_agent', String(i + 2), 'Agent ' + i, '5', 'Main', '9']), Array.from({length: 15}, (_, i) => ['top_office', String(i + 2), 'Office ' + i, '5', '2', '9']));
  globalThis.__dash = many; globalThis.__dashFail = false; kv._m.delete('dash_v1');
  const top = await (await call(e, '/admin', {cookie: adm})).text();
  assert.equal((top.match(/<td><a href="\/admin\/users\?q=/g) || []).length, 10); assert.equal((top.match(/<td>Office \d+<\/td>|<td>Big Office<\/td>/g) || []).length, 10);
  kv._m.delete('dash_v1'); globalThis.__dash = []; globalThis.__dashFail = false;
  assert.match(await (await call(e, '/admin', {cookie: adm})).text(), /No data yet/);
});

await t('dashboard layout: map and charts share the top row; service card shows age by service; Needs attention sits in the rail below it', async () => {
  globalThis.__snap = SNAP; globalThis.__dashFail = false;
  const {e, adm, kv} = await adminSetup();
  globalThis.__dash = DASH.concat([['onsite_age_service', 'For Sale', '10', '20', '30', '40', '50'], ['onsite_age_service', 'For Rent', '1', '0', '0', '0', '3'], ['onsite_service_med', 'For Sale', '300'], ['onsite_service_med', 'For Rent', '500']]); kv._m.delete('dash_v1');
  const b = await (await call(e, '/admin', {cookie: adm})).text();
  const pos = k => b.indexOf(k);
  assert.ok(pos('class="hero"') > 0 && pos('class="hero"') < pos('Requests per week') && pos('Requests per week') < pos('Requests by service'));
  assert.ok(pos('class="hero"') < pos('Signs on site by area') && pos('Signs on site by area') < pos('Requests per week'));
  assert.ok(pos('Requests by service') < pos('How long signs have been on site'));
  assert.match(b, /class="g eq"/); assert.match(b, /How old, by service/); assert.match(b, /150 signs, median 300 days/); assert.match(b, /4 signs, median 500 days/);
  assert.match(b, /<span style="flex:50">33%<\/span>/); assert.match(b, /aria-label="For Rent by age: 0-30 days 25%/);
  assert.ok(pos('Signs on site by area') < pos('id="at1"'));
  globalThis.__dash = DASH; kv._m.delete('dash_v1');
  const old = await (await call(e, '/admin', {cookie: adm})).text(); assert.ok(!/How old, by service/.test(old)); assert.match(old, /Signs on site by service/);
});

await t('dashboard: six equal KPI cards (clock first, maintenance last and small), the clock script runs, service chart uses columns, the map card has no progress notices', async () => {
  globalThis.__snap = SNAP; globalThis.__dashFail = false;
  const {e, adm, ali, kv} = await adminSetup();
  globalThis.__dash = DASH.concat([['area', 'W01', '10'], ['area', 'other', '2'], ['geo', 'located', '12'], ['geo', 'unplaced', '3'], ['geo', 'pending', '5']]); kv._m.delete('dash_v1');
  const b = await (await call(e, '/admin', {cookie: adm})).text();
  const kp = b.slice(b.indexOf('<div class="kpis">'), b.indexOf('<div class="body">'));
  const order = ['Today in Winnipeg', 'Signs on site', 'In queue', 'Requests, last 30 days', 'Portal access', 'Maintenance requests'].map(x => kp.indexOf('<span class="lb">' + x));
  assert.ok(order.every((v, i) => v >= 0 && (i === 0 || v > order[i - 1])), 'order ' + order);
  assert.equal((kp.match(/<section class="card k|<a class="card k/g) || []).length, 6);
  assert.ok(!/class="card k mt"/.test(kp)); assert.match(kp, /No new requests/);
  assert.match(kp, /id="ck-h">\d{1,2}<\/span><i class="cl">:<\/i><span id="ck-m">\d{2}<\/span>/); assert.match(kp, /Week \d+ &middot; \d+ days left in 20\d\d/);
  // run the clock script the page ships, with a fake document, at a known instant (Mon Dec 7 2026, 19:56 UTC; the expected local time comes from the same time zone data)
  const code = /<script>(\(function\(\)\{var cp=[\s\S]*?)<\/script>/.exec(kp)[1], el = {}, doc = {getElementById: id => (el[id] = el[id] || {}), addEventListener() {}};
  let tick; const vm = await import('node:vm');
  vm.runInNewContext(code, {document: doc, Date: class extends Date { static now() { return Date.UTC(2026, 11, 7, 19, 56, 0); } }, Intl, setInterval: fn => { tick = fn; }});
  const want = new Intl.DateTimeFormat('en-US', {timeZone: 'America/Winnipeg', hour: 'numeric', minute: '2-digit', hour12: true}).format(new Date(Date.UTC(2026, 11, 7, 19, 56))).split(/\s/);
  tick(); assert.equal(el['ck-h'].textContent + ':' + el['ck-m'].textContent, want[0]); assert.equal(el['ck-p'].textContent, want[1]); assert.equal(el['ck-w'].textContent, 'Monday'); assert.equal(el['ck-d'].textContent, 'December 7, 2026');
  assert.equal(el['ck-k'].textContent, 'Week 50 \u00b7 24 days left in 2026');
  await call(e, '/maintenance', {method: 'POST', cookie: ali, form: {message: 'leaning'}});
  const m = await (await call(e, '/admin', {cookie: adm})).text();
  assert.match(m, /class="card k mt"/); assert.match(m, /<div class="ft one"><b>Alice<\/b> leaning<\/div>/); assert.ok(!/class="req"/.test(m));
  const svc = m.slice(m.indexOf('Requests by service'), m.indexOf('How long signs have been on site'));
  assert.match(svc, /<svg class="chart"[^>]*aria-label="requests by service, last 30 days"/); assert.ok(!/class="sbr"/.test(svc)); assert.match(svc, /id="cg0"/);
  const mc = m.slice(m.indexOf('class="card mapc"'));
  assert.ok(mc.includes('class="arl"') && !/Mapping in progress|could not be placed/.test(mc));
});

await t('dashboard map: set-up hint without GEO data; with data it draws the 12 areas with counts, percentages, progress and unplaced notes', async () => {
  globalThis.__snap = SNAP; globalThis.__dashFail = false;
  const {e, adm, kv} = await adminSetup();
  globalThis.__dash = DASH; kv._m.delete('dash_v1');
  const none = await (await call(e, '/admin', {cookie: adm})).text();
  assert.match(none, /Signs on site by area/); assert.match(none, /create an empty tab named <b>GEO<\/b>/); assert.ok(!/class="amap"/.test(none));
  const ids = ['W01','W02','W03','W04','W05','W06','W07','W08','W09','W10','W11','W12'], n = [100,200,300,400,500,600,700,800,900,1000,1100,1200];
  const withGeo = DASH.concat(ids.map((id, i) => ['area', id, String(n[i])]), [['area', 'other', '300'], ['geo', 'located', '8100'], ['geo', 'unplaced', '60'], ['geo', 'pending', '1000'], ['geo', 'calls_today', '980']]);
  globalThis.__dash = withGeo; kv._m.delete('dash_v1');
  const b = await (await call(e, '/admin', {cookie: adm})).text();
  const svg = b.slice(b.indexOf('<svg class="amap"'), b.indexOf('</svg>', b.indexOf('<svg class="amap"')));
  assert.equal((svg.match(/<path d="M[^"]*" fill="#[0-9a-f]{6}" stroke="#fff"/g) || []).length, 12);   // the 12 areas, apart from the faint towns and rivers
  for (const nm of ['St. James-Assiniboia', 'Assiniboine South', 'Fort Garry', 'St. Vital', 'St. Boniface', 'Transcona', 'River East', 'Seven Oaks', 'Inkster', 'Point Douglas', 'Downtown', 'River Heights']) assert.ok(b.includes('>' + (nm === 'St. James-Assiniboia' ? 'St. James' : nm) + '</text>'), nm);
  assert.ok(!/<tspan/.test(svg), 'the map prints counts only, no percent');
  assert.match(svg, /Outside the city<\/text><text[^>]*>300<\/text>/); assert.match(svg, /Darker blue means more signs/);
  assert.match(b, /Outside the city<small>/); assert.ok(!/Surroundings/.test(b)); assert.match(b, /<em>14%<\/em>/);          // list keeps count and percent
 assert.match(b, /<b>300<\/b><em>4%<\/em>/);
  assert.ok(!/Mapping in progress/.test(b) && !/could not be placed/.test(b), 'no progress or unplaced notices on the card');
  const t = await (await call(e, '/admin', {cookie: adm})).text(); assert.equal(t, b);
  globalThis.__dash = withGeo.map(r => (r[0] === 'geo' && r[1] === 'pending') ? ['geo', 'pending', '0'] : r); kv._m.delete('dash_v1');
});

await t('admin lands on the dashboard: login, and the realtor pages, all go to /admin', async () => {
  const {e, adm, ali} = await adminSetup();
  const lg = await call(e, '/login', {method: 'POST', form: {username: 'Portal Admin', password: 'adminpass1234'}});
  assert.equal(lg.headers.get('Location'), '/admin');
  const la = await call(e, '/login', {method: 'POST', form: {username: 'Alice', password: 'longpass1'}});
  assert.equal(la.headers.get('Location'), '/');
  for (const p of ['/', '/queue', '/onsite', '/history', '/request']) {
    const r = await call(e, p, {cookie: adm}); assert.equal(r.status, 302); assert.equal(r.headers.get('Location'), '/admin');
  }
  assert.equal((await call(e, '/', {cookie: ali})).status, 200);
  const prof = await (await call(e, '/profile', {cookie: adm})).text();
  assert.match(prof, /title="Dashboard"/); assert.ok(!/title="Home"><svg/.test(prof));
  assert.match(prof, /class="adm"/); assert.match(prof, /<nav class="side"/); assert.match(prof, /aria-current="page"/);
  assert.match(prof, /<form method="POST" action="\/profile">/);
  const aliProf = await (await call(e, '/profile', {cookie: ali})).text();
  assert.ok(!/class="adm"/.test(aliProf));
});

const mkSigns = rows => {
  const sorted = rows.filter(r => r[0] === 'onsite' || r[0] === 'queue');
  const services = [...new Set(sorted.map(r => r[4]))].sort();
  return [[JSON.stringify({counts: {onsite: sorted.filter(r => r[0] === 'onsite').length, queue: sorted.filter(r => r[0] === 'queue').length}, services})]].concat(sorted.map(r => [signLine(...r)]));
};
const SIGNS_ROWS = [
  ['onsite',700,'Jan 6 2025','2 B St','For Sale','Bob Roe','RLP'],['queue',67,'Oct 1 2026','2 B St','Remove','Bob Roe','RLP'],
  ['onsite',17,'Nov 20 2026','<img src=x onerror=alert(1)>','For Sale','Ann Lee, Jr','Remax'],['onsite',6,'Dec 1 2026','=HYPERLINK("x")','For Rent','Cy Doe','RLP'],['onsite','','Nov 2 2206','6 F St','For Sale','Dee Fox','Remax'],['ignored',1,'x','y','z','a','b']];
await t('signs list: auth, views, filters, search, escaping, pagination, CSV safety, cache and missing tab', async () => {
  globalThis.__signs = mkSigns(SIGNS_ROWS); globalThis.__signsFail = false;
  const {e, adm, ali, kv} = await adminSetup();
  assert.equal((await call(e, '/admin/signs', {cookie: ali})).status, 403);
  assert.equal((await call(e, '/admin/signs.csv', {cookie: ali})).status, 403);
  assert.match(await (await call(e, '/admin/signs', {})).text(), /Sign in/);
  const on = await (await call(e, '/admin/signs', {cookie: adm})).text();
  assert.match(on, /On site <b>4<\/b>/); assert.match(on, /In queue <b>1<\/b>/); assert.match(on, /1 to 4 of 4/);
  assert.ok(!on.includes('<img src=x')); assert.match(on, /&lt;img src=x/); assert.ok(!on.includes('>ignored<'));
  assert.ok(on.indexOf('2 B St') < on.indexOf('6 F St')); assert.match(on, /no date/);
  const q = await (await call(e, '/admin/signs?view=queue', {cookie: adm})).text(); assert.match(q, /1 to 1 of 1/); assert.match(q, /Remove/);
  assert.match(await (await call(e, '/admin/signs?min=365', {cookie: adm})).text(), /1 to 1 of 1/);
  assert.match(await (await call(e, '/admin/signs?min=30', {cookie: adm})).text(), /1 to 1 of 1/);
  assert.match(await (await call(e, '/admin/signs?min=10&max=100', {cookie: adm})).text(), /1 to 1 of 1/);      // a range: only the 17-day sign
  assert.match(await (await call(e, '/admin/signs?max=10', {cookie: adm})).text(), /1 to 1 of 1/);            // up to 10 days: the 6-day sign
  assert.match(await (await call(e, '/admin/signs?min=5&max=800', {cookie: adm})).text(), /1 to 3 of 3/);     // signs with no date never fall inside a range
  assert.match(await (await call(e, '/admin/signs?min=999', {cookie: adm})).text(), /No signs match/);
  assert.match(await (await call(e, '/admin/signs', {cookie: adm})).text(), /name="min"[^>]*placeholder="From day"/);
  assert.match(await (await call(e, '/admin/signs?service=For%20Rent', {cookie: adm})).text(), /1 to 1 of 1/);
  assert.match(await (await call(e, '/admin/signs?q=ann%20lee', {cookie: adm})).text(), /1 to 1 of 1/);
  assert.match(await (await call(e, '/admin/signs?min=abc&max=-5&service=Nope&p=-3', {cookie: adm})).text(), /1 to 4 of 4/);
  assert.match(await (await call(e, '/admin/signs?q=zzz', {cookie: adm})).text(), /No signs match/);
  const csv = await call(e, '/admin/signs.csv', {cookie: adm}); assert.match(csv.headers.get('Content-Type'), /text\/csv/); assert.match(csv.headers.get('Content-Disposition'), /attachment/);
  const ct = await csv.text(); assert.match(ct, /^Status,Days,Requested,Address,Service,Realtor,Office\r\n/); assert.match(ct, /"Ann Lee, Jr"/); assert.match(ct, /'=HYPERLINK\(""x""\)/); assert.ok(!/,=HYPERLINK/.test(ct));
  assert.equal(ct.trim().split('\r\n').length, 5);
  assert.ok(kv._m.has('signs_v1'));
  const big = []; for (let i = 0; i < 120; i++) big.push(['onsite', i, 'Nov 1 2026', i + ' Long St', 'For Sale', 'Agent ' + i, 'Off']);
  globalThis.__signs = mkSigns(big); kv._m.delete('signs_v1');
  const p2 = await (await call(e, '/admin/signs?p=2', {cookie: adm})).text(); assert.match(p2, /51 to 100 of 120/); assert.match(p2, /p=3/); assert.match(p2, /href="\/admin\/signs"[^>]*>Previous/);
  assert.match(await (await call(e, '/admin/signs?p=3', {cookie: adm})).text(), /101 to 120 of 120/);
  kv._m.delete('signs_v1'); globalThis.__signsFail = true;
  assert.match(await (await call(e, '/admin/signs', {cookie: adm})).text(), /not ready yet/);
  assert.equal((await call(e, '/admin/signs.csv', {cookie: adm})).status, 404);
});

const REM = [
  ['Oct 1, 2026', '12 Oak St', 'Ann Lee', 'Remax', 'No sign found at this address'],
  ['Mar 1, 2026', '<b>20 Elm St</b>', 'Rob Lee', 'RLP', 'Same address, different realtor: 20 Elm St · For Sale · Jan 9, 2026 · Bob Roe'],
  ['Mar 5, 2026', '30 Maple Rd', 'Cy Doe', 'RLP', 'Same number, different street: 30 Pine St'],
];
const REM_KEYS = ['aaaaaaaaaaaaaaa1', 'aaaaaaaaaaaaaaa2', 'aaaaaaaaaaaaaaa3'];
const mkRem = () => [[JSON.stringify({total: REM.length})]].concat(REM.map((r, i) => [REM_KEYS[i] + '\t' + JSON.stringify(r)]));
await t('removals to check: list, Reviewed hides for everyone, undo, search, escaping, setup messages', async () => {
  globalThis.__rem = mkRem(); globalThis.__remFail = false; globalThis.__signs = mkSigns(SIGNS_ROWS); globalThis.__signsFail = false;
  const {e, adm, ali, DB, kv} = await adminSetup();
  assert.equal((await call(e, '/admin/removals', {cookie: ali})).status, 403);
  assert.equal((await call(e, '/admin/removals/review', {method: 'POST', cookie: ali, form: {key: REM_KEYS[0]}})).status, 403);
  assert.match(await (await call(e, '/admin/removals', {})).text(), /Sign in/);
  const pg = await (await call(e, '/admin/removals', {cookie: adm})).text();
  assert.match(pg, /On site <b>4<\/b>/); assert.match(pg, /In queue <b>1<\/b>/); assert.match(pg, /Removals to check <b>3<\/b>/); assert.match(pg, /1 to 3 of 3/); assert.match(pg, /No sign found at this address/); assert.match(pg, /Reviewed 0/);
  assert.ok(!pg.includes('<b>20 Elm St</b>') && pg.includes('&lt;b&gt;20 Elm St')); assert.ok(pg.indexOf('12 Oak St') < pg.indexOf('30 Maple Rd'));
  assert.match(await (await call(e, '/admin/signs', {cookie: adm})).text(), /href="\/admin\/removals">Removals to check <b>3<\/b>/);       // the count shows on every tab
  // a person marks one as reviewed: it leaves the list for everyone and is remembered with who did it
  const r1 = await call(e, '/admin/removals/review', {method: 'POST', cookie: adm, form: {key: REM_KEYS[1], back: ''}});
  assert.equal(r1.status, 302); assert.equal(r1.headers.get('Location'), '/admin/removals');
  const after = await (await call(e, '/admin/removals', {cookie: adm})).text();
  assert.match(after, /Removals to check <b>2<\/b>/); assert.match(after, /1 to 2 of 2/); assert.ok(!after.includes('Rob Lee')); assert.match(after, /Reviewed 1/);
  const done = await (await call(e, '/admin/removals?show=done', {cookie: adm})).text(); assert.match(done, /1 to 1 of 1/); assert.match(done, /Rob Lee/); assert.match(done, />Undo</);
  await call(e, '/admin/removals/review', {method: 'POST', cookie: adm, form: {key: REM_KEYS[1]}});          // twice is harmless
  assert.match(await (await call(e, '/admin/removals?show=done', {cookie: adm})).text(), /1 to 1 of 1/);
  assert.match(await (await call(e, '/admin/removals?q=maple', {cookie: adm})).text(), /1 to 1 of 1/);
  // bad input is ignored, the redirect only goes back to a plain query string
  const bad = await call(e, '/admin/removals/review', {method: 'POST', cookie: adm, form: {key: "x'; DROP TABLE users;--", back: '//evil.example'}});
  assert.equal(bad.status, 302); assert.equal(bad.headers.get('Location'), '/admin/removals');
  assert.equal((await call(e, '/admin/removals/review', {method: 'POST', cookie: adm, form: {key: REM_KEYS[0], back: '?show=done'}})).headers.get('Location'), '/admin/removals?show=done');
  const un = await call(e, '/admin/removals/undo', {method: 'POST', cookie: adm, form: {key: REM_KEYS[1]}}); assert.equal(un.status, 302);
  assert.match(await (await call(e, '/admin/removals', {cookie: adm})).text(), /Removals to check <b>2<\/b>/);
  assert.equal((await call(e, '/admin/removals/review', {method: 'POST', cookie: adm, form: {key: REM_KEYS[2]}, origin: 'https://evil.example'})).status, 403);
  // the dashboard's Needs attention card gets a fourth tab with the newest few and the same count
  globalThis.__snap = SNAP; globalThis.__dashFail = false; globalThis.__dash = DASH; kv._m.delete('dash_v1');
  const dsh = await (await call(e, '/admin', {cookie: adm})).text();
  assert.match(dsh, /<label for="at4">Removals to check <b>2<\/b><\/label>/); assert.match(dsh, /<div class="pane p4">/); assert.match(dsh, /Mar 1, 2026<\/span>/); assert.match(dsh, /href="\/admin\/removals"[^>]*>View all \(2\)/);
  assert.ok(!/Needs attention[\s\S]*Removals not done/.test(dsh));
  // table not created yet (migration not run): a clear message, not an error page
  DB._d.exec('DROP TABLE removal_reviews');
  const nomig = await call(e, '/admin/removals', {cookie: adm}); assert.equal(nomig.status, 200); assert.match(await nomig.text(), /One setup step is missing/);
  // missing tab
  kv._m.delete('removals_v1'); globalThis.__remFail = true;
  DB._d.exec("CREATE TABLE removal_reviews (key TEXT PRIMARY KEY, reviewed_by TEXT NOT NULL DEFAULT '', reviewed_at TEXT NOT NULL DEFAULT (datetime('now')))");
  assert.match(await (await call(e, '/admin/removals', {cookie: adm})).text(), /not ready yet/);
});

await t('sheet fallback mode (no DB): /admin and /maintenance do not exist', async () => {
  const {kv} = setup({users: USERS, rows: ROWS});
  const ck = cookieFrom(await call(envOf(kv), '/login', {method: 'POST', form: {username: 'Alice', password: 'pw1234'}}));
  assert.equal((await call(envOf(kv), '/admin', {cookie: ck})).status, 404);
  assert.ok(!(await (await call(envOf(kv), '/', {cookie: ck})).text()).includes('Request Maintenance'));
});

await t('cache as text: cold and warm visits show the same rows; another agent mentioning my name in a note is not mine; no agent leaks', async () => {
  const rows = [
    mkRow('Alice Smith', '1 Own St', 'For Sale', '', 'n1'),
    mkRow('Bob Jones', '2 Bob St', 'For Sale', '', 'asked by alice smith, tab\there'),
    mkRow('Team Alice Smith / Co', '3 Team St', 'Fix', '', 'line\nbreak'),
    mkRow('ALICE SMITH', '4 Upper St', 'For Sale', 'OCT 1-RP', ''),
    mkRow('Carol', 'alice smith Ave', 'For Sale', '', ''),
  ];
  const {kv} = setup({users: [], rows}); const DB = makeDB(); addUser(DB, 'Alice', 'longpass1', {am: 'alice smith'});
  const e = dEnv(kv, DB);
  const ck = cookieFrom(await call(e, '/login', {method: 'POST', form: {username: 'Alice', password: 'longpass1'}}));
  const pick = async () => { const h = (await (await call(e, '/', {cookie: ck})).text()) + (await (await call(e, '/queue', {cookie: ck})).text()); return ['1 Own St', '3 Team St', '4 Upper St', '2 Bob St', 'alice smith Ave'].map(a => h.includes(a)); };
  const cold = await pick(); assert.ok(kv._m.has('sheet_v2')); assert.ok(!kv._m.has('sheet_data'));
  const warm = await pick();
  assert.deepEqual(cold, warm); assert.deepEqual(warm, [true, true, true, false, false]); // own rows (any case, team name) yes; Bob's note and Carol's street no
  assert.ok((await (await call(e, '/onsite', {cookie: ck})).text()).includes('4 Upper St'));
  assert.equal(kv._m.get('sheet_v2').split(String.fromCharCode(10)).length, rows.length + 1); // meta line + one line per row, even with tabs/newlines inside cells
});

// ---- attached files (R2) -----------------------------------------------------
const makeR2 = () => {
  const m = new Map();
  return {
    _m: m,
    put: async (k, v, o = {}) => { m.set(k, {buf: new Uint8Array(v), httpMetadata: o.httpMetadata || {}, customMetadata: o.customMetadata || {}}); },
    get: async k => { const x = m.get(k); return x ? {body: x.buf, httpMetadata: x.httpMetadata, customMetadata: x.customMetadata} : null; },
    list: async ({prefix}) => ({objects: [...m.entries()].filter(([k]) => k.startsWith(prefix)).map(([k, x]) => ({key: k, size: x.buf.length, customMetadata: x.customMetadata}))}),
    delete: async keys => { for (const k of [].concat(keys)) m.delete(k); },
  };
};
const PNG = new Uint8Array([0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A, 1, 2, 3, 4, 5, 6, 7, 8]);
const PDF = new TextEncoder().encode('%PDF-1.4 test');
const fileOf = (bytes, name, type) => new File([bytes], name, {type});
const withFiles = (fields, files) => { const d = new FormData(); for (const [k, v] of Object.entries(fields)) d.append(k, v); for (const f of files) d.append('files', f); return d; };

await t('files: a request with photos and a PDF stores them in R2 and puts one link in column O', async () => {
  const {e, DB, adm, ali, kv} = await adminSetup(); const r2 = makeR2(); e.FILES = r2;
  const form = await (await call(e, '/request', {cookie: ali})).text();
  assert.match(form, /type="file"/); assert.match(form, /multipart\/form-data/);
  const res = await call(e, '/submit', {method: 'POST', cookie: ali, data: withFiles({service: 'Add', address: '9 Oak St', instructions: 'see photo'}, [fileOf(PNG, 'my photo<>.png', 'image/png'), fileOf(PDF, 'plan.pdf', 'application/pdf')])});
  assert.equal(res.status, 302); assert.equal(r2._m.size, 2);
  const row = globalThis.__appends.at(-1); assert.equal(row.length, 15); assert.equal(row[13], ''); assert.equal(row[12], 'Portal');
  const m = /^https:\/\/wrs\.test\/f\/([A-Za-z0-9_-]{32})$/.exec(row[14]); assert.ok(m, row[14]);
  const page = await call(e, '/f/' + m[1]);
  assert.equal(page.status, 200); const html = await page.text(); assert.match(html, /my photo\.png/); assert.match(html, /plan\.pdf/); assert.match(html, /Sent by Alice/); assert.ok(!html.includes('Delete these files'));
  assert.match(page.headers.get('X-Robots-Tag'), /noindex/);
  const img = await call(e, '/f/' + m[1] + '/1');
  assert.equal(img.headers.get('Content-Type'), 'image/png'); assert.equal(img.headers.get('X-Content-Type-Options'), 'nosniff'); assert.deepEqual(new Uint8Array(await img.arrayBuffer()), PNG);
  assert.equal((await call(e, '/f/' + m[1] + '/3')).status, 404);
  assert.equal((await call(e, '/f/' + 'a'.repeat(32))).status, 200); // unknown token: page says no longer available
  assert.match(await (await call(e, '/f/' + 'a'.repeat(32))).text(), /no longer available/);
  assert.equal((await call(e, '/f/short')).status, 404);
  assert.equal(DB._d.prepare("select count(*) n from audit_log where action='request_sent' and detail like '%2 file(s)%'").get().n, 1);
});

await t('files: wrong types, too many, too big and fake photos are refused and nothing is stored or written', async () => {
  const {e, ali} = await adminSetup(); const r2 = makeR2(); e.FILES = r2; const n0 = globalThis.__appends.length;
  const post = files => call(e, '/submit', {method: 'POST', cookie: ali, data: withFiles({service: 'Add', address: '9 Oak St'}, files)});
  let r = await post([fileOf(new TextEncoder().encode('<script>alert(1)</script>'), 'evil.png', 'image/png')]);
  assert.equal(r.status, 400); assert.match(await r.text(), /Only photos/);
  r = await post([PNG, PNG, PNG, PNG].map((b, i) => fileOf(b, 'a' + i + '.png', 'image/png'))); assert.equal(r.status, 400); assert.match(await r.text(), /up to 3/);
  const big = new Uint8Array(10 * 1024 * 1024 + 1); big.set(PNG);
  r = await post([fileOf(PNG, 'ok.png', 'image/png'), fileOf(big, 'big.png', 'image/png')]); assert.equal(r.status, 400); assert.match(await r.text(), /10 MB/);
  assert.equal(r2._m.size, 0); assert.equal(globalThis.__appends.length, n0);
});

await t('files: the form still works with no files, and without the R2 binding the file field is hidden', async () => {
  const {e, ali} = await adminSetup();
  assert.ok(!(await (await call(e, '/request', {cookie: ali})).text()).includes('type="file"'));
  assert.equal((await call(e, '/submit', {method: 'POST', cookie: ali, form: {service: 'Add', address: '1 Plain St'}})).status, 302);
  assert.equal(globalThis.__appends.at(-1)[14], '');
  e.FILES = makeR2();
  assert.equal((await call(e, '/submit', {method: 'POST', cookie: ali, data: withFiles({service: 'Add', address: '2 Plain St'}, [new File([], '', {})])})).status, 302);
  assert.equal(globalThis.__appends.at(-1)[14], ''); assert.equal(e.FILES._m.size, 0);
  assert.equal((await call({...e, FILES: undefined}, '/f/' + 'b'.repeat(32))).status, 404);
});

await t('files: only the admin can delete, from the file page; the link then says the files are gone', async () => {
  const {e, adm, ali} = await adminSetup(); const r2 = makeR2(); e.FILES = r2;
  await call(e, '/submit', {method: 'POST', cookie: ali, data: withFiles({service: 'Add', address: '9 Oak St'}, [fileOf(PNG, 'a.png', 'image/png')])});
  const tok = /\/f\/([A-Za-z0-9_-]{32})$/.exec(globalThis.__appends.at(-1)[14])[1];
  assert.match(await (await call(e, '/f/' + tok, {cookie: adm})).text(), /Delete these files/);
  assert.ok(!(await (await call(e, '/f/' + tok, {cookie: ali})).text()).includes('Delete these files'));
  assert.equal((await call(e, '/f/' + tok + '/delete', {method: 'POST'})).status, 403);
  assert.equal((await call(e, '/f/' + tok + '/delete', {method: 'POST', cookie: ali})).status, 403);
  assert.equal((await call(e, '/f/' + tok + '/delete', {method: 'POST', cookie: adm, origin: 'https://evil.example'})).status, 403);
  assert.equal(r2._m.size, 1);
  assert.equal((await call(e, '/f/' + tok + '/delete', {method: 'POST', cookie: adm})).status, 302);
  assert.equal(r2._m.size, 0);
  assert.match(await (await call(e, '/f/' + tok)).text(), /no longer available/);
});

await t('files: realtor cards show an "Attached files" link when column O has one (and ignores any other text)', async () => {
  const tok = 'c'.repeat(32);
  const rows = [mkRow('alice smith', '5 Linked St', 'Add', '', 'note'), mkRow('alice smith', '6 Other St', 'Add', '', 'note')];
  rows[0][14] = 'https://wrs.test/f/' + tok; rows[1][14] = 'javascript:alert(1)';
  const {kv} = setup({users: [], rows}); const DB = makeDB(); addUser(DB, 'Alice', 'longpass1', {am: 'alice smith'});
  const e = dEnv(kv, DB); const ck = cookieFrom(await call(e, '/login', {method: 'POST', form: {username: 'Alice', password: 'longpass1'}}));
  const h = await (await call(e, '/queue', {cookie: ck})).text();
  assert.ok(h.includes('"files":"https://wrs.test/f/' + tok + '"') || h.includes(tok)); assert.match(h, /Attached files/); assert.ok(!/href="javascript/.test(h));
});

await t('files: maintenance requests keep their files; the admin inbox links to them; works before the files column exists', async () => {
  const {e, DB, adm, ali} = await adminSetup(); const r2 = makeR2(); e.FILES = r2;
  assert.match(await (await call(e, '/maintenance', {cookie: ali})).text(), /type="file"/);
  const ok = await call(e, '/maintenance', {method: 'POST', cookie: ali, data: withFiles({address: '5 Elm St', message: 'post leaning'}, [fileOf(PNG, 'post.png', 'image/png')])});
  assert.equal(ok.status, 302); assert.equal(r2._m.size, 1);
  const tok = DB._d.prepare('select files f from maintenance_requests where id=1').get().f; assert.match(tok, /^[A-Za-z0-9_-]{32}$/);
  const inbox = await (await call(e, '/admin/maintenance', {cookie: adm})).text(); assert.ok(inbox.includes('href="/f/' + tok + '"'));
  const bad = await call(e, '/maintenance', {method: 'POST', cookie: ali, data: withFiles({message: 'x'}, [fileOf(new TextEncoder().encode('nope'), 'a.pdf', 'application/pdf')])});
  assert.equal(bad.status, 400); assert.match(await bad.text(), /Only photos/); assert.equal(DB._d.prepare('select count(*) n from maintenance_requests').get().n, 1);
  const none = await call(e, '/maintenance', {method: 'POST', cookie: ali, form: {message: 'no files'}}); assert.equal(none.status, 302);
  assert.equal(DB._d.prepare("select files f from maintenance_requests where message='no files'").get().f, '');
});

// ---- status: matching a Remove to the install it closes ------------------------
const mk = (service, address, agent, date, driver) => ({service, address, agent, date, 'driver date': driver});
const statusOf = (install, ...removes) => getStatus(install, buildRemoveIndex([install, ...removes]));

await t('status: address parts read unit-building numbers, slashes, "St Anne" and leave other texts alone', () => {
  assert.deepEqual(addrParts('2-393 Wellington Cres'), {num: '393', unit: '2', street: 'wellington'});
  assert.deepEqual(addrParts('393 Wellington'), {num: '393', unit: '', street: 'wellington'});
  assert.deepEqual(addrParts('1000-555 Main St'), {num: '555', unit: '1000', street: 'main'});
  assert.equal(addrParts('181/183 Fort St').num, '181');
  assert.equal(addrParts('12 St Anne Rd').street, 'st anne');
  assert.equal(addrParts('Dunning & Hwy 59').num, '');
});

await t('status: a Remove closes the install at "2-393 Wellington" even when it was typed "2-393 Wellington Cres"', () => {
  const fs = mk('For Sale', '2-393 Wellington', 'Addison Herosian', 'Nov 26, 2025', 'NOV 27-HG');
  assert.equal(statusOf(fs), 'onsite');
  assert.equal(statusOf(fs, mk('Remove', '2-393 Wellington Cres', 'Addison Herosian', 'Apr 16, 2026', 'APR 17-RP')), 'completed');
  assert.equal(statusOf(fs, mk('Remove', '393 Wellington', 'Addison Herosian', 'Apr 16, 2026', 'APR 17-RP')), 'completed'); // one side has no unit
});

await t('status: the match stays strict where it matters (other unit, other street, other agent, earlier Remove, not done yet, on hold)', () => {
  const fs = mk('For Sale', '2-393 Wellington', 'Addison Herosian', 'Nov 26, 2025', 'NOV 27-HG');
  const rm = (o = {}) => ({...mk('Remove', '2-393 Wellington Cres', 'Addison Herosian', 'Apr 16, 2026', 'APR 17-RP'), ...o});
  assert.equal(statusOf(fs, rm({address: '3-393 Wellington'})), 'onsite');       // another unit in the building
  assert.equal(statusOf(fs, rm({address: '2-393 Portage Ave'})), 'onsite');      // another street
  assert.equal(statusOf(fs, rm({address: '2-394 Wellington'})), 'onsite');       // another number
  assert.equal(statusOf(fs, rm({agent: 'Someone Else'})), 'onsite');
  assert.equal(statusOf(fs, rm({date: 'Nov 1, 2025'})), 'onsite');               // Remove asked before the install
  assert.equal(statusOf(fs, rm({'driver date': ''})), 'onsite');                 // still in the queue
  assert.equal(statusOf(fs, rm({'driver date': 'HOLD'})), 'onsite');
});

await t('status: small spelling differences in the street still match (checked against real Sheet pairs)', () => {
  for (const [a, b] of [['Prichard', 'Pritchard'], ['Goldenboy', 'Golden'], ['Berryhill', 'Berry'], ['Catherdal', 'Cathedral'], ['Ingersol', 'Ingersoll'], ['Kilarney', 'Killarney'], ['Niagara', 'Niagra'], ['Hazeldall', 'Hazeldell']])
    assert.ok(sameStreet(a.toLowerCase(), b.toLowerCase()), a + ' / ' + b);
  for (const [a, b] of [['wellington', 'portage'], ['main', 'mair'], ['elm', 'elk'], ['henderson', 'hargrave']]) assert.ok(!sameStreet(a, b), a + ' / ' + b);
  const fs = mk('For Rent', '66 Goldenboy Lane', 'Jagraj Singh', 'Sep 21, 2026', 'SEP 22-AB');
  assert.equal(statusOf(fs, mk('Remove', '66 Golden Boy Lane', 'Jagraj Singh', 'Oct 23, 2026', 'OCT 24-AB')), 'completed');
});

await t('Active shows only what is on site; In Queue shows what waits; the Active count excludes the queue', async () => {
  const rows = [mkRow('alice smith', '11 Onsite St', 'For Sale', 'DEC 2-HG', ''), mkRow('alice smith', '22 Waiting Ave', 'For Sale', '', '')];
  const {kv} = setup({users: USERS, rows});
  const a = await (await call(envOf(kv), '/', {cookie: aliceCookie})).text();
  assert.ok(a.includes('11 Onsite St')); assert.ok(!a.includes('22 Waiting Ave'));
  assert.match(a, /Active<span class="ct">1<\/span>/); assert.match(a, /In Queue<span class="ct">1<\/span>/);
  const q = await (await call(envOf(kv), '/queue', {cookie: aliceCookie})).text();
  assert.ok(q.includes('22 Waiting Ave')); assert.ok(!q.includes('11 Onsite St'));
});

console.log(`\n${passed} tests passed`);
