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

// Columns with the value printed above each one. The last item is the period in progress (drawn lighter).
// Rounded gradient columns with the value on top. items: [{label, n, color?, sub?}]. opt.live (default true): the last column is
// "in progress" (lighter, dashed). opt.color: each column has its own colour. opt.sub: a small text under the value (e.g. a share).
const mix = (hex, t) => '#' + [1, 3, 5].map(k => Math.round(parseInt(hex.slice(k, k + 2), 16) * (1 - t) + 255 * t).toString(16).padStart(2, '0')).join('');
export function columnChart(items, unit, opt = {}) {
  const live0 = opt.live !== false, sub = !!opt.sub;
  const W = 640, L = 38, R = 10, T = sub ? 38 : 18, B = sub ? 44 : 30, H = (opt.h || 240) + B, n = items.length;
  if (!n) return '<p class="muted">Nothing to show.</p>';
  const top = niceMax(Math.max(...items.map(i => i.n))), slot = (W - L - R) / n, bw = Math.min(34, slot * 0.62), y = v => T + (1 - v / top) * (H - T - B);
  const grid = [0, 1, 2, 3, 4].map(k => { const v = top * k / 4, yy = y(v); return '<line x1="' + L + '" x2="' + (W - R) + '" y1="' + f1(yy) + '" y2="' + f1(yy) + '" stroke="#E6E6EA" stroke-width="1"' + (k ? ' stroke-dasharray="3 4"' : '') + '/><text x="' + (L - 8) + '" y="' + f1(yy + 4) + '" text-anchor="end" class="ax">' + fmt(v) + '</text>'; }).join('');
  const defs = opt.color ? items.map((it, i) => '<linearGradient id="cg' + i + '" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="' + mix(it.color, 0.22) + '"/><stop offset="1" stop-color="' + it.color + '"/></linearGradient>').join('')
    : '<linearGradient id="colg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#4A78E6"/><stop offset="1" stop-color="#1D4ED8"/></linearGradient>';
  const cols = items.map((it, i) => {
    const cx = L + slot * i + slot / 2, h = Math.max(2, (H - B) - y(it.n)), x0 = cx - bw / 2, y0 = H - B - h, r = Math.min(7, bw / 2, h), live = live0 && i === n - 1;
    const path = 'M' + f1(x0) + ' ' + f1(H - B) + 'V' + f1(y0 + r) + 'Q' + f1(x0) + ' ' + f1(y0) + ' ' + f1(x0 + r) + ' ' + f1(y0) + 'H' + f1(x0 + bw - r) + 'Q' + f1(x0 + bw) + ' ' + f1(y0) + ' ' + f1(x0 + bw) + ' ' + f1(y0 + r) + 'V' + f1(H - B) + 'Z';
    const words = String(it.label).split(' '), lines = words.length > 1 && String(it.label).length > 9 ? [words.slice(0, Math.ceil(words.length / 2)).join(' '), words.slice(Math.ceil(words.length / 2)).join(' ')] : [String(it.label)];
    const small = lines.some(l => l.length > 11) ? ' style="font-size:10px"' : '';
    return '<g><path d="' + path + '" fill="' + (live ? '#B4C8FA' : opt.color ? 'url(#cg' + i + ')' : 'url(#colg)') + '"' + (live ? ' stroke="#4A78E6" stroke-width="1.5" stroke-dasharray="4 3"' : '') + '><title>' + esc(it.label) + (live ? ' (in progress)' : '') + ': ' + fmt(it.n) + ' ' + esc(unit) + (it.sub ? ' (' + esc(it.sub) + ')' : '') + '</title></path>'
      + '<text x="' + f1(cx) + '" y="' + f1(y0 - (sub ? 21 : 7)) + '" text-anchor="middle" class="vl">' + fmt(it.n) + '</text>'
      + (sub ? '<text x="' + f1(cx) + '" y="' + f1(y0 - 7) + '" text-anchor="middle" class="ax">' + esc(it.sub || '') + '</text>' : '')
      + lines.map((l, k) => '<text x="' + f1(cx) + '" y="' + (H - B + 17 + k * 13) + '" text-anchor="middle" class="ax"' + small + '>' + esc(l) + '</text>').join('') + '</g>';
  }).join('');
  return '<svg class="chart" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="' + esc(unit) + (opt.aria ? ' ' + esc(opt.aria) : ' per week') + '"><defs>' + defs + '</defs>' + grid + cols + '</svg>';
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

// Thick bars with no track; the number and the share sit right at the end of each bar. items: [{label, n, color}]
export function serviceBars(items, total) {
  const list = items.filter(i => i.n > 0), max = Math.max(1, ...list.map(i => i.n));
  return '<div class="sb">' + (list.map(i => '<div class="sbr"><span class="sbl">' + esc(i.label) + '</span><span class="sbt"><span class="sbf" style="width:' + Math.max(1, Math.round(i.n / max * 74)) + '%;background:' + i.color + '"></span><span class="sbv"><b>' + fmt(i.n) + '</b>' + (total ? ' <em>' + Math.round(i.n / total * 100) + '%</em>' : '') + '</span></span></div>').join('')
    || '<p class="muted">Nothing to show.</p>') + '</div>';
}

// Big numbers per part with one thin share bar under them (for a whole split in a few parts).
export function split(segs) {
  const total = segs.reduce((a, s) => a + s.n, 0) || 1;
  return '<div class="sp">' + segs.map(s => '<div class="spi"><b>' + fmt(s.n) + '</b><span><i style="background:' + s.color + '"></i>' + esc(s.label) + ' <em>' + Math.round(s.n / total * 100) + '%</em></span></div>').join('') + '</div>'
    + '<div class="stk" role="img" aria-label="Share of total">' + segs.filter(s => s.n > 0).map(s => '<span style="flex:' + s.n + ';background:' + s.color + '" title="' + esc(s.label) + ': ' + fmt(s.n) + '"></span>').join('') + '</div>';
}
