// One line of the SIGNS cache, built by the Apps Script (so the Worker never has to parse thousands of rows):
// "<status>\t<days>\t<service lowercase>\t<search text lowercase>\t<csv row>\t<JSON [date,address,service,agent,office]>"
const clean = v => (v == null ? '' : String(v)).replace(/[\t\r\n]+/g, ' ').trim();
const csvCell = v => {
  let s = v == null ? '' : String(v);
  if (/^[=+\-@]/.test(s)) s = "'" + s; // a spreadsheet would run these as formulas
  return /[",]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
};
export function signLine(status, days, date, address, service, agent, office) {
  const c = [date, address, service, agent, office].map(clean);
  const csv = [status === 'queue' ? 'In queue' : 'On site', days, c[0], c[1], c[2], c[3], c[4]].map(csvCell).join(',');
  return [status, days, c[2].toLowerCase(), (c[1] + ' ' + c[3] + ' ' + c[4] + ' ' + c[2]).toLowerCase(), csv, JSON.stringify(c)].join('\t');
}
