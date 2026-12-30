/* yearbook config — connects Vercel frontend to Render free backend.
   How it works:
   - If API_BASE is set, all /api/* calls go to that Render URL (shared DB)
   - If empty, same-origin logic is used (Vercel functions or local-server.js)
   You can override quickly in browser console: localStorage.setItem('yb-api-base','https://your-app.onrender.com'); location.reload();
*/
(function(){
  var DEFAULT_RENDER_URL = 'https://kucomputersci2026-api.onrender.com'; // <— PUT YOUR RENDER URL HERE e.g. https://computersci2026-api.onrender.com
  var STORED = '';
  try { STORED = localStorage.getItem('yb-api-base') || ''; } catch(e){}
  window.YB_CONFIG = {
    API_BASE: (STORED || DEFAULT_RENDER_URL || '').replace(/\/+$/,'')
  };
  // Log for debugging on hosted version
  if (window.YB_CONFIG.API_BASE) {
    console.log('[YB] Using remote API base:', window.YB_CONFIG.API_BASE);
  }
})();

