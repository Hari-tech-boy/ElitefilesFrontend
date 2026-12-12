// ============================================================================
// EliteFiles | Check the production build before it is deployed
// ============================================================================
// What: stops the build with an error when the deployed site could not reach
//       the backend:
//       1. a .js file of the finished build (dist/elitefiles/browser) still
//          contains a placeholder host (API_HOST / SITE_HOST from
//          src/environments/environment.prod.ts) or a localhost address
//       2. vercel.json's Content-Security-Policy still has a placeholder, or
//          its connect-src does not allow the API host of environment.prod.ts
//          (https:// for the API, wss:// for Socket.io) — the browser would
//          then block every API call and socket of the deployed site
// Why: such a site builds fine; the print shop would see "No connection" only
//       after the deploy. Better to fail here.
// How: `npm run build` = `ng build` and then this script.
// ============================================================================
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// The frontend folder (this script lives in frontend/scripts/)
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const dir = path.resolve(process.argv[2] ?? path.join(root, 'dist/elitefiles/browser'));
const BAD = [
  { pattern: /https?:\/\/(?:API_HOST|SITE_HOST)\b/, why: 'a placeholder host is still in src/environments/environment.prod.ts' },
  { pattern: /https?:\/\/(?:localhost|127\.0\.0\.1)(?::\d+)?/, why: 'a localhost address is in the production build' },
];

/** Lists every .js / .mjs file under `folder` (the build has a few dozen). */
function jsFiles(folder) {
  return fs.readdirSync(folder, { withFileTypes: true }).flatMap(entry => {
    const full = path.join(folder, entry.name);
    if (entry.isDirectory()) return jsFiles(full);
    return /\.m?js$/.test(entry.name) ? [full] : [];
  });
}

if (!fs.existsSync(dir)) {
  console.error(`check-prod-build: no build found at ${dir}`);
  process.exit(1);
}
const problems = [];
for (const file of jsFiles(dir)) {
  // The pdf.js worker is a copied library file, not our code
  if (path.basename(file) === 'pdf.worker.min.mjs') continue;
  const text = fs.readFileSync(file, 'utf8');
  for (const { pattern, why } of BAD) {
    const hit = text.match(pattern);
    if (hit) problems.push(`${path.relative(dir, file)}: "${hit[0]}" (${why})`);
  }
}
problems.push(...cspProblems());
if (problems.length) {
  console.error('check-prod-build: this build cannot reach the backend:');
  problems.forEach(p => console.error('  - ' + p));
  console.error('Fill API_HOST and SITE_HOST in src/environments/environment.prod.ts and the same API_HOST in vercel.json, then build again.');
  process.exit(1);
}
console.log('check-prod-build: ok (no placeholder or localhost address; vercel.json allows the API host)');

/**
 * What: compares vercel.json's Content-Security-Policy with the API host in
 * environment.prod.ts (const API_ORIGIN = 'https://…'). Returns the problems
 * found (empty list = fine).
 */
function cspProblems() {
  const found = [];
  const envText = fs.readFileSync(path.join(root, 'src/environments/environment.prod.ts'), 'utf8');
  const apiHost = envText.match(/API_ORIGIN\s*=\s*'https:\/\/([^'/]+)'/)?.[1];
  if (!apiHost) found.push("environment.prod.ts: API_ORIGIN must look like 'https://api.example.in'");
  const vercel = JSON.parse(fs.readFileSync(path.join(root, 'vercel.json'), 'utf8'));
  const csp = (vercel.headers ?? []).flatMap(h => h.headers ?? [])
    .find(h => h.key.toLowerCase() === 'content-security-policy')?.value ?? '';
  if (/\b(?:API_HOST|SITE_HOST)\b/.test(csp)) found.push('vercel.json: Content-Security-Policy still has a placeholder host');
  const connect = (csp.split(';').map(s => s.trim()).find(s => s.startsWith('connect-src')) ?? '').split(/\s+/);
  if (apiHost && apiHost !== 'API_HOST' && !(connect.includes(`https://${apiHost}`) && connect.includes(`wss://${apiHost}`))) {
    found.push(`vercel.json: connect-src must list https://${apiHost} and wss://${apiHost}`);
  }
  return found;
}
