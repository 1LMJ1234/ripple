'use strict';

// Select only cookies that apply to the target host/path. Array ordering is not
// a freshness signal; narrower scope and canonical field priority are stable.
function scopedCookies(cookies, target) {
  const url = new URL(target), now = Date.now() / 1000;
  return (cookies || []).filter(c => {
    const domain = String(c.domain || '').replace(/^\./, '').toLowerCase();
    const path = c.path || '/';
    return c.value && domain && (url.hostname === domain || (!c.hostOnly && url.hostname.endsWith('.' + domain)))
      && (url.pathname === path || url.pathname.startsWith(path.endsWith('/') ? path : path + '/'))
      && (!c.secure || url.protocol === 'https:') && (!c.expirationDate || c.expirationDate > now);
  }).sort((a,b) => String(b.domain).replace(/^\./,'').length - String(a.domain).replace(/^\./,'').length
    || (b.path || '/').length - (a.path || '/').length
    || String(a.value).localeCompare(String(b.value)));
}
function pickCookie(cookies, names) {
  for (const name of names) { const value = cookies.find(c => c.name.toLowerCase() === name.toLowerCase()); if (value) return value; }
  return null;
}
module.exports = { scopedCookies, pickCookie };
