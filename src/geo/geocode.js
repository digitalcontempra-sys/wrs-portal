import { sleep } from '../shared/util.js';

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
  a = a.replace(/^[A-Za-z]\s+(?=\d)/, '');            // unit letter before the number ("A 278 Harbison")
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


// Looks one address up on OpenStreetMap's Nominatim, trying each variant until one is found.
// Returns {lat,lng} | {none:true} | {retry:true}.
export async function geocodeAddress(address) {
  const variants = geoVariants(address);
  let why = 'No match in OpenStreetMap';
  for (let k = 0; k < variants.length; k++) {
    if (k > 0) await sleep(1100); // Nominatim allows 1 request per second
    try {
      const u = 'https://nominatim.openstreetmap.org/search?format=jsonv2&limit=1&countrycodes=ca'
        + '&addressdetails=1&viewbox=-102.2,53.5,-94.5,48.9&q=' + encodeURIComponent(variants[k].q);
      const r = await fetch(u, {headers: {
        'User-Agent': 'wrs-portal/1.0 (Estate Signs HD realtor portal; wrs-portal.digitalcontempra.workers.dev)',
        'Accept-Language': 'en',
      }});
      if (!r.ok) return {retry: true};
      const j = await r.json();
      if (!Array.isArray(j) || !j.length) continue;
      const dn = String(j[0].display_name || '').split(',').slice(0, 2).join(',').slice(0, 80);
      if (variants[k].wide && !(j[0].address && j[0].address.house_number)) { why = 'Only a street match outside Winnipeg: ' + dn; continue; }
      if (Number(j[0].place_rank) < 26) { why = 'Match too vague: ' + dn; continue; } // parks, bridges, suburbs: too vague to trust
      const lat = parseFloat(j[0].lat), lng = parseFloat(j[0].lon);
      if (isFinite(lat) && isFinite(lng)) return {lat, lng};
    } catch (e) {
      return {retry: true};
    }
  }
  return {none: true, why};
}
