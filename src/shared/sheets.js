import { SERVICE_ACCOUNT_EMAIL, SHEET_ID } from '../config.js';

export async function getGoogleToken(privateKeyB64) {
  const now = Math.floor(Date.now() / 1000);
  const b64url = obj => btoa(JSON.stringify(obj)).replace(/=/g,'').replace(/\+/g,'-').replace(/\//g,'_');
  const unsigned = `${b64url({alg:'RS256',typ:'JWT'})}.${b64url({
    iss: SERVICE_ACCOUNT_EMAIL,
    scope: 'https://www.googleapis.com/auth/spreadsheets',
    aud: 'https://oauth2.googleapis.com/token',
    exp: now + 3600, iat: now,
  })}`;
  const binaryKey = Uint8Array.from(atob(privateKeyB64), c => c.charCodeAt(0));
  const cryptoKey = await crypto.subtle.importKey('pkcs8', binaryKey, {name:'RSASSA-PKCS1-v1_5',hash:'SHA-256'}, false, ['sign']);
  const sig = await crypto.subtle.sign('RSASSA-PKCS1-v1_5', cryptoKey, new TextEncoder().encode(unsigned));
  const sigB64 = btoa(String.fromCharCode(...new Uint8Array(sig))).replace(/=/g,'').replace(/\+/g,'-').replace(/\//g,'_');
  const res = await fetch('https://oauth2.googleapis.com/token', {
    method:'POST', headers:{'Content-Type':'application/x-www-form-urlencoded'},
    body:`grant_type=urn%3Aietf%3Aparams%3Aoauth%3Agrant-type%3Ajwt-bearer&assertion=${unsigned}.${sigB64}`,
  });
  const data = await res.json();
  if (!data.access_token) throw new Error('Token error: ' + JSON.stringify(data));
  return data.access_token;
}

export async function getSheetData(token, sheetName) {
  const url = `https://sheets.googleapis.com/v4/spreadsheets/${SHEET_ID}/values/${encodeURIComponent(sheetName)}`;
  const res = await fetch(url, {headers:{Authorization:`Bearer ${token}`}});
  const data = await res.json();
  if (data.error) throw new Error('Sheet error: ' + JSON.stringify(data.error));
  return data.values || [];
}

export async function appendRow(token, values) {
  const url = `https://sheets.googleapis.com/v4/spreadsheets/${SHEET_ID}/values/Infinity%20List!A:M:append?valueInputOption=USER_ENTERED&insertDataOption=INSERT_ROWS`;
  const res = await fetch(url, {
    method:'POST', headers:{Authorization:`Bearer ${token}`, 'Content-Type':'application/json'},
    body: JSON.stringify({values:[values]}),
  });
  const data = await res.json();
  if (data.error) throw new Error('Append error: ' + JSON.stringify(data.error));
  return data;
}

export async function updateUserRow(token, rowIndex, username, password, agentMatch, office) {
  const url = `https://sheets.googleapis.com/v4/spreadsheets/${SHEET_ID}/values/USERS!A${rowIndex+2}:D${rowIndex+2}?valueInputOption=USER_ENTERED`;
  const res = await fetch(url, {
    method:'PUT', headers:{Authorization:`Bearer ${token}`, 'Content-Type':'application/json'},
    body: JSON.stringify({values:[[username, password, agentMatch, office]]}),
  });
  const data = await res.json();
  if (data.error) throw new Error('Update error: ' + JSON.stringify(data.error));
  return data;
}

export function parseRows(rows) {
  if (!rows || rows.length < 2) return [];
  const hdrs = rows[0].map(h => (h||'').toString().trim().toLowerCase());
  return rows.slice(1).map(row => {
    const obj = {};
    hdrs.forEach((h,i) => { obj[h] = (row[i]||'').toString().trim(); });
    return obj;
  });
}
