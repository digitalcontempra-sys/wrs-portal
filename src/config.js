export const SHEET_ID = '1qfNl8FndjffA1mx7Sx0ZlvDgTkcJh74viTnuhgLZRMw';
export const SERVICE_ACCOUNT_EMAIL = 'wrs-portal-reader@whererealtorssho-1728420615555.iam.gserviceaccount.com';
export const CACHE_TTL = 300; // 5 minutes in seconds
export const SESSION_TTL = 86400;   // login lasts 24 h
export const MAX_LOGIN_FAILS = 10;  // failed logins allowed per IP...
export const LOGIN_WINDOW = 900;    // ...within 15 minutes
export const SERVICES = ['For Sale','Sold','Fix','Add','Change','Remove','For Rent','Sold w/ Post','Delivery / Pickup','Miscellaneous'];


export const SVC_COLORS = {
  'add':               {stripe:'#639922',label:'#3B6D11'},
  'remove':            {stripe:'#E24B4A',label:'#A32D2D'},
  'for sale':          {stripe:'#378ADD',label:'#185FA5'},
  'sold':              {stripe:'#7F77DD',label:'#534AB7'},
  'fix':               {stripe:'#EF9F27',label:'#854F0B'},
  'change':            {stripe:'#EF9F27',label:'#854F0B'},
  'for rent':          {stripe:'#1D9E75',label:'#0F6E56'},
  'sold w/ post':      {stripe:'#7F77DD',label:'#534AB7'},
  'delivery / pickup': {stripe:'#888780',label:'#5F5E5A'},
  'miscellaneous':     {stripe:'#888780',label:'#5F5E5A'},
};
