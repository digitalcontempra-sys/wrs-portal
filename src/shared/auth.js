import { LOGIN_WINDOW, MAX_LOGIN_FAILS, SESSION_TTL } from '../config.js';
import { enc, fromB64url, hmacKey, safeEqual, toB64url } from './security.js';

// ── PASSWORDS (stored as PBKDF2 hashes in D1) ───────────────
export const HASH_ITER = 20000;
export const b64e = u8 => btoa(String.fromCharCode(...u8));
export const b64d = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
export async function pbkdf2(pw, salt, iter) {
  const key = await crypto.subtle.importKey('raw', enc.encode(pw), 'PBKDF2', false, ['deriveBits']);
  return new Uint8Array(await crypto.subtle.deriveBits({name: 'PBKDF2', hash: 'SHA-256', salt, iterations: iter}, key, 256));
}
export async function hashPassword(pw) {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  return 'pbkdf2$sha256$' + HASH_ITER + '$' + b64e(salt) + '$' + b64e(await pbkdf2(pw, salt, HASH_ITER));
}
export async function verifyPassword(pw, stored) {
  const p = String(stored || '').split('$');
  if (p.length !== 5 || p[0] !== 'pbkdf2') return false;
  const iter = parseInt(p[2], 10);
  if (!(iter >= 1000 && iter <= 100000)) return false;
  try { return safeEqual(b64e(await pbkdf2(pw, b64d(p[3]), iter)), p[4]); } catch (e) { return false; }
}
export const minPassLen = role => role === 'admin' ? 12 : 8;

// ── D1 (users database). When the DB binding is missing the portal falls back to the USERS sheet. ──
export async function dbUser(DB, username) {
  return await DB.prepare('SELECT * FROM users WHERE username = ?1').bind(String(username)).first();
}
export function audit(DB, ctx, user, action, detail) {
  try {
    ctx.waitUntil(DB.prepare('INSERT INTO audit_log (user_id, username, action, detail) VALUES (?1, ?2, ?3, ?4)')
      .bind(user ? user.id : null, user ? user.username : '', action, String(detail || '').slice(0, 300)).run().catch(() => {}));
  } catch (e) {}
}

// Session = signed cookie holding only the username, the session version and an expiry.
// Office and agent_match are always re-read from the USERS sheet, never from the cookie.
export async function createSession(username, secret, ver) {
  const payload = toB64url(enc.encode(JSON.stringify({u: username, v: ver || 0, exp: Math.floor(Date.now() / 1000) + SESSION_TTL})));
  const sig = await crypto.subtle.sign('HMAC', await hmacKey(secret), enc.encode(payload));
  return payload + '.' + toB64url(new Uint8Array(sig));
}

export async function readSession(cookieHeader, secret) {
  const m = (cookieHeader || '').match(/(?:^|;\s*)wrs_session=([^;]+)/);
  if (!m) return null;
  const [payload, sig] = m[1].split('.');
  if (!payload || !sig) return null;
  try {
    const ok = await crypto.subtle.verify('HMAC', await hmacKey(secret), fromB64url(sig), enc.encode(payload));
    if (!ok) return null;
    const data = JSON.parse(new TextDecoder().decode(fromB64url(payload)));
    if (!data.u || !data.exp || data.exp < Date.now() / 1000) return null;
    return {u: String(data.u), v: data.v || 0};
  } catch (e) {
    return null;
  }
}

export function sessionCookie(value, maxAge) {
  return `wrs_session=${value}; Max-Age=${maxAge}; Path=/; HttpOnly; Secure; SameSite=Lax`;
}

// Login throttling per IP (KV is eventually consistent, so this is approximate).
export async function tooManyAttempts(kv, key) {
  try { return parseInt((await kv.get(key)) || '0', 10) >= MAX_LOGIN_FAILS; } catch (e) { return false; }
}
export async function recordFailure(kv, key) {
  try {
    const n = parseInt((await kv.get(key)) || '0', 10) + 1;
    await kv.put(key, String(n), {expirationTtl: LOGIN_WINDOW});
  } catch (e) {}
}
export async function clearFailures(kv, key) {
  try { await kv.delete(key); } catch (e) {}
}
