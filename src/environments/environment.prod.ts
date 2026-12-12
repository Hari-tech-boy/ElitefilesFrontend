// ============================================================================
// EliteFiles | Environment Configuration — Production
// ============================================================================
// What: the addresses the deployed site uses. `ng build` (production is the
//       default configuration) swaps this file in for environment.ts
//       (angular.json -> configurations.production.fileReplacements).
// Before deploying: replace API_HOST with the backend's host name and
//       SITE_HOST with the site's host name. Use the same API_HOST in
//       vercel.json (Content-Security-Policy connect-src, https:// and wss://).
// Use two names under ONE domain you own, e.g. SITE_HOST = elitefiles.in
//       (custom domain on Vercel) and API_HOST = api.elitefiles.in (custom
//       domain on Railway). The free platform names (*.vercel.app and
//       *.up.railway.app) are two different "sites" to the browser: the
//       httpOnly refresh cookie (SameSite=Strict) is then never sent, so every
//       reload logs the owner out. Platform names are fine only for a quick
//       smoke test.
// Safety net: `npm run build` runs scripts/check-prod-build.mjs, which stops
//       the build while a placeholder or a localhost address is left here.
// ============================================================================
const API_ORIGIN = 'https://API_HOST';

export const environment = {
  production: true,
  apiUrl: `${API_ORIGIN}/api`,
  socketUrl: API_ORIGIN,
  frontendUrl: 'https://SITE_HOST',
};
