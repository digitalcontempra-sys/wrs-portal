import { pickFiles, saveFiles } from '../shared/files.js';
import { ADMIN_MSGS, parseAliases, renderAdminUserEdit, renderAdminUsers, renderMaintForm, renderMaintInbox, renderTempPassword, sameOrigin, tempPassword } from './views.js';
import { loadDashboard, renderDashboard } from './dashboard.js';
import { loadSigns, parseSignsQuery, querySigns, renderSigns, signsCsv } from './signs.js';
import { countRemovals, loadRemovals, parseRemovalsQuery, queryRemovals, removalsSummary, removalsToCheck, renderRemovals } from './removals.js';
import { audit, dbUser, hashPassword } from '../shared/auth.js';
import { SEC_HEADERS } from '../shared/security.js';
import { renderLogin } from '../ui/layout.js';

export async function adminRoutes(request, env, ctx, url, sess, DB) {
  const html  = (body, status = 200) => new Response(body, {status, headers: SEC_HEADERS});
  const redir = loc => new Response('', {status: 302, headers: {Location: loc}});
  if (!sess) return html(renderLogin(''));
  const me = await dbUser(DB, sess.u);
  if (!me || !me.active || me.session_version !== sess.v) return html(renderLogin(''));
  if (me.must_change) return redir('/set-password');
  const session = {username: me.username, office: me.office, role: me.role, maint: true};
  const post = request.method === 'POST';
  if (post && !sameOrigin(request, url)) return new Response('Forbidden', {status: 403});
  const path = url.pathname;
  const newCount = async () => (await DB.prepare("SELECT COUNT(*) AS n FROM maintenance_requests WHERE status = 'new'").bind().first()).n;

  // ── realtor: Request Maintenance ──
  if (path === '/maintenance') {
    const withFiles = !!env.FILES;
    if (!post) return html(renderMaintForm(session, url.searchParams.get('success') === '1', '', null, withFiles));
    const f = await request.formData();
    const address = String(f.get('address') || '').trim().slice(0, 200), message = String(f.get('message') || '').trim().slice(0, 1000);
    if (!message) return html(renderMaintForm(session, false, 'Please describe what needs attention.', {address}, withFiles), 400);
    const recent = (await DB.prepare("SELECT COUNT(*) AS n FROM maintenance_requests WHERE user_id = ?1 AND ts > datetime('now','-1 hour')").bind(me.id).first()).n;
    if (recent >= 10) return html(renderMaintForm(session, false, 'Too many requests in the last hour. Please try again later.', {address, message}, withFiles), 429);
    const picked = withFiles ? pickFiles(f) : [];
    const saved = picked.length ? await saveFiles(env.FILES, picked, me.username, 'maintenance') : {token: ''};
    if (saved.error) return html(renderMaintForm(session, false, saved.error, {address, message}, withFiles), 400);
    if (saved.token) await DB.prepare('INSERT INTO maintenance_requests (user_id, username, address, message, files) VALUES (?1, ?2, ?3, ?4, ?5)').bind(me.id, me.username, address, message, saved.token).run();
    else await DB.prepare('INSERT INTO maintenance_requests (user_id, username, address, message) VALUES (?1, ?2, ?3, ?4)').bind(me.id, me.username, address, message).run();
    audit(DB, ctx, me, 'maintenance_sent', address + (saved.count ? ' | ' + saved.count + ' file(s)' : ''));
    return redir('/maintenance?success=1');
  }

  // ── admin only from here ──
  if (me.role !== 'admin') return new Response('Not allowed', {status: 403});
  const msgKey = url.searchParams.get('m') || '';
  const note = ADMIN_MSGS[msgKey] || '';

  if (path === '/admin' && !post) {
      const [cache, pu, lm, removals] = await Promise.all([loadDashboard(env), DB.prepare('SELECT COUNT(*) AS n FROM users WHERE active = 1 AND role != \'admin\'').bind().first(),
        DB.prepare("SELECT username, address, message, ts FROM maintenance_requests WHERE status = 'new' ORDER BY ts DESC, id DESC LIMIT 3").bind().all(), removalsSummary(env, DB)]);
      return html(renderDashboard(session, cache, {newMaint: await newCount(), portalUsers: pu.n, latestMaint: lm.results || [], note, removals}, Date.now()));
  }

  if ((path === '/admin/signs' || path === '/admin/signs.csv') && !post) {
    const text = await loadSigns(env);
    const meta = text ? JSON.parse(text.slice(0, text.indexOf('\n'))) : {services: []};
    const query = parseSignsQuery(url, meta.services);
    if (path === '/admin/signs.csv') {
      if (!text) return new Response('The SIGNS tab is not ready yet.', {status: 404});
      const all = querySigns(text, {...query, perPage: 0});
      return new Response(signsCsv(all.items), {headers: {'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': 'attachment; filename="signs-' + query.view + '.csv"', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff'}});
    }
    return html(renderSigns(session, text, query, text ? querySigns(text, query) : {total: 0, items: []}, await newCount(), await removalsToCheck(env, DB)));
  }

  if (path === '/admin/removals' && !post) {
    const [text, signsText] = await Promise.all([loadRemovals(env), loadSigns(env)]);
    let signCounts = null; try { signCounts = JSON.parse(signsText.slice(0, signsText.indexOf('\n'))).counts; } catch (e) { /* no SIGNS tab yet */ }
    let reviewed = new Set(), setup = false;
    try { reviewed = new Set(((await DB.prepare('SELECT key FROM removal_reviews').bind().all()).results || []).map(r => r.key)); } catch (e) { setup = true; }
    const query = parseRemovalsQuery(url);
    return html(renderRemovals(session, text, text ? countRemovals(text, reviewed) : null, query, text && !setup ? queryRemovals(text, reviewed, query) : {total: 0, items: []}, await newCount(), setup, signCounts));
  }
  if ((path === '/admin/removals/review' || path === '/admin/removals/undo') && post) {
    const f = await request.formData(), key = String(f.get('key') || '');
    const back = /^[?][A-Za-z0-9=&%_.+-]*$/.test(String(f.get('back') || '')) ? String(f.get('back')) : '';
    if (/^[0-9a-f]{16}$/.test(key)) {
      if (path.endsWith('/review')) await DB.prepare('INSERT OR IGNORE INTO removal_reviews (key, reviewed_by) VALUES (?1, ?2)').bind(key, me.username).run();
      else await DB.prepare('DELETE FROM removal_reviews WHERE key = ?1').bind(key).run();
      audit(DB, ctx, me, path.endsWith('/review') ? 'removal_reviewed' : 'removal_unreviewed', key);
    }
    return redir('/admin/removals' + back);
  }

  if (path === '/admin/users' && !post) {
    const q = (url.searchParams.get('q') || '').trim().slice(0, 100);
    const like = '%' + q.replace(/[\\%_]/g, c => '\\' + c) + '%';
    const res = q
      ? await DB.prepare("SELECT * FROM users WHERE username LIKE ?1 ESCAPE '\\' OR office LIKE ?1 ESCAPE '\\' OR agent_match LIKE ?1 ESCAPE '\\' ORDER BY username COLLATE NOCASE").bind(like).all()
      : await DB.prepare('SELECT * FROM users ORDER BY username COLLATE NOCASE').bind().all();
    const al = await DB.prepare('SELECT user_id, alias FROM agent_aliases ORDER BY alias').bind().all();
    const aliasMap = new Map();
    for (const a of (al.results || [])) { if (!aliasMap.has(a.user_id)) aliasMap.set(a.user_id, []); aliasMap.get(a.user_id).push(a.alias); }
    return html(renderAdminUsers(session, res.results || [], aliasMap, q, await newCount(), note, ''));
  }

  if (path === '/admin/users/create' && post) {
    const f = await request.formData();
    const form = {username: String(f.get('username') || '').trim(), office: String(f.get('office') || '').trim().slice(0, 100),
      agent_match: String(f.get('agent_match') || '').trim().slice(0, 100), aliases: String(f.get('aliases') || ''), portal_activo: f.get('portal_activo') ? 1 : 0};
    const fail = async msg => {
      const res = await DB.prepare('SELECT * FROM users ORDER BY username COLLATE NOCASE').bind().all();
      return html(renderAdminUsers(session, res.results || [], new Map(), '', await newCount(), '', msg, form), 400);
    };
    if (!/^[^\x00-\x1f<>]{2,60}$/.test(form.username)) return fail('The sign-in name must be 2 to 60 characters and cannot contain < or >.');
    if (await dbUser(DB, form.username)) return fail('A user with that sign-in name already exists.');
    const pw = tempPassword();
    await DB.prepare("INSERT INTO users (username, password_hash, must_change, role, agent_match, office, active, portal_activo, session_version) VALUES (?1, ?2, 1, 'realtor', ?3, ?4, 1, ?5, 1)")
      .bind(form.username, await hashPassword(pw), form.agent_match, form.office, form.portal_activo).run();
    const nu = await dbUser(DB, form.username);
    for (const a of parseAliases(form.aliases)) await DB.prepare('INSERT OR IGNORE INTO agent_aliases (user_id, alias) VALUES (?1, ?2)').bind(nu.id, a).run();
    audit(DB, ctx, me, 'admin_user_created', nu.username);
    return html(renderTempPassword(session, 'User created', nu.username, pw));
  }

  const um = path.match(/^\/admin\/users\/(\d+)(?:\/(edit|active|reset))?$/);
  if (um) {
    const target = await DB.prepare('SELECT * FROM users WHERE id = ?1').bind(parseInt(um[1], 10)).first();
    if (!target) return new Response('Not found', {status: 404});
    const isSelf = target.id === me.id;
    const aliasesOf = async () => ((await DB.prepare('SELECT alias FROM agent_aliases WHERE user_id = ?1 ORDER BY alias').bind(target.id).all()).results || []).map(x => x.alias);
    if (!um[2] && !post) return html(renderAdminUserEdit(session, target, await aliasesOf(), isSelf, await newCount(), note, ''));
    if (um[2] === 'edit' && post) {
      const f = await request.formData();
      const office = String(f.get('office') || '').trim().slice(0, 100), am = String(f.get('agent_match') || '').trim().slice(0, 100);
      await DB.prepare('UPDATE users SET office = ?1, agent_match = ?2, portal_activo = ?3 WHERE id = ?4').bind(office, am, f.get('portal_activo') ? 1 : 0, target.id).run();
      await DB.prepare('DELETE FROM agent_aliases WHERE user_id = ?1').bind(target.id).run();
      for (const a of parseAliases(f.get('aliases'))) await DB.prepare('INSERT OR IGNORE INTO agent_aliases (user_id, alias) VALUES (?1, ?2)').bind(target.id, a).run();
      audit(DB, ctx, me, 'admin_user_edited', target.username);
      return redir('/admin/users/' + target.id + '?m=edited');
    }
    if (um[2] === 'active' && post) {
      if (isSelf) return html(renderAdminUserEdit(session, target, await aliasesOf(), true, 0, '', 'You cannot deactivate your own account.'), 400);
      const f = await request.formData();
      const to = f.get('to') === '1' ? 1 : 0;
      await DB.prepare('UPDATE users SET active = ?1, session_version = session_version + 1 WHERE id = ?2').bind(to, target.id).run();
      audit(DB, ctx, me, to ? 'admin_user_reactivated' : 'admin_user_deactivated', target.username);
      return redir('/admin/users/' + target.id + '?m=' + (to ? 'activated' : 'deactivated'));
    }
    if (um[2] === 'reset' && post) {
      if (isSelf) return html(renderAdminUserEdit(session, target, await aliasesOf(), true, 0, '', 'Use Profile to change your own password.'), 400);
      const pw = tempPassword();
      await DB.prepare('UPDATE users SET password_hash = ?1, must_change = 1, session_version = session_version + 1 WHERE id = ?2').bind(await hashPassword(pw), target.id).run();
      audit(DB, ctx, me, 'admin_password_reset', target.username);
      return html(renderTempPassword(session, 'Password reset', target.username, pw));
    }
    return new Response('Not found', {status: 404});
  }

  if (path === '/admin/maintenance' && !post) {
    const s = ['new', 'resolved', 'all'].includes(url.searchParams.get('s')) ? url.searchParams.get('s') : 'new';
    const res = s === 'all' ? await DB.prepare('SELECT * FROM maintenance_requests ORDER BY ts DESC, id DESC LIMIT 200').bind().all()
      : await DB.prepare('SELECT * FROM maintenance_requests WHERE status = ?1 ORDER BY ts DESC, id DESC LIMIT 200').bind(s).all();
    const c = await DB.prepare("SELECT SUM(status = 'new') AS n, SUM(status = 'resolved') AS r FROM maintenance_requests").bind().first();
    return html(renderMaintInbox(session, res.results || [], s, {new: c.n || 0, resolved: c.r || 0}, note));
  }
  const mm = path.match(/^\/admin\/maintenance\/(\d+)\/(resolve|reopen)$/);
  if (mm && post) {
    const resolve = mm[2] === 'resolve';
    await DB.prepare(resolve ? "UPDATE maintenance_requests SET status = 'resolved', resolved_at = datetime('now') WHERE id = ?1" : "UPDATE maintenance_requests SET status = 'new', resolved_at = NULL WHERE id = ?1").bind(parseInt(mm[1], 10)).run();
    audit(DB, ctx, me, resolve ? 'maintenance_resolved' : 'maintenance_reopened', mm[1]);
    return redir('/admin/maintenance?s=' + (resolve ? 'new' : 'resolved') + '&m=' + (resolve ? 'resolved' : 'reopened'));
  }
  return new Response('Not found', {status: 404});
}
