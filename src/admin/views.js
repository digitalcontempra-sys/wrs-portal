import { esc } from '../shared/security.js';
import { icon } from '../ui/icons.js';
import { pageShell } from '../ui/layout.js';

export const TEMP_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789';
export function tempPassword() {
  const n = TEMP_ALPHABET.length, limit = 256 - (256 % n);
  let out = '';
  while (out.length < 12) {
    for (const b of crypto.getRandomValues(new Uint8Array(24))) if (b < limit && out.length < 12) out += TEMP_ALPHABET[b % n];
  }
  return out;
}
export function fmtStamp(s) {
  if (!s) return 'Never';
  const d = new Date(String(s).replace(' ', 'T') + 'Z');
  if (isNaN(d.getTime())) return esc(s);
  return new Intl.DateTimeFormat('en-US', {timeZone: 'America/Winnipeg', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit'}).format(d);
}
export function parseAliases(text) {
  const seen = new Set(), out = [];
  for (const p of String(text || '').split(/[\n,;]+/)) {
    const a = p.trim().slice(0, 100);
    if (a && !seen.has(a.toLowerCase()) && out.length < 20) { seen.add(a.toLowerCase()); out.push(a); }
  }
  return out;
}
export function sameOrigin(request, url) {
  const o = request.headers.get('Origin');
  if (o) return o === url.origin;
  return request.headers.get('Sec-Fetch-Site') !== 'cross-site';
}

export const ADMIN_MSGS = {
  edited: 'Changes saved.', activated: 'User reactivated.', deactivated: 'User deactivated. They can no longer sign in.',
  resolved: 'Marked as resolved.', reopened: 'Reopened.',
};

export function adminTabs(on, newCount) {
  return '<nav class="atabs" aria-label="Admin sections">'
    + '<a href="/admin"' + (on === 'dash' ? ' class="on" aria-current="page"' : '') + '>Dashboard</a>'
    + '<a href="/admin/users"' + (on === 'users' ? ' class="on" aria-current="page"' : '') + '>Users</a>'
    + '<a href="/admin/maintenance"' + (on === 'maint' ? ' class="on" aria-current="page"' : '') + '>Maintenance' + (newCount ? ' (' + newCount + ')' : '') + '</a></nav>';
}
export const noteHTML = (kind, text) => text ? '<div class="notice ' + kind + '" role="' + (kind === 'err' ? 'alert' : 'status') + '">' + icon(kind === 'err' ? 'alert' : 'check') + '<span>' + esc(text) + '</span></div>' : '';

export function userStatusChip(u) {
  if (!u.active) return '<span class="chip off">Inactive</span>';
  if (u.must_change) return '<span class="chip warn">Must choose password</span>';
  return '<span class="chip ok">Active</span>';
}

export function renderAdminUsers(session, users, aliasMap, q, newCount, note, err, form) {
  form = form || {};
  const rows = users.map(u => {
    const al = (aliasMap.get(u.id) || []);
    return '<tr><td><a href="/admin/users/' + u.id + '"><b>' + esc(u.username) + '</b></a>' + (u.role === 'admin' ? ' <span class="chip blue">Admin</span>' : '') + '</td>'
      + '<td>' + esc(u.office) + '</td>'
      + '<td>' + (u.agent_match ? esc(u.agent_match) : '<span class="muted">none</span>') + (al.length ? '<div class="muted">+ ' + al.map(esc).join(', ') + '</div>' : '') + '</td>'
      + '<td>' + userStatusChip(u) + (u.portal_activo ? ' <span class="chip">Portal on</span>' : '') + '</td>'
      + '<td>' + fmtStamp(u.last_login_at) + '</td><td>' + (u.login_count || 0) + '</td>'
      + '<td><a class="btn ghost sm" href="/admin/users/' + u.id + '">Edit</a></td></tr>';
  }).join('') || '<tr><td colspan="7" class="muted">No users match.</td></tr>';
  const body = '<div class="panel wide">' + adminTabs('users', newCount) + noteHTML('ok', note) + noteHTML('err', err)
    + '<h2>Users</h2><div class="sub">' + users.length + ' shown. Realtors sign in with the name below.</div>'
    + '<details class="newu panel" style="max-width:none;box-shadow:none;border:1px solid var(--line);margin:0 0 18px"' + (err && form.username !== undefined ? ' open' : '') + '><summary>New user</summary>'
    + '<form method="POST" action="/admin/users/create"><div class="grid2">'
    + '<div><label for="nu">Sign-in name</label><input id="nu" name="username" maxlength="60" required value="' + esc(form.username || '') + '"></div>'
    + '<div><label for="no">Office</label><input id="no" name="office" maxlength="100" value="' + esc(form.office || '') + '"></div>'
    + '<div><label for="na">Name in the Sheet <span class="opt">(Agent column)</span></label><input id="na" name="agent_match" maxlength="100" value="' + esc(form.agent_match || '') + '"></div>'
    + '<div><label for="nl">Other names in the Sheet <span class="opt">(one per line)</span></label><textarea id="nl" name="aliases" rows="2" maxlength="600">' + esc(form.aliases || '') + '</textarea></div></div>'
    + '<label class="chk"><input type="checkbox" name="portal_activo" value="1"' + (form.portal_activo ? ' checked' : '') + '> Portal enabled for this realtor</label>'
    + '<button class="btn" type="submit">Create user and show temporary password</button></form></details>'
    + '<form class="searchrow" method="GET" action="/admin/users"><input type="search" name="q" placeholder="Search name, office or Sheet name" value="' + esc(q) + '" aria-label="Search users"><button class="btn dark" type="submit">Search</button></form>'
    + '<div class="tblwrap"><table class="tbl"><thead><tr><th>Name</th><th>Office</th><th>Sheet name</th><th>Status</th><th>Last access</th><th>Logins</th><th></th></tr></thead><tbody>' + rows + '</tbody></table></div></div>';
  return pageShell(session, 'admin', 0, 0, 0, body);
}

export function renderAdminUserEdit(session, u, aliases, isSelf, newCount, note, err) {
  const body = '<div class="panel wide"><p style="margin-bottom:14px"><a href="/admin/users" style="color:var(--quiet)">&larr; All users</a></p>' + noteHTML('ok', note) + noteHTML('err', err)
    + '<h2>' + esc(u.username) + (u.role === 'admin' ? ' <span class="chip blue">Admin</span>' : '') + '</h2>'
    + '<div class="sub">' + userStatusChip(u) + ' &middot; created ' + fmtStamp(u.created_at) + ' &middot; last access ' + fmtStamp(u.last_login_at) + ' &middot; ' + (u.login_count || 0) + ' sign-ins</div>'
    + '<form method="POST" action="/admin/users/' + u.id + '/edit"><div class="grid2">'
    + '<div><label for="eo">Office</label><input id="eo" name="office" maxlength="100" value="' + esc(u.office) + '"></div>'
    + '<div><label for="ea">Name in the Sheet <span class="opt">(Agent column)</span></label><input id="ea" name="agent_match" maxlength="100" value="' + esc(u.agent_match) + '"></div></div>'
    + '<label for="el">Other names in the Sheet <span class="opt">(one per line)</span></label><textarea id="el" name="aliases" rows="3" maxlength="600">' + esc(aliases.join('\n')) + '</textarea>'
    + '<label class="chk"><input type="checkbox" name="portal_activo" value="1"' + (u.portal_activo ? ' checked' : '') + '> Portal enabled for this realtor</label>'
    + '<button class="btn" type="submit">Save changes</button></form>'
    + '<hr style="border:0;border-top:1px solid var(--line);margin:24px 0">'
    + (isSelf ? '<p class="muted">This is your own account. Change your password from Profile; you cannot deactivate yourself.</p>'
      : '<div class="acts">'
        + '<form class="inl" method="POST" action="/admin/users/' + u.id + '/reset" onsubmit="return confirm(\'Create a new temporary password? Their current password and open sessions stop working.\')"><button class="btn ghost" type="submit">Reset password</button></form>'
        + '<form class="inl" method="POST" action="/admin/users/' + u.id + '/active"' + (u.active ? ' onsubmit="return confirm(\'Deactivate this user? They will not be able to sign in.\')"' : '') + '><input type="hidden" name="to" value="' + (u.active ? '0' : '1') + '"><button class="btn ' + (u.active ? 'danger' : '') + '" type="submit">' + (u.active ? 'Deactivate' : 'Reactivate') + '</button></form></div>')
    + '</div>';
  return pageShell(session, 'admin', 0, 0, 0, body);
}

export function renderTempPassword(session, title, username, pw, newCount) {
  const body = '<div class="panel">' + '<h2>' + esc(title) + '</h2>'
    + '<div class="sub">Temporary password for <b>' + esc(username) + '</b>. It is shown only once; copy it now and send it to them yourself.</div>'
    + '<div class="pw">' + esc(pw) + '</div>'
    + '<p class="muted" style="margin-bottom:18px">They will be asked to choose their own password the first time they sign in.</p>'
    + '<a class="btn block dark" href="/admin/users">Back to users</a></div>';
  return pageShell(session, 'admin', 0, 0, 0, body);
}

export function renderMaintInbox(session, rows, filter, counts, note) {
  const f = (key, label) => '<a href="/admin/maintenance?s=' + key + '"' + (filter === key ? ' class="on"' : '') + '>' + label + '</a>';
  const items = rows.map(r => '<div class="msg"><div style="display:flex;justify-content:space-between;gap:10px;flex-wrap:wrap"><div><b>' + esc(r.username) + '</b> <span class="muted">' + fmtStamp(r.ts) + '</span></div>'
    + (r.status === 'new' ? '<span class="chip warn">New</span>' : '<span class="chip ok">Resolved ' + fmtStamp(r.resolved_at) + '</span>') + '</div>'
    + (r.address ? '<div style="margin-top:6px"><span class="muted">Address:</span> ' + esc(r.address) + '</div>' : '')
    + '<div style="margin:6px 0 10px;white-space:pre-wrap">' + esc(r.message) + '</div>'
    + '<form method="POST" action="/admin/maintenance/' + r.id + '/' + (r.status === 'new' ? 'resolve' : 'reopen') + '"><button class="btn ghost sm" type="submit">' + (r.status === 'new' ? 'Mark resolved' : 'Reopen') + '</button></form></div>').join('')
    || '<div class="empty" style="box-shadow:none;padding:30px 0"><h3>Nothing here</h3><p>Maintenance requests from realtors will show up in this list.</p></div>';
  const body = '<div class="panel wide">' + adminTabs('maint', counts.new) + noteHTML('ok', note)
    + '<h2>Maintenance requests</h2><div class="sub">Sent by realtors from their portal.</div>'
    + '<nav class="atabs">' + f('new', 'New (' + counts.new + ')') + f('resolved', 'Resolved (' + counts.resolved + ')') + f('all', 'All') + '</nav>' + items + '</div>';
  return pageShell(session, 'admin', 0, 0, 0, body);
}

export function renderMaintForm(session, ok, err, form) {
  form = form || {};
  const body = '<div class="panel">' + (ok ? noteHTML('ok', 'Request sent. We will take care of it.') : '') + noteHTML('err', err)
    + '<h2>Request maintenance</h2><div class="sub">Sending as <b>' + esc(session.username) + '</b> &middot; ' + esc(session.office) + '</div>'
    + '<form method="POST" action="/maintenance">'
    + '<label for="ma">Address <span class="opt">(optional)</span></label><input id="ma" name="address" maxlength="200" placeholder="e.g. 123 Main Street" value="' + esc(form.address || '') + '">'
    + '<label for="mm">What needs attention?</label><textarea id="mm" name="message" rows="5" maxlength="1000" required style="resize:vertical" placeholder="Tell us what is wrong with the sign or post">' + esc(form.message || '') + '</textarea>'
    + '<button class="btn block" type="submit">Send request</button></form></div>';
  return pageShell(session, 'maintenance', 0, 0, 0, body);
}
