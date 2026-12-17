// Detect where the app runs.
//  - 'claude': inside a claude.ai Artifact → shared db + Google Calendar via the viewer's connector
//  - 'web'   : plain website (GitHub Pages) → localStorage + Google sign-in with own Client ID
(function (global) {
  'use strict';
  const P = { mode: 'web', db: null, mcp: null, dl: null, assets: null, user: null };
  P.ready = (async () => {
    if (!global.claude || typeof claude.use !== 'function') return P;
    const safe = n => claude.use(n).catch(() => null);
    const [db, mcp, dl, assets] = await Promise.all([safe('db'), safe('mcp'), safe('downloads'), safe('assets')]);
    P.db = db; P.mcp = mcp; P.dl = dl; P.assets = assets;
    if (db || mcp) P.mode = 'claude';
    return P;
  })();
  global.Platform = P;
})(window);
