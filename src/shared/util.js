export function today() {
  // Manitoba date, e.g. "Dec 4 2026" (same shape the Sheet already uses)
  const p = new Intl.DateTimeFormat('en-US',{timeZone:'America/Winnipeg',month:'short',day:'numeric',year:'numeric'}).formatToParts(new Date());
  const g = t => (p.find(x => x.type === t) || {}).value;
  return `${g('month')} ${g('day')} ${g('year')}`;
}

export function normAddr(a) { return String(a || '').toLowerCase().replace(/\s+/g, ' ').trim(); }
export const sleep = (ms) => new Promise(r => setTimeout(r, ms));
