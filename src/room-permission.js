'use strict';
// Only the foreground player document may request a microphone. Arm it for
// one explicit click, never for a remote page, a subframe, video or display.
module.exports = function roomPermission(session, getWindow, documentURL, now = Date.now) {
  let armed = null, until = 0;
  const local = url => String(url || '').split(/[?#]/)[0] === documentURL;
  function front(wc) {
    const win = getWindow();
    return !!wc && !!win && !win.isDestroyed() && win.webContents === wc &&
      !wc.isDestroyed() && win.isVisible() && win.isFocused() && local(wc.getURL());
  }
  function revoke() { armed = null; until = 0; }
  function arm(wc, active) {
    revoke();
    if (!active || !front(wc)) return false;
    armed = wc; until = now() + 7000;
    return true;
  }
  function valid(wc, details) {
    return armed === wc && now() < until && front(wc) && details?.isMainFrame === true &&
      (!details.requestingUrl || local(details.requestingUrl));
  }
  // Keep existing desktop capabilities independent of the short mic grant.
  const desktop = new Set(['clipboard-sanitized-write', 'clipboard-read', 'deprecated-sync-clipboard-read',
    'fullscreen', 'pointerLock', 'keyboardLock', 'notifications', 'speaker-selection', 'window-management']);
  function other(wc, permission, details) {
    if (permission === 'local-fonts') return front(wc) && details?.isMainFrame === true &&
      (!details.requestingUrl || local(details.requestingUrl));
    const win = getWindow();
    return desktop.has(permission) && details?.isMainFrame === true && !!win && !win.isDestroyed() &&
      win.webContents === wc && !wc.isDestroyed() && local(wc.getURL());
  }
  session.setPermissionCheckHandler((wc, permission, origin, details) => {
    if (permission !== 'media') return other(wc, permission, details);
    return details?.mediaType === 'audio' && valid(wc, details);
  });
  session.setPermissionRequestHandler((wc, permission, respond, details) => {
    if (permission !== 'media') return respond(other(wc, permission, details));
    const types = details?.mediaTypes;
    const ok = valid(wc, details) && local(details.requestingUrl) &&
      Array.isArray(types) && types.length === 1 && types[0] === 'audio';
    if (ok) revoke();
    respond(ok);
  });
  return {arm, revoke};
};
