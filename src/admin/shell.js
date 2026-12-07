import { LOGO_B64 } from '../assets/logo.js';
import { esc } from '../shared/security.js';
import { BASE_CSS } from '../ui/css.js';
import { icon } from '../ui/icons.js';
import { ADMIN_CSS } from './css.js';

export const SHELL_CSS = `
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

export function adminShell(session, active, body, newCount) {
  const it = (href, key, label, ic, badge) => '<a href="' + href + '" title="' + label + '" aria-label="' + label + '"' + (active === key ? ' class="on" aria-current="page"' : '') + '>' + icon(ic)
    + (badge ? '<span class="bd" aria-hidden="true">' + badge + '</span>' : '') + '</a>';
  return '<!DOCTYPE html><html lang="en"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1">'
    + '<title>Admin - Where Realtors Shop</title><style>' + BASE_CSS + ADMIN_CSS + SHELL_CSS + '</style></head><body class="adm"><div class="frame">'
    + '<nav class="side" aria-label="Admin"><div class="slogo"><img src="data:image/png;base64,' + LOGO_B64 + '" alt="Estate Signs"></div>'
    + it('/admin', 'dash', 'Dashboard', 'layers') + it('/admin/signs', 'signs', 'Signs', 'sign') + it('/admin/users', 'users', 'Users', 'user')
    + it('/admin/maintenance', 'maint', 'Maintenance requests', 'wrench', newCount || 0)
    + '<div class="sp"></div>' + it('/profile', 'profile', 'My profile (' + esc(session.username) + ')', 'key') + it('/logout', 'out', 'Sign out', 'logout')
    + '</nav><main class="main">' + body + '</main></div></body></html>';
}
