import { LOGO_B64 } from '../assets/logo.js';
import { esc } from '../shared/security.js';
import { BASE_CSS } from '../ui/css.js';
import { icon } from '../ui/icons.js';
import { ADMIN_CSS } from './css.js';

export const SHELL_CSS = `
body.adm{background:#D9EEEE}
.frame{display:flex;min-height:100vh}
.side{position:sticky;top:0;align-self:flex-start;height:100vh;width:76px;flex:none;background:#12A596;display:flex;flex-direction:column;align-items:center;padding:18px 0;gap:6px;border-radius:0 26px 26px 0}
.side .slogo{width:46px;height:46px;border-radius:50%;background:#fff;display:grid;place-items:center;margin-bottom:18px;overflow:hidden}
.side .slogo img{width:34px;height:34px;object-fit:contain}
.side a{position:relative;width:48px;height:48px;border-radius:15px;display:grid;place-items:center;color:#D5F3EF}
.side a svg{width:23px;height:23px;fill:none;stroke:currentColor;stroke-width:1.8;stroke-linecap:round;stroke-linejoin:round}
.side a:hover{background:rgba(255,255,255,.16);color:#fff}
.side a.on{background:#fff;color:#0E8479;box-shadow:0 4px 12px rgba(0,60,55,.25)}
.side a:focus-visible{outline:3px solid #fff;outline-offset:2px}
.side .sp{flex:1}
.side .bd{position:absolute;top:2px;right:0;min-width:19px;height:19px;border-radius:999px;background:#E8A317;color:#2b1d00;font-size:11px;font-weight:700;display:grid;place-items:center;padding:0 5px}
.main{flex:1;min-width:0;padding:22px clamp(14px,3vw,34px) 40px}
.main .panel{box-shadow:0 2px 14px rgba(20,90,90,.08);border:0}
@media(max-width:760px){
.frame{flex-direction:column-reverse}
.side{position:fixed;bottom:0;left:0;right:0;top:auto;width:auto;height:64px;flex-direction:row;justify-content:space-around;padding:6px 8px;border-radius:20px 20px 0 0;z-index:30}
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
    + it('/admin', 'dash', 'Dashboard', 'layers') + it('/admin/users', 'users', 'Users', 'user')
    + it('/admin/maintenance', 'maint', 'Maintenance requests', 'wrench', newCount || 0)
    + '<div class="sp"></div>' + it('/profile', 'profile', 'My profile (' + esc(session.username) + ')', 'key') + it('/logout', 'out', 'Sign out', 'logout')
    + '</nav><main class="main">' + body + '</main></div></body></html>';
}
