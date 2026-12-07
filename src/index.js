import { adminRoutes } from './admin/routes.js';
import { sameOrigin } from './admin/views.js';
import { adminShell } from './admin/shell.js';
import { LEAFLET_CSS, LEAFLET_JS } from './assets/leaflet.js';
import { SERVICES, SESSION_TTL } from './config.js';
import { geocodeAddress } from './geo/geocode.js';
import { audit, clearFailures, createSession, dbUser, hashPassword, minPassLen, readSession, recordFailure, sessionCookie, tooManyAttempts, verifyPassword } from './shared/auth.js';
import { SHEET_KEY, buildSheetText, getSheetCache, selectRows, sheetHdr } from './shared/cache.js';
import { filesRoute, filesUrl, pickFiles, saveFiles, uploadField } from './shared/files.js';
import { SEC_HEADERS, esc, geoList, geoToken, safeCell, safeEqual } from './shared/security.js';
import { appendRow, getGoogleToken, getSheetData, parseRows, updateUserRow } from './shared/sheets.js';
import { buildRemoveIndex, getStatus, isIgnored } from './shared/status.js';
import { normAddr, sleep, today } from './shared/util.js';
import { icon } from './ui/icons.js';
import { pageShell, renderLogin, renderSetPassword } from './ui/layout.js';
import { onSiteBody, ordersBody } from './ui/orders.js';

export default {
  async fetch(request, env, ctx) {
    const url    = new URL(request.url);
    const html = (body, status = 200) => new Response(body, {status, headers: SEC_HEADERS});
    const KV   = env.WRS_CACHE;

    if (!env.SESSION_SECRET || String(env.SESSION_SECRET).length < 16) {
      return new Response('Server not configured: set the SESSION_SECRET secret (16+ random characters).', {status:500});
    }
    const sess = await readSession(request.headers.get('Cookie'), env.SESSION_SECRET);
    const sessionUser = sess ? sess.u : null;
    const DB = env.DB || null;

    if (url.pathname === '/logout') {
      return new Response('', {status:302, headers:{Location:'/', 'Set-Cookie': sessionCookie('', 0)}});
    }

    if (url.pathname === '/assets/leaflet.js' || url.pathname === '/assets/leaflet.css') {
      const js = url.pathname.endsWith('.js');
      return new Response(js ? LEAFLET_JS : LEAFLET_CSS, {headers: {
        'Content-Type': js ? 'application/javascript;charset=UTF-8' : 'text/css;charset=UTF-8',
        'Cache-Control': 'public, max-age=31536000, immutable',
        'X-Content-Type-Options': 'nosniff',
      }});
    }

    // ── ATTACHED FILES: open with the link (no login), delete only for the admin ──
    if (url.pathname.startsWith('/f/')) {
      const isAdmin = async () => {
        if (!DB || !sessionUser) return false;
        const u = await dbUser(DB, sessionUser);
        return !!(u && u.active && u.role === 'admin' && u.session_version === sess.v);
      };
      try { return await filesRoute(request, env, url, isAdmin, sameOrigin); }
      catch (err) { console.error('wrs-portal files error:', err && err.stack ? err.stack : err); return new Response('Something went wrong. Please try again in a moment.', {status: 500}); }
    }

    // ── GEO: map coordinates for the signs on a user's On Site page (light: no Sheet access) ──
    if (url.pathname === '/geo' && request.method === 'POST') {
      if (!sessionUser) return new Response('[]', {status: 401, headers: {'Content-Type': 'application/json'}});
      let body = {};
      try { body = await request.json(); } catch (e) {}
      const batch = Array.isArray(body.addresses) ? body.addresses.slice(0, 4) : [];
      const list  = geoList(Array.isArray(body.all) ? body.all.slice(0, 400).map(x => String(x || '').slice(0, 200)) : []);
      const good  = typeof body.tok === 'string' && safeEqual(body.tok, await geoToken(env.SESSION_SECRET, sessionUser, list));
      const allowed = new Set(good ? list : []);
      const out = [];
      let live = 0;
      for (const a of batch) {
        const address = String(a || '').slice(0, 200);
        const key = normAddr(address);
        if (!allowed.has(key)) { out.push({address, status: 'skip'}); continue; }
        const kvKey = 'geo3:' + key.slice(0, 200);
        let hit = null;
        try { hit = await KV.get(kvKey, 'json'); } catch (e) {}
        if (hit) { out.push(hit.none ? {address, status: 'none', why: hit.why || ''} : {address, status: 'ok', lat: hit.lat, lng: hit.lng}); continue; }
        if (live >= 2) { out.push({address, status: 'retry'}); continue; }
        if (live > 0) await sleep(1100); // Nominatim allows 1 request per second
        live++;
        const g = await geocodeAddress(address);
        if (g.retry) { out.push({address, status: 'retry'}); continue; }
        try { await KV.put(kvKey, JSON.stringify(g), g.none ? {expirationTtl: 604800} : {}); } catch (e) {}
        out.push(g.none ? {address, status: 'none', why: g.why || ''} : {address, status: 'ok', lat: g.lat, lng: g.lng});
      }
      return new Response(JSON.stringify(out), {headers: {'Content-Type': 'application/json', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff'}});
    }

    // ── ADMIN + MAINTENANCE (D1 only, no Sheet access) ──
    if (DB && (url.pathname === '/maintenance' || url.pathname === '/admin' || url.pathname.startsWith('/admin/'))) {
      try { return await adminRoutes(request, env, ctx, url, sess, DB); }
      catch (err) { console.error('wrs-portal admin error:', err && err.stack ? err.stack : err); return new Response('Something went wrong. Please try again in a moment.', {status: 500}); }
    }

    try {
      const privateKeyB64 = env.GOOGLE_PRIVATE_KEY;
      if (!privateKeyB64) throw new Error('GOOGLE_PRIVATE_KEY not set');

      // ── GET DATA (cache first) ──
      let sheet = /** @type {any} */ (await getSheetCache(KV));
      if (!(sheet && (DB || (sheet.userRows && sheet.userRows.length)))) {
        const token = await getGoogleToken(privateKeyB64);
        const [mainRows, userRows] = await Promise.all([
          getSheetData(token, 'Infinity List'),
          DB ? Promise.resolve([]) : getSheetData(token, 'USERS'),
        ]);
        sheet = {hdr: sheetHdr(mainRows), userRows, mainRows};
        ctx.waitUntil(Promise.resolve().then(() => KV.put(SHEET_KEY, buildSheetText(mainRows, userRows))).catch(() => {}));
      }

      const users   = DB ? [] : parseRows(sheet.userRows);

      // ── LOGIN ──
      if (url.pathname === '/login' && request.method === 'POST') {
        const rlKey    = 'rl:' + (request.headers.get('CF-Connecting-IP') || 'unknown');
        if (await tooManyAttempts(KV, rlKey)) return html(renderLogin('Too many attempts. Please try again in 15 minutes.'), 429);
        const body     = await request.formData();
        const username = (body.get('username')||'').trim();
        const password = (body.get('password')||'').trim();
        let user = null;
        if (DB) {
          const u = await dbUser(DB, username);
          if (u && u.active && await verifyPassword(password, u.password_hash)) user = u;
          else audit(DB, ctx, u, 'login_fail', username.slice(0, 60));
        } else {
          user = users.find(u => u.username && u.password && safeEqual(u.username.toLowerCase(), username.toLowerCase()) && safeEqual(u.password, password));
        }
        if (!user) { await recordFailure(KV, rlKey); return html(renderLogin('Incorrect name or password.')); }
        await clearFailures(KV, rlKey);
        if (DB) {
          ctx.waitUntil(DB.prepare("UPDATE users SET last_login_at = datetime('now'), login_count = login_count + 1 WHERE id = ?1").bind(user.id).run().catch(() => {}));
          audit(DB, ctx, user, 'login', '');
        }
        const val = await createSession(user.username, env.SESSION_SECRET, DB ? user.session_version : 0);
        return new Response('', {status:302, headers:{Location: DB && user.role === 'admin' ? '/admin' : '/', 'Set-Cookie': sessionCookie(val, SESSION_TTL)}});
      }

      let current = null;
      if (sessionUser) {
        if (DB) {
          const u = await dbUser(DB, sessionUser);
          if (u && u.active && u.session_version === sess.v) current = u;
        } else {
          current = users.find(u => u.username && u.username.toLowerCase() === sessionUser.toLowerCase());
        }
      }
      if (!current) return html(renderLogin(''));
      const session = { username: current.username, agent_match: current.agent_match, office: current.office, role: DB ? current.role : 'realtor', maint: !!DB };
      const minLen  = DB ? minPassLen(session.role) : 4;

      // First login (or after an admin reset): the user must choose a new password before anything else.
      if (DB && current.must_change) {
        if (url.pathname === '/set-password' && request.method === 'POST') {
          const body = await request.formData();
          const np = (body.get('new_password') || '').trim(), cf = (body.get('confirm_password') || '').trim();
          const email = (body.get('email') || '').trim().slice(0, 100);
          let err = '';
          if (np !== cf) err = 'The two passwords do not match.';
          else if (np.length < minLen) err = 'Use at least ' + minLen + ' characters.';
          else if (await verifyPassword(np, current.password_hash)) err = 'Choose a different password than the temporary one.';
          else if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) err = 'That email address does not look right.';
          if (err) return html(renderSetPassword(session, err, minLen));
          const ver = current.session_version + 1;
          await DB.prepare('UPDATE users SET password_hash = ?1, must_change = 0, email = ?2, session_version = ?3 WHERE id = ?4')
            .bind(await hashPassword(np), email, ver, current.id).run();
          audit(DB, ctx, current, 'password_set', 'first login');
          return new Response('', {status: 302, headers: {Location: '/', 'Set-Cookie': sessionCookie(await createSession(current.username, env.SESSION_SECRET, ver), SESSION_TTL)}});
        }
        if (url.pathname === '/set-password') return html(renderSetPassword(session, '', minLen));
        return new Response('', {status: 302, headers: {Location: '/set-password'}});
      }
      if (url.pathname === '/set-password') return new Response('', {status: 302, headers: {Location: '/'}});
      // The admin has no signs of their own: the dashboard is their home.
      if (DB && session.role === 'admin' && ['/', '/queue', '/onsite', '/history', '/request'].includes(url.pathname)) return new Response('', {status: 302, headers: {Location: '/admin'}});

      // ── AGENT DATA ──
      const agentKey    = (session.agent_match||'').trim().toLowerCase();
      let aliasKeys = [];
      if (DB) {
        const ar = await DB.prepare('SELECT alias FROM agent_aliases WHERE user_id = ?1').bind(current.id).all();
        aliasKeys = (ar.results || []).map(x => String(x.alias || '').trim().toLowerCase()).filter(Boolean);
      }
      const agentKeys   = [agentKey, ...aliasKeys].filter(Boolean);
      const isMine      = r => { const a = (r.agent||'').toLowerCase(); return agentKeys.some(k => a.includes(k)); };
      const myRows      = agentKeys.length ? selectRows(sheet, agentKeys).filter(isMine) : [];
      const myData      = myRows.filter(r => !isIgnored(r));
      const removeIdx   = agentKeys.length ? buildRemoveIndex(myRows) : new Map();
      const withStatus  = myData.map(r => {
        const driverDate = (r['driver date'] || '').trim();
        const hasD = /\d/.test(driverDate);
        let completed_date = '';
        if (hasD) {
          const parts = driverDate.split(/[-\s]+/);
          const monthDay = parts.slice(0,2).join(' ');
          const yearMatch = (r.date || '').match(/\d{4}/);
          const year = yearMatch ? ' ' + yearMatch[0] : '';
          completed_date = monthDay + year;
        }
        return {...r, _status: getStatus(r, removeIdx), completed_date};
      }).reverse();
      const activeRows  = withStatus.filter(r => r._status === 'queue' || r._status === 'onsite');
      const historyRows = withStatus.filter(r => r._status === 'completed');
      const qCount      = withStatus.filter(r => r._status === 'queue').length;
      const oCount      = withStatus.filter(r => r._status === 'onsite').length;

      const onsiteRows = activeRows.filter(r => r._status === 'onsite');

      // ── NEW REQUEST FORM (also shown again with an error when a file is rejected) ──
      const counts = [qCount, oCount, historyRows.length];
      const requestPage = (ok, err, form, status) => {
        const succ = ok ? '<div class="notice ok" role="status">'+icon('check')+'<span>Request sent. It now appears in your queue.</span></div>' : '';
        const bad  = err ? '<div class="notice err" role="alert">'+icon('alert')+'<span>'+esc(err)+'</span></div>' : '';
        form = form || {};
        const opts = SERVICES.map(s=>'<option'+(form.service===s?' selected':'')+'>'+esc(s)+'</option>').join('');
        const body = '<div class="panel">'+succ+bad
          + '<h2>New service request</h2>'
          + '<div class="sub">Sending as <b>'+esc(session.username)+'</b> &middot; '+esc(session.office)+'</div>'
          + '<form method="POST" action="/submit"'+(env.FILES ? ' enctype="multipart/form-data" data-up' : '')+'>'
          + '<label for="svc">Service</label><select id="svc" name="service" required><option value="">Choose a service</option>'+opts+'</select>'
          + '<label for="adr">Address</label><input id="adr" type="text" name="address" placeholder="e.g. 123 Main Street" maxlength="200" value="'+esc(form.address||'')+'" required />'
          + '<label for="ins">Instructions <span class="opt">(optional)</span></label><textarea id="ins" name="instructions" placeholder="Gate code, placement, anything we should know" rows="4" maxlength="1000" style="resize:vertical">'+esc(form.instructions||'')+'</textarea>'
          + (env.FILES ? uploadField : '')
          + '<button class="btn block" type="submit">Send request</button>'
          + '</form></div>';
        return html(pageShell(session,'request',...counts,body), status);
      };

      // ── SUBMIT ──
      if (url.pathname === '/submit' && request.method === 'POST') {
        const body         = await request.formData();
        const service      = (body.get('service')||'').trim();
        const address      = (body.get('address')||'').trim().slice(0, 200);
        const instructions = (body.get('instructions')||'').trim().slice(0, 1000);
        if (!SERVICES.includes(service) || !address) return new Response('', {status:302, headers:{Location:'/request'}});
        const picked = env.FILES ? pickFiles(body) : [];
        const saved  = picked.length ? await saveFiles(env.FILES, picked, session.username, 'request') : {token: '', count: 0};
        if (saved.error) return requestPage(false, saved.error, {service, address, instructions}, 400);
        const token = await getGoogleToken(privateKeyB64);
        // Column N (Billing) stays empty; column O holds the link to the attached files.
        await appendRow(token, [today(),'','','',safeCell(address),service,safeCell(session.username),safeCell(session.office),safeCell(instructions),'','','','Portal','', saved.token ? filesUrl(url.origin, saved.token) : '']);
        await KV.delete(SHEET_KEY); // invalidate cache
        if (DB) audit(DB, ctx, current, 'request_sent', service + ' | ' + address + (saved.count ? ' | ' + saved.count + ' file(s)' : ''));
        return new Response('', {status:302, headers:{Location:'/request?success=1'}});
      }

      // ── PROFILE UPDATE ──
      if (url.pathname === '/profile' && request.method === 'POST') {
        const body        = await request.formData();
        const currentPass = (body.get('current_password')||'').trim();
        const newPass     = (body.get('new_password')||'').trim();
        const confirmPass = (body.get('confirm_password')||'').trim();
        const newOffice   = (body.get('office')||'').trim().slice(0, 100);
        if (DB) {
          let err = '', newHash = null;
          if (newPass) {
            if (!(await verifyPassword(currentPass, current.password_hash))) err = 'current';
            else if (newPass !== confirmPass) err = 'match';
            else if (newPass.length < minLen) err = 'short';
            else newHash = await hashPassword(newPass);
          }
          if (err) return new Response('', {status:302, headers:{Location:'/profile?error='+err}});
          const ver = newHash ? current.session_version + 1 : current.session_version;
          await DB.prepare('UPDATE users SET office = ?1, password_hash = ?2, session_version = ?3 WHERE id = ?4')
            .bind(newOffice || current.office, newHash || current.password_hash, ver, current.id).run();
          audit(DB, ctx, current, newHash ? 'password_changed' : 'profile_updated', '');
          const hdrs = {Location:'/profile?success=1'};
          if (newHash) hdrs['Set-Cookie'] = sessionCookie(await createSession(current.username, env.SESSION_SECRET, ver), SESSION_TTL);
          return new Response('', {status:302, headers: hdrs});
        }
        const idx         = users.findIndex(u => u.username.toLowerCase()===session.username.toLowerCase());
        if (idx === -1) return new Response('', {status:302, headers:{Location:'/profile?error=user'}});
        const cu = users[idx];
        let err = '', updatedPass = cu.password;
        const updatedOffice = newOffice || cu.office;
        if (newPass) {
          if (!safeEqual(currentPass, cu.password)) err = 'current';
          else if (newPass !== confirmPass) err = 'match';
          else if (newPass.length < 4)     err = 'short';
          else updatedPass = newPass;
        }
        if (err) return new Response('', {status:302, headers:{Location:'/profile?error='+err}});
        const token = await getGoogleToken(privateKeyB64);
        await updateUserRow(token, idx, cu.username, safeCell(updatedPass), cu.agent_match, safeCell(updatedOffice));
        await KV.delete(SHEET_KEY);
        return new Response('', {status:302, headers:{Location:'/profile?success=1'}});
      }

      // ── PAGES ──
      if (url.pathname === '/') {
        return html(pageShell(session,'active',...counts,ordersBody(onsiteRows,'active')));
      }
      if (url.pathname === '/queue') {
        return html(pageShell(session,'queue',...counts,ordersBody(activeRows.filter(r => r._status === 'queue'),'queue')));
      }
      if (url.pathname === '/onsite') {
        const gl = geoList(onsiteRows.map(r => r.address));
        return html(pageShell(session,'onsite',...counts,onSiteBody(onsiteRows, await geoToken(env.SESSION_SECRET, session.username, gl))));
      }
      if (url.pathname === '/history') {
        return html(pageShell(session,'history',...counts,ordersBody(historyRows,'history')));
      }

      if (url.pathname === '/request') return requestPage(url.searchParams.get('success')==='1', '', null, 200);

      if (url.pathname === '/profile') {
        const ok      = url.searchParams.get('success')==='1';
        const errCode = url.searchParams.get('error')||'';
        const errMsgs = {current:'Current password is incorrect.',match:'New passwords do not match.',short:'That password is too short (at least '+minLen+' characters).'};
        const succ = ok ? '<div class="notice ok" role="status">'+icon('check')+'<span>Profile saved.</span></div>' : '';
        const err  = errMsgs[errCode] ? '<div class="notice err" role="alert">'+icon('alert')+'<span>'+esc(errMsgs[errCode])+'</span></div>' : '';
        const body = '<div class="panel">'+succ+err
          + '<h2>My profile</h2>'
          + '<div class="sub">Signed in as <b>'+esc(session.username)+'</b></div>'
          + '<form method="POST" action="/profile">'
          + '<label for="off">Office</label><input id="off" type="text" name="office" value="'+esc(session.office)+'" maxlength="100" />'
          + '<label for="cp">Current password</label><input id="cp" type="password" name="current_password" autocomplete="current-password" />'
          + '<label for="np">New password <span class="opt">(leave blank to keep the current one)</span></label><input id="np" type="password" name="new_password" autocomplete="new-password" />'
          + '<label for="cf">Confirm new password</label><input id="cf" type="password" name="confirm_password" autocomplete="new-password" />'
          + '<button class="btn block dark" type="submit">Save changes</button>'
          + '</form></div>';
        if (DB && session.role === 'admin') {
          const nn = (await DB.prepare("SELECT COUNT(*) AS n FROM maintenance_requests WHERE status = 'new'").bind().first()).n;
          return html(adminShell(session, 'profile', body.replace('<div class="panel">', '<div class="panel" style="max-width:560px">'), nn));
        }
        return html(pageShell(session,'profile',...counts,body));
      }

      return new Response('Not found', {status:404});

    } catch(err) {
      console.error('wrs-portal error:', err && err.stack ? err.stack : err);
      return new Response('Something went wrong. Please try again in a moment.', {status:500});
    }
  }
};
