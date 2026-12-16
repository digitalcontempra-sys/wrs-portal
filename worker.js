// GENERATED FILE - do not edit. Edit the files in src/ and run: npm run build

// src/shared/util.js
function today() {
  const p = new Intl.DateTimeFormat("en-US", { timeZone: "America/Winnipeg", month: "short", day: "numeric", year: "numeric" }).formatToParts(/* @__PURE__ */ new Date());
  const g = (t) => (p.find((x) => x.type === t) || {}).value;
  return `${g("month")} ${g("day")} ${g("year")}`;
}
function normAddr(a) {
  return String(a || "").toLowerCase().replace(/\s+/g, " ").trim();
}
var sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// src/shared/security.js
var enc = new TextEncoder();
var SEC_HEADERS = {
  "Content-Type": "text/html;charset=UTF-8",
  "Cache-Control": "no-store",
  "X-Content-Type-Options": "nosniff",
  "X-Frame-Options": "DENY",
  "Referrer-Policy": "strict-origin-when-cross-origin",
  "Content-Security-Policy": "default-src 'none'; img-src 'self' data: https://tile.openstreetmap.org; style-src 'self' 'unsafe-inline'; font-src data:; script-src 'self' 'unsafe-inline'; connect-src 'self'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'"
};
function esc(s) {
  return String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
}
function safeCell(v) {
  const s = String(v ?? "");
  return /^[=+\-@]/.test(s) ? "'" + s : s;
}
function jsonForScript(v) {
  return JSON.stringify(v).replace(/</g, "\\u003c").replace(/>/g, "\\u003e").replace(/&/g, "\\u0026").split(String.fromCharCode(8232)).join("\\u2028").split(String.fromCharCode(8233)).join("\\u2029");
}
function safeEqual(a, b) {
  const x = enc.encode(String(a ?? ""));
  const y = enc.encode(String(b ?? ""));
  let diff = x.length ^ y.length;
  const n = Math.max(x.length, y.length);
  for (let i = 0; i < n; i++) diff |= (x[i] ?? 0) ^ (y[i] ?? 0);
  return diff === 0;
}
function toB64url(bytes) {
  let s = "";
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/=/g, "").replace(/\+/g, "-").replace(/\//g, "_");
}
function fromB64url(str) {
  const b64 = str.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((str.length + 3) % 4);
  return Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
}
function hmacKey(secret) {
  return crypto.subtle.importKey("raw", enc.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign", "verify"]);
}
function geoList(arr) {
  return [...new Set(arr.map(normAddr))].sort();
}
async function geoToken(secret, username, list) {
  const sig = await crypto.subtle.sign("HMAC", await hmacKey(secret), enc.encode("geo|" + username + "|" + list.join("\n")));
  return toB64url(new Uint8Array(sig));
}

// src/shared/files.js
var MAX_FILES = 3;
var MAX_BYTES = 10 * 1024 * 1024;
var FILE_ACCEPT = "image/jpeg,image/png,image/webp,application/pdf";
var TOKEN_RE = /^[A-Za-z0-9_-]{32}$/;
var b64url = (bytes) => btoa(String.fromCharCode(...bytes)).replace(/=/g, "").replace(/\+/g, "-").replace(/\//g, "_");
var newToken = () => b64url(crypto.getRandomValues(new Uint8Array(24)));
var filesUrl = (origin, token) => origin + "/f/" + token;
function sniff(b) {
  const at = (i, s) => [...s].every((c, k) => b[i + k] === c.charCodeAt(0));
  if (b[0] === 255 && b[1] === 216 && b[2] === 255) return { type: "image/jpeg", ext: "jpg" };
  if (b[0] === 137 && at(1, "PNG")) return { type: "image/png", ext: "png" };
  if (at(0, "RIFF") && at(8, "WEBP")) return { type: "image/webp", ext: "webp" };
  if (at(0, "%PDF-")) return { type: "application/pdf", ext: "pdf" };
  return null;
}
function safeName(name, ext) {
  const base = String(name || "").replace(/\.[A-Za-z0-9]{1,5}$/, "").replace(/[^\p{L}\p{N} ._-]/gu, "").trim().slice(0, 50) || "file";
  return base + "." + ext;
}
var pickFiles = (form) => form.getAll("files").filter((f) => f && typeof f === "object" && typeof f.arrayBuffer === "function" && f.size > 0);
async function saveFiles(bucket, list, owner, kind) {
  if (!list.length) return { token: "", count: 0 };
  if (list.length > MAX_FILES) return { error: "You can attach up to " + MAX_FILES + " files." };
  const checked = [];
  for (const f of list) {
    if (f.size > MAX_BYTES) return { error: "Each file must be 10 MB or smaller." };
    const buf = await f.arrayBuffer();
    const t = sniff(new Uint8Array(buf.slice(0, 16)));
    if (!t) return { error: "Only photos (JPG, PNG, WebP) and PDF files can be attached." };
    checked.push({ buf, t, name: safeName(f.name, t.ext) });
  }
  const token = newToken();
  for (let i = 0; i < checked.length; i++) {
    const c = checked[i];
    await bucket.put(token + "/" + (i + 1), c.buf, { httpMetadata: { contentType: c.t.type }, customMetadata: { name: c.name, type: c.t.type, owner: String(owner).slice(0, 80), kind } });
  }
  return { token, count: checked.length };
}
async function listFiles(bucket, token) {
  const out = [], res = await bucket.list({ prefix: token + "/", include: ["customMetadata"] });
  for (const o of res.objects || []) {
    const m = o.customMetadata || {};
    out.push({ n: o.key.slice(token.length + 1), name: m.name || "file", type: m.type || "", size: o.size, owner: m.owner || "" });
  }
  return out.sort((a, b) => Number(a.n) - Number(b.n));
}
async function deleteFiles(bucket, token) {
  const keys = (await bucket.list({ prefix: token + "/" })).objects.map((o) => o.key);
  if (keys.length) await bucket.delete(keys);
  return keys.length;
}
var kb = (n) => n >= 1048576 ? (n / 1048576).toFixed(1) + " MB" : Math.max(1, Math.round(n / 1024)) + " KB";
var PAGE_CSS = "body{margin:0;font:15px/1.45 system-ui,-apple-system,Segoe UI,Roboto,sans-serif;background:#0b1530;color:#1d1d1f}main{max-width:760px;margin:0 auto;padding:28px 16px}.p{background:#fff;border-radius:20px;padding:24px;box-shadow:0 14px 34px rgba(0,0,0,.3)}h1{margin:0 0 4px;font-size:21px}.s{color:#6e6e73;margin:0 0 18px;font-size:13.5px}.f{border-top:1px solid #eceef3;padding:14px 0}.f:first-of-type{border-top:0}.f img{display:block;max-width:100%;max-height:520px;border-radius:12px;margin:8px 0;border:1px solid #e6e8ee}a{color:#1D4ED8;font-weight:600;text-decoration:none}.m{color:#6e6e73;font-size:12.5px}.empty{padding:26px 0;text-align:center;color:#3a3a3c}button{font:inherit;font-weight:600;border:0;border-radius:999px;padding:9px 18px;background:#b42318;color:#fff;cursor:pointer;margin-top:16px}";
function renderFilesPage(token, files, isAdmin) {
  const items = files.map((f) => {
    const href = "/f/" + token + "/" + esc(f.n);
    return '<div class="f"><a href="' + href + '" target="_blank" rel="noopener">' + esc(f.name) + '</a> <span class="m">' + esc(kb(f.size)) + "</span>" + (f.type.startsWith("image/") ? '<a href="' + href + '" target="_blank" rel="noopener"><img src="' + href + '" alt="' + esc(f.name) + '" loading="lazy"></a>' : "") + "</div>";
  }).join("");
  const who = files[0] && files[0].owner ? " Sent by " + esc(files[0].owner) + "." : "";
  const body = files.length ? '<h1>Attached files</h1><p class="s">' + files.length + (files.length === 1 ? " file." : " files.") + who + " Files are kept for 60 days.</p>" + items + (isAdmin ? '<form method="POST" action="/f/' + token + `/delete" onsubmit="return confirm('Delete these files now? This cannot be undone.')"><button type="submit">Delete these files</button></form>` : "") : '<h1>Attached files</h1><div class="empty">These files are no longer available. Files are kept for 60 days, or they were deleted.</div>';
  return '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>Attached files</title><style>' + PAGE_CSS + '</style></head><body><main><div class="p">' + body + "</div></main></body></html>";
}
async function filesRoute(request, env, url, isAdmin, sameOrigin2) {
  const m = /^\/f\/([A-Za-z0-9_-]{32})(?:\/(\d|delete))?$/.exec(url.pathname);
  if (!m || !env.FILES) return new Response("Not found", { status: 404 });
  const token = m[1], part = m[2];
  const hdrs = { ...SEC_HEADERS, "Referrer-Policy": "no-referrer", "X-Robots-Tag": "noindex" };
  if (part === "delete") {
    if (request.method !== "POST" || !sameOrigin2(request, url)) return new Response("Forbidden", { status: 403 });
    if (!await isAdmin()) return new Response("Not allowed", { status: 403 });
    await deleteFiles(env.FILES, token);
    return new Response("", { status: 302, headers: { Location: "/f/" + token } });
  }
  if (request.method !== "GET") return new Response("Method not allowed", { status: 405 });
  if (part) {
    const o = await env.FILES.get(token + "/" + part);
    if (!o) return new Response("Not found", { status: 404, headers: { "Cache-Control": "no-store" } });
    const meta = o.customMetadata || {}, type = o.httpMetadata && o.httpMetadata.contentType || meta.type || "application/octet-stream";
    return new Response(o.body, { headers: {
      "Content-Type": type,
      "Content-Disposition": 'inline; filename="' + String(meta.name || "file").replace(/[^A-Za-z0-9._-]/g, "_") + '"',
      "X-Content-Type-Options": "nosniff",
      "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'",
      "Referrer-Policy": "no-referrer",
      "Cache-Control": "private, max-age=300",
      "X-Robots-Tag": "noindex"
    } });
  }
  const files = await listFiles(env.FILES, token);
  return new Response(renderFilesPage(token, files, files.length ? await isAdmin() : false), { headers: hdrs });
}
var UPLOAD_JS = '(function(){var f=document.querySelector("form[data-up]");if(!f)return;var inp=f.querySelector("input[type=file]"),out=f.querySelector(".upl");function names(){out.textContent=inp.files.length?Array.prototype.map.call(inp.files,function(x){return x.name}).join(", "):""}inp.addEventListener("change",function(){if(inp.files.length>3){inp.value="";out.textContent="Up to 3 files.";return}names()});function shrink(file){return new Promise(function(ok){if(!/^image\\/(jpeg|png|webp)$/.test(file.type)||file.size<400000)return ok(file);var im=new Image(),u=URL.createObjectURL(file);im.onload=function(){var s=Math.min(1,1600/Math.max(im.width,im.height)),c=document.createElement("canvas");c.width=Math.round(im.width*s);c.height=Math.round(im.height*s);c.getContext("2d").drawImage(im,0,0,c.width,c.height);c.toBlob(function(b){URL.revokeObjectURL(u);ok(b&&b.size<file.size?new File([b],file.name.replace(/\\.\\w+$/,"")+".jpg",{type:"image/jpeg"}):file)},"image/jpeg",0.82)};im.onerror=function(){ok(file)};im.src=u})}f.addEventListener("submit",function(e){if(!inp.files.length||!window.FormData||!window.fetch)return;e.preventDefault();var btn=f.querySelector("button[type=submit]");btn.disabled=true;btn.textContent="Sending...";Promise.all(Array.prototype.map.call(inp.files,shrink)).then(function(list){var fd=new FormData(f);fd.delete("files");list.forEach(function(x){fd.append("files",x,x.name)});return fetch(f.action,{method:"POST",body:fd,credentials:"same-origin"})}).then(function(r){if(r.redirected){location.href=r.url;return}return r.text().then(function(t){document.open();document.write(t);document.close()})}).catch(function(){btn.disabled=false;btn.textContent="Send request";out.textContent="Could not send. Check your connection and try again."})})})();';
var uploadField = '<label for="fl">Files <span class="opt">(optional, up to 3 photos or PDFs, 10 MB each)</span></label><input id="fl" type="file" name="files" accept="' + FILE_ACCEPT + '" multiple><div class="upl muted" aria-live="polite"></div><script>' + UPLOAD_JS + "<\/script>";

// src/ui/icons.js
var ICONS = {
  pin: '<path d="M12 21s-7-5.6-7-11a7 7 0 0 1 14 0c0 5.4-7 11-7 11z"/><circle cx="12" cy="10" r="2.5"/>',
  home: '<path d="M4 11l8-7 8 7"/><path d="M6 10v10h12V10"/><path d="M10 20v-5h4v5"/>',
  sign: '<rect x="4" y="3" width="16" height="9" rx="2"/><path d="M12 12v9"/><path d="M8 21h8"/>',
  badge: '<circle cx="12" cy="12" r="9"/><path d="M8 12.5l3 3 5-6"/>',
  wrench: '<path d="M14.5 6.5a4 4 0 0 0 4.9 4.9L20 12l-3 3-1-1-8.5 8.5a2 2 0 0 1-3-3L13 11l-1-1 3-3z"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  clip: '<path d="M20 11.5l-8 8a5 5 0 0 1-7-7l8.5-8.5a3.3 3.3 0 0 1 4.7 4.7L9.7 17.2a1.7 1.7 0 0 1-2.4-2.4l7.4-7.4"/>',
  minus: '<circle cx="12" cy="12" r="9"/><path d="M8 12h8"/>',
  swap: '<path d="M4 9h13l-3-3M20 15H7l3 3"/>',
  key: '<circle cx="8" cy="15" r="4"/><path d="M11 12l9-9M16 7l3 3"/>',
  truck: '<path d="M3 6h11v10H3zM14 9h4l3 3v4h-7"/><circle cx="7" cy="18" r="2"/><circle cx="17" cy="18" r="2"/>',
  dots: '<circle cx="12" cy="12" r="9"/><path d="M8 12h.01M12 12h.01M16 12h.01"/>',
  user: '<circle cx="12" cy="8" r="4"/><path d="M4 21c0-4 3.5-6 8-6s8 2 8 6"/>',
  building: '<rect x="5" y="3" width="14" height="18" rx="2"/><path d="M9 7h2M13 7h2M9 11h2M13 11h2M10 21v-4h4v4"/>',
  calendar: '<rect x="4" y="5" width="16" height="15" rx="2"/><path d="M4 10h16M9 3v4M15 3v4"/>',
  check: '<path d="M5 12.5l4.5 4.5L19 7"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="M16.5 16.5L21 21"/>',
  logout: '<path d="M14 4h5a1 1 0 0 1 1 1v14a1 1 0 0 1-1 1h-5"/><path d="M10 8l-4 4 4 4M6 12h10"/>',
  layers: '<path d="M12 3l9 5-9 5-9-5z"/><path d="M3 13l9 5 9-5"/>',
  map: '<path d="M9 4L3 6v14l6-2 6 2 6-2V4l-6 2z"/><path d="M9 4v14M15 6v14"/>',
  alert: '<circle cx="12" cy="12" r="9"/><path d="M12 7.5v5M12 16h.01"/>',
  x: '<path d="M6 6l12 12M18 6L6 18"/>',
  note: '<path d="M5 4h14v12l-5 5H5z"/><path d="M14 21v-5h5M8 9h8M8 13h4"/>'
};
var SVC_ICONS = {
  "add": "plus",
  "remove": "minus",
  "for sale": "sign",
  "sold": "badge",
  "fix": "wrench",
  "change": "swap",
  "for rent": "key",
  "sold w/ post": "badge",
  "delivery / pickup": "truck",
  "miscellaneous": "dots"
};
function icon(name, cls) {
  return '<svg class="ic' + (cls ? " " + cls : "") + '" viewBox="0 0 24 24" aria-hidden="true">' + (ICONS[name] || "") + "</svg>";
}
function winnipegNow() {
  const d = /* @__PURE__ */ new Date();
  const f = (o) => new Intl.DateTimeFormat("en-US", Object.assign({ timeZone: "America/Winnipeg" }, o)).format(d);
  return {
    time: f({ hour: "numeric", minute: "2-digit", hour12: true }),
    weekday: f({ weekday: "long" }),
    date: f({ month: "short", day: "numeric", year: "numeric" }),
    tz: (f({ timeZoneName: "short" }).match(/[A-Z]{2,5}$/) || [""])[0]
  };
}

// src/admin/css.js
var ADMIN_CSS = `
.panel.wide{max-width:1040px}
.acts{display:flex;gap:8px;flex-wrap:wrap}
.btn.ghost{background:#fff;color:var(--ink);border:1px solid var(--line)}.btn.ghost:hover{background:#f0f0f3}
.btn.sm{padding:6px 13px;font-size:13px}
.btn.danger{background:var(--red-ink)}.btn.danger:hover{background:#7f2222}
.atabs{display:flex;gap:6px;margin-bottom:18px;flex-wrap:wrap}
.atabs a{padding:8px 16px;border-radius:999px;font-size:14px;font-weight:600;background:#fff;border:1px solid var(--line);color:#3a3a3c}
.atabs a.on{background:var(--ink);color:#fff;border-color:var(--ink)}
.tblwrap{overflow-x:auto;margin:0 -6px}
table.tbl{width:100%;border-collapse:collapse;font-size:14px}
.tbl th{text-align:left;font-size:12px;font-weight:600;color:var(--quiet);padding:8px 10px;border-bottom:1px solid var(--line);white-space:nowrap}
.tbl td{padding:11px 10px;border-bottom:1px solid var(--line);vertical-align:top}
.tbl tr:last-child td{border-bottom:0}
.chip{display:inline-block;padding:2px 9px;border-radius:999px;font-size:12px;font-weight:600;background:var(--gray-soft);color:#3a3a3c;white-space:nowrap}
.chip.ok{background:var(--green-soft);color:var(--green-ink)}.chip.warn{background:var(--amber-soft);color:var(--amber-ink)}
.chip.off{background:var(--red-soft);color:var(--red-ink)}.chip.blue{background:var(--blue-soft);color:var(--blue-ink)}
.pw{font-family:ui-monospace,Menlo,Consolas,monospace;font-size:24px;letter-spacing:.06em;background:var(--gray-soft);border-radius:var(--r-sm);padding:16px;text-align:center;user-select:all;margin:14px 0;word-break:break-all}
.grid2{display:grid;grid-template-columns:1fr 1fr;gap:0 16px}
.muted{color:var(--quiet);font-size:13px}
.msg{border-top:1px solid var(--line);padding:14px 0}
.msg:first-of-type{border-top:0}
.chk{display:flex;gap:8px;align-items:center;margin:14px 0;font-size:14px}
.chk input{width:auto;margin:0}
details.newu summary{cursor:pointer;font-weight:600;font-size:15px}
details.newu[open] summary{margin-bottom:14px}
.searchrow{display:flex;gap:8px;margin:0 0 16px}.searchrow input{margin:0;flex:1}
.inl{display:inline}
@media(max-width:620px){.grid2{grid-template-columns:1fr}.acts{width:100%}.acts .btn{flex:1}}
`;

// src/assets/logo.js
var LOGO_B64 = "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";

// src/ui/css.js
var BASE_CSS = `
:root{--paper:#f5f5f7;--surface:#fff;--ink:#1d1d1f;--quiet:#6e6e73;--faint:#8e8e93;--line:rgba(0,0,0,.08);
--blue:#1d4ed8;--blue-ink:#1e40af;--blue-soft:#e6edff;--amber-ink:#854d0e;--amber-soft:#fff1cc;--gray-soft:#ececf0;--red-ink:#a32d2d;--red-soft:#fdeaea;--green-ink:#2f6b12;--green-soft:#e8f5dc;
--r-lg:22px;--r-md:16px;--r-sm:12px;--shadow:0 1px 2px rgba(0,0,0,.04),0 8px 24px rgba(0,0,0,.05);color-scheme:light}
*{box-sizing:border-box;margin:0;padding:0}
html{-webkit-text-size-adjust:100%}
body{font-family:-apple-system,BlinkMacSystemFont,"SF Pro Text","Inter","Segoe UI",Roboto,Helvetica,Arial,sans-serif;background:var(--paper);color:var(--ink);min-height:100vh;-webkit-font-smoothing:antialiased;line-height:1.4}
a{color:inherit;text-decoration:none}
button{font:inherit;cursor:pointer}
.ic{width:18px;height:18px;fill:none;stroke:currentColor;stroke-width:1.8;stroke-linecap:round;stroke-linejoin:round;flex:none}
.wrap{max-width:1180px;margin:0 auto;padding:0 20px}
:focus-visible{outline:3px solid rgba(29,78,216,.45);outline-offset:2px;border-radius:8px}
label{display:block;font-size:13px;font-weight:500;color:#3a3a3c;margin:0 0 6px}
input,select,textarea{width:100%;font:inherit;font-size:15px;color:var(--ink);background:#fff;border:1px solid rgba(0,0,0,.14);border-radius:var(--r-sm);padding:11px 13px;margin-bottom:16px;outline:none;transition:border-color .15s,box-shadow .15s}
input:focus,select:focus,textarea:focus{border-color:var(--blue);box-shadow:0 0 0 4px rgba(29,78,216,.14)}
.btn{display:inline-flex;align-items:center;justify-content:center;gap:8px;border:0;border-radius:999px;padding:10px 18px;font-size:14px;font-weight:600;background:var(--blue);color:#fff;transition:transform .12s,background .15s}
.btn:hover{background:#1a43bd}.btn:active{transform:scale(.98)}
.btn.block{width:100%;border-radius:var(--r-sm);padding:13px 18px;font-size:15px}
.btn.dark{background:var(--ink)}.btn.dark:hover{background:#000}
.bar{position:sticky;top:0;z-index:20;background:rgba(245,245,247,.82);-webkit-backdrop-filter:saturate(180%) blur(20px);backdrop-filter:saturate(180%) blur(20px);border-bottom:1px solid var(--line)}
.bar .wrap{display:flex;align-items:center;justify-content:space-between;height:64px}
.who{display:flex;align-items:center;gap:12px;min-width:0}
.who img{height:36px;width:auto;flex:none}
.who .nm{font-size:15px;font-weight:600;letter-spacing:-.01em;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.who .of{font-size:12px;color:var(--quiet);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.tools{display:flex;gap:8px}
.tool{display:inline-flex;align-items:center;gap:7px;height:36px;padding:0 13px;border-radius:999px;background:#fff;border:1px solid var(--line);font-size:13px;font-weight:500;color:#3a3a3c;transition:background .15s}
.tool:hover{background:#f0f0f3}
.hero{display:grid;grid-template-columns:minmax(260px,5fr) 7fr;gap:14px;margin-top:20px}
.clock{background:var(--surface);border-radius:var(--r-lg);padding:20px 22px;box-shadow:var(--shadow);display:flex;flex-direction:column;justify-content:center;gap:6px}
.clock .t{font-size:clamp(40px,6vw,56px);font-weight:600;letter-spacing:-.035em;line-height:1;font-variant-numeric:tabular-nums}
.clock .d{display:flex;align-items:baseline;gap:10px;flex-wrap:wrap;font-size:15px}
.clock .d b{font-weight:600}
.clock .d span{color:var(--quiet)}
.clock .z{font-size:12px;color:var(--faint);display:flex;align-items:center;gap:6px}
.clock .z .ic{width:14px;height:14px}
.stats{display:grid;grid-template-columns:repeat(3,1fr);gap:14px}
.stat{border-radius:var(--r-lg);padding:18px 20px;display:flex;flex-direction:column;justify-content:space-between;gap:14px;transition:transform .15s}
.stat:hover{transform:translateY(-2px)}
.stat .top{display:flex;align-items:center;justify-content:space-between}
.stat .lb{font-size:14px;font-weight:500}
.stat .bub{width:34px;height:34px;border-radius:11px;display:grid;place-items:center;background:rgba(255,255,255,.72)}
.stat .nu{font-size:40px;font-weight:600;letter-spacing:-.03em;line-height:1;font-variant-numeric:tabular-nums}
.stat.q{background:var(--amber-soft);color:var(--amber-ink)}
.stat.o{background:var(--blue-soft);color:var(--blue-ink)}
.stat.h{background:var(--gray-soft);color:#48484a}
.navrow{display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap;margin:22px 0 16px}
.seg{display:inline-flex;background:rgba(118,118,128,.14);border-radius:13px;padding:3px;max-width:100%;overflow-x:auto}
.seg a{display:inline-flex;align-items:center;gap:8px;padding:8px 15px;border-radius:10px;font-size:14px;font-weight:500;color:var(--quiet);white-space:nowrap;transition:background .15s,color .15s}
.seg a:hover{color:var(--ink)}
.seg a.on{background:#fff;color:var(--ink);box-shadow:0 1px 3px rgba(0,0,0,.14)}
.seg .ct{font-size:12px;font-weight:600;background:rgba(0,0,0,.07);border-radius:999px;padding:1px 8px;font-variant-numeric:tabular-nums}
.seg a.on .ct{background:var(--blue-soft);color:var(--blue-ink)}
.toolbar{display:flex;gap:12px;align-items:center;flex-wrap:wrap;margin-bottom:16px}
.search{position:relative;flex:1 1 260px;max-width:420px}
.search .ic{position:absolute;left:13px;top:50%;transform:translateY(-50%);color:var(--faint);pointer-events:none}
.search input{margin:0;padding-left:40px;border-radius:999px;background:#fff}
.pills{display:flex;gap:8px;flex-wrap:wrap}
.pill{display:inline-flex;align-items:center;gap:7px;border:1px solid var(--line);background:#fff;border-radius:999px;padding:7px 13px;font-size:13px;font-weight:500;color:#3a3a3c;transition:background .15s,color .15s}
.pill:hover{background:#f0f0f3}
.pill .n{font-size:12px;color:var(--faint);font-variant-numeric:tabular-nums}
.pill.on{background:var(--ink);border-color:var(--ink);color:#fff}
.pill.on .n{color:rgba(255,255,255,.65)}
.grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(310px,1fr));gap:14px;padding-bottom:40px}
.card{background:var(--surface);border-radius:var(--r-md);padding:18px;box-shadow:var(--shadow);display:flex;flex-direction:column;gap:14px;min-width:0}
.card .hd{display:flex;align-items:center;gap:11px}
.tile{width:38px;height:38px;border-radius:12px;display:grid;place-items:center;flex:none}
.card .sv{font-size:14px;font-weight:600;flex:1;min-width:0}
.badge{display:inline-flex;align-items:center;gap:6px;font-size:12px;font-weight:600;padding:4px 10px 4px 8px;border-radius:999px;white-space:nowrap}
.badge .ic{width:14px;height:14px}
.badge.queue{background:var(--amber-soft);color:var(--amber-ink)}
.badge.onsite{background:var(--blue-soft);color:var(--blue-ink)}
.badge.completed{background:var(--gray-soft);color:#48484a}
.card .ad{font-size:19px;font-weight:600;letter-spacing:-.015em;line-height:1.25;overflow-wrap:anywhere}
.ppl{display:flex;flex-direction:column;gap:5px;font-size:13px;color:var(--quiet)}
.ppl div{display:flex;align-items:center;gap:8px;min-width:0}
.ppl span{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.fl{display:inline-flex;align-items:center;gap:6px;margin-top:10px;font-size:13px;font-weight:600;color:var(--blue-ink,#1D4ED8);text-decoration:none}.fl .ic{width:15px;height:15px}.fl:hover{text-decoration:underline}
.note{background:var(--paper);border-radius:var(--r-sm);padding:10px 12px;font-size:13px;color:#48484a;line-height:1.45;display:-webkit-box;-webkit-line-clamp:3;-webkit-box-orient:vertical;overflow:hidden;cursor:pointer}
.note.open{-webkit-line-clamp:unset;display:block}
.dts{display:flex;gap:18px;border-top:1px solid var(--line);padding-top:13px;margin-top:auto}
.dts div{display:flex;align-items:center;gap:8px;font-size:12px;color:var(--quiet)}
.dts b{display:block;font-size:13px;font-weight:600;color:var(--ink)}
.dts .done b{color:var(--blue-ink)}
.empty{grid-column:1/-1;text-align:center;padding:56px 20px;color:var(--quiet);background:var(--surface);border-radius:var(--r-lg);box-shadow:var(--shadow)}
.empty .ic{width:30px;height:30px;color:var(--faint);margin-bottom:10px}
.empty h3{font-size:17px;font-weight:600;color:var(--ink);margin-bottom:4px}
.empty p{font-size:14px;margin-bottom:16px}
.panel{max-width:520px;margin:6px auto 40px;background:var(--surface);border-radius:var(--r-lg);padding:26px;box-shadow:var(--shadow)}
.panel h2{font-size:20px;font-weight:600;letter-spacing:-.02em;margin-bottom:4px}
.panel .sub{font-size:13px;color:var(--quiet);margin-bottom:20px}
.panel .sub b{color:var(--ink)}
.notice{display:flex;align-items:center;gap:10px;border-radius:var(--r-sm);padding:12px 14px;font-size:14px;font-weight:500;margin-bottom:16px}
.notice.ok{background:var(--green-soft);color:var(--green-ink)}
.notice.err{background:var(--red-soft);color:var(--red-ink)}
.opt{font-weight:400;color:var(--faint)}
.mapwrap{display:grid;grid-template-columns:minmax(0,1fr) 340px;gap:14px;padding-bottom:40px}
.mapcard{position:relative;border-radius:var(--r-lg);overflow:hidden;box-shadow:var(--shadow);background:#e8e8ec;min-height:560px;height:calc(100vh - 330px);max-height:760px}
#map{position:absolute;inset:0}
.leaflet-tile-pane{filter:saturate(.8) contrast(.97)}
.mapmsg{position:absolute;left:50%;bottom:16px;transform:translateX(-50%);z-index:500;background:rgba(255,255,255,.92);-webkit-backdrop-filter:blur(12px);backdrop-filter:blur(12px);border-radius:999px;padding:8px 16px;font-size:13px;font-weight:500;box-shadow:0 2px 12px rgba(0,0,0,.14);display:flex;align-items:center;gap:8px;white-space:nowrap}
.mapmsg[hidden]{display:none}
.maplist{background:var(--surface);border-radius:var(--r-lg);box-shadow:var(--shadow);display:flex;flex-direction:column;overflow:hidden;max-height:760px;height:calc(100vh - 330px);min-height:560px}
.maplist .mh{padding:16px 18px 12px;border-bottom:1px solid var(--line)}
.maplist .mh b{font-size:16px;font-weight:600;letter-spacing:-.01em}
.maplist .mh div{font-size:13px;color:var(--quiet);margin-top:2px}
.mlist{overflow-y:auto;flex:1;padding:6px}
.mi{display:flex;gap:11px;align-items:center;width:100%;text-align:left;border:0;background:none;border-radius:var(--r-sm);padding:10px;transition:background .12s}
.mi:hover{background:var(--paper)}
.mi .tile{width:34px;height:34px;border-radius:10px}
.mi .tx{min-width:0;flex:1}
.mi .a{font-size:14px;font-weight:600;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.mi .s{font-size:12px;color:var(--quiet)}
.mi .off{font-size:11px;font-weight:600;color:var(--amber-ink);background:var(--amber-soft);border-radius:999px;padding:3px 8px;white-space:nowrap}
.pin span{display:block;width:20px;height:20px;border-radius:50%;background:var(--c);border:3px solid #fff;box-shadow:0 2px 6px rgba(0,0,0,.35)}
.leaflet-popup-content-wrapper{border-radius:14px;box-shadow:0 6px 24px rgba(0,0,0,.18)}
.leaflet-popup-content{margin:12px 14px;font-family:inherit}
.pp b{display:block;font-size:15px;font-weight:600;margin-bottom:2px}
.pp span{display:block;font-size:12px;color:var(--quiet)}
.login{min-height:100vh;display:grid;place-items:center;padding:20px}
.login .panel{margin:0;max-width:390px;width:100%;text-align:center;padding:32px 28px}
.login .panel form{text-align:left}
.login img{width:92px;height:auto;margin-bottom:14px}
.login h1{font-size:21px;font-weight:600;letter-spacing:-.02em;margin-bottom:4px}
.login .sub{margin-bottom:22px}
@media (max-width:860px){
 .hero{grid-template-columns:1fr}
 .mapwrap{grid-template-columns:1fr}
 .mapcard{height:62vh;min-height:360px}
 .maplist{height:auto;max-height:340px;min-height:0}
}
@media (max-width:520px){
 .wrap{padding:0 14px}
 .stats{gap:8px}
 .stat{padding:13px 13px}
 .stat .nu{font-size:30px}
 .stat .lb{font-size:12px}
 .stat .bub{display:none}
 .seg{width:100%}
 .seg a{flex:1;justify-content:center;padding:8px 4px;gap:4px;font-size:12.5px}
 .seg a .ic{display:none}
 .seg .ct{padding:1px 6px}
 .navrow .btn{width:100%}
 .tool span{display:none}
 .tool{padding:0 11px}
 .grid{grid-template-columns:1fr}
}
@media (prefers-reduced-motion:reduce){*{transition:none!important}}
`;

// src/ui/layout.js
function topbar(session) {
  return '<header class="bar"><div class="wrap"><a class="who" href="' + (session.role === "admin" ? "/admin" : "/") + '" title="Home"><img src="data:image/png;base64,' + LOGO_B64 + '" alt="Estate Signs"><div style="min-width:0"><div class="nm">' + esc(session.username) + '</div><div class="of">' + esc(session.office) + '</div></div></a><nav class="tools">' + (session.role === "admin" ? '<a class="tool" href="/admin" title="Dashboard">' + icon("building") + "<span>Dashboard</span></a>" : '<a class="tool" href="/" title="Home">' + icon("home") + "<span>Home</span></a>") + '<a class="tool" href="/profile" title="My profile">' + icon("user") + '<span>Profile</span></a><a class="tool" href="/logout" title="Sign out">' + icon("logout") + "<span>Sign out</span></a></nav></div></header>";
}
function heroHTML(q, o, h) {
  const n = winnipegNow();
  return '<section class="hero" aria-label="Summary"><div class="clock"><div class="t" id="clkT">' + esc(n.time) + '</div><div class="d"><b id="clkW">' + esc(n.weekday) + '</b><span id="clkD">' + esc(n.date) + '</span></div><div class="z">' + icon("pin") + '<span>Winnipeg time <span id="clkZ">' + esc(n.tz) + '</span></span></div></div><div class="stats"><a class="stat q" href="/queue"><div class="top"><span class="lb">In queue</span><span class="bub">' + icon("clock") + '</span></div><div class="nu">' + q + '</div></a><a class="stat o" href="/onsite"><div class="top"><span class="lb">On site</span><span class="bub">' + icon("pin") + '</span></div><div class="nu">' + o + '</div></a><a class="stat h" href="/history"><div class="top"><span class="lb">Completed</span><span class="bub">' + icon("check") + '</span></div><div class="nu">' + h + "</div></a></div></section>";
}
function navHTML(page, q, o, h, maint) {
  const t = (href, key, label, ic, count) => '<a href="' + href + '"' + (page === key ? ' class="on" aria-current="page"' : "") + ">" + icon(ic) + label + (count === null ? "" : '<span class="ct">' + count + "</span>") + "</a>";
  return '<div class="navrow"><nav class="seg" aria-label="Sections">' + t("/", "active", "Active", "layers", o) + t("/queue", "queue", "In Queue", "clock", q) + t("/onsite", "onsite", "On Site", "map", o) + t("/history", "history", "History", "calendar", h) + '</nav><div class="acts"><a class="btn" href="/request">' + icon("plus") + "Service request</a>" + (maint ? '<a class="btn ghost" href="/maintenance">' + icon("wrench") + "Request Maintenance</a>" : "") + "</div></div>";
}
function clockScript() {
  return '<script>(function(){var T=document.getElementById("clkT");if(!T)return;var W=document.getElementById("clkW"),D=document.getElementById("clkD"),Z=document.getElementById("clkZ");function f(o){return new Intl.DateTimeFormat("en-US",Object.assign({timeZone:"America/Winnipeg"},o)).format(new Date());}function set(el,v){if(el&&el.textContent!==v)el.textContent=v;}function tick(){set(T,f({hour:"numeric",minute:"2-digit",hour12:true}));set(W,f({weekday:"long"}));set(D,f({month:"short",day:"numeric",year:"numeric"}));var m=f({timeZoneName:"short"}).match(/[A-Z]{2,5}$/);if(m)set(Z,m[0]);}tick();setInterval(tick,1000);})();<\/script>';
}
function pageShell(session, page, q, o, h, body) {
  const dash = page === "active" || page === "queue" || page === "onsite" || page === "history";
  const leaflet = page === "onsite" ? '<link rel="stylesheet" href="/assets/leaflet.css?v=1.9.4">' : "";
  return '<!DOCTYPE html><html lang="en"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Where Realtors Shop Portal</title><style>' + BASE_CSS + ADMIN_CSS + "</style>" + leaflet + "</head><body>" + topbar(session) + '<main class="wrap">' + (dash ? heroHTML(q, o, h) + navHTML(page, q, o, h, session.maint) : '<div style="height:20px"></div>') + body + "</main>" + (dash ? clockScript() : "") + "</body></html>";
}
function renderLogin(error) {
  return '<!DOCTYPE html><html lang="en"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Where Realtors Shop Portal</title><style>' + BASE_CSS + '</style></head><body><div class="login"><div class="panel"><img src="data:image/png;base64,' + LOGO_B64 + '" alt="Estate Signs"><h1>Where Realtors Shop Portal</h1><div class="sub">Sign in to view your active signs</div>' + (error ? '<div class="notice err" role="alert">' + icon("alert") + "<span>" + esc(error) + "</span></div>" : "") + '<form method="POST" action="/login"><label for="u">Your name</label><input id="u" type="text" name="username" placeholder="e.g. Jeff Arnason" autocomplete="username" required /><label for="p">Password</label><input id="p" type="password" name="password" placeholder="&bull;&bull;&bull;&bull;&bull;&bull;" autocomplete="current-password" required /><button class="btn block" type="submit">Sign in</button></form></div></div></body></html>';
}
function renderSetPassword(session, error, minLen) {
  return '<!DOCTYPE html><html lang="en"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Where Realtors Shop Portal</title><style>' + BASE_CSS + '</style></head><body><div class="login"><div class="panel"><img src="data:image/png;base64,' + LOGO_B64 + '" alt="Estate Signs"><h1>Choose your password</h1><div class="sub">Welcome, <b>' + esc(session.username) + "</b>. Set a new password to continue.</div>" + (error ? '<div class="notice err" role="alert">' + icon("alert") + "<span>" + esc(error) + "</span></div>" : "") + '<form method="POST" action="/set-password"><label for="np">New password <span class="opt">(at least ' + minLen + ' characters)</span></label><input id="np" type="password" name="new_password" autocomplete="new-password" required minlength="' + minLen + '" /><label for="cf">Confirm new password</label><input id="cf" type="password" name="confirm_password" autocomplete="new-password" required /><label for="em">Email <span class="opt">(optional, only so we can reach you)</span></label><input id="em" type="email" name="email" autocomplete="email" maxlength="100" /><button class="btn block" type="submit">Save and continue</button></form><p style="margin-top:14px;font-size:13px"><a href="/logout" style="color:var(--quiet)">Sign out</a></p></div></div></body></html>';
}

// src/admin/shell.js
var SHELL_CSS = `
body.adm{background:radial-gradient(900px 620px at 6% -6%,rgba(18,150,172,.34),transparent 62%),radial-gradient(960px 720px at 104% 106%,rgba(158,34,96,.40),transparent 62%),linear-gradient(180deg,#0A1630 0%,#08122A 55%,#0C1032 100%);background-attachment:fixed;min-height:100vh}
.frame{display:flex;min-height:100vh}
.side{position:sticky;top:0;align-self:flex-start;height:100vh;width:72px;flex:none;background:#000;display:flex;flex-direction:column;align-items:center;padding:18px 0;gap:6px}
.side .slogo{width:44px;height:44px;border-radius:50%;background:#fff;display:grid;place-items:center;margin-bottom:18px;overflow:hidden}
.side .slogo img{width:32px;height:32px;object-fit:contain}
.side a{position:relative;width:46px;height:46px;border-radius:14px;display:grid;place-items:center;color:#fff;opacity:.75}
.side a svg{width:22px;height:22px;fill:none;stroke:currentColor;stroke-width:1.8;stroke-linecap:round;stroke-linejoin:round}
.side a:hover{background:#2a2a2e;opacity:1}
.side a.on{background:#fff;color:#000;opacity:1;box-shadow:0 0 22px rgba(255,255,255,.35)}
.side a:focus-visible{outline:3px solid #fff;outline-offset:2px}
.side .sp{flex:1}
.side .bd{position:absolute;top:1px;right:-1px;min-width:19px;height:19px;border-radius:999px;background:#EF9F27;color:#1a1200;font-size:11px;font-weight:700;display:grid;place-items:center;padding:0 5px}
.main{flex:1;min-width:0;padding:24px clamp(14px,3vw,34px) 40px}
.main h2{font-size:28px;font-weight:700;letter-spacing:-.02em;line-height:1.15}
.main .sub{font-size:14px;font-weight:400}
.main .panel{margin:0;border:1px solid rgba(255,255,255,.65);border-radius:22px;background:rgba(255,255,255,.94);-webkit-backdrop-filter:blur(16px) saturate(140%);backdrop-filter:blur(16px) saturate(140%);box-shadow:0 14px 34px rgba(0,0,0,.30),inset 0 1px 0 rgba(255,255,255,.9)}
.main .panel.wide{max-width:1500px}
@media(max-width:760px){
.frame{flex-direction:column-reverse}
.side{position:fixed;bottom:0;left:0;right:0;top:auto;width:auto;height:64px;flex-direction:row;justify-content:space-around;padding:8px;z-index:30}
.side .slogo,.side .sp{display:none}
.main{padding-bottom:88px}
}
`;
function adminShell(session, active, body, newCount) {
  const it = (href, key, label, ic, badge) => '<a href="' + href + '" title="' + label + '" aria-label="' + label + '"' + (active === key ? ' class="on" aria-current="page"' : "") + ">" + icon(ic) + (badge ? '<span class="bd" aria-hidden="true">' + badge + "</span>" : "") + "</a>";
  return '<!DOCTYPE html><html lang="en"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Admin - Where Realtors Shop</title><style>' + BASE_CSS + ADMIN_CSS + SHELL_CSS + '</style></head><body class="adm"><div class="frame"><nav class="side" aria-label="Admin"><div class="slogo"><img src="data:image/png;base64,' + LOGO_B64 + '" alt="Estate Signs"></div>' + it("/admin", "dash", "Dashboard", "layers") + it("/admin/signs", "signs", "Signs", "sign") + it("/admin/users", "users", "Users", "user") + it("/admin/maintenance", "maint", "Maintenance requests", "wrench", newCount || 0) + '<div class="sp"></div>' + it("/profile", "profile", "My profile (" + esc(session.username) + ")", "key") + it("/logout", "out", "Sign out", "logout") + '</nav><main class="main">' + body + "</main></div></body></html>";
}

// src/admin/views.js
var TEMP_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789";
function tempPassword() {
  const n = TEMP_ALPHABET.length, limit = 256 - 256 % n;
  let out = "";
  while (out.length < 12) {
    for (const b of crypto.getRandomValues(new Uint8Array(24))) if (b < limit && out.length < 12) out += TEMP_ALPHABET[b % n];
  }
  return out;
}
function fmtStamp(s) {
  if (!s) return "Never";
  const d = /* @__PURE__ */ new Date(String(s).replace(" ", "T") + "Z");
  if (isNaN(d.getTime())) return esc(s);
  return new Intl.DateTimeFormat("en-US", { timeZone: "America/Winnipeg", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }).format(d);
}
function parseAliases(text) {
  const seen = /* @__PURE__ */ new Set(), out = [];
  for (const p of String(text || "").split(/[\n,;]+/)) {
    const a = p.trim().slice(0, 100);
    if (a && !seen.has(a.toLowerCase()) && out.length < 20) {
      seen.add(a.toLowerCase());
      out.push(a);
    }
  }
  return out;
}
function sameOrigin(request, url) {
  const o = request.headers.get("Origin");
  if (o) return o === url.origin;
  return request.headers.get("Sec-Fetch-Site") !== "cross-site";
}
var ADMIN_MSGS = {
  edited: "Changes saved.",
  activated: "User reactivated.",
  deactivated: "User deactivated. They can no longer sign in.",
  resolved: "Marked as resolved.",
  reopened: "Reopened."
};
var noteHTML = (kind, text) => text ? '<div class="notice ' + kind + '" role="' + (kind === "err" ? "alert" : "status") + '">' + icon(kind === "err" ? "alert" : "check") + "<span>" + esc(text) + "</span></div>" : "";
function userStatusChip(u) {
  if (!u.active) return '<span class="chip off">Inactive</span>';
  if (u.must_change) return '<span class="chip warn">Must choose password</span>';
  return '<span class="chip ok">Active</span>';
}
function renderAdminUsers(session, users, aliasMap, q, newCount, note, err, form) {
  form = form || {};
  const rows = users.map((u) => {
    const al = aliasMap.get(u.id) || [];
    return '<tr><td><a href="/admin/users/' + u.id + '"><b>' + esc(u.username) + "</b></a>" + (u.role === "admin" ? ' <span class="chip blue">Admin</span>' : "") + "</td><td>" + esc(u.office) + "</td><td>" + (u.agent_match ? esc(u.agent_match) : '<span class="muted">none</span>') + (al.length ? '<div class="muted">+ ' + al.map(esc).join(", ") + "</div>" : "") + "</td><td>" + userStatusChip(u) + (u.portal_activo ? ' <span class="chip">Portal on</span>' : "") + "</td><td>" + fmtStamp(u.last_login_at) + "</td><td>" + (u.login_count || 0) + '</td><td><a class="btn ghost sm" href="/admin/users/' + u.id + '">Edit</a></td></tr>';
  }).join("") || '<tr><td colspan="7" class="muted">No users match.</td></tr>';
  const body = '<div class="panel wide">' + noteHTML("ok", note) + noteHTML("err", err) + '<h2>Users</h2><div class="sub">' + users.length + ' shown. Realtors sign in with the name below.</div><details class="newu panel" style="max-width:none;box-shadow:none;border:1px solid var(--line);margin:0 0 18px"' + (err && form.username !== void 0 ? " open" : "") + '><summary>New user</summary><form method="POST" action="/admin/users/create"><div class="grid2"><div><label for="nu">Sign-in name</label><input id="nu" name="username" maxlength="60" required value="' + esc(form.username || "") + '"></div><div><label for="no">Office</label><input id="no" name="office" maxlength="100" value="' + esc(form.office || "") + '"></div><div><label for="na">Name in the Sheet <span class="opt">(Agent column)</span></label><input id="na" name="agent_match" maxlength="100" value="' + esc(form.agent_match || "") + '"></div><div><label for="nl">Other names in the Sheet <span class="opt">(one per line)</span></label><textarea id="nl" name="aliases" rows="2" maxlength="600">' + esc(form.aliases || "") + '</textarea></div></div><label class="chk"><input type="checkbox" name="portal_activo" value="1"' + (form.portal_activo ? " checked" : "") + '> Portal enabled for this realtor</label><button class="btn" type="submit">Create user and show temporary password</button></form></details><form class="searchrow" method="GET" action="/admin/users"><input type="search" name="q" placeholder="Search name, office or Sheet name" value="' + esc(q) + '" aria-label="Search users"><button class="btn dark" type="submit">Search</button></form><div class="tblwrap"><table class="tbl"><thead><tr><th>Name</th><th>Office</th><th>Sheet name</th><th>Status</th><th>Last access</th><th>Logins</th><th></th></tr></thead><tbody>' + rows + "</tbody></table></div></div>";
  return adminShell(session, "users", body, newCount);
}
function renderAdminUserEdit(session, u, aliases, isSelf, newCount, note, err) {
  const body = '<div class="panel wide"><p style="margin-bottom:14px"><a href="/admin/users" style="color:var(--quiet)">&larr; All users</a></p>' + noteHTML("ok", note) + noteHTML("err", err) + "<h2>" + esc(u.username) + (u.role === "admin" ? ' <span class="chip blue">Admin</span>' : "") + '</h2><div class="sub">' + userStatusChip(u) + " &middot; created " + fmtStamp(u.created_at) + " &middot; last access " + fmtStamp(u.last_login_at) + " &middot; " + (u.login_count || 0) + ' sign-ins</div><form method="POST" action="/admin/users/' + u.id + '/edit"><div class="grid2"><div><label for="eo">Office</label><input id="eo" name="office" maxlength="100" value="' + esc(u.office) + '"></div><div><label for="ea">Name in the Sheet <span class="opt">(Agent column)</span></label><input id="ea" name="agent_match" maxlength="100" value="' + esc(u.agent_match) + '"></div></div><label for="el">Other names in the Sheet <span class="opt">(one per line)</span></label><textarea id="el" name="aliases" rows="3" maxlength="600">' + esc(aliases.join("\n")) + '</textarea><label class="chk"><input type="checkbox" name="portal_activo" value="1"' + (u.portal_activo ? " checked" : "") + '> Portal enabled for this realtor</label><button class="btn" type="submit">Save changes</button></form><hr style="border:0;border-top:1px solid var(--line);margin:24px 0">' + (isSelf ? '<p class="muted">This is your own account. Change your password from Profile; you cannot deactivate yourself.</p>' : '<div class="acts"><form class="inl" method="POST" action="/admin/users/' + u.id + `/reset" onsubmit="return confirm('Create a new temporary password? Their current password and open sessions stop working.')"><button class="btn ghost" type="submit">Reset password</button></form><form class="inl" method="POST" action="/admin/users/` + u.id + '/active"' + (u.active ? ` onsubmit="return confirm('Deactivate this user? They will not be able to sign in.')"` : "") + '><input type="hidden" name="to" value="' + (u.active ? "0" : "1") + '"><button class="btn ' + (u.active ? "danger" : "") + '" type="submit">' + (u.active ? "Deactivate" : "Reactivate") + "</button></form></div>") + "</div>";
  return adminShell(session, "users", body, newCount);
}
function renderTempPassword(session, title, username, pw, newCount) {
  const body = '<div class="panel"><h2>' + esc(title) + '</h2><div class="sub">Temporary password for <b>' + esc(username) + '</b>. It is shown only once; copy it now and send it to them yourself.</div><div class="pw">' + esc(pw) + '</div><p class="muted" style="margin-bottom:18px">They will be asked to choose their own password the first time they sign in.</p><a class="btn block dark" href="/admin/users">Back to users</a></div>';
  return adminShell(session, "users", body, newCount);
}
function renderMaintInbox(session, rows, filter, counts, note) {
  const f = (key, label) => '<a href="/admin/maintenance?s=' + key + '"' + (filter === key ? ' class="on"' : "") + ">" + label + "</a>";
  const items = rows.map((r) => '<div class="msg"><div style="display:flex;justify-content:space-between;gap:10px;flex-wrap:wrap"><div><b>' + esc(r.username) + '</b> <span class="muted">' + fmtStamp(r.ts) + "</span></div>" + (r.status === "new" ? '<span class="chip warn">New</span>' : '<span class="chip ok">Resolved ' + fmtStamp(r.resolved_at) + "</span>") + "</div>" + (r.address ? '<div style="margin-top:6px"><span class="muted">Address:</span> ' + esc(r.address) + "</div>" : "") + '<div style="margin:6px 0 10px;white-space:pre-wrap">' + esc(r.message) + "</div>" + (r.files && TOKEN_RE.test(r.files) ? '<div style="margin:0 0 10px"><a href="/f/' + r.files + '" target="_blank" rel="noopener">Attached files</a></div>' : "") + '<form method="POST" action="/admin/maintenance/' + r.id + "/" + (r.status === "new" ? "resolve" : "reopen") + '"><button class="btn ghost sm" type="submit">' + (r.status === "new" ? "Mark resolved" : "Reopen") + "</button></form></div>").join("") || '<div class="empty" style="box-shadow:none;padding:30px 0"><h3>Nothing here</h3><p>Maintenance requests from realtors will show up in this list.</p></div>';
  const body = '<div class="panel wide">' + noteHTML("ok", note) + '<h2>Maintenance requests</h2><div class="sub">Sent by realtors from their portal.</div><nav class="atabs">' + f("new", "New (" + counts.new + ")") + f("resolved", "Resolved (" + counts.resolved + ")") + f("all", "All") + "</nav>" + items + "</div>";
  return adminShell(session, "maint", body, counts.new);
}
function renderMaintForm(session, ok, err, form, withFiles) {
  form = form || {};
  const body = '<div class="panel">' + (ok ? noteHTML("ok", "Request sent. We will take care of it.") : "") + noteHTML("err", err) + '<h2>Request maintenance</h2><div class="sub">Sending as <b>' + esc(session.username) + "</b> &middot; " + esc(session.office) + '</div><form method="POST" action="/maintenance"' + (withFiles ? ' enctype="multipart/form-data" data-up' : "") + '><label for="ma">Address <span class="opt">(optional)</span></label><input id="ma" name="address" maxlength="200" placeholder="e.g. 123 Main Street" value="' + esc(form.address || "") + '"><label for="mm">What needs attention?</label><textarea id="mm" name="message" rows="5" maxlength="1000" required style="resize:vertical" placeholder="Tell us what is wrong with the sign or post">' + esc(form.message || "") + "</textarea>" + (withFiles ? uploadField : "") + '<button class="btn block" type="submit">Send request</button></form></div>';
  return pageShell(session, "maintenance", 0, 0, 0, body);
}

// src/admin/clock.js
function clockParts(ms) {
  const p = {};
  new Intl.DateTimeFormat("en-US", { timeZone: "America/Winnipeg", hour: "numeric", minute: "2-digit", hour12: true, weekday: "long", month: "numeric", day: "numeric", year: "numeric" }).formatToParts(new Date(ms)).forEach(function(x) {
    p[x.type] = x.value;
  });
  const MON2 = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
  const y = +p.year, m = +p.month, d = +p.day, t = Date.UTC(y, m - 1, d), dow = new Date(t).getUTCDay();
  const doy = Math.round((t - Date.UTC(y, 0, 1)) / 864e5) + 1, len = y % 4 === 0 && y % 100 !== 0 || y % 400 === 0 ? 366 : 365;
  const th = t + (4 - (dow || 7)) * 864e5;
  const wk = Math.ceil(((th - Date.UTC(new Date(th).getUTCFullYear(), 0, 1)) / 864e5 + 1) / 7);
  return { time: p.hour + ":" + p.minute, ampm: p.dayPeriod || "", weekday: p.weekday, date: MON2[m - 1] + " " + d + ", " + y, week: wk, left: len - doy, year: y };
}

// src/shared/areas.js
var AREAS = [{ "id": "W01", "name": "St. James-Assiniboia", "label": [-97.2834, 49.8957], "ring": [[-97.2062, 49.9171], [-97.2062, 49.9163], [-97.2061, 49.9163], [-97.2021, 49.9163], [-97.2007, 49.9163], [-97.1997, 49.9163], [-97.1992, 49.9164], [-97.1984, 49.9164], [-97.1962, 49.9164], [-97.1948, 49.9165], [-97.1939, 49.9154], [-97.1929, 49.9145], [-97.1921, 49.9137], [-97.1916, 49.9132], [-97.1905, 49.9122], [-97.1896, 49.9113], [-97.1892, 49.9111], [-97.1879, 49.9107], [-97.186, 49.9102], [-97.1883, 49.9073], [-97.1911, 49.9035], [-97.1923, 49.901], [-97.193, 49.894], [-97.1954, 49.894], [-97.1979, 49.8941], [-97.2002, 49.8943], [-97.2005, 49.8897], [-97.2015, 49.8897], [-97.2016, 49.8875], [-97.2018, 49.8843], [-97.2035, 49.8843], [-97.2035, 49.8837], [-97.2056, 49.8838], [-97.2052, 49.8818], [-97.2051, 49.8815], [-97.2041, 49.8797], [-97.2028, 49.8774], [-97.2025, 49.877], [-97.2034, 49.8769], [-97.206, 49.877], [-97.2072, 49.8765], [-97.2073, 49.8742], [-97.2088, 49.8738], [-97.2134, 49.8743], [-97.2191, 49.8736], [-97.2217, 49.8732], [-97.229, 49.8753], [-97.2302, 49.8754], [-97.2318, 49.8757], [-97.2405, 49.8748], [-97.2431, 49.8749], [-97.2442, 49.8744], [-97.2488, 49.8741], [-97.2509, 49.8739], [-97.259, 49.872], [-97.2648, 49.8718], [-97.2667, 49.8718], [-97.2674, 49.8715], [-97.2694, 49.8708], [-97.2727, 49.8695], [-97.2781, 49.8699], [-97.2788, 49.8697], [-97.2802, 49.8678], [-97.2781, 49.8617], [-97.2788, 49.8607], [-97.2805, 49.8595], [-97.2838, 49.86], [-97.285, 49.8617], [-97.2865, 49.8631], [-97.2889, 49.8634], [-97.2904, 49.8634], [-97.2947, 49.8636], [-97.2981, 49.8639], [-97.2994, 49.8643], [-97.3022, 49.8651], [-97.3055, 49.866], [-97.3074, 49.8663], [-97.3112, 49.8668], [-97.3119, 49.8685], [-97.3121, 49.8688], [-97.3121, 49.8689], [-97.3129, 49.8706], [-97.3178, 49.872], [-97.3186, 49.872], [-97.3209, 49.872], [-97.3238, 49.8692], [-97.3247, 49.869], [-97.3284, 49.8679], [-97.3306, 49.8672], [-97.3316, 49.8669], [-97.3388, 49.8651], [-97.3385, 49.8675], [-97.3384, 49.8695], [-97.3382, 49.8724], [-97.3379, 49.8752], [-97.3377, 49.8791], [-97.3413, 49.8785], [-97.3434, 49.8782], [-97.3455, 49.8781], [-97.3462, 49.878], [-97.3447, 49.8982], [-97.3284, 49.8977], [-97.3278, 49.8977], [-97.3208, 49.898], [-97.3208, 49.8981], [-97.3195, 49.9093], [-97.3197, 49.9124], [-97.319, 49.9167], [-97.3184, 49.9198], [-97.3183, 49.9211], [-97.3191, 49.9239], [-97.3193, 49.9251], [-97.3198, 49.9271], [-97.3199, 49.9287], [-97.3192, 49.9287], [-97.3181, 49.9287], [-97.3046, 49.9289], [-97.2976, 49.9289], [-97.2979, 49.9311], [-97.2961, 49.931], [-97.2792, 49.9311], [-97.2742, 49.9311], [-97.262, 49.931], [-97.2625, 49.9242], [-97.2626, 49.9237], [-97.263, 49.9162], [-97.2593, 49.9161], [-97.2497, 49.9159], [-97.2466, 49.9159], [-97.2452, 49.916], [-97.2375, 49.9163], [-97.229, 49.9165], [-97.2291, 49.9252], [-97.2292, 49.9266], [-97.2292, 49.9288], [-97.2292, 49.9326], [-97.2291, 49.933], [-97.221, 49.9306], [-97.2175, 49.9298], [-97.2061, 49.9266], [-97.2061, 49.9259], [-97.2061, 49.9258], [-97.2061, 49.9256], [-97.2061, 49.9254], [-97.2061, 49.925], [-97.2061, 49.9246], [-97.2062, 49.9219], [-97.2062, 49.9214], [-97.2062, 49.9207], [-97.2062, 49.9198], [-97.2062, 49.9185], [-97.2062, 49.9178]] }, { "id": "W02", "name": "Assiniboine South", "label": [-97.249, 49.8429], "ring": [[-97.206, 49.877], [-97.2034, 49.8769], [-97.2025, 49.877], [-97.2026, 49.876], [-97.2023, 49.8753], [-97.2049, 49.8727], [-97.2049, 49.8715], [-97.2052, 49.8693], [-97.2056, 49.8659], [-97.2057, 49.8639], [-97.2063, 49.857], [-97.2066, 49.8535], [-97.2069, 49.8501], [-97.2077, 49.8473], [-97.1961, 49.8486], [-97.1964, 49.8478], [-97.1967, 49.847], [-97.1986, 49.8434], [-97.2033, 49.8337], [-97.2036, 49.8331], [-97.2038, 49.8329], [-97.2067, 49.8271], [-97.2062, 49.8269], [-97.2045, 49.8261], [-97.2006, 49.8212], [-97.2007, 49.8211], [-97.2012, 49.8209], [-97.2049, 49.8197], [-97.2059, 49.8193], [-97.2071, 49.819], [-97.2097, 49.8181], [-97.2101, 49.8179], [-97.2121, 49.8173], [-97.2169, 49.8156], [-97.2188, 49.8149], [-97.2192, 49.8142], [-97.2215, 49.8143], [-97.2339, 49.8144], [-97.2397, 49.8145], [-97.2534, 49.8145], [-97.2536, 49.8145], [-97.2539, 49.8124], [-97.2572, 49.8125], [-97.2599, 49.8125], [-97.2623, 49.8125], [-97.2759, 49.8126], [-97.2761, 49.812], [-97.2762, 49.8117], [-97.2763, 49.811], [-97.2886, 49.811], [-97.2992, 49.811], [-97.2993, 49.8091], [-97.3008, 49.809], [-97.3052, 49.809], [-97.3106, 49.8091], [-97.3115, 49.8091], [-97.3183, 49.8091], [-97.3243, 49.8091], [-97.3259, 49.8091], [-97.3266, 49.8091], [-97.3273, 49.8091], [-97.3338, 49.8091], [-97.3499, 49.8092], [-97.3501, 49.8091], [-97.3498, 49.8125], [-97.3473, 49.8374], [-97.3299, 49.838], [-97.328, 49.8381], [-97.3261, 49.8386], [-97.3259, 49.8386], [-97.3254, 49.8387], [-97.3246, 49.8388], [-97.3236, 49.8388], [-97.3236, 49.839], [-97.3231, 49.8465], [-97.3231, 49.8474], [-97.3227, 49.8506], [-97.3221, 49.8555], [-97.3224, 49.8566], [-97.3235, 49.8614], [-97.3239, 49.8631], [-97.324, 49.8638], [-97.3241, 49.864], [-97.3245, 49.8655], [-97.3247, 49.8662], [-97.3247, 49.869], [-97.3238, 49.8692], [-97.3209, 49.872], [-97.3186, 49.872], [-97.3178, 49.872], [-97.3129, 49.8706], [-97.3121, 49.8688], [-97.3119, 49.8685], [-97.3112, 49.8668], [-97.3074, 49.8663], [-97.3055, 49.866], [-97.3022, 49.8651], [-97.2994, 49.8643], [-97.2981, 49.8639], [-97.2947, 49.8636], [-97.2904, 49.8634], [-97.2889, 49.8634], [-97.2865, 49.8631], [-97.285, 49.8617], [-97.2838, 49.86], [-97.2805, 49.8595], [-97.2788, 49.8607], [-97.2781, 49.8617], [-97.2802, 49.8678], [-97.2788, 49.8697], [-97.2781, 49.8699], [-97.2727, 49.8695], [-97.2694, 49.8708], [-97.2674, 49.8715], [-97.2667, 49.8718], [-97.2648, 49.8718], [-97.259, 49.872], [-97.2509, 49.8739], [-97.2488, 49.8741], [-97.2442, 49.8744], [-97.2431, 49.8749], [-97.2405, 49.8748], [-97.2318, 49.8757], [-97.2302, 49.8754], [-97.229, 49.8753], [-97.2217, 49.8732], [-97.2191, 49.8736], [-97.2134, 49.8743], [-97.2088, 49.8738], [-97.2073, 49.8742], [-97.2072, 49.8765]] }, { "id": "W03", "name": "Fort Garry", "label": [-97.1742, 49.7996], "ring": [[-97.144, 49.8532], [-97.1452, 49.8511], [-97.1443, 49.85], [-97.1418, 49.85], [-97.1404, 49.8503], [-97.1386, 49.8508], [-97.1336, 49.8524], [-97.1317, 49.8524], [-97.1293, 49.8517], [-97.127, 49.8503], [-97.1195, 49.8455], [-97.1193, 49.8438], [-97.1204, 49.8425], [-97.1233, 49.8414], [-97.1323, 49.8436], [-97.1353, 49.8432], [-97.1371, 49.842], [-97.1371, 49.8401], [-97.1312, 49.8355], [-97.1309, 49.834], [-97.1315, 49.8326], [-97.1338, 49.8311], [-97.1349, 49.831], [-97.1437, 49.8321], [-97.1467, 49.8315], [-97.1477, 49.8304], [-97.1483, 49.8297], [-97.1481, 49.8275], [-97.1437, 49.823], [-97.1427, 49.8216], [-97.1423, 49.8212], [-97.1414, 49.8164], [-97.1403, 49.8141], [-97.1352, 49.8127], [-97.1263, 49.8145], [-97.1222, 49.8163], [-97.1202, 49.8168], [-97.1193, 49.8163], [-97.1161, 49.8148], [-97.1159, 49.812], [-97.1179, 49.8103], [-97.1284, 49.8068], [-97.1295, 49.8052], [-97.1284, 49.8035], [-97.1188, 49.7994], [-97.1169, 49.7976], [-97.117, 49.7949], [-97.1187, 49.793], [-97.1208, 49.7929], [-97.1231, 49.7947], [-97.1261, 49.797], [-97.1281, 49.7975], [-97.1295, 49.7969], [-97.1361, 49.7876], [-97.1361, 49.7861], [-97.1349, 49.7846], [-97.1337, 49.7836], [-97.1315, 49.7814], [-97.1317, 49.7794], [-97.1336, 49.7785], [-97.1388, 49.778], [-97.145, 49.7774], [-97.1533, 49.7746], [-97.1546, 49.7725], [-97.1534, 49.7709], [-97.1511, 49.7707], [-97.1457, 49.7735], [-97.1424, 49.7742], [-97.1401, 49.7734], [-97.1391, 49.7719], [-97.1408, 49.7593], [-97.1405, 49.757], [-97.1372, 49.7532], [-97.1316, 49.7497], [-97.1283, 49.7462], [-97.128, 49.7454], [-97.1286, 49.7452], [-97.1307, 49.7444], [-97.1373, 49.7421], [-97.138, 49.7419], [-97.1702, 49.7308], [-97.1791, 49.7277], [-97.2195, 49.7137], [-97.2193, 49.735], [-97.2193, 49.7351], [-97.2193, 49.741], [-97.2192, 49.75], [-97.2192, 49.7532], [-97.2189, 49.7532], [-97.2138, 49.7533], [-97.2138, 49.756], [-97.2138, 49.7677], [-97.2138, 49.7679], [-97.2138, 49.7789], [-97.2137, 49.7808], [-97.2137, 49.7881], [-97.2137, 49.7975], [-97.2191, 49.7975], [-97.2192, 49.8], [-97.2192, 49.8016], [-97.2191, 49.8032], [-97.2192, 49.8083], [-97.2192, 49.8108], [-97.2192, 49.812], [-97.2192, 49.8142], [-97.2188, 49.8149], [-97.2169, 49.8156], [-97.2121, 49.8173], [-97.2101, 49.8179], [-97.2097, 49.8181], [-97.2071, 49.819], [-97.2059, 49.8193], [-97.2049, 49.8197], [-97.2012, 49.8209], [-97.2007, 49.8211], [-97.2006, 49.8212], [-97.2045, 49.8261], [-97.2062, 49.8269], [-97.2067, 49.8271], [-97.2038, 49.8329], [-97.2036, 49.8331], [-97.2033, 49.8337], [-97.1986, 49.8434], [-97.1967, 49.847], [-97.1964, 49.8478], [-97.1961, 49.8486], [-97.1785, 49.8503], [-97.1757, 49.8506], [-97.1681, 49.8513], [-97.1561, 49.8525], [-97.1538, 49.8529], [-97.1524, 49.8535], [-97.1521, 49.8539], [-97.1517, 49.8525], [-97.1491, 49.8534], [-97.1465, 49.8542], [-97.1451, 49.8548], [-97.1429, 49.8555], [-97.1422, 49.8549], [-97.142, 49.8547], [-97.1418, 49.8542], [-97.1425, 49.8537]] }, { "id": "W04", "name": "St. Vital", "label": [-97.0849, 49.788], "ring": [[-97.0263, 49.8224], [-97.0263, 49.8221], [-97.0263, 49.8217], [-97.026, 49.8121], [-97.0264, 49.8021], [-97.0264, 49.8004], [-97.0264, 49.7973], [-97.0316, 49.7974], [-97.037, 49.7951], [-97.0391, 49.7943], [-97.0486, 49.7901], [-97.0487, 49.7887], [-97.0488, 49.7853], [-97.0487, 49.7829], [-97.0485, 49.7829], [-97.0452, 49.7828], [-97.043, 49.7828], [-97.043, 49.7801], [-97.043, 49.7789], [-97.0431, 49.776], [-97.0474, 49.7745], [-97.0488, 49.7741], [-97.0825, 49.7627], [-97.0831, 49.7624], [-97.0817, 49.7536], [-97.0803, 49.7536], [-97.0811, 49.7533], [-97.1215, 49.7405], [-97.1265, 49.7388], [-97.1281, 49.7383], [-97.127, 49.7432], [-97.128, 49.7454], [-97.1283, 49.7462], [-97.1316, 49.7497], [-97.1372, 49.7532], [-97.1405, 49.757], [-97.1408, 49.7593], [-97.1391, 49.7719], [-97.1401, 49.7734], [-97.1424, 49.7742], [-97.1457, 49.7735], [-97.1511, 49.7707], [-97.1534, 49.7709], [-97.1546, 49.7725], [-97.1533, 49.7746], [-97.145, 49.7774], [-97.1336, 49.7785], [-97.1317, 49.7794], [-97.1315, 49.7814], [-97.1337, 49.7836], [-97.1349, 49.7846], [-97.1361, 49.7861], [-97.1361, 49.7876], [-97.1295, 49.7969], [-97.1281, 49.7975], [-97.1261, 49.797], [-97.1231, 49.7947], [-97.1208, 49.7929], [-97.1187, 49.793], [-97.117, 49.7949], [-97.1169, 49.7976], [-97.1188, 49.7994], [-97.1284, 49.8035], [-97.1295, 49.8052], [-97.1284, 49.8068], [-97.1179, 49.8103], [-97.1159, 49.812], [-97.1161, 49.8148], [-97.1193, 49.8163], [-97.1202, 49.8168], [-97.1222, 49.8163], [-97.1263, 49.8145], [-97.1352, 49.8127], [-97.1403, 49.8141], [-97.1414, 49.8164], [-97.1423, 49.8212], [-97.1427, 49.8216], [-97.1437, 49.823], [-97.1481, 49.8275], [-97.1483, 49.8297], [-97.1477, 49.8304], [-97.1467, 49.8315], [-97.1437, 49.8321], [-97.1349, 49.831], [-97.1338, 49.8311], [-97.1315, 49.8326], [-97.1309, 49.834], [-97.1312, 49.8355], [-97.1371, 49.8401], [-97.1371, 49.842], [-97.1353, 49.8432], [-97.1323, 49.8436], [-97.1233, 49.8414], [-97.1204, 49.8425], [-97.1193, 49.8438], [-97.1195, 49.8455], [-97.127, 49.8503], [-97.1293, 49.8517], [-97.1317, 49.8524], [-97.1336, 49.8524], [-97.1386, 49.8508], [-97.1404, 49.8503], [-97.1418, 49.85], [-97.1443, 49.85], [-97.1452, 49.8511], [-97.144, 49.8532], [-97.1425, 49.8537], [-97.1418, 49.8542], [-97.1397, 49.8543], [-97.1311, 49.855], [-97.1264, 49.8557], [-97.1259, 49.8558], [-97.1251, 49.856], [-97.1226, 49.8568], [-97.1189, 49.8586], [-97.1157, 49.8615], [-97.1126, 49.8666], [-97.1131, 49.8689], [-97.116, 49.8707], [-97.115, 49.871], [-97.1131, 49.8716], [-97.1127, 49.872], [-97.1118, 49.8722], [-97.1114, 49.8723], [-97.111, 49.8724], [-97.1108, 49.8724], [-97.1094, 49.8729], [-97.1079, 49.8734], [-97.1062, 49.874], [-97.1049, 49.8745], [-97.1041, 49.8748], [-97.1035, 49.875], [-97.1036, 49.8741], [-97.1041, 49.8731], [-97.103, 49.8734], [-97.1023, 49.8728], [-97.1017, 49.8731], [-97.1005, 49.8727], [-97.0999, 49.8718], [-97.1012, 49.8716], [-97.1023, 49.8718], [-97.1023, 49.8711], [-97.1027, 49.8701], [-97.1011, 49.87], [-97.1006, 49.8678], [-97.1001, 49.8676], [-97.0998, 49.8681], [-97.0988, 49.8684], [-97.0987, 49.8681], [-97.0986, 49.8678], [-97.0985, 49.8672], [-97.0985, 49.8669], [-97.0973, 49.8671], [-97.0971, 49.8655], [-97.0954, 49.8655], [-97.0973, 49.8644], [-97.095, 49.8641], [-97.0972, 49.8629], [-97.0949, 49.8627], [-97.0949, 49.8621], [-97.0962, 49.8613], [-97.0946, 49.8601], [-97.0965, 49.8593], [-97.0964, 49.859], [-97.0947, 49.8588], [-97.0948, 49.858], [-97.0961, 49.8576], [-97.0956, 49.8565], [-97.0957, 49.8563], [-97.0976, 49.8556], [-97.0978, 49.8544], [-97.0972, 49.8536], [-97.0967, 49.8544], [-97.0953, 49.8538], [-97.096, 49.8532], [-97.0958, 49.8526], [-97.0964, 49.8522], [-97.0975, 49.8528], [-97.0987, 49.8516], [-97.0978, 49.8508], [-97.0971, 49.8514], [-97.0965, 49.8518], [-97.0957, 49.8501], [-97.0956, 49.8498], [-97.0954, 49.8493], [-97.0952, 49.8489], [-97.0927, 49.8484], [-97.0935, 49.8476], [-97.0931, 49.8473], [-97.0912, 49.847], [-97.0914, 49.8463], [-97.0907, 49.8459], [-97.0903, 49.8448], [-97.0894, 49.8444], [-97.0882, 49.845], [-97.0882, 49.8439], [-97.0879, 49.8434], [-97.0868, 49.8438], [-97.0865, 49.8438], [-97.086, 49.8438], [-97.0854, 49.8426], [-97.0862, 49.8425], [-97.0871, 49.8419], [-97.0881, 49.8418], [-97.0883, 49.8418], [-97.088, 49.8413], [-97.0876, 49.8408], [-97.0905, 49.8397], [-97.0905, 49.8393], [-97.0903, 49.8387], [-97.0892, 49.8387], [-97.0884, 49.8366], [-97.0873, 49.837], [-97.0859, 49.8353], [-97.0879, 49.8349], [-97.0871, 49.8348], [-97.0851, 49.8346], [-97.0852, 49.8344], [-97.0876, 49.8334], [-97.0845, 49.8334], [-97.0838, 49.833], [-97.085, 49.8326], [-97.0837, 49.8318], [-97.0846, 49.8309], [-97.0856, 49.8306], [-97.0848, 49.8294], [-97.0841, 49.8287], [-97.083, 49.8292], [-97.0823, 49.8284], [-97.0804, 49.8282], [-97.0809, 49.8272], [-97.0797, 49.8271], [-97.0806, 49.8254], [-97.0806, 49.8253], [-97.0813, 49.824], [-97.0785, 49.8239], [-97.0804, 49.822], [-97.0759, 49.8218], [-97.0769, 49.8214], [-97.0758, 49.8208], [-97.0761, 49.8203], [-97.0767, 49.8196], [-97.0773, 49.8191], [-97.0766, 49.8184], [-97.0767, 49.817], [-97.0751, 49.8182], [-97.0747, 49.8177], [-97.0746, 49.8167], [-97.073, 49.8166], [-97.0733, 49.8174], [-97.0725, 49.8176], [-97.0716, 49.8168], [-97.0716, 49.8149], [-97.0733, 49.8148], [-97.0723, 49.8133], [-97.0715, 49.8131], [-97.071, 49.8132], [-97.0697, 49.8137], [-97.0693, 49.8139], [-97.0677, 49.8137], [-97.0682, 49.8133], [-97.0682, 49.8127], [-97.0688, 49.8121], [-97.0679, 49.8123], [-97.0674, 49.8121], [-97.0681, 49.8111], [-97.0672, 49.8113], [-97.0659, 49.8096], [-97.0658, 49.8089], [-97.0633, 49.8097], [-97.0632, 49.8097], [-97.0629, 49.8099], [-97.061, 49.8104], [-97.0581, 49.8115], [-97.0463, 49.8155], [-97.0292, 49.8213]] }, { "id": "W05", "name": "St. Boniface", "label": [-97.0609, 49.8677], "ring": [[-97.106, 49.9019], [-97.1067, 49.8995], [-97.1065, 49.8993], [-97.104, 49.8995], [-97.1013, 49.8995], [-97.1, 49.8995], [-97.0977, 49.8991], [-97.0936, 49.8983], [-97.0778, 49.8951], [-97.0706, 49.8939], [-97.0703, 49.8938], [-97.0701, 49.8938], [-97.07, 49.8938], [-97.0668, 49.8932], [-97.0548, 49.8912], [-97.0533, 49.891], [-97.0531, 49.891], [-97.0472, 49.89], [-97.0419, 49.8891], [-97.0417, 49.8891], [-97.0414, 49.889], [-97.0412, 49.889], [-97.0379, 49.8884], [-97.0337, 49.8878], [-97.0331, 49.8861], [-97.0303, 49.8786], [-97.0268, 49.873], [-97.0265, 49.8711], [-97.0269, 49.8664], [-97.0265, 49.8611], [-97.0265, 49.8583], [-97.0265, 49.8578], [-97.0265, 49.8575], [-97.0265, 49.8552], [-97.0265, 49.8539], [-97.0264, 49.8476], [-97.0263, 49.8417], [-97.0263, 49.8412], [-97.0263, 49.8398], [-97.0263, 49.8269], [-97.0263, 49.8228], [-97.0263, 49.8226], [-97.0263, 49.8224], [-97.0292, 49.8213], [-97.0463, 49.8155], [-97.0581, 49.8115], [-97.061, 49.8104], [-97.0629, 49.8099], [-97.0632, 49.8097], [-97.0633, 49.8097], [-97.0658, 49.8089], [-97.0659, 49.8096], [-97.0672, 49.8113], [-97.0681, 49.8111], [-97.0674, 49.8121], [-97.0679, 49.8123], [-97.0688, 49.8121], [-97.0682, 49.8127], [-97.0682, 49.8133], [-97.0677, 49.8137], [-97.0693, 49.8139], [-97.0697, 49.8137], [-97.071, 49.8132], [-97.0715, 49.8131], [-97.0723, 49.8133], [-97.0733, 49.8148], [-97.0716, 49.8149], [-97.0716, 49.8168], [-97.0725, 49.8176], [-97.0733, 49.8174], [-97.073, 49.8166], [-97.0746, 49.8167], [-97.0747, 49.8177], [-97.0751, 49.8182], [-97.0767, 49.817], [-97.0766, 49.8184], [-97.0773, 49.8191], [-97.0767, 49.8196], [-97.0761, 49.8203], [-97.0758, 49.8208], [-97.0769, 49.8214], [-97.0759, 49.8218], [-97.0804, 49.822], [-97.0785, 49.8239], [-97.0813, 49.824], [-97.0806, 49.8254], [-97.0797, 49.8271], [-97.0809, 49.8272], [-97.0804, 49.8282], [-97.0823, 49.8284], [-97.083, 49.8292], [-97.0841, 49.8287], [-97.0848, 49.8294], [-97.0856, 49.8306], [-97.0846, 49.8309], [-97.0837, 49.8318], [-97.085, 49.8326], [-97.0838, 49.833], [-97.0845, 49.8334], [-97.0876, 49.8334], [-97.0852, 49.8344], [-97.0851, 49.8346], [-97.0871, 49.8348], [-97.0879, 49.8349], [-97.0859, 49.8353], [-97.0873, 49.837], [-97.0884, 49.8366], [-97.0892, 49.8387], [-97.0903, 49.8387], [-97.0905, 49.8393], [-97.0905, 49.8397], [-97.0876, 49.8408], [-97.088, 49.8413], [-97.0883, 49.8418], [-97.0881, 49.8418], [-97.0871, 49.8419], [-97.0862, 49.8425], [-97.0854, 49.8426], [-97.086, 49.8438], [-97.0865, 49.8438], [-97.0868, 49.8438], [-97.0879, 49.8434], [-97.0882, 49.8439], [-97.0882, 49.845], [-97.0894, 49.8444], [-97.0903, 49.8448], [-97.0907, 49.8459], [-97.0914, 49.8463], [-97.0912, 49.847], [-97.0931, 49.8473], [-97.0935, 49.8476], [-97.0927, 49.8484], [-97.0952, 49.8489], [-97.0954, 49.8493], [-97.0956, 49.8498], [-97.0957, 49.8501], [-97.0965, 49.8518], [-97.0971, 49.8514], [-97.0978, 49.8508], [-97.0987, 49.8516], [-97.0975, 49.8528], [-97.0964, 49.8522], [-97.0958, 49.8526], [-97.096, 49.8532], [-97.0953, 49.8538], [-97.0967, 49.8544], [-97.0972, 49.8536], [-97.0978, 49.8544], [-97.0976, 49.8556], [-97.0957, 49.8563], [-97.0956, 49.8565], [-97.0961, 49.8576], [-97.0948, 49.858], [-97.0947, 49.8588], [-97.0964, 49.859], [-97.0965, 49.8593], [-97.0946, 49.8601], [-97.0962, 49.8613], [-97.0949, 49.8621], [-97.0949, 49.8627], [-97.0972, 49.8629], [-97.095, 49.8641], [-97.0973, 49.8644], [-97.0954, 49.8655], [-97.0971, 49.8655], [-97.0973, 49.8671], [-97.0985, 49.8669], [-97.0985, 49.8672], [-97.0986, 49.8678], [-97.0987, 49.8681], [-97.0988, 49.8684], [-97.0998, 49.8681], [-97.1001, 49.8676], [-97.1006, 49.8678], [-97.1011, 49.87], [-97.1027, 49.8701], [-97.1023, 49.8711], [-97.1023, 49.8718], [-97.1012, 49.8716], [-97.0999, 49.8718], [-97.1005, 49.8727], [-97.1017, 49.8731], [-97.1023, 49.8728], [-97.103, 49.8734], [-97.1041, 49.8731], [-97.1036, 49.8741], [-97.1035, 49.875], [-97.1041, 49.8748], [-97.1049, 49.8745], [-97.1062, 49.874], [-97.1079, 49.8734], [-97.1094, 49.8729], [-97.1108, 49.8724], [-97.111, 49.8724], [-97.1118, 49.8722], [-97.1127, 49.872], [-97.1131, 49.8716], [-97.115, 49.871], [-97.116, 49.8707], [-97.1214, 49.8713], [-97.1323, 49.8702], [-97.1355, 49.8711], [-97.1367, 49.8721], [-97.1376, 49.8737], [-97.137, 49.8753], [-97.1361, 49.8777], [-97.1303, 49.883], [-97.1285, 49.8842], [-97.1268, 49.8861], [-97.1256, 49.8875], [-97.1259, 49.89], [-97.127, 49.8915], [-97.1307, 49.8957], [-97.1309, 49.8966], [-97.1304, 49.8979], [-97.1299, 49.8992], [-97.1273, 49.9004], [-97.1215, 49.901], [-97.1125, 49.9004], [-97.1103, 49.9008], [-97.1083, 49.9019], [-97.1073, 49.9024], [-97.1059, 49.9022], [-97.106, 49.902]] }, { "id": "W06", "name": "Transcona", "label": [-97.0075, 49.8959], "ring": [[-97.0265, 49.8711], [-97.0268, 49.873], [-97.0303, 49.8786], [-97.0331, 49.8861], [-97.0337, 49.8878], [-97.0379, 49.8884], [-97.0412, 49.889], [-97.0414, 49.889], [-97.0417, 49.8891], [-97.0419, 49.8891], [-97.0472, 49.89], [-97.0493, 49.8903], [-97.053, 49.891], [-97.0533, 49.891], [-97.0548, 49.8912], [-97.0668, 49.8932], [-97.07, 49.8938], [-97.0703, 49.8938], [-97.0683, 49.8985], [-97.0661, 49.9021], [-97.0619, 49.9064], [-97.058, 49.9079], [-97.0559, 49.9106], [-97.0543, 49.9109], [-97.051, 49.9115], [-97.0506, 49.9116], [-97.05, 49.9117], [-97.047, 49.9122], [-97.0457, 49.9124], [-97.0443, 49.9126], [-97.043, 49.9129], [-97.0419, 49.913], [-97.0356, 49.9141], [-97.0354, 49.9141], [-97.0352, 49.9141], [-97.0332, 49.9145], [-97.0322, 49.9146], [-97.0251, 49.9155], [-97.0229, 49.9159], [-97.0197, 49.9158], [-97.0134, 49.9158], [-97.0065, 49.9157], [-97.0019, 49.9157], [-96.9984, 49.9157], [-96.9904, 49.9156], [-96.9792, 49.9155], [-96.9636, 49.9154], [-96.9553, 49.9006], [-96.9552, 49.8931], [-96.9552, 49.8876], [-96.9551, 49.886], [-96.959, 49.886], [-96.967, 49.8859], [-96.968, 49.886], [-96.9684, 49.886], [-96.9808, 49.886], [-96.9809, 49.8839], [-96.981, 49.8786], [-96.981, 49.8711], [-96.9854, 49.871], [-97.0039, 49.871], [-97.0096, 49.871], [-97.0153, 49.871], [-97.0257, 49.8711]] }, { "id": "W07", "name": "River East", "label": [-97.0595, 49.9345], "ring": [[-96.9616, 49.9744], [-96.97, 49.9742], [-96.9709, 49.9743], [-96.9719, 49.9743], [-96.9727, 49.9743], [-96.9781, 49.9744], [-96.9801, 49.9743], [-96.9859, 49.9743], [-96.987, 49.9742], [-96.9898, 49.9742], [-96.9901, 49.9673], [-97.0013, 49.9676], [-97.0014, 49.9671], [-97.0013, 49.9659], [-97.0013, 49.9646], [-97.0016, 49.9595], [-97.0017, 49.9539], [-97.0016, 49.9517], [-97.0016, 49.945], [-96.9907, 49.945], [-96.9908, 49.9396], [-96.9909, 49.9343], [-96.996, 49.9344], [-96.996, 49.9329], [-96.9961, 49.9306], [-96.9975, 49.9306], [-96.9976, 49.9306], [-97.0014, 49.9306], [-97.0104, 49.9307], [-97.0133, 49.9307], [-97.0154, 49.9307], [-97.0192, 49.9307], [-97.0204, 49.9307], [-97.0218, 49.9307], [-97.023, 49.9306], [-97.0245, 49.9307], [-97.0246, 49.9281], [-97.0247, 49.9256], [-97.0247, 49.9238], [-97.0247, 49.9228], [-97.0248, 49.9212], [-97.025, 49.9158], [-97.0251, 49.9155], [-97.0322, 49.9146], [-97.0332, 49.9145], [-97.0352, 49.9141], [-97.0353, 49.9141], [-97.0354, 49.9141], [-97.0356, 49.9141], [-97.0409, 49.9132], [-97.042, 49.913], [-97.0433, 49.9128], [-97.0443, 49.9126], [-97.0457, 49.9124], [-97.0463, 49.9123], [-97.047, 49.9122], [-97.05, 49.9117], [-97.051, 49.9115], [-97.0543, 49.9109], [-97.0559, 49.9106], [-97.058, 49.9079], [-97.0619, 49.9064], [-97.0661, 49.9021], [-97.0683, 49.8985], [-97.0703, 49.8938], [-97.0778, 49.8951], [-97.0936, 49.8983], [-97.0977, 49.8991], [-97.1, 49.8995], [-97.1013, 49.8995], [-97.104, 49.8995], [-97.1065, 49.8993], [-97.1067, 49.8995], [-97.106, 49.9019], [-97.106, 49.902], [-97.1059, 49.9022], [-97.1073, 49.9024], [-97.1074, 49.9027], [-97.1081, 49.9048], [-97.1105, 49.906], [-97.1129, 49.9067], [-97.1145, 49.907], [-97.1165, 49.9077], [-97.1195, 49.9093], [-97.1235, 49.9114], [-97.1252, 49.9129], [-97.1257, 49.9146], [-97.1252, 49.9162], [-97.1252, 49.9165], [-97.1237, 49.9179], [-97.121, 49.9191], [-97.1177, 49.92], [-97.1149, 49.9207], [-97.1127, 49.922], [-97.1102, 49.9259], [-97.1097, 49.9267], [-97.1098, 49.931], [-97.1106, 49.9339], [-97.1097, 49.9363], [-97.1076, 49.9378], [-97.1018, 49.9395], [-97.0998, 49.94], [-97.0987, 49.9408], [-97.0964, 49.9419], [-97.096, 49.944], [-97.0976, 49.9471], [-97.0977, 49.9493], [-97.0973, 49.9501], [-97.0966, 49.9507], [-97.0951, 49.9514], [-97.0937, 49.9516], [-97.0917, 49.9513], [-97.0885, 49.9509], [-97.0856, 49.9512], [-97.0829, 49.9523], [-97.0727, 49.96], [-97.0699, 49.9628], [-97.0671, 49.9651], [-97.065, 49.9686], [-97.064, 49.9699], [-97.0633, 49.9719], [-97.0623, 49.9741], [-97.0608, 49.9766], [-97.0594, 49.9779], [-97.0573, 49.9802], [-97.0531, 49.983], [-97.0522, 49.9838], [-97.051, 49.9863], [-97.0504, 49.9876], [-97.0497, 49.9895], [-97.0489, 49.9906], [-97.0481, 49.9913], [-97.0464, 49.992], [-97.0441, 49.9925], [-97.0418, 49.9931], [-97.0404, 49.9938], [-97.0388, 49.9966], [-97.0385, 49.9989], [-97.0396, 50.002], [-97.0402, 50.0051], [-97.0413, 50.0083], [-97.0417, 50.0101], [-97.0408, 50.0129], [-97.0408, 50.0146], [-97.0412, 50.016], [-97.0423, 50.0184], [-97.0423, 50.0193], [-97.0418, 50.02], [-97.0402, 50.0206], [-97.0384, 50.0214], [-97.0362, 50.0228], [-97.0343, 50.0247], [-97.0319, 50.0287], [-97.0304, 50.028], [-97.0257, 50.0258], [-97.0113, 50.0194], [-96.9928, 50.0105], [-96.9775, 50.0035], [-96.9766, 50.003], [-96.9737, 50.0018], [-96.9729, 50.0015], [-96.9692, 50], [-96.968, 49.9995], [-96.9677, 49.9994], [-96.9674, 49.9993], [-96.9669, 49.9991], [-96.9565, 49.9946], [-96.9563, 49.9891], [-96.9616, 49.989], [-96.9623, 49.9888], [-96.9622, 49.9857], [-96.962, 49.9828]] }, { "id": "W08", "name": "Seven Oaks", "label": [-97.1142, 50.0096], "ring": [[-97.1377, 50.0637], [-97.1147, 50.0637], [-97.1143, 50.0637], [-97.1087, 50.0637], [-97.1083, 50.0637], [-97.1083, 50.0635], [-97.1084, 50.0621], [-97.0798, 50.0495], [-97.0707, 50.0456], [-97.0701, 50.0454], [-97.0698, 50.0452], [-97.0453, 50.0346], [-97.0453, 50.0345], [-97.0418, 50.0329], [-97.0415, 50.0328], [-97.036, 50.0303], [-97.0338, 50.0294], [-97.0319, 50.0287], [-97.0343, 50.0247], [-97.0362, 50.0228], [-97.0384, 50.0214], [-97.0402, 50.0206], [-97.0418, 50.02], [-97.0423, 50.0193], [-97.0423, 50.0184], [-97.0412, 50.016], [-97.0408, 50.0146], [-97.0408, 50.0129], [-97.0417, 50.0101], [-97.0413, 50.0083], [-97.0402, 50.0051], [-97.0396, 50.002], [-97.0385, 49.9989], [-97.0388, 49.9966], [-97.0404, 49.9938], [-97.0418, 49.9931], [-97.0441, 49.9925], [-97.0464, 49.992], [-97.0481, 49.9913], [-97.0489, 49.9906], [-97.0497, 49.9895], [-97.0504, 49.9876], [-97.051, 49.9863], [-97.0522, 49.9838], [-97.0531, 49.983], [-97.0573, 49.9802], [-97.0594, 49.9779], [-97.0608, 49.9766], [-97.0623, 49.9741], [-97.0633, 49.9719], [-97.064, 49.9699], [-97.065, 49.9686], [-97.0671, 49.9651], [-97.0699, 49.9628], [-97.0727, 49.96], [-97.0829, 49.9523], [-97.0856, 49.9512], [-97.0885, 49.9509], [-97.0917, 49.9513], [-97.0937, 49.9516], [-97.0951, 49.9514], [-97.0966, 49.9507], [-97.0973, 49.9501], [-97.0977, 49.9493], [-97.0976, 49.9471], [-97.096, 49.944], [-97.0964, 49.9419], [-97.0987, 49.9408], [-97.0998, 49.94], [-97.1018, 49.9395], [-97.1076, 49.9378], [-97.1097, 49.9363], [-97.1106, 49.9339], [-97.1098, 49.931], [-97.1097, 49.9267], [-97.1102, 49.9259], [-97.1226, 49.9299], [-97.1231, 49.9291], [-97.1362, 49.9331], [-97.1389, 49.934], [-97.1411, 49.9347], [-97.1436, 49.9355], [-97.1448, 49.9358], [-97.1462, 49.9363], [-97.1515, 49.938], [-97.1552, 49.9391], [-97.1567, 49.9396], [-97.1588, 49.9403], [-97.1604, 49.9408], [-97.1621, 49.9413], [-97.1634, 49.9417], [-97.1637, 49.9418], [-97.1653, 49.9423], [-97.1747, 49.9452], [-97.1825, 49.9477], [-97.1856, 49.9487], [-97.1888, 49.9504], [-97.1945, 49.9523], [-97.1947, 49.953], [-97.1947, 49.9533], [-97.1943, 49.9611], [-97.2293, 49.9607], [-97.2289, 49.975], [-97.2289, 49.9754], [-97.2233, 49.9753], [-97.2178, 49.9754], [-97.2062, 49.9754], [-97.1975, 49.9755], [-97.192, 49.9754], [-97.1857, 49.9754], [-97.1849, 49.9754], [-97.1834, 49.9754], [-97.1834, 49.9759], [-97.1835, 49.983], [-97.1834, 49.9846], [-97.1834, 49.9851], [-97.1834, 49.99], [-97.1832, 49.9975], [-97.1832, 50.005], [-97.1833, 50.0197], [-97.1833, 50.0199], [-97.1833, 50.0252], [-97.1833, 50.0345], [-97.1833, 50.0348], [-97.1834, 50.0455], [-97.1835, 50.0491], [-97.1837, 50.0637], [-97.1827, 50.0637], [-97.1716, 50.0638], [-97.1605, 50.0638]] }, { "id": "W09", "name": "Inkster", "label": [-97.2084, 49.9415], "ring": [[-97.1584, 49.9167], [-97.1607, 49.9137], [-97.17, 49.9166], [-97.1701, 49.9156], [-97.1701, 49.915], [-97.1702, 49.9145], [-97.1703, 49.9137], [-97.1704, 49.9129], [-97.1704, 49.9125], [-97.1705, 49.9119], [-97.1706, 49.9111], [-97.1707, 49.9101], [-97.1708, 49.9097], [-97.1708, 49.9092], [-97.1708, 49.9086], [-97.1708, 49.9079], [-97.1709, 49.9075], [-97.171, 49.907], [-97.1711, 49.9062], [-97.1711, 49.9053], [-97.1716, 49.9055], [-97.1728, 49.9059], [-97.1739, 49.9063], [-97.175, 49.9066], [-97.1762, 49.907], [-97.1769, 49.9073], [-97.1774, 49.9074], [-97.1783, 49.9077], [-97.1798, 49.9082], [-97.1801, 49.9083], [-97.1807, 49.9084], [-97.1816, 49.9087], [-97.1817, 49.9087], [-97.1828, 49.9091], [-97.1835, 49.9094], [-97.1839, 49.9095], [-97.1855, 49.91], [-97.1859, 49.9101], [-97.186, 49.9102], [-97.1879, 49.9107], [-97.1892, 49.9111], [-97.1896, 49.9113], [-97.1905, 49.9122], [-97.1916, 49.9132], [-97.1921, 49.9137], [-97.1929, 49.9145], [-97.1939, 49.9154], [-97.1948, 49.9165], [-97.1962, 49.9164], [-97.1984, 49.9164], [-97.1992, 49.9164], [-97.1997, 49.9163], [-97.2007, 49.9163], [-97.2021, 49.9163], [-97.2061, 49.9163], [-97.2062, 49.9163], [-97.2062, 49.9171], [-97.2062, 49.9178], [-97.2062, 49.9185], [-97.2062, 49.9198], [-97.2062, 49.9207], [-97.2062, 49.9214], [-97.2062, 49.9218], [-97.2061, 49.9246], [-97.2061, 49.925], [-97.2061, 49.9254], [-97.2061, 49.9256], [-97.2061, 49.9258], [-97.2061, 49.9259], [-97.2061, 49.9266], [-97.2175, 49.9298], [-97.221, 49.9306], [-97.2291, 49.933], [-97.2292, 49.9354], [-97.2292, 49.94], [-97.2292, 49.9423], [-97.2291, 49.9459], [-97.2291, 49.946], [-97.2293, 49.9601], [-97.2293, 49.9605], [-97.2293, 49.9607], [-97.1943, 49.9611], [-97.1947, 49.9533], [-97.1947, 49.953], [-97.1945, 49.9523], [-97.1888, 49.9504], [-97.1856, 49.9487], [-97.1825, 49.9477], [-97.1747, 49.9452], [-97.1653, 49.9423], [-97.1637, 49.9418], [-97.1634, 49.9417], [-97.1642, 49.9407], [-97.1649, 49.9398], [-97.1654, 49.9391], [-97.1693, 49.9342], [-97.1705, 49.9327], [-97.1667, 49.9315], [-97.1673, 49.9308], [-97.1679, 49.9302], [-97.1684, 49.9296], [-97.1688, 49.9292], [-97.1689, 49.9287], [-97.169, 49.9279], [-97.169, 49.9271], [-97.1691, 49.9265], [-97.1691, 49.9263], [-97.1692, 49.9253], [-97.1692, 49.9243], [-97.1694, 49.9235], [-97.1675, 49.9229], [-97.1669, 49.9227], [-97.1696, 49.9212], [-97.1697, 49.9203], [-97.1609, 49.9176]] }, { "id": "W10", "name": "Point Douglas", "label": [-97.1426, 49.9207], "ring": [[-97.1102, 49.9259], [-97.1127, 49.922], [-97.1149, 49.9207], [-97.1177, 49.92], [-97.121, 49.9191], [-97.1237, 49.9179], [-97.1252, 49.9165], [-97.1252, 49.9162], [-97.1257, 49.9146], [-97.1252, 49.9129], [-97.1235, 49.9114], [-97.1195, 49.9093], [-97.1165, 49.9077], [-97.1145, 49.907], [-97.1129, 49.9067], [-97.1105, 49.906], [-97.1081, 49.9048], [-97.1074, 49.9027], [-97.1073, 49.9024], [-97.1083, 49.9019], [-97.1103, 49.9008], [-97.1125, 49.9004], [-97.1215, 49.901], [-97.1273, 49.9004], [-97.1304, 49.9004], [-97.1316, 49.9008], [-97.1326, 49.9011], [-97.1335, 49.9014], [-97.1332, 49.902], [-97.1344, 49.9023], [-97.1356, 49.9027], [-97.1348, 49.9038], [-97.1342, 49.9046], [-97.1339, 49.9058], [-97.1362, 49.9061], [-97.1385, 49.9068], [-97.1456, 49.909], [-97.1607, 49.9137], [-97.1584, 49.9167], [-97.1609, 49.9176], [-97.1697, 49.9203], [-97.1696, 49.9212], [-97.1669, 49.9227], [-97.1675, 49.9229], [-97.1694, 49.9235], [-97.1692, 49.9243], [-97.1692, 49.9253], [-97.1691, 49.9263], [-97.1691, 49.9265], [-97.169, 49.9271], [-97.169, 49.9279], [-97.1689, 49.9287], [-97.1688, 49.9292], [-97.1684, 49.9296], [-97.1679, 49.9302], [-97.1673, 49.9308], [-97.1667, 49.9315], [-97.1705, 49.9327], [-97.1693, 49.9342], [-97.1654, 49.9391], [-97.1649, 49.9398], [-97.1642, 49.9407], [-97.1634, 49.9417], [-97.1621, 49.9413], [-97.1604, 49.9408], [-97.1588, 49.9403], [-97.1567, 49.9396], [-97.1552, 49.9391], [-97.1515, 49.938], [-97.1462, 49.9363], [-97.1448, 49.9358], [-97.1436, 49.9355], [-97.1411, 49.9347], [-97.1389, 49.934], [-97.1362, 49.9331], [-97.1231, 49.9291], [-97.1226, 49.9299]] }, { "id": "W11", "name": "Downtown", "label": [-97.1672, 49.892], "ring": [[-97.1339, 49.9058], [-97.1342, 49.9046], [-97.1349, 49.9037], [-97.1356, 49.9027], [-97.1344, 49.9023], [-97.1332, 49.902], [-97.1335, 49.9014], [-97.1326, 49.9011], [-97.1316, 49.9008], [-97.1304, 49.9004], [-97.1273, 49.9004], [-97.1299, 49.8992], [-97.1304, 49.8979], [-97.1309, 49.8966], [-97.1307, 49.8957], [-97.127, 49.8915], [-97.1259, 49.89], [-97.1256, 49.8875], [-97.1268, 49.8861], [-97.1275, 49.8861], [-97.1282, 49.8861], [-97.1295, 49.8861], [-97.1314, 49.8861], [-97.1322, 49.886], [-97.1329, 49.8859], [-97.133, 49.8859], [-97.1336, 49.8858], [-97.1337, 49.8858], [-97.1373, 49.8846], [-97.1379, 49.8845], [-97.1385, 49.8842], [-97.1409, 49.883], [-97.1429, 49.8825], [-97.1474, 49.882], [-97.148, 49.882], [-97.1489, 49.882], [-97.152, 49.8817], [-97.1524, 49.8816], [-97.1538, 49.8809], [-97.1542, 49.8807], [-97.1548, 49.8799], [-97.1546, 49.8791], [-97.1534, 49.8778], [-97.1528, 49.8772], [-97.1528, 49.8771], [-97.1525, 49.877], [-97.1522, 49.8762], [-97.1524, 49.8756], [-97.1525, 49.875], [-97.1526, 49.875], [-97.1534, 49.8742], [-97.1536, 49.8741], [-97.1545, 49.8739], [-97.1559, 49.8739], [-97.156, 49.8739], [-97.1575, 49.8744], [-97.158, 49.875], [-97.1602, 49.8776], [-97.1609, 49.8782], [-97.161, 49.8782], [-97.1612, 49.8783], [-97.1613, 49.8784], [-97.1614, 49.8784], [-97.162, 49.8786], [-97.1636, 49.8786], [-97.1664, 49.8776], [-97.1676, 49.8772], [-97.1685, 49.8769], [-97.1686, 49.8768], [-97.1687, 49.8768], [-97.1698, 49.8765], [-97.1711, 49.8762], [-97.1713, 49.8762], [-97.1735, 49.8762], [-97.1739, 49.8762], [-97.1742, 49.8762], [-97.1753, 49.8765], [-97.1759, 49.8767], [-97.1761, 49.8768], [-97.179, 49.8783], [-97.1796, 49.8785], [-97.1817, 49.8793], [-97.184, 49.8793], [-97.1847, 49.8794], [-97.1856, 49.8791], [-97.1884, 49.8783], [-97.1887, 49.8783], [-97.1911, 49.8782], [-97.1939, 49.8784], [-97.194, 49.8783], [-97.1972, 49.8781], [-97.2013, 49.8771], [-97.2016, 49.877], [-97.2025, 49.877], [-97.2028, 49.8774], [-97.2041, 49.8797], [-97.2051, 49.8815], [-97.2052, 49.8818], [-97.2056, 49.8838], [-97.2035, 49.8837], [-97.2035, 49.8843], [-97.2018, 49.8843], [-97.2016, 49.8875], [-97.2015, 49.8897], [-97.2005, 49.8897], [-97.2002, 49.8943], [-97.1979, 49.8941], [-97.1954, 49.894], [-97.193, 49.894], [-97.1923, 49.901], [-97.1911, 49.9035], [-97.1883, 49.9073], [-97.186, 49.9102], [-97.1859, 49.9101], [-97.1855, 49.91], [-97.1839, 49.9095], [-97.1835, 49.9094], [-97.1828, 49.9091], [-97.1817, 49.9087], [-97.1816, 49.9087], [-97.1807, 49.9084], [-97.1801, 49.9083], [-97.1798, 49.9082], [-97.1783, 49.9077], [-97.1774, 49.9074], [-97.1769, 49.9073], [-97.1762, 49.907], [-97.175, 49.9066], [-97.1739, 49.9063], [-97.1728, 49.9059], [-97.1716, 49.9055], [-97.1711, 49.9053], [-97.1711, 49.9062], [-97.171, 49.907], [-97.1709, 49.9075], [-97.1708, 49.9079], [-97.1708, 49.9086], [-97.1708, 49.9092], [-97.1708, 49.9097], [-97.1707, 49.9101], [-97.1706, 49.9111], [-97.1705, 49.9119], [-97.1704, 49.9125], [-97.1704, 49.9129], [-97.1703, 49.9137], [-97.1702, 49.9145], [-97.1701, 49.915], [-97.1701, 49.9156], [-97.17, 49.9166], [-97.1607, 49.9137], [-97.1456, 49.909], [-97.1385, 49.9068], [-97.1362, 49.9061]] }, { "id": "W12", "name": "River Heights", "label": [-97.1833, 49.8631], "ring": [[-97.1303, 49.883], [-97.1361, 49.8777], [-97.137, 49.8753], [-97.1376, 49.8737], [-97.1367, 49.8721], [-97.1355, 49.8711], [-97.1323, 49.8702], [-97.1214, 49.8713], [-97.116, 49.8707], [-97.1131, 49.8689], [-97.1126, 49.8666], [-97.1157, 49.8615], [-97.1189, 49.8586], [-97.1226, 49.8568], [-97.1251, 49.856], [-97.1259, 49.8558], [-97.1264, 49.8557], [-97.1311, 49.855], [-97.1397, 49.8543], [-97.1418, 49.8542], [-97.142, 49.8547], [-97.1422, 49.8549], [-97.1429, 49.8555], [-97.1451, 49.8548], [-97.1465, 49.8542], [-97.1491, 49.8534], [-97.1517, 49.8525], [-97.1521, 49.8539], [-97.1524, 49.8535], [-97.1538, 49.8529], [-97.1561, 49.8525], [-97.1681, 49.8513], [-97.1757, 49.8506], [-97.1785, 49.8503], [-97.1961, 49.8486], [-97.2077, 49.8473], [-97.2069, 49.8501], [-97.2066, 49.8535], [-97.2063, 49.857], [-97.2057, 49.8639], [-97.2056, 49.8659], [-97.2052, 49.8693], [-97.2049, 49.8715], [-97.2049, 49.8727], [-97.2023, 49.8753], [-97.2026, 49.876], [-97.2025, 49.877], [-97.2016, 49.877], [-97.2013, 49.8771], [-97.1972, 49.8781], [-97.194, 49.8783], [-97.1939, 49.8784], [-97.1911, 49.8782], [-97.1887, 49.8783], [-97.1884, 49.8783], [-97.1856, 49.8791], [-97.1847, 49.8794], [-97.184, 49.8793], [-97.1817, 49.8793], [-97.1796, 49.8785], [-97.179, 49.8783], [-97.1761, 49.8768], [-97.1759, 49.8767], [-97.1753, 49.8765], [-97.1742, 49.8762], [-97.1739, 49.8762], [-97.1735, 49.8762], [-97.1713, 49.8762], [-97.1711, 49.8762], [-97.1698, 49.8765], [-97.1687, 49.8768], [-97.1686, 49.8768], [-97.1685, 49.8769], [-97.1676, 49.8772], [-97.1664, 49.8776], [-97.1636, 49.8786], [-97.162, 49.8786], [-97.1614, 49.8784], [-97.1613, 49.8784], [-97.1612, 49.8783], [-97.161, 49.8782], [-97.1609, 49.8782], [-97.1602, 49.8776], [-97.158, 49.875], [-97.1575, 49.8744], [-97.156, 49.8739], [-97.1559, 49.8739], [-97.1545, 49.8739], [-97.1536, 49.8741], [-97.1534, 49.8742], [-97.1526, 49.875], [-97.1525, 49.875], [-97.1524, 49.8756], [-97.1522, 49.8762], [-97.1525, 49.877], [-97.1528, 49.8771], [-97.1528, 49.8772], [-97.1534, 49.8778], [-97.1546, 49.8791], [-97.1548, 49.8799], [-97.1542, 49.8807], [-97.1538, 49.8809], [-97.1524, 49.8816], [-97.152, 49.8817], [-97.1489, 49.882], [-97.148, 49.882], [-97.1474, 49.882], [-97.1429, 49.8825], [-97.1409, 49.883], [-97.1385, 49.8842], [-97.1379, 49.8845], [-97.1373, 49.8846], [-97.1337, 49.8858], [-97.1336, 49.8858], [-97.133, 49.8859], [-97.1329, 49.8859], [-97.1322, 49.886], [-97.1314, 49.8861], [-97.1295, 49.8861], [-97.1282, 49.8861], [-97.1275, 49.8861], [-97.1268, 49.8861], [-97.1285, 49.8842]] }];

// src/shared/surround.js
var SURROUND = [[[-97.681, 50.2162], [-97.681, 50.192], [-97.6681, 50.1858], [-97.6535, 50.1824], [-97.6432, 50.1706], [-97.6269, 50.1644], [-97.5522, 50.1654], [-97.4448, 50.0978], [-97.4114, 50.0972], [-97.4028, 50.0933], [-97.3993, 50.0888], [-97.377, 50.0876], [-97.3771, 50.1523], [-97.39, 50.1529], [-97.3901, 50.177], [-97.3772, 50.1776], [-97.3781, 50.2158]], [[-97.3747, 50.2158], [-97.3738, 50.1764], [-97.3875, 50.1753], [-97.3866, 50.154], [-97.3737, 50.1534], [-97.3736, 50.0859], [-97.3796, 50.0781], [-97.2809, 50.0785], [-97.2809, 50.0858], [-97.2766, 50.0909], [-97.2226, 50.0936], [-97.2226, 50.1088], [-97.214, 50.111], [-97.2012, 50.111], [-97.2005, 50.2156]], [[-97.1977, 50.111], [-97.1308, 50.1115], [-97.13, 50.1255], [-97.1085, 50.1261], [-97.1077, 50.1188], [-97.0888, 50.1182], [-97.087, 50.1075], [-97.0347, 50.1091], [-96.9996, 50.158], [-96.9945, 50.1608], [-96.9747, 50.1613], [-96.967, 50.1647], [-96.9628, 50.2153], [-97.1971, 50.2156]], [[-97.0552, 50.0417], [-97.0294, 50.0293], [-97.026, 50.0293], [-96.9856, 50.0107], [-96.977, 50.0084], [-96.9333, 50.0517], [-96.8913, 50.0522], [-96.8895, 50.0336], [-96.893, 50.0274], [-96.8329, 50.0268], [-96.808, 50.0273], [-96.8063, 50.0442], [-96.6922, 50.0446], [-96.6905, 50.0497], [-96.6528, 50.0496], [-96.6519, 50.0558], [-96.6262, 50.0558], [-96.6264, 50.1665], [-96.7079, 50.1672], [-96.7097, 50.1958], [-96.7191, 50.1953], [-96.7217, 50.193], [-96.7346, 50.1931], [-96.7389, 50.1953], [-96.7457, 50.1953], [-96.7492, 50.1976], [-96.7492, 50.215], [-96.9594, 50.2153], [-96.9619, 50.1669], [-96.9636, 50.1641], [-96.9739, 50.1591], [-96.9919, 50.1591], [-96.9988, 50.1552], [-97.0407, 50.0911], [-97.0407, 50.0855], [-97.0347, 50.0838], [-97.0338, 50.0726], [-97.0406, 50.0681]], [[-97.681, 50.1886], [-97.6816, 50.0942], [-97.6585, 50.0931], [-97.6584, 50.0604], [-97.679, 50.0588], [-97.679, 50.0515], [-97.6901, 50.0509], [-97.691, 50.0363], [-97.7364, 50.0358], [-97.7364, 49.9981], [-97.7329, 49.9981], [-97.714, 49.9858], [-97.6874, 49.9829], [-97.6531, 49.9677], [-97.6324, 49.9508], [-97.6067, 49.9457], [-97.6015, 49.9412], [-97.5947, 49.9412], [-97.5929, 49.9316], [-97.5843, 49.9294], [-97.5775, 49.9226], [-97.5526, 49.922], [-97.5491, 49.917], [-97.544, 49.9158], [-97.5431, 49.9057], [-97.4607, 49.9067], [-97.459, 49.9197], [-97.4196, 49.9202], [-97.4196, 49.9387], [-97.4059, 49.9398], [-97.4061, 50.0596], [-97.4019, 50.0674], [-97.3796, 50.0826], [-97.3796, 50.0854], [-97.401, 50.0865], [-97.4045, 50.0916], [-97.4122, 50.095], [-97.4474, 50.0962], [-97.5092, 50.1367], [-97.5539, 50.1632], [-97.6277, 50.1622], [-97.6457, 50.1689], [-97.6543, 50.1802], [-97.6672, 50.183]], [[-97.0356, 50.1069], [-97.0896, 50.1058], [-97.0922, 50.1081], [-97.0922, 50.1165], [-97.1094, 50.1165], [-97.1111, 50.1238], [-97.1265, 50.1239], [-97.1291, 50.1092], [-97.2012, 50.1088], [-97.2192, 50.1071], [-97.219, 50.0374], [-97.2105, 50.0374], [-97.2087, 50.0357], [-97.2087, 50.0188], [-97.2207, 50.0177], [-97.2216, 50.011], [-97.2421, 50.0104], [-97.2482, 50.0088], [-97.2584, 50.0088], [-97.267, 50.0127], [-97.267, 50.015], [-97.3065, 50.0139], [-97.3074, 50.0066], [-97.3313, 49.992], [-97.3279, 49.9841], [-97.3278, 49.956], [-97.3399, 49.9555], [-97.3416, 49.9487], [-97.3501, 49.9476], [-97.351, 49.9426], [-97.3587, 49.9392], [-97.3741, 49.9398], [-97.3819, 49.942], [-97.3862, 49.9392], [-97.4153, 49.9376], [-97.417, 49.9174], [-97.4573, 49.9174], [-97.4573, 49.9067], [-97.4599, 49.9039], [-97.5431, 49.9035], [-97.5439, 49.8933], [-97.6581, 49.8918], [-97.6752, 49.8885], [-97.6778, 49.8811], [-97.6855, 49.8783], [-97.7361, 49.8767], [-97.7358, 49.7053], [-97.5127, 49.7055], [-97.5101, 49.7106], [-97.4895, 49.7184], [-97.4861, 49.7387], [-97.4759, 49.7437], [-97.4613, 49.7443], [-97.4605, 49.7842], [-97.4553, 49.7859], [-97.4519, 49.7943], [-97.4511, 49.8218], [-97.4065, 49.8223], [-97.4031, 49.8111], [-97.3996, 49.8088], [-97.355, 49.8082], [-97.3499, 49.8374], [-97.3285, 49.8385], [-97.3251, 49.8582], [-97.3277, 49.8666], [-97.3388, 49.8672], [-97.3388, 49.8785], [-97.3431, 49.879], [-97.3432, 49.9004], [-97.3166, 49.902], [-97.3175, 49.9307], [-97.2952, 49.9313], [-97.2935, 49.9335], [-97.2592, 49.9335], [-97.2592, 49.9391], [-97.2497, 49.9402], [-97.2489, 49.9627], [-97.2266, 49.9643], [-97.2258, 49.9784], [-97.1863, 49.9783], [-97.1873, 50.0632], [-97.1033, 50.0642], [-97.0972, 50.0592], [-97.0586, 50.0445], [-97.0432, 50.0698], [-97.0372, 50.0731], [-97.0381, 50.0827], [-97.0441, 50.085], [-97.0441, 50.0917]], [[-97.2226, 50.0914], [-97.2749, 50.0886], [-97.2792, 50.0763], [-97.3847, 50.0758], [-97.3993, 50.0663], [-97.4027, 50.0601], [-97.4025, 49.9398], [-97.3853, 49.9432], [-97.3578, 49.9415], [-97.3536, 49.9443], [-97.3536, 49.9482], [-97.3441, 49.9504], [-97.3416, 49.9577], [-97.3313, 49.9577], [-97.3313, 49.9841], [-97.3339, 49.9931], [-97.3099, 50.0077], [-97.3091, 50.0156], [-97.2662, 50.0172], [-97.2636, 50.0133], [-97.2576, 50.011], [-97.2447, 50.011], [-97.243, 50.0127], [-97.2241, 50.0127], [-97.2224, 50.02], [-97.2121, 50.02], [-97.2122, 50.0351], [-97.2225, 50.0363]], [[-96.6262, 50.0535], [-96.6502, 50.0535], [-96.651, 50.0479], [-96.6888, 50.0474], [-96.6896, 50.0423], [-96.8046, 50.0419], [-96.8046, 50.0262], [-96.8072, 50.0251], [-96.8981, 50.0246], [-96.8989, 50.0094], [-96.88, 50.0066], [-96.8723, 50.0004], [-96.8697, 49.988], [-96.8722, 49.9611], [-96.8662, 49.9504], [-96.843, 49.9503], [-96.8405, 49.9487], [-96.8404, 49.9104], [-96.746, 49.9103], [-96.7443, 49.9193], [-96.7074, 49.9328], [-96.6946, 49.931], [-96.6663, 49.9344], [-96.6672, 49.9754], [-96.6492, 49.985], [-96.651, 50.0181], [-96.639, 50.0192], [-96.6381, 50.0271], [-96.6261, 50.0271]], [[-96.9316, 50.0494], [-96.953, 50.0269], [-96.9255, 50.0129], [-96.9024, 50.01], [-96.9015, 50.0258], [-96.8964, 50.0269], [-96.893, 50.0342], [-96.8939, 50.0494]], [[-96.6219, 50.0411], [-96.6227, 50.0254], [-96.6364, 50.0249], [-96.6364, 50.0181], [-96.6475, 50.017], [-96.6466, 49.9838], [-96.6638, 49.9749], [-96.662, 49.9333], [-96.6757, 49.9299], [-96.7014, 49.9294], [-96.7023, 49.9311], [-96.7057, 49.9311], [-96.74, 49.9193], [-96.7434, 49.9081], [-96.8404, 49.9082], [-96.8403, 49.8576], [-96.8643, 49.8565], [-96.8634, 49.8318], [-96.8101, 49.8058], [-96.8033, 49.8002], [-96.7681, 49.7839], [-96.7543, 49.7754], [-96.7191, 49.7731], [-96.6831, 49.7551], [-96.4943, 49.7532], [-96.4949, 50.041]], [[-96.9565, 50.0253], [-96.9736, 50.0073], [-96.9727, 50.005], [-96.9555, 49.9977], [-96.9564, 49.9758], [-96.9847, 49.9753], [-96.9847, 49.968], [-96.9967, 49.9674], [-96.9974, 49.9286], [-97.0189, 49.9275], [-97.0189, 49.9174], [-96.9554, 49.9162], [-96.9485, 49.9021], [-96.9484, 49.8853], [-96.9742, 49.8847], [-96.9742, 49.8713], [-96.9922, 49.8696], [-96.9475, 49.86], [-96.9192, 49.8588], [-96.8668, 49.834], [-96.8669, 49.8582], [-96.8437, 49.8598], [-96.8439, 49.9475], [-96.8671, 49.9476], [-96.8757, 49.9616], [-96.8731, 49.9886], [-96.8783, 50.0027], [-96.8886, 50.0061], [-96.9273, 50.0112], [-96.9522, 50.0247]], [[-97.7363, 49.9965], [-97.7361, 49.879], [-97.6881, 49.88], [-97.6803, 49.8828], [-97.6769, 49.8907], [-97.6581, 49.8941], [-97.5465, 49.895], [-97.5466, 49.9147], [-97.55, 49.9147], [-97.5551, 49.9203], [-97.5792, 49.9209], [-97.5852, 49.9243], [-97.5861, 49.9283], [-97.5964, 49.9311], [-97.5964, 49.9389], [-97.605, 49.9395], [-97.6093, 49.944], [-97.6333, 49.9485], [-97.6548, 49.966], [-97.6874, 49.9807], [-97.7157, 49.9841]], [[-96.8677, 49.8312], [-96.9192, 49.8566], [-96.9475, 49.8577], [-96.993, 49.8679], [-97.0179, 49.8707], [-97.0213, 49.8657], [-97.0195, 49.7965], [-97.0435, 49.7876], [-97.0426, 49.7747], [-97.0778, 49.7623], [-97.0769, 49.7522], [-97.1155, 49.7393], [-97.1172, 49.7371], [-97.1266, 49.7371], [-97.1275, 49.7405], [-97.1729, 49.7254], [-97.1728, 49.6731], [-97.2698, 49.6721], [-97.2706, 49.6372], [-97.3753, 49.6368], [-97.377, 49.6345], [-97.3907, 49.6357], [-97.4138, 49.6059], [-96.881, 49.6052], [-96.8964, 49.6266], [-97.032, 49.6279], [-97.032, 49.6414], [-97.0381, 49.6414], [-97.0432, 49.6448], [-97.0442, 49.7173], [-96.9507, 49.7189], [-96.9542, 49.7352], [-96.9937, 49.7577], [-96.9937, 49.778], [-96.9543, 49.8066], [-96.8891, 49.8071], [-96.8874, 49.8155], [-96.8779, 49.8155], [-96.8694, 49.8183]], [[-96.7612, 49.7765], [-96.8617, 49.8273], [-96.8651, 49.8239], [-96.8659, 49.8143], [-96.8857, 49.8132], [-96.8874, 49.8054], [-96.9534, 49.8043], [-96.9911, 49.7768], [-96.9902, 49.7577], [-96.9507, 49.7352], [-96.9464, 49.7144], [-96.9498, 49.702], [-96.9446, 49.6947], [-96.8237, 49.6946], [-96.8228, 49.7176], [-96.7714, 49.7181], [-96.7706, 49.7451], [-96.786, 49.7457], [-96.7861, 49.7743]], [[-97.4486, 49.8201], [-97.4485, 49.7937], [-97.4528, 49.7887], [-97.4528, 49.7847], [-97.4571, 49.7831], [-97.4579, 49.7549], [-97.4029, 49.7554], [-97.4012, 49.7403], [-97.3634, 49.7402], [-97.3617, 49.7329], [-97.2819, 49.7334], [-97.2802, 49.7317], [-97.2253, 49.7333], [-97.2253, 49.7524], [-97.2202, 49.753], [-97.2203, 49.7929], [-97.2263, 49.794], [-97.2263, 49.8126], [-97.2726, 49.8109], [-97.2872, 49.8081], [-97.3275, 49.8076], [-97.3293, 49.8059], [-97.3902, 49.8055], [-97.4039, 49.8077], [-97.4082, 49.8201]], [[-96.7835, 49.7732], [-96.7826, 49.7468], [-96.768, 49.7462], [-96.7679, 49.7164], [-96.8211, 49.7153], [-96.8201, 49.6535], [-96.7747, 49.6535], [-96.7738, 49.6461], [-96.712, 49.6455], [-96.7086, 49.6421], [-96.6236, 49.6415], [-96.6227, 49.6049], [-96.494, 49.6047], [-96.4941, 49.657], [-96.4992, 49.6576], [-96.6272, 49.7263], [-96.72, 49.7709], [-96.756, 49.7737]], [[-97.3171, 49.7306], [-97.3634, 49.7307], [-97.3652, 49.7385], [-97.4038, 49.7386], [-97.4055, 49.7538], [-97.4579, 49.7527], [-97.4587, 49.7426], [-97.4724, 49.742], [-97.4827, 49.7387], [-97.4861, 49.7179], [-97.5084, 49.7084], [-97.5169, 49.6735], [-97.5812, 49.6534], [-97.6532, 49.6062], [-97.4155, 49.6059], [-97.4147, 49.6104], [-97.3941, 49.6368], [-97.3795, 49.6362], [-97.3393, 49.6896], [-97.3325, 49.716]], [[-97.1781, 49.7231], [-97.2175, 49.7102], [-97.2244, 49.7102], [-97.2253, 49.731], [-97.2819, 49.7294], [-97.2836, 49.7311], [-97.3119, 49.7306], [-97.3308, 49.7132], [-97.3359, 49.689], [-97.3727, 49.639], [-97.2723, 49.6395], [-97.2715, 49.6743], [-97.1763, 49.6748]], [[-96.9507, 49.7161], [-97.0408, 49.7162], [-97.0406, 49.6465], [-97.0363, 49.6431], [-97.0286, 49.6425], [-97.0286, 49.629], [-96.899, 49.6294], [-96.9524, 49.7003]], [[-97.7356, 49.6063], [-97.6549, 49.6062], [-97.6549, 49.6085], [-97.5829, 49.655], [-97.5203, 49.6746], [-97.5135, 49.7027], [-97.7358, 49.703]], [[-96.9412, 49.6925], [-96.8784, 49.6081], [-96.8784, 49.6052], [-96.6261, 49.6049], [-96.6262, 49.6398], [-96.7103, 49.6399], [-96.7137, 49.6438], [-96.7755, 49.6439], [-96.7772, 49.6512], [-96.8227, 49.6513], [-96.8245, 49.6923]]];
var RIVERS = [[[-96.8032, 50.2151], [-96.811, 50.21], [-96.8066, 50.1943], [-96.8118, 50.1858], [-96.8152, 50.1847], [-96.8281, 50.1853], [-96.8392, 50.1786], [-96.8495, 50.1797], [-96.8589, 50.1786], [-96.8624, 50.1758], [-96.8624, 50.1724], [-96.8563, 50.1668], [-96.8598, 50.1634], [-96.8709, 50.1584], [-96.8769, 50.1522], [-96.8803, 50.1511], [-96.9147, 50.1506], [-96.9275, 50.1438], [-96.9275, 50.1393], [-96.9249, 50.136], [-96.9266, 50.1303], [-96.9481, 50.1225], [-96.9558, 50.1169], [-96.9523, 50.1028], [-96.9635, 50.0922], [-96.9643, 50.086], [-96.9711, 50.0759], [-96.9754, 50.0736], [-96.9823, 50.0736], [-96.99, 50.0697], [-96.9926, 50.0663], [-96.99, 50.059], [-96.9908, 50.0551], [-96.9968, 50.0523], [-97.0037, 50.0517], [-97.0088, 50.0484], [-97.0088, 50.0428], [-97.0131, 50.0388], [-97.0174, 50.0377], [-97.026, 50.0383], [-97.0311, 50.0349], [-97.0285, 50.0298]], [[-97.736, 49.8318], [-97.7292, 49.8312], [-97.7257, 49.8323], [-97.724, 49.8351], [-97.7137, 49.8407], [-97.7051, 49.8407], [-97.7026, 49.8373], [-97.6948, 49.834], [-97.6777, 49.8311], [-97.6708, 49.8317], [-97.6657, 49.835], [-97.6674, 49.8412], [-97.6554, 49.8468], [-97.64, 49.8496], [-97.6357, 49.8536], [-97.6365, 49.8603], [-97.6228, 49.8659], [-97.616, 49.8738], [-97.6117, 49.8743], [-97.5997, 49.8704], [-97.5902, 49.8692], [-97.5859, 49.8704], [-97.5774, 49.8765], [-97.5379, 49.8776], [-97.5208, 49.8871], [-97.5105, 49.8877], [-97.5053, 49.8866], [-97.5019, 49.8843], [-97.5019, 49.8804], [-97.4993, 49.8781], [-97.4804, 49.8753], [-97.4684, 49.8685], [-97.4504, 49.8691], [-97.4358, 49.8786], [-97.4229, 49.8831], [-97.4109, 49.8853], [-97.4032, 49.8853], [-97.3929, 49.8785], [-97.3826, 49.8791], [-97.3775, 49.8841], [-97.3706, 49.8875], [-97.344, 49.8835]], [[-97.1266, 49.7354], [-97.1223, 49.7354], [-97.1223, 49.7315], [-97.1292, 49.7259], [-97.1309, 49.7202], [-97.1257, 49.7174], [-97.1197, 49.7174], [-97.1137, 49.7135], [-97.1128, 49.7095], [-97.1274, 49.6944], [-97.1274, 49.691], [-97.1239, 49.6876], [-97.1136, 49.6837], [-97.1111, 49.6769], [-97.1171, 49.6708], [-97.1308, 49.6685], [-97.1393, 49.6629], [-97.1393, 49.6595], [-97.1307, 49.6533], [-97.1247, 49.6438], [-97.1281, 49.6382], [-97.1341, 49.6337], [-97.1479, 49.6298], [-97.1573, 49.6241], [-97.1581, 49.6191], [-97.1513, 49.6101], [-97.153, 49.6067]]];
var PLACES = [["Headingley", -97.4049, 49.8753], ["Oak Bluff", -97.3211, 49.7751], ["La Salle", -97.2772, 49.6957], ["St. Adolphe", -97.099, 49.6767], ["\xCEle-des-Ch\xEAnes", -96.9932, 49.713], ["Grande Pointe", -97.038, 49.7628], ["Lorette", -96.8808, 49.7425], ["Dugald", -96.8503, 49.8864], ["Oakbank", -96.8493, 49.9368], ["East St. Paul", -97.0295, 49.9811], ["West St. Paul", -97.14, 50.0119], ["Lilyfield", -97.2753, 50.0032]];

// src/admin/areamap.js
var LNG0 = -97.52;
var LNG1 = -96.77;
var LAT0 = 49.635;
var LAT1 = 50.135;
var COS = Math.cos(49.9 * Math.PI / 180);
var SCALE = 1300;
var W = Math.round((LNG1 - LNG0) * COS * SCALE);
var H = Math.round((LAT1 - LAT0) * SCALE);
var px = (lng, lat) => [(lng - LNG0) * COS * SCALE, (LAT1 - lat) * SCALE];
var f1 = (v) => v.toFixed(1);
var path = (ring, close) => {
  let d = "", last = "";
  ring.forEach((c) => {
    const p = px(c[0], c[1]).map(f1).join(" ");
    if (p !== last) {
      d += (d ? "L" : "M") + p;
      last = p;
    }
  });
  return d + (close ? "Z" : "");
};
var AREA_PATHS = AREAS.map((a) => path(a.ring, true));
var OUTSIDE_FILL = "#E6EBF5";
var RAMP = [[0, [214, 228, 253]], [0.5, [112, 148, 240]], [1, [27, 58, 158]]];
function lerp(t) {
  t = Math.max(0, Math.min(1, t));
  for (let i = 1; i < RAMP.length; i++) if (t <= RAMP[i][0]) {
    const [a, ca] = RAMP[i - 1], [b, cb] = RAMP[i], k = (t - a) / (b - a);
    return ca.map((v, j) => Math.round(v + (cb[j] - v) * k));
  }
  return RAMP[RAMP.length - 1][1];
}
var hex = (c) => "#" + c.map((v) => v.toString(16).padStart(2, "0")).join("");
function shade(n, max) {
  return hex(lerp(max > 0 ? n / max : 0));
}
var dark = (c) => 0.299 * c[0] + 0.587 * c[1] + 0.114 * c[2] < 150;
var AREA_NAMES = AREAS.map((a) => a.name);
var AREA_IDS = AREAS.map((a) => a.id);
var NUDGE = { W05: [-6, 0], W09: [6, 2], W10: [2, 0], W07: [10, 0] };
var SHORT = { "St. James-Assiniboia": "St. James" };
var SMALL = /* @__PURE__ */ new Set(["W09", "W10", "W11", "W12"]);
var LABELS = AREAS.map((a) => {
  const q = px(a.label[0], a.label[1]), n = NUDGE[a.id] || [0, 0];
  return [q[0] + n[0], q[1] + n[1]];
});
function areaMap(counts, outside) {
  const fmt2 = (n) => Number(n).toLocaleString("en-US");
  const max = Math.max(0, ...counts);
  let s = '<svg class="amap" viewBox="0 0 ' + W + " " + H + '" role="img" aria-label="Signs on site by Winnipeg community area. Darker blue means more signs."><title>Signs on site by community area</title><defs><clipPath id="amc"><rect width="' + W + '" height="' + H + '" rx="18"/></clipPath><linearGradient id="amg" x1="0" x2="1"><stop offset="0" stop-color="' + shade(0, 1) + '"/><stop offset=".5" stop-color="' + shade(0.5, 1) + '"/><stop offset="1" stop-color="' + shade(1, 1) + '"/></linearGradient></defs><g clip-path="url(#amc)"><rect width="' + W + '" height="' + H + '" fill="' + OUTSIDE_FILL + '"/>';
  SURROUND.forEach((r) => {
    s += '<path d="' + path(r, true) + '" fill="' + OUTSIDE_FILL + '" stroke="#F7F9FD" stroke-width="1.2" stroke-linejoin="round"/>';
  });
  RIVERS.forEach((r) => {
    s += '<path d="' + path(r, false) + '" fill="none" stroke="#A9C6F4" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/>';
  });
  PLACES.forEach((p) => {
    const [x, y] = px(p[1], p[2]);
    s += '<text x="' + f1(x) + '" y="' + f1(y + 3) + '" text-anchor="middle" font-size="9.5" fill="#7C8AA5" pointer-events="none">' + esc(p[0]) + "</text>";
  });
  AREAS.forEach((a, i) => {
    s += '<path d="' + AREA_PATHS[i] + '" fill="' + shade(counts[i] || 0, max) + '" stroke="#fff" stroke-width="2" stroke-linejoin="round"><title>' + esc(a.name) + ": " + fmt2(counts[i] || 0) + " signs</title></path>";
  });
  AREAS.forEach((a, i) => {
    const [x, y] = LABELS[i], n = counts[i] || 0, small = SMALL.has(a.id), light = dark(lerp(max > 0 ? n / max : 0));
    s += '<g text-anchor="middle" fill="' + (light ? "#fff" : "#0B2A5B") + '" pointer-events="none"><text x="' + f1(x) + '" y="' + f1(y - 4) + '" font-size="' + (small ? 8.5 : 10.5) + '" font-weight="500">' + esc(SHORT[a.name] || a.name) + '</text><text x="' + f1(x) + '" y="' + f1(y + (small ? 10 : 14)) + '" font-size="' + (small ? 13 : 18) + '" font-weight="700">' + fmt2(n) + "</text></g>";
  });
  s += '<g pointer-events="none"><rect x="12" y="12" width="150" height="46" rx="12" fill="#fff" fill-opacity=".92"/><text x="24" y="31" font-size="11" font-weight="500" fill="#44506A">Outside the city</text><text x="24" y="51" font-size="19" font-weight="700" fill="#0B2A5B">' + fmt2(outside || 0) + '</text></g><g pointer-events="none"><rect x="' + (W - 148) + '" y="' + (H - 44) + '" width="136" height="32" rx="10" fill="#fff" fill-opacity=".92"/><rect x="' + (W - 136) + '" y="' + (H - 36) + '" width="112" height="8" rx="4" fill="url(#amg)"/><text x="' + (W - 136) + '" y="' + (H - 16) + '" font-size="9.5" fill="#44506A">Fewer signs</text><text x="' + (W - 24) + '" y="' + (H - 16) + '" text-anchor="end" font-size="9.5" fill="#44506A">More</text></g>';
  return s + "</g></svg>";
}

// src/config.js
var SHEET_ID = "1qfNl8FndjffA1mx7Sx0ZlvDgTkcJh74viTnuhgLZRMw";
var SERVICE_ACCOUNT_EMAIL = "wrs-portal-reader@whererealtorssho-1728420615555.iam.gserviceaccount.com";
var CACHE_TTL = 300;
var SESSION_TTL = 86400;
var MAX_LOGIN_FAILS = 10;
var LOGIN_WINDOW = 900;
var SERVICES = ["For Sale", "Sold", "Fix", "Add", "Change", "Remove", "For Rent", "Sold w/ Post", "Delivery / Pickup", "Miscellaneous"];
var SVC_COLORS = {
  "add": { stripe: "#639922", label: "#3B6D11" },
  "remove": { stripe: "#E24B4A", label: "#A32D2D" },
  "for sale": { stripe: "#378ADD", label: "#185FA5" },
  "sold": { stripe: "#7F77DD", label: "#534AB7" },
  "fix": { stripe: "#EF9F27", label: "#854F0B" },
  "change": { stripe: "#EF9F27", label: "#854F0B" },
  "for rent": { stripe: "#1D9E75", label: "#0F6E56" },
  "sold w/ post": { stripe: "#7F77DD", label: "#534AB7" },
  "delivery / pickup": { stripe: "#888780", label: "#5F5E5A" },
  "miscellaneous": { stripe: "#888780", label: "#5F5E5A" }
};

// src/shared/sheets.js
async function getGoogleToken(privateKeyB64) {
  const now = Math.floor(Date.now() / 1e3);
  const b64url2 = (obj) => btoa(JSON.stringify(obj)).replace(/=/g, "").replace(/\+/g, "-").replace(/\//g, "_");
  const unsigned = `${b64url2({ alg: "RS256", typ: "JWT" })}.${b64url2({
    iss: SERVICE_ACCOUNT_EMAIL,
    scope: "https://www.googleapis.com/auth/spreadsheets",
    aud: "https://oauth2.googleapis.com/token",
    exp: now + 3600,
    iat: now
  })}`;
  const binaryKey = Uint8Array.from(atob(privateKeyB64), (c) => c.charCodeAt(0));
  const cryptoKey = await crypto.subtle.importKey("pkcs8", binaryKey, { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["sign"]);
  const sig = await crypto.subtle.sign("RSASSA-PKCS1-v1_5", cryptoKey, new TextEncoder().encode(unsigned));
  const sigB64 = btoa(String.fromCharCode(...new Uint8Array(sig))).replace(/=/g, "").replace(/\+/g, "-").replace(/\//g, "_");
  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: `grant_type=urn%3Aietf%3Aparams%3Aoauth%3Agrant-type%3Ajwt-bearer&assertion=${unsigned}.${sigB64}`
  });
  const data = await res.json();
  if (!data.access_token) throw new Error("Token error: " + JSON.stringify(data));
  return data.access_token;
}
async function getSheetData(token, sheetName) {
  const url = `https://sheets.googleapis.com/v4/spreadsheets/${SHEET_ID}/values/${encodeURIComponent(sheetName)}`;
  const res = await fetch(url, { headers: { Authorization: `Bearer ${token}` } });
  const data = await res.json();
  if (data.error) throw new Error("Sheet error: " + JSON.stringify(data.error));
  return data.values || [];
}
async function appendRow(token, values) {
  const url = `https://sheets.googleapis.com/v4/spreadsheets/${SHEET_ID}/values/Infinity%20List!A:O:append?valueInputOption=USER_ENTERED&insertDataOption=INSERT_ROWS`;
  const res = await fetch(url, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify({ values: [values] })
  });
  const data = await res.json();
  if (data.error) throw new Error("Append error: " + JSON.stringify(data.error));
  return data;
}
async function updateUserRow(token, rowIndex, username, password, agentMatch, office) {
  const url = `https://sheets.googleapis.com/v4/spreadsheets/${SHEET_ID}/values/USERS!A${rowIndex + 2}:D${rowIndex + 2}?valueInputOption=USER_ENTERED`;
  const res = await fetch(url, {
    method: "PUT",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify({ values: [[username, password, agentMatch, office]] })
  });
  const data = await res.json();
  if (data.error) throw new Error("Update error: " + JSON.stringify(data.error));
  return data;
}
function parseRows(rows) {
  if (!rows || rows.length < 2) return [];
  const hdrs = rows[0].map((h) => (h || "").toString().trim().toLowerCase());
  return rows.slice(1).map((row) => {
    const obj = {};
    hdrs.forEach((h, i) => {
      obj[h] = (row[i] || "").toString().trim();
    });
    return obj;
  });
}

// src/admin/charts.js
var AGE_RAMP = ["#DCE6FF", "#B4C8FA", "#86A5F2", "#4A78E6", "#1E40AF"];
var svcColor = (name) => (SVC_COLORS[String(name).toLowerCase()] || {}).stripe || "#888780";
var f12 = (n) => Math.round(n * 10) / 10;
var fmt = (n) => Number(n).toLocaleString("en-US");
function niceMax(v) {
  if (v <= 4) return 4;
  const pow = Math.pow(10, Math.floor(Math.log10(v))), m = v / pow;
  return (m <= 1 ? 1 : m <= 2 ? 2 : m <= 2.5 ? 2.5 : m <= 5 ? 5 : 10) * pow;
}
var mix = (hex2, t) => "#" + [1, 3, 5].map((k) => Math.round(parseInt(hex2.slice(k, k + 2), 16) * (1 - t) + 255 * t).toString(16).padStart(2, "0")).join("");
function columnChart(items, unit, opt = {}) {
  const live0 = opt.live !== false, sub = !!opt.sub;
  const W2 = 640, L = 38, R = 10, T = sub ? 38 : 18, B = sub ? 44 : 30, H2 = (opt.h || 240) + B, n = items.length;
  if (!n) return '<p class="muted">Nothing to show.</p>';
  const top = niceMax(Math.max(...items.map((i) => i.n))), slot = (W2 - L - R) / n, bw = Math.min(34, slot * 0.62), y = (v) => T + (1 - v / top) * (H2 - T - B);
  const grid = [0, 1, 2, 3, 4].map((k) => {
    const v = top * k / 4, yy = y(v);
    return '<line x1="' + L + '" x2="' + (W2 - R) + '" y1="' + f12(yy) + '" y2="' + f12(yy) + '" stroke="#E6E6EA" stroke-width="1"' + (k ? ' stroke-dasharray="3 4"' : "") + '/><text x="' + (L - 8) + '" y="' + f12(yy + 4) + '" text-anchor="end" class="ax">' + fmt(v) + "</text>";
  }).join("");
  const defs = opt.color ? items.map((it, i) => '<linearGradient id="cg' + i + '" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="' + mix(it.color, 0.22) + '"/><stop offset="1" stop-color="' + it.color + '"/></linearGradient>').join("") : '<linearGradient id="colg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#4A78E6"/><stop offset="1" stop-color="#1D4ED8"/></linearGradient>';
  const cols = items.map((it, i) => {
    const cx = L + slot * i + slot / 2, h = Math.max(2, H2 - B - y(it.n)), x0 = cx - bw / 2, y0 = H2 - B - h, r = Math.min(7, bw / 2, h), live = live0 && i === n - 1;
    const path2 = "M" + f12(x0) + " " + f12(H2 - B) + "V" + f12(y0 + r) + "Q" + f12(x0) + " " + f12(y0) + " " + f12(x0 + r) + " " + f12(y0) + "H" + f12(x0 + bw - r) + "Q" + f12(x0 + bw) + " " + f12(y0) + " " + f12(x0 + bw) + " " + f12(y0 + r) + "V" + f12(H2 - B) + "Z";
    const words = String(it.label).split(" "), lines = words.length > 1 && String(it.label).length > 9 ? [words.slice(0, Math.ceil(words.length / 2)).join(" "), words.slice(Math.ceil(words.length / 2)).join(" ")] : [String(it.label)];
    const small = lines.some((l) => l.length > 11) ? ' style="font-size:10px"' : "";
    return '<g><path d="' + path2 + '" fill="' + (live ? "#B4C8FA" : opt.color ? "url(#cg" + i + ")" : "url(#colg)") + '"' + (live ? ' stroke="#4A78E6" stroke-width="1.5" stroke-dasharray="4 3"' : "") + "><title>" + esc(it.label) + (live ? " (in progress)" : "") + ": " + fmt(it.n) + " " + esc(unit) + (it.sub ? " (" + esc(it.sub) + ")" : "") + '</title></path><text x="' + f12(cx) + '" y="' + f12(y0 - (sub ? 21 : 7)) + '" text-anchor="middle" class="vl">' + fmt(it.n) + "</text>" + (sub ? '<text x="' + f12(cx) + '" y="' + f12(y0 - 7) + '" text-anchor="middle" class="ax">' + esc(it.sub || "") + "</text>" : "") + lines.map((l, k) => '<text x="' + f12(cx) + '" y="' + (H2 - B + 17 + k * 13) + '" text-anchor="middle" class="ax"' + small + ">" + esc(l) + "</text>").join("") + "</g>";
  }).join("");
  return '<svg class="chart" viewBox="0 0 ' + W2 + " " + H2 + '" role="img" aria-label="' + esc(unit) + (opt.aria ? " " + esc(opt.aria) : " per week") + '"><defs>' + defs + "</defs>" + grid + cols + "</svg>";
}
function donut(segs, size, thick, big, small) {
  const total = segs.reduce((a, s) => a + s.n, 0), r = (size - thick) / 2, C = 2 * Math.PI * r, c = size / 2;
  let off = 0, out = '<circle cx="' + c + '" cy="' + c + '" r="' + r + '" fill="none" stroke="#ECECF0" stroke-width="' + thick + '"/>';
  if (total > 0) for (const s of segs) {
    if (s.n <= 0) continue;
    const len = Math.max(0.5, s.n / total * C - 2);
    out += '<circle cx="' + c + '" cy="' + c + '" r="' + r + '" fill="none" stroke="' + s.color + '" stroke-width="' + thick + '" stroke-dasharray="' + f12(len) + " " + f12(C - len) + '" stroke-dashoffset="' + f12(-off) + '" transform="rotate(-90 ' + c + " " + c + ')"><title>' + esc(s.label) + ": " + fmt(s.n) + "</title></circle>";
    off += s.n / total * C;
  }
  return '<svg class="donut" viewBox="0 0 ' + size + " " + size + '" role="img" aria-label="' + esc(small) + '">' + out + '<text x="' + c + '" y="' + (c + 2) + '" text-anchor="middle" class="dbig">' + esc(big) + '</text><text x="' + c + '" y="' + (c + 20) + '" text-anchor="middle" class="dsm">' + esc(small) + "</text></svg>";
}
function split(segs) {
  const total = segs.reduce((a, s) => a + s.n, 0) || 1;
  return '<div class="sp">' + segs.map((s) => '<div class="spi"><b>' + fmt(s.n) + '</b><span><i style="background:' + s.color + '"></i>' + esc(s.label) + " <em>" + Math.round(s.n / total * 100) + "%</em></span></div>").join("") + '</div><div class="stk" role="img" aria-label="Share of total">' + segs.filter((s) => s.n > 0).map((s) => '<span style="flex:' + s.n + ";background:" + s.color + '" title="' + esc(s.label) + ": " + fmt(s.n) + '"></span>').join("") + "</div>";
}

// src/admin/dashboard.js
var DASH_KEY = "dash_v1";
var TOKEN_KEY = "gtok_v1";
var num = (v) => {
  const n = Number(String(v == null ? "" : v).replace(/,/g, ""));
  return isFinite(n) ? n : 0;
};
function isoDay(v) {
  const s = String(v == null ? "" : v).trim();
  if (/^\d{4}-\d{2}-\d{2}/.test(s)) return s.slice(0, 10);
  let m = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  if (m) return m[3] + "-" + m[1].padStart(2, "0") + "-" + m[2].padStart(2, "0");
  if (/^\d{5}$/.test(s)) return new Date(Date.UTC(1899, 11, 30) + Number(s) * 864e5).toISOString().slice(0, 10);
  return s;
}
function parseDashboard(rows) {
  if (!rows || rows.length < 2) return null;
  const d = { meta: {}, kpi: {}, buckets: [], weekly: [], service30: [], onsiteService: [], topAgents: [], topOffices: [], attn: { queue: [], remove: [], old: [] }, areas: {}, areaOther: 0, geo: null, ageSvc: [], svcMed: {} };
  for (const r of rows.slice(1)) {
    const [kind, key, value, e1, e2, e3, e4] = r.map((x) => x == null ? "" : String(x));
    if (kind === "meta") d.meta[key] = value;
    else if (kind === "kpi") d.kpi[key] = num(value);
    else if (kind === "bucket") d.buckets.push({ label: key, n: num(value) });
    else if (kind === "weekly") d.weekly.push({ day: isoDay(key), n: num(value) });
    else if (kind === "service30") d.service30.push({ label: key, n: num(value) });
    else if (kind === "onsite_service") d.onsiteService.push({ label: key, n: num(value) });
    else if (kind === "onsite_age_service") d.ageSvc.push({ label: key, b: [num(value), num(e1), num(e2), num(e3), num(e4)] });
    else if (kind === "onsite_service_med") d.svcMed[key] = num(value);
    else if (kind === "top_agent") d.topAgents.push({ name: value, n: num(e1), office: e2, oldest: num(e3) });
    else if (kind === "top_office") d.topOffices.push({ name: value, n: num(e1), agents: num(e2), oldest: num(e3) });
    else if (kind === "area") {
      if (key === "other") d.areaOther = num(value);
      else d.areas[key] = num(value);
      d.geo = d.geo || {};
    } else if (kind === "geo") {
      d.geo = d.geo || {};
      d.geo[key] = num(value);
    } else if (kind === "attn_queue" || kind === "attn_remove" || kind === "attn_old") d.attn[kind.slice(5)].push({ address: value, agent: e1, service: e2, days: e3 === "" ? null : num(e3), office: e4 });
  }
  return d.kpi.onsite_total === void 0 ? null : d;
}
function parseSnapshots(rows) {
  if (!rows || rows.length < 3) return null;
  const hdr = rows[0].map((h) => String(h).trim().toLowerCase()), body = rows.slice(1).filter((r) => r && r[0]);
  const obj = (r) => {
    const o = { date: isoDay(r[0]) };
    hdr.forEach((h, i) => {
      if (i) o[h] = num(r[i]);
    });
    return o;
  };
  const last = obj(body[body.length - 1]), series = { onsite: [], queue: [] };
  for (const r of body.slice(-30)) {
    const o = obj(r);
    series.onsite.push(o.onsite || 0);
    series.queue.push(o.queue || 0);
  }
  for (let i = body.length - 2; i >= 0; i--) {
    const o = obj(body[i]);
    if (o.date < last.date) return { prev: o, last, series };
  }
  return null;
}
async function googleToken(KV, privateKeyB64) {
  try {
    const c = await KV.get(TOKEN_KEY);
    if (c) return c;
  } catch (e) {
  }
  const tok = await getGoogleToken(privateKeyB64);
  try {
    await KV.put(TOKEN_KEY, tok, { expirationTtl: 3e3 });
  } catch (e) {
  }
  return tok;
}
async function loadDashboard(env) {
  const KV = env.WRS_CACHE;
  let stale = null;
  try {
    const raw = await KV.get(DASH_KEY);
    if (raw) {
      const c = JSON.parse(raw);
      stale = c;
      if (Date.now() / 1e3 - c.ts < CACHE_TTL) return c;
    }
  } catch (e) {
  }
  try {
    const tok = await googleToken(KV, env.GOOGLE_PRIVATE_KEY);
    const url = `https://sheets.googleapis.com/v4/spreadsheets/${SHEET_ID}/values:batchGet?ranges=DASHBOARD&ranges=SNAPSHOTS&majorDimension=ROWS`;
    const res = await fetch(url, { headers: { Authorization: "Bearer " + tok } });
    const data = await res.json();
    if (data.error) throw new Error("Dashboard error: " + JSON.stringify(data.error));
    const [dash, snap] = (data.valueRanges || []).map((v) => v.values || []);
    const c = { ts: Math.floor(Date.now() / 1e3), dash: parseDashboard(dash), snap: parseSnapshots(snap) };
    try {
      await KV.put(DASH_KEY, JSON.stringify(c));
    } catch (e) {
    }
    return c;
  } catch (e) {
    console.error("wrs-portal dashboard error:", e && e.message ? e.message : e);
    return stale;
  }
}
function winnipegOffsetMin(ms) {
  const p = new Intl.DateTimeFormat("en-US", { timeZone: "America/Winnipeg", timeZoneName: "longOffset" }).formatToParts(new Date(ms)).find((x) => x.type === "timeZoneName");
  const m = p && p.value.match(/GMT([+-])(\d{2}):?(\d{2})?/);
  return m ? (m[1] === "-" ? -1 : 1) * (Number(m[2]) * 60 + Number(m[3] || 0)) : -360;
}
function minutesOld(generatedAt, nowMs) {
  const t = Date.parse(String(generatedAt) + "Z");
  if (isNaN(t)) return null;
  return Math.round((nowMs - (t - winnipegOffsetMin(t) * 6e4)) / 6e4);
}
var ago = (m) => m === null ? "unknown" : m < 1 ? "just now" : m < 60 ? m + " min ago" : m < 1440 ? Math.round(m / 60) + " h ago" : Math.round(m / 1440) + " days ago";
var MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
var dayLabel = (d) => {
  const m = String(d).match(/^\d{4}-(\d{2})-(\d{2})$/);
  return m ? MON[+m[1] - 1] + " " + +m[2] : String(d);
};
function delta(cur, prev, label, lowerIsBetter) {
  if (prev === void 0 || prev === null) return "";
  const d = cur - prev;
  if (d === 0) return '<span class="dl">no change ' + esc(label) + "</span>";
  const good = lowerIsBetter ? d < 0 : d > 0;
  return '<span class="dl ' + (good ? "up" : "dn") + '">' + (d > 0 ? "&#9650; +" : "&#9660; &minus;") + fmt(Math.abs(d)) + " " + esc(label) + "</span>";
}
var DASH_CSS = `
.dash{display:grid;gap:18px}
.dh{display:flex;justify-content:space-between;align-items:flex-end;gap:14px;flex-wrap:wrap}
.dh h2{margin:0;color:#fff}.dh .sub{margin:4px 0 0;color:#a9b4c4}
.finder{display:flex;flex:1 1 300px;max-width:440px;background:rgba(255,255,255,.94);border-radius:999px;padding:5px;box-shadow:0 6px 20px rgba(0,0,0,.25)}
.finder input{margin:0;flex:1;border:0;background:transparent;padding:9px 16px}.finder input:focus{outline:none;box-shadow:none}
.cta{display:inline-flex;align-items:center;justify-content:center;gap:8px;height:38px;padding:0 17px;border-radius:999px;font-size:13.5px;font-weight:600;white-space:nowrap;border:1px solid transparent;cursor:pointer;transition:transform .12s,box-shadow .2s}
.cta svg{width:16px;height:16px;fill:none;stroke:currentColor;stroke-width:2;stroke-linecap:round;stroke-linejoin:round}
.cta.solid{background:#0b0b0d;color:#fff}.cta.solid:hover{box-shadow:0 0 0 3px rgba(29,78,216,.25);transform:translateY(-1px)}
.cta.line{background:#fff;color:#0b0b0d;border-color:#cfcfd6}.cta.line:hover{border-color:#0b0b0d}
.finder .cta{height:36px}
.card{background:rgba(255,255,255,.94);-webkit-backdrop-filter:blur(16px) saturate(140%);backdrop-filter:blur(16px) saturate(140%);border:1px solid rgba(255,255,255,.65);border-radius:22px;padding:22px 24px;color:inherit;position:relative;min-width:0;box-shadow:0 14px 34px rgba(0,0,0,.30),inset 0 1px 0 rgba(255,255,255,.9)}
.card h3{margin:0;font-size:16px;font-weight:700;letter-spacing:-.01em}
.card .sub{margin:3px 0 16px;font-size:13px;font-weight:400;color:var(--quiet)}
.kpis{display:grid;grid-template-columns:repeat(6,minmax(0,1fr));gap:16px;align-items:stretch}
@media(max-width:1649px){.kpis{grid-template-columns:repeat(3,minmax(0,1fr))}}
.k .nu small{font-size:24px;font-weight:600;color:#6b7280;letter-spacing:0}.k .ft.one{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.k{display:flex;flex-direction:column;padding:12px 22px 12px;color:inherit}
.k .top{display:flex;justify-content:space-between;align-items:center;margin-bottom:-2px}
.k .lb{font-size:15px;font-weight:500;color:#48484a}
.k .bub{width:30px;height:30px;border-radius:11px;display:grid;place-items:center}
.k .bub svg{width:18px;height:18px;fill:none;stroke:currentColor;stroke-width:1.9;stroke-linecap:round;stroke-linejoin:round}
.k .row{display:flex;justify-content:space-between;align-items:flex-end;gap:8px;margin-top:0}
.k .nu{font-size:48px;font-weight:700;letter-spacing:-.035em;line-height:1}
.k .ft{font-size:17px;font-weight:500;color:#2c2c2e;margin-top:0;line-height:1.12}.k .ft.one{font-size:15px;font-weight:400}
.k .ck b{display:block;font-size:22px;font-weight:700;color:#1d1d1f;margin-top:0;line-height:1.15}.k .ck span{display:block;font-size:17px;line-height:1.15}
.dl-w{min-height:14px;font-size:12.5px;white-space:nowrap}.k .cta{height:30px;padding:0 14px;font-size:13px}
.k .kf{margin-top:auto;padding-top:4px;font-size:14px;font-weight:600;color:var(--blue-ink);display:flex;justify-content:space-between;align-items:center}
.k .kf.q{color:var(--quiet);font-weight:500}
/* clock digits: DSEG7 Classic Bold Italic by keshikan (SIL OFL 1.1), digits and colon only */
@font-face{font-family:Seg7;font-weight:700;font-style:italic;font-display:swap;src:url(data:font/woff2;base64,d09GMgABAAAAAAJ4AAsAAAAAB/wAAAItAAEAAAAAAAAAAAAAAAAAAAAAAAAAAAAABmAAPBEICosoiA8BNgIkAzQLHAAEIAUGByAbhgUAjsN0aycHTg0VteA1H35/77n4HEA2maWIcUtbKMrKD56Hy73GHBiHiy7aIOGJZAtwU2BpYOmaNAGz9X2ey+mNlXVRemYh3prWBm1j1r1f2xaFbQxwbYUo0DDzRiYZPt9U3W0rtBOcGdFzDJDSyT9mx/Q7OWluuGkoQCFlMIkED1OroypxQBp/3TdAfjNw8lxT2lSiAFhBEwYyFjlsSXGegHqJiMhCuK7JXbbEyhFBUBIAKL0C9AG8AGkBqIUGvNQCYlCI7EsOEcTgkEAMJpGIqyK2WEmJuWKMLZg+/2uirV2iKS8IyMottC9Q0ErL7QxQsstUrNJRyPXNLiixy5Vrpxd0+Cra5yg1rW9tS8tUTM8h9lQwdExvvkcgfmb83rIvvB32MiCPbmYBoMbZYBrYSxvSbfJU+wve2pPl48nT1c0BnTUrTmmtDH7fuXJAS34WO8YZhbpGk+qXs6i/Z/e3qAgxfl2qzezeUSVnsY0gPHjjqZh+1U9Hu82GF7JmlOI6dzriqe7J4kzutxrZkkyqc/6jzvI7Rg91GA9kLQMOvhlMH3WgjdKGvNp9++04Hab/ouKjcQ2PhVa4QxiHE+Lb1gdDxkPL621l47OtyEZfWNpofIqOttzO34lZiSvw32x7fuIvmcV0J/BVuLzxA/rTygxSUKbxWDmuCEJzAxUymHol0ggzngHKDu5J6j6OoCaolJ5geYFnNCEAlOCMJBI0tWIwQPiUWT2yCAA=) format('woff2')}
#ck-t{font-family:Seg7,'Courier New',monospace;font-weight:700;font-style:italic;letter-spacing:.02em}
@font-face{font-family:Seg14;font-weight:700;font-style:italic;font-display:swap;src:url(data:font/woff2;base64,d09GMgABAAAAAAI8AAsAAAAABJAAAAHyAAEAAAAAAAAAAAAAAAAAAAAAAAAAAAAABmAATBEICoRghBQBNgIkAxALDAAEIAUGByAbdwNAnoWx82IIjMqaTqW4uBdZZPd9PajnDMw7mHtBoiCDQmbyl+If2fHw9HV7tztz/STgQLMAc6gG94v2euRU7QHr12JTq1ARz7eWvxXwnW22zJaBT8+12TtAj2iZyGybBDk4JOaQnN/gVijrJj+DymReEQP/JVH2yrPkIDeF8mWOlnRktmGDixLFJ1AjapTgyQy70HKgcCwo+B8WlF4AGRG3VBSiRAg4G4jX4locCF0tyCAuAgAVkEAL1hXILvhQMqbGYZ9kG9LHUZPGf7UhNVpQbbyec4vmUk5EYemMtVlwv1pmWerAW61ZVUyFdWWlfaNvFVmVvdC6JZ4R6suJqg5NoaiskrFK/ary4zWVjHOqrRLWcaokUw8A+t5nGGiy8zM35BFx7itOvM5oS9tr2Gi4mprg4BH/fSnes29D1VZ34b4SFyF5q0svD8IjweWMynBFU2+/YIY9Hi6RdtBwRXXY47QtbV+01dlyiZurG2IrTGK/lJZo74kWw3rul/0qRx9f7WxyHVHs+W5Mdu2VkCSRpO3I6onoeegasyjO/tXGh56YfiSaxXH1zfscxm/q9n4/bjRO+K9lik8AL3zurgLAx4SXc0gSmD/9pKzmqftrhuBA0pg26FhWsfrg6gHEyLcqAyofNJ272W/ViggCwgg=) format('woff2')}
#ck-p{font-family:Seg14,'Courier New',monospace;font-weight:700;font-style:italic;letter-spacing:.04em;font-size:19px;margin-left:2px}
.cl{font-style:normal;animation:clb 1s steps(1) infinite}@keyframes clb{50%{opacity:.12}}@media (prefers-reduced-motion:reduce){.cl{animation:none}}
.k.kc .nu{font-size:52px;white-space:nowrap}.k.kc .nu small{font-size:28px}.k.kc .kf{margin-top:0;padding-top:4px;font-size:13px;white-space:nowrap;color:#48484a;font-weight:600}
a.k:hover{box-shadow:0 14px 34px rgba(0,0,0,.30),0 0 0 3px rgba(74,120,230,.55),0 0 28px rgba(74,120,230,.45)}
.spark{width:104px;height:36px;flex:none}
.dl{font-size:14px;font-weight:600;color:var(--quiet);display:block;margin-top:3px}
.dl.up{color:var(--green-ink)}.dl.dn{color:var(--red-ink)}
.pbar{height:7px;border-radius:999px;background:#ECECF0;margin-top:4px;overflow:hidden}.pbar i{display:block;height:100%;background:var(--blue);border-radius:999px}
.mt{border-color:rgba(239,159,39,.9);box-shadow:0 14px 34px rgba(0,0,0,.30),0 0 0 2px #EF9F27,0 0 30px rgba(239,159,39,.45)}
.mt .req{display:grid;gap:7px;margin:10px 0 2px}
.mt .req div{font-size:13px;line-height:1.35;display:flex;gap:8px;justify-content:space-between}
.mt .req span{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;min-width:0}.mt .req em{font-style:normal;color:var(--quiet);flex:none;font-size:12px}
.pulse{display:inline-block;width:11px;height:11px;border-radius:50%;background:#C98A0B;margin-left:10px;vertical-align:middle;animation:pl 1.8s infinite}
@keyframes pl{0%{box-shadow:0 0 0 0 rgba(201,138,11,.6)}70%{box-shadow:0 0 0 11px rgba(201,138,11,0)}100%{box-shadow:0 0 0 0 rgba(201,138,11,0)}}
@media(prefers-reduced-motion:reduce){.pulse{animation:none}}
.body{display:grid;grid-template-columns:minmax(0,1fr);gap:18px;grid-template-areas:"hero" "rail" "main"}
.hero{grid-area:hero;display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:18px;align-items:stretch}
.stack{display:flex;flex-direction:column;gap:18px;min-width:0}.stack>.card{flex:1}
@media(max-width:1499px){.hero{grid-template-columns:minmax(0,1fr)}.stack{flex-direction:row}.stack>.card{min-width:0;flex:1 1 0}}
@media(max-width:900px){.stack{flex-direction:column}}
.main-col{grid-area:main;display:grid;gap:18px;min-width:0}
.rail{grid-area:rail;align-self:start}
@media(min-width:1500px){.body{grid-template-columns:minmax(0,1fr) 370px;grid-template-areas:"hero hero" "charts rail" "tables ."}.main-col{display:contents}.main-col>.g.eq{grid-area:charts}.main-col>.g:not(.eq){grid-area:tables}.rail{align-self:stretch;display:flex;flex-direction:column}.rail .pane{flex:1;flex-direction:column}.rail .pane .cta{margin-top:auto}}
.g{display:grid;grid-template-columns:repeat(12,minmax(0,1fr));gap:18px;align-items:start}
.g.eq{align-items:stretch}.g.eq>.card{display:flex;flex-direction:column}.g.eq>.card>.splitw{margin:auto 0}
.c5{grid-column:span 5}.c6{grid-column:span 6}.c7{grid-column:span 7}
.chart{width:100%;height:auto;display:block}
.ax{font-size:11px;fill:#6e6e73}.vl{font-size:12.5px;font-weight:700;fill:#1d1d1f}
.donut{width:190px;height:190px;flex:none}.dbig{font-size:30px;font-weight:700;fill:#1d1d1f}.dsm{font-size:11.5px;fill:#6e6e73}

.mapc{container-type:inline-size;display:flex;flex-direction:column}.mapc .mapi{flex:1;align-items:center}
.mapi{display:grid;grid-template-columns:minmax(0,1.9fr) minmax(0,1fr);gap:22px;align-items:start}
@container (max-width:640px){.mapi{grid-template-columns:minmax(0,1fr)}.mapw{max-width:460px;margin:0 auto}}
.amap{width:100%;height:auto;display:block;font-family:inherit}
.arl{margin-top:0}.mapt .mapnote{margin-top:12px;font-size:12.5px}
.ar{display:grid;grid-template-columns:14px minmax(0,1fr) auto 42px;gap:10px;align-items:center;padding:5px 0;border-bottom:1px solid #EEF0F4;font-size:14px}
.ar i{width:14px;height:14px;border-radius:4px}.ar.sur i{border:1px solid #C9D0DE}
.ar span small{display:block;font-size:12px;color:#6b7280;font-weight:400}.ar b{font-weight:700}.ar em{font-style:normal;color:#6b7280;text-align:right}
.mapnote{margin:10px 0 0;padding:10px 12px;border-radius:12px;background:#FFF7E0;color:#6B4A00;font-size:13px;line-height:1.45}
.ageb{margin-top:18px;padding-top:14px;border-top:1px solid #EEF0F4}.ageb h4{font-size:13px;font-weight:500;color:#6b7280;margin:0 0 10px}
.agr{margin-bottom:12px}.agh{display:flex;justify-content:space-between;gap:10px;font-size:13px;margin-bottom:5px}.agh span{color:#6b7280}
.agbar{display:flex;gap:2px;height:14px;border-radius:7px;overflow:hidden}.agbar i{min-width:2px}
.agn{display:flex;gap:2px;margin-top:3px;font-size:11px;color:#4b5563}.agn span{text-align:center;min-width:2px;overflow:hidden}
.agl{display:flex;flex-wrap:wrap;gap:4px 14px;font-size:12px;color:#4b5563}.agl i{display:inline-block;width:10px;height:10px;border-radius:3px;margin-right:5px}
.splitw{display:flex;gap:22px;align-items:center;flex-wrap:wrap}
.leg{display:grid;gap:8px;flex:1;min-width:170px}
.leg div{display:grid;grid-template-columns:12px 1fr auto 40px;gap:9px;align-items:center;font-size:13.5px}
.leg i{width:12px;height:12px;border-radius:4px}.leg b{text-align:right}.leg em{font-style:normal;color:var(--quiet);text-align:right;font-size:12.5px}
.sp{display:flex;gap:30px;flex-wrap:wrap;margin-bottom:12px}
.spi b{display:block;font-size:32px;font-weight:700;letter-spacing:-.03em;line-height:1.1}
.spi span{display:flex;gap:7px;align-items:center;font-size:13.5px;margin-top:3px}.spi i{width:12px;height:12px;border-radius:4px}.spi em{font-style:normal;color:var(--quiet);font-size:12.5px}
.stk{display:flex;gap:2px;height:14px;border-radius:999px;overflow:hidden}.stk span{min-width:4px}
.sb{display:grid;gap:11px}
.sbr{display:grid;grid-template-columns:112px minmax(0,1fr);gap:12px;align-items:center}
.sbl{font-size:13.5px;font-weight:500}
.sbt{display:flex;align-items:center;gap:10px;min-width:0}
.sbf{display:block;height:20px;border-radius:7px;flex:none}
.sbv{font-size:13.5px;white-space:nowrap}.sbv b{font-weight:700}.sbv em{font-style:normal;color:var(--quiet);font-size:12.5px}
.mini{display:inline-block;height:8px;border-radius:999px;background:#1D4ED8;vertical-align:middle;margin-left:8px;min-width:3px}
.at{position:relative}
.at input{position:absolute;opacity:0;width:1px;height:1px}
.at .tabs{display:grid;gap:5px;margin:0 0 10px}
.at .tabs label{display:flex;justify-content:space-between;align-items:center;gap:10px;padding:6px 14px;border-radius:13px;background:#F2F2F5;font-size:13.5px;font-weight:500;cursor:pointer;color:#3a3a3c}
.at .tabs label b{font-weight:700}
.at .pane{display:none}
#at1:checked~.tabs label[for=at1],#at2:checked~.tabs label[for=at2],#at3:checked~.tabs label[for=at3],#at4:checked~.tabs label[for=at4]{background:#0b0b0d;color:#fff}
#at1:focus-visible~.tabs label[for=at1],#at2:focus-visible~.tabs label[for=at2],#at3:focus-visible~.tabs label[for=at3],#at4:focus-visible~.tabs label[for=at4]{outline:3px solid #4A78E6;outline-offset:2px}
#at1:checked~.p1,#at2:checked~.p2,#at3:checked~.p3,#at4:checked~.p4{display:flex;flex-direction:column}.pane .it:nth-child(n+4){display:none}.at .pane{min-height:188px}
.pane .it{display:flex;justify-content:space-between;gap:10px;align-items:center;padding:5px 0;border-bottom:1px solid var(--line);font-size:13.5px}
.pane .it div{min-width:0}.pane .it b{display:block;font-weight:600;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.pane .it small{color:var(--quiet);font-size:12.5px}
.pane .ok{padding:14px 0;color:var(--quiet);font-size:13.5px}
.pane .cta{margin-top:14px;width:100%}
.stale{margin:0}

@media(max-width:1000px){.kpis{grid-template-columns:repeat(2,minmax(0,1fr))}}
@media(max-width:1000px){.c5,.c6,.c7{grid-column:span 12}}
@media(max-width:560px){.kpis{grid-template-columns:1fr}.sbr{grid-template-columns:92px minmax(0,1fr)}.donut{width:160px;height:160px}}
`;
var tbl = (head, rows) => '<div class="tblwrap"><table class="tbl"><thead><tr>' + head.map((h) => "<th>" + h + "</th>").join("") + "</tr></thead><tbody>" + (rows.join("") || '<tr><td colspan="' + head.length + '" class="muted">Nothing to show.</td></tr>') + "</tbody></table></div>";
var arrow = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6"/></svg>';
function renderDashboard(session, cache, stats, nowMs) {
  const d = cache && cache.dash, newCount = stats.newMaint;
  if (!d) {
    return adminShell(session, "dash", `<div class="panel wide"><h2>Dashboard</h2><div class="empty" style="box-shadow:none;padding:30px 0"><h3>No data yet</h3><p>The Sheet has not written the DASHBOARD tab yet. In the Sheet's Apps Script, run <b>wrsRefreshDashboard</b> once, then reload this page.</p></div></div>`, newCount);
  }
  const k = d.kpi, prev = cache.snap && cache.snap.prev, age = minutesOld(d.meta.generated_at, nowMs);
  const since = prev ? "since " + prev.date.slice(5) : "";
  const share = (a, b) => b ? Math.round(a / b * 100) : 0;
  const weeks = d.weekly.map((w) => ({ label: dayLabel(w.day), n: w.n }));
  const stale = age !== null && age > 45 ? '<div class="notice err stale" role="alert"><span>This data is ' + esc(ago(age)) + ". The Sheet refresh may have stopped; check the trigger in Apps Script.</span></div>" : "";
  const bub = (ic, bg, fg) => '<span class="bub" style="background:' + bg + ";color:" + fg + '">' + icon(ic) + "</span>";
  const kpiTop = (label, ic, bg, fg) => '<div class="top"><span class="lb">' + label + "</span>" + bub(ic, bg, fg) + "</div>";
  const lm = (stats.latestMaint || [])[0];
  const maint = '<section class="card k' + (newCount ? " mt" : "") + '" aria-label="Maintenance requests">' + kpiTop("Maintenance requests", "wrench", "#FFF1CC", "#854D0E") + '<div class="row"><div class="nu">' + newCount + (newCount ? '<span class="pulse" aria-hidden="true"></span>' : "") + "</div></div>" + (newCount && lm ? '<div class="ft one"><b>' + esc(lm.username) + "</b> " + esc(String(lm.address || lm.message).slice(0, 50)) + "</div>" : '<div class="ft">No new requests from realtors.</div>') + '<div class="kf"><a class="cta ' + (newCount ? "solid" : "line") + '" href="/admin/maintenance">Open inbox' + arrow + "</a></div></section>";
  const cp = clockParts(nowMs);
  const clock = '<section class="card k kc" aria-label="Today in Winnipeg">' + kpiTop("Today in Winnipeg", "calendar", "#E6EDFF", "#1E40AF") + '<div class="row"><div class="nu"><span id="ck-t"><span id="ck-h">' + esc(cp.time.split(":")[0]) + '</span><i class="cl">:</i><span id="ck-m">' + esc(cp.time.split(":")[1]) + '</span></span> <small id="ck-p">' + esc(cp.ampm) + '</small></div></div><div class="ft ck"><b id="ck-w">' + esc(cp.weekday) + '</b><span id="ck-d">' + esc(cp.date) + '</span></div><div class="kf q"><span id="ck-k">Week ' + cp.week + " &middot; " + cp.left + " days left in " + cp.year + "</span></div><script>(function(){var cp=" + clockParts.toString() + ';function s(i,v){var e=document.getElementById(i);if(e)e.textContent=v}function tick(){var c=cp(Date.now());var q=c.time.split(":");s("ck-h",q[0]);s("ck-m",q[1]);s("ck-p",c.ampm);s("ck-w",c.weekday);s("ck-d",c.date);s("ck-k","Week "+c.week+" \xB7 "+c.left+" days left in "+c.year)}setInterval(tick,15000);document.addEventListener("visibilitychange",tick)})();<\/script></section>';
  const linkCard = (href, label, ic, bg, fg, n, spark, ft, dl, cta) => '<a class="card k" href="' + href + '" target="_blank" rel="noopener" aria-label="' + esc(label) + ": " + fmt(n) + '. Opens the list in a new tab">' + kpiTop(label, ic, bg, fg) + '<div class="row"><div class="nu">' + fmt(n) + "</div>" + spark + '</div><div class="ft">' + ft + '</div><div class="dl-w">' + dl + '</div><div class="kf"><span>' + cta + "</span>&rsaquo;</div></a>";
  const onsite = linkCard("/admin/signs", "Signs on site", "pin", "#E6EDFF", "#1E40AF", k.onsite_total, "", fmt(k.agents_with_onsite) + " realtors", delta(k.onsite_total, prev && prev.onsite, since), "View all signs on site");
  const queue = linkCard("/admin/signs?view=queue", "In queue", "clock", "#E8F5DC", "#2F6B12", k.queue_total, "", k.queue_total ? "oldest " + fmt(k.queue_oldest_days) + " days" : "queue is empty", delta(k.queue_total, prev && prev.queue, since, true), "View all requests in queue");
  const reqs = '<section class="card k" aria-label="Requests">' + kpiTop("Requests, last 30 days", "calendar", "#FFF1CC", "#854D0E") + '<div class="row"><div class="nu">' + fmt(k.requests_30d) + '</div></div><div class="ft">' + fmt(k.requests_7d) + ' in the last 7 days</div><div class="dl-w">' + delta(k.requests_30d, k.requests_prev_30d, "vs previous 30 days") + '</div><div class="kf q">Weekly detail below</div></section>';
  const pct = share(stats.portalUsers, k.agents_with_onsite);
  const portal = '<section class="card k" aria-label="Portal access">' + kpiTop("Portal access", "user", "#ECECF0", "#3a3a3c") + '<div class="row"><div class="nu">' + fmt(stats.portalUsers) + '</div></div><div class="ft" title="Realtors with signs on site">of ' + fmt(k.agents_with_onsite) + " realtors (" + pct + '%)</div><div class="pbar" role="img" aria-label="' + pct + ' percent"><i style="width:' + Math.max(pct, 1) + '%"></i></div><div class="kf"><a class="cta line" href="/admin/users">Add users' + arrow + "</a></div></section>";
  const pane = (cls, items, n, href, label) => '<div class="pane ' + cls + '">' + (items.length ? items.map((i) => '<div class="it"><div><b>' + esc(i.address || "-") + "</b><small>" + esc(i.agent) + "</small></div>" + (i.text ? '<span class="chip">' + esc(i.text) + "</span>" : i.days === null ? '<span class="muted">no date</span>' : '<span class="chip' + (i.days > 365 ? " off" : i.days > 30 ? " warn" : "") + '">' + fmt(i.days) + " d</span>") + "</div>").join("") : '<div class="ok">Nothing here right now.</div>') + '<a class="cta solid" href="' + href + '" target="_blank" rel="noopener">' + label + " (" + fmt(n) + ")" + arrow + "</a></div>";
  const rem = stats.removals || null;
  const attn = '<section class="card at rail" aria-label="Needs attention"><h3>Needs attention</h3><p class="sub">Pick a list. The oldest are shown.</p><input type="radio" name="at" id="at1" checked><input type="radio" name="at" id="at2"><input type="radio" name="at" id="at3">' + (rem ? '<input type="radio" name="at" id="at4">' : "") + '<div class="tabs" role="presentation"><label for="at1">In queue over 30 days <b>' + fmt(k.queue_gt30) + '</b></label><label for="at2">Removals in queue <b>' + fmt(k.pending_removes) + '</b></label><label for="at3">On site over 1 year <b>' + fmt(k.onsite_gt365) + "</b></label>" + (rem ? '<label for="at4">Removals to check <b>' + fmt(rem.todo) + "</b></label>" : "") + "</div>" + pane("p1", d.attn.queue, k.queue_gt30, "/admin/signs?view=queue&min=30", "View all") + pane("p2", d.attn.remove, k.pending_removes, "/admin/signs?view=queue&service=Remove", "View all") + pane("p3", d.attn.old, k.onsite_gt365, "/admin/signs?min=365", "View all") + (rem ? pane("p4", rem.items, rem.todo, "/admin/removals", "View all") : "") + "</section>";
  const buckets = d.buckets.filter((b) => b.n > 0 || b.label !== "No valid date").map((b, i) => ({ label: b.label, n: b.n, color: b.label === "No valid date" ? "#C9D3D3" : AGE_RAMP[Math.min(i, AGE_RAMP.length - 1)] }));
  const maxA = Math.max(1, ...d.topAgents.map((a) => a.n)), maxO = Math.max(1, ...d.topOffices.map((o) => o.n));
  const bar = (n, max) => '<span class="mini" style="width:' + Math.max(3, Math.round(n / max * 70)) + 'px"></span>';
  let mapCard;
  if (!d.geo) {
    mapCard = '<section class="card"><h3>Signs on site by area</h3><p class="sub">Not set up yet. In the Sheet, create an empty tab named <b>GEO</b>, then run <b>wrsRefreshDashboard</b> once in Apps Script and accept the new Maps permission. The map fills in over a few days.</p></section>';
  } else {
    const counts = AREA_IDS.map((id) => d.areas[id] || 0), placed = counts.reduce((a, b) => a + b, 0) + d.areaOther, top = Math.max(0, ...counts);
    const rows = counts.map((n, i) => ({ i, n })).sort((a, b) => b.n - a.n).map((r) => '<div class="ar"><i style="background:' + shade(r.n, top) + '"></i><span>' + esc(AREA_NAMES[r.i]) + "</span><b>" + fmt(r.n) + "</b><em>" + share(r.n, placed) + "%</em></div>").join("") + '<div class="ar sur"><i style="background:' + OUTSIDE_FILL + '"></i><span>Outside the city<small>Headingley, East and West St. Paul, Oakbank, Lorette and other towns</small></span><b>' + fmt(d.areaOther) + "</b><em>" + share(d.areaOther, placed) + "%</em></div>";
    mapCard = `<section class="card mapc" aria-label="Signs on site by area"><h3>Signs on site by area</h3><p class="sub">Winnipeg's twelve community areas. Darker blue means more signs; the percent is of the signs located so far.</p><div class="mapi"><div class="mapw">` + areaMap(counts, d.areaOther) + '</div><div class="mapt"><div class="arl">' + rows + "</div></div></div></section>";
  }
  const AGE_LBL = ["0-30 days", "31-90 days", "91-180 days", "181-365 days", "Over 1 year"];
  const ageBlock = d.ageSvc.length ? '<div class="ageb"><h4>How old, by service</h4>' + d.ageSvc.map((r) => {
    const t = r.b.reduce((a, b) => a + b, 0) || 1;
    return '<div class="agr"><div class="agh"><b>' + esc(r.label) + "</b><span>" + fmt(t) + " signs, median " + fmt(d.svcMed[r.label] || 0) + ' days</span></div><div class="agbar" role="img" aria-label="' + esc(r.label) + " by age: " + r.b.map((n, i) => AGE_LBL[i] + " " + Math.round(n / t * 100) + "%").join(", ") + '">' + r.b.map((n, i) => n ? '<i style="flex:' + n + ";background:" + AGE_RAMP[i] + '" title="' + AGE_LBL[i] + ": " + fmt(n) + '"></i>' : "").join("") + '</div><div class="agn">' + r.b.map((n, i) => n ? '<span style="flex:' + n + '">' + (n / t >= 0.07 ? Math.round(n / t * 100) + "%" : "") + "</span>" : "").join("") + "</div></div>";
  }).join("") + '<div class="agl">' + AGE_LBL.map((l, i) => '<span><i style="background:' + AGE_RAMP[i] + '"></i>' + l + "</span>").join("") + "</div></div>" : "";
  const hero = '<div class="hero">' + mapCard + '<div class="stack"><section class="card"><h3>Requests per week</h3><p class="sub">New orders entered in the Sheet. The lighter column is the week in progress.</p>' + columnChart(weeks, "requests", { h: 148 }) + '</section><section class="card"><h3>Requests by service</h3><p class="sub">Last 30 days, share of all requests.</p>' + columnChart(d.service30.map((x) => ({ label: x.label, n: x.n, color: svcColor(x.label), sub: share(x.n, k.requests_30d) + "%" })), "requests", { live: false, color: true, sub: true, h: 148, aria: "by service, last 30 days" }) + "</section></div></div>";
  const main = '<div class="main-col"><div class="g eq"><section class="card c6"><h3>How long signs have been on site</h3><p class="sub">Median ' + fmt(k.onsite_median_days) + " days, oldest " + fmt(k.onsite_oldest_days) + ' days. Darker means older.</p><div class="splitw">' + donut(buckets, 190, 26, fmt(k.onsite_total), "on site") + '<div class="leg">' + buckets.map((b) => '<div><i style="background:' + b.color + '"></i><span>' + esc(b.label) + "</span><b>" + fmt(b.n) + "</b><em>" + share(b.n, k.onsite_total) + "%</em></div>").join("") + '</div></div></section><section class="card c6"><h3>Signs on site by service</h3><p class="sub">What is installed today, and how old it is.</p>' + split(d.onsiteService.map((s) => ({ label: s.label, n: s.n, color: svcColor(s.label) }))) + ageBlock + '</section></div><div class="g"><section class="card c6"><h3>Top 10 realtors</h3><p class="sub">Most signs on site. The ones to talk to first.</p>' + tbl(["Realtor", "Office", "On site", "Oldest"], d.topAgents.slice(0, 10).map((a) => '<tr><td><a href="/admin/users?q=' + encodeURIComponent(a.name) + '">' + esc(a.name) + "</a></td><td>" + esc(a.office) + "</td><td><b>" + fmt(a.n) + "</b>" + bar(a.n, maxA) + "</td><td>" + fmt(a.oldest) + " d</td></tr>")) + '</section><section class="card c6"><h3>Top 10 offices</h3><p class="sub">Where your signs are concentrated.</p>' + tbl(["Office", "On site", "Realtors", "Oldest"], d.topOffices.slice(0, 10).map((o) => "<tr><td>" + esc(o.name) + "</td><td><b>" + fmt(o.n) + "</b>" + bar(o.n, maxO) + "</td><td>" + fmt(o.agents) + "</td><td>" + fmt(o.oldest) + " d</td></tr>")) + "</section></div></div>";
  const body = '<div class="dash">' + noteHTML("ok", stats.note) + stale + '<div class="dh"><div><h2>Dashboard Estate Signs</h2><div class="sub">Updated ' + esc(ago(age)) + '. Signs shown are installed and not yet removed, as recorded in the Sheet.</div></div><form class="finder" method="GET" action="/admin/users"><input type="search" name="q" placeholder="Find a realtor, office or Sheet name" aria-label="Find a realtor"><button class="cta solid" type="submit">Search</button></form></div><div class="kpis">' + clock + onsite + queue + reqs + portal + maint + '</div><div class="body">' + hero + main + attn + "</div></div><style>" + DASH_CSS + "</style>";
  return adminShell(session, "dash", body, newCount);
}

// src/admin/signs.js
var SIGNS_KEY = "signs_v1";
var PER_PAGE = 50;
function buildSignsText(values) {
  const meta = JSON.parse(values[0][0]);
  return JSON.stringify({ ts: Math.floor(Date.now() / 1e3), counts: meta.counts, services: meta.services }) + "\n" + values.slice(1).map((r) => r[0]).join("\n");
}
async function loadSigns(env) {
  const KV = env.WRS_CACHE;
  let stale = null;
  try {
    const raw = await KV.get(SIGNS_KEY);
    if (raw) {
      stale = raw;
      const meta = JSON.parse(raw.slice(0, raw.indexOf("\n")));
      if (Date.now() / 1e3 - meta.ts < CACHE_TTL) return raw;
    }
  } catch (e) {
  }
  try {
    const tok = await googleToken(KV, env.GOOGLE_PRIVATE_KEY);
    const res = await fetch(`https://sheets.googleapis.com/v4/spreadsheets/${SHEET_ID}/values/SIGNS!H1:H`, { headers: { Authorization: "Bearer " + tok } });
    const data = await res.json();
    if (data.error) throw new Error("Signs error: " + JSON.stringify(data.error));
    const text = buildSignsText(data.values || []);
    try {
      await KV.put(SIGNS_KEY, text);
    } catch (e) {
    }
    return text;
  } catch (e) {
    console.error("wrs-portal signs error:", e && e.message ? e.message : e);
    return stale;
  }
}
function querySigns(text, { view, min = 0, max = 0, service = "", q = "", page = 1, perPage = PER_PAGE }) {
  const lines = text.split("\n"), svc = service.toLowerCase(), needle = q.toLowerCase();
  const start = perPage ? (page - 1) * perPage : 0;
  let total = 0;
  const picked = [];
  for (let i = 1; i < lines.length; i++) {
    const ln = lines[i], a = ln.indexOf("	");
    if (a === -1 || ln.slice(0, a) !== view) continue;
    const b = ln.indexOf("	", a + 1), c = ln.indexOf("	", b + 1), d = ln.indexOf("	", c + 1), e = ln.indexOf("	", d + 1);
    const days = ln.slice(a + 1, b);
    if ((min || max) && days === "") continue;
    if (min && +days < min) continue;
    if (max && +days > max) continue;
    if (svc && ln.slice(b + 1, c) !== svc) continue;
    if (needle && !ln.slice(c + 1, d).includes(needle)) continue;
    total++;
    if (!perPage) picked.push(ln.slice(d + 1, e));
    else if (total > start && picked.length < perPage) picked.push([days, ln.slice(e + 1)]);
  }
  if (!perPage) return { total, items: picked };
  return { total, items: picked.map(([days, js]) => {
    const [date, address, service2, agent, office] = JSON.parse(js);
    return { days: days === "" ? null : +days, date, address, service: service2, agent, office };
  }) };
}
function parseSignsQuery(url, services) {
  const sp = url.searchParams;
  const view = sp.get("view") === "queue" ? "queue" : "onsite";
  const num2 = (v) => {
    const n = parseInt(v, 10);
    return n > 0 ? Math.min(n, 3650) : 0;
  };
  const min = num2(sp.get("min")), max = num2(sp.get("max"));
  const service = services.includes(sp.get("service")) ? sp.get("service") : "";
  const q = (sp.get("q") || "").trim().slice(0, 80);
  const page = Math.max(1, Math.min(1e3, parseInt(sp.get("p"), 10) || 1));
  return { view, min, max, service, q, page };
}
var qs = (o) => {
  const p = Object.entries(o).filter(([, v]) => v !== "" && v !== 0 && v !== 1 && v != null).map(([k, v]) => k + "=" + encodeURIComponent(v));
  return p.length ? "?" + p.join("&") : "";
};
var signsCsv = (csvRows) => ["Status,Days,Requested,Address,Service,Realtor,Office"].concat(csvRows).join("\r\n") + "\r\n";
var SIGNS_CSS = `
.sg-h{display:flex;justify-content:space-between;align-items:flex-end;gap:14px;flex-wrap:wrap;margin-bottom:6px}
.sg-tabs{display:flex;gap:8px;margin:14px 0}
.sg-tabs a{display:inline-flex;gap:8px;align-items:center;padding:9px 16px;border-radius:999px;background:#F2F2F5;font-size:14px;font-weight:600;color:#3a3a3c}
.sg-tabs a.on{background:#0b0b0d;color:#fff}.sg-tabs a b{font-weight:700}
.sg-r{display:flex;gap:8px;align-items:center}.sg-r span{font-size:13px;color:var(--quiet)}.sg-r input{width:100%}
.sg-f{display:grid;grid-template-columns:minmax(180px,1fr) 230px 170px auto;gap:10px;margin:0 0 16px;align-items:center}
.sg-f input,.sg-f select{margin:0}
.sg-p{display:flex;justify-content:space-between;align-items:center;gap:12px;margin-top:14px;flex-wrap:wrap}
.dot{display:inline-block;width:9px;height:9px;border-radius:3px;margin-right:7px;vertical-align:baseline}
@media(max-width:700px){.sg-f{grid-template-columns:1fr 1fr}}
`;
function renderSigns(session, text, query, result, newCount, remTodo) {
  if (!text) {
    return adminShell(session, "signs", '<div class="panel wide"><h2>Signs</h2><div class="empty" style="box-shadow:none;padding:30px 0"><h3>The list is not ready yet</h3><p>The Sheet has not written the SIGNS tab. Create an empty tab named <b>SIGNS</b> in the Sheet, paste the newest script, run <b>wrsRefreshDashboard</b> once and reload.</p></div></div>', newCount);
  }
  const meta = JSON.parse(text.slice(0, text.indexOf("\n"))), { view, min, max, service, q, page } = query;
  const keep = { min, max, service, q };
  const pages = Math.max(1, Math.ceil(result.total / PER_PAGE)), from = result.total ? (page - 1) * PER_PAGE + 1 : 0, to = Math.min(result.total, page * PER_PAGE);
  const tab = (v, label, n) => '<a href="/admin/signs' + qs({ view: v === "onsite" ? "" : v }) + '"' + (view === v ? ' class="on" aria-current="page"' : "") + ">" + label + " <b>" + fmt(n) + "</b></a>";
  const rows = result.items.map((i) => "<tr><td>" + esc(i.address || "-") + '</td><td><a href="/admin/users?q=' + encodeURIComponent(i.agent) + '">' + esc(i.agent || "-") + "</a></td><td>" + esc(i.office) + '</td><td><i class="dot" style="background:' + svcColor(i.service) + '"></i>' + esc(i.service) + "</td><td>" + esc(i.date) + "</td><td>" + (i.days === null ? '<span class="muted">no date</span>' : '<span class="chip' + (i.days > 365 ? " off" : i.days > 90 ? " warn" : "") + '">' + fmt(i.days) + " d</span>") + "</td></tr>").join("") || '<tr><td colspan="6" class="muted">No signs match these filters.</td></tr>';
  const sel = (name, opts, cur) => '<select name="' + name + '" aria-label="' + name + '">' + opts.map(([v, l]) => '<option value="' + esc(v) + '"' + (String(v) === String(cur) ? " selected" : "") + ">" + esc(l) + "</option>").join("") + "</select>";
  const pager = (label, p, on) => on ? '<a class="btn ghost sm" href="/admin/signs' + qs({ view: view === "onsite" ? "" : view, ...keep, p }) + '">' + label + "</a>" : '<span class="btn ghost sm" style="opacity:.4">' + label + "</span>";
  const body = '<div class="panel wide"><div class="sg-h"><div><h2>Signs</h2><div class="sub">Installed signs and open requests, oldest first. Updated with the Sheet every 10 minutes.</div></div><a class="btn dark sm" href="/admin/signs.csv' + qs({ view: view === "onsite" ? "" : view, ...keep }) + '">Export CSV</a></div><nav class="sg-tabs" aria-label="Signs">' + tab("onsite", "On site", meta.counts.onsite) + tab("queue", "In queue", meta.counts.queue) + '<a href="/admin/removals">Removals to check' + (remTodo == null ? "" : " <b>" + fmt(remTodo) + "</b>") + '</a></nav><form class="sg-f" method="GET" action="/admin/signs"><input type="hidden" name="view" value="' + view + '"><input type="search" name="q" placeholder="Search address, realtor or office" value="' + esc(q) + '" aria-label="Search"><div class="sg-r" role="group" aria-label="Age in days"><input type="number" name="min" min="0" max="3650" inputmode="numeric" placeholder="From day" value="' + (min || "") + '" aria-label="From day"><span>to</span><input type="number" name="max" min="0" max="3650" inputmode="numeric" placeholder="To day" value="' + (max || "") + '" aria-label="To day"></div>' + sel("service", [["", "All services"]].concat(meta.services.map((s) => [s, s])), service) + '<button class="btn dark" type="submit">Apply</button></form><div class="tblwrap"><table class="tbl"><thead><tr><th>Address</th><th>Realtor</th><th>Office</th><th>Service</th><th>Requested</th><th>Age</th></tr></thead><tbody>' + rows + '</tbody></table></div><div class="sg-p"><span class="muted">' + (result.total ? fmt(from) + " to " + fmt(to) + " of " + fmt(result.total) : "0 results") + '</span><div class="acts">' + pager("Previous", page - 1, page > 1) + pager("Next", page + 1, page < pages) + "</div></div></div><style>" + SIGNS_CSS + "</style>";
  return adminShell(session, "signs", body, newCount);
}

// src/admin/removals.js
var REMOVALS_KEY = "removals_v1";
var REM_PER_PAGE = 50;
function buildRemovalsText(values) {
  const meta = JSON.parse(values[0][0]);
  return JSON.stringify({ ts: Math.floor(Date.now() / 1e3), total: meta.total }) + "\n" + values.slice(1).map((r) => r[0]).join("\n");
}
async function loadRemovals(env) {
  const KV = env.WRS_CACHE;
  let stale = null;
  try {
    const raw = await KV.get(REMOVALS_KEY);
    if (raw) {
      stale = raw;
      const meta = JSON.parse(raw.slice(0, raw.indexOf("\n") === -1 ? raw.length : raw.indexOf("\n")));
      if (Date.now() / 1e3 - meta.ts < CACHE_TTL) return raw;
    }
  } catch (e) {
  }
  try {
    const tok = await googleToken(KV, env.GOOGLE_PRIVATE_KEY);
    const res = await fetch(`https://sheets.googleapis.com/v4/spreadsheets/${SHEET_ID}/values/REMOVALS!G1:G`, { headers: { Authorization: "Bearer " + tok } });
    const data = await res.json();
    if (data.error) throw new Error("Removals error: " + JSON.stringify(data.error));
    const text = buildRemovalsText(data.values || []);
    try {
      await KV.put(REMOVALS_KEY, text);
    } catch (e) {
    }
    return text;
  } catch (e) {
    console.error("wrs-portal removals error:", e && e.message ? e.message : e);
    return stale;
  }
}
function queryRemovals(text, reviewed, { show = "todo", q = "", page = 1 }) {
  const lines = text.split("\n"), needle = q.toLowerCase(), start = (page - 1) * REM_PER_PAGE, items = [];
  let total = 0;
  for (let i = 1; i < lines.length; i++) {
    const ln = lines[i], t = ln.indexOf("	");
    if (t === -1) continue;
    const key = ln.slice(0, t);
    if (reviewed.has(key) !== (show === "done")) continue;
    if (needle && !ln.slice(t + 1).toLowerCase().includes(needle)) continue;
    total++;
    if (total > start && items.length < REM_PER_PAGE) {
      const [date, address, agent, office, note] = JSON.parse(ln.slice(t + 1));
      items.push({ key, date, address, agent, office, note });
    }
  }
  return { total, items };
}
function countRemovals(text, reviewed) {
  let todo = 0, done = 0;
  const lines = text.split("\n");
  for (let i = 1; i < lines.length; i++) {
    const t = lines[i].indexOf("	");
    if (t === -1) continue;
    if (reviewed.has(lines[i].slice(0, t))) done++;
    else todo++;
  }
  return { todo, done };
}
async function removalsToCheck(env, DB) {
  try {
    const text = await loadRemovals(env);
    if (!text) return null;
    const reviewed = new Set(((await DB.prepare("SELECT key FROM removal_reviews").bind().all()).results || []).map((r) => r.key));
    return countRemovals(text, reviewed).todo;
  } catch (e) {
    return null;
  }
}
async function removalsSummary(env, DB, n = 4) {
  try {
    const text = await loadRemovals(env);
    if (!text) return null;
    const reviewed = new Set(((await DB.prepare("SELECT key FROM removal_reviews").bind().all()).results || []).map((r2) => r2.key));
    const r = queryRemovals(text, reviewed, { show: "todo", page: 1 });
    return { todo: r.total, items: r.items.slice(0, n).map((i) => ({ address: i.address, agent: i.agent, days: null, text: i.date })) };
  } catch (e) {
    return null;
  }
}
function parseRemovalsQuery(url) {
  const sp = url.searchParams;
  return { show: sp.get("show") === "done" ? "done" : "todo", q: (sp.get("q") || "").trim().slice(0, 80), page: Math.max(1, Math.min(1e3, parseInt(sp.get("p"), 10) || 1)) };
}
var qs2 = (o) => {
  const p = Object.entries(o).filter(([, v]) => v !== "" && v != null).map(([k, v]) => k + "=" + encodeURIComponent(v));
  return p.length ? "?" + p.join("&") : "";
};
var REM_CSS = `
.rm-n{font-size:13px;color:var(--quiet);max-width:360px}
.rm-b{margin:0}
.rm-top{display:flex;gap:10px;align-items:center;flex-wrap:wrap;margin:0 0 16px}
.rm-top form{display:flex;gap:8px;flex:1;min-width:240px}.rm-top input{margin:0;flex:1}
`;
function renderRemovals(session, text, counts, query, result, newCount, setupError, signCounts) {
  const sc = (n) => n == null ? "" : " <b>" + fmt(n) + "</b>";
  const tabs = '<nav class="sg-tabs" aria-label="Signs"><a href="/admin/signs">On site' + sc(signCounts && signCounts.onsite) + '</a><a href="/admin/signs?view=queue">In queue' + sc(signCounts && signCounts.queue) + '</a><a href="/admin/removals" class="on" aria-current="page">Removals to check' + (counts ? " <b>" + fmt(counts.todo) + "</b>" : "") + "</a></nav>";
  const head = '<div class="sg-h"><div><h2>Removals to check</h2><div class="sub">Removals that did not close any sign on site: the address or the realtor name is written differently from the install. Fix it in the Sheet, or press Reviewed once it is checked and correct. Updated with the Sheet every 10 minutes.</div></div></div>';
  if (setupError || !text) {
    return adminShell(session, "signs", '<div class="panel wide">' + head + tabs + '<div class="empty" style="box-shadow:none;padding:30px 0"><h3>' + (setupError ? "One setup step is missing" : "The list is not ready yet") + "</h3><p>" + (setupError ? "Run the file <b>db/2026-12-16-removal-reviews.sql</b> once in the Cloudflare D1 console (it creates the table that remembers what was reviewed)." : "The Sheet has not written the REMOVALS tab. Create an empty tab named <b>REMOVALS</b>, paste the new Code.gs in Apps Script and run wrsRefreshDashboard once.") + "</p></div></div><style>" + SIGNS_CSS + "</style>", newCount);
  }
  const { show, q, page } = query, done = show === "done";
  const pages = Math.max(1, Math.ceil(result.total / REM_PER_PAGE)), from = result.total ? (page - 1) * REM_PER_PAGE + 1 : 0, to = Math.min(result.total, page * REM_PER_PAGE);
  const back = qs2({ show: done ? "done" : "", q, p: page > 1 ? page : "" });
  const rows = result.items.map((i) => "<tr><td>" + esc(i.date) + "</td><td>" + esc(i.address || "-") + '</td><td><a href="/admin/users?q=' + encodeURIComponent(i.agent) + '">' + esc(i.agent || "-") + "</a></td><td>" + esc(i.office) + '</td><td class="rm-n">' + esc(i.note) + '</td><td><form class="rm-b" method="POST" action="/admin/removals/' + (done ? "undo" : "review") + '"><input type="hidden" name="key" value="' + esc(i.key) + '"><input type="hidden" name="back" value="' + esc(back) + '"><button class="btn ' + (done ? "ghost" : "dark") + ' sm" type="submit">' + (done ? "Undo" : "Reviewed") + "</button></form></td></tr>").join("") || '<tr><td colspan="6" class="muted">' + (done ? "Nothing has been marked as reviewed yet." : "All removals are checked. Nothing to review.") + "</td></tr>";
  const pager = (label, p, on) => on ? '<a class="btn ghost sm" href="/admin/removals' + qs2({ show: done ? "done" : "", q, p: p > 1 ? p : "" }) + '">' + label + "</a>" : '<span class="btn ghost sm" style="opacity:.4">' + label + "</span>";
  const body = '<div class="panel wide">' + head + tabs + '<div class="rm-top"><form method="GET" action="/admin/removals">' + (done ? '<input type="hidden" name="show" value="done">' : "") + '<input type="search" name="q" placeholder="Search address, realtor or office" value="' + esc(q) + '" aria-label="Search"><button class="btn dark" type="submit">Search</button></form><div class="acts"><a class="btn ' + (done ? "ghost" : "dark") + ' sm" href="/admin/removals">To check ' + fmt(counts.todo) + '</a><a class="btn ' + (done ? "dark" : "ghost") + ' sm" href="/admin/removals?show=done">Reviewed ' + fmt(counts.done) + '</a></div></div><div class="tblwrap"><table class="tbl"><thead><tr><th>Removed</th><th>Address</th><th>Realtor</th><th>Office</th><th>Closest sign</th><th></th></tr></thead><tbody>' + rows + '</tbody></table></div><div class="sg-p"><span class="muted">' + (result.total ? fmt(from) + " to " + fmt(to) + " of " + fmt(result.total) : "0 results") + '</span><div class="acts">' + pager("Previous", page - 1, page > 1) + pager("Next", page + 1, page < pages) + "</div></div></div><style>" + SIGNS_CSS + REM_CSS + "</style>";
  return adminShell(session, "signs", body, newCount);
}

// src/shared/auth.js
var HASH_ITER = 2e4;
var b64e = (u8) => btoa(String.fromCharCode(...u8));
var b64d = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
async function pbkdf2(pw, salt, iter) {
  const key = await crypto.subtle.importKey("raw", enc.encode(pw), "PBKDF2", false, ["deriveBits"]);
  return new Uint8Array(await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt, iterations: iter }, key, 256));
}
async function hashPassword(pw) {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  return "pbkdf2$sha256$" + HASH_ITER + "$" + b64e(salt) + "$" + b64e(await pbkdf2(pw, salt, HASH_ITER));
}
async function verifyPassword(pw, stored) {
  const p = String(stored || "").split("$");
  if (p.length !== 5 || p[0] !== "pbkdf2") return false;
  const iter = parseInt(p[2], 10);
  if (!(iter >= 1e3 && iter <= 1e5)) return false;
  try {
    return safeEqual(b64e(await pbkdf2(pw, b64d(p[3]), iter)), p[4]);
  } catch (e) {
    return false;
  }
}
var minPassLen = (role) => role === "admin" ? 12 : 8;
async function dbUser(DB, username) {
  return await DB.prepare("SELECT * FROM users WHERE username = ?1").bind(String(username)).first();
}
function audit(DB, ctx, user, action, detail) {
  try {
    ctx.waitUntil(DB.prepare("INSERT INTO audit_log (user_id, username, action, detail) VALUES (?1, ?2, ?3, ?4)").bind(user ? user.id : null, user ? user.username : "", action, String(detail || "").slice(0, 300)).run().catch(() => {
    }));
  } catch (e) {
  }
}
async function createSession(username, secret, ver) {
  const payload = toB64url(enc.encode(JSON.stringify({ u: username, v: ver || 0, exp: Math.floor(Date.now() / 1e3) + SESSION_TTL })));
  const sig = await crypto.subtle.sign("HMAC", await hmacKey(secret), enc.encode(payload));
  return payload + "." + toB64url(new Uint8Array(sig));
}
async function readSession(cookieHeader, secret) {
  const m = (cookieHeader || "").match(/(?:^|;\s*)wrs_session=([^;]+)/);
  if (!m) return null;
  const [payload, sig] = m[1].split(".");
  if (!payload || !sig) return null;
  try {
    const ok = await crypto.subtle.verify("HMAC", await hmacKey(secret), fromB64url(sig), enc.encode(payload));
    if (!ok) return null;
    const data = JSON.parse(new TextDecoder().decode(fromB64url(payload)));
    if (!data.u || !data.exp || data.exp < Date.now() / 1e3) return null;
    return { u: String(data.u), v: data.v || 0 };
  } catch (e) {
    return null;
  }
}
function sessionCookie(value, maxAge) {
  return `wrs_session=${value}; Max-Age=${maxAge}; Path=/; HttpOnly; Secure; SameSite=Lax`;
}
async function tooManyAttempts(kv, key) {
  try {
    return parseInt(await kv.get(key) || "0", 10) >= MAX_LOGIN_FAILS;
  } catch (e) {
    return false;
  }
}
async function recordFailure(kv, key) {
  try {
    const n = parseInt(await kv.get(key) || "0", 10) + 1;
    await kv.put(key, String(n), { expirationTtl: LOGIN_WINDOW });
  } catch (e) {
  }
}
async function clearFailures(kv, key) {
  try {
    await kv.delete(key);
  } catch (e) {
  }
}

// src/admin/routes.js
async function adminRoutes(request, env, ctx, url, sess, DB) {
  const html = (body, status = 200) => new Response(body, { status, headers: SEC_HEADERS });
  const redir = (loc) => new Response("", { status: 302, headers: { Location: loc } });
  if (!sess) return html(renderLogin(""));
  const me = await dbUser(DB, sess.u);
  if (!me || !me.active || me.session_version !== sess.v) return html(renderLogin(""));
  if (me.must_change) return redir("/set-password");
  const session = { username: me.username, office: me.office, role: me.role, maint: true };
  const post = request.method === "POST";
  if (post && !sameOrigin(request, url)) return new Response("Forbidden", { status: 403 });
  const path2 = url.pathname;
  const newCount = async () => (await DB.prepare("SELECT COUNT(*) AS n FROM maintenance_requests WHERE status = 'new'").bind().first()).n;
  if (path2 === "/maintenance") {
    const withFiles = !!env.FILES;
    if (!post) return html(renderMaintForm(session, url.searchParams.get("success") === "1", "", null, withFiles));
    const f = await request.formData();
    const address = String(f.get("address") || "").trim().slice(0, 200), message = String(f.get("message") || "").trim().slice(0, 1e3);
    if (!message) return html(renderMaintForm(session, false, "Please describe what needs attention.", { address }, withFiles), 400);
    const recent = (await DB.prepare("SELECT COUNT(*) AS n FROM maintenance_requests WHERE user_id = ?1 AND ts > datetime('now','-1 hour')").bind(me.id).first()).n;
    if (recent >= 10) return html(renderMaintForm(session, false, "Too many requests in the last hour. Please try again later.", { address, message }, withFiles), 429);
    const picked = withFiles ? pickFiles(f) : [];
    const saved = picked.length ? await saveFiles(env.FILES, picked, me.username, "maintenance") : { token: "" };
    if (saved.error) return html(renderMaintForm(session, false, saved.error, { address, message }, withFiles), 400);
    if (saved.token) await DB.prepare("INSERT INTO maintenance_requests (user_id, username, address, message, files) VALUES (?1, ?2, ?3, ?4, ?5)").bind(me.id, me.username, address, message, saved.token).run();
    else await DB.prepare("INSERT INTO maintenance_requests (user_id, username, address, message) VALUES (?1, ?2, ?3, ?4)").bind(me.id, me.username, address, message).run();
    audit(DB, ctx, me, "maintenance_sent", address + (saved.count ? " | " + saved.count + " file(s)" : ""));
    return redir("/maintenance?success=1");
  }
  if (me.role !== "admin") return new Response("Not allowed", { status: 403 });
  const msgKey = url.searchParams.get("m") || "";
  const note = ADMIN_MSGS[msgKey] || "";
  if (path2 === "/admin" && !post) {
    const [cache, pu, lm, removals] = await Promise.all([
      loadDashboard(env),
      DB.prepare("SELECT COUNT(*) AS n FROM users WHERE active = 1 AND role != 'admin'").bind().first(),
      DB.prepare("SELECT username, address, message, ts FROM maintenance_requests WHERE status = 'new' ORDER BY ts DESC, id DESC LIMIT 3").bind().all(),
      removalsSummary(env, DB)
    ]);
    return html(renderDashboard(session, cache, { newMaint: await newCount(), portalUsers: pu.n, latestMaint: lm.results || [], note, removals }, Date.now()));
  }
  if ((path2 === "/admin/signs" || path2 === "/admin/signs.csv") && !post) {
    const text = await loadSigns(env);
    const meta = text ? JSON.parse(text.slice(0, text.indexOf("\n"))) : { services: [] };
    const query = parseSignsQuery(url, meta.services);
    if (path2 === "/admin/signs.csv") {
      if (!text) return new Response("The SIGNS tab is not ready yet.", { status: 404 });
      const all = querySigns(text, { ...query, perPage: 0 });
      return new Response(signsCsv(all.items), { headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": 'attachment; filename="signs-' + query.view + '.csv"', "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" } });
    }
    return html(renderSigns(session, text, query, text ? querySigns(text, query) : { total: 0, items: [] }, await newCount(), await removalsToCheck(env, DB)));
  }
  if (path2 === "/admin/removals" && !post) {
    const [text, signsText] = await Promise.all([loadRemovals(env), loadSigns(env)]);
    let signCounts = null;
    try {
      signCounts = JSON.parse(signsText.slice(0, signsText.indexOf("\n"))).counts;
    } catch (e) {
    }
    let reviewed = /* @__PURE__ */ new Set(), setup = false;
    try {
      reviewed = new Set(((await DB.prepare("SELECT key FROM removal_reviews").bind().all()).results || []).map((r) => r.key));
    } catch (e) {
      setup = true;
    }
    const query = parseRemovalsQuery(url);
    return html(renderRemovals(session, text, text ? countRemovals(text, reviewed) : null, query, text && !setup ? queryRemovals(text, reviewed, query) : { total: 0, items: [] }, await newCount(), setup, signCounts));
  }
  if ((path2 === "/admin/removals/review" || path2 === "/admin/removals/undo") && post) {
    const f = await request.formData(), key = String(f.get("key") || "");
    const back = /^[?][A-Za-z0-9=&%_.+-]*$/.test(String(f.get("back") || "")) ? String(f.get("back")) : "";
    if (/^[0-9a-f]{16}$/.test(key)) {
      if (path2.endsWith("/review")) await DB.prepare("INSERT OR IGNORE INTO removal_reviews (key, reviewed_by) VALUES (?1, ?2)").bind(key, me.username).run();
      else await DB.prepare("DELETE FROM removal_reviews WHERE key = ?1").bind(key).run();
      audit(DB, ctx, me, path2.endsWith("/review") ? "removal_reviewed" : "removal_unreviewed", key);
    }
    return redir("/admin/removals" + back);
  }
  if (path2 === "/admin/users" && !post) {
    const q = (url.searchParams.get("q") || "").trim().slice(0, 100);
    const like = "%" + q.replace(/[\\%_]/g, (c) => "\\" + c) + "%";
    const res = q ? await DB.prepare("SELECT * FROM users WHERE username LIKE ?1 ESCAPE '\\' OR office LIKE ?1 ESCAPE '\\' OR agent_match LIKE ?1 ESCAPE '\\' ORDER BY username COLLATE NOCASE").bind(like).all() : await DB.prepare("SELECT * FROM users ORDER BY username COLLATE NOCASE").bind().all();
    const al = await DB.prepare("SELECT user_id, alias FROM agent_aliases ORDER BY alias").bind().all();
    const aliasMap = /* @__PURE__ */ new Map();
    for (const a of al.results || []) {
      if (!aliasMap.has(a.user_id)) aliasMap.set(a.user_id, []);
      aliasMap.get(a.user_id).push(a.alias);
    }
    return html(renderAdminUsers(session, res.results || [], aliasMap, q, await newCount(), note, ""));
  }
  if (path2 === "/admin/users/create" && post) {
    const f = await request.formData();
    const form = {
      username: String(f.get("username") || "").trim(),
      office: String(f.get("office") || "").trim().slice(0, 100),
      agent_match: String(f.get("agent_match") || "").trim().slice(0, 100),
      aliases: String(f.get("aliases") || ""),
      portal_activo: f.get("portal_activo") ? 1 : 0
    };
    const fail = async (msg) => {
      const res = await DB.prepare("SELECT * FROM users ORDER BY username COLLATE NOCASE").bind().all();
      return html(renderAdminUsers(session, res.results || [], /* @__PURE__ */ new Map(), "", await newCount(), "", msg, form), 400);
    };
    if (!/^[^\x00-\x1f<>]{2,60}$/.test(form.username)) return fail("The sign-in name must be 2 to 60 characters and cannot contain < or >.");
    if (await dbUser(DB, form.username)) return fail("A user with that sign-in name already exists.");
    const pw = tempPassword();
    await DB.prepare("INSERT INTO users (username, password_hash, must_change, role, agent_match, office, active, portal_activo, session_version) VALUES (?1, ?2, 1, 'realtor', ?3, ?4, 1, ?5, 1)").bind(form.username, await hashPassword(pw), form.agent_match, form.office, form.portal_activo).run();
    const nu = await dbUser(DB, form.username);
    for (const a of parseAliases(form.aliases)) await DB.prepare("INSERT OR IGNORE INTO agent_aliases (user_id, alias) VALUES (?1, ?2)").bind(nu.id, a).run();
    audit(DB, ctx, me, "admin_user_created", nu.username);
    return html(renderTempPassword(session, "User created", nu.username, pw));
  }
  const um = path2.match(/^\/admin\/users\/(\d+)(?:\/(edit|active|reset))?$/);
  if (um) {
    const target = await DB.prepare("SELECT * FROM users WHERE id = ?1").bind(parseInt(um[1], 10)).first();
    if (!target) return new Response("Not found", { status: 404 });
    const isSelf = target.id === me.id;
    const aliasesOf = async () => ((await DB.prepare("SELECT alias FROM agent_aliases WHERE user_id = ?1 ORDER BY alias").bind(target.id).all()).results || []).map((x) => x.alias);
    if (!um[2] && !post) return html(renderAdminUserEdit(session, target, await aliasesOf(), isSelf, await newCount(), note, ""));
    if (um[2] === "edit" && post) {
      const f = await request.formData();
      const office = String(f.get("office") || "").trim().slice(0, 100), am = String(f.get("agent_match") || "").trim().slice(0, 100);
      await DB.prepare("UPDATE users SET office = ?1, agent_match = ?2, portal_activo = ?3 WHERE id = ?4").bind(office, am, f.get("portal_activo") ? 1 : 0, target.id).run();
      await DB.prepare("DELETE FROM agent_aliases WHERE user_id = ?1").bind(target.id).run();
      for (const a of parseAliases(f.get("aliases"))) await DB.prepare("INSERT OR IGNORE INTO agent_aliases (user_id, alias) VALUES (?1, ?2)").bind(target.id, a).run();
      audit(DB, ctx, me, "admin_user_edited", target.username);
      return redir("/admin/users/" + target.id + "?m=edited");
    }
    if (um[2] === "active" && post) {
      if (isSelf) return html(renderAdminUserEdit(session, target, await aliasesOf(), true, 0, "", "You cannot deactivate your own account."), 400);
      const f = await request.formData();
      const to = f.get("to") === "1" ? 1 : 0;
      await DB.prepare("UPDATE users SET active = ?1, session_version = session_version + 1 WHERE id = ?2").bind(to, target.id).run();
      audit(DB, ctx, me, to ? "admin_user_reactivated" : "admin_user_deactivated", target.username);
      return redir("/admin/users/" + target.id + "?m=" + (to ? "activated" : "deactivated"));
    }
    if (um[2] === "reset" && post) {
      if (isSelf) return html(renderAdminUserEdit(session, target, await aliasesOf(), true, 0, "", "Use Profile to change your own password."), 400);
      const pw = tempPassword();
      await DB.prepare("UPDATE users SET password_hash = ?1, must_change = 1, session_version = session_version + 1 WHERE id = ?2").bind(await hashPassword(pw), target.id).run();
      audit(DB, ctx, me, "admin_password_reset", target.username);
      return html(renderTempPassword(session, "Password reset", target.username, pw));
    }
    return new Response("Not found", { status: 404 });
  }
  if (path2 === "/admin/maintenance" && !post) {
    const s = ["new", "resolved", "all"].includes(url.searchParams.get("s")) ? url.searchParams.get("s") : "new";
    const res = s === "all" ? await DB.prepare("SELECT * FROM maintenance_requests ORDER BY ts DESC, id DESC LIMIT 200").bind().all() : await DB.prepare("SELECT * FROM maintenance_requests WHERE status = ?1 ORDER BY ts DESC, id DESC LIMIT 200").bind(s).all();
    const c = await DB.prepare("SELECT SUM(status = 'new') AS n, SUM(status = 'resolved') AS r FROM maintenance_requests").bind().first();
    return html(renderMaintInbox(session, res.results || [], s, { new: c.n || 0, resolved: c.r || 0 }, note));
  }
  const mm = path2.match(/^\/admin\/maintenance\/(\d+)\/(resolve|reopen)$/);
  if (mm && post) {
    const resolve = mm[2] === "resolve";
    await DB.prepare(resolve ? "UPDATE maintenance_requests SET status = 'resolved', resolved_at = datetime('now') WHERE id = ?1" : "UPDATE maintenance_requests SET status = 'new', resolved_at = NULL WHERE id = ?1").bind(parseInt(mm[1], 10)).run();
    audit(DB, ctx, me, resolve ? "maintenance_resolved" : "maintenance_reopened", mm[1]);
    return redir("/admin/maintenance?s=" + (resolve ? "new" : "resolved") + "&m=" + (resolve ? "resolved" : "reopened"));
  }
  return new Response("Not found", { status: 404 });
}

// src/assets/leaflet.js
var LEAFLET_JS = `/* @preserve
 * Leaflet 1.9.4, a JS library for interactive maps. https://leafletjs.com
 * (c) 2010-2023 Vladimir Agafonkin, (c) 2010-2011 CloudMade
 */
!function(t,e){"object"==typeof exports&&"undefined"!=typeof module?e(exports):"function"==typeof define&&define.amd?define(["exports"],e):e((t="undefined"!=typeof globalThis?globalThis:t||self).leaflet={})}(this,function(t){"use strict";function l(t){for(var e,i,n=1,o=arguments.length;n<o;n++)for(e in i=arguments[n])t[e]=i[e];return t}var R=Object.create||function(t){return N.prototype=t,new N};function N(){}function a(t,e){var i,n=Array.prototype.slice;return t.bind?t.bind.apply(t,n.call(arguments,1)):(i=n.call(arguments,2),function(){return t.apply(e,i.length?i.concat(n.call(arguments)):arguments)})}var D=0;function h(t){return"_leaflet_id"in t||(t._leaflet_id=++D),t._leaflet_id}function j(t,e,i){var n,o,s=function(){n=!1,o&&(r.apply(i,o),o=!1)},r=function(){n?o=arguments:(t.apply(i,arguments),setTimeout(s,e),n=!0)};return r}function H(t,e,i){var n=e[1],e=e[0],o=n-e;return t===n&&i?t:((t-e)%o+o)%o+e}function u(){return!1}function i(t,e){return!1===e?t:(e=Math.pow(10,void 0===e?6:e),Math.round(t*e)/e)}function W(t){return t.trim?t.trim():t.replace(/^\\s+|\\s+$/g,"")}function F(t){return W(t).split(/\\s+/)}function c(t,e){for(var i in Object.prototype.hasOwnProperty.call(t,"options")||(t.options=t.options?R(t.options):{}),e)t.options[i]=e[i];return t.options}function U(t,e,i){var n,o=[];for(n in t)o.push(encodeURIComponent(i?n.toUpperCase():n)+"="+encodeURIComponent(t[n]));return(e&&-1!==e.indexOf("?")?"&":"?")+o.join("&")}var V=/\\{ *([\\w_ -]+) *\\}/g;function q(t,i){return t.replace(V,function(t,e){e=i[e];if(void 0===e)throw new Error("No value provided for variable "+t);return e="function"==typeof e?e(i):e})}var d=Array.isArray||function(t){return"[object Array]"===Object.prototype.toString.call(t)};function G(t,e){for(var i=0;i<t.length;i++)if(t[i]===e)return i;return-1}var K="data:image/gif;base64,R0lGODlhAQABAAD/ACwAAAAAAQABAAACADs=";function Y(t){return window["webkit"+t]||window["moz"+t]||window["ms"+t]}var X=0;function J(t){var e=+new Date,i=Math.max(0,16-(e-X));return X=e+i,window.setTimeout(t,i)}var $=window.requestAnimationFrame||Y("RequestAnimationFrame")||J,Q=window.cancelAnimationFrame||Y("CancelAnimationFrame")||Y("CancelRequestAnimationFrame")||function(t){window.clearTimeout(t)};function x(t,e,i){if(!i||$!==J)return $.call(window,a(t,e));t.call(e)}function r(t){t&&Q.call(window,t)}var tt={__proto__:null,extend:l,create:R,bind:a,get lastId(){return D},stamp:h,throttle:j,wrapNum:H,falseFn:u,formatNum:i,trim:W,splitWords:F,setOptions:c,getParamString:U,template:q,isArray:d,indexOf:G,emptyImageUrl:K,requestFn:$,cancelFn:Q,requestAnimFrame:x,cancelAnimFrame:r};function et(){}et.extend=function(t){function e(){c(this),this.initialize&&this.initialize.apply(this,arguments),this.callInitHooks()}var i,n=e.__super__=this.prototype,o=R(n);for(i in(o.constructor=e).prototype=o,this)Object.prototype.hasOwnProperty.call(this,i)&&"prototype"!==i&&"__super__"!==i&&(e[i]=this[i]);if(t.statics&&l(e,t.statics),t.includes){var s=t.includes;if("undefined"!=typeof L&&L&&L.Mixin){s=d(s)?s:[s];for(var r=0;r<s.length;r++)s[r]===L.Mixin.Events&&console.warn("Deprecated include of L.Mixin.Events: this property will be removed in future releases, please inherit from L.Evented instead.",(new Error).stack)}l.apply(null,[o].concat(t.includes))}return l(o,t),delete o.statics,delete o.includes,o.options&&(o.options=n.options?R(n.options):{},l(o.options,t.options)),o._initHooks=[],o.callInitHooks=function(){if(!this._initHooksCalled){n.callInitHooks&&n.callInitHooks.call(this),this._initHooksCalled=!0;for(var t=0,e=o._initHooks.length;t<e;t++)o._initHooks[t].call(this)}},e},et.include=function(t){var e=this.prototype.options;return l(this.prototype,t),t.options&&(this.prototype.options=e,this.mergeOptions(t.options)),this},et.mergeOptions=function(t){return l(this.prototype.options,t),this},et.addInitHook=function(t){var e=Array.prototype.slice.call(arguments,1),i="function"==typeof t?t:function(){this[t].apply(this,e)};return this.prototype._initHooks=this.prototype._initHooks||[],this.prototype._initHooks.push(i),this};var e={on:function(t,e,i){if("object"==typeof t)for(var n in t)this._on(n,t[n],e);else for(var o=0,s=(t=F(t)).length;o<s;o++)this._on(t[o],e,i);return this},off:function(t,e,i){if(arguments.length)if("object"==typeof t)for(var n in t)this._off(n,t[n],e);else{t=F(t);for(var o=1===arguments.length,s=0,r=t.length;s<r;s++)o?this._off(t[s]):this._off(t[s],e,i)}else delete this._events;return this},_on:function(t,e,i,n){"function"!=typeof e?console.warn("wrong listener type: "+typeof e):!1===this._listens(t,e,i)&&(e={fn:e,ctx:i=i===this?void 0:i},n&&(e.once=!0),this._events=this._events||{},this._events[t]=this._events[t]||[],this._events[t].push(e))},_off:function(t,e,i){var n,o,s;if(this._events&&(n=this._events[t]))if(1===arguments.length){if(this._firingCount)for(o=0,s=n.length;o<s;o++)n[o].fn=u;delete this._events[t]}else"function"!=typeof e?console.warn("wrong listener type: "+typeof e):!1!==(e=this._listens(t,e,i))&&(i=n[e],this._firingCount&&(i.fn=u,this._events[t]=n=n.slice()),n.splice(e,1))},fire:function(t,e,i){if(this.listens(t,i)){var n=l({},e,{type:t,target:this,sourceTarget:e&&e.sourceTarget||this});if(this._events){var o=this._events[t];if(o){this._firingCount=this._firingCount+1||1;for(var s=0,r=o.length;s<r;s++){var a=o[s],h=a.fn;a.once&&this.off(t,h,a.ctx),h.call(a.ctx||this,n)}this._firingCount--}}i&&this._propagateEvent(n)}return this},listens:function(t,e,i,n){"string"!=typeof t&&console.warn('"string" type argument expected');var o=e,s=("function"!=typeof e&&(n=!!e,i=o=void 0),this._events&&this._events[t]);if(s&&s.length&&!1!==this._listens(t,o,i))return!0;if(n)for(var r in this._eventParents)if(this._eventParents[r].listens(t,e,i,n))return!0;return!1},_listens:function(t,e,i){if(this._events){var n=this._events[t]||[];if(!e)return!!n.length;i===this&&(i=void 0);for(var o=0,s=n.length;o<s;o++)if(n[o].fn===e&&n[o].ctx===i)return o}return!1},once:function(t,e,i){if("object"==typeof t)for(var n in t)this._on(n,t[n],e,!0);else for(var o=0,s=(t=F(t)).length;o<s;o++)this._on(t[o],e,i,!0);return this},addEventParent:function(t){return this._eventParents=this._eventParents||{},this._eventParents[h(t)]=t,this},removeEventParent:function(t){return this._eventParents&&delete this._eventParents[h(t)],this},_propagateEvent:function(t){for(var e in this._eventParents)this._eventParents[e].fire(t.type,l({layer:t.target,propagatedFrom:t.target},t),!0)}},it=(e.addEventListener=e.on,e.removeEventListener=e.clearAllEventListeners=e.off,e.addOneTimeEventListener=e.once,e.fireEvent=e.fire,e.hasEventListeners=e.listens,et.extend(e));function p(t,e,i){this.x=i?Math.round(t):t,this.y=i?Math.round(e):e}var nt=Math.trunc||function(t){return 0<t?Math.floor(t):Math.ceil(t)};function m(t,e,i){return t instanceof p?t:d(t)?new p(t[0],t[1]):null==t?t:"object"==typeof t&&"x"in t&&"y"in t?new p(t.x,t.y):new p(t,e,i)}function f(t,e){if(t)for(var i=e?[t,e]:t,n=0,o=i.length;n<o;n++)this.extend(i[n])}function _(t,e){return!t||t instanceof f?t:new f(t,e)}function s(t,e){if(t)for(var i=e?[t,e]:t,n=0,o=i.length;n<o;n++)this.extend(i[n])}function g(t,e){return t instanceof s?t:new s(t,e)}function v(t,e,i){if(isNaN(t)||isNaN(e))throw new Error("Invalid LatLng object: ("+t+", "+e+")");this.lat=+t,this.lng=+e,void 0!==i&&(this.alt=+i)}function w(t,e,i){return t instanceof v?t:d(t)&&"object"!=typeof t[0]?3===t.length?new v(t[0],t[1],t[2]):2===t.length?new v(t[0],t[1]):null:null==t?t:"object"==typeof t&&"lat"in t?new v(t.lat,"lng"in t?t.lng:t.lon,t.alt):void 0===e?null:new v(t,e,i)}p.prototype={clone:function(){return new p(this.x,this.y)},add:function(t){return this.clone()._add(m(t))},_add:function(t){return this.x+=t.x,this.y+=t.y,this},subtract:function(t){return this.clone()._subtract(m(t))},_subtract:function(t){return this.x-=t.x,this.y-=t.y,this},divideBy:function(t){return this.clone()._divideBy(t)},_divideBy:function(t){return this.x/=t,this.y/=t,this},multiplyBy:function(t){return this.clone()._multiplyBy(t)},_multiplyBy:function(t){return this.x*=t,this.y*=t,this},scaleBy:function(t){return new p(this.x*t.x,this.y*t.y)},unscaleBy:function(t){return new p(this.x/t.x,this.y/t.y)},round:function(){return this.clone()._round()},_round:function(){return this.x=Math.round(this.x),this.y=Math.round(this.y),this},floor:function(){return this.clone()._floor()},_floor:function(){return this.x=Math.floor(this.x),this.y=Math.floor(this.y),this},ceil:function(){return this.clone()._ceil()},_ceil:function(){return this.x=Math.ceil(this.x),this.y=Math.ceil(this.y),this},trunc:function(){return this.clone()._trunc()},_trunc:function(){return this.x=nt(this.x),this.y=nt(this.y),this},distanceTo:function(t){var e=(t=m(t)).x-this.x,t=t.y-this.y;return Math.sqrt(e*e+t*t)},equals:function(t){return(t=m(t)).x===this.x&&t.y===this.y},contains:function(t){return t=m(t),Math.abs(t.x)<=Math.abs(this.x)&&Math.abs(t.y)<=Math.abs(this.y)},toString:function(){return"Point("+i(this.x)+", "+i(this.y)+")"}},f.prototype={extend:function(t){var e,i;if(t){if(t instanceof p||"number"==typeof t[0]||"x"in t)e=i=m(t);else if(e=(t=_(t)).min,i=t.max,!e||!i)return this;this.min||this.max?(this.min.x=Math.min(e.x,this.min.x),this.max.x=Math.max(i.x,this.max.x),this.min.y=Math.min(e.y,this.min.y),this.max.y=Math.max(i.y,this.max.y)):(this.min=e.clone(),this.max=i.clone())}return this},getCenter:function(t){return m((this.min.x+this.max.x)/2,(this.min.y+this.max.y)/2,t)},getBottomLeft:function(){return m(this.min.x,this.max.y)},getTopRight:function(){return m(this.max.x,this.min.y)},getTopLeft:function(){return this.min},getBottomRight:function(){return this.max},getSize:function(){return this.max.subtract(this.min)},contains:function(t){var e,i;return(t=("number"==typeof t[0]||t instanceof p?m:_)(t))instanceof f?(e=t.min,i=t.max):e=i=t,e.x>=this.min.x&&i.x<=this.max.x&&e.y>=this.min.y&&i.y<=this.max.y},intersects:function(t){t=_(t);var e=this.min,i=this.max,n=t.min,t=t.max,o=t.x>=e.x&&n.x<=i.x,t=t.y>=e.y&&n.y<=i.y;return o&&t},overlaps:function(t){t=_(t);var e=this.min,i=this.max,n=t.min,t=t.max,o=t.x>e.x&&n.x<i.x,t=t.y>e.y&&n.y<i.y;return o&&t},isValid:function(){return!(!this.min||!this.max)},pad:function(t){var e=this.min,i=this.max,n=Math.abs(e.x-i.x)*t,t=Math.abs(e.y-i.y)*t;return _(m(e.x-n,e.y-t),m(i.x+n,i.y+t))},equals:function(t){return!!t&&(t=_(t),this.min.equals(t.getTopLeft())&&this.max.equals(t.getBottomRight()))}},s.prototype={extend:function(t){var e,i,n=this._southWest,o=this._northEast;if(t instanceof v)i=e=t;else{if(!(t instanceof s))return t?this.extend(w(t)||g(t)):this;if(e=t._southWest,i=t._northEast,!e||!i)return this}return n||o?(n.lat=Math.min(e.lat,n.lat),n.lng=Math.min(e.lng,n.lng),o.lat=Math.max(i.lat,o.lat),o.lng=Math.max(i.lng,o.lng)):(this._southWest=new v(e.lat,e.lng),this._northEast=new v(i.lat,i.lng)),this},pad:function(t){var e=this._southWest,i=this._northEast,n=Math.abs(e.lat-i.lat)*t,t=Math.abs(e.lng-i.lng)*t;return new s(new v(e.lat-n,e.lng-t),new v(i.lat+n,i.lng+t))},getCenter:function(){return new v((this._southWest.lat+this._northEast.lat)/2,(this._southWest.lng+this._northEast.lng)/2)},getSouthWest:function(){return this._southWest},getNorthEast:function(){return this._northEast},getNorthWest:function(){return new v(this.getNorth(),this.getWest())},getSouthEast:function(){return new v(this.getSouth(),this.getEast())},getWest:function(){return this._southWest.lng},getSouth:function(){return this._southWest.lat},getEast:function(){return this._northEast.lng},getNorth:function(){return this._northEast.lat},contains:function(t){t=("number"==typeof t[0]||t instanceof v||"lat"in t?w:g)(t);var e,i,n=this._southWest,o=this._northEast;return t instanceof s?(e=t.getSouthWest(),i=t.getNorthEast()):e=i=t,e.lat>=n.lat&&i.lat<=o.lat&&e.lng>=n.lng&&i.lng<=o.lng},intersects:function(t){t=g(t);var e=this._southWest,i=this._northEast,n=t.getSouthWest(),t=t.getNorthEast(),o=t.lat>=e.lat&&n.lat<=i.lat,t=t.lng>=e.lng&&n.lng<=i.lng;return o&&t},overlaps:function(t){t=g(t);var e=this._southWest,i=this._northEast,n=t.getSouthWest(),t=t.getNorthEast(),o=t.lat>e.lat&&n.lat<i.lat,t=t.lng>e.lng&&n.lng<i.lng;return o&&t},toBBoxString:function(){return[this.getWest(),this.getSouth(),this.getEast(),this.getNorth()].join(",")},equals:function(t,e){return!!t&&(t=g(t),this._southWest.equals(t.getSouthWest(),e)&&this._northEast.equals(t.getNorthEast(),e))},isValid:function(){return!(!this._southWest||!this._northEast)}};var ot={latLngToPoint:function(t,e){t=this.projection.project(t),e=this.scale(e);return this.transformation._transform(t,e)},pointToLatLng:function(t,e){e=this.scale(e),t=this.transformation.untransform(t,e);return this.projection.unproject(t)},project:function(t){return this.projection.project(t)},unproject:function(t){return this.projection.unproject(t)},scale:function(t){return 256*Math.pow(2,t)},zoom:function(t){return Math.log(t/256)/Math.LN2},getProjectedBounds:function(t){var e;return this.infinite?null:(e=this.projection.bounds,t=this.scale(t),new f(this.transformation.transform(e.min,t),this.transformation.transform(e.max,t)))},infinite:!(v.prototype={equals:function(t,e){return!!t&&(t=w(t),Math.max(Math.abs(this.lat-t.lat),Math.abs(this.lng-t.lng))<=(void 0===e?1e-9:e))},toString:function(t){return"LatLng("+i(this.lat,t)+", "+i(this.lng,t)+")"},distanceTo:function(t){return st.distance(this,w(t))},wrap:function(){return st.wrapLatLng(this)},toBounds:function(t){var t=180*t/40075017,e=t/Math.cos(Math.PI/180*this.lat);return g([this.lat-t,this.lng-e],[this.lat+t,this.lng+e])},clone:function(){return new v(this.lat,this.lng,this.alt)}}),wrapLatLng:function(t){var e=this.wrapLng?H(t.lng,this.wrapLng,!0):t.lng;return new v(this.wrapLat?H(t.lat,this.wrapLat,!0):t.lat,e,t.alt)},wrapLatLngBounds:function(t){var e=t.getCenter(),i=this.wrapLatLng(e),n=e.lat-i.lat,e=e.lng-i.lng;return 0==n&&0==e?t:(i=t.getSouthWest(),t=t.getNorthEast(),new s(new v(i.lat-n,i.lng-e),new v(t.lat-n,t.lng-e)))}},st=l({},ot,{wrapLng:[-180,180],R:6371e3,distance:function(t,e){var i=Math.PI/180,n=t.lat*i,o=e.lat*i,s=Math.sin((e.lat-t.lat)*i/2),e=Math.sin((e.lng-t.lng)*i/2),t=s*s+Math.cos(n)*Math.cos(o)*e*e,i=2*Math.atan2(Math.sqrt(t),Math.sqrt(1-t));return this.R*i}}),rt=6378137,rt={R:rt,MAX_LATITUDE:85.0511287798,project:function(t){var e=Math.PI/180,i=this.MAX_LATITUDE,i=Math.max(Math.min(i,t.lat),-i),i=Math.sin(i*e);return new p(this.R*t.lng*e,this.R*Math.log((1+i)/(1-i))/2)},unproject:function(t){var e=180/Math.PI;return new v((2*Math.atan(Math.exp(t.y/this.R))-Math.PI/2)*e,t.x*e/this.R)},bounds:new f([-(rt=rt*Math.PI),-rt],[rt,rt])};function at(t,e,i,n){d(t)?(this._a=t[0],this._b=t[1],this._c=t[2],this._d=t[3]):(this._a=t,this._b=e,this._c=i,this._d=n)}function ht(t,e,i,n){return new at(t,e,i,n)}at.prototype={transform:function(t,e){return this._transform(t.clone(),e)},_transform:function(t,e){return t.x=(e=e||1)*(this._a*t.x+this._b),t.y=e*(this._c*t.y+this._d),t},untransform:function(t,e){return new p((t.x/(e=e||1)-this._b)/this._a,(t.y/e-this._d)/this._c)}};var lt=l({},st,{code:"EPSG:3857",projection:rt,transformation:ht(lt=.5/(Math.PI*rt.R),.5,-lt,.5)}),ut=l({},lt,{code:"EPSG:900913"});function ct(t){return document.createElementNS("http://www.w3.org/2000/svg",t)}function dt(t,e){for(var i,n,o,s,r="",a=0,h=t.length;a<h;a++){for(i=0,n=(o=t[a]).length;i<n;i++)r+=(i?"L":"M")+(s=o[i]).x+" "+s.y;r+=e?b.svg?"z":"x":""}return r||"M0 0"}var _t=document.documentElement.style,pt="ActiveXObject"in window,mt=pt&&!document.addEventListener,n="msLaunchUri"in navigator&&!("documentMode"in document),ft=y("webkit"),gt=y("android"),vt=y("android 2")||y("android 3"),yt=parseInt(/WebKit\\/([0-9]+)|$/.exec(navigator.userAgent)[1],10),yt=gt&&y("Google")&&yt<537&&!("AudioNode"in window),xt=!!window.opera,wt=!n&&y("chrome"),bt=y("gecko")&&!ft&&!xt&&!pt,Pt=!wt&&y("safari"),Lt=y("phantom"),o="OTransition"in _t,Tt=0===navigator.platform.indexOf("Win"),Mt=pt&&"transition"in _t,zt="WebKitCSSMatrix"in window&&"m11"in new window.WebKitCSSMatrix&&!vt,_t="MozPerspective"in _t,Ct=!window.L_DISABLE_3D&&(Mt||zt||_t)&&!o&&!Lt,Zt="undefined"!=typeof orientation||y("mobile"),St=Zt&&ft,Et=Zt&&zt,kt=!window.PointerEvent&&window.MSPointerEvent,Ot=!(!window.PointerEvent&&!kt),At="ontouchstart"in window||!!window.TouchEvent,Bt=!window.L_NO_TOUCH&&(At||Ot),It=Zt&&xt,Rt=Zt&&bt,Nt=1<(window.devicePixelRatio||window.screen.deviceXDPI/window.screen.logicalXDPI),Dt=function(){var t=!1;try{var e=Object.defineProperty({},"passive",{get:function(){t=!0}});window.addEventListener("testPassiveEventSupport",u,e),window.removeEventListener("testPassiveEventSupport",u,e)}catch(t){}return t}(),jt=!!document.createElement("canvas").getContext,Ht=!(!document.createElementNS||!ct("svg").createSVGRect),Wt=!!Ht&&((Wt=document.createElement("div")).innerHTML="<svg/>","http://www.w3.org/2000/svg"===(Wt.firstChild&&Wt.firstChild.namespaceURI));function y(t){return 0<=navigator.userAgent.toLowerCase().indexOf(t)}var b={ie:pt,ielt9:mt,edge:n,webkit:ft,android:gt,android23:vt,androidStock:yt,opera:xt,chrome:wt,gecko:bt,safari:Pt,phantom:Lt,opera12:o,win:Tt,ie3d:Mt,webkit3d:zt,gecko3d:_t,any3d:Ct,mobile:Zt,mobileWebkit:St,mobileWebkit3d:Et,msPointer:kt,pointer:Ot,touch:Bt,touchNative:At,mobileOpera:It,mobileGecko:Rt,retina:Nt,passiveEvents:Dt,canvas:jt,svg:Ht,vml:!Ht&&function(){try{var t=document.createElement("div"),e=(t.innerHTML='<v:shape adj="1"/>',t.firstChild);return e.style.behavior="url(#default#VML)",e&&"object"==typeof e.adj}catch(t){return!1}}(),inlineSvg:Wt,mac:0===navigator.platform.indexOf("Mac"),linux:0===navigator.platform.indexOf("Linux")},Ft=b.msPointer?"MSPointerDown":"pointerdown",Ut=b.msPointer?"MSPointerMove":"pointermove",Vt=b.msPointer?"MSPointerUp":"pointerup",qt=b.msPointer?"MSPointerCancel":"pointercancel",Gt={touchstart:Ft,touchmove:Ut,touchend:Vt,touchcancel:qt},Kt={touchstart:function(t,e){e.MSPOINTER_TYPE_TOUCH&&e.pointerType===e.MSPOINTER_TYPE_TOUCH&&O(e);ee(t,e)},touchmove:ee,touchend:ee,touchcancel:ee},Yt={},Xt=!1;function Jt(t,e,i){return"touchstart"!==e||Xt||(document.addEventListener(Ft,$t,!0),document.addEventListener(Ut,Qt,!0),document.addEventListener(Vt,te,!0),document.addEventListener(qt,te,!0),Xt=!0),Kt[e]?(i=Kt[e].bind(this,i),t.addEventListener(Gt[e],i,!1),i):(console.warn("wrong event specified:",e),u)}function $t(t){Yt[t.pointerId]=t}function Qt(t){Yt[t.pointerId]&&(Yt[t.pointerId]=t)}function te(t){delete Yt[t.pointerId]}function ee(t,e){if(e.pointerType!==(e.MSPOINTER_TYPE_MOUSE||"mouse")){for(var i in e.touches=[],Yt)e.touches.push(Yt[i]);e.changedTouches=[e],t(e)}}var ie=200;function ne(t,i){t.addEventListener("dblclick",i);var n,o=0;function e(t){var e;1!==t.detail?n=t.detail:"mouse"===t.pointerType||t.sourceCapabilities&&!t.sourceCapabilities.firesTouchEvents||((e=Ne(t)).some(function(t){return t instanceof HTMLLabelElement&&t.attributes.for})&&!e.some(function(t){return t instanceof HTMLInputElement||t instanceof HTMLSelectElement})||((e=Date.now())-o<=ie?2===++n&&i(function(t){var e,i,n={};for(i in t)e=t[i],n[i]=e&&e.bind?e.bind(t):e;return(t=n).type="dblclick",n.detail=2,n.isTrusted=!1,n._simulated=!0,n}(t)):n=1,o=e))}return t.addEventListener("click",e),{dblclick:i,simDblclick:e}}var oe,se,re,ae,he,le,ue=we(["transform","webkitTransform","OTransform","MozTransform","msTransform"]),ce=we(["webkitTransition","transition","OTransition","MozTransition","msTransition"]),de="webkitTransition"===ce||"OTransition"===ce?ce+"End":"transitionend";function _e(t){return"string"==typeof t?document.getElementById(t):t}function pe(t,e){var i=t.style[e]||t.currentStyle&&t.currentStyle[e];return"auto"===(i=i&&"auto"!==i||!document.defaultView?i:(t=document.defaultView.getComputedStyle(t,null))?t[e]:null)?null:i}function P(t,e,i){t=document.createElement(t);return t.className=e||"",i&&i.appendChild(t),t}function T(t){var e=t.parentNode;e&&e.removeChild(t)}function me(t){for(;t.firstChild;)t.removeChild(t.firstChild)}function fe(t){var e=t.parentNode;e&&e.lastChild!==t&&e.appendChild(t)}function ge(t){var e=t.parentNode;e&&e.firstChild!==t&&e.insertBefore(t,e.firstChild)}function ve(t,e){return void 0!==t.classList?t.classList.contains(e):0<(t=xe(t)).length&&new RegExp("(^|\\\\s)"+e+"(\\\\s|$)").test(t)}function M(t,e){var i;if(void 0!==t.classList)for(var n=F(e),o=0,s=n.length;o<s;o++)t.classList.add(n[o]);else ve(t,e)||ye(t,((i=xe(t))?i+" ":"")+e)}function z(t,e){void 0!==t.classList?t.classList.remove(e):ye(t,W((" "+xe(t)+" ").replace(" "+e+" "," ")))}function ye(t,e){void 0===t.className.baseVal?t.className=e:t.className.baseVal=e}function xe(t){return void 0===(t=t.correspondingElement?t.correspondingElement:t).className.baseVal?t.className:t.className.baseVal}function C(t,e){if("opacity"in t.style)t.style.opacity=e;else if("filter"in t.style){var i=!1,n="DXImageTransform.Microsoft.Alpha";try{i=t.filters.item(n)}catch(t){if(1===e)return}e=Math.round(100*e),i?(i.Enabled=100!==e,i.Opacity=e):t.style.filter+=" progid:"+n+"(opacity="+e+")"}}function we(t){for(var e=document.documentElement.style,i=0;i<t.length;i++)if(t[i]in e)return t[i];return!1}function be(t,e,i){e=e||new p(0,0);t.style[ue]=(b.ie3d?"translate("+e.x+"px,"+e.y+"px)":"translate3d("+e.x+"px,"+e.y+"px,0)")+(i?" scale("+i+")":"")}function Z(t,e){t._leaflet_pos=e,b.any3d?be(t,e):(t.style.left=e.x+"px",t.style.top=e.y+"px")}function Pe(t){return t._leaflet_pos||new p(0,0)}function Le(){S(window,"dragstart",O)}function Te(){k(window,"dragstart",O)}function Me(t){for(;-1===t.tabIndex;)t=t.parentNode;t.style&&(ze(),le=(he=t).style.outlineStyle,t.style.outlineStyle="none",S(window,"keydown",ze))}function ze(){he&&(he.style.outlineStyle=le,le=he=void 0,k(window,"keydown",ze))}function Ce(t){for(;!((t=t.parentNode).offsetWidth&&t.offsetHeight||t===document.body););return t}function Ze(t){var e=t.getBoundingClientRect();return{x:e.width/t.offsetWidth||1,y:e.height/t.offsetHeight||1,boundingClientRect:e}}ae="onselectstart"in document?(re=function(){S(window,"selectstart",O)},function(){k(window,"selectstart",O)}):(se=we(["userSelect","WebkitUserSelect","OUserSelect","MozUserSelect","msUserSelect"]),re=function(){var t;se&&(t=document.documentElement.style,oe=t[se],t[se]="none")},function(){se&&(document.documentElement.style[se]=oe,oe=void 0)});pt={__proto__:null,TRANSFORM:ue,TRANSITION:ce,TRANSITION_END:de,get:_e,getStyle:pe,create:P,remove:T,empty:me,toFront:fe,toBack:ge,hasClass:ve,addClass:M,removeClass:z,setClass:ye,getClass:xe,setOpacity:C,testProp:we,setTransform:be,setPosition:Z,getPosition:Pe,get disableTextSelection(){return re},get enableTextSelection(){return ae},disableImageDrag:Le,enableImageDrag:Te,preventOutline:Me,restoreOutline:ze,getSizedParentNode:Ce,getScale:Ze};function S(t,e,i,n){if(e&&"object"==typeof e)for(var o in e)ke(t,o,e[o],i);else for(var s=0,r=(e=F(e)).length;s<r;s++)ke(t,e[s],i,n);return this}var E="_leaflet_events";function k(t,e,i,n){if(1===arguments.length)Se(t),delete t[E];else if(e&&"object"==typeof e)for(var o in e)Oe(t,o,e[o],i);else if(e=F(e),2===arguments.length)Se(t,function(t){return-1!==G(e,t)});else for(var s=0,r=e.length;s<r;s++)Oe(t,e[s],i,n);return this}function Se(t,e){for(var i in t[E]){var n=i.split(/\\d/)[0];e&&!e(n)||Oe(t,n,null,null,i)}}var Ee={mouseenter:"mouseover",mouseleave:"mouseout",wheel:!("onwheel"in window)&&"mousewheel"};function ke(e,t,i,n){var o,s,r=t+h(i)+(n?"_"+h(n):"");e[E]&&e[E][r]||(s=o=function(t){return i.call(n||e,t||window.event)},!b.touchNative&&b.pointer&&0===t.indexOf("touch")?o=Jt(e,t,o):b.touch&&"dblclick"===t?o=ne(e,o):"addEventListener"in e?"touchstart"===t||"touchmove"===t||"wheel"===t||"mousewheel"===t?e.addEventListener(Ee[t]||t,o,!!b.passiveEvents&&{passive:!1}):"mouseenter"===t||"mouseleave"===t?e.addEventListener(Ee[t],o=function(t){t=t||window.event,We(e,t)&&s(t)},!1):e.addEventListener(t,s,!1):e.attachEvent("on"+t,o),e[E]=e[E]||{},e[E][r]=o)}function Oe(t,e,i,n,o){o=o||e+h(i)+(n?"_"+h(n):"");var s,r,i=t[E]&&t[E][o];i&&(!b.touchNative&&b.pointer&&0===e.indexOf("touch")?(n=t,r=i,Gt[s=e]?n.removeEventListener(Gt[s],r,!1):console.warn("wrong event specified:",s)):b.touch&&"dblclick"===e?(n=i,(r=t).removeEventListener("dblclick",n.dblclick),r.removeEventListener("click",n.simDblclick)):"removeEventListener"in t?t.removeEventListener(Ee[e]||e,i,!1):t.detachEvent("on"+e,i),t[E][o]=null)}function Ae(t){return t.stopPropagation?t.stopPropagation():t.originalEvent?t.originalEvent._stopped=!0:t.cancelBubble=!0,this}function Be(t){return ke(t,"wheel",Ae),this}function Ie(t){return S(t,"mousedown touchstart dblclick contextmenu",Ae),t._leaflet_disable_click=!0,this}function O(t){return t.preventDefault?t.preventDefault():t.returnValue=!1,this}function Re(t){return O(t),Ae(t),this}function Ne(t){if(t.composedPath)return t.composedPath();for(var e=[],i=t.target;i;)e.push(i),i=i.parentNode;return e}function De(t,e){var i,n;return e?(n=(i=Ze(e)).boundingClientRect,new p((t.clientX-n.left)/i.x-e.clientLeft,(t.clientY-n.top)/i.y-e.clientTop)):new p(t.clientX,t.clientY)}var je=b.linux&&b.chrome?window.devicePixelRatio:b.mac?3*window.devicePixelRatio:0<window.devicePixelRatio?2*window.devicePixelRatio:1;function He(t){return b.edge?t.wheelDeltaY/2:t.deltaY&&0===t.deltaMode?-t.deltaY/je:t.deltaY&&1===t.deltaMode?20*-t.deltaY:t.deltaY&&2===t.deltaMode?60*-t.deltaY:t.deltaX||t.deltaZ?0:t.wheelDelta?(t.wheelDeltaY||t.wheelDelta)/2:t.detail&&Math.abs(t.detail)<32765?20*-t.detail:t.detail?t.detail/-32765*60:0}function We(t,e){var i=e.relatedTarget;if(!i)return!0;try{for(;i&&i!==t;)i=i.parentNode}catch(t){return!1}return i!==t}var mt={__proto__:null,on:S,off:k,stopPropagation:Ae,disableScrollPropagation:Be,disableClickPropagation:Ie,preventDefault:O,stop:Re,getPropagationPath:Ne,getMousePosition:De,getWheelDelta:He,isExternalTarget:We,addListener:S,removeListener:k},Fe=it.extend({run:function(t,e,i,n){this.stop(),this._el=t,this._inProgress=!0,this._duration=i||.25,this._easeOutPower=1/Math.max(n||.5,.2),this._startPos=Pe(t),this._offset=e.subtract(this._startPos),this._startTime=+new Date,this.fire("start"),this._animate()},stop:function(){this._inProgress&&(this._step(!0),this._complete())},_animate:function(){this._animId=x(this._animate,this),this._step()},_step:function(t){var e=+new Date-this._startTime,i=1e3*this._duration;e<i?this._runFrame(this._easeOut(e/i),t):(this._runFrame(1),this._complete())},_runFrame:function(t,e){t=this._startPos.add(this._offset.multiplyBy(t));e&&t._round(),Z(this._el,t),this.fire("step")},_complete:function(){r(this._animId),this._inProgress=!1,this.fire("end")},_easeOut:function(t){return 1-Math.pow(1-t,this._easeOutPower)}}),A=it.extend({options:{crs:lt,center:void 0,zoom:void 0,minZoom:void 0,maxZoom:void 0,layers:[],maxBounds:void 0,renderer:void 0,zoomAnimation:!0,zoomAnimationThreshold:4,fadeAnimation:!0,markerZoomAnimation:!0,transform3DLimit:8388608,zoomSnap:1,zoomDelta:1,trackResize:!0},initialize:function(t,e){e=c(this,e),this._handlers=[],this._layers={},this._zoomBoundLayers={},this._sizeChanged=!0,this._initContainer(t),this._initLayout(),this._onResize=a(this._onResize,this),this._initEvents(),e.maxBounds&&this.setMaxBounds(e.maxBounds),void 0!==e.zoom&&(this._zoom=this._limitZoom(e.zoom)),e.center&&void 0!==e.zoom&&this.setView(w(e.center),e.zoom,{reset:!0}),this.callInitHooks(),this._zoomAnimated=ce&&b.any3d&&!b.mobileOpera&&this.options.zoomAnimation,this._zoomAnimated&&(this._createAnimProxy(),S(this._proxy,de,this._catchTransitionEnd,this)),this._addLayers(this.options.layers)},setView:function(t,e,i){if((e=void 0===e?this._zoom:this._limitZoom(e),t=this._limitCenter(w(t),e,this.options.maxBounds),i=i||{},this._stop(),this._loaded&&!i.reset&&!0!==i)&&(void 0!==i.animate&&(i.zoom=l({animate:i.animate},i.zoom),i.pan=l({animate:i.animate,duration:i.duration},i.pan)),this._zoom!==e?this._tryAnimatedZoom&&this._tryAnimatedZoom(t,e,i.zoom):this._tryAnimatedPan(t,i.pan)))return clearTimeout(this._sizeTimer),this;return this._resetView(t,e,i.pan&&i.pan.noMoveStart),this},setZoom:function(t,e){return this._loaded?this.setView(this.getCenter(),t,{zoom:e}):(this._zoom=t,this)},zoomIn:function(t,e){return t=t||(b.any3d?this.options.zoomDelta:1),this.setZoom(this._zoom+t,e)},zoomOut:function(t,e){return t=t||(b.any3d?this.options.zoomDelta:1),this.setZoom(this._zoom-t,e)},setZoomAround:function(t,e,i){var n=this.getZoomScale(e),o=this.getSize().divideBy(2),t=(t instanceof p?t:this.latLngToContainerPoint(t)).subtract(o).multiplyBy(1-1/n),n=this.containerPointToLatLng(o.add(t));return this.setView(n,e,{zoom:i})},_getBoundsCenterZoom:function(t,e){e=e||{},t=t.getBounds?t.getBounds():g(t);var i=m(e.paddingTopLeft||e.padding||[0,0]),n=m(e.paddingBottomRight||e.padding||[0,0]),o=this.getBoundsZoom(t,!1,i.add(n));return(o="number"==typeof e.maxZoom?Math.min(e.maxZoom,o):o)===1/0?{center:t.getCenter(),zoom:o}:(e=n.subtract(i).divideBy(2),n=this.project(t.getSouthWest(),o),i=this.project(t.getNorthEast(),o),{center:this.unproject(n.add(i).divideBy(2).add(e),o),zoom:o})},fitBounds:function(t,e){if((t=g(t)).isValid())return t=this._getBoundsCenterZoom(t,e),this.setView(t.center,t.zoom,e);throw new Error("Bounds are not valid.")},fitWorld:function(t){return this.fitBounds([[-90,-180],[90,180]],t)},panTo:function(t,e){return this.setView(t,this._zoom,{pan:e})},panBy:function(t,e){var i;return e=e||{},(t=m(t).round()).x||t.y?(!0===e.animate||this.getSize().contains(t)?(this._panAnim||(this._panAnim=new Fe,this._panAnim.on({step:this._onPanTransitionStep,end:this._onPanTransitionEnd},this)),e.noMoveStart||this.fire("movestart"),!1!==e.animate?(M(this._mapPane,"leaflet-pan-anim"),i=this._getMapPanePos().subtract(t).round(),this._panAnim.run(this._mapPane,i,e.duration||.25,e.easeLinearity)):(this._rawPanBy(t),this.fire("move").fire("moveend"))):this._resetView(this.unproject(this.project(this.getCenter()).add(t)),this.getZoom()),this):this.fire("moveend")},flyTo:function(n,o,t){if(!1===(t=t||{}).animate||!b.any3d)return this.setView(n,o,t);this._stop();var s=this.project(this.getCenter()),r=this.project(n),e=this.getSize(),a=this._zoom,h=(n=w(n),o=void 0===o?a:o,Math.max(e.x,e.y)),i=h*this.getZoomScale(a,o),l=r.distanceTo(s)||1,u=1.42,c=u*u;function d(t){t=(i*i-h*h+(t?-1:1)*c*c*l*l)/(2*(t?i:h)*c*l),t=Math.sqrt(t*t+1)-t;return t<1e-9?-18:Math.log(t)}function _(t){return(Math.exp(t)-Math.exp(-t))/2}function p(t){return(Math.exp(t)+Math.exp(-t))/2}var m=d(0);function f(t){return h*(p(m)*(_(t=m+u*t)/p(t))-_(m))/c}var g=Date.now(),v=(d(1)-m)/u,y=t.duration?1e3*t.duration:1e3*v*.8;return this._moveStart(!0,t.noMoveStart),function t(){var e=(Date.now()-g)/y,i=(1-Math.pow(1-e,1.5))*v;e<=1?(this._flyToFrame=x(t,this),this._move(this.unproject(s.add(r.subtract(s).multiplyBy(f(i)/l)),a),this.getScaleZoom(h/(e=i,h*(p(m)/p(m+u*e))),a),{flyTo:!0})):this._move(n,o)._moveEnd(!0)}.call(this),this},flyToBounds:function(t,e){t=this._getBoundsCenterZoom(t,e);return this.flyTo(t.center,t.zoom,e)},setMaxBounds:function(t){return t=g(t),this.listens("moveend",this._panInsideMaxBounds)&&this.off("moveend",this._panInsideMaxBounds),t.isValid()?(this.options.maxBounds=t,this._loaded&&this._panInsideMaxBounds(),this.on("moveend",this._panInsideMaxBounds)):(this.options.maxBounds=null,this)},setMinZoom:function(t){var e=this.options.minZoom;return this.options.minZoom=t,this._loaded&&e!==t&&(this.fire("zoomlevelschange"),this.getZoom()<this.options.minZoom)?this.setZoom(t):this},setMaxZoom:function(t){var e=this.options.maxZoom;return this.options.maxZoom=t,this._loaded&&e!==t&&(this.fire("zoomlevelschange"),this.getZoom()>this.options.maxZoom)?this.setZoom(t):this},panInsideBounds:function(t,e){this._enforcingBounds=!0;var i=this.getCenter(),t=this._limitCenter(i,this._zoom,g(t));return i.equals(t)||this.panTo(t,e),this._enforcingBounds=!1,this},panInside:function(t,e){var i=m((e=e||{}).paddingTopLeft||e.padding||[0,0]),n=m(e.paddingBottomRight||e.padding||[0,0]),o=this.project(this.getCenter()),t=this.project(t),s=this.getPixelBounds(),i=_([s.min.add(i),s.max.subtract(n)]),s=i.getSize();return i.contains(t)||(this._enforcingBounds=!0,n=t.subtract(i.getCenter()),i=i.extend(t).getSize().subtract(s),o.x+=n.x<0?-i.x:i.x,o.y+=n.y<0?-i.y:i.y,this.panTo(this.unproject(o),e),this._enforcingBounds=!1),this},invalidateSize:function(t){if(!this._loaded)return this;t=l({animate:!1,pan:!0},!0===t?{animate:!0}:t);var e=this.getSize(),i=(this._sizeChanged=!0,this._lastCenter=null,this.getSize()),n=e.divideBy(2).round(),o=i.divideBy(2).round(),n=n.subtract(o);return n.x||n.y?(t.animate&&t.pan?this.panBy(n):(t.pan&&this._rawPanBy(n),this.fire("move"),t.debounceMoveend?(clearTimeout(this._sizeTimer),this._sizeTimer=setTimeout(a(this.fire,this,"moveend"),200)):this.fire("moveend")),this.fire("resize",{oldSize:e,newSize:i})):this},stop:function(){return this.setZoom(this._limitZoom(this._zoom)),this.options.zoomSnap||this.fire("viewreset"),this._stop()},locate:function(t){var e,i;return t=this._locateOptions=l({timeout:1e4,watch:!1},t),"geolocation"in navigator?(e=a(this._handleGeolocationResponse,this),i=a(this._handleGeolocationError,this),t.watch?this._locationWatchId=navigator.geolocation.watchPosition(e,i,t):navigator.geolocation.getCurrentPosition(e,i,t)):this._handleGeolocationError({code:0,message:"Geolocation not supported."}),this},stopLocate:function(){return navigator.geolocation&&navigator.geolocation.clearWatch&&navigator.geolocation.clearWatch(this._locationWatchId),this._locateOptions&&(this._locateOptions.setView=!1),this},_handleGeolocationError:function(t){var e;this._container._leaflet_id&&(e=t.code,t=t.message||(1===e?"permission denied":2===e?"position unavailable":"timeout"),this._locateOptions.setView&&!this._loaded&&this.fitWorld(),this.fire("locationerror",{code:e,message:"Geolocation error: "+t+"."}))},_handleGeolocationResponse:function(t){if(this._container._leaflet_id){var e,i,n=new v(t.coords.latitude,t.coords.longitude),o=n.toBounds(2*t.coords.accuracy),s=this._locateOptions,r=(s.setView&&(e=this.getBoundsZoom(o),this.setView(n,s.maxZoom?Math.min(e,s.maxZoom):e)),{latlng:n,bounds:o,timestamp:t.timestamp});for(i in t.coords)"number"==typeof t.coords[i]&&(r[i]=t.coords[i]);this.fire("locationfound",r)}},addHandler:function(t,e){return e&&(e=this[t]=new e(this),this._handlers.push(e),this.options[t]&&e.enable()),this},remove:function(){if(this._initEvents(!0),this.options.maxBounds&&this.off("moveend",this._panInsideMaxBounds),this._containerId!==this._container._leaflet_id)throw new Error("Map container is being reused by another instance");try{delete this._container._leaflet_id,delete this._containerId}catch(t){this._container._leaflet_id=void 0,this._containerId=void 0}for(var t in void 0!==this._locationWatchId&&this.stopLocate(),this._stop(),T(this._mapPane),this._clearControlPos&&this._clearControlPos(),this._resizeRequest&&(r(this._resizeRequest),this._resizeRequest=null),this._clearHandlers(),this._loaded&&this.fire("unload"),this._layers)this._layers[t].remove();for(t in this._panes)T(this._panes[t]);return this._layers=[],this._panes=[],delete this._mapPane,delete this._renderer,this},createPane:function(t,e){e=P("div","leaflet-pane"+(t?" leaflet-"+t.replace("Pane","")+"-pane":""),e||this._mapPane);return t&&(this._panes[t]=e),e},getCenter:function(){return this._checkIfLoaded(),this._lastCenter&&!this._moved()?this._lastCenter.clone():this.layerPointToLatLng(this._getCenterLayerPoint())},getZoom:function(){return this._zoom},getBounds:function(){var t=this.getPixelBounds();return new s(this.unproject(t.getBottomLeft()),this.unproject(t.getTopRight()))},getMinZoom:function(){return void 0===this.options.minZoom?this._layersMinZoom||0:this.options.minZoom},getMaxZoom:function(){return void 0===this.options.maxZoom?void 0===this._layersMaxZoom?1/0:this._layersMaxZoom:this.options.maxZoom},getBoundsZoom:function(t,e,i){t=g(t),i=m(i||[0,0]);var n=this.getZoom()||0,o=this.getMinZoom(),s=this.getMaxZoom(),r=t.getNorthWest(),t=t.getSouthEast(),i=this.getSize().subtract(i),t=_(this.project(t,n),this.project(r,n)).getSize(),r=b.any3d?this.options.zoomSnap:1,a=i.x/t.x,i=i.y/t.y,t=e?Math.max(a,i):Math.min(a,i),n=this.getScaleZoom(t,n);return r&&(n=Math.round(n/(r/100))*(r/100),n=e?Math.ceil(n/r)*r:Math.floor(n/r)*r),Math.max(o,Math.min(s,n))},getSize:function(){return this._size&&!this._sizeChanged||(this._size=new p(this._container.clientWidth||0,this._container.clientHeight||0),this._sizeChanged=!1),this._size.clone()},getPixelBounds:function(t,e){t=this._getTopLeftPoint(t,e);return new f(t,t.add(this.getSize()))},getPixelOrigin:function(){return this._checkIfLoaded(),this._pixelOrigin},getPixelWorldBounds:function(t){return this.options.crs.getProjectedBounds(void 0===t?this.getZoom():t)},getPane:function(t){return"string"==typeof t?this._panes[t]:t},getPanes:function(){return this._panes},getContainer:function(){return this._container},getZoomScale:function(t,e){var i=this.options.crs;return e=void 0===e?this._zoom:e,i.scale(t)/i.scale(e)},getScaleZoom:function(t,e){var i=this.options.crs,t=(e=void 0===e?this._zoom:e,i.zoom(t*i.scale(e)));return isNaN(t)?1/0:t},project:function(t,e){return e=void 0===e?this._zoom:e,this.options.crs.latLngToPoint(w(t),e)},unproject:function(t,e){return e=void 0===e?this._zoom:e,this.options.crs.pointToLatLng(m(t),e)},layerPointToLatLng:function(t){t=m(t).add(this.getPixelOrigin());return this.unproject(t)},latLngToLayerPoint:function(t){return this.project(w(t))._round()._subtract(this.getPixelOrigin())},wrapLatLng:function(t){return this.options.crs.wrapLatLng(w(t))},wrapLatLngBounds:function(t){return this.options.crs.wrapLatLngBounds(g(t))},distance:function(t,e){return this.options.crs.distance(w(t),w(e))},containerPointToLayerPoint:function(t){return m(t).subtract(this._getMapPanePos())},layerPointToContainerPoint:function(t){return m(t).add(this._getMapPanePos())},containerPointToLatLng:function(t){t=this.containerPointToLayerPoint(m(t));return this.layerPointToLatLng(t)},latLngToContainerPoint:function(t){return this.layerPointToContainerPoint(this.latLngToLayerPoint(w(t)))},mouseEventToContainerPoint:function(t){return De(t,this._container)},mouseEventToLayerPoint:function(t){return this.containerPointToLayerPoint(this.mouseEventToContainerPoint(t))},mouseEventToLatLng:function(t){return this.layerPointToLatLng(this.mouseEventToLayerPoint(t))},_initContainer:function(t){t=this._container=_e(t);if(!t)throw new Error("Map container not found.");if(t._leaflet_id)throw new Error("Map container is already initialized.");S(t,"scroll",this._onScroll,this),this._containerId=h(t)},_initLayout:function(){var t=this._container,e=(this._fadeAnimated=this.options.fadeAnimation&&b.any3d,M(t,"leaflet-container"+(b.touch?" leaflet-touch":"")+(b.retina?" leaflet-retina":"")+(b.ielt9?" leaflet-oldie":"")+(b.safari?" leaflet-safari":"")+(this._fadeAnimated?" leaflet-fade-anim":"")),pe(t,"position"));"absolute"!==e&&"relative"!==e&&"fixed"!==e&&"sticky"!==e&&(t.style.position="relative"),this._initPanes(),this._initControlPos&&this._initControlPos()},_initPanes:function(){var t=this._panes={};this._paneRenderers={},this._mapPane=this.createPane("mapPane",this._container),Z(this._mapPane,new p(0,0)),this.createPane("tilePane"),this.createPane("overlayPane"),this.createPane("shadowPane"),this.createPane("markerPane"),this.createPane("tooltipPane"),this.createPane("popupPane"),this.options.markerZoomAnimation||(M(t.markerPane,"leaflet-zoom-hide"),M(t.shadowPane,"leaflet-zoom-hide"))},_resetView:function(t,e,i){Z(this._mapPane,new p(0,0));var n=!this._loaded,o=(this._loaded=!0,e=this._limitZoom(e),this.fire("viewprereset"),this._zoom!==e);this._moveStart(o,i)._move(t,e)._moveEnd(o),this.fire("viewreset"),n&&this.fire("load")},_moveStart:function(t,e){return t&&this.fire("zoomstart"),e||this.fire("movestart"),this},_move:function(t,e,i,n){void 0===e&&(e=this._zoom);var o=this._zoom!==e;return this._zoom=e,this._lastCenter=t,this._pixelOrigin=this._getNewPixelOrigin(t),n?i&&i.pinch&&this.fire("zoom",i):((o||i&&i.pinch)&&this.fire("zoom",i),this.fire("move",i)),this},_moveEnd:function(t){return t&&this.fire("zoomend"),this.fire("moveend")},_stop:function(){return r(this._flyToFrame),this._panAnim&&this._panAnim.stop(),this},_rawPanBy:function(t){Z(this._mapPane,this._getMapPanePos().subtract(t))},_getZoomSpan:function(){return this.getMaxZoom()-this.getMinZoom()},_panInsideMaxBounds:function(){this._enforcingBounds||this.panInsideBounds(this.options.maxBounds)},_checkIfLoaded:function(){if(!this._loaded)throw new Error("Set map center and zoom first.")},_initEvents:function(t){this._targets={};var e=t?k:S;e((this._targets[h(this._container)]=this)._container,"click dblclick mousedown mouseup mouseover mouseout mousemove contextmenu keypress keydown keyup",this._handleDOMEvent,this),this.options.trackResize&&e(window,"resize",this._onResize,this),b.any3d&&this.options.transform3DLimit&&(t?this.off:this.on).call(this,"moveend",this._onMoveEnd)},_onResize:function(){r(this._resizeRequest),this._resizeRequest=x(function(){this.invalidateSize({debounceMoveend:!0})},this)},_onScroll:function(){this._container.scrollTop=0,this._container.scrollLeft=0},_onMoveEnd:function(){var t=this._getMapPanePos();Math.max(Math.abs(t.x),Math.abs(t.y))>=this.options.transform3DLimit&&this._resetView(this.getCenter(),this.getZoom())},_findEventTargets:function(t,e){for(var i,n=[],o="mouseout"===e||"mouseover"===e,s=t.target||t.srcElement,r=!1;s;){if((i=this._targets[h(s)])&&("click"===e||"preclick"===e)&&this._draggableMoved(i)){r=!0;break}if(i&&i.listens(e,!0)){if(o&&!We(s,t))break;if(n.push(i),o)break}if(s===this._container)break;s=s.parentNode}return n=n.length||r||o||!this.listens(e,!0)?n:[this]},_isClickDisabled:function(t){for(;t&&t!==this._container;){if(t._leaflet_disable_click)return!0;t=t.parentNode}},_handleDOMEvent:function(t){var e,i=t.target||t.srcElement;!this._loaded||i._leaflet_disable_events||"click"===t.type&&this._isClickDisabled(i)||("mousedown"===(e=t.type)&&Me(i),this._fireDOMEvent(t,e))},_mouseEvents:["click","dblclick","mouseover","mouseout","contextmenu"],_fireDOMEvent:function(t,e,i){"click"===t.type&&((a=l({},t)).type="preclick",this._fireDOMEvent(a,a.type,i));var n=this._findEventTargets(t,e);if(i){for(var o=[],s=0;s<i.length;s++)i[s].listens(e,!0)&&o.push(i[s]);n=o.concat(n)}if(n.length){"contextmenu"===e&&O(t);var r,a=n[0],h={originalEvent:t};for("keypress"!==t.type&&"keydown"!==t.type&&"keyup"!==t.type&&(r=a.getLatLng&&(!a._radius||a._radius<=10),h.containerPoint=r?this.latLngToContainerPoint(a.getLatLng()):this.mouseEventToContainerPoint(t),h.layerPoint=this.containerPointToLayerPoint(h.containerPoint),h.latlng=r?a.getLatLng():this.layerPointToLatLng(h.layerPoint)),s=0;s<n.length;s++)if(n[s].fire(e,h,!0),h.originalEvent._stopped||!1===n[s].options.bubblingMouseEvents&&-1!==G(this._mouseEvents,e))return}},_draggableMoved:function(t){return(t=t.dragging&&t.dragging.enabled()?t:this).dragging&&t.dragging.moved()||this.boxZoom&&this.boxZoom.moved()},_clearHandlers:function(){for(var t=0,e=this._handlers.length;t<e;t++)this._handlers[t].disable()},whenReady:function(t,e){return this._loaded?t.call(e||this,{target:this}):this.on("load",t,e),this},_getMapPanePos:function(){return Pe(this._mapPane)||new p(0,0)},_moved:function(){var t=this._getMapPanePos();return t&&!t.equals([0,0])},_getTopLeftPoint:function(t,e){return(t&&void 0!==e?this._getNewPixelOrigin(t,e):this.getPixelOrigin()).subtract(this._getMapPanePos())},_getNewPixelOrigin:function(t,e){var i=this.getSize()._divideBy(2);return this.project(t,e)._subtract(i)._add(this._getMapPanePos())._round()},_latLngToNewLayerPoint:function(t,e,i){i=this._getNewPixelOrigin(i,e);return this.project(t,e)._subtract(i)},_latLngBoundsToNewLayerBounds:function(t,e,i){i=this._getNewPixelOrigin(i,e);return _([this.project(t.getSouthWest(),e)._subtract(i),this.project(t.getNorthWest(),e)._subtract(i),this.project(t.getSouthEast(),e)._subtract(i),this.project(t.getNorthEast(),e)._subtract(i)])},_getCenterLayerPoint:function(){return this.containerPointToLayerPoint(this.getSize()._divideBy(2))},_getCenterOffset:function(t){return this.latLngToLayerPoint(t).subtract(this._getCenterLayerPoint())},_limitCenter:function(t,e,i){var n,o;return!i||(n=this.project(t,e),o=this.getSize().divideBy(2),o=new f(n.subtract(o),n.add(o)),o=this._getBoundsOffset(o,i,e),Math.abs(o.x)<=1&&Math.abs(o.y)<=1)?t:this.unproject(n.add(o),e)},_limitOffset:function(t,e){var i;return e?(i=new f((i=this.getPixelBounds()).min.add(t),i.max.add(t)),t.add(this._getBoundsOffset(i,e))):t},_getBoundsOffset:function(t,e,i){e=_(this.project(e.getNorthEast(),i),this.project(e.getSouthWest(),i)),i=e.min.subtract(t.min),e=e.max.subtract(t.max);return new p(this._rebound(i.x,-e.x),this._rebound(i.y,-e.y))},_rebound:function(t,e){return 0<t+e?Math.round(t-e)/2:Math.max(0,Math.ceil(t))-Math.max(0,Math.floor(e))},_limitZoom:function(t){var e=this.getMinZoom(),i=this.getMaxZoom(),n=b.any3d?this.options.zoomSnap:1;return n&&(t=Math.round(t/n)*n),Math.max(e,Math.min(i,t))},_onPanTransitionStep:function(){this.fire("move")},_onPanTransitionEnd:function(){z(this._mapPane,"leaflet-pan-anim"),this.fire("moveend")},_tryAnimatedPan:function(t,e){t=this._getCenterOffset(t)._trunc();return!(!0!==(e&&e.animate)&&!this.getSize().contains(t))&&(this.panBy(t,e),!0)},_createAnimProxy:function(){var t=this._proxy=P("div","leaflet-proxy leaflet-zoom-animated");this._panes.mapPane.appendChild(t),this.on("zoomanim",function(t){var e=ue,i=this._proxy.style[e];be(this._proxy,this.project(t.center,t.zoom),this.getZoomScale(t.zoom,1)),i===this._proxy.style[e]&&this._animatingZoom&&this._onZoomTransitionEnd()},this),this.on("load moveend",this._animMoveEnd,this),this._on("unload",this._destroyAnimProxy,this)},_destroyAnimProxy:function(){T(this._proxy),this.off("load moveend",this._animMoveEnd,this),delete this._proxy},_animMoveEnd:function(){var t=this.getCenter(),e=this.getZoom();be(this._proxy,this.project(t,e),this.getZoomScale(e,1))},_catchTransitionEnd:function(t){this._animatingZoom&&0<=t.propertyName.indexOf("transform")&&this._onZoomTransitionEnd()},_nothingToAnimate:function(){return!this._container.getElementsByClassName("leaflet-zoom-animated").length},_tryAnimatedZoom:function(t,e,i){if(!this._animatingZoom){if(i=i||{},!this._zoomAnimated||!1===i.animate||this._nothingToAnimate()||Math.abs(e-this._zoom)>this.options.zoomAnimationThreshold)return!1;var n=this.getZoomScale(e),n=this._getCenterOffset(t)._divideBy(1-1/n);if(!0!==i.animate&&!this.getSize().contains(n))return!1;x(function(){this._moveStart(!0,i.noMoveStart||!1)._animateZoom(t,e,!0)},this)}return!0},_animateZoom:function(t,e,i,n){this._mapPane&&(i&&(this._animatingZoom=!0,this._animateToCenter=t,this._animateToZoom=e,M(this._mapPane,"leaflet-zoom-anim")),this.fire("zoomanim",{center:t,zoom:e,noUpdate:n}),this._tempFireZoomEvent||(this._tempFireZoomEvent=this._zoom!==this._animateToZoom),this._move(this._animateToCenter,this._animateToZoom,void 0,!0),setTimeout(a(this._onZoomTransitionEnd,this),250))},_onZoomTransitionEnd:function(){this._animatingZoom&&(this._mapPane&&z(this._mapPane,"leaflet-zoom-anim"),this._animatingZoom=!1,this._move(this._animateToCenter,this._animateToZoom,void 0,!0),this._tempFireZoomEvent&&this.fire("zoom"),delete this._tempFireZoomEvent,this.fire("move"),this._moveEnd(!0))}});function Ue(t){return new B(t)}var B=et.extend({options:{position:"topright"},initialize:function(t){c(this,t)},getPosition:function(){return this.options.position},setPosition:function(t){var e=this._map;return e&&e.removeControl(this),this.options.position=t,e&&e.addControl(this),this},getContainer:function(){return this._container},addTo:function(t){this.remove(),this._map=t;var e=this._container=this.onAdd(t),i=this.getPosition(),t=t._controlCorners[i];return M(e,"leaflet-control"),-1!==i.indexOf("bottom")?t.insertBefore(e,t.firstChild):t.appendChild(e),this._map.on("unload",this.remove,this),this},remove:function(){return this._map&&(T(this._container),this.onRemove&&this.onRemove(this._map),this._map.off("unload",this.remove,this),this._map=null),this},_refocusOnMap:function(t){this._map&&t&&0<t.screenX&&0<t.screenY&&this._map.getContainer().focus()}}),Ve=(A.include({addControl:function(t){return t.addTo(this),this},removeControl:function(t){return t.remove(),this},_initControlPos:function(){var i=this._controlCorners={},n="leaflet-",o=this._controlContainer=P("div",n+"control-container",this._container);function t(t,e){i[t+e]=P("div",n+t+" "+n+e,o)}t("top","left"),t("top","right"),t("bottom","left"),t("bottom","right")},_clearControlPos:function(){for(var t in this._controlCorners)T(this._controlCorners[t]);T(this._controlContainer),delete this._controlCorners,delete this._controlContainer}}),B.extend({options:{collapsed:!0,position:"topright",autoZIndex:!0,hideSingleBase:!1,sortLayers:!1,sortFunction:function(t,e,i,n){return i<n?-1:n<i?1:0}},initialize:function(t,e,i){for(var n in c(this,i),this._layerControlInputs=[],this._layers=[],this._lastZIndex=0,this._handlingClick=!1,this._preventClick=!1,t)this._addLayer(t[n],n);for(n in e)this._addLayer(e[n],n,!0)},onAdd:function(t){this._initLayout(),this._update(),(this._map=t).on("zoomend",this._checkDisabledLayers,this);for(var e=0;e<this._layers.length;e++)this._layers[e].layer.on("add remove",this._onLayerChange,this);return this._container},addTo:function(t){return B.prototype.addTo.call(this,t),this._expandIfNotCollapsed()},onRemove:function(){this._map.off("zoomend",this._checkDisabledLayers,this);for(var t=0;t<this._layers.length;t++)this._layers[t].layer.off("add remove",this._onLayerChange,this)},addBaseLayer:function(t,e){return this._addLayer(t,e),this._map?this._update():this},addOverlay:function(t,e){return this._addLayer(t,e,!0),this._map?this._update():this},removeLayer:function(t){t.off("add remove",this._onLayerChange,this);t=this._getLayer(h(t));return t&&this._layers.splice(this._layers.indexOf(t),1),this._map?this._update():this},expand:function(){M(this._container,"leaflet-control-layers-expanded"),this._section.style.height=null;var t=this._map.getSize().y-(this._container.offsetTop+50);return t<this._section.clientHeight?(M(this._section,"leaflet-control-layers-scrollbar"),this._section.style.height=t+"px"):z(this._section,"leaflet-control-layers-scrollbar"),this._checkDisabledLayers(),this},collapse:function(){return z(this._container,"leaflet-control-layers-expanded"),this},_initLayout:function(){var t="leaflet-control-layers",e=this._container=P("div",t),i=this.options.collapsed,n=(e.setAttribute("aria-haspopup",!0),Ie(e),Be(e),this._section=P("section",t+"-list")),o=(i&&(this._map.on("click",this.collapse,this),S(e,{mouseenter:this._expandSafely,mouseleave:this.collapse},this)),this._layersLink=P("a",t+"-toggle",e));o.href="#",o.title="Layers",o.setAttribute("role","button"),S(o,{keydown:function(t){13===t.keyCode&&this._expandSafely()},click:function(t){O(t),this._expandSafely()}},this),i||this.expand(),this._baseLayersList=P("div",t+"-base",n),this._separator=P("div",t+"-separator",n),this._overlaysList=P("div",t+"-overlays",n),e.appendChild(n)},_getLayer:function(t){for(var e=0;e<this._layers.length;e++)if(this._layers[e]&&h(this._layers[e].layer)===t)return this._layers[e]},_addLayer:function(t,e,i){this._map&&t.on("add remove",this._onLayerChange,this),this._layers.push({layer:t,name:e,overlay:i}),this.options.sortLayers&&this._layers.sort(a(function(t,e){return this.options.sortFunction(t.layer,e.layer,t.name,e.name)},this)),this.options.autoZIndex&&t.setZIndex&&(this._lastZIndex++,t.setZIndex(this._lastZIndex)),this._expandIfNotCollapsed()},_update:function(){if(this._container){me(this._baseLayersList),me(this._overlaysList),this._layerControlInputs=[];for(var t,e,i,n=0,o=0;o<this._layers.length;o++)i=this._layers[o],this._addItem(i),e=e||i.overlay,t=t||!i.overlay,n+=i.overlay?0:1;this.options.hideSingleBase&&(this._baseLayersList.style.display=(t=t&&1<n)?"":"none"),this._separator.style.display=e&&t?"":"none"}return this},_onLayerChange:function(t){this._handlingClick||this._update();var e=this._getLayer(h(t.target)),t=e.overlay?"add"===t.type?"overlayadd":"overlayremove":"add"===t.type?"baselayerchange":null;t&&this._map.fire(t,e)},_createRadioElement:function(t,e){t='<input type="radio" class="leaflet-control-layers-selector" name="'+t+'"'+(e?' checked="checked"':"")+"/>",e=document.createElement("div");return e.innerHTML=t,e.firstChild},_addItem:function(t){var e,i=document.createElement("label"),n=this._map.hasLayer(t.layer),n=(t.overlay?((e=document.createElement("input")).type="checkbox",e.className="leaflet-control-layers-selector",e.defaultChecked=n):e=this._createRadioElement("leaflet-base-layers_"+h(this),n),this._layerControlInputs.push(e),e.layerId=h(t.layer),S(e,"click",this._onInputClick,this),document.createElement("span")),o=(n.innerHTML=" "+t.name,document.createElement("span"));return i.appendChild(o),o.appendChild(e),o.appendChild(n),(t.overlay?this._overlaysList:this._baseLayersList).appendChild(i),this._checkDisabledLayers(),i},_onInputClick:function(){if(!this._preventClick){var t,e,i=this._layerControlInputs,n=[],o=[];this._handlingClick=!0;for(var s=i.length-1;0<=s;s--)t=i[s],e=this._getLayer(t.layerId).layer,t.checked?n.push(e):t.checked||o.push(e);for(s=0;s<o.length;s++)this._map.hasLayer(o[s])&&this._map.removeLayer(o[s]);for(s=0;s<n.length;s++)this._map.hasLayer(n[s])||this._map.addLayer(n[s]);this._handlingClick=!1,this._refocusOnMap()}},_checkDisabledLayers:function(){for(var t,e,i=this._layerControlInputs,n=this._map.getZoom(),o=i.length-1;0<=o;o--)t=i[o],e=this._getLayer(t.layerId).layer,t.disabled=void 0!==e.options.minZoom&&n<e.options.minZoom||void 0!==e.options.maxZoom&&n>e.options.maxZoom},_expandIfNotCollapsed:function(){return this._map&&!this.options.collapsed&&this.expand(),this},_expandSafely:function(){var t=this._section,e=(this._preventClick=!0,S(t,"click",O),this.expand(),this);setTimeout(function(){k(t,"click",O),e._preventClick=!1})}})),qe=B.extend({options:{position:"topleft",zoomInText:'<span aria-hidden="true">+</span>',zoomInTitle:"Zoom in",zoomOutText:'<span aria-hidden="true">&#x2212;</span>',zoomOutTitle:"Zoom out"},onAdd:function(t){var e="leaflet-control-zoom",i=P("div",e+" leaflet-bar"),n=this.options;return this._zoomInButton=this._createButton(n.zoomInText,n.zoomInTitle,e+"-in",i,this._zoomIn),this._zoomOutButton=this._createButton(n.zoomOutText,n.zoomOutTitle,e+"-out",i,this._zoomOut),this._updateDisabled(),t.on("zoomend zoomlevelschange",this._updateDisabled,this),i},onRemove:function(t){t.off("zoomend zoomlevelschange",this._updateDisabled,this)},disable:function(){return this._disabled=!0,this._updateDisabled(),this},enable:function(){return this._disabled=!1,this._updateDisabled(),this},_zoomIn:function(t){!this._disabled&&this._map._zoom<this._map.getMaxZoom()&&this._map.zoomIn(this._map.options.zoomDelta*(t.shiftKey?3:1))},_zoomOut:function(t){!this._disabled&&this._map._zoom>this._map.getMinZoom()&&this._map.zoomOut(this._map.options.zoomDelta*(t.shiftKey?3:1))},_createButton:function(t,e,i,n,o){i=P("a",i,n);return i.innerHTML=t,i.href="#",i.title=e,i.setAttribute("role","button"),i.setAttribute("aria-label",e),Ie(i),S(i,"click",Re),S(i,"click",o,this),S(i,"click",this._refocusOnMap,this),i},_updateDisabled:function(){var t=this._map,e="leaflet-disabled";z(this._zoomInButton,e),z(this._zoomOutButton,e),this._zoomInButton.setAttribute("aria-disabled","false"),this._zoomOutButton.setAttribute("aria-disabled","false"),!this._disabled&&t._zoom!==t.getMinZoom()||(M(this._zoomOutButton,e),this._zoomOutButton.setAttribute("aria-disabled","true")),!this._disabled&&t._zoom!==t.getMaxZoom()||(M(this._zoomInButton,e),this._zoomInButton.setAttribute("aria-disabled","true"))}}),Ge=(A.mergeOptions({zoomControl:!0}),A.addInitHook(function(){this.options.zoomControl&&(this.zoomControl=new qe,this.addControl(this.zoomControl))}),B.extend({options:{position:"bottomleft",maxWidth:100,metric:!0,imperial:!0},onAdd:function(t){var e="leaflet-control-scale",i=P("div",e),n=this.options;return this._addScales(n,e+"-line",i),t.on(n.updateWhenIdle?"moveend":"move",this._update,this),t.whenReady(this._update,this),i},onRemove:function(t){t.off(this.options.updateWhenIdle?"moveend":"move",this._update,this)},_addScales:function(t,e,i){t.metric&&(this._mScale=P("div",e,i)),t.imperial&&(this._iScale=P("div",e,i))},_update:function(){var t=this._map,e=t.getSize().y/2,t=t.distance(t.containerPointToLatLng([0,e]),t.containerPointToLatLng([this.options.maxWidth,e]));this._updateScales(t)},_updateScales:function(t){this.options.metric&&t&&this._updateMetric(t),this.options.imperial&&t&&this._updateImperial(t)},_updateMetric:function(t){var e=this._getRoundNum(t);this._updateScale(this._mScale,e<1e3?e+" m":e/1e3+" km",e/t)},_updateImperial:function(t){var e,i,t=3.2808399*t;5280<t?(i=this._getRoundNum(e=t/5280),this._updateScale(this._iScale,i+" mi",i/e)):(i=this._getRoundNum(t),this._updateScale(this._iScale,i+" ft",i/t))},_updateScale:function(t,e,i){t.style.width=Math.round(this.options.maxWidth*i)+"px",t.innerHTML=e},_getRoundNum:function(t){var e=Math.pow(10,(Math.floor(t)+"").length-1),t=t/e;return e*(t=10<=t?10:5<=t?5:3<=t?3:2<=t?2:1)}})),Ke=B.extend({options:{position:"bottomright",prefix:'<a href="https://leafletjs.com" title="A JavaScript library for interactive maps">'+(b.inlineSvg?'<svg aria-hidden="true" xmlns="http://www.w3.org/2000/svg" width="12" height="8" viewBox="0 0 12 8" class="leaflet-attribution-flag"><path fill="#4C7BE1" d="M0 0h12v4H0z"/><path fill="#FFD500" d="M0 4h12v3H0z"/><path fill="#E0BC00" d="M0 7h12v1H0z"/></svg> ':"")+"Leaflet</a>"},initialize:function(t){c(this,t),this._attributions={}},onAdd:function(t){for(var e in(t.attributionControl=this)._container=P("div","leaflet-control-attribution"),Ie(this._container),t._layers)t._layers[e].getAttribution&&this.addAttribution(t._layers[e].getAttribution());return this._update(),t.on("layeradd",this._addAttribution,this),this._container},onRemove:function(t){t.off("layeradd",this._addAttribution,this)},_addAttribution:function(t){t.layer.getAttribution&&(this.addAttribution(t.layer.getAttribution()),t.layer.once("remove",function(){this.removeAttribution(t.layer.getAttribution())},this))},setPrefix:function(t){return this.options.prefix=t,this._update(),this},addAttribution:function(t){return t&&(this._attributions[t]||(this._attributions[t]=0),this._attributions[t]++,this._update()),this},removeAttribution:function(t){return t&&this._attributions[t]&&(this._attributions[t]--,this._update()),this},_update:function(){if(this._map){var t,e=[];for(t in this._attributions)this._attributions[t]&&e.push(t);var i=[];this.options.prefix&&i.push(this.options.prefix),e.length&&i.push(e.join(", ")),this._container.innerHTML=i.join(' <span aria-hidden="true">|</span> ')}}}),n=(A.mergeOptions({attributionControl:!0}),A.addInitHook(function(){this.options.attributionControl&&(new Ke).addTo(this)}),B.Layers=Ve,B.Zoom=qe,B.Scale=Ge,B.Attribution=Ke,Ue.layers=function(t,e,i){return new Ve(t,e,i)},Ue.zoom=function(t){return new qe(t)},Ue.scale=function(t){return new Ge(t)},Ue.attribution=function(t){return new Ke(t)},et.extend({initialize:function(t){this._map=t},enable:function(){return this._enabled||(this._enabled=!0,this.addHooks()),this},disable:function(){return this._enabled&&(this._enabled=!1,this.removeHooks()),this},enabled:function(){return!!this._enabled}})),ft=(n.addTo=function(t,e){return t.addHandler(e,this),this},{Events:e}),Ye=b.touch?"touchstart mousedown":"mousedown",Xe=it.extend({options:{clickTolerance:3},initialize:function(t,e,i,n){c(this,n),this._element=t,this._dragStartTarget=e||t,this._preventOutline=i},enable:function(){this._enabled||(S(this._dragStartTarget,Ye,this._onDown,this),this._enabled=!0)},disable:function(){this._enabled&&(Xe._dragging===this&&this.finishDrag(!0),k(this._dragStartTarget,Ye,this._onDown,this),this._enabled=!1,this._moved=!1)},_onDown:function(t){var e,i;this._enabled&&(this._moved=!1,ve(this._element,"leaflet-zoom-anim")||(t.touches&&1!==t.touches.length?Xe._dragging===this&&this.finishDrag():Xe._dragging||t.shiftKey||1!==t.which&&1!==t.button&&!t.touches||((Xe._dragging=this)._preventOutline&&Me(this._element),Le(),re(),this._moving||(this.fire("down"),i=t.touches?t.touches[0]:t,e=Ce(this._element),this._startPoint=new p(i.clientX,i.clientY),this._startPos=Pe(this._element),this._parentScale=Ze(e),i="mousedown"===t.type,S(document,i?"mousemove":"touchmove",this._onMove,this),S(document,i?"mouseup":"touchend touchcancel",this._onUp,this)))))},_onMove:function(t){var e;this._enabled&&(t.touches&&1<t.touches.length?this._moved=!0:!(e=new p((e=t.touches&&1===t.touches.length?t.touches[0]:t).clientX,e.clientY)._subtract(this._startPoint)).x&&!e.y||Math.abs(e.x)+Math.abs(e.y)<this.options.clickTolerance||(e.x/=this._parentScale.x,e.y/=this._parentScale.y,O(t),this._moved||(this.fire("dragstart"),this._moved=!0,M(document.body,"leaflet-dragging"),this._lastTarget=t.target||t.srcElement,window.SVGElementInstance&&this._lastTarget instanceof window.SVGElementInstance&&(this._lastTarget=this._lastTarget.correspondingUseElement),M(this._lastTarget,"leaflet-drag-target")),this._newPos=this._startPos.add(e),this._moving=!0,this._lastEvent=t,this._updatePosition()))},_updatePosition:function(){var t={originalEvent:this._lastEvent};this.fire("predrag",t),Z(this._element,this._newPos),this.fire("drag",t)},_onUp:function(){this._enabled&&this.finishDrag()},finishDrag:function(t){z(document.body,"leaflet-dragging"),this._lastTarget&&(z(this._lastTarget,"leaflet-drag-target"),this._lastTarget=null),k(document,"mousemove touchmove",this._onMove,this),k(document,"mouseup touchend touchcancel",this._onUp,this),Te(),ae();var e=this._moved&&this._moving;this._moving=!1,Xe._dragging=!1,e&&this.fire("dragend",{noInertia:t,distance:this._newPos.distanceTo(this._startPos)})}});function Je(t,e,i){for(var n,o,s,r,a,h,l,u=[1,4,2,8],c=0,d=t.length;c<d;c++)t[c]._code=si(t[c],e);for(s=0;s<4;s++){for(h=u[s],n=[],c=0,o=(d=t.length)-1;c<d;o=c++)r=t[c],a=t[o],r._code&h?a._code&h||((l=oi(a,r,h,e,i))._code=si(l,e),n.push(l)):(a._code&h&&((l=oi(a,r,h,e,i))._code=si(l,e),n.push(l)),n.push(r));t=n}return t}function $e(t,e){var i,n,o,s,r,a,h;if(!t||0===t.length)throw new Error("latlngs not passed");I(t)||(console.warn("latlngs are not flat! Only the first ring will be used"),t=t[0]);for(var l=w([0,0]),u=g(t),c=(u.getNorthWest().distanceTo(u.getSouthWest())*u.getNorthEast().distanceTo(u.getNorthWest())<1700&&(l=Qe(t)),t.length),d=[],_=0;_<c;_++){var p=w(t[_]);d.push(e.project(w([p.lat-l.lat,p.lng-l.lng])))}for(_=r=a=h=0,i=c-1;_<c;i=_++)n=d[_],o=d[i],s=n.y*o.x-o.y*n.x,a+=(n.x+o.x)*s,h+=(n.y+o.y)*s,r+=3*s;u=0===r?d[0]:[a/r,h/r],u=e.unproject(m(u));return w([u.lat+l.lat,u.lng+l.lng])}function Qe(t){for(var e=0,i=0,n=0,o=0;o<t.length;o++){var s=w(t[o]);e+=s.lat,i+=s.lng,n++}return w([e/n,i/n])}var ti,gt={__proto__:null,clipPolygon:Je,polygonCenter:$e,centroid:Qe};function ei(t,e){if(e&&t.length){var i=t=function(t,e){for(var i=[t[0]],n=1,o=0,s=t.length;n<s;n++)(function(t,e){var i=e.x-t.x,e=e.y-t.y;return i*i+e*e})(t[n],t[o])>e&&(i.push(t[n]),o=n);o<s-1&&i.push(t[s-1]);return i}(t,e=e*e),n=i.length,o=new(typeof Uint8Array!=void 0+""?Uint8Array:Array)(n);o[0]=o[n-1]=1,function t(e,i,n,o,s){var r,a,h,l=0;for(a=o+1;a<=s-1;a++)h=ri(e[a],e[o],e[s],!0),l<h&&(r=a,l=h);n<l&&(i[r]=1,t(e,i,n,o,r),t(e,i,n,r,s))}(i,o,e,0,n-1);var s,r=[];for(s=0;s<n;s++)o[s]&&r.push(i[s]);return r}return t.slice()}function ii(t,e,i){return Math.sqrt(ri(t,e,i,!0))}function ni(t,e,i,n,o){var s,r,a,h=n?ti:si(t,i),l=si(e,i);for(ti=l;;){if(!(h|l))return[t,e];if(h&l)return!1;a=si(r=oi(t,e,s=h||l,i,o),i),s===h?(t=r,h=a):(e=r,l=a)}}function oi(t,e,i,n,o){var s,r,a=e.x-t.x,e=e.y-t.y,h=n.min,n=n.max;return 8&i?(s=t.x+a*(n.y-t.y)/e,r=n.y):4&i?(s=t.x+a*(h.y-t.y)/e,r=h.y):2&i?(s=n.x,r=t.y+e*(n.x-t.x)/a):1&i&&(s=h.x,r=t.y+e*(h.x-t.x)/a),new p(s,r,o)}function si(t,e){var i=0;return t.x<e.min.x?i|=1:t.x>e.max.x&&(i|=2),t.y<e.min.y?i|=4:t.y>e.max.y&&(i|=8),i}function ri(t,e,i,n){var o=e.x,e=e.y,s=i.x-o,r=i.y-e,a=s*s+r*r;return 0<a&&(1<(a=((t.x-o)*s+(t.y-e)*r)/a)?(o=i.x,e=i.y):0<a&&(o+=s*a,e+=r*a)),s=t.x-o,r=t.y-e,n?s*s+r*r:new p(o,e)}function I(t){return!d(t[0])||"object"!=typeof t[0][0]&&void 0!==t[0][0]}function ai(t){return console.warn("Deprecated use of _flat, please use L.LineUtil.isFlat instead."),I(t)}function hi(t,e){var i,n,o,s,r,a;if(!t||0===t.length)throw new Error("latlngs not passed");I(t)||(console.warn("latlngs are not flat! Only the first ring will be used"),t=t[0]);for(var h=w([0,0]),l=g(t),u=(l.getNorthWest().distanceTo(l.getSouthWest())*l.getNorthEast().distanceTo(l.getNorthWest())<1700&&(h=Qe(t)),t.length),c=[],d=0;d<u;d++){var _=w(t[d]);c.push(e.project(w([_.lat-h.lat,_.lng-h.lng])))}for(i=d=0;d<u-1;d++)i+=c[d].distanceTo(c[d+1])/2;if(0===i)a=c[0];else for(n=d=0;d<u-1;d++)if(o=c[d],s=c[d+1],i<(n+=r=o.distanceTo(s))){a=[s.x-(r=(n-i)/r)*(s.x-o.x),s.y-r*(s.y-o.y)];break}l=e.unproject(m(a));return w([l.lat+h.lat,l.lng+h.lng])}var vt={__proto__:null,simplify:ei,pointToSegmentDistance:ii,closestPointOnSegment:function(t,e,i){return ri(t,e,i)},clipSegment:ni,_getEdgeIntersection:oi,_getBitCode:si,_sqClosestPointOnSegment:ri,isFlat:I,_flat:ai,polylineCenter:hi},yt={project:function(t){return new p(t.lng,t.lat)},unproject:function(t){return new v(t.y,t.x)},bounds:new f([-180,-90],[180,90])},xt={R:6378137,R_MINOR:6356752.314245179,bounds:new f([-20037508.34279,-15496570.73972],[20037508.34279,18764656.23138]),project:function(t){var e=Math.PI/180,i=this.R,n=t.lat*e,o=this.R_MINOR/i,o=Math.sqrt(1-o*o),s=o*Math.sin(n),s=Math.tan(Math.PI/4-n/2)/Math.pow((1-s)/(1+s),o/2),n=-i*Math.log(Math.max(s,1e-10));return new p(t.lng*e*i,n)},unproject:function(t){for(var e,i=180/Math.PI,n=this.R,o=this.R_MINOR/n,s=Math.sqrt(1-o*o),r=Math.exp(-t.y/n),a=Math.PI/2-2*Math.atan(r),h=0,l=.1;h<15&&1e-7<Math.abs(l);h++)e=s*Math.sin(a),e=Math.pow((1-e)/(1+e),s/2),a+=l=Math.PI/2-2*Math.atan(r*e)-a;return new v(a*i,t.x*i/n)}},wt={__proto__:null,LonLat:yt,Mercator:xt,SphericalMercator:rt},Pt=l({},st,{code:"EPSG:3395",projection:xt,transformation:ht(bt=.5/(Math.PI*xt.R),.5,-bt,.5)}),li=l({},st,{code:"EPSG:4326",projection:yt,transformation:ht(1/180,1,-1/180,.5)}),Lt=l({},ot,{projection:yt,transformation:ht(1,0,-1,0),scale:function(t){return Math.pow(2,t)},zoom:function(t){return Math.log(t)/Math.LN2},distance:function(t,e){var i=e.lng-t.lng,e=e.lat-t.lat;return Math.sqrt(i*i+e*e)},infinite:!0}),o=(ot.Earth=st,ot.EPSG3395=Pt,ot.EPSG3857=lt,ot.EPSG900913=ut,ot.EPSG4326=li,ot.Simple=Lt,it.extend({options:{pane:"overlayPane",attribution:null,bubblingMouseEvents:!0},addTo:function(t){return t.addLayer(this),this},remove:function(){return this.removeFrom(this._map||this._mapToAdd)},removeFrom:function(t){return t&&t.removeLayer(this),this},getPane:function(t){return this._map.getPane(t?this.options[t]||t:this.options.pane)},addInteractiveTarget:function(t){return this._map._targets[h(t)]=this},removeInteractiveTarget:function(t){return delete this._map._targets[h(t)],this},getAttribution:function(){return this.options.attribution},_layerAdd:function(t){var e,i=t.target;i.hasLayer(this)&&(this._map=i,this._zoomAnimated=i._zoomAnimated,this.getEvents&&(e=this.getEvents(),i.on(e,this),this.once("remove",function(){i.off(e,this)},this)),this.onAdd(i),this.fire("add"),i.fire("layeradd",{layer:this}))}})),ui=(A.include({addLayer:function(t){var e;if(t._layerAdd)return e=h(t),this._layers[e]||((this._layers[e]=t)._mapToAdd=this,t.beforeAdd&&t.beforeAdd(this),this.whenReady(t._layerAdd,t)),this;throw new Error("The provided object is not a Layer.")},removeLayer:function(t){var e=h(t);return this._layers[e]&&(this._loaded&&t.onRemove(this),delete this._layers[e],this._loaded&&(this.fire("layerremove",{layer:t}),t.fire("remove")),t._map=t._mapToAdd=null),this},hasLayer:function(t){return h(t)in this._layers},eachLayer:function(t,e){for(var i in this._layers)t.call(e,this._layers[i]);return this},_addLayers:function(t){for(var e=0,i=(t=t?d(t)?t:[t]:[]).length;e<i;e++)this.addLayer(t[e])},_addZoomLimit:function(t){isNaN(t.options.maxZoom)&&isNaN(t.options.minZoom)||(this._zoomBoundLayers[h(t)]=t,this._updateZoomLevels())},_removeZoomLimit:function(t){t=h(t);this._zoomBoundLayers[t]&&(delete this._zoomBoundLayers[t],this._updateZoomLevels())},_updateZoomLevels:function(){var t,e=1/0,i=-1/0,n=this._getZoomSpan();for(t in this._zoomBoundLayers)var o=this._zoomBoundLayers[t].options,e=void 0===o.minZoom?e:Math.min(e,o.minZoom),i=void 0===o.maxZoom?i:Math.max(i,o.maxZoom);this._layersMaxZoom=i===-1/0?void 0:i,this._layersMinZoom=e===1/0?void 0:e,n!==this._getZoomSpan()&&this.fire("zoomlevelschange"),void 0===this.options.maxZoom&&this._layersMaxZoom&&this.getZoom()>this._layersMaxZoom&&this.setZoom(this._layersMaxZoom),void 0===this.options.minZoom&&this._layersMinZoom&&this.getZoom()<this._layersMinZoom&&this.setZoom(this._layersMinZoom)}}),o.extend({initialize:function(t,e){var i,n;if(c(this,e),this._layers={},t)for(i=0,n=t.length;i<n;i++)this.addLayer(t[i])},addLayer:function(t){var e=this.getLayerId(t);return this._layers[e]=t,this._map&&this._map.addLayer(t),this},removeLayer:function(t){t=t in this._layers?t:this.getLayerId(t);return this._map&&this._layers[t]&&this._map.removeLayer(this._layers[t]),delete this._layers[t],this},hasLayer:function(t){return("number"==typeof t?t:this.getLayerId(t))in this._layers},clearLayers:function(){return this.eachLayer(this.removeLayer,this)},invoke:function(t){var e,i,n=Array.prototype.slice.call(arguments,1);for(e in this._layers)(i=this._layers[e])[t]&&i[t].apply(i,n);return this},onAdd:function(t){this.eachLayer(t.addLayer,t)},onRemove:function(t){this.eachLayer(t.removeLayer,t)},eachLayer:function(t,e){for(var i in this._layers)t.call(e,this._layers[i]);return this},getLayer:function(t){return this._layers[t]},getLayers:function(){var t=[];return this.eachLayer(t.push,t),t},setZIndex:function(t){return this.invoke("setZIndex",t)},getLayerId:h})),ci=ui.extend({addLayer:function(t){return this.hasLayer(t)?this:(t.addEventParent(this),ui.prototype.addLayer.call(this,t),this.fire("layeradd",{layer:t}))},removeLayer:function(t){return this.hasLayer(t)?((t=t in this._layers?this._layers[t]:t).removeEventParent(this),ui.prototype.removeLayer.call(this,t),this.fire("layerremove",{layer:t})):this},setStyle:function(t){return this.invoke("setStyle",t)},bringToFront:function(){return this.invoke("bringToFront")},bringToBack:function(){return this.invoke("bringToBack")},getBounds:function(){var t,e=new s;for(t in this._layers){var i=this._layers[t];e.extend(i.getBounds?i.getBounds():i.getLatLng())}return e}}),di=et.extend({options:{popupAnchor:[0,0],tooltipAnchor:[0,0],crossOrigin:!1},initialize:function(t){c(this,t)},createIcon:function(t){return this._createIcon("icon",t)},createShadow:function(t){return this._createIcon("shadow",t)},_createIcon:function(t,e){var i=this._getIconUrl(t);if(i)return i=this._createImg(i,e&&"IMG"===e.tagName?e:null),this._setIconStyles(i,t),!this.options.crossOrigin&&""!==this.options.crossOrigin||(i.crossOrigin=!0===this.options.crossOrigin?"":this.options.crossOrigin),i;if("icon"===t)throw new Error("iconUrl not set in Icon options (see the docs).");return null},_setIconStyles:function(t,e){var i=this.options,n=i[e+"Size"],n=m(n="number"==typeof n?[n,n]:n),o=m("shadow"===e&&i.shadowAnchor||i.iconAnchor||n&&n.divideBy(2,!0));t.className="leaflet-marker-"+e+" "+(i.className||""),o&&(t.style.marginLeft=-o.x+"px",t.style.marginTop=-o.y+"px"),n&&(t.style.width=n.x+"px",t.style.height=n.y+"px")},_createImg:function(t,e){return(e=e||document.createElement("img")).src=t,e},_getIconUrl:function(t){return b.retina&&this.options[t+"RetinaUrl"]||this.options[t+"Url"]}});var _i=di.extend({options:{iconUrl:"marker-icon.png",iconRetinaUrl:"marker-icon-2x.png",shadowUrl:"marker-shadow.png",iconSize:[25,41],iconAnchor:[12,41],popupAnchor:[1,-34],tooltipAnchor:[16,-28],shadowSize:[41,41]},_getIconUrl:function(t){return"string"!=typeof _i.imagePath&&(_i.imagePath=this._detectIconPath()),(this.options.imagePath||_i.imagePath)+di.prototype._getIconUrl.call(this,t)},_stripUrl:function(t){function e(t,e,i){return(e=e.exec(t))&&e[i]}return(t=e(t,/^url\\((['"])?(.+)\\1\\)$/,2))&&e(t,/^(.*)marker-icon\\.png$/,1)},_detectIconPath:function(){var t=P("div","leaflet-default-icon-path",document.body),e=pe(t,"background-image")||pe(t,"backgroundImage");return document.body.removeChild(t),(e=this._stripUrl(e))?e:(t=document.querySelector('link[href$="leaflet.css"]'))?t.href.substring(0,t.href.length-"leaflet.css".length-1):""}}),pi=n.extend({initialize:function(t){this._marker=t},addHooks:function(){var t=this._marker._icon;this._draggable||(this._draggable=new Xe(t,t,!0)),this._draggable.on({dragstart:this._onDragStart,predrag:this._onPreDrag,drag:this._onDrag,dragend:this._onDragEnd},this).enable(),M(t,"leaflet-marker-draggable")},removeHooks:function(){this._draggable.off({dragstart:this._onDragStart,predrag:this._onPreDrag,drag:this._onDrag,dragend:this._onDragEnd},this).disable(),this._marker._icon&&z(this._marker._icon,"leaflet-marker-draggable")},moved:function(){return this._draggable&&this._draggable._moved},_adjustPan:function(t){var e=this._marker,i=e._map,n=this._marker.options.autoPanSpeed,o=this._marker.options.autoPanPadding,s=Pe(e._icon),r=i.getPixelBounds(),a=i.getPixelOrigin(),a=_(r.min._subtract(a).add(o),r.max._subtract(a).subtract(o));a.contains(s)||(o=m((Math.max(a.max.x,s.x)-a.max.x)/(r.max.x-a.max.x)-(Math.min(a.min.x,s.x)-a.min.x)/(r.min.x-a.min.x),(Math.max(a.max.y,s.y)-a.max.y)/(r.max.y-a.max.y)-(Math.min(a.min.y,s.y)-a.min.y)/(r.min.y-a.min.y)).multiplyBy(n),i.panBy(o,{animate:!1}),this._draggable._newPos._add(o),this._draggable._startPos._add(o),Z(e._icon,this._draggable._newPos),this._onDrag(t),this._panRequest=x(this._adjustPan.bind(this,t)))},_onDragStart:function(){this._oldLatLng=this._marker.getLatLng(),this._marker.closePopup&&this._marker.closePopup(),this._marker.fire("movestart").fire("dragstart")},_onPreDrag:function(t){this._marker.options.autoPan&&(r(this._panRequest),this._panRequest=x(this._adjustPan.bind(this,t)))},_onDrag:function(t){var e=this._marker,i=e._shadow,n=Pe(e._icon),o=e._map.layerPointToLatLng(n);i&&Z(i,n),e._latlng=o,t.latlng=o,t.oldLatLng=this._oldLatLng,e.fire("move",t).fire("drag",t)},_onDragEnd:function(t){r(this._panRequest),delete this._oldLatLng,this._marker.fire("moveend").fire("dragend",t)}}),mi=o.extend({options:{icon:new _i,interactive:!0,keyboard:!0,title:"",alt:"Marker",zIndexOffset:0,opacity:1,riseOnHover:!1,riseOffset:250,pane:"markerPane",shadowPane:"shadowPane",bubblingMouseEvents:!1,autoPanOnFocus:!0,draggable:!1,autoPan:!1,autoPanPadding:[50,50],autoPanSpeed:10},initialize:function(t,e){c(this,e),this._latlng=w(t)},onAdd:function(t){this._zoomAnimated=this._zoomAnimated&&t.options.markerZoomAnimation,this._zoomAnimated&&t.on("zoomanim",this._animateZoom,this),this._initIcon(),this.update()},onRemove:function(t){this.dragging&&this.dragging.enabled()&&(this.options.draggable=!0,this.dragging.removeHooks()),delete this.dragging,this._zoomAnimated&&t.off("zoomanim",this._animateZoom,this),this._removeIcon(),this._removeShadow()},getEvents:function(){return{zoom:this.update,viewreset:this.update}},getLatLng:function(){return this._latlng},setLatLng:function(t){var e=this._latlng;return this._latlng=w(t),this.update(),this.fire("move",{oldLatLng:e,latlng:this._latlng})},setZIndexOffset:function(t){return this.options.zIndexOffset=t,this.update()},getIcon:function(){return this.options.icon},setIcon:function(t){return this.options.icon=t,this._map&&(this._initIcon(),this.update()),this._popup&&this.bindPopup(this._popup,this._popup.options),this},getElement:function(){return this._icon},update:function(){var t;return this._icon&&this._map&&(t=this._map.latLngToLayerPoint(this._latlng).round(),this._setPos(t)),this},_initIcon:function(){var t=this.options,e="leaflet-zoom-"+(this._zoomAnimated?"animated":"hide"),i=t.icon.createIcon(this._icon),n=!1,i=(i!==this._icon&&(this._icon&&this._removeIcon(),n=!0,t.title&&(i.title=t.title),"IMG"===i.tagName&&(i.alt=t.alt||"")),M(i,e),t.keyboard&&(i.tabIndex="0",i.setAttribute("role","button")),this._icon=i,t.riseOnHover&&this.on({mouseover:this._bringToFront,mouseout:this._resetZIndex}),this.options.autoPanOnFocus&&S(i,"focus",this._panOnFocus,this),t.icon.createShadow(this._shadow)),o=!1;i!==this._shadow&&(this._removeShadow(),o=!0),i&&(M(i,e),i.alt=""),this._shadow=i,t.opacity<1&&this._updateOpacity(),n&&this.getPane().appendChild(this._icon),this._initInteraction(),i&&o&&this.getPane(t.shadowPane).appendChild(this._shadow)},_removeIcon:function(){this.options.riseOnHover&&this.off({mouseover:this._bringToFront,mouseout:this._resetZIndex}),this.options.autoPanOnFocus&&k(this._icon,"focus",this._panOnFocus,this),T(this._icon),this.removeInteractiveTarget(this._icon),this._icon=null},_removeShadow:function(){this._shadow&&T(this._shadow),this._shadow=null},_setPos:function(t){this._icon&&Z(this._icon,t),this._shadow&&Z(this._shadow,t),this._zIndex=t.y+this.options.zIndexOffset,this._resetZIndex()},_updateZIndex:function(t){this._icon&&(this._icon.style.zIndex=this._zIndex+t)},_animateZoom:function(t){t=this._map._latLngToNewLayerPoint(this._latlng,t.zoom,t.center).round();this._setPos(t)},_initInteraction:function(){var t;this.options.interactive&&(M(this._icon,"leaflet-interactive"),this.addInteractiveTarget(this._icon),pi&&(t=this.options.draggable,this.dragging&&(t=this.dragging.enabled(),this.dragging.disable()),this.dragging=new pi(this),t&&this.dragging.enable()))},setOpacity:function(t){return this.options.opacity=t,this._map&&this._updateOpacity(),this},_updateOpacity:function(){var t=this.options.opacity;this._icon&&C(this._icon,t),this._shadow&&C(this._shadow,t)},_bringToFront:function(){this._updateZIndex(this.options.riseOffset)},_resetZIndex:function(){this._updateZIndex(0)},_panOnFocus:function(){var t,e,i=this._map;i&&(t=(e=this.options.icon.options).iconSize?m(e.iconSize):m(0,0),e=e.iconAnchor?m(e.iconAnchor):m(0,0),i.panInside(this._latlng,{paddingTopLeft:e,paddingBottomRight:t.subtract(e)}))},_getPopupAnchor:function(){return this.options.icon.options.popupAnchor},_getTooltipAnchor:function(){return this.options.icon.options.tooltipAnchor}});var fi=o.extend({options:{stroke:!0,color:"#3388ff",weight:3,opacity:1,lineCap:"round",lineJoin:"round",dashArray:null,dashOffset:null,fill:!1,fillColor:null,fillOpacity:.2,fillRule:"evenodd",interactive:!0,bubblingMouseEvents:!0},beforeAdd:function(t){this._renderer=t.getRenderer(this)},onAdd:function(){this._renderer._initPath(this),this._reset(),this._renderer._addPath(this)},onRemove:function(){this._renderer._removePath(this)},redraw:function(){return this._map&&this._renderer._updatePath(this),this},setStyle:function(t){return c(this,t),this._renderer&&(this._renderer._updateStyle(this),this.options.stroke&&t&&Object.prototype.hasOwnProperty.call(t,"weight")&&this._updateBounds()),this},bringToFront:function(){return this._renderer&&this._renderer._bringToFront(this),this},bringToBack:function(){return this._renderer&&this._renderer._bringToBack(this),this},getElement:function(){return this._path},_reset:function(){this._project(),this._update()},_clickTolerance:function(){return(this.options.stroke?this.options.weight/2:0)+(this._renderer.options.tolerance||0)}}),gi=fi.extend({options:{fill:!0,radius:10},initialize:function(t,e){c(this,e),this._latlng=w(t),this._radius=this.options.radius},setLatLng:function(t){var e=this._latlng;return this._latlng=w(t),this.redraw(),this.fire("move",{oldLatLng:e,latlng:this._latlng})},getLatLng:function(){return this._latlng},setRadius:function(t){return this.options.radius=this._radius=t,this.redraw()},getRadius:function(){return this._radius},setStyle:function(t){var e=t&&t.radius||this._radius;return fi.prototype.setStyle.call(this,t),this.setRadius(e),this},_project:function(){this._point=this._map.latLngToLayerPoint(this._latlng),this._updateBounds()},_updateBounds:function(){var t=this._radius,e=this._radiusY||t,i=this._clickTolerance(),t=[t+i,e+i];this._pxBounds=new f(this._point.subtract(t),this._point.add(t))},_update:function(){this._map&&this._updatePath()},_updatePath:function(){this._renderer._updateCircle(this)},_empty:function(){return this._radius&&!this._renderer._bounds.intersects(this._pxBounds)},_containsPoint:function(t){return t.distanceTo(this._point)<=this._radius+this._clickTolerance()}});var vi=gi.extend({initialize:function(t,e,i){if(c(this,e="number"==typeof e?l({},i,{radius:e}):e),this._latlng=w(t),isNaN(this.options.radius))throw new Error("Circle radius cannot be NaN");this._mRadius=this.options.radius},setRadius:function(t){return this._mRadius=t,this.redraw()},getRadius:function(){return this._mRadius},getBounds:function(){var t=[this._radius,this._radiusY||this._radius];return new s(this._map.layerPointToLatLng(this._point.subtract(t)),this._map.layerPointToLatLng(this._point.add(t)))},setStyle:fi.prototype.setStyle,_project:function(){var t,e,i,n,o,s=this._latlng.lng,r=this._latlng.lat,a=this._map,h=a.options.crs;h.distance===st.distance?(n=Math.PI/180,o=this._mRadius/st.R/n,t=a.project([r+o,s]),e=a.project([r-o,s]),e=t.add(e).divideBy(2),i=a.unproject(e).lat,n=Math.acos((Math.cos(o*n)-Math.sin(r*n)*Math.sin(i*n))/(Math.cos(r*n)*Math.cos(i*n)))/n,!isNaN(n)&&0!==n||(n=o/Math.cos(Math.PI/180*r)),this._point=e.subtract(a.getPixelOrigin()),this._radius=isNaN(n)?0:e.x-a.project([i,s-n]).x,this._radiusY=e.y-t.y):(o=h.unproject(h.project(this._latlng).subtract([this._mRadius,0])),this._point=a.latLngToLayerPoint(this._latlng),this._radius=this._point.x-a.latLngToLayerPoint(o).x),this._updateBounds()}});var yi=fi.extend({options:{smoothFactor:1,noClip:!1},initialize:function(t,e){c(this,e),this._setLatLngs(t)},getLatLngs:function(){return this._latlngs},setLatLngs:function(t){return this._setLatLngs(t),this.redraw()},isEmpty:function(){return!this._latlngs.length},closestLayerPoint:function(t){for(var e=1/0,i=null,n=ri,o=0,s=this._parts.length;o<s;o++)for(var r=this._parts[o],a=1,h=r.length;a<h;a++){var l,u,c=n(t,l=r[a-1],u=r[a],!0);c<e&&(e=c,i=n(t,l,u))}return i&&(i.distance=Math.sqrt(e)),i},getCenter:function(){if(this._map)return hi(this._defaultShape(),this._map.options.crs);throw new Error("Must add layer to map before using getCenter()")},getBounds:function(){return this._bounds},addLatLng:function(t,e){return e=e||this._defaultShape(),t=w(t),e.push(t),this._bounds.extend(t),this.redraw()},_setLatLngs:function(t){this._bounds=new s,this._latlngs=this._convertLatLngs(t)},_defaultShape:function(){return I(this._latlngs)?this._latlngs:this._latlngs[0]},_convertLatLngs:function(t){for(var e=[],i=I(t),n=0,o=t.length;n<o;n++)i?(e[n]=w(t[n]),this._bounds.extend(e[n])):e[n]=this._convertLatLngs(t[n]);return e},_project:function(){var t=new f;this._rings=[],this._projectLatlngs(this._latlngs,this._rings,t),this._bounds.isValid()&&t.isValid()&&(this._rawPxBounds=t,this._updateBounds())},_updateBounds:function(){var t=this._clickTolerance(),t=new p(t,t);this._rawPxBounds&&(this._pxBounds=new f([this._rawPxBounds.min.subtract(t),this._rawPxBounds.max.add(t)]))},_projectLatlngs:function(t,e,i){var n,o,s=t[0]instanceof v,r=t.length;if(s){for(o=[],n=0;n<r;n++)o[n]=this._map.latLngToLayerPoint(t[n]),i.extend(o[n]);e.push(o)}else for(n=0;n<r;n++)this._projectLatlngs(t[n],e,i)},_clipPoints:function(){var t=this._renderer._bounds;if(this._parts=[],this._pxBounds&&this._pxBounds.intersects(t))if(this.options.noClip)this._parts=this._rings;else for(var e,i,n,o,s=this._parts,r=0,a=0,h=this._rings.length;r<h;r++)for(e=0,i=(o=this._rings[r]).length;e<i-1;e++)(n=ni(o[e],o[e+1],t,e,!0))&&(s[a]=s[a]||[],s[a].push(n[0]),n[1]===o[e+1]&&e!==i-2||(s[a].push(n[1]),a++))},_simplifyPoints:function(){for(var t=this._parts,e=this.options.smoothFactor,i=0,n=t.length;i<n;i++)t[i]=ei(t[i],e)},_update:function(){this._map&&(this._clipPoints(),this._simplifyPoints(),this._updatePath())},_updatePath:function(){this._renderer._updatePoly(this)},_containsPoint:function(t,e){var i,n,o,s,r,a,h=this._clickTolerance();if(this._pxBounds&&this._pxBounds.contains(t))for(i=0,s=this._parts.length;i<s;i++)for(n=0,o=(r=(a=this._parts[i]).length)-1;n<r;o=n++)if((e||0!==n)&&ii(t,a[o],a[n])<=h)return!0;return!1}});yi._flat=ai;var xi=yi.extend({options:{fill:!0},isEmpty:function(){return!this._latlngs.length||!this._latlngs[0].length},getCenter:function(){if(this._map)return $e(this._defaultShape(),this._map.options.crs);throw new Error("Must add layer to map before using getCenter()")},_convertLatLngs:function(t){var t=yi.prototype._convertLatLngs.call(this,t),e=t.length;return 2<=e&&t[0]instanceof v&&t[0].equals(t[e-1])&&t.pop(),t},_setLatLngs:function(t){yi.prototype._setLatLngs.call(this,t),I(this._latlngs)&&(this._latlngs=[this._latlngs])},_defaultShape:function(){return(I(this._latlngs[0])?this._latlngs:this._latlngs[0])[0]},_clipPoints:function(){var t=this._renderer._bounds,e=this.options.weight,e=new p(e,e),t=new f(t.min.subtract(e),t.max.add(e));if(this._parts=[],this._pxBounds&&this._pxBounds.intersects(t))if(this.options.noClip)this._parts=this._rings;else for(var i,n=0,o=this._rings.length;n<o;n++)(i=Je(this._rings[n],t,!0)).length&&this._parts.push(i)},_updatePath:function(){this._renderer._updatePoly(this,!0)},_containsPoint:function(t){var e,i,n,o,s,r,a,h,l=!1;if(!this._pxBounds||!this._pxBounds.contains(t))return!1;for(o=0,a=this._parts.length;o<a;o++)for(s=0,r=(h=(e=this._parts[o]).length)-1;s<h;r=s++)i=e[s],n=e[r],i.y>t.y!=n.y>t.y&&t.x<(n.x-i.x)*(t.y-i.y)/(n.y-i.y)+i.x&&(l=!l);return l||yi.prototype._containsPoint.call(this,t,!0)}});var wi=ci.extend({initialize:function(t,e){c(this,e),this._layers={},t&&this.addData(t)},addData:function(t){var e,i,n,o=d(t)?t:t.features;if(o){for(e=0,i=o.length;e<i;e++)((n=o[e]).geometries||n.geometry||n.features||n.coordinates)&&this.addData(n);return this}var s,r=this.options;return(!r.filter||r.filter(t))&&(s=bi(t,r))?(s.feature=Zi(t),s.defaultOptions=s.options,this.resetStyle(s),r.onEachFeature&&r.onEachFeature(t,s),this.addLayer(s)):this},resetStyle:function(t){return void 0===t?this.eachLayer(this.resetStyle,this):(t.options=l({},t.defaultOptions),this._setLayerStyle(t,this.options.style),this)},setStyle:function(e){return this.eachLayer(function(t){this._setLayerStyle(t,e)},this)},_setLayerStyle:function(t,e){t.setStyle&&("function"==typeof e&&(e=e(t.feature)),t.setStyle(e))}});function bi(t,e){var i,n,o,s,r="Feature"===t.type?t.geometry:t,a=r?r.coordinates:null,h=[],l=e&&e.pointToLayer,u=e&&e.coordsToLatLng||Li;if(!a&&!r)return null;switch(r.type){case"Point":return Pi(l,t,i=u(a),e);case"MultiPoint":for(o=0,s=a.length;o<s;o++)i=u(a[o]),h.push(Pi(l,t,i,e));return new ci(h);case"LineString":case"MultiLineString":return n=Ti(a,"LineString"===r.type?0:1,u),new yi(n,e);case"Polygon":case"MultiPolygon":return n=Ti(a,"Polygon"===r.type?1:2,u),new xi(n,e);case"GeometryCollection":for(o=0,s=r.geometries.length;o<s;o++){var c=bi({geometry:r.geometries[o],type:"Feature",properties:t.properties},e);c&&h.push(c)}return new ci(h);case"FeatureCollection":for(o=0,s=r.features.length;o<s;o++){var d=bi(r.features[o],e);d&&h.push(d)}return new ci(h);default:throw new Error("Invalid GeoJSON object.")}}function Pi(t,e,i,n){return t?t(e,i):new mi(i,n&&n.markersInheritOptions&&n)}function Li(t){return new v(t[1],t[0],t[2])}function Ti(t,e,i){for(var n,o=[],s=0,r=t.length;s<r;s++)n=e?Ti(t[s],e-1,i):(i||Li)(t[s]),o.push(n);return o}function Mi(t,e){return void 0!==(t=w(t)).alt?[i(t.lng,e),i(t.lat,e),i(t.alt,e)]:[i(t.lng,e),i(t.lat,e)]}function zi(t,e,i,n){for(var o=[],s=0,r=t.length;s<r;s++)o.push(e?zi(t[s],I(t[s])?0:e-1,i,n):Mi(t[s],n));return!e&&i&&0<o.length&&o.push(o[0].slice()),o}function Ci(t,e){return t.feature?l({},t.feature,{geometry:e}):Zi(e)}function Zi(t){return"Feature"===t.type||"FeatureCollection"===t.type?t:{type:"Feature",properties:{},geometry:t}}Tt={toGeoJSON:function(t){return Ci(this,{type:"Point",coordinates:Mi(this.getLatLng(),t)})}};function Si(t,e){return new wi(t,e)}mi.include(Tt),vi.include(Tt),gi.include(Tt),yi.include({toGeoJSON:function(t){var e=!I(this._latlngs);return Ci(this,{type:(e?"Multi":"")+"LineString",coordinates:zi(this._latlngs,e?1:0,!1,t)})}}),xi.include({toGeoJSON:function(t){var e=!I(this._latlngs),i=e&&!I(this._latlngs[0]),t=zi(this._latlngs,i?2:e?1:0,!0,t);return Ci(this,{type:(i?"Multi":"")+"Polygon",coordinates:t=e?t:[t]})}}),ui.include({toMultiPoint:function(e){var i=[];return this.eachLayer(function(t){i.push(t.toGeoJSON(e).geometry.coordinates)}),Ci(this,{type:"MultiPoint",coordinates:i})},toGeoJSON:function(e){var i,n,t=this.feature&&this.feature.geometry&&this.feature.geometry.type;return"MultiPoint"===t?this.toMultiPoint(e):(i="GeometryCollection"===t,n=[],this.eachLayer(function(t){t.toGeoJSON&&(t=t.toGeoJSON(e),i?n.push(t.geometry):"FeatureCollection"===(t=Zi(t)).type?n.push.apply(n,t.features):n.push(t))}),i?Ci(this,{geometries:n,type:"GeometryCollection"}):{type:"FeatureCollection",features:n})}});var Mt=Si,Ei=o.extend({options:{opacity:1,alt:"",interactive:!1,crossOrigin:!1,errorOverlayUrl:"",zIndex:1,className:""},initialize:function(t,e,i){this._url=t,this._bounds=g(e),c(this,i)},onAdd:function(){this._image||(this._initImage(),this.options.opacity<1&&this._updateOpacity()),this.options.interactive&&(M(this._image,"leaflet-interactive"),this.addInteractiveTarget(this._image)),this.getPane().appendChild(this._image),this._reset()},onRemove:function(){T(this._image),this.options.interactive&&this.removeInteractiveTarget(this._image)},setOpacity:function(t){return this.options.opacity=t,this._image&&this._updateOpacity(),this},setStyle:function(t){return t.opacity&&this.setOpacity(t.opacity),this},bringToFront:function(){return this._map&&fe(this._image),this},bringToBack:function(){return this._map&&ge(this._image),this},setUrl:function(t){return this._url=t,this._image&&(this._image.src=t),this},setBounds:function(t){return this._bounds=g(t),this._map&&this._reset(),this},getEvents:function(){var t={zoom:this._reset,viewreset:this._reset};return this._zoomAnimated&&(t.zoomanim=this._animateZoom),t},setZIndex:function(t){return this.options.zIndex=t,this._updateZIndex(),this},getBounds:function(){return this._bounds},getElement:function(){return this._image},_initImage:function(){var t="IMG"===this._url.tagName,e=this._image=t?this._url:P("img");M(e,"leaflet-image-layer"),this._zoomAnimated&&M(e,"leaflet-zoom-animated"),this.options.className&&M(e,this.options.className),e.onselectstart=u,e.onmousemove=u,e.onload=a(this.fire,this,"load"),e.onerror=a(this._overlayOnError,this,"error"),!this.options.crossOrigin&&""!==this.options.crossOrigin||(e.crossOrigin=!0===this.options.crossOrigin?"":this.options.crossOrigin),this.options.zIndex&&this._updateZIndex(),t?this._url=e.src:(e.src=this._url,e.alt=this.options.alt)},_animateZoom:function(t){var e=this._map.getZoomScale(t.zoom),t=this._map._latLngBoundsToNewLayerBounds(this._bounds,t.zoom,t.center).min;be(this._image,t,e)},_reset:function(){var t=this._image,e=new f(this._map.latLngToLayerPoint(this._bounds.getNorthWest()),this._map.latLngToLayerPoint(this._bounds.getSouthEast())),i=e.getSize();Z(t,e.min),t.style.width=i.x+"px",t.style.height=i.y+"px"},_updateOpacity:function(){C(this._image,this.options.opacity)},_updateZIndex:function(){this._image&&void 0!==this.options.zIndex&&null!==this.options.zIndex&&(this._image.style.zIndex=this.options.zIndex)},_overlayOnError:function(){this.fire("error");var t=this.options.errorOverlayUrl;t&&this._url!==t&&(this._url=t,this._image.src=t)},getCenter:function(){return this._bounds.getCenter()}}),ki=Ei.extend({options:{autoplay:!0,loop:!0,keepAspectRatio:!0,muted:!1,playsInline:!0},_initImage:function(){var t="VIDEO"===this._url.tagName,e=this._image=t?this._url:P("video");if(M(e,"leaflet-image-layer"),this._zoomAnimated&&M(e,"leaflet-zoom-animated"),this.options.className&&M(e,this.options.className),e.onselectstart=u,e.onmousemove=u,e.onloadeddata=a(this.fire,this,"load"),t){for(var i=e.getElementsByTagName("source"),n=[],o=0;o<i.length;o++)n.push(i[o].src);this._url=0<i.length?n:[e.src]}else{d(this._url)||(this._url=[this._url]),!this.options.keepAspectRatio&&Object.prototype.hasOwnProperty.call(e.style,"objectFit")&&(e.style.objectFit="fill"),e.autoplay=!!this.options.autoplay,e.loop=!!this.options.loop,e.muted=!!this.options.muted,e.playsInline=!!this.options.playsInline;for(var s=0;s<this._url.length;s++){var r=P("source");r.src=this._url[s],e.appendChild(r)}}}});var Oi=Ei.extend({_initImage:function(){var t=this._image=this._url;M(t,"leaflet-image-layer"),this._zoomAnimated&&M(t,"leaflet-zoom-animated"),this.options.className&&M(t,this.options.className),t.onselectstart=u,t.onmousemove=u}});var Ai=o.extend({options:{interactive:!1,offset:[0,0],className:"",pane:void 0,content:""},initialize:function(t,e){t&&(t instanceof v||d(t))?(this._latlng=w(t),c(this,e)):(c(this,t),this._source=e),this.options.content&&(this._content=this.options.content)},openOn:function(t){return(t=arguments.length?t:this._source._map).hasLayer(this)||t.addLayer(this),this},close:function(){return this._map&&this._map.removeLayer(this),this},toggle:function(t){return this._map?this.close():(arguments.length?this._source=t:t=this._source,this._prepareOpen(),this.openOn(t._map)),this},onAdd:function(t){this._zoomAnimated=t._zoomAnimated,this._container||this._initLayout(),t._fadeAnimated&&C(this._container,0),clearTimeout(this._removeTimeout),this.getPane().appendChild(this._container),this.update(),t._fadeAnimated&&C(this._container,1),this.bringToFront(),this.options.interactive&&(M(this._container,"leaflet-interactive"),this.addInteractiveTarget(this._container))},onRemove:function(t){t._fadeAnimated?(C(this._container,0),this._removeTimeout=setTimeout(a(T,void 0,this._container),200)):T(this._container),this.options.interactive&&(z(this._container,"leaflet-interactive"),this.removeInteractiveTarget(this._container))},getLatLng:function(){return this._latlng},setLatLng:function(t){return this._latlng=w(t),this._map&&(this._updatePosition(),this._adjustPan()),this},getContent:function(){return this._content},setContent:function(t){return this._content=t,this.update(),this},getElement:function(){return this._container},update:function(){this._map&&(this._container.style.visibility="hidden",this._updateContent(),this._updateLayout(),this._updatePosition(),this._container.style.visibility="",this._adjustPan())},getEvents:function(){var t={zoom:this._updatePosition,viewreset:this._updatePosition};return this._zoomAnimated&&(t.zoomanim=this._animateZoom),t},isOpen:function(){return!!this._map&&this._map.hasLayer(this)},bringToFront:function(){return this._map&&fe(this._container),this},bringToBack:function(){return this._map&&ge(this._container),this},_prepareOpen:function(t){if(!(i=this._source)._map)return!1;if(i instanceof ci){var e,i=null,n=this._source._layers;for(e in n)if(n[e]._map){i=n[e];break}if(!i)return!1;this._source=i}if(!t)if(i.getCenter)t=i.getCenter();else if(i.getLatLng)t=i.getLatLng();else{if(!i.getBounds)throw new Error("Unable to get source layer LatLng.");t=i.getBounds().getCenter()}return this.setLatLng(t),this._map&&this.update(),!0},_updateContent:function(){if(this._content){var t=this._contentNode,e="function"==typeof this._content?this._content(this._source||this):this._content;if("string"==typeof e)t.innerHTML=e;else{for(;t.hasChildNodes();)t.removeChild(t.firstChild);t.appendChild(e)}this.fire("contentupdate")}},_updatePosition:function(){var t,e,i;this._map&&(e=this._map.latLngToLayerPoint(this._latlng),t=m(this.options.offset),i=this._getAnchor(),this._zoomAnimated?Z(this._container,e.add(i)):t=t.add(e).add(i),e=this._containerBottom=-t.y,i=this._containerLeft=-Math.round(this._containerWidth/2)+t.x,this._container.style.bottom=e+"px",this._container.style.left=i+"px")},_getAnchor:function(){return[0,0]}}),Bi=(A.include({_initOverlay:function(t,e,i,n){var o=e;return o instanceof t||(o=new t(n).setContent(e)),i&&o.setLatLng(i),o}}),o.include({_initOverlay:function(t,e,i,n){var o=i;return o instanceof t?(c(o,n),o._source=this):(o=e&&!n?e:new t(n,this)).setContent(i),o}}),Ai.extend({options:{pane:"popupPane",offset:[0,7],maxWidth:300,minWidth:50,maxHeight:null,autoPan:!0,autoPanPaddingTopLeft:null,autoPanPaddingBottomRight:null,autoPanPadding:[5,5],keepInView:!1,closeButton:!0,autoClose:!0,closeOnEscapeKey:!0,className:""},openOn:function(t){return!(t=arguments.length?t:this._source._map).hasLayer(this)&&t._popup&&t._popup.options.autoClose&&t.removeLayer(t._popup),t._popup=this,Ai.prototype.openOn.call(this,t)},onAdd:function(t){Ai.prototype.onAdd.call(this,t),t.fire("popupopen",{popup:this}),this._source&&(this._source.fire("popupopen",{popup:this},!0),this._source instanceof fi||this._source.on("preclick",Ae))},onRemove:function(t){Ai.prototype.onRemove.call(this,t),t.fire("popupclose",{popup:this}),this._source&&(this._source.fire("popupclose",{popup:this},!0),this._source instanceof fi||this._source.off("preclick",Ae))},getEvents:function(){var t=Ai.prototype.getEvents.call(this);return(void 0!==this.options.closeOnClick?this.options.closeOnClick:this._map.options.closePopupOnClick)&&(t.preclick=this.close),this.options.keepInView&&(t.moveend=this._adjustPan),t},_initLayout:function(){var t="leaflet-popup",e=this._container=P("div",t+" "+(this.options.className||"")+" leaflet-zoom-animated"),i=this._wrapper=P("div",t+"-content-wrapper",e);this._contentNode=P("div",t+"-content",i),Ie(e),Be(this._contentNode),S(e,"contextmenu",Ae),this._tipContainer=P("div",t+"-tip-container",e),this._tip=P("div",t+"-tip",this._tipContainer),this.options.closeButton&&((i=this._closeButton=P("a",t+"-close-button",e)).setAttribute("role","button"),i.setAttribute("aria-label","Close popup"),i.href="#close",i.innerHTML='<span aria-hidden="true">&#215;</span>',S(i,"click",function(t){O(t),this.close()},this))},_updateLayout:function(){var t=this._contentNode,e=t.style,i=(e.width="",e.whiteSpace="nowrap",t.offsetWidth),i=Math.min(i,this.options.maxWidth),i=(i=Math.max(i,this.options.minWidth),e.width=i+1+"px",e.whiteSpace="",e.height="",t.offsetHeight),n=this.options.maxHeight,o="leaflet-popup-scrolled";(n&&n<i?(e.height=n+"px",M):z)(t,o),this._containerWidth=this._container.offsetWidth},_animateZoom:function(t){var t=this._map._latLngToNewLayerPoint(this._latlng,t.zoom,t.center),e=this._getAnchor();Z(this._container,t.add(e))},_adjustPan:function(){var t,e,i,n,o,s,r,a;this.options.autoPan&&(this._map._panAnim&&this._map._panAnim.stop(),this._autopanning?this._autopanning=!1:(t=this._map,e=parseInt(pe(this._container,"marginBottom"),10)||0,e=this._container.offsetHeight+e,a=this._containerWidth,(i=new p(this._containerLeft,-e-this._containerBottom))._add(Pe(this._container)),i=t.layerPointToContainerPoint(i),o=m(this.options.autoPanPadding),n=m(this.options.autoPanPaddingTopLeft||o),o=m(this.options.autoPanPaddingBottomRight||o),s=t.getSize(),r=0,i.x+a+o.x>s.x&&(r=i.x+a-s.x+o.x),i.x-r-n.x<(a=0)&&(r=i.x-n.x),i.y+e+o.y>s.y&&(a=i.y+e-s.y+o.y),i.y-a-n.y<0&&(a=i.y-n.y),(r||a)&&(this.options.keepInView&&(this._autopanning=!0),t.fire("autopanstart").panBy([r,a]))))},_getAnchor:function(){return m(this._source&&this._source._getPopupAnchor?this._source._getPopupAnchor():[0,0])}})),Ii=(A.mergeOptions({closePopupOnClick:!0}),A.include({openPopup:function(t,e,i){return this._initOverlay(Bi,t,e,i).openOn(this),this},closePopup:function(t){return(t=arguments.length?t:this._popup)&&t.close(),this}}),o.include({bindPopup:function(t,e){return this._popup=this._initOverlay(Bi,this._popup,t,e),this._popupHandlersAdded||(this.on({click:this._openPopup,keypress:this._onKeyPress,remove:this.closePopup,move:this._movePopup}),this._popupHandlersAdded=!0),this},unbindPopup:function(){return this._popup&&(this.off({click:this._openPopup,keypress:this._onKeyPress,remove:this.closePopup,move:this._movePopup}),this._popupHandlersAdded=!1,this._popup=null),this},openPopup:function(t){return this._popup&&(this instanceof ci||(this._popup._source=this),this._popup._prepareOpen(t||this._latlng)&&this._popup.openOn(this._map)),this},closePopup:function(){return this._popup&&this._popup.close(),this},togglePopup:function(){return this._popup&&this._popup.toggle(this),this},isPopupOpen:function(){return!!this._popup&&this._popup.isOpen()},setPopupContent:function(t){return this._popup&&this._popup.setContent(t),this},getPopup:function(){return this._popup},_openPopup:function(t){var e;this._popup&&this._map&&(Re(t),e=t.layer||t.target,this._popup._source!==e||e instanceof fi?(this._popup._source=e,this.openPopup(t.latlng)):this._map.hasLayer(this._popup)?this.closePopup():this.openPopup(t.latlng))},_movePopup:function(t){this._popup.setLatLng(t.latlng)},_onKeyPress:function(t){13===t.originalEvent.keyCode&&this._openPopup(t)}}),Ai.extend({options:{pane:"tooltipPane",offset:[0,0],direction:"auto",permanent:!1,sticky:!1,opacity:.9},onAdd:function(t){Ai.prototype.onAdd.call(this,t),this.setOpacity(this.options.opacity),t.fire("tooltipopen",{tooltip:this}),this._source&&(this.addEventParent(this._source),this._source.fire("tooltipopen",{tooltip:this},!0))},onRemove:function(t){Ai.prototype.onRemove.call(this,t),t.fire("tooltipclose",{tooltip:this}),this._source&&(this.removeEventParent(this._source),this._source.fire("tooltipclose",{tooltip:this},!0))},getEvents:function(){var t=Ai.prototype.getEvents.call(this);return this.options.permanent||(t.preclick=this.close),t},_initLayout:function(){var t="leaflet-tooltip "+(this.options.className||"")+" leaflet-zoom-"+(this._zoomAnimated?"animated":"hide");this._contentNode=this._container=P("div",t),this._container.setAttribute("role","tooltip"),this._container.setAttribute("id","leaflet-tooltip-"+h(this))},_updateLayout:function(){},_adjustPan:function(){},_setPosition:function(t){var e,i=this._map,n=this._container,o=i.latLngToContainerPoint(i.getCenter()),i=i.layerPointToContainerPoint(t),s=this.options.direction,r=n.offsetWidth,a=n.offsetHeight,h=m(this.options.offset),l=this._getAnchor(),i="top"===s?(e=r/2,a):"bottom"===s?(e=r/2,0):(e="center"===s?r/2:"right"===s?0:"left"===s?r:i.x<o.x?(s="right",0):(s="left",r+2*(h.x+l.x)),a/2);t=t.subtract(m(e,i,!0)).add(h).add(l),z(n,"leaflet-tooltip-right"),z(n,"leaflet-tooltip-left"),z(n,"leaflet-tooltip-top"),z(n,"leaflet-tooltip-bottom"),M(n,"leaflet-tooltip-"+s),Z(n,t)},_updatePosition:function(){var t=this._map.latLngToLayerPoint(this._latlng);this._setPosition(t)},setOpacity:function(t){this.options.opacity=t,this._container&&C(this._container,t)},_animateZoom:function(t){t=this._map._latLngToNewLayerPoint(this._latlng,t.zoom,t.center);this._setPosition(t)},_getAnchor:function(){return m(this._source&&this._source._getTooltipAnchor&&!this.options.sticky?this._source._getTooltipAnchor():[0,0])}})),Ri=(A.include({openTooltip:function(t,e,i){return this._initOverlay(Ii,t,e,i).openOn(this),this},closeTooltip:function(t){return t.close(),this}}),o.include({bindTooltip:function(t,e){return this._tooltip&&this.isTooltipOpen()&&this.unbindTooltip(),this._tooltip=this._initOverlay(Ii,this._tooltip,t,e),this._initTooltipInteractions(),this._tooltip.options.permanent&&this._map&&this._map.hasLayer(this)&&this.openTooltip(),this},unbindTooltip:function(){return this._tooltip&&(this._initTooltipInteractions(!0),this.closeTooltip(),this._tooltip=null),this},_initTooltipInteractions:function(t){var e,i;!t&&this._tooltipHandlersAdded||(e=t?"off":"on",i={remove:this.closeTooltip,move:this._moveTooltip},this._tooltip.options.permanent?i.add=this._openTooltip:(i.mouseover=this._openTooltip,i.mouseout=this.closeTooltip,i.click=this._openTooltip,this._map?this._addFocusListeners():i.add=this._addFocusListeners),this._tooltip.options.sticky&&(i.mousemove=this._moveTooltip),this[e](i),this._tooltipHandlersAdded=!t)},openTooltip:function(t){return this._tooltip&&(this instanceof ci||(this._tooltip._source=this),this._tooltip._prepareOpen(t)&&(this._tooltip.openOn(this._map),this.getElement?this._setAriaDescribedByOnLayer(this):this.eachLayer&&this.eachLayer(this._setAriaDescribedByOnLayer,this))),this},closeTooltip:function(){if(this._tooltip)return this._tooltip.close()},toggleTooltip:function(){return this._tooltip&&this._tooltip.toggle(this),this},isTooltipOpen:function(){return this._tooltip.isOpen()},setTooltipContent:function(t){return this._tooltip&&this._tooltip.setContent(t),this},getTooltip:function(){return this._tooltip},_addFocusListeners:function(){this.getElement?this._addFocusListenersOnLayer(this):this.eachLayer&&this.eachLayer(this._addFocusListenersOnLayer,this)},_addFocusListenersOnLayer:function(t){var e="function"==typeof t.getElement&&t.getElement();e&&(S(e,"focus",function(){this._tooltip._source=t,this.openTooltip()},this),S(e,"blur",this.closeTooltip,this))},_setAriaDescribedByOnLayer:function(t){t="function"==typeof t.getElement&&t.getElement();t&&t.setAttribute("aria-describedby",this._tooltip._container.id)},_openTooltip:function(t){var e;this._tooltip&&this._map&&(this._map.dragging&&this._map.dragging.moving()&&!this._openOnceFlag?(this._openOnceFlag=!0,(e=this)._map.once("moveend",function(){e._openOnceFlag=!1,e._openTooltip(t)})):(this._tooltip._source=t.layer||t.target,this.openTooltip(this._tooltip.options.sticky?t.latlng:void 0)))},_moveTooltip:function(t){var e=t.latlng;this._tooltip.options.sticky&&t.originalEvent&&(t=this._map.mouseEventToContainerPoint(t.originalEvent),t=this._map.containerPointToLayerPoint(t),e=this._map.layerPointToLatLng(t)),this._tooltip.setLatLng(e)}}),di.extend({options:{iconSize:[12,12],html:!1,bgPos:null,className:"leaflet-div-icon"},createIcon:function(t){var t=t&&"DIV"===t.tagName?t:document.createElement("div"),e=this.options;return e.html instanceof Element?(me(t),t.appendChild(e.html)):t.innerHTML=!1!==e.html?e.html:"",e.bgPos&&(e=m(e.bgPos),t.style.backgroundPosition=-e.x+"px "+-e.y+"px"),this._setIconStyles(t,"icon"),t},createShadow:function(){return null}}));di.Default=_i;var Ni=o.extend({options:{tileSize:256,opacity:1,updateWhenIdle:b.mobile,updateWhenZooming:!0,updateInterval:200,zIndex:1,bounds:null,minZoom:0,maxZoom:void 0,maxNativeZoom:void 0,minNativeZoom:void 0,noWrap:!1,pane:"tilePane",className:"",keepBuffer:2},initialize:function(t){c(this,t)},onAdd:function(){this._initContainer(),this._levels={},this._tiles={},this._resetView()},beforeAdd:function(t){t._addZoomLimit(this)},onRemove:function(t){this._removeAllTiles(),T(this._container),t._removeZoomLimit(this),this._container=null,this._tileZoom=void 0},bringToFront:function(){return this._map&&(fe(this._container),this._setAutoZIndex(Math.max)),this},bringToBack:function(){return this._map&&(ge(this._container),this._setAutoZIndex(Math.min)),this},getContainer:function(){return this._container},setOpacity:function(t){return this.options.opacity=t,this._updateOpacity(),this},setZIndex:function(t){return this.options.zIndex=t,this._updateZIndex(),this},isLoading:function(){return this._loading},redraw:function(){var t;return this._map&&(this._removeAllTiles(),(t=this._clampZoom(this._map.getZoom()))!==this._tileZoom&&(this._tileZoom=t,this._updateLevels()),this._update()),this},getEvents:function(){var t={viewprereset:this._invalidateAll,viewreset:this._resetView,zoom:this._resetView,moveend:this._onMoveEnd};return this.options.updateWhenIdle||(this._onMove||(this._onMove=j(this._onMoveEnd,this.options.updateInterval,this)),t.move=this._onMove),this._zoomAnimated&&(t.zoomanim=this._animateZoom),t},createTile:function(){return document.createElement("div")},getTileSize:function(){var t=this.options.tileSize;return t instanceof p?t:new p(t,t)},_updateZIndex:function(){this._container&&void 0!==this.options.zIndex&&null!==this.options.zIndex&&(this._container.style.zIndex=this.options.zIndex)},_setAutoZIndex:function(t){for(var e,i=this.getPane().children,n=-t(-1/0,1/0),o=0,s=i.length;o<s;o++)e=i[o].style.zIndex,i[o]!==this._container&&e&&(n=t(n,+e));isFinite(n)&&(this.options.zIndex=n+t(-1,1),this._updateZIndex())},_updateOpacity:function(){if(this._map&&!b.ielt9){C(this._container,this.options.opacity);var t,e=+new Date,i=!1,n=!1;for(t in this._tiles){var o,s=this._tiles[t];s.current&&s.loaded&&(o=Math.min(1,(e-s.loaded)/200),C(s.el,o),o<1?i=!0:(s.active?n=!0:this._onOpaqueTile(s),s.active=!0))}n&&!this._noPrune&&this._pruneTiles(),i&&(r(this._fadeFrame),this._fadeFrame=x(this._updateOpacity,this))}},_onOpaqueTile:u,_initContainer:function(){this._container||(this._container=P("div","leaflet-layer "+(this.options.className||"")),this._updateZIndex(),this.options.opacity<1&&this._updateOpacity(),this.getPane().appendChild(this._container))},_updateLevels:function(){var t=this._tileZoom,e=this.options.maxZoom;if(void 0!==t){for(var i in this._levels)i=Number(i),this._levels[i].el.children.length||i===t?(this._levels[i].el.style.zIndex=e-Math.abs(t-i),this._onUpdateLevel(i)):(T(this._levels[i].el),this._removeTilesAtZoom(i),this._onRemoveLevel(i),delete this._levels[i]);var n=this._levels[t],o=this._map;return n||((n=this._levels[t]={}).el=P("div","leaflet-tile-container leaflet-zoom-animated",this._container),n.el.style.zIndex=e,n.origin=o.project(o.unproject(o.getPixelOrigin()),t).round(),n.zoom=t,this._setZoomTransform(n,o.getCenter(),o.getZoom()),u(n.el.offsetWidth),this._onCreateLevel(n)),this._level=n}},_onUpdateLevel:u,_onRemoveLevel:u,_onCreateLevel:u,_pruneTiles:function(){if(this._map){var t,e,i,n=this._map.getZoom();if(n>this.options.maxZoom||n<this.options.minZoom)this._removeAllTiles();else{for(t in this._tiles)(i=this._tiles[t]).retain=i.current;for(t in this._tiles)(i=this._tiles[t]).current&&!i.active&&(e=i.coords,this._retainParent(e.x,e.y,e.z,e.z-5)||this._retainChildren(e.x,e.y,e.z,e.z+2));for(t in this._tiles)this._tiles[t].retain||this._removeTile(t)}}},_removeTilesAtZoom:function(t){for(var e in this._tiles)this._tiles[e].coords.z===t&&this._removeTile(e)},_removeAllTiles:function(){for(var t in this._tiles)this._removeTile(t)},_invalidateAll:function(){for(var t in this._levels)T(this._levels[t].el),this._onRemoveLevel(Number(t)),delete this._levels[t];this._removeAllTiles(),this._tileZoom=void 0},_retainParent:function(t,e,i,n){var t=Math.floor(t/2),e=Math.floor(e/2),i=i-1,o=new p(+t,+e),o=(o.z=i,this._tileCoordsToKey(o)),o=this._tiles[o];return o&&o.active?o.retain=!0:(o&&o.loaded&&(o.retain=!0),n<i&&this._retainParent(t,e,i,n))},_retainChildren:function(t,e,i,n){for(var o=2*t;o<2*t+2;o++)for(var s=2*e;s<2*e+2;s++){var r=new p(o,s),r=(r.z=i+1,this._tileCoordsToKey(r)),r=this._tiles[r];r&&r.active?r.retain=!0:(r&&r.loaded&&(r.retain=!0),i+1<n&&this._retainChildren(o,s,i+1,n))}},_resetView:function(t){t=t&&(t.pinch||t.flyTo);this._setView(this._map.getCenter(),this._map.getZoom(),t,t)},_animateZoom:function(t){this._setView(t.center,t.zoom,!0,t.noUpdate)},_clampZoom:function(t){var e=this.options;return void 0!==e.minNativeZoom&&t<e.minNativeZoom?e.minNativeZoom:void 0!==e.maxNativeZoom&&e.maxNativeZoom<t?e.maxNativeZoom:t},_setView:function(t,e,i,n){var o=Math.round(e),o=void 0!==this.options.maxZoom&&o>this.options.maxZoom||void 0!==this.options.minZoom&&o<this.options.minZoom?void 0:this._clampZoom(o),s=this.options.updateWhenZooming&&o!==this._tileZoom;n&&!s||(this._tileZoom=o,this._abortLoading&&this._abortLoading(),this._updateLevels(),this._resetGrid(),void 0!==o&&this._update(t),i||this._pruneTiles(),this._noPrune=!!i),this._setZoomTransforms(t,e)},_setZoomTransforms:function(t,e){for(var i in this._levels)this._setZoomTransform(this._levels[i],t,e)},_setZoomTransform:function(t,e,i){var n=this._map.getZoomScale(i,t.zoom),e=t.origin.multiplyBy(n).subtract(this._map._getNewPixelOrigin(e,i)).round();b.any3d?be(t.el,e,n):Z(t.el,e)},_resetGrid:function(){var t=this._map,e=t.options.crs,i=this._tileSize=this.getTileSize(),n=this._tileZoom,o=this._map.getPixelWorldBounds(this._tileZoom);o&&(this._globalTileRange=this._pxBoundsToTileRange(o)),this._wrapX=e.wrapLng&&!this.options.noWrap&&[Math.floor(t.project([0,e.wrapLng[0]],n).x/i.x),Math.ceil(t.project([0,e.wrapLng[1]],n).x/i.y)],this._wrapY=e.wrapLat&&!this.options.noWrap&&[Math.floor(t.project([e.wrapLat[0],0],n).y/i.x),Math.ceil(t.project([e.wrapLat[1],0],n).y/i.y)]},_onMoveEnd:function(){this._map&&!this._map._animatingZoom&&this._update()},_getTiledPixelBounds:function(t){var e=this._map,i=e._animatingZoom?Math.max(e._animateToZoom,e.getZoom()):e.getZoom(),i=e.getZoomScale(i,this._tileZoom),t=e.project(t,this._tileZoom).floor(),e=e.getSize().divideBy(2*i);return new f(t.subtract(e),t.add(e))},_update:function(t){var e=this._map;if(e){var i=this._clampZoom(e.getZoom());if(void 0===t&&(t=e.getCenter()),void 0!==this._tileZoom){var n,e=this._getTiledPixelBounds(t),o=this._pxBoundsToTileRange(e),s=o.getCenter(),r=[],e=this.options.keepBuffer,a=new f(o.getBottomLeft().subtract([e,-e]),o.getTopRight().add([e,-e]));if(!(isFinite(o.min.x)&&isFinite(o.min.y)&&isFinite(o.max.x)&&isFinite(o.max.y)))throw new Error("Attempted to load an infinite number of tiles");for(n in this._tiles){var h=this._tiles[n].coords;h.z===this._tileZoom&&a.contains(new p(h.x,h.y))||(this._tiles[n].current=!1)}if(1<Math.abs(i-this._tileZoom))this._setView(t,i);else{for(var l=o.min.y;l<=o.max.y;l++)for(var u=o.min.x;u<=o.max.x;u++){var c,d=new p(u,l);d.z=this._tileZoom,this._isValidTile(d)&&((c=this._tiles[this._tileCoordsToKey(d)])?c.current=!0:r.push(d))}if(r.sort(function(t,e){return t.distanceTo(s)-e.distanceTo(s)}),0!==r.length){this._loading||(this._loading=!0,this.fire("loading"));for(var _=document.createDocumentFragment(),u=0;u<r.length;u++)this._addTile(r[u],_);this._level.el.appendChild(_)}}}}},_isValidTile:function(t){var e=this._map.options.crs;if(!e.infinite){var i=this._globalTileRange;if(!e.wrapLng&&(t.x<i.min.x||t.x>i.max.x)||!e.wrapLat&&(t.y<i.min.y||t.y>i.max.y))return!1}return!this.options.bounds||(e=this._tileCoordsToBounds(t),g(this.options.bounds).overlaps(e))},_keyToBounds:function(t){return this._tileCoordsToBounds(this._keyToTileCoords(t))},_tileCoordsToNwSe:function(t){var e=this._map,i=this.getTileSize(),n=t.scaleBy(i),i=n.add(i);return[e.unproject(n,t.z),e.unproject(i,t.z)]},_tileCoordsToBounds:function(t){t=this._tileCoordsToNwSe(t),t=new s(t[0],t[1]);return t=this.options.noWrap?t:this._map.wrapLatLngBounds(t)},_tileCoordsToKey:function(t){return t.x+":"+t.y+":"+t.z},_keyToTileCoords:function(t){var t=t.split(":"),e=new p(+t[0],+t[1]);return e.z=+t[2],e},_removeTile:function(t){var e=this._tiles[t];e&&(T(e.el),delete this._tiles[t],this.fire("tileunload",{tile:e.el,coords:this._keyToTileCoords(t)}))},_initTile:function(t){M(t,"leaflet-tile");var e=this.getTileSize();t.style.width=e.x+"px",t.style.height=e.y+"px",t.onselectstart=u,t.onmousemove=u,b.ielt9&&this.options.opacity<1&&C(t,this.options.opacity)},_addTile:function(t,e){var i=this._getTilePos(t),n=this._tileCoordsToKey(t),o=this.createTile(this._wrapCoords(t),a(this._tileReady,this,t));this._initTile(o),this.createTile.length<2&&x(a(this._tileReady,this,t,null,o)),Z(o,i),this._tiles[n]={el:o,coords:t,current:!0},e.appendChild(o),this.fire("tileloadstart",{tile:o,coords:t})},_tileReady:function(t,e,i){e&&this.fire("tileerror",{error:e,tile:i,coords:t});var n=this._tileCoordsToKey(t);(i=this._tiles[n])&&(i.loaded=+new Date,this._map._fadeAnimated?(C(i.el,0),r(this._fadeFrame),this._fadeFrame=x(this._updateOpacity,this)):(i.active=!0,this._pruneTiles()),e||(M(i.el,"leaflet-tile-loaded"),this.fire("tileload",{tile:i.el,coords:t})),this._noTilesToLoad()&&(this._loading=!1,this.fire("load"),b.ielt9||!this._map._fadeAnimated?x(this._pruneTiles,this):setTimeout(a(this._pruneTiles,this),250)))},_getTilePos:function(t){return t.scaleBy(this.getTileSize()).subtract(this._level.origin)},_wrapCoords:function(t){var e=new p(this._wrapX?H(t.x,this._wrapX):t.x,this._wrapY?H(t.y,this._wrapY):t.y);return e.z=t.z,e},_pxBoundsToTileRange:function(t){var e=this.getTileSize();return new f(t.min.unscaleBy(e).floor(),t.max.unscaleBy(e).ceil().subtract([1,1]))},_noTilesToLoad:function(){for(var t in this._tiles)if(!this._tiles[t].loaded)return!1;return!0}});var Di=Ni.extend({options:{minZoom:0,maxZoom:18,subdomains:"abc",errorTileUrl:"",zoomOffset:0,tms:!1,zoomReverse:!1,detectRetina:!1,crossOrigin:!1,referrerPolicy:!1},initialize:function(t,e){this._url=t,(e=c(this,e)).detectRetina&&b.retina&&0<e.maxZoom?(e.tileSize=Math.floor(e.tileSize/2),e.zoomReverse?(e.zoomOffset--,e.minZoom=Math.min(e.maxZoom,e.minZoom+1)):(e.zoomOffset++,e.maxZoom=Math.max(e.minZoom,e.maxZoom-1)),e.minZoom=Math.max(0,e.minZoom)):e.zoomReverse?e.minZoom=Math.min(e.maxZoom,e.minZoom):e.maxZoom=Math.max(e.minZoom,e.maxZoom),"string"==typeof e.subdomains&&(e.subdomains=e.subdomains.split("")),this.on("tileunload",this._onTileRemove)},setUrl:function(t,e){return this._url===t&&void 0===e&&(e=!0),this._url=t,e||this.redraw(),this},createTile:function(t,e){var i=document.createElement("img");return S(i,"load",a(this._tileOnLoad,this,e,i)),S(i,"error",a(this._tileOnError,this,e,i)),!this.options.crossOrigin&&""!==this.options.crossOrigin||(i.crossOrigin=!0===this.options.crossOrigin?"":this.options.crossOrigin),"string"==typeof this.options.referrerPolicy&&(i.referrerPolicy=this.options.referrerPolicy),i.alt="",i.src=this.getTileUrl(t),i},getTileUrl:function(t){var e={r:b.retina?"@2x":"",s:this._getSubdomain(t),x:t.x,y:t.y,z:this._getZoomForUrl()};return this._map&&!this._map.options.crs.infinite&&(t=this._globalTileRange.max.y-t.y,this.options.tms&&(e.y=t),e["-y"]=t),q(this._url,l(e,this.options))},_tileOnLoad:function(t,e){b.ielt9?setTimeout(a(t,this,null,e),0):t(null,e)},_tileOnError:function(t,e,i){var n=this.options.errorTileUrl;n&&e.getAttribute("src")!==n&&(e.src=n),t(i,e)},_onTileRemove:function(t){t.tile.onload=null},_getZoomForUrl:function(){var t=this._tileZoom,e=this.options.maxZoom;return(t=this.options.zoomReverse?e-t:t)+this.options.zoomOffset},_getSubdomain:function(t){t=Math.abs(t.x+t.y)%this.options.subdomains.length;return this.options.subdomains[t]},_abortLoading:function(){var t,e,i;for(t in this._tiles)this._tiles[t].coords.z!==this._tileZoom&&((i=this._tiles[t].el).onload=u,i.onerror=u,i.complete||(i.src=K,e=this._tiles[t].coords,T(i),delete this._tiles[t],this.fire("tileabort",{tile:i,coords:e})))},_removeTile:function(t){var e=this._tiles[t];if(e)return e.el.setAttribute("src",K),Ni.prototype._removeTile.call(this,t)},_tileReady:function(t,e,i){if(this._map&&(!i||i.getAttribute("src")!==K))return Ni.prototype._tileReady.call(this,t,e,i)}});function ji(t,e){return new Di(t,e)}var Hi=Di.extend({defaultWmsParams:{service:"WMS",request:"GetMap",layers:"",styles:"",format:"image/jpeg",transparent:!1,version:"1.1.1"},options:{crs:null,uppercase:!1},initialize:function(t,e){this._url=t;var i,n=l({},this.defaultWmsParams);for(i in e)i in this.options||(n[i]=e[i]);var t=(e=c(this,e)).detectRetina&&b.retina?2:1,o=this.getTileSize();n.width=o.x*t,n.height=o.y*t,this.wmsParams=n},onAdd:function(t){this._crs=this.options.crs||t.options.crs,this._wmsVersion=parseFloat(this.wmsParams.version);var e=1.3<=this._wmsVersion?"crs":"srs";this.wmsParams[e]=this._crs.code,Di.prototype.onAdd.call(this,t)},getTileUrl:function(t){var e=this._tileCoordsToNwSe(t),i=this._crs,i=_(i.project(e[0]),i.project(e[1])),e=i.min,i=i.max,e=(1.3<=this._wmsVersion&&this._crs===li?[e.y,e.x,i.y,i.x]:[e.x,e.y,i.x,i.y]).join(","),i=Di.prototype.getTileUrl.call(this,t);return i+U(this.wmsParams,i,this.options.uppercase)+(this.options.uppercase?"&BBOX=":"&bbox=")+e},setParams:function(t,e){return l(this.wmsParams,t),e||this.redraw(),this}});Di.WMS=Hi,ji.wms=function(t,e){return new Hi(t,e)};var Wi=o.extend({options:{padding:.1},initialize:function(t){c(this,t),h(this),this._layers=this._layers||{}},onAdd:function(){this._container||(this._initContainer(),M(this._container,"leaflet-zoom-animated")),this.getPane().appendChild(this._container),this._update(),this.on("update",this._updatePaths,this)},onRemove:function(){this.off("update",this._updatePaths,this),this._destroyContainer()},getEvents:function(){var t={viewreset:this._reset,zoom:this._onZoom,moveend:this._update,zoomend:this._onZoomEnd};return this._zoomAnimated&&(t.zoomanim=this._onAnimZoom),t},_onAnimZoom:function(t){this._updateTransform(t.center,t.zoom)},_onZoom:function(){this._updateTransform(this._map.getCenter(),this._map.getZoom())},_updateTransform:function(t,e){var i=this._map.getZoomScale(e,this._zoom),n=this._map.getSize().multiplyBy(.5+this.options.padding),o=this._map.project(this._center,e),n=n.multiplyBy(-i).add(o).subtract(this._map._getNewPixelOrigin(t,e));b.any3d?be(this._container,n,i):Z(this._container,n)},_reset:function(){for(var t in this._update(),this._updateTransform(this._center,this._zoom),this._layers)this._layers[t]._reset()},_onZoomEnd:function(){for(var t in this._layers)this._layers[t]._project()},_updatePaths:function(){for(var t in this._layers)this._layers[t]._update()},_update:function(){var t=this.options.padding,e=this._map.getSize(),i=this._map.containerPointToLayerPoint(e.multiplyBy(-t)).round();this._bounds=new f(i,i.add(e.multiplyBy(1+2*t)).round()),this._center=this._map.getCenter(),this._zoom=this._map.getZoom()}}),Fi=Wi.extend({options:{tolerance:0},getEvents:function(){var t=Wi.prototype.getEvents.call(this);return t.viewprereset=this._onViewPreReset,t},_onViewPreReset:function(){this._postponeUpdatePaths=!0},onAdd:function(){Wi.prototype.onAdd.call(this),this._draw()},_initContainer:function(){var t=this._container=document.createElement("canvas");S(t,"mousemove",this._onMouseMove,this),S(t,"click dblclick mousedown mouseup contextmenu",this._onClick,this),S(t,"mouseout",this._handleMouseOut,this),t._leaflet_disable_events=!0,this._ctx=t.getContext("2d")},_destroyContainer:function(){r(this._redrawRequest),delete this._ctx,T(this._container),k(this._container),delete this._container},_updatePaths:function(){if(!this._postponeUpdatePaths){for(var t in this._redrawBounds=null,this._layers)this._layers[t]._update();this._redraw()}},_update:function(){var t,e,i,n;this._map._animatingZoom&&this._bounds||(Wi.prototype._update.call(this),t=this._bounds,e=this._container,i=t.getSize(),n=b.retina?2:1,Z(e,t.min),e.width=n*i.x,e.height=n*i.y,e.style.width=i.x+"px",e.style.height=i.y+"px",b.retina&&this._ctx.scale(2,2),this._ctx.translate(-t.min.x,-t.min.y),this.fire("update"))},_reset:function(){Wi.prototype._reset.call(this),this._postponeUpdatePaths&&(this._postponeUpdatePaths=!1,this._updatePaths())},_initPath:function(t){this._updateDashArray(t);t=(this._layers[h(t)]=t)._order={layer:t,prev:this._drawLast,next:null};this._drawLast&&(this._drawLast.next=t),this._drawLast=t,this._drawFirst=this._drawFirst||this._drawLast},_addPath:function(t){this._requestRedraw(t)},_removePath:function(t){var e=t._order,i=e.next,e=e.prev;i?i.prev=e:this._drawLast=e,e?e.next=i:this._drawFirst=i,delete t._order,delete this._layers[h(t)],this._requestRedraw(t)},_updatePath:function(t){this._extendRedrawBounds(t),t._project(),t._update(),this._requestRedraw(t)},_updateStyle:function(t){this._updateDashArray(t),this._requestRedraw(t)},_updateDashArray:function(t){if("string"==typeof t.options.dashArray){for(var e,i=t.options.dashArray.split(/[, ]+/),n=[],o=0;o<i.length;o++){if(e=Number(i[o]),isNaN(e))return;n.push(e)}t.options._dashArray=n}else t.options._dashArray=t.options.dashArray},_requestRedraw:function(t){this._map&&(this._extendRedrawBounds(t),this._redrawRequest=this._redrawRequest||x(this._redraw,this))},_extendRedrawBounds:function(t){var e;t._pxBounds&&(e=(t.options.weight||0)+1,this._redrawBounds=this._redrawBounds||new f,this._redrawBounds.extend(t._pxBounds.min.subtract([e,e])),this._redrawBounds.extend(t._pxBounds.max.add([e,e])))},_redraw:function(){this._redrawRequest=null,this._redrawBounds&&(this._redrawBounds.min._floor(),this._redrawBounds.max._ceil()),this._clear(),this._draw(),this._redrawBounds=null},_clear:function(){var t,e=this._redrawBounds;e?(t=e.getSize(),this._ctx.clearRect(e.min.x,e.min.y,t.x,t.y)):(this._ctx.save(),this._ctx.setTransform(1,0,0,1,0,0),this._ctx.clearRect(0,0,this._container.width,this._container.height),this._ctx.restore())},_draw:function(){var t,e,i=this._redrawBounds;this._ctx.save(),i&&(e=i.getSize(),this._ctx.beginPath(),this._ctx.rect(i.min.x,i.min.y,e.x,e.y),this._ctx.clip()),this._drawing=!0;for(var n=this._drawFirst;n;n=n.next)t=n.layer,(!i||t._pxBounds&&t._pxBounds.intersects(i))&&t._updatePath();this._drawing=!1,this._ctx.restore()},_updatePoly:function(t,e){if(this._drawing){var i,n,o,s,r=t._parts,a=r.length,h=this._ctx;if(a){for(h.beginPath(),i=0;i<a;i++){for(n=0,o=r[i].length;n<o;n++)s=r[i][n],h[n?"lineTo":"moveTo"](s.x,s.y);e&&h.closePath()}this._fillStroke(h,t)}}},_updateCircle:function(t){var e,i,n,o;this._drawing&&!t._empty()&&(e=t._point,i=this._ctx,n=Math.max(Math.round(t._radius),1),1!=(o=(Math.max(Math.round(t._radiusY),1)||n)/n)&&(i.save(),i.scale(1,o)),i.beginPath(),i.arc(e.x,e.y/o,n,0,2*Math.PI,!1),1!=o&&i.restore(),this._fillStroke(i,t))},_fillStroke:function(t,e){var i=e.options;i.fill&&(t.globalAlpha=i.fillOpacity,t.fillStyle=i.fillColor||i.color,t.fill(i.fillRule||"evenodd")),i.stroke&&0!==i.weight&&(t.setLineDash&&t.setLineDash(e.options&&e.options._dashArray||[]),t.globalAlpha=i.opacity,t.lineWidth=i.weight,t.strokeStyle=i.color,t.lineCap=i.lineCap,t.lineJoin=i.lineJoin,t.stroke())},_onClick:function(t){for(var e,i,n=this._map.mouseEventToLayerPoint(t),o=this._drawFirst;o;o=o.next)(e=o.layer).options.interactive&&e._containsPoint(n)&&(("click"===t.type||"preclick"===t.type)&&this._map._draggableMoved(e)||(i=e));this._fireEvent(!!i&&[i],t)},_onMouseMove:function(t){var e;!this._map||this._map.dragging.moving()||this._map._animatingZoom||(e=this._map.mouseEventToLayerPoint(t),this._handleMouseHover(t,e))},_handleMouseOut:function(t){var e=this._hoveredLayer;e&&(z(this._container,"leaflet-interactive"),this._fireEvent([e],t,"mouseout"),this._hoveredLayer=null,this._mouseHoverThrottled=!1)},_handleMouseHover:function(t,e){if(!this._mouseHoverThrottled){for(var i,n,o=this._drawFirst;o;o=o.next)(i=o.layer).options.interactive&&i._containsPoint(e)&&(n=i);n!==this._hoveredLayer&&(this._handleMouseOut(t),n&&(M(this._container,"leaflet-interactive"),this._fireEvent([n],t,"mouseover"),this._hoveredLayer=n)),this._fireEvent(!!this._hoveredLayer&&[this._hoveredLayer],t),this._mouseHoverThrottled=!0,setTimeout(a(function(){this._mouseHoverThrottled=!1},this),32)}},_fireEvent:function(t,e,i){this._map._fireDOMEvent(e,i||e.type,t)},_bringToFront:function(t){var e,i,n=t._order;n&&(e=n.next,i=n.prev,e&&((e.prev=i)?i.next=e:e&&(this._drawFirst=e),n.prev=this._drawLast,(this._drawLast.next=n).next=null,this._drawLast=n,this._requestRedraw(t)))},_bringToBack:function(t){var e,i,n=t._order;n&&(e=n.next,(i=n.prev)&&((i.next=e)?e.prev=i:i&&(this._drawLast=i),n.prev=null,n.next=this._drawFirst,this._drawFirst.prev=n,this._drawFirst=n,this._requestRedraw(t)))}});function Ui(t){return b.canvas?new Fi(t):null}var Vi=function(){try{return document.namespaces.add("lvml","urn:schemas-microsoft-com:vml"),function(t){return document.createElement("<lvml:"+t+' class="lvml">')}}catch(t){}return function(t){return document.createElement("<"+t+' xmlns="urn:schemas-microsoft.com:vml" class="lvml">')}}(),zt={_initContainer:function(){this._container=P("div","leaflet-vml-container")},_update:function(){this._map._animatingZoom||(Wi.prototype._update.call(this),this.fire("update"))},_initPath:function(t){var e=t._container=Vi("shape");M(e,"leaflet-vml-shape "+(this.options.className||"")),e.coordsize="1 1",t._path=Vi("path"),e.appendChild(t._path),this._updateStyle(t),this._layers[h(t)]=t},_addPath:function(t){var e=t._container;this._container.appendChild(e),t.options.interactive&&t.addInteractiveTarget(e)},_removePath:function(t){var e=t._container;T(e),t.removeInteractiveTarget(e),delete this._layers[h(t)]},_updateStyle:function(t){var e=t._stroke,i=t._fill,n=t.options,o=t._container;o.stroked=!!n.stroke,o.filled=!!n.fill,n.stroke?(e=e||(t._stroke=Vi("stroke")),o.appendChild(e),e.weight=n.weight+"px",e.color=n.color,e.opacity=n.opacity,n.dashArray?e.dashStyle=d(n.dashArray)?n.dashArray.join(" "):n.dashArray.replace(/( *, *)/g," "):e.dashStyle="",e.endcap=n.lineCap.replace("butt","flat"),e.joinstyle=n.lineJoin):e&&(o.removeChild(e),t._stroke=null),n.fill?(i=i||(t._fill=Vi("fill")),o.appendChild(i),i.color=n.fillColor||n.color,i.opacity=n.fillOpacity):i&&(o.removeChild(i),t._fill=null)},_updateCircle:function(t){var e=t._point.round(),i=Math.round(t._radius),n=Math.round(t._radiusY||i);this._setPath(t,t._empty()?"M0 0":"AL "+e.x+","+e.y+" "+i+","+n+" 0,23592600")},_setPath:function(t,e){t._path.v=e},_bringToFront:function(t){fe(t._container)},_bringToBack:function(t){ge(t._container)}},qi=b.vml?Vi:ct,Gi=Wi.extend({_initContainer:function(){this._container=qi("svg"),this._container.setAttribute("pointer-events","none"),this._rootGroup=qi("g"),this._container.appendChild(this._rootGroup)},_destroyContainer:function(){T(this._container),k(this._container),delete this._container,delete this._rootGroup,delete this._svgSize},_update:function(){var t,e,i;this._map._animatingZoom&&this._bounds||(Wi.prototype._update.call(this),e=(t=this._bounds).getSize(),i=this._container,this._svgSize&&this._svgSize.equals(e)||(this._svgSize=e,i.setAttribute("width",e.x),i.setAttribute("height",e.y)),Z(i,t.min),i.setAttribute("viewBox",[t.min.x,t.min.y,e.x,e.y].join(" ")),this.fire("update"))},_initPath:function(t){var e=t._path=qi("path");t.options.className&&M(e,t.options.className),t.options.interactive&&M(e,"leaflet-interactive"),this._updateStyle(t),this._layers[h(t)]=t},_addPath:function(t){this._rootGroup||this._initContainer(),this._rootGroup.appendChild(t._path),t.addInteractiveTarget(t._path)},_removePath:function(t){T(t._path),t.removeInteractiveTarget(t._path),delete this._layers[h(t)]},_updatePath:function(t){t._project(),t._update()},_updateStyle:function(t){var e=t._path,t=t.options;e&&(t.stroke?(e.setAttribute("stroke",t.color),e.setAttribute("stroke-opacity",t.opacity),e.setAttribute("stroke-width",t.weight),e.setAttribute("stroke-linecap",t.lineCap),e.setAttribute("stroke-linejoin",t.lineJoin),t.dashArray?e.setAttribute("stroke-dasharray",t.dashArray):e.removeAttribute("stroke-dasharray"),t.dashOffset?e.setAttribute("stroke-dashoffset",t.dashOffset):e.removeAttribute("stroke-dashoffset")):e.setAttribute("stroke","none"),t.fill?(e.setAttribute("fill",t.fillColor||t.color),e.setAttribute("fill-opacity",t.fillOpacity),e.setAttribute("fill-rule",t.fillRule||"evenodd")):e.setAttribute("fill","none"))},_updatePoly:function(t,e){this._setPath(t,dt(t._parts,e))},_updateCircle:function(t){var e=t._point,i=Math.max(Math.round(t._radius),1),n="a"+i+","+(Math.max(Math.round(t._radiusY),1)||i)+" 0 1,0 ",e=t._empty()?"M0 0":"M"+(e.x-i)+","+e.y+n+2*i+",0 "+n+2*-i+",0 ";this._setPath(t,e)},_setPath:function(t,e){t._path.setAttribute("d",e)},_bringToFront:function(t){fe(t._path)},_bringToBack:function(t){ge(t._path)}});function Ki(t){return b.svg||b.vml?new Gi(t):null}b.vml&&Gi.include(zt),A.include({getRenderer:function(t){t=(t=t.options.renderer||this._getPaneRenderer(t.options.pane)||this.options.renderer||this._renderer)||(this._renderer=this._createRenderer());return this.hasLayer(t)||this.addLayer(t),t},_getPaneRenderer:function(t){var e;return"overlayPane"!==t&&void 0!==t&&(void 0===(e=this._paneRenderers[t])&&(e=this._createRenderer({pane:t}),this._paneRenderers[t]=e),e)},_createRenderer:function(t){return this.options.preferCanvas&&Ui(t)||Ki(t)}});var Yi=xi.extend({initialize:function(t,e){xi.prototype.initialize.call(this,this._boundsToLatLngs(t),e)},setBounds:function(t){return this.setLatLngs(this._boundsToLatLngs(t))},_boundsToLatLngs:function(t){return[(t=g(t)).getSouthWest(),t.getNorthWest(),t.getNorthEast(),t.getSouthEast()]}});Gi.create=qi,Gi.pointsToPath=dt,wi.geometryToLayer=bi,wi.coordsToLatLng=Li,wi.coordsToLatLngs=Ti,wi.latLngToCoords=Mi,wi.latLngsToCoords=zi,wi.getFeature=Ci,wi.asFeature=Zi,A.mergeOptions({boxZoom:!0});var _t=n.extend({initialize:function(t){this._map=t,this._container=t._container,this._pane=t._panes.overlayPane,this._resetStateTimeout=0,t.on("unload",this._destroy,this)},addHooks:function(){S(this._container,"mousedown",this._onMouseDown,this)},removeHooks:function(){k(this._container,"mousedown",this._onMouseDown,this)},moved:function(){return this._moved},_destroy:function(){T(this._pane),delete this._pane},_resetState:function(){this._resetStateTimeout=0,this._moved=!1},_clearDeferredResetState:function(){0!==this._resetStateTimeout&&(clearTimeout(this._resetStateTimeout),this._resetStateTimeout=0)},_onMouseDown:function(t){if(!t.shiftKey||1!==t.which&&1!==t.button)return!1;this._clearDeferredResetState(),this._resetState(),re(),Le(),this._startPoint=this._map.mouseEventToContainerPoint(t),S(document,{contextmenu:Re,mousemove:this._onMouseMove,mouseup:this._onMouseUp,keydown:this._onKeyDown},this)},_onMouseMove:function(t){this._moved||(this._moved=!0,this._box=P("div","leaflet-zoom-box",this._container),M(this._container,"leaflet-crosshair"),this._map.fire("boxzoomstart")),this._point=this._map.mouseEventToContainerPoint(t);var t=new f(this._point,this._startPoint),e=t.getSize();Z(this._box,t.min),this._box.style.width=e.x+"px",this._box.style.height=e.y+"px"},_finish:function(){this._moved&&(T(this._box),z(this._container,"leaflet-crosshair")),ae(),Te(),k(document,{contextmenu:Re,mousemove:this._onMouseMove,mouseup:this._onMouseUp,keydown:this._onKeyDown},this)},_onMouseUp:function(t){1!==t.which&&1!==t.button||(this._finish(),this._moved&&(this._clearDeferredResetState(),this._resetStateTimeout=setTimeout(a(this._resetState,this),0),t=new s(this._map.containerPointToLatLng(this._startPoint),this._map.containerPointToLatLng(this._point)),this._map.fitBounds(t).fire("boxzoomend",{boxZoomBounds:t})))},_onKeyDown:function(t){27===t.keyCode&&(this._finish(),this._clearDeferredResetState(),this._resetState())}}),Ct=(A.addInitHook("addHandler","boxZoom",_t),A.mergeOptions({doubleClickZoom:!0}),n.extend({addHooks:function(){this._map.on("dblclick",this._onDoubleClick,this)},removeHooks:function(){this._map.off("dblclick",this._onDoubleClick,this)},_onDoubleClick:function(t){var e=this._map,i=e.getZoom(),n=e.options.zoomDelta,i=t.originalEvent.shiftKey?i-n:i+n;"center"===e.options.doubleClickZoom?e.setZoom(i):e.setZoomAround(t.containerPoint,i)}})),Zt=(A.addInitHook("addHandler","doubleClickZoom",Ct),A.mergeOptions({dragging:!0,inertia:!0,inertiaDeceleration:3400,inertiaMaxSpeed:1/0,easeLinearity:.2,worldCopyJump:!1,maxBoundsViscosity:0}),n.extend({addHooks:function(){var t;this._draggable||(t=this._map,this._draggable=new Xe(t._mapPane,t._container),this._draggable.on({dragstart:this._onDragStart,drag:this._onDrag,dragend:this._onDragEnd},this),this._draggable.on("predrag",this._onPreDragLimit,this),t.options.worldCopyJump&&(this._draggable.on("predrag",this._onPreDragWrap,this),t.on("zoomend",this._onZoomEnd,this),t.whenReady(this._onZoomEnd,this))),M(this._map._container,"leaflet-grab leaflet-touch-drag"),this._draggable.enable(),this._positions=[],this._times=[]},removeHooks:function(){z(this._map._container,"leaflet-grab"),z(this._map._container,"leaflet-touch-drag"),this._draggable.disable()},moved:function(){return this._draggable&&this._draggable._moved},moving:function(){return this._draggable&&this._draggable._moving},_onDragStart:function(){var t,e=this._map;e._stop(),this._map.options.maxBounds&&this._map.options.maxBoundsViscosity?(t=g(this._map.options.maxBounds),this._offsetLimit=_(this._map.latLngToContainerPoint(t.getNorthWest()).multiplyBy(-1),this._map.latLngToContainerPoint(t.getSouthEast()).multiplyBy(-1).add(this._map.getSize())),this._viscosity=Math.min(1,Math.max(0,this._map.options.maxBoundsViscosity))):this._offsetLimit=null,e.fire("movestart").fire("dragstart"),e.options.inertia&&(this._positions=[],this._times=[])},_onDrag:function(t){var e,i;this._map.options.inertia&&(e=this._lastTime=+new Date,i=this._lastPos=this._draggable._absPos||this._draggable._newPos,this._positions.push(i),this._times.push(e),this._prunePositions(e)),this._map.fire("move",t).fire("drag",t)},_prunePositions:function(t){for(;1<this._positions.length&&50<t-this._times[0];)this._positions.shift(),this._times.shift()},_onZoomEnd:function(){var t=this._map.getSize().divideBy(2),e=this._map.latLngToLayerPoint([0,0]);this._initialWorldOffset=e.subtract(t).x,this._worldWidth=this._map.getPixelWorldBounds().getSize().x},_viscousLimit:function(t,e){return t-(t-e)*this._viscosity},_onPreDragLimit:function(){var t,e;this._viscosity&&this._offsetLimit&&(t=this._draggable._newPos.subtract(this._draggable._startPos),e=this._offsetLimit,t.x<e.min.x&&(t.x=this._viscousLimit(t.x,e.min.x)),t.y<e.min.y&&(t.y=this._viscousLimit(t.y,e.min.y)),t.x>e.max.x&&(t.x=this._viscousLimit(t.x,e.max.x)),t.y>e.max.y&&(t.y=this._viscousLimit(t.y,e.max.y)),this._draggable._newPos=this._draggable._startPos.add(t))},_onPreDragWrap:function(){var t=this._worldWidth,e=Math.round(t/2),i=this._initialWorldOffset,n=this._draggable._newPos.x,o=(n-e+i)%t+e-i,n=(n+e+i)%t-e-i,t=Math.abs(o+i)<Math.abs(n+i)?o:n;this._draggable._absPos=this._draggable._newPos.clone(),this._draggable._newPos.x=t},_onDragEnd:function(t){var e,i,n,o,s=this._map,r=s.options,a=!r.inertia||t.noInertia||this._times.length<2;s.fire("dragend",t),!a&&(this._prunePositions(+new Date),t=this._lastPos.subtract(this._positions[0]),a=(this._lastTime-this._times[0])/1e3,e=r.easeLinearity,a=(t=t.multiplyBy(e/a)).distanceTo([0,0]),i=Math.min(r.inertiaMaxSpeed,a),t=t.multiplyBy(i/a),n=i/(r.inertiaDeceleration*e),(o=t.multiplyBy(-n/2).round()).x||o.y)?(o=s._limitOffset(o,s.options.maxBounds),x(function(){s.panBy(o,{duration:n,easeLinearity:e,noMoveStart:!0,animate:!0})})):s.fire("moveend")}})),St=(A.addInitHook("addHandler","dragging",Zt),A.mergeOptions({keyboard:!0,keyboardPanDelta:80}),n.extend({keyCodes:{left:[37],right:[39],down:[40],up:[38],zoomIn:[187,107,61,171],zoomOut:[189,109,54,173]},initialize:function(t){this._map=t,this._setPanDelta(t.options.keyboardPanDelta),this._setZoomDelta(t.options.zoomDelta)},addHooks:function(){var t=this._map._container;t.tabIndex<=0&&(t.tabIndex="0"),S(t,{focus:this._onFocus,blur:this._onBlur,mousedown:this._onMouseDown},this),this._map.on({focus:this._addHooks,blur:this._removeHooks},this)},removeHooks:function(){this._removeHooks(),k(this._map._container,{focus:this._onFocus,blur:this._onBlur,mousedown:this._onMouseDown},this),this._map.off({focus:this._addHooks,blur:this._removeHooks},this)},_onMouseDown:function(){var t,e,i;this._focused||(i=document.body,t=document.documentElement,e=i.scrollTop||t.scrollTop,i=i.scrollLeft||t.scrollLeft,this._map._container.focus(),window.scrollTo(i,e))},_onFocus:function(){this._focused=!0,this._map.fire("focus")},_onBlur:function(){this._focused=!1,this._map.fire("blur")},_setPanDelta:function(t){for(var e=this._panKeys={},i=this.keyCodes,n=0,o=i.left.length;n<o;n++)e[i.left[n]]=[-1*t,0];for(n=0,o=i.right.length;n<o;n++)e[i.right[n]]=[t,0];for(n=0,o=i.down.length;n<o;n++)e[i.down[n]]=[0,t];for(n=0,o=i.up.length;n<o;n++)e[i.up[n]]=[0,-1*t]},_setZoomDelta:function(t){for(var e=this._zoomKeys={},i=this.keyCodes,n=0,o=i.zoomIn.length;n<o;n++)e[i.zoomIn[n]]=t;for(n=0,o=i.zoomOut.length;n<o;n++)e[i.zoomOut[n]]=-t},_addHooks:function(){S(document,"keydown",this._onKeyDown,this)},_removeHooks:function(){k(document,"keydown",this._onKeyDown,this)},_onKeyDown:function(t){if(!(t.altKey||t.ctrlKey||t.metaKey)){var e,i,n=t.keyCode,o=this._map;if(n in this._panKeys)o._panAnim&&o._panAnim._inProgress||(i=this._panKeys[n],t.shiftKey&&(i=m(i).multiplyBy(3)),o.options.maxBounds&&(i=o._limitOffset(m(i),o.options.maxBounds)),o.options.worldCopyJump?(e=o.wrapLatLng(o.unproject(o.project(o.getCenter()).add(i))),o.panTo(e)):o.panBy(i));else if(n in this._zoomKeys)o.setZoom(o.getZoom()+(t.shiftKey?3:1)*this._zoomKeys[n]);else{if(27!==n||!o._popup||!o._popup.options.closeOnEscapeKey)return;o.closePopup()}Re(t)}}})),Et=(A.addInitHook("addHandler","keyboard",St),A.mergeOptions({scrollWheelZoom:!0,wheelDebounceTime:40,wheelPxPerZoomLevel:60}),n.extend({addHooks:function(){S(this._map._container,"wheel",this._onWheelScroll,this),this._delta=0},removeHooks:function(){k(this._map._container,"wheel",this._onWheelScroll,this)},_onWheelScroll:function(t){var e=He(t),i=this._map.options.wheelDebounceTime,e=(this._delta+=e,this._lastMousePos=this._map.mouseEventToContainerPoint(t),this._startTime||(this._startTime=+new Date),Math.max(i-(+new Date-this._startTime),0));clearTimeout(this._timer),this._timer=setTimeout(a(this._performZoom,this),e),Re(t)},_performZoom:function(){var t=this._map,e=t.getZoom(),i=this._map.options.zoomSnap||0,n=(t._stop(),this._delta/(4*this._map.options.wheelPxPerZoomLevel)),n=4*Math.log(2/(1+Math.exp(-Math.abs(n))))/Math.LN2,i=i?Math.ceil(n/i)*i:n,n=t._limitZoom(e+(0<this._delta?i:-i))-e;this._delta=0,this._startTime=null,n&&("center"===t.options.scrollWheelZoom?t.setZoom(e+n):t.setZoomAround(this._lastMousePos,e+n))}})),kt=(A.addInitHook("addHandler","scrollWheelZoom",Et),A.mergeOptions({tapHold:b.touchNative&&b.safari&&b.mobile,tapTolerance:15}),n.extend({addHooks:function(){S(this._map._container,"touchstart",this._onDown,this)},removeHooks:function(){k(this._map._container,"touchstart",this._onDown,this)},_onDown:function(t){var e;clearTimeout(this._holdTimeout),1===t.touches.length&&(e=t.touches[0],this._startPos=this._newPos=new p(e.clientX,e.clientY),this._holdTimeout=setTimeout(a(function(){this._cancel(),this._isTapValid()&&(S(document,"touchend",O),S(document,"touchend touchcancel",this._cancelClickPrevent),this._simulateEvent("contextmenu",e))},this),600),S(document,"touchend touchcancel contextmenu",this._cancel,this),S(document,"touchmove",this._onMove,this))},_cancelClickPrevent:function t(){k(document,"touchend",O),k(document,"touchend touchcancel",t)},_cancel:function(){clearTimeout(this._holdTimeout),k(document,"touchend touchcancel contextmenu",this._cancel,this),k(document,"touchmove",this._onMove,this)},_onMove:function(t){t=t.touches[0];this._newPos=new p(t.clientX,t.clientY)},_isTapValid:function(){return this._newPos.distanceTo(this._startPos)<=this._map.options.tapTolerance},_simulateEvent:function(t,e){t=new MouseEvent(t,{bubbles:!0,cancelable:!0,view:window,screenX:e.screenX,screenY:e.screenY,clientX:e.clientX,clientY:e.clientY});t._simulated=!0,e.target.dispatchEvent(t)}})),Ot=(A.addInitHook("addHandler","tapHold",kt),A.mergeOptions({touchZoom:b.touch,bounceAtZoomLimits:!0}),n.extend({addHooks:function(){M(this._map._container,"leaflet-touch-zoom"),S(this._map._container,"touchstart",this._onTouchStart,this)},removeHooks:function(){z(this._map._container,"leaflet-touch-zoom"),k(this._map._container,"touchstart",this._onTouchStart,this)},_onTouchStart:function(t){var e,i,n=this._map;!t.touches||2!==t.touches.length||n._animatingZoom||this._zooming||(e=n.mouseEventToContainerPoint(t.touches[0]),i=n.mouseEventToContainerPoint(t.touches[1]),this._centerPoint=n.getSize()._divideBy(2),this._startLatLng=n.containerPointToLatLng(this._centerPoint),"center"!==n.options.touchZoom&&(this._pinchStartLatLng=n.containerPointToLatLng(e.add(i)._divideBy(2))),this._startDist=e.distanceTo(i),this._startZoom=n.getZoom(),this._moved=!1,this._zooming=!0,n._stop(),S(document,"touchmove",this._onTouchMove,this),S(document,"touchend touchcancel",this._onTouchEnd,this),O(t))},_onTouchMove:function(t){if(t.touches&&2===t.touches.length&&this._zooming){var e=this._map,i=e.mouseEventToContainerPoint(t.touches[0]),n=e.mouseEventToContainerPoint(t.touches[1]),o=i.distanceTo(n)/this._startDist;if(this._zoom=e.getScaleZoom(o,this._startZoom),!e.options.bounceAtZoomLimits&&(this._zoom<e.getMinZoom()&&o<1||this._zoom>e.getMaxZoom()&&1<o)&&(this._zoom=e._limitZoom(this._zoom)),"center"===e.options.touchZoom){if(this._center=this._startLatLng,1==o)return}else{i=i._add(n)._divideBy(2)._subtract(this._centerPoint);if(1==o&&0===i.x&&0===i.y)return;this._center=e.unproject(e.project(this._pinchStartLatLng,this._zoom).subtract(i),this._zoom)}this._moved||(e._moveStart(!0,!1),this._moved=!0),r(this._animRequest);n=a(e._move,e,this._center,this._zoom,{pinch:!0,round:!1},void 0);this._animRequest=x(n,this,!0),O(t)}},_onTouchEnd:function(){this._moved&&this._zooming?(this._zooming=!1,r(this._animRequest),k(document,"touchmove",this._onTouchMove,this),k(document,"touchend touchcancel",this._onTouchEnd,this),this._map.options.zoomAnimation?this._map._animateZoom(this._center,this._map._limitZoom(this._zoom),!0,this._map.options.zoomSnap):this._map._resetView(this._center,this._map._limitZoom(this._zoom))):this._zooming=!1}})),Xi=(A.addInitHook("addHandler","touchZoom",Ot),A.BoxZoom=_t,A.DoubleClickZoom=Ct,A.Drag=Zt,A.Keyboard=St,A.ScrollWheelZoom=Et,A.TapHold=kt,A.TouchZoom=Ot,t.Bounds=f,t.Browser=b,t.CRS=ot,t.Canvas=Fi,t.Circle=vi,t.CircleMarker=gi,t.Class=et,t.Control=B,t.DivIcon=Ri,t.DivOverlay=Ai,t.DomEvent=mt,t.DomUtil=pt,t.Draggable=Xe,t.Evented=it,t.FeatureGroup=ci,t.GeoJSON=wi,t.GridLayer=Ni,t.Handler=n,t.Icon=di,t.ImageOverlay=Ei,t.LatLng=v,t.LatLngBounds=s,t.Layer=o,t.LayerGroup=ui,t.LineUtil=vt,t.Map=A,t.Marker=mi,t.Mixin=ft,t.Path=fi,t.Point=p,t.PolyUtil=gt,t.Polygon=xi,t.Polyline=yi,t.Popup=Bi,t.PosAnimation=Fe,t.Projection=wt,t.Rectangle=Yi,t.Renderer=Wi,t.SVG=Gi,t.SVGOverlay=Oi,t.TileLayer=Di,t.Tooltip=Ii,t.Transformation=at,t.Util=tt,t.VideoOverlay=ki,t.bind=a,t.bounds=_,t.canvas=Ui,t.circle=function(t,e,i){return new vi(t,e,i)},t.circleMarker=function(t,e){return new gi(t,e)},t.control=Ue,t.divIcon=function(t){return new Ri(t)},t.extend=l,t.featureGroup=function(t,e){return new ci(t,e)},t.geoJSON=Si,t.geoJson=Mt,t.gridLayer=function(t){return new Ni(t)},t.icon=function(t){return new di(t)},t.imageOverlay=function(t,e,i){return new Ei(t,e,i)},t.latLng=w,t.latLngBounds=g,t.layerGroup=function(t,e){return new ui(t,e)},t.map=function(t,e){return new A(t,e)},t.marker=function(t,e){return new mi(t,e)},t.point=m,t.polygon=function(t,e){return new xi(t,e)},t.polyline=function(t,e){return new yi(t,e)},t.popup=function(t,e){return new Bi(t,e)},t.rectangle=function(t,e){return new Yi(t,e)},t.setOptions=c,t.stamp=h,t.svg=Ki,t.svgOverlay=function(t,e,i){return new Oi(t,e,i)},t.tileLayer=ji,t.tooltip=function(t,e){return new Ii(t,e)},t.transformation=ht,t.version="1.9.4",t.videoOverlay=function(t,e,i){return new ki(t,e,i)},window.L);t.noConflict=function(){return window.L=Xi,this},window.L=t});
//# sourceMappingURL=leaflet.js.map`;
var LEAFLET_CSS = `/* required styles */

.leaflet-pane,
.leaflet-tile,
.leaflet-marker-icon,
.leaflet-marker-shadow,
.leaflet-tile-container,
.leaflet-pane > svg,
.leaflet-pane > canvas,
.leaflet-zoom-box,
.leaflet-image-layer,
.leaflet-layer {
	position: absolute;
	left: 0;
	top: 0;
	}
.leaflet-container {
	overflow: hidden;
	}
.leaflet-tile,
.leaflet-marker-icon,
.leaflet-marker-shadow {
	-webkit-user-select: none;
	   -moz-user-select: none;
	        user-select: none;
	  -webkit-user-drag: none;
	}
/* Prevents IE11 from highlighting tiles in blue */
.leaflet-tile::selection {
	background: transparent;
}
/* Safari renders non-retina tile on retina better with this, but Chrome is worse */
.leaflet-safari .leaflet-tile {
	image-rendering: -webkit-optimize-contrast;
	}
/* hack that prevents hw layers "stretching" when loading new tiles */
.leaflet-safari .leaflet-tile-container {
	width: 1600px;
	height: 1600px;
	-webkit-transform-origin: 0 0;
	}
.leaflet-marker-icon,
.leaflet-marker-shadow {
	display: block;
	}
/* .leaflet-container svg: reset svg max-width decleration shipped in Joomla! (joomla.org) 3.x */
/* .leaflet-container img: map is broken in FF if you have max-width: 100% on tiles */
.leaflet-container .leaflet-overlay-pane svg {
	max-width: none !important;
	max-height: none !important;
	}
.leaflet-container .leaflet-marker-pane img,
.leaflet-container .leaflet-shadow-pane img,
.leaflet-container .leaflet-tile-pane img,
.leaflet-container img.leaflet-image-layer,
.leaflet-container .leaflet-tile {
	max-width: none !important;
	max-height: none !important;
	width: auto;
	padding: 0;
	}

.leaflet-container img.leaflet-tile {
	/* See: https://bugs.chromium.org/p/chromium/issues/detail?id=600120 */
	mix-blend-mode: plus-lighter;
}

.leaflet-container.leaflet-touch-zoom {
	-ms-touch-action: pan-x pan-y;
	touch-action: pan-x pan-y;
	}
.leaflet-container.leaflet-touch-drag {
	-ms-touch-action: pinch-zoom;
	/* Fallback for FF which doesn't support pinch-zoom */
	touch-action: none;
	touch-action: pinch-zoom;
}
.leaflet-container.leaflet-touch-drag.leaflet-touch-zoom {
	-ms-touch-action: none;
	touch-action: none;
}
.leaflet-container {
	-webkit-tap-highlight-color: transparent;
}
.leaflet-container a {
	-webkit-tap-highlight-color: rgba(51, 181, 229, 0.4);
}
.leaflet-tile {
	filter: inherit;
	visibility: hidden;
	}
.leaflet-tile-loaded {
	visibility: inherit;
	}
.leaflet-zoom-box {
	width: 0;
	height: 0;
	-moz-box-sizing: border-box;
	     box-sizing: border-box;
	z-index: 800;
	}
/* workaround for https://bugzilla.mozilla.org/show_bug.cgi?id=888319 */
.leaflet-overlay-pane svg {
	-moz-user-select: none;
	}

.leaflet-pane         { z-index: 400; }

.leaflet-tile-pane    { z-index: 200; }
.leaflet-overlay-pane { z-index: 400; }
.leaflet-shadow-pane  { z-index: 500; }
.leaflet-marker-pane  { z-index: 600; }
.leaflet-tooltip-pane   { z-index: 650; }
.leaflet-popup-pane   { z-index: 700; }

.leaflet-map-pane canvas { z-index: 100; }
.leaflet-map-pane svg    { z-index: 200; }

.leaflet-vml-shape {
	width: 1px;
	height: 1px;
	}
.lvml {
	behavior: url(#default#VML);
	display: inline-block;
	position: absolute;
	}


/* control positioning */

.leaflet-control {
	position: relative;
	z-index: 800;
	pointer-events: visiblePainted; /* IE 9-10 doesn't have auto */
	pointer-events: auto;
	}
.leaflet-top,
.leaflet-bottom {
	position: absolute;
	z-index: 1000;
	pointer-events: none;
	}
.leaflet-top {
	top: 0;
	}
.leaflet-right {
	right: 0;
	}
.leaflet-bottom {
	bottom: 0;
	}
.leaflet-left {
	left: 0;
	}
.leaflet-control {
	float: left;
	clear: both;
	}
.leaflet-right .leaflet-control {
	float: right;
	}
.leaflet-top .leaflet-control {
	margin-top: 10px;
	}
.leaflet-bottom .leaflet-control {
	margin-bottom: 10px;
	}
.leaflet-left .leaflet-control {
	margin-left: 10px;
	}
.leaflet-right .leaflet-control {
	margin-right: 10px;
	}


/* zoom and fade animations */

.leaflet-fade-anim .leaflet-popup {
	opacity: 0;
	-webkit-transition: opacity 0.2s linear;
	   -moz-transition: opacity 0.2s linear;
	        transition: opacity 0.2s linear;
	}
.leaflet-fade-anim .leaflet-map-pane .leaflet-popup {
	opacity: 1;
	}
.leaflet-zoom-animated {
	-webkit-transform-origin: 0 0;
	    -ms-transform-origin: 0 0;
	        transform-origin: 0 0;
	}
svg.leaflet-zoom-animated {
	will-change: transform;
}

.leaflet-zoom-anim .leaflet-zoom-animated {
	-webkit-transition: -webkit-transform 0.25s cubic-bezier(0,0,0.25,1);
	   -moz-transition:    -moz-transform 0.25s cubic-bezier(0,0,0.25,1);
	        transition:         transform 0.25s cubic-bezier(0,0,0.25,1);
	}
.leaflet-zoom-anim .leaflet-tile,
.leaflet-pan-anim .leaflet-tile {
	-webkit-transition: none;
	   -moz-transition: none;
	        transition: none;
	}

.leaflet-zoom-anim .leaflet-zoom-hide {
	visibility: hidden;
	}


/* cursors */

.leaflet-interactive {
	cursor: pointer;
	}
.leaflet-grab {
	cursor: -webkit-grab;
	cursor:    -moz-grab;
	cursor:         grab;
	}
.leaflet-crosshair,
.leaflet-crosshair .leaflet-interactive {
	cursor: crosshair;
	}
.leaflet-popup-pane,
.leaflet-control {
	cursor: auto;
	}
.leaflet-dragging .leaflet-grab,
.leaflet-dragging .leaflet-grab .leaflet-interactive,
.leaflet-dragging .leaflet-marker-draggable {
	cursor: move;
	cursor: -webkit-grabbing;
	cursor:    -moz-grabbing;
	cursor:         grabbing;
	}

/* marker & overlays interactivity */
.leaflet-marker-icon,
.leaflet-marker-shadow,
.leaflet-image-layer,
.leaflet-pane > svg path,
.leaflet-tile-container {
	pointer-events: none;
	}

.leaflet-marker-icon.leaflet-interactive,
.leaflet-image-layer.leaflet-interactive,
.leaflet-pane > svg path.leaflet-interactive,
svg.leaflet-image-layer.leaflet-interactive path {
	pointer-events: visiblePainted; /* IE 9-10 doesn't have auto */
	pointer-events: auto;
	}

/* visual tweaks */

.leaflet-container {
	background: #ddd;
	outline-offset: 1px;
	}
.leaflet-container a {
	color: #0078A8;
	}
.leaflet-zoom-box {
	border: 2px dotted #38f;
	background: rgba(255,255,255,0.5);
	}


/* general typography */
.leaflet-container {
	font-family: "Helvetica Neue", Arial, Helvetica, sans-serif;
	font-size: 12px;
	font-size: 0.75rem;
	line-height: 1.5;
	}


/* general toolbar styles */

.leaflet-bar {
	box-shadow: 0 1px 5px rgba(0,0,0,0.65);
	border-radius: 4px;
	}
.leaflet-bar a {
	background-color: #fff;
	border-bottom: 1px solid #ccc;
	width: 26px;
	height: 26px;
	line-height: 26px;
	display: block;
	text-align: center;
	text-decoration: none;
	color: black;
	}
.leaflet-bar a,
.leaflet-control-layers-toggle {
	background-position: 50% 50%;
	background-repeat: no-repeat;
	display: block;
	}
.leaflet-bar a:hover,
.leaflet-bar a:focus {
	background-color: #f4f4f4;
	}
.leaflet-bar a:first-child {
	border-top-left-radius: 4px;
	border-top-right-radius: 4px;
	}
.leaflet-bar a:last-child {
	border-bottom-left-radius: 4px;
	border-bottom-right-radius: 4px;
	border-bottom: none;
	}
.leaflet-bar a.leaflet-disabled {
	cursor: default;
	background-color: #f4f4f4;
	color: #bbb;
	}

.leaflet-touch .leaflet-bar a {
	width: 30px;
	height: 30px;
	line-height: 30px;
	}
.leaflet-touch .leaflet-bar a:first-child {
	border-top-left-radius: 2px;
	border-top-right-radius: 2px;
	}
.leaflet-touch .leaflet-bar a:last-child {
	border-bottom-left-radius: 2px;
	border-bottom-right-radius: 2px;
	}

/* zoom control */

.leaflet-control-zoom-in,
.leaflet-control-zoom-out {
	font: bold 18px 'Lucida Console', Monaco, monospace;
	text-indent: 1px;
	}

.leaflet-touch .leaflet-control-zoom-in, .leaflet-touch .leaflet-control-zoom-out  {
	font-size: 22px;
	}


/* layers control */

.leaflet-control-layers {
	box-shadow: 0 1px 5px rgba(0,0,0,0.4);
	background: #fff;
	border-radius: 5px;
	}
.leaflet-control-layers-toggle {
	background-image: url(images/layers.png);
	width: 36px;
	height: 36px;
	}
.leaflet-retina .leaflet-control-layers-toggle {
	background-image: url(images/layers-2x.png);
	background-size: 26px 26px;
	}
.leaflet-touch .leaflet-control-layers-toggle {
	width: 44px;
	height: 44px;
	}
.leaflet-control-layers .leaflet-control-layers-list,
.leaflet-control-layers-expanded .leaflet-control-layers-toggle {
	display: none;
	}
.leaflet-control-layers-expanded .leaflet-control-layers-list {
	display: block;
	position: relative;
	}
.leaflet-control-layers-expanded {
	padding: 6px 10px 6px 6px;
	color: #333;
	background: #fff;
	}
.leaflet-control-layers-scrollbar {
	overflow-y: scroll;
	overflow-x: hidden;
	padding-right: 5px;
	}
.leaflet-control-layers-selector {
	margin-top: 2px;
	position: relative;
	top: 1px;
	}
.leaflet-control-layers label {
	display: block;
	font-size: 13px;
	font-size: 1.08333em;
	}
.leaflet-control-layers-separator {
	height: 0;
	border-top: 1px solid #ddd;
	margin: 5px -10px 5px -6px;
	}

/* Default icon URLs */
.leaflet-default-icon-path { /* used only in path-guessing heuristic, see L.Icon.Default */
	background-image: url(images/marker-icon.png);
	}


/* attribution and scale controls */

.leaflet-container .leaflet-control-attribution {
	background: #fff;
	background: rgba(255, 255, 255, 0.8);
	margin: 0;
	}
.leaflet-control-attribution,
.leaflet-control-scale-line {
	padding: 0 5px;
	color: #333;
	line-height: 1.4;
	}
.leaflet-control-attribution a {
	text-decoration: none;
	}
.leaflet-control-attribution a:hover,
.leaflet-control-attribution a:focus {
	text-decoration: underline;
	}
.leaflet-attribution-flag {
	display: inline !important;
	vertical-align: baseline !important;
	width: 1em;
	height: 0.6669em;
	}
.leaflet-left .leaflet-control-scale {
	margin-left: 5px;
	}
.leaflet-bottom .leaflet-control-scale {
	margin-bottom: 5px;
	}
.leaflet-control-scale-line {
	border: 2px solid #777;
	border-top: none;
	line-height: 1.1;
	padding: 2px 5px 1px;
	white-space: nowrap;
	-moz-box-sizing: border-box;
	     box-sizing: border-box;
	background: rgba(255, 255, 255, 0.8);
	text-shadow: 1px 1px #fff;
	}
.leaflet-control-scale-line:not(:first-child) {
	border-top: 2px solid #777;
	border-bottom: none;
	margin-top: -2px;
	}
.leaflet-control-scale-line:not(:first-child):not(:last-child) {
	border-bottom: 2px solid #777;
	}

.leaflet-touch .leaflet-control-attribution,
.leaflet-touch .leaflet-control-layers,
.leaflet-touch .leaflet-bar {
	box-shadow: none;
	}
.leaflet-touch .leaflet-control-layers,
.leaflet-touch .leaflet-bar {
	border: 2px solid rgba(0,0,0,0.2);
	background-clip: padding-box;
	}


/* popup */

.leaflet-popup {
	position: absolute;
	text-align: center;
	margin-bottom: 20px;
	}
.leaflet-popup-content-wrapper {
	padding: 1px;
	text-align: left;
	border-radius: 12px;
	}
.leaflet-popup-content {
	margin: 13px 24px 13px 20px;
	line-height: 1.3;
	font-size: 13px;
	font-size: 1.08333em;
	min-height: 1px;
	}
.leaflet-popup-content p {
	margin: 17px 0;
	margin: 1.3em 0;
	}
.leaflet-popup-tip-container {
	width: 40px;
	height: 20px;
	position: absolute;
	left: 50%;
	margin-top: -1px;
	margin-left: -20px;
	overflow: hidden;
	pointer-events: none;
	}
.leaflet-popup-tip {
	width: 17px;
	height: 17px;
	padding: 1px;

	margin: -10px auto 0;
	pointer-events: auto;

	-webkit-transform: rotate(45deg);
	   -moz-transform: rotate(45deg);
	    -ms-transform: rotate(45deg);
	        transform: rotate(45deg);
	}
.leaflet-popup-content-wrapper,
.leaflet-popup-tip {
	background: white;
	color: #333;
	box-shadow: 0 3px 14px rgba(0,0,0,0.4);
	}
.leaflet-container a.leaflet-popup-close-button {
	position: absolute;
	top: 0;
	right: 0;
	border: none;
	text-align: center;
	width: 24px;
	height: 24px;
	font: 16px/24px Tahoma, Verdana, sans-serif;
	color: #757575;
	text-decoration: none;
	background: transparent;
	}
.leaflet-container a.leaflet-popup-close-button:hover,
.leaflet-container a.leaflet-popup-close-button:focus {
	color: #585858;
	}
.leaflet-popup-scrolled {
	overflow: auto;
	}

.leaflet-oldie .leaflet-popup-content-wrapper {
	-ms-zoom: 1;
	}
.leaflet-oldie .leaflet-popup-tip {
	width: 24px;
	margin: 0 auto;

	-ms-filter: "progid:DXImageTransform.Microsoft.Matrix(M11=0.70710678, M12=0.70710678, M21=-0.70710678, M22=0.70710678)";
	filter: progid:DXImageTransform.Microsoft.Matrix(M11=0.70710678, M12=0.70710678, M21=-0.70710678, M22=0.70710678);
	}

.leaflet-oldie .leaflet-control-zoom,
.leaflet-oldie .leaflet-control-layers,
.leaflet-oldie .leaflet-popup-content-wrapper,
.leaflet-oldie .leaflet-popup-tip {
	border: 1px solid #999;
	}


/* div icon */

.leaflet-div-icon {
	background: #fff;
	border: 1px solid #666;
	}


/* Tooltip */
/* Base styles for the element that has a tooltip */
.leaflet-tooltip {
	position: absolute;
	padding: 6px;
	background-color: #fff;
	border: 1px solid #fff;
	border-radius: 3px;
	color: #222;
	white-space: nowrap;
	-webkit-user-select: none;
	-moz-user-select: none;
	-ms-user-select: none;
	user-select: none;
	pointer-events: none;
	box-shadow: 0 1px 3px rgba(0,0,0,0.4);
	}
.leaflet-tooltip.leaflet-interactive {
	cursor: pointer;
	pointer-events: auto;
	}
.leaflet-tooltip-top:before,
.leaflet-tooltip-bottom:before,
.leaflet-tooltip-left:before,
.leaflet-tooltip-right:before {
	position: absolute;
	pointer-events: none;
	border: 6px solid transparent;
	background: transparent;
	content: "";
	}

/* Directions */

.leaflet-tooltip-bottom {
	margin-top: 6px;
}
.leaflet-tooltip-top {
	margin-top: -6px;
}
.leaflet-tooltip-bottom:before,
.leaflet-tooltip-top:before {
	left: 50%;
	margin-left: -6px;
	}
.leaflet-tooltip-top:before {
	bottom: 0;
	margin-bottom: -12px;
	border-top-color: #fff;
	}
.leaflet-tooltip-bottom:before {
	top: 0;
	margin-top: -12px;
	margin-left: -6px;
	border-bottom-color: #fff;
	}
.leaflet-tooltip-left {
	margin-left: -6px;
}
.leaflet-tooltip-right {
	margin-left: 6px;
}
.leaflet-tooltip-left:before,
.leaflet-tooltip-right:before {
	top: 50%;
	margin-top: -6px;
	}
.leaflet-tooltip-left:before {
	right: 0;
	margin-right: -12px;
	border-left-color: #fff;
	}
.leaflet-tooltip-right:before {
	left: 0;
	margin-left: -12px;
	border-right-color: #fff;
	}

/* Printing */

@media print {
	/* Prevent printers from removing background-images of controls. */
	.leaflet-control {
		-webkit-print-color-adjust: exact;
		print-color-adjust: exact;
		}
	}
`;

// src/shared/geovariants.js
var STREET_TYPES = {
  cres: "Crescent",
  crescent: "Crescent",
  rd: "Road",
  ave: "Avenue",
  av: "Avenue",
  dr: "Drive",
  st: "Street",
  blvd: "Boulevard",
  pl: "Place",
  ct: "Court",
  cir: "Circle",
  pkwy: "Parkway",
  hwy: "Highway",
  ln: "Lane",
  terr: "Terrace",
  ter: "Terrace",
  trl: "Trail",
  sq: "Square",
  bay: "Bay",
  way: "Way",
  row: "Row"
};
var DIRS = { n: "North", s: "South", e: "East", w: "West" };
var AREA_HINTS = { ek: "East Kildonan", wk: "West Kildonan", sj: "St. James", sb: "St. Boniface", sv: "St. Vital", nk: "North Kildonan", fw: "Fort Garry", fg: "Fort Garry", tx: "Transcona" };
function geoVariants(address) {
  const raw = String(address || "").replace(/\s+/g, " ").trim();
  const hintM = raw.match(/\(([^)]*)\)/);
  const hintRaw = hintM ? hintM[1].trim() : "";
  const hint = AREA_HINTS[hintRaw.toLowerCase()] || hintRaw;
  let a = raw.replace(/\([^)]*\)/g, " ").replace(/\s+/g, " ").trim();
  a = a.replace(/^#\s*/, "");
  a = a.replace(/^[A-Za-z]\s+(?=\d)/, "");
  a = a.replace(/^\d+[A-Za-z]?\s*-\s*(?=\d)/, "");
  a = a.replace(/(\d+)\s*\/\s*\d+/, "$1");
  const stripNoise = (t) => t.replace(/[.,]/g, "").trim();
  let tokens = a.split(" ").map(stripNoise).filter(Boolean);
  let dir = "";
  if (tokens.length > 2 && DIRS[tokens[tokens.length - 1].toLowerCase()]) dir = DIRS[tokens.pop().toLowerCase()];
  const last = tokens.length > 2 ? tokens[tokens.length - 1].toLowerCase() : "";
  const expanded = tokens.slice();
  if (STREET_TYPES[last]) expanded[expanded.length - 1] = STREET_TYPES[last];
  const street = expanded.join(" ") + (dir ? " " + dir : "");
  const noDir = expanded.join(" ");
  const place = /manitoba|\bmb\b/i.test(street) ? ", Canada" : /winnipeg/i.test(street) ? ", Manitoba, Canada" : ", Winnipeg, Manitoba, Canada";
  const out = [street + place];
  if (hint) out.push(noDir + ", " + hint + ", Winnipeg, Manitoba, Canada");
  if (dir) out.push(noDir + place);
  const wide = /manitoba|\bmb\b/i.test(street) ? street : street + ", Manitoba, Canada";
  const list = [...new Set(out)].slice(0, 3).map((q) => ({ q, wide: false }));
  if (!list.some((v) => v.q === wide)) list.push({ q: wide, wide: true });
  return list;
}

// src/geo/geocode.js
async function geocodeAddress(address) {
  const variants = geoVariants(address);
  let why = "No match in OpenStreetMap";
  for (let k = 0; k < variants.length; k++) {
    if (k > 0) await sleep(1100);
    try {
      const u = "https://nominatim.openstreetmap.org/search?format=jsonv2&limit=1&countrycodes=ca&addressdetails=1&viewbox=-102.2,53.5,-94.5,48.9&q=" + encodeURIComponent(variants[k].q);
      const r = await fetch(u, { headers: {
        "User-Agent": "wrs-portal/1.0 (Estate Signs HD realtor portal; wrs-portal.digitalcontempra.workers.dev)",
        "Accept-Language": "en"
      } });
      if (!r.ok) return { retry: true };
      const j = await r.json();
      if (!Array.isArray(j) || !j.length) continue;
      const dn = String(j[0].display_name || "").split(",").slice(0, 2).join(",").slice(0, 80);
      if (variants[k].wide && !(j[0].address && j[0].address.house_number)) {
        why = "Only a street match outside Winnipeg: " + dn;
        continue;
      }
      if (Number(j[0].place_rank) < 26) {
        why = "Match too vague: " + dn;
        continue;
      }
      const lat = parseFloat(j[0].lat), lng = parseFloat(j[0].lon);
      if (isFinite(lat) && isFinite(lng)) return { lat, lng };
    } catch (e) {
      return { retry: true };
    }
  }
  return { none: true, why };
}

// src/shared/cache.js
var SHEET_KEY = "sheet_v2";
function sheetHdr(mainRows) {
  return (mainRows[0] || []).map((h) => (h || "").toString().trim().toLowerCase());
}
function rowObj(hdr, row) {
  const o = {};
  hdr.forEach((h, i) => {
    o[h] = (row[i] || "").toString().trim();
  });
  return o;
}
var agentPrefix = (row, ai) => String(ai < 0 ? "" : row[ai] || "").trim().toLowerCase().replace(/[\t\n\r]/g, " ");
function buildSheetText(mainRows, userRows) {
  const hdr = sheetHdr(mainRows), ai = hdr.indexOf("agent");
  const lines = [JSON.stringify({ ts: Math.floor(Date.now() / 1e3), hdr, userRows })];
  for (let i = 1; i < mainRows.length; i++) lines.push(agentPrefix(mainRows[i], ai) + "	" + JSON.stringify(mainRows[i]));
  return lines.join("\n");
}
async function getSheetCache(kv) {
  try {
    const raw = await kv.get(SHEET_KEY);
    if (!raw) return null;
    const nl = raw.indexOf("\n");
    const meta = JSON.parse(nl === -1 ? raw : raw.slice(0, nl));
    if (Date.now() / 1e3 - meta.ts > CACHE_TTL) return null;
    return { hdr: meta.hdr, userRows: meta.userRows, body: nl === -1 ? "" : raw.slice(nl + 1) };
  } catch (e) {
    return null;
  }
}
function selectRows(sheet, keys) {
  const ks = keys.filter((k) => k && !/[\t\n\r]/.test(k));
  if (!ks.length) return [];
  if (sheet.mainRows) {
    const ai = sheet.hdr.indexOf("agent");
    return sheet.mainRows.slice(1).filter((r) => {
      const a = agentPrefix(r, ai);
      return ks.some((k) => a.includes(k));
    }).map((r) => rowObj(sheet.hdr, r));
  }
  const body = sheet.body, found = /* @__PURE__ */ new Map();
  for (const k of ks) {
    let pos = body.indexOf(k);
    while (pos !== -1) {
      const ls = body.lastIndexOf("\n", pos) + 1, tab = body.indexOf("	", ls);
      let le = body.indexOf("\n", pos);
      if (le === -1) le = body.length;
      if (tab !== -1 && pos < tab && !found.has(ls)) found.set(ls, [tab, le]);
      pos = body.indexOf(k, le + 1);
      if (le >= body.length) break;
    }
  }
  return [...found.keys()].sort((a, b) => a - b).map((ls) => {
    const [tab, le] = found.get(ls);
    return rowObj(sheet.hdr, JSON.parse(body.slice(tab + 1, le)));
  });
}

// src/shared/status.js
function hasDate(val) {
  return /\d/.test(val || "");
}
function isIgnored(row) {
  return /cancel|\bcxl\b|\bhold\b/i.test(row["driver date"] || "");
}
function addrKey(a) {
  let t = String(a || "").toLowerCase().replace(/\([^)]*\)/g, " ").replace(/[.,#*]/g, " ").replace(/\s+/g, " ").trim();
  t = t.replace(/^[a-z]\s+(?=\d)/, "");
  t = t.replace(/(\d+)\s*\/\s*\d+/, "$1");
  const w = t.split(" ");
  const n = w.findIndex((x) => /^\d+[a-z]?$/.test(x));
  if (n === -1 || !w[n + 1]) return t;
  let street = w[n + 1];
  if (/^(st|ste|saint)$/.test(street) && w[n + 2]) street += " " + w[n + 2];
  return w[n] + " " + street;
}
function agentNorm(a) {
  return String(a || "").toLowerCase().replace(/[^a-z0-9\s]/g, " ").replace(/\s+/g, " ").trim();
}
function sameAgent(a, b) {
  if (!a || !b) return a === b;
  return a === b || Math.min(a.length, b.length) >= 5 && (a.includes(b) || b.includes(a));
}
var MONTHS = { jan: 0, feb: 1, mar: 2, apr: 3, may: 4, jun: 5, jul: 6, aug: 7, sep: 8, oct: 9, nov: 10, dec: 11 };
function parseDay(s) {
  const m = String(s || "").match(/([A-Za-z]{3})[a-z]*\.?\s+(\d{1,2})\D+(\d{4})/);
  return m && MONTHS[m[1].toLowerCase()] !== void 0 ? Date.UTC(+m[3], MONTHS[m[1].toLowerCase()], +m[2]) : NaN;
}
function addrParts(a) {
  let t = String(a || "").toLowerCase().replace(/\([^)]*\)/g, " ").replace(/[.,#*]/g, " ").replace(/\s+/g, " ").trim();
  t = t.replace(/^(unit|apt|suite)\s+/, "");
  let unit = "", m = t.match(/^(\w{1,4})\s*-\s*(\d+[a-z]?)\s+(.*)$/);
  if (m) {
    unit = m[1];
    t = m[2] + " " + m[3];
  } else if (m = t.match(/^(\d+[a-z]?)\s+(?:unit|apt|suite)\s+(\w+)\s+(.*)$/)) {
    unit = m[2];
    t = m[1] + " " + m[3];
  }
  t = t.replace(/^[a-z]\s+(?=\d)/, "").replace(/(\d+)\s*\/\s*\d+/, "$1");
  const w = t.split(" "), n = w.findIndex((x) => /^\d+[a-z]?$/.test(x));
  if (n === -1 || !w[n + 1]) return { num: "", unit, street: t };
  let street = w[n + 1];
  if (/^(st|ste|saint)$/.test(street) && w[n + 2]) street += " " + w[n + 2];
  return { num: w[n], unit, street };
}
function editDistance(a, b) {
  if (Math.abs(a.length - b.length) > 2) return 9;
  let prev = [];
  for (let j = 0; j <= b.length; j++) prev.push(j);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    for (let j = 1; j <= b.length; j++) cur.push(Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)));
    prev = cur;
  }
  return prev[b.length];
}
function sameStreet(a, b) {
  if (a === b) return true;
  const m = Math.min(a.length, b.length);
  if (m < 5) return false;
  return a.startsWith(b) || b.startsWith(a) || editDistance(a, b) <= 1 || m >= 7 && editDistance(a, b) <= 2;
}
function sameSpot(p, x) {
  return p.num === x.num && sameStreet(p.street, x.street) && (!p.unit || !x.unit || p.unit === x.unit);
}
function buildRemoveIndex(rows) {
  const idx = /* @__PURE__ */ new Map();
  for (const r of rows) {
    if ((r.service || "").trim().toLowerCase() !== "remove" || isIgnored(r)) continue;
    if (!hasDate(r["driver date"])) continue;
    const p = addrParts(r.address), k = p.num || "~" + addrKey(r.address);
    if (!idx.has(k)) idx.set(k, []);
    idx.get(k).push({ agent: agentNorm(r.agent), t: parseDay(r.date), num: p.num, unit: p.unit, street: p.street, key: k });
  }
  return idx;
}
function getStatus(row, removeIdx) {
  const svc = (row.service || "").trim().toLowerCase();
  const colC = (row["driver date"] || "").trim();
  const isFSR = svc === "for sale" || svc === "for rent";
  if (!hasDate(colC)) return "queue";
  if (isFSR) {
    const agent = agentNorm(row.agent), t = parseDay(row.date), p = addrParts(row.address);
    const k = p.num || "~" + addrKey(row.address);
    const closed = (removeIdx.get(k) || []).some((x) => sameAgent(x.agent, agent) && !(x.t < t) && (p.num ? sameSpot(p, x) : true));
    return closed ? "completed" : "onsite";
  }
  return "completed";
}

// src/ui/orders.js
function ordersBody(rows, kind) {
  return '<div class="toolbar"><label class="search" for="fSearch" style="margin:0">' + icon("search") + '<input type="text" id="fSearch" placeholder="Search address or notes" autocomplete="off"></label><div class="pills" id="pills" role="group" aria-label="Filter by service"></div></div><div class="grid" id="cards"></div>' + cardScript(jsonForScript(rows), kind);
}
function cardScript(dataVar, kind) {
  const js = `
const I=${jsonForScript(ICONS)};
const C=${jsonForScript(SVC_COLORS)};
const SI=${jsonForScript(SVC_ICONS)};
const KIND=${jsonForScript(kind || "active")};
function ic(n){return '<svg class="ic" viewBox="0 0 24 24" aria-hidden="true">'+(I[n]||"")+'</svg>';}
function E(s){return String(s==null?"":s).replace(/[&<>"']/g,function(c){return {"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c];});}
function hexA(h,a){var n=parseInt(h.slice(1),16);return "rgba("+(n>>16&255)+","+(n>>8&255)+","+(n&255)+","+a+")";}
function fmt(s){var m=String(s||"").match(/^([A-Za-z]{3,9})\\.?\\s+(\\d{1,2})(?:,?\\s*(\\d{4}))?/);if(!m)return s||"";return m[1].charAt(0).toUpperCase()+m[1].slice(1,3).toLowerCase()+" "+m[2]+(m[3]?", "+m[3]:"");}
window._data=${dataVar};
var svc="";
function colorOf(r){return C[(r.service||"").toLowerCase()]||{stripe:"#888780",label:"#5F5E5A"};}
function iconOf(r){return SI[(r.service||"").toLowerCase()]||"dots";}
function matches(r,q){return !q||(r.address||"").toLowerCase().indexOf(q)>-1||(r.additional||"").toLowerCase().indexOf(q)>-1;}
function pills(q){
  var base=window._data.filter(function(r){return matches(r,q);});
  var counts={},order=[];
  base.forEach(function(r){var k=r.service||"Other";if(!counts[k]){counts[k]=0;order.push(k);}counts[k]++;});
  order.sort(function(a,b){return counts[b]-counts[a];});
  var h='<button type="button" class="pill'+(svc===""?" on":"")+'" data-svc="">All <span class="n">'+base.length+'</span></button>';
  order.forEach(function(k){h+='<button type="button" class="pill'+(svc.toLowerCase()===k.toLowerCase()?" on":"")+'" data-svc="'+E(k)+'">'+E(k)+' <span class="n">'+counts[k]+'</span></button>';});
  document.getElementById("pills").innerHTML=window._data.length>1?h:"";
}
function badge(st){
  if(st==="queue")return '<span class="badge queue">'+ic("clock")+'In queue</span>';
  if(st==="onsite")return '<span class="badge onsite">'+ic("pin")+'On site</span>';
  return '<span class="badge completed">'+ic("check")+'Completed</span>';
}
function card(r){
  var c=colorOf(r);
  var done=r.completed_date?'<div class="done">'+ic("check")+'<span>Completed<b>'+E(fmt(r.completed_date))+'</b></span></div>':"";
  return '<article class="card">'
    +'<div class="hd"><div class="tile" style="background:'+hexA(c.stripe,.15)+';color:'+c.label+'">'+ic(iconOf(r))+'</div>'
    +'<div class="sv" style="color:'+c.label+'">'+E(r.service)+'</div>'+badge(r._status)+'</div>'
    +'<div class="ad">'+E(r.address)+'</div>'
    +'<div class="ppl"><div>'+ic("user")+'<span>'+E(r.agent)+'</span></div><div>'+ic("building")+'<span>'+E(r.office)+'</span></div></div>'
    +(r.additional?'<div class="note" title="Show all">'+E(r.additional)+'</div>':"")
    +(/^https?:[/][/][^ "<>]+[/]f[/][A-Za-z0-9_-]{32}$/.test(r.files||"")?'<a class="fl" href="'+E(r.files)+'" target="_blank" rel="noopener">'+ic("clip")+'Attached files</a>':"")
    +'<div class="dts"><div>'+ic("calendar")+'<span>Requested<b>'+E(fmt(r.date))+'</b></span></div>'+done+'</div>'
    +'</article>';
}
function empty(searching){
  if(searching)return '<div class="empty">'+ic("search")+'<h3>No orders match</h3><p>Try a different address or clear the filters.</p><button class="btn dark" type="button" id="clr">Clear filters</button></div>';
  if(KIND==="queue")return '<div class="empty">'+ic("clock")+'<h3>Nothing in the queue</h3><p>New requests wait here until they are installed.</p><a class="btn" href="/request">'+ic("plus")+'Service request</a></div>';
  if(KIND==="history")return '<div class="empty">'+ic("calendar")+'<h3>No completed orders yet</h3><p>Finished orders will appear here.</p></div>';
  return '<div class="empty">'+ic("sign")+'<h3>No signs on site</h3><p>Signs show up here once they are installed. New requests wait in In Queue.</p><a class="btn" href="/request">'+ic("plus")+'Service request</a></div>';
}
function render(){
  var q=document.getElementById("fSearch").value.toLowerCase().trim();
  pills(q);
  var rows=window._data.filter(function(r){return matches(r,q)&&(!svc||(r.service||"").toLowerCase()===svc.toLowerCase());});
  var el=document.getElementById("cards");
  el.innerHTML=rows.length?rows.map(card).join(""):empty(!!(q||svc));
}
document.getElementById("fSearch").addEventListener("input",render);
document.addEventListener("click",function(e){
  var p=e.target.closest&&e.target.closest(".pill");
  if(p){svc=p.getAttribute("data-svc")||"";render();return;}
  if(e.target.closest&&e.target.closest("#clr")){svc="";document.getElementById("fSearch").value="";render();return;}
  var n=e.target.closest&&e.target.closest(".note");
  if(n)n.classList.toggle("open");
});
render();
`;
  return "<script>" + js + "<\/script>";
}
function onSiteBody(rows, tok) {
  return '<div class="mapwrap"><div class="mapcard"><div id="map" role="application" aria-label="Map of signs on site"></div><div class="mapmsg" id="mapmsg" role="status">' + icon("pin") + '<span>Loading map</span></div></div><aside class="maplist"><div class="mh"><b>Signs on site</b><div id="mapstat">' + rows.length + (rows.length === 1 ? " sign" : " signs") + '</div></div><div class="mlist" id="mlist"></div></aside></div><script src="/assets/leaflet.js?v=1.9.4"><\/script>' + mapScript(jsonForScript(rows), jsonForScript(tok));
}
function mapScript(dataVar, tokVar) {
  const js = `
const I=${jsonForScript(ICONS)};
const C=${jsonForScript(SVC_COLORS)};
const SI=${jsonForScript(SVC_ICONS)};
function ic(n){return '<svg class="ic" viewBox="0 0 24 24" aria-hidden="true">'+(I[n]||"")+'</svg>';}
function E(s){return String(s==null?"":s).replace(/[&<>"']/g,function(c){return {"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c];});}
function hexA(h,a){var n=parseInt(h.slice(1),16);return "rgba("+(n>>16&255)+","+(n>>8&255)+","+(n&255)+","+a+")";}
function fmt(s){var m=String(s||"").match(/^([A-Za-z]{3,9})\\.?\\s+(\\d{1,2})(?:,?\\s*(\\d{4}))?/);if(!m)return s||"";return m[1].charAt(0).toUpperCase()+m[1].slice(1,3).toLowerCase()+" "+m[2]+(m[3]?", "+m[3]:"");}
var DATA=${dataVar};var TOK=${tokVar};
var msg=document.getElementById("mapmsg"),stat=document.getElementById("mapstat"),list=document.getElementById("mlist");
function say(t,busy){if(!t){msg.hidden=true;return;}msg.hidden=false;msg.querySelector("span").textContent=t;}
function colorOf(r){return C[(r.service||"").toLowerCase()]||{stripe:"#888780",label:"#5F5E5A"};}
function iconOf(r){return SI[(r.service||"").toLowerCase()]||"dots";}
function norm(a){return String(a||"").toLowerCase().replace(/\\s+/g," ").trim();}
var items=[],byKey={};
DATA.forEach(function(r,i){var k=norm(r.address);var it={r:r,key:k,i:i,state:"wait",marker:null};items.push(it);(byKey[k]=byKey[k]||[]).push(it);});
function row(it){
  var c=colorOf(it.r);
  return '<button type="button" class="mi" data-i="'+it.i+'"><div class="tile" style="background:'+hexA(c.stripe,.15)+';color:'+c.label+'">'+ic(iconOf(it.r))+'</div>'
    +'<div class="tx"><div class="a">'+E(it.r.address)+'</div><div class="s">'+E(it.r.service)+(it.r.completed_date?', since '+E(fmt(it.r.completed_date)):'')+'</div>'+(it.state==="none"&&it.why?'<div class="s" style="color:#a1a1a6">'+E(it.why)+'</div>':'')+'</div>'
    +(it.state==="none"?'<span class="off">Not on map</span>':(it.state==="busy"?'<span class="off">Retry later</span>':''))+'</button>';
}
function paint(){list.innerHTML=items.length?items.map(row).join(""):'<div class="empty" style="box-shadow:none;padding:40px 16px">'+ic("sign")+'<h3>No signs on site</h3><p>Signs that are installed will appear here.</p></div>';}
paint();
if(typeof L==="undefined"){say("The map could not load. Your signs are listed on the right.");}
else if(!items.length){
  var m0=L.map("map",{zoomControl:true}).setView([49.8951,-97.1384],11);
  L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png",{maxZoom:19,attribution:'&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'}).addTo(m0);
  say("");
}else{
  var map=L.map("map",{zoomControl:true}).setView([49.8951,-97.1384],11);
  L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png",{maxZoom:19,attribution:'&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'}).addTo(map);
  var group=L.featureGroup().addTo(map);
  function place(it,lat,lng){
    var c=colorOf(it.r);
    var icon=L.divIcon({className:"pin",html:'<span style="--c:'+c.stripe+'"></span>',iconSize:[20,20],iconAnchor:[10,10],popupAnchor:[0,-10]});
    var mk=L.marker([lat,lng],{icon:icon,title:it.r.address}).addTo(group);
    mk.bindPopup('<div class="pp"><b>'+E(it.r.address)+'</b><span>'+E(it.r.service)+'</span>'+(it.r.completed_date?'<span>On site since '+E(fmt(it.r.completed_date))+'</span>':'')+'</span></div>');
    it.marker=mk;it.state="ok";
  }
  function summary(){
    var ok=0,none=0,wait=0;items.forEach(function(i){if(i.state==="ok")ok++;else if(i.state==="none"||i.state==="busy")none++;else wait++;});
    stat.textContent=ok+(ok===1?" sign":" signs")+" on the map"+(none?", "+none+" could not be placed":"")+(wait?", locating "+wait+"...":"");
    return {ok:ok,none:none,wait:wait};
  }
  list.addEventListener("click",function(e){
    var b=e.target.closest&&e.target.closest(".mi");if(!b)return;
    var it=items[+b.getAttribute("data-i")];
    if(it&&it.marker){map.flyTo(it.marker.getLatLng(),16,{duration:.6});it.marker.openPopup();}
  });
  var uniq=[];Object.keys(byKey).forEach(function(k){uniq.push(byKey[k][0].r.address);});
  var tries=0,fitted=false;
  function fit(){var b=group.getBounds();if(b.isValid())map.fitBounds(b,{padding:[48,48],maxZoom:16});}
  function step(){
    var batch=uniq.filter(function(a){var its=byKey[norm(a)];return its[0].state==="wait";}).slice(0,4);
    if(!batch.length){var s=summary();say("");paint();items.forEach(function(it){if(it.marker){}});fit();return;}
    say("Locating "+summary().wait+" of "+items.length+" signs");
    fetch("/geo",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({addresses:batch,all:uniq,tok:TOK}),credentials:"same-origin"})
      .then(function(r){if(!r.ok)throw new Error("geo "+r.status);return r.json();})
      .then(function(res){
        var retry=0;
        res.forEach(function(g){
          var its=byKey[norm(g.address)]||[];
          if(g.status==="ok"){its.forEach(function(it){place(it,g.lat,g.lng);});}
          else if(g.status==="none"||g.status==="skip"){its.forEach(function(it){it.state="none";it.why=g.why||"";});}
          else{retry++;}
        });
        paint();summary();
        if(!fitted&&group.getLayers().length){fitted=true;fit();}
        if(retry){tries++;if(tries>12){uniq.forEach(function(a){byKey[norm(a)].forEach(function(it){if(it.state==="wait")it.state="busy";});});paint();summary();say("The map service is busy. Reload in a minute to finish.");return;}setTimeout(step,1500);}
        else{step();}
      })
      .catch(function(){tries++;if(tries>5){say("Some signs could not be located right now. Try again in a few minutes.");return;}setTimeout(step,2000);});
  }
  say("Locating signs");
  step();
}
`;
  return "<script>" + js + "<\/script>";
}

// src/index.js
var index_default = {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    const html = (body, status = 200) => new Response(body, { status, headers: SEC_HEADERS });
    const KV = env.WRS_CACHE;
    if (!env.SESSION_SECRET || String(env.SESSION_SECRET).length < 16) {
      return new Response("Server not configured: set the SESSION_SECRET secret (16+ random characters).", { status: 500 });
    }
    const sess = await readSession(request.headers.get("Cookie"), env.SESSION_SECRET);
    const sessionUser = sess ? sess.u : null;
    const DB = env.DB || null;
    if (url.pathname === "/logout") {
      return new Response("", { status: 302, headers: { Location: "/", "Set-Cookie": sessionCookie("", 0) } });
    }
    if (url.pathname === "/assets/leaflet.js" || url.pathname === "/assets/leaflet.css") {
      const js = url.pathname.endsWith(".js");
      return new Response(js ? LEAFLET_JS : LEAFLET_CSS, { headers: {
        "Content-Type": js ? "application/javascript;charset=UTF-8" : "text/css;charset=UTF-8",
        "Cache-Control": "public, max-age=31536000, immutable",
        "X-Content-Type-Options": "nosniff"
      } });
    }
    if (url.pathname.startsWith("/f/")) {
      const isAdmin = async () => {
        if (!DB || !sessionUser) return false;
        const u = await dbUser(DB, sessionUser);
        return !!(u && u.active && u.role === "admin" && u.session_version === sess.v);
      };
      try {
        return await filesRoute(request, env, url, isAdmin, sameOrigin);
      } catch (err) {
        console.error("wrs-portal files error:", err && err.stack ? err.stack : err);
        return new Response("Something went wrong. Please try again in a moment.", { status: 500 });
      }
    }
    if (url.pathname === "/geo" && request.method === "POST") {
      if (!sessionUser) return new Response("[]", { status: 401, headers: { "Content-Type": "application/json" } });
      let body = {};
      try {
        body = await request.json();
      } catch (e) {
      }
      const batch = Array.isArray(body.addresses) ? body.addresses.slice(0, 4) : [];
      const list = geoList(Array.isArray(body.all) ? body.all.slice(0, 400).map((x) => String(x || "").slice(0, 200)) : []);
      const good = typeof body.tok === "string" && safeEqual(body.tok, await geoToken(env.SESSION_SECRET, sessionUser, list));
      const allowed = new Set(good ? list : []);
      const out = [];
      let live = 0;
      for (const a of batch) {
        const address = String(a || "").slice(0, 200);
        const key = normAddr(address);
        if (!allowed.has(key)) {
          out.push({ address, status: "skip" });
          continue;
        }
        const kvKey = "geo3:" + key.slice(0, 200);
        let hit = null;
        try {
          hit = await KV.get(kvKey, "json");
        } catch (e) {
        }
        if (hit) {
          out.push(hit.none ? { address, status: "none", why: hit.why || "" } : { address, status: "ok", lat: hit.lat, lng: hit.lng });
          continue;
        }
        if (live >= 2) {
          out.push({ address, status: "retry" });
          continue;
        }
        if (live > 0) await sleep(1100);
        live++;
        const g = await geocodeAddress(address);
        if (g.retry) {
          out.push({ address, status: "retry" });
          continue;
        }
        try {
          await KV.put(kvKey, JSON.stringify(g), g.none ? { expirationTtl: 604800 } : {});
        } catch (e) {
        }
        out.push(g.none ? { address, status: "none", why: g.why || "" } : { address, status: "ok", lat: g.lat, lng: g.lng });
      }
      return new Response(JSON.stringify(out), { headers: { "Content-Type": "application/json", "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" } });
    }
    if (DB && (url.pathname === "/maintenance" || url.pathname === "/admin" || url.pathname.startsWith("/admin/"))) {
      try {
        return await adminRoutes(request, env, ctx, url, sess, DB);
      } catch (err) {
        console.error("wrs-portal admin error:", err && err.stack ? err.stack : err);
        return new Response("Something went wrong. Please try again in a moment.", { status: 500 });
      }
    }
    try {
      const privateKeyB64 = env.GOOGLE_PRIVATE_KEY;
      if (!privateKeyB64) throw new Error("GOOGLE_PRIVATE_KEY not set");
      let sheet = (
        /** @type {any} */
        await getSheetCache(KV)
      );
      if (!(sheet && (DB || sheet.userRows && sheet.userRows.length))) {
        const token = await getGoogleToken(privateKeyB64);
        const [mainRows, userRows] = await Promise.all([
          getSheetData(token, "Infinity List"),
          DB ? Promise.resolve([]) : getSheetData(token, "USERS")
        ]);
        sheet = { hdr: sheetHdr(mainRows), userRows, mainRows };
        ctx.waitUntil(Promise.resolve().then(() => KV.put(SHEET_KEY, buildSheetText(mainRows, userRows))).catch(() => {
        }));
      }
      const users = DB ? [] : parseRows(sheet.userRows);
      if (url.pathname === "/login" && request.method === "POST") {
        const rlKey = "rl:" + (request.headers.get("CF-Connecting-IP") || "unknown");
        if (await tooManyAttempts(KV, rlKey)) return html(renderLogin("Too many attempts. Please try again in 15 minutes."), 429);
        const body = await request.formData();
        const username = (body.get("username") || "").trim();
        const password = (body.get("password") || "").trim();
        let user = null;
        if (DB) {
          const u = await dbUser(DB, username);
          if (u && u.active && await verifyPassword(password, u.password_hash)) user = u;
          else audit(DB, ctx, u, "login_fail", username.slice(0, 60));
        } else {
          user = users.find((u) => u.username && u.password && safeEqual(u.username.toLowerCase(), username.toLowerCase()) && safeEqual(u.password, password));
        }
        if (!user) {
          await recordFailure(KV, rlKey);
          return html(renderLogin("Incorrect name or password."));
        }
        await clearFailures(KV, rlKey);
        if (DB) {
          ctx.waitUntil(DB.prepare("UPDATE users SET last_login_at = datetime('now'), login_count = login_count + 1 WHERE id = ?1").bind(user.id).run().catch(() => {
          }));
          audit(DB, ctx, user, "login", "");
        }
        const val = await createSession(user.username, env.SESSION_SECRET, DB ? user.session_version : 0);
        return new Response("", { status: 302, headers: { Location: DB && user.role === "admin" ? "/admin" : "/", "Set-Cookie": sessionCookie(val, SESSION_TTL) } });
      }
      let current = null;
      if (sessionUser) {
        if (DB) {
          const u = await dbUser(DB, sessionUser);
          if (u && u.active && u.session_version === sess.v) current = u;
        } else {
          current = users.find((u) => u.username && u.username.toLowerCase() === sessionUser.toLowerCase());
        }
      }
      if (!current) return html(renderLogin(""));
      const session = { username: current.username, agent_match: current.agent_match, office: current.office, role: DB ? current.role : "realtor", maint: !!DB };
      const minLen = DB ? minPassLen(session.role) : 4;
      if (DB && current.must_change) {
        if (url.pathname === "/set-password" && request.method === "POST") {
          const body = await request.formData();
          const np = (body.get("new_password") || "").trim(), cf = (body.get("confirm_password") || "").trim();
          const email = (body.get("email") || "").trim().slice(0, 100);
          let err = "";
          if (np !== cf) err = "The two passwords do not match.";
          else if (np.length < minLen) err = "Use at least " + minLen + " characters.";
          else if (await verifyPassword(np, current.password_hash)) err = "Choose a different password than the temporary one.";
          else if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) err = "That email address does not look right.";
          if (err) return html(renderSetPassword(session, err, minLen));
          const ver = current.session_version + 1;
          await DB.prepare("UPDATE users SET password_hash = ?1, must_change = 0, email = ?2, session_version = ?3 WHERE id = ?4").bind(await hashPassword(np), email, ver, current.id).run();
          audit(DB, ctx, current, "password_set", "first login");
          return new Response("", { status: 302, headers: { Location: "/", "Set-Cookie": sessionCookie(await createSession(current.username, env.SESSION_SECRET, ver), SESSION_TTL) } });
        }
        if (url.pathname === "/set-password") return html(renderSetPassword(session, "", minLen));
        return new Response("", { status: 302, headers: { Location: "/set-password" } });
      }
      if (url.pathname === "/set-password") return new Response("", { status: 302, headers: { Location: "/" } });
      if (DB && session.role === "admin" && ["/", "/queue", "/onsite", "/history", "/request"].includes(url.pathname)) return new Response("", { status: 302, headers: { Location: "/admin" } });
      const agentKey = (session.agent_match || "").trim().toLowerCase();
      let aliasKeys = [];
      if (DB) {
        const ar = await DB.prepare("SELECT alias FROM agent_aliases WHERE user_id = ?1").bind(current.id).all();
        aliasKeys = (ar.results || []).map((x) => String(x.alias || "").trim().toLowerCase()).filter(Boolean);
      }
      const agentKeys = [agentKey, ...aliasKeys].filter(Boolean);
      const isMine = (r) => {
        const a = (r.agent || "").toLowerCase();
        return agentKeys.some((k) => a.includes(k));
      };
      const myRows = agentKeys.length ? selectRows(sheet, agentKeys).filter(isMine) : [];
      const myData = myRows.filter((r) => !isIgnored(r));
      const removeIdx = agentKeys.length ? buildRemoveIndex(myRows) : /* @__PURE__ */ new Map();
      const withStatus = myData.map((r) => {
        const driverDate = (r["driver date"] || "").trim();
        const hasD = /\d/.test(driverDate);
        let completed_date = "";
        if (hasD) {
          const parts = driverDate.split(/[-\s]+/);
          const monthDay = parts.slice(0, 2).join(" ");
          const yearMatch = (r.date || "").match(/\d{4}/);
          const year = yearMatch ? " " + yearMatch[0] : "";
          completed_date = monthDay + year;
        }
        return { ...r, _status: getStatus(r, removeIdx), completed_date };
      }).reverse();
      const activeRows = withStatus.filter((r) => r._status === "queue" || r._status === "onsite");
      const historyRows = withStatus.filter((r) => r._status === "completed");
      const qCount = withStatus.filter((r) => r._status === "queue").length;
      const oCount = withStatus.filter((r) => r._status === "onsite").length;
      const onsiteRows = activeRows.filter((r) => r._status === "onsite");
      const counts = [qCount, oCount, historyRows.length];
      const requestPage = (ok, err, form, status) => {
        const succ = ok ? '<div class="notice ok" role="status">' + icon("check") + "<span>Request sent. It now appears in your queue.</span></div>" : "";
        const bad = err ? '<div class="notice err" role="alert">' + icon("alert") + "<span>" + esc(err) + "</span></div>" : "";
        form = form || {};
        const opts = SERVICES.map((s) => "<option" + (form.service === s ? " selected" : "") + ">" + esc(s) + "</option>").join("");
        const body = '<div class="panel">' + succ + bad + '<h2>New service request</h2><div class="sub">Sending as <b>' + esc(session.username) + "</b> &middot; " + esc(session.office) + '</div><form method="POST" action="/submit"' + (env.FILES ? ' enctype="multipart/form-data" data-up' : "") + '><label for="svc">Service</label><select id="svc" name="service" required><option value="">Choose a service</option>' + opts + '</select><label for="adr">Address</label><input id="adr" type="text" name="address" placeholder="e.g. 123 Main Street" maxlength="200" value="' + esc(form.address || "") + '" required /><label for="ins">Instructions <span class="opt">(optional)</span></label><textarea id="ins" name="instructions" placeholder="Gate code, placement, anything we should know" rows="4" maxlength="1000" style="resize:vertical">' + esc(form.instructions || "") + "</textarea>" + (env.FILES ? uploadField : "") + '<button class="btn block" type="submit">Send request</button></form></div>';
        return html(pageShell(session, "request", ...counts, body), status);
      };
      if (url.pathname === "/submit" && request.method === "POST") {
        const body = await request.formData();
        const service = (body.get("service") || "").trim();
        const address = (body.get("address") || "").trim().slice(0, 200);
        const instructions = (body.get("instructions") || "").trim().slice(0, 1e3);
        if (!SERVICES.includes(service) || !address) return new Response("", { status: 302, headers: { Location: "/request" } });
        const picked = env.FILES ? pickFiles(body) : [];
        const saved = picked.length ? await saveFiles(env.FILES, picked, session.username, "request") : { token: "", count: 0 };
        if (saved.error) return requestPage(false, saved.error, { service, address, instructions }, 400);
        const token = await getGoogleToken(privateKeyB64);
        await appendRow(token, [today(), "", "", "", safeCell(address), service, safeCell(session.username), safeCell(session.office), safeCell(instructions), "", "", "", "Portal", "", saved.token ? filesUrl(url.origin, saved.token) : ""]);
        await KV.delete(SHEET_KEY);
        if (DB) audit(DB, ctx, current, "request_sent", service + " | " + address + (saved.count ? " | " + saved.count + " file(s)" : ""));
        return new Response("", { status: 302, headers: { Location: "/request?success=1" } });
      }
      if (url.pathname === "/profile" && request.method === "POST") {
        const body = await request.formData();
        const currentPass = (body.get("current_password") || "").trim();
        const newPass = (body.get("new_password") || "").trim();
        const confirmPass = (body.get("confirm_password") || "").trim();
        const newOffice = (body.get("office") || "").trim().slice(0, 100);
        if (DB) {
          let err2 = "", newHash = null;
          if (newPass) {
            if (!await verifyPassword(currentPass, current.password_hash)) err2 = "current";
            else if (newPass !== confirmPass) err2 = "match";
            else if (newPass.length < minLen) err2 = "short";
            else newHash = await hashPassword(newPass);
          }
          if (err2) return new Response("", { status: 302, headers: { Location: "/profile?error=" + err2 } });
          const ver = newHash ? current.session_version + 1 : current.session_version;
          await DB.prepare("UPDATE users SET office = ?1, password_hash = ?2, session_version = ?3 WHERE id = ?4").bind(newOffice || current.office, newHash || current.password_hash, ver, current.id).run();
          audit(DB, ctx, current, newHash ? "password_changed" : "profile_updated", "");
          const hdrs = { Location: "/profile?success=1" };
          if (newHash) hdrs["Set-Cookie"] = sessionCookie(await createSession(current.username, env.SESSION_SECRET, ver), SESSION_TTL);
          return new Response("", { status: 302, headers: hdrs });
        }
        const idx = users.findIndex((u) => u.username.toLowerCase() === session.username.toLowerCase());
        if (idx === -1) return new Response("", { status: 302, headers: { Location: "/profile?error=user" } });
        const cu = users[idx];
        let err = "", updatedPass = cu.password;
        const updatedOffice = newOffice || cu.office;
        if (newPass) {
          if (!safeEqual(currentPass, cu.password)) err = "current";
          else if (newPass !== confirmPass) err = "match";
          else if (newPass.length < 4) err = "short";
          else updatedPass = newPass;
        }
        if (err) return new Response("", { status: 302, headers: { Location: "/profile?error=" + err } });
        const token = await getGoogleToken(privateKeyB64);
        await updateUserRow(token, idx, cu.username, safeCell(updatedPass), cu.agent_match, safeCell(updatedOffice));
        await KV.delete(SHEET_KEY);
        return new Response("", { status: 302, headers: { Location: "/profile?success=1" } });
      }
      if (url.pathname === "/") {
        return html(pageShell(session, "active", ...counts, ordersBody(onsiteRows, "active")));
      }
      if (url.pathname === "/queue") {
        return html(pageShell(session, "queue", ...counts, ordersBody(activeRows.filter((r) => r._status === "queue"), "queue")));
      }
      if (url.pathname === "/onsite") {
        const gl = geoList(onsiteRows.map((r) => r.address));
        return html(pageShell(session, "onsite", ...counts, onSiteBody(onsiteRows, await geoToken(env.SESSION_SECRET, session.username, gl))));
      }
      if (url.pathname === "/history") {
        return html(pageShell(session, "history", ...counts, ordersBody(historyRows, "history")));
      }
      if (url.pathname === "/request") return requestPage(url.searchParams.get("success") === "1", "", null, 200);
      if (url.pathname === "/profile") {
        const ok = url.searchParams.get("success") === "1";
        const errCode = url.searchParams.get("error") || "";
        const errMsgs = { current: "Current password is incorrect.", match: "New passwords do not match.", short: "That password is too short (at least " + minLen + " characters)." };
        const succ = ok ? '<div class="notice ok" role="status">' + icon("check") + "<span>Profile saved.</span></div>" : "";
        const err = errMsgs[errCode] ? '<div class="notice err" role="alert">' + icon("alert") + "<span>" + esc(errMsgs[errCode]) + "</span></div>" : "";
        const body = '<div class="panel">' + succ + err + '<h2>My profile</h2><div class="sub">Signed in as <b>' + esc(session.username) + '</b></div><form method="POST" action="/profile"><label for="off">Office</label><input id="off" type="text" name="office" value="' + esc(session.office) + '" maxlength="100" /><label for="cp">Current password</label><input id="cp" type="password" name="current_password" autocomplete="current-password" /><label for="np">New password <span class="opt">(leave blank to keep the current one)</span></label><input id="np" type="password" name="new_password" autocomplete="new-password" /><label for="cf">Confirm new password</label><input id="cf" type="password" name="confirm_password" autocomplete="new-password" /><button class="btn block dark" type="submit">Save changes</button></form></div>';
        if (DB && session.role === "admin") {
          const nn = (await DB.prepare("SELECT COUNT(*) AS n FROM maintenance_requests WHERE status = 'new'").bind().first()).n;
          return html(adminShell(session, "profile", body.replace('<div class="panel">', '<div class="panel" style="max-width:560px">'), nn));
        }
        return html(pageShell(session, "profile", ...counts, body));
      }
      return new Response("Not found", { status: 404 });
    } catch (err) {
      console.error("wrs-portal error:", err && err.stack ? err.stack : err);
      return new Response("Something went wrong. Please try again in a moment.", { status: 500 });
    }
  }
};
export {
  index_default as default
};
