import { SEC_HEADERS, esc } from './security.js';

// Attachments live in the R2 bucket bound as FILES. Each request gets one random token (32 URL-safe characters);
// its files are stored as "<token>/1", "<token>/2"... and shown on one page, /f/<token>. The token is the only key,
// so a link works without a login (the Sheet team opens it from column O) but cannot be guessed.
// A lifecycle rule on the bucket deletes everything after 60 days.
export const MAX_FILES = 3;
export const MAX_BYTES = 10 * 1024 * 1024;
export const FILE_ACCEPT = 'image/jpeg,image/png,image/webp,application/pdf';
export const TOKEN_RE = /^[A-Za-z0-9_-]{32}$/;

const b64url = bytes => btoa(String.fromCharCode(...bytes)).replace(/=/g, '').replace(/\+/g, '-').replace(/\//g, '_');
export const newToken = () => b64url(crypto.getRandomValues(new Uint8Array(24)));
export const filesUrl = (origin, token) => origin + '/f/' + token;

// Real type from the first bytes, never from what the browser says.
export function sniff(b) {
  const at = (i, s) => [...s].every((c, k) => b[i + k] === c.charCodeAt(0));
  if (b[0] === 0xFF && b[1] === 0xD8 && b[2] === 0xFF) return {type: 'image/jpeg', ext: 'jpg'};
  if (b[0] === 0x89 && at(1, 'PNG')) return {type: 'image/png', ext: 'png'};
  if (at(0, 'RIFF') && at(8, 'WEBP')) return {type: 'image/webp', ext: 'webp'};
  if (at(0, '%PDF-')) return {type: 'application/pdf', ext: 'pdf'};
  return null;
}

// Letters, digits, space and . _ - only; the real extension is always the one we detected.
export function safeName(name, ext) {
  const base = String(name || '').replace(/\.[A-Za-z0-9]{1,5}$/, '').replace(/[^\p{L}\p{N} ._-]/gu, '').trim().slice(0, 50) || 'file';
  return base + '.' + ext;
}

// Uploaded files from a form: real files only, empty file inputs are ignored.
export const pickFiles = form => form.getAll('files').filter(f => f && typeof f === 'object' && typeof f.arrayBuffer === 'function' && f.size > 0);

// Returns {token, count} or {error}. Nothing is stored unless every file passes.
export async function saveFiles(bucket, list, owner, kind) {
  if (!list.length) return {token: '', count: 0};
  if (list.length > MAX_FILES) return {error: 'You can attach up to ' + MAX_FILES + ' files.'};
  const checked = [];
  for (const f of list) {
    if (f.size > MAX_BYTES) return {error: 'Each file must be 10 MB or smaller.'};
    const buf = await f.arrayBuffer();
    const t = sniff(new Uint8Array(buf.slice(0, 16)));
    if (!t) return {error: 'Only photos (JPG, PNG, WebP) and PDF files can be attached.'};
    checked.push({buf, t, name: safeName(f.name, t.ext)});
  }
  const token = newToken();
  for (let i = 0; i < checked.length; i++) {
    const c = checked[i];
    await bucket.put(token + '/' + (i + 1), c.buf, {httpMetadata: {contentType: c.t.type}, customMetadata: {name: c.name, type: c.t.type, owner: String(owner).slice(0, 80), kind}});
  }
  return {token, count: checked.length};
}

export async function listFiles(bucket, token) {
  const out = [], res = await bucket.list({prefix: token + '/', include: ['customMetadata']});
  for (const o of res.objects || []) {
    const m = o.customMetadata || {};
    out.push({n: o.key.slice(token.length + 1), name: m.name || 'file', type: m.type || '', size: o.size, owner: m.owner || ''});
  }
  return out.sort((a, b) => Number(a.n) - Number(b.n));
}

export async function deleteFiles(bucket, token) {
  const keys = (await bucket.list({prefix: token + '/'})).objects.map(o => o.key);
  if (keys.length) await bucket.delete(keys);
  return keys.length;
}

const kb = n => n >= 1048576 ? (n / 1048576).toFixed(1) + ' MB' : Math.max(1, Math.round(n / 1024)) + ' KB';
const PAGE_CSS = 'body{margin:0;font:15px/1.45 system-ui,-apple-system,Segoe UI,Roboto,sans-serif;background:#0b1530;color:#1d1d1f}main{max-width:760px;margin:0 auto;padding:28px 16px}'
  + '.p{background:#fff;border-radius:20px;padding:24px;box-shadow:0 14px 34px rgba(0,0,0,.3)}h1{margin:0 0 4px;font-size:21px}.s{color:#6e6e73;margin:0 0 18px;font-size:13.5px}'
  + '.f{border-top:1px solid #eceef3;padding:14px 0}.f:first-of-type{border-top:0}.f img{display:block;max-width:100%;max-height:520px;border-radius:12px;margin:8px 0;border:1px solid #e6e8ee}'
  + 'a{color:#1D4ED8;font-weight:600;text-decoration:none}.m{color:#6e6e73;font-size:12.5px}.empty{padding:26px 0;text-align:center;color:#3a3a3c}'
  + 'button{font:inherit;font-weight:600;border:0;border-radius:999px;padding:9px 18px;background:#b42318;color:#fff;cursor:pointer;margin-top:16px}';

export function renderFilesPage(token, files, isAdmin) {
  const items = files.map(f => {
    const href = '/f/' + token + '/' + esc(f.n);
    return '<div class="f"><a href="' + href + '" target="_blank" rel="noopener">' + esc(f.name) + '</a> <span class="m">' + esc(kb(f.size)) + '</span>'
      + (f.type.startsWith('image/') ? '<a href="' + href + '" target="_blank" rel="noopener"><img src="' + href + '" alt="' + esc(f.name) + '" loading="lazy"></a>' : '') + '</div>';
  }).join('');
  const who = files[0] && files[0].owner ? ' Sent by ' + esc(files[0].owner) + '.' : '';
  const body = files.length
    ? '<h1>Attached files</h1><p class="s">' + files.length + (files.length === 1 ? ' file.' : ' files.') + who + ' Files are kept for 60 days.</p>' + items
      + (isAdmin ? '<form method="POST" action="/f/' + token + '/delete" onsubmit="return confirm(\'Delete these files now? This cannot be undone.\')"><button type="submit">Delete these files</button></form>' : '')
    : '<h1>Attached files</h1><div class="empty">These files are no longer available. Files are kept for 60 days, or they were deleted.</div>';
  return '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>Attached files</title><style>' + PAGE_CSS + '</style></head><body><main><div class="p">' + body + '</div></main></body></html>';
}

// /f/<token>            page with every file
// /f/<token>/<n>        one file
// POST /f/<token>/delete  admin only
export async function filesRoute(request, env, url, isAdmin, sameOrigin) {
  const m = /^\/f\/([A-Za-z0-9_-]{32})(?:\/(\d|delete))?$/.exec(url.pathname);
  if (!m || !env.FILES) return new Response('Not found', {status: 404});
  const token = m[1], part = m[2];
  const hdrs = {...SEC_HEADERS, 'Referrer-Policy': 'no-referrer', 'X-Robots-Tag': 'noindex'};
  if (part === 'delete') {
    if (request.method !== 'POST' || !sameOrigin(request, url)) return new Response('Forbidden', {status: 403});
    if (!(await isAdmin())) return new Response('Not allowed', {status: 403});
    await deleteFiles(env.FILES, token);
    return new Response('', {status: 302, headers: {Location: '/f/' + token}});
  }
  if (request.method !== 'GET') return new Response('Method not allowed', {status: 405});
  if (part) {
    const o = await env.FILES.get(token + '/' + part);
    if (!o) return new Response('Not found', {status: 404, headers: {'Cache-Control': 'no-store'}});
    const meta = o.customMetadata || {}, type = (o.httpMetadata && o.httpMetadata.contentType) || meta.type || 'application/octet-stream';
    return new Response(o.body, {headers: {
      'Content-Type': type, 'Content-Disposition': 'inline; filename="' + String(meta.name || 'file').replace(/[^A-Za-z0-9._-]/g, '_') + '"',
      'X-Content-Type-Options': 'nosniff', 'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'", 'Referrer-Policy': 'no-referrer',
      'Cache-Control': 'private, max-age=300', 'X-Robots-Tag': 'noindex'}});
  }
  const files = await listFiles(env.FILES, token);
  return new Response(renderFilesPage(token, files, files.length ? await isAdmin() : false), {headers: hdrs});
}

// Small script for the two forms: shrinks photos in the browser before sending (keeps uploads small and fast).
// The form still works without it; the server checks everything again.
export const UPLOAD_JS = '(function(){var f=document.querySelector("form[data-up]");if(!f)return;var inp=f.querySelector("input[type=file]"),out=f.querySelector(".upl");'
  + 'function names(){out.textContent=inp.files.length?Array.prototype.map.call(inp.files,function(x){return x.name}).join(", "):""}inp.addEventListener("change",function(){if(inp.files.length>3){inp.value="";out.textContent="Up to 3 files.";return}names()});'
  + 'function shrink(file){return new Promise(function(ok){if(!/^image\\/(jpeg|png|webp)$/.test(file.type)||file.size<400000)return ok(file);var im=new Image(),u=URL.createObjectURL(file);im.onload=function(){var s=Math.min(1,1600/Math.max(im.width,im.height)),c=document.createElement("canvas");c.width=Math.round(im.width*s);c.height=Math.round(im.height*s);c.getContext("2d").drawImage(im,0,0,c.width,c.height);c.toBlob(function(b){URL.revokeObjectURL(u);ok(b&&b.size<file.size?new File([b],file.name.replace(/\\.\\w+$/,"")+".jpg",{type:"image/jpeg"}):file)},"image/jpeg",0.82)};im.onerror=function(){ok(file)};im.src=u})}'
  + 'f.addEventListener("submit",function(e){if(!inp.files.length||!window.FormData||!window.fetch)return;e.preventDefault();var btn=f.querySelector("button[type=submit]");btn.disabled=true;btn.textContent="Sending...";'
  + 'Promise.all(Array.prototype.map.call(inp.files,shrink)).then(function(list){var fd=new FormData(f);fd.delete("files");list.forEach(function(x){fd.append("files",x,x.name)});return fetch(f.action,{method:"POST",body:fd,credentials:"same-origin"})})'
  + '.then(function(r){if(r.redirected){location.href=r.url;return}return r.text().then(function(t){document.open();document.write(t);document.close()})}).catch(function(){btn.disabled=false;btn.textContent="Send request";out.textContent="Could not send. Check your connection and try again."})})})();';

// The file field shown in both forms (only when the bucket is connected).
export const uploadField = '<label for="fl">Files <span class="opt">(optional, up to 3 photos or PDFs, 10 MB each)</span></label>'
  + '<input id="fl" type="file" name="files" accept="' + FILE_ACCEPT + '" multiple><div class="upl muted" aria-live="polite"></div><script>' + UPLOAD_JS + '</script>';
