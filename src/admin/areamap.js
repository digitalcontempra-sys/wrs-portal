import { esc } from '../shared/security.js';
import { AREAS } from '../shared/areas.js';
import { PLACES, RIVERS, SURROUND } from '../shared/surround.js';

// Winnipeg's twelve community areas (real boundaries) inside the rural municipalities around the city.
// Colour carries the size: the darker the blue, the more signs. The count is printed in each area, and the list beside
// the map has every number too, so nothing depends on colour alone. The municipalities are context only: one grey tone
// and one label, "Outside the city", with the total.
const LNG0 = -97.52, LNG1 = -96.77, LAT0 = 49.635, LAT1 = 50.135;
const COS = Math.cos(49.9 * Math.PI / 180), SCALE = 1300;                 // svg units per degree of latitude
const W = Math.round((LNG1 - LNG0) * COS * SCALE), H = Math.round((LAT1 - LAT0) * SCALE);
const px = (lng, lat) => [(lng - LNG0) * COS * SCALE, (LAT1 - lat) * SCALE];
const f1 = v => v.toFixed(1);
const path = (ring, close) => {
  let d = '', last = '';
  ring.forEach(c => { const p = px(c[0], c[1]).map(f1).join(' '); if (p !== last) { d += (d ? 'L' : 'M') + p; last = p; } });
  return d + (close ? 'Z' : '');
};
const AREA_PATHS = AREAS.map(a => path(a.ring, true));
export const OUTSIDE_FILL = '#E6EBF5';

// Light to dark blue. The lightest step is still clearly different from the grey outside, and the order never changes.
const RAMP = [[0, [214, 228, 253]], [0.5, [112, 148, 240]], [1, [27, 58, 158]]];
function lerp(t) {
  t = Math.max(0, Math.min(1, t));
  for (let i = 1; i < RAMP.length; i++) if (t <= RAMP[i][0]) {
    const [a, ca] = RAMP[i - 1], [b, cb] = RAMP[i], k = (t - a) / (b - a);
    return ca.map((v, j) => Math.round(v + (cb[j] - v) * k));
  }
  return RAMP[RAMP.length - 1][1];
}
const hex = c => '#' + c.map(v => v.toString(16).padStart(2, '0')).join('');
// Share of the largest area -> a shade. Zero signs gets the lightest step.
export function shade(n, max) { return hex(lerp(max > 0 ? n / max : 0)); }
const dark = c => (0.299 * c[0] + 0.587 * c[1] + 0.114 * c[2]) < 150;

export const AREA_NAMES = AREAS.map(a => a.name);
export const AREA_IDS = AREAS.map(a => a.id);

// Where each label sits, nudged by hand (svg units) away from the area's centre point where a neighbour would collide.
const NUDGE = {W05: [-6, 0], W09: [6, 2], W10: [2, 0], W07: [10, 0]};
const SHORT = {'St. James-Assiniboia': 'St. James'};
const SMALL = new Set(['W09', 'W10', 'W11', 'W12']);
const LABELS = AREAS.map(a => { const q = px(a.label[0], a.label[1]), n = NUDGE[a.id] || [0, 0]; return [q[0] + n[0], q[1] + n[1]]; });

// counts[i] = signs in area i; outside = signs in the towns around the city
export function areaMap(counts, outside) {
  const fmt = n => Number(n).toLocaleString('en-US');
  const max = Math.max(0, ...counts);
  let s = '<svg class="amap" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="Signs on site by Winnipeg community area. Darker blue means more signs.">'
    + '<title>Signs on site by community area</title><defs><clipPath id="amc"><rect width="' + W + '" height="' + H + '" rx="18"/></clipPath>'
    + '<linearGradient id="amg" x1="0" x2="1"><stop offset="0" stop-color="' + shade(0, 1) + '"/><stop offset=".5" stop-color="' + shade(.5, 1) + '"/><stop offset="1" stop-color="' + shade(1, 1) + '"/></linearGradient></defs>'
    + '<g clip-path="url(#amc)"><rect width="' + W + '" height="' + H + '" fill="' + OUTSIDE_FILL + '"/>';
  SURROUND.forEach(r => { s += '<path d="' + path(r, true) + '" fill="' + OUTSIDE_FILL + '" stroke="#F7F9FD" stroke-width="1.2" stroke-linejoin="round"/>'; });
  RIVERS.forEach(r => { s += '<path d="' + path(r, false) + '" fill="none" stroke="#A9C6F4" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/>'; });
  PLACES.forEach(p => { const [x, y] = px(p[1], p[2]); s += '<text x="' + f1(x) + '" y="' + f1(y + 3) + '" text-anchor="middle" font-size="9.5" fill="#7C8AA5" pointer-events="none">' + esc(p[0]) + '</text>'; });
  AREAS.forEach((a, i) => { s += '<path d="' + AREA_PATHS[i] + '" fill="' + shade(counts[i] || 0, max) + '" stroke="#fff" stroke-width="2" stroke-linejoin="round"><title>' + esc(a.name) + ': ' + fmt(counts[i] || 0) + ' signs</title></path>'; });
  AREAS.forEach((a, i) => {
    const [x, y] = LABELS[i], n = counts[i] || 0, small = SMALL.has(a.id), light = dark(lerp(max > 0 ? n / max : 0));
    s += '<g text-anchor="middle" fill="' + (light ? '#fff' : '#0B2A5B') + '" pointer-events="none"><text x="' + f1(x) + '" y="' + f1(y - 4) + '" font-size="' + (small ? 8.5 : 10.5) + '" font-weight="500">' + esc(SHORT[a.name] || a.name) + '</text>'
      + '<text x="' + f1(x) + '" y="' + f1(y + (small ? 10 : 14)) + '" font-size="' + (small ? 13 : 18) + '" font-weight="700">' + fmt(n) + '</text></g>';
  });
  // The one label for everything beyond the city, top left, and the colour key bottom right.
  s += '<g pointer-events="none"><rect x="12" y="12" width="150" height="46" rx="12" fill="#fff" fill-opacity=".92"/>'
    + '<text x="24" y="31" font-size="11" font-weight="500" fill="#44506A">Outside the city</text><text x="24" y="51" font-size="19" font-weight="700" fill="#0B2A5B">' + fmt(outside || 0) + '</text></g>'
    + '<g pointer-events="none"><rect x="' + (W - 148) + '" y="' + (H - 44) + '" width="136" height="32" rx="10" fill="#fff" fill-opacity=".92"/><rect x="' + (W - 136) + '" y="' + (H - 36) + '" width="112" height="8" rx="4" fill="url(#amg)"/>'
    + '<text x="' + (W - 136) + '" y="' + (H - 16) + '" font-size="9.5" fill="#44506A">Fewer signs</text><text x="' + (W - 24) + '" y="' + (H - 16) + '" text-anchor="end" font-size="9.5" fill="#44506A">More</text></g>';
  return s + '</g></svg>';
}
export const MAP_SIZE = {W, H};
