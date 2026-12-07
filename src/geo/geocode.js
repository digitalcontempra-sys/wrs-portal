import { geoVariants } from '../shared/geovariants.js';
import { sleep } from '../shared/util.js';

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
