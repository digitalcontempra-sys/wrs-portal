// Time and date in Winnipeg. Self-contained on purpose: the dashboard also sends this function's source to the browser
// so the clock card keeps ticking without another request.
export function clockParts(ms) {
  const p = {};
  new Intl.DateTimeFormat('en-US', {timeZone: 'America/Winnipeg', hour: 'numeric', minute: '2-digit', hour12: true, weekday: 'long', month: 'numeric', day: 'numeric', year: 'numeric'})
    .formatToParts(new Date(ms)).forEach(function (x) { p[x.type] = x.value; });
  const MON = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  const y = +p.year, m = +p.month, d = +p.day, t = Date.UTC(y, m - 1, d), dow = new Date(t).getUTCDay();
  const doy = Math.round((t - Date.UTC(y, 0, 1)) / 86400000) + 1, len = (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0 ? 366 : 365;
  const th = t + (4 - (dow || 7)) * 86400000;                                           // ISO week: the week holding this Thursday
  const wk = Math.ceil(((th - Date.UTC(new Date(th).getUTCFullYear(), 0, 1)) / 86400000 + 1) / 7);
  return {time: p.hour + ':' + p.minute, ampm: p.dayPeriod || '', weekday: p.weekday, date: MON[m - 1] + ' ' + d + ', ' + y, week: wk, left: len - doy, year: y};
}
