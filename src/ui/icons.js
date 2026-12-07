// Icons: simple 24x24 outline paths, drawn inline so the page needs no external files.
export const ICONS = {
  pin:     '<path d="M12 21s-7-5.6-7-11a7 7 0 0 1 14 0c0 5.4-7 11-7 11z"/><circle cx="12" cy="10" r="2.5"/>',
  home:    '<path d="M4 11l8-7 8 7"/><path d="M6 10v10h12V10"/><path d="M10 20v-5h4v5"/>',
  sign:    '<rect x="4" y="3" width="16" height="9" rx="2"/><path d="M12 12v9"/><path d="M8 21h8"/>',
  badge:   '<circle cx="12" cy="12" r="9"/><path d="M8 12.5l3 3 5-6"/>',
  wrench:  '<path d="M14.5 6.5a4 4 0 0 0 4.9 4.9L20 12l-3 3-1-1-8.5 8.5a2 2 0 0 1-3-3L13 11l-1-1 3-3z"/>',
  plus:    '<path d="M12 5v14M5 12h14"/>',
  clip:    '<path d="M20 11.5l-8 8a5 5 0 0 1-7-7l8.5-8.5a3.3 3.3 0 0 1 4.7 4.7L9.7 17.2a1.7 1.7 0 0 1-2.4-2.4l7.4-7.4"/>',
  minus:   '<circle cx="12" cy="12" r="9"/><path d="M8 12h8"/>',
  swap:    '<path d="M4 9h13l-3-3M20 15H7l3 3"/>',
  key:     '<circle cx="8" cy="15" r="4"/><path d="M11 12l9-9M16 7l3 3"/>',
  truck:   '<path d="M3 6h11v10H3zM14 9h4l3 3v4h-7"/><circle cx="7" cy="18" r="2"/><circle cx="17" cy="18" r="2"/>',
  dots:    '<circle cx="12" cy="12" r="9"/><path d="M8 12h.01M12 12h.01M16 12h.01"/>',
  user:    '<circle cx="12" cy="8" r="4"/><path d="M4 21c0-4 3.5-6 8-6s8 2 8 6"/>',
  building:'<rect x="5" y="3" width="14" height="18" rx="2"/><path d="M9 7h2M13 7h2M9 11h2M13 11h2M10 21v-4h4v4"/>',
  calendar:'<rect x="4" y="5" width="16" height="15" rx="2"/><path d="M4 10h16M9 3v4M15 3v4"/>',
  check:   '<path d="M5 12.5l4.5 4.5L19 7"/>',
  clock:   '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  search:  '<circle cx="11" cy="11" r="7"/><path d="M16.5 16.5L21 21"/>',
  logout:  '<path d="M14 4h5a1 1 0 0 1 1 1v14a1 1 0 0 1-1 1h-5"/><path d="M10 8l-4 4 4 4M6 12h10"/>',
  layers:  '<path d="M12 3l9 5-9 5-9-5z"/><path d="M3 13l9 5 9-5"/>',
  map:     '<path d="M9 4L3 6v14l6-2 6 2 6-2V4l-6 2z"/><path d="M9 4v14M15 6v14"/>',
  alert:   '<circle cx="12" cy="12" r="9"/><path d="M12 7.5v5M12 16h.01"/>',
  x:       '<path d="M6 6l12 12M18 6L6 18"/>',
  note:    '<path d="M5 4h14v12l-5 5H5z"/><path d="M14 21v-5h5M8 9h8M8 13h4"/>',
};
export const SVC_ICONS = {
  'add':'plus', 'remove':'minus', 'for sale':'sign', 'sold':'badge', 'fix':'wrench', 'change':'swap',
  'for rent':'key', 'sold w/ post':'badge', 'delivery / pickup':'truck', 'miscellaneous':'dots',
};

export function icon(name, cls) {
  return '<svg class="ic' + (cls ? ' ' + cls : '') + '" viewBox="0 0 24 24" aria-hidden="true">' + (ICONS[name] || '') + '</svg>';
}

// Current date/time in Manitoba (America/Winnipeg), rendered on the server so the page
// never flashes empty; the browser then keeps it ticking.
export function winnipegNow() {
  const d = new Date();
  const f = (o) => new Intl.DateTimeFormat('en-US', Object.assign({timeZone: 'America/Winnipeg'}, o)).format(d);
  return {
    time:    f({hour: 'numeric', minute: '2-digit', hour12: true}),
    weekday: f({weekday: 'long'}),
    date:    f({month: 'short', day: 'numeric', year: 'numeric'}),
    tz:      (f({timeZoneName: 'short'}).match(/[A-Z]{2,5}$/) || [''])[0],
  };
}

export function initials(name) {
  const p = String(name || '').trim().split(/\s+/).filter(Boolean);
  if (!p.length) return '?';
  return (p[0][0] + (p.length > 1 ? p[p.length - 1][0] : '')).toUpperCase();
}
