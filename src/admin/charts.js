import { SVC_COLORS } from '../config.js';
import { esc } from '../shared/security.js';

// Server-drawn SVG charts: no libraries, no scripts. Every value is also printed as text next to the mark.
export const COLORS = {blue: '#1D4ED8', green: '#1D9E75', amber: '#EF9F27'};
export const AGE_RAMP = ['#DCE6FF', '#B4C8FA', '#86A5F2', '#4A78E6', '#1E40AF']; // one hue, light to dark = older
export const svcColor = name => (SVC_COLORS[String(name).toLowerCase()] || {}).stripe || '#888780';
const f1 = n => Math.round(n * 10) / 10;
export const fmt = n => Number(n).toLocaleString('en-US');

export function sparkline(vals, color, w = 132, h = 38) {
  if (!vals || vals.length < 2) return '';
  const min = Math.min(...vals), max = Math.max(...vals), span = max - min || 1, p = 4;
  const pts = vals.map((v, i) => [p + i * (w - 2 * p) / (vals.length - 1), h - p - (v - min) / span * (h - 2 * p)]);
  const last = pts[pts.length - 1];
  return '<svg class="spark" viewBox="0 0 ' + w + ' ' + h + '" aria-hidden="true"><polyline fill="none" stroke="' + color + '" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" points="'
    + pts.map(q => f1(q[0]) + ',' + f1(q[1])).join(' ') + '"/><circle cx="' + f1(last[0]) + '" cy="' + f1(last[1]) + '" r="4" fill="' + color + '" stroke="#fff" stroke-width="2"/></svg>';
}

function niceMax(v) {
  if (v <= 4) return 4;
  const pow = Math.pow(10, Math.floor(Math.log10(v))), m = v / pow;
  return (m <= 1 ? 1 : m <= 2 ? 2 : m <= 2.5 ? 2.5 : m <= 5 ? 5 : 10) * pow;
}

// Smooth line + soft area over categories. items: [{label, n}]
export function areaChart(items, color, unit) {
  const W = 640, H = 330, L = 40, R = 28, T = 28, B = 30, n = items.length;
  if (!n) return '<p class="muted">Nothing to show.</p>';
  const top = niceMax(Math.max(...items.map(i => i.n)));
  const x = i => n === 1 ? (L + W - R) / 2 : L + i * (W - L - R) / (n - 1), y = v => T + (1 - v / top) * (H - T - B);
  const pts = items.map((it, i) => [x(i), y(it.n)]);
  let d = 'M' + f1(pts[0][0]) + ' ' + f1(pts[0][1]);
  for (let i = 1; i < n; i++) { const mx = (pts[i - 1][0] + pts[i][0]) / 2; d += ' C' + f1(mx) + ' ' + f1(pts[i - 1][1]) + ' ' + f1(mx) + ' ' + f1(pts[i][1]) + ' ' + f1(pts[i][0]) + ' ' + f1(pts[i][1]); }
  const base = y(0);
  const grid = [0, 1, 2, 3, 4].map(k => { const v = top * k / 4, yy = y(v); return '<line x1="' + L + '" x2="' + (W - R) + '" y1="' + f1(yy) + '" y2="' + f1(yy) + '" stroke="#E6E6EA" stroke-width="1"/><text x="' + (L - 8) + '" y="' + f1(yy + 4) + '" text-anchor="end" class="ax">' + fmt(v) + '</text>'; }).join('');
  const maxI = items.reduce((b, it, i) => it.n > items[b].n ? i : b, 0), lastI = n - 1;
  const marks = items.map((it, i) => {
    const hot = i === lastI || i === maxI;
    return '<g><circle cx="' + f1(pts[i][0]) + '" cy="' + f1(pts[i][1]) + '" r="' + (hot ? 5.5 : 4.5) + '" fill="' + (i === lastI ? color : '#fff') + '" stroke="' + color + '" stroke-width="2.5"/>'
      + (hot ? '<text x="' + f1(pts[i][0]) + '" y="' + f1(pts[i][1] - 12) + '" text-anchor="middle" class="vl">' + fmt(it.n) + '</text>' : '')
      + '<circle cx="' + f1(pts[i][0]) + '" cy="' + f1(pts[i][1]) + '" r="15" fill="transparent"><title>' + esc(it.label) + ': ' + fmt(it.n) + ' ' + esc(unit) + '</title></circle></g>';
  }).join('');
  const xl = items.map((it, i) => (n > 8 && i % 2 !== (n - 1) % 2) ? '' : '<text x="' + f1(pts[i][0]) + '" y="' + (H - 8) + '" text-anchor="middle" class="ax">' + esc(it.label) + '</text>').join('');
  return '<svg class="chart" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="' + esc(unit) + ' per period">' + grid
    + '<path d="' + d + ' L' + f1(pts[n - 1][0]) + ' ' + f1(base) + ' L' + f1(pts[0][0]) + ' ' + f1(base) + ' Z" fill="' + color + '" fill-opacity=".10"/>'
    + '<path d="' + d + '" fill="none" stroke="' + color + '" stroke-width="2.6" stroke-linecap="round"/>' + marks + xl + '</svg>';
}

// Donut with a 2px surface gap between segments. segs: [{label, n, color}]
export function donut(segs, size, thick, big, small) {
  const total = segs.reduce((a, s) => a + s.n, 0), r = (size - thick) / 2, C = 2 * Math.PI * r, c = size / 2;
  let off = 0, out = '<circle cx="' + c + '" cy="' + c + '" r="' + r + '" fill="none" stroke="#ECECF0" stroke-width="' + thick + '"/>';
  if (total > 0) for (const s of segs) {
    if (s.n <= 0) continue;
    const len = Math.max(0.5, s.n / total * C - 2);
    out += '<circle cx="' + c + '" cy="' + c + '" r="' + r + '" fill="none" stroke="' + s.color + '" stroke-width="' + thick + '" stroke-dasharray="' + f1(len) + ' ' + f1(C - len) + '" stroke-dashoffset="' + f1(-off) + '" transform="rotate(-90 ' + c + ' ' + c + ')"><title>' + esc(s.label) + ': ' + fmt(s.n) + '</title></circle>';
    off += s.n / total * C;
  }
  return '<svg class="donut" viewBox="0 0 ' + size + ' ' + size + '" role="img" aria-label="' + esc(small) + '">' + out
    + '<text x="' + c + '" y="' + (c + 2) + '" text-anchor="middle" class="dbig">' + esc(big) + '</text><text x="' + c + '" y="' + (c + 20) + '" text-anchor="middle" class="dsm">' + esc(small) + '</text></svg>';
}

// One-value ring gauge. pct is 0..100.
export function ring(pct, color, size = 112, thick = 12) {
  const p = Math.max(0, Math.min(100, pct)), r = (size - thick) / 2, C = 2 * Math.PI * r, c = size / 2;
  return '<svg class="ring" viewBox="0 0 ' + size + ' ' + size + '" aria-hidden="true"><circle cx="' + c + '" cy="' + c + '" r="' + r + '" fill="none" stroke="#ECECF0" stroke-width="' + thick + '"/>'
    + (p > 0 ? '<circle cx="' + c + '" cy="' + c + '" r="' + r + '" fill="none" stroke="' + color + '" stroke-width="' + thick + '" stroke-linecap="round" stroke-dasharray="' + f1(Math.max(1, p / 100 * C)) + ' ' + f1(C) + '" transform="rotate(-90 ' + c + ' ' + c + ')"/>' : '')
    + '<text x="' + c + '" y="' + (c + 8) + '" text-anchor="middle" class="rbig">' + Math.round(p) + '%</text></svg>';
}

// Horizontal bars with the value printed at the end of each.
export function hbars(items, color) {
  const list = items.filter(i => i.n > 0), max = Math.max(1, ...list.map(i => i.n));
  return list.map(i => '<div class="hb"><span class="hl">' + esc(i.label) + '</span><span class="tr"><span class="fl" style="width:' + Math.max(2, Math.round(i.n / max * 100)) + '%;background:' + (i.color || color) + '"></span></span><span class="v">' + fmt(i.n) + '</span></div>').join('')
    || '<p class="muted">Nothing to show.</p>';
}

// Big numbers per part with one thin share bar under them (for a whole split in a few parts).
export function split(segs) {
  const total = segs.reduce((a, s) => a + s.n, 0) || 1;
  return '<div class="sp">' + segs.map(s => '<div class="spi"><b>' + fmt(s.n) + '</b><span><i style="background:' + s.color + '"></i>' + esc(s.label) + ' <em>' + Math.round(s.n / total * 100) + '%</em></span></div>').join('') + '</div>'
    + '<div class="stk" role="img" aria-label="Share of total">' + segs.filter(s => s.n > 0).map(s => '<span style="flex:' + s.n + ';background:' + s.color + '" title="' + esc(s.label) + ': ' + fmt(s.n) + '"></span>').join('') + '</div>';
}
