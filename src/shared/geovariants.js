// Turn the address typed in the Sheet into searches Nominatim understands.
// Returns a few variants, best first; the caller stops at the first one that finds a place.
export const STREET_TYPES = {cres:'Crescent', crescent:'Crescent', rd:'Road', ave:'Avenue', av:'Avenue', dr:'Drive', st:'Street', blvd:'Boulevard',
  pl:'Place', ct:'Court', cir:'Circle', pkwy:'Parkway', hwy:'Highway', ln:'Lane', terr:'Terrace', ter:'Terrace', trl:'Trail', sq:'Square', bay:'Bay', way:'Way', row:'Row'};
export const DIRS = {n:'North', s:'South', e:'East', w:'West'};
export const AREA_HINTS = {ek:'East Kildonan', wk:'West Kildonan', sj:'St. James', sb:'St. Boniface', sv:'St. Vital', nk:'North Kildonan', fw:'Fort Garry', fg:'Fort Garry', tx:'Transcona'};
export function geoVariants(address) {
  const raw = String(address || '').replace(/\s+/g, ' ').trim();
  const hintM = raw.match(/\(([^)]*)\)/);
  const hintRaw = hintM ? hintM[1].trim() : '';
  const hint = AREA_HINTS[hintRaw.toLowerCase()] || hintRaw;
  let a = raw.replace(/\([^)]*\)/g, ' ').replace(/\s+/g, ' ').trim();
  a = a.replace(/^#\s*/, '');                       // "# 9-1424 Dakota"
  a = a.replace(/^[A-Za-z]\s+(?=\d)/, '');            // unit letter before the number ("A 278 Harbison")
  a = a.replace(/^\d+[A-Za-z]?\s*-\s*(?=\d)/, '');     // unit before the house number ("20-414 Main Street", "9-1424 Dakota")
  a = a.replace(/(\d+)\s*\/\s*\d+/, '$1');          // "181/183 Wordsworth" -> "181 Wordsworth"
  const stripNoise = t => t.replace(/[.,]/g, '').trim();
  let tokens = a.split(' ').map(stripNoise).filter(Boolean);
  // a lone direction letter at the end ("148 McMeans E") becomes a word
  let dir = '';
  if (tokens.length > 2 && DIRS[tokens[tokens.length - 1].toLowerCase()]) dir = DIRS[tokens.pop().toLowerCase()];
  // the last word is a street type when it is a known abbreviation ("22 oakmont cres")
  const last = tokens.length > 2 ? tokens[tokens.length - 1].toLowerCase() : '';
  const expanded = tokens.slice();
  if (STREET_TYPES[last]) expanded[expanded.length - 1] = STREET_TYPES[last];
  const street = expanded.join(' ') + (dir ? ' ' + dir : '');
  const noDir = expanded.join(' ');
  const place = /manitoba|\bmb\b/i.test(street) ? ', Canada' : (/winnipeg/i.test(street) ? ', Manitoba, Canada' : ', Winnipeg, Manitoba, Canada');
  const out = [street + place];
  if (hint) out.push(noDir + ', ' + hint + ', Winnipeg, Manitoba, Canada');
  if (dir) out.push(noDir + place);
  // Last resort: the rest of Manitoba (Headingley, East St. Paul, Springfield...). Marked wide so the
  // caller only trusts it when the result has the exact house number.
  const wide = (/manitoba|\bmb\b/i.test(street) ? street : street + ', Manitoba, Canada');
  const list = [...new Set(out)].slice(0, 3).map(q => ({q, wide: false}));
  if (!list.some(v => v.q === wide)) list.push({q: wide, wide: true});
  return list;
}
