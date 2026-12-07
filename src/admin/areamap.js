import { esc } from '../shared/security.js';
import { AREAS } from '../shared/areas.js';

// Drawn from the real boundaries of Winnipeg's twelve community areas. Pastel colours only tell neighbours apart:
// the numbers are printed on the map and in the list next to it, so nothing depends on colour.
const LNG0 = -97.352, LAT1 = 50.066, LAT0 = 49.712, LNG1 = -96.953;
const COS = Math.cos(49.9 * Math.PI / 180), SCALE = 1500;                 // svg units per degree of latitude
const PAD = 24, W = Math.round((LNG1 - LNG0) * COS * SCALE) + PAD * 2, H = Math.round((LAT1 - LAT0) * SCALE) + PAD * 2;
const px = (lng, lat) => [(lng - LNG0) * COS * SCALE + PAD, (LAT1 - lat) * SCALE + PAD];
export const AREA_PALETTE = ['#CFDCFB', '#CDEBDD', '#FBE3B5', '#DDD9F7', '#F6D3CB'];

const PATHS = AREAS.map(a => {
  let d = '', last = '';
  a.ring.forEach(c => { const p = px(c[0], c[1]).map(v => v.toFixed(1)).join(' '); if (p !== last) { d += (d ? 'L' : 'M') + p; last = p; } });
  return d + 'Z';
});
// Where each name sits, nudged by hand (svg units) where the automatic spot collides with a neighbour's label.
const NUDGE = {W01: [12, -6], W02: [-26, 24], W09: [-20, -10], W10: [8, -16], W11: [0, 8], W12: [-2, 8], W06: [0, -4], W05: [8, 0], W07: [26, -6]};
const LABELS = AREAS.map(a => { const q = px(a.label[0], a.label[1]), n = NUDGE[a.id] || [0, 0]; return [q[0] + n[0], q[1] + n[1]]; });

// Neighbours share exact vertices, so two areas touch when their rings have a point in common; greedy colouring then
// gives touching areas different tints.
const COLORS = (() => {
  const owner = new Map(), adj = AREAS.map(() => new Set());
  AREAS.forEach((a, i) => a.ring.forEach(c => { const k = c[0] + ',' + c[1]; if (owner.has(k) && owner.get(k) !== i) { adj[i].add(owner.get(k)); adj[owner.get(k)].add(i); } else owner.set(k, i); }));
  const col = [];
  AREAS.forEach((a, i) => { const used = new Set(Array.from(adj[i]).map(j => col[j]).filter(v => v !== undefined)); let c = 0; while (used.has(c)) c++; col[i] = c % AREA_PALETTE.length; });
  return col;
})();

const SMALL = new Set(['W09', 'W10', 'W11', 'W12']);
export const AREA_NAMES = AREAS.map(a => a.name);
export const AREA_IDS = AREAS.map(a => a.id);
export function areaColor(i) { return AREA_PALETTE[COLORS[i]]; }

// counts[i] = signs in area i; placed = total of the twelve areas + surroundings (the share is of what could be placed)
export function areaMap(counts, placed) {
  const pct = n => placed ? Math.round(n * 100 / placed) + '%' : '';
  const fmt = n => Number(n).toLocaleString('en-US');
  let s = '<svg class="amap" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="Signs on site by Winnipeg community area">'
    + '<title>Signs on site by community area</title>';
  AREAS.forEach((a, i) => { s += '<path d="' + PATHS[i] + '" fill="' + areaColor(i) + '" stroke="#fff" stroke-width="2.5" stroke-linejoin="round"><title>' + esc(a.name) + ': ' + fmt(counts[i] || 0) + ' signs (' + pct(counts[i] || 0) + ')</title></path>'; });
  AREAS.forEach((a, i) => {
    const [x, y] = LABELS[i], n = counts[i] || 0, big = a.ring.length > 0 && !SMALL.has(a.id);
    s += '<g text-anchor="middle" fill="#0B2A5B" pointer-events="none"><text x="' + x.toFixed(1) + '" y="' + (y - 6).toFixed(1) + '" font-size="' + (a.name.length > 16 ? 13 : big ? 15 : 12.5) + '" font-weight="500">' + esc(a.name) + '</text>'
      + '<text x="' + x.toFixed(1) + '" y="' + (y + (big ? 15 : 13)).toFixed(1) + '" font-size="' + (big ? 21 : 16) + '" font-weight="700">' + fmt(n) + '<tspan font-size="' + (big ? 14 : 12) + '" font-weight="500"> · ' + pct(n) + '</tspan></text></g>';
  });
  return s + '</svg>';
}
export const MAP_SIZE = {W, H};
