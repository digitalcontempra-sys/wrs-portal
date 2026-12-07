import { ADMIN_CSS } from '../admin/css.js';
import { LOGO_B64 } from '../assets/logo.js';
import { esc } from '../shared/security.js';
import { BASE_CSS } from './css.js';
import { icon, winnipegNow } from './icons.js';

export function svgSprite() { return ''; } // icons are inlined per use; kept for clarity

export function topbar(session) {
  return '<header class="bar"><div class="wrap">'
    + '<a class="who" href="' + (session.role === 'admin' ? '/admin' : '/') + '" title="Home"><img src="data:image/png;base64,' + LOGO_B64 + '" alt="Estate Signs">'
    + '<div style="min-width:0"><div class="nm">' + esc(session.username) + '</div>'
    + '<div class="of">' + esc(session.office) + '</div></div></a>'
    + '<nav class="tools">'
    + (session.role === 'admin'
      ? '<a class="tool" href="/admin" title="Dashboard">' + icon('building') + '<span>Dashboard</span></a>'
      : '<a class="tool" href="/" title="Home">' + icon('home') + '<span>Home</span></a>')
    + '<a class="tool" href="/profile" title="My profile">' + icon('user') + '<span>Profile</span></a>'
    + '<a class="tool" href="/logout" title="Sign out">' + icon('logout') + '<span>Sign out</span></a>'
    + '</nav></div></header>';
}

export function heroHTML(q, o, h) {
  const n = winnipegNow();
  return '<section class="hero" aria-label="Summary">'
    + '<div class="clock"><div class="t" id="clkT">' + esc(n.time) + '</div>'
    + '<div class="d"><b id="clkW">' + esc(n.weekday) + '</b><span id="clkD">' + esc(n.date) + '</span></div>'
    + '<div class="z">' + icon('pin') + '<span>Winnipeg time <span id="clkZ">' + esc(n.tz) + '</span></span></div></div>'
    + '<div class="stats">'
    + '<a class="stat q" href="/queue">' + '<div class="top"><span class="lb">In queue</span><span class="bub">' + icon('clock') + '</span></div><div class="nu">' + q + '</div></a>'
    + '<a class="stat o" href="/onsite">' + '<div class="top"><span class="lb">On site</span><span class="bub">' + icon('pin') + '</span></div><div class="nu">' + o + '</div></a>'
    + '<a class="stat h" href="/history">' + '<div class="top"><span class="lb">Completed</span><span class="bub">' + icon('check') + '</span></div><div class="nu">' + h + '</div></a>'
    + '</div></section>';
}

export function navHTML(page, q, o, h, maint) {
  const t = (href, key, label, ic, count) =>
    '<a href="' + href + '"' + (page === key ? ' class="on" aria-current="page"' : '') + '>' + icon(ic) + label
    + (count === null ? '' : '<span class="ct">' + count + '</span>') + '</a>';
  return '<div class="navrow"><nav class="seg" aria-label="Sections">'
    + t('/', 'active', 'Active', 'layers', q + o)
    + t('/queue', 'queue', 'In Queue', 'clock', q)
    + t('/onsite', 'onsite', 'On Site', 'map', o)
    + t('/history', 'history', 'History', 'calendar', h)
    + '</nav>'
    + '<div class="acts"><a class="btn" href="/request">' + icon('plus') + 'Service request</a>'
    + (maint ? '<a class="btn ghost" href="/maintenance">' + icon('wrench') + 'Request Maintenance</a>' : '') + '</div></div>';
}

export function clockScript() {
  return '<script>(function(){'
    + 'var T=document.getElementById("clkT");if(!T)return;'
    + 'var W=document.getElementById("clkW"),D=document.getElementById("clkD"),Z=document.getElementById("clkZ");'
    + 'function f(o){return new Intl.DateTimeFormat("en-US",Object.assign({timeZone:"America/Winnipeg"},o)).format(new Date());}'
    + 'function set(el,v){if(el&&el.textContent!==v)el.textContent=v;}'
    + 'function tick(){set(T,f({hour:"numeric",minute:"2-digit",hour12:true}));set(W,f({weekday:"long"}));'
    + 'set(D,f({month:"short",day:"numeric",year:"numeric"}));var m=f({timeZoneName:"short"}).match(/[A-Z]{2,5}$/);if(m)set(Z,m[0]);}'
    + 'tick();setInterval(tick,1000);})();<\/script>';
}

export function pageShell(session, page, q, o, h, body) {
  const dash = page === 'active' || page === 'queue' || page === 'onsite' || page === 'history';
  const leaflet = page === 'onsite' ? '<link rel="stylesheet" href="/assets/leaflet.css?v=1.9.4">' : '';
  return '<!DOCTYPE html><html lang="en"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1">'
    + '<title>Where Realtors Shop Portal</title><style>' + BASE_CSS + ADMIN_CSS + '</style>' + leaflet + '</head><body>'
    + topbar(session)
    + '<main class="wrap">'
    + (dash ? heroHTML(q, o, h) + navHTML(page, q, o, h, session.maint) : '<div style="height:20px"></div>')
    + body
    + '</main>' + (dash ? clockScript() : '') + '</body></html>';
}

export function renderLogin(error) {
  return '<!DOCTYPE html><html lang="en"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1">'
    + '<title>Where Realtors Shop Portal</title><style>' + BASE_CSS + '</style></head><body>'
    + '<div class="login"><div class="panel">'
    + '<img src="data:image/png;base64,' + LOGO_B64 + '" alt="Estate Signs">'
    + '<h1>Where Realtors Shop Portal</h1>'
    + '<div class="sub">Sign in to view your active signs</div>'
    + (error ? '<div class="notice err" role="alert">' + icon('alert') + '<span>' + esc(error) + '</span></div>' : '')
    + '<form method="POST" action="/login">'
    + '<label for="u">Your name</label><input id="u" type="text" name="username" placeholder="e.g. Jeff Arnason" autocomplete="username" required />'
    + '<label for="p">Password</label><input id="p" type="password" name="password" placeholder="&bull;&bull;&bull;&bull;&bull;&bull;" autocomplete="current-password" required />'
    + '<button class="btn block" type="submit">Sign in</button>'
    + '</form></div></div></body></html>';
}

export function renderSetPassword(session, error, minLen) {
  return '<!DOCTYPE html><html lang="en"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1">'
    + '<title>Where Realtors Shop Portal</title><style>' + BASE_CSS + '</style></head><body>'
    + '<div class="login"><div class="panel">'
    + '<img src="data:image/png;base64,' + LOGO_B64 + '" alt="Estate Signs">'
    + '<h1>Choose your password</h1>'
    + '<div class="sub">Welcome, <b>' + esc(session.username) + '</b>. Set a new password to continue.</div>'
    + (error ? '<div class="notice err" role="alert">' + icon('alert') + '<span>' + esc(error) + '</span></div>' : '')
    + '<form method="POST" action="/set-password">'
    + '<label for="np">New password <span class="opt">(at least ' + minLen + ' characters)</span></label><input id="np" type="password" name="new_password" autocomplete="new-password" required minlength="' + minLen + '" />'
    + '<label for="cf">Confirm new password</label><input id="cf" type="password" name="confirm_password" autocomplete="new-password" required />'
    + '<label for="em">Email <span class="opt">(optional, only so we can reach you)</span></label><input id="em" type="email" name="email" autocomplete="email" maxlength="100" />'
    + '<button class="btn block" type="submit">Save and continue</button>'
    + '</form><p style="margin-top:14px;font-size:13px"><a href="/logout" style="color:var(--quiet)">Sign out</a></p></div></div></body></html>';
}
