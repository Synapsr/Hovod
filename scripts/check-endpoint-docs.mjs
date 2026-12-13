#!/usr/bin/env node
/**
 * Cross-check the documented API endpoints against the Fastify routes.
 *
 * Extracts every `app.<method>('<path>')` from apps/api/src/routes/*.ts, and
 * from the MCP endpoint and OAuth server (apps/api/src/mcp/, apps/api/src/oauth/,
 * where a route path may be a named constant), and reports:
 *   - routes that appear in no documentation file  (undocumented)
 *   - paths documented that no route serves        (stale)
 *
 * Docs scanned: docs/api-reference.md, docs/uploads.md, README.md.
 *
 * Usage: node scripts/check-endpoint-docs.mjs
 * Exit code 1 when a route is undocumented or a documented path does not exist.
 */
import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const routesDir = path.join(root, 'apps/api/src/routes');
/** Route modules outside routes/ (scanned recursively when present). */
const extraDirs = ['apps/api/src/mcp', 'apps/api/src/oauth'].map((dir) => path.join(root, dir));

const ROUTE_RE = /\.(get|post|put|patch|delete)\s*(?:<[\s\S]*?>)?\s*\(\s*['"`]([^'"`]+)['"`]/g;
/** `app.post(MCP_PATH, …)` or `app.post(OAUTH_PATHS.TOKEN, …)`: a path held in a constant of the scanned modules. */
const CONST_ROUTE_RE = /\bapp\.(get|post|put|patch|delete)\s*(?:<[\s\S]*?>)?\s*\(\s*([A-Z][A-Z0-9_]*(?:\.[A-Z][A-Z0-9_]*)?)\s*[,)]/g;
/** `const MCP_PATH = '/mcp'` */
const CONST_RE = /\bconst\s+([A-Z][A-Z0-9_]*)\s*=\s*['"`](\/[^'"`]*)['"`]/g;
/** `const OAUTH_PATHS = { TOKEN: '/oauth/token', … }` */
const CONST_OBJECT_RE = /\bconst\s+([A-Z][A-Z0-9_]*)\s*=\s*\{([^}]*)\}/g;
const MEMBER_RE = /\b([A-Z][A-Z0-9_]*)\s*:\s*['"`](\/[^'"`]*)['"`]/g;

function tsFiles(dir) {
  let entries;
  try { entries = readdirSync(dir, { withFileTypes: true }); } catch { return []; }
  return entries.flatMap((e) => (e.isDirectory() ? tsFiles(path.join(dir, e.name)) : e.name.endsWith('.ts') ? [path.join(dir, e.name)] : []));
}

const routeFiles = [
  ...readdirSync(routesDir).filter((f) => f.endsWith('.ts')).sort().map((f) => path.join(routesDir, f)),
  ...extraDirs.flatMap(tsFiles).sort(),
];
const sources = routeFiles.map((file) => readFileSync(file, 'utf8'));
/** Path constants (`const MCP_PATH = '/mcp'`) declared in the scanned modules. */
const constants = new Map();
for (const src of sources) {
  for (const [, name, value] of src.matchAll(CONST_RE)) constants.set(name, value);
  for (const [, name, body] of src.matchAll(CONST_OBJECT_RE)) {
    for (const [, key, value] of body.matchAll(MEMBER_RE)) constants.set(`${name}.${key}`, value);
  }
}
/** A template literal path with constants in it (`${OAUTH_PATHS.X}/mcp`). */
const expand = (route) => route.replace(/\$\{\s*([A-Z][A-Z0-9_]*(?:\.[A-Z][A-Z0-9_]*)?)\s*\}/g, (all, name) => constants.get(name) ?? all);

/** method+path pairs served by the API. */
const routes = new Map(); // path -> Set(methods)
const addRoute = (method, route) => {
  if (!route?.startsWith('/')) return;
  if (!routes.has(route)) routes.set(route, new Set());
  routes.get(route).add(method.toUpperCase());
};
for (const src of sources) {
  for (const [, method, route] of src.matchAll(ROUTE_RE)) addRoute(method, expand(route));
  for (const [, method, name] of src.matchAll(CONST_ROUTE_RE)) addRoute(method, constants.get(name));
}

const docFiles = ['docs/api-reference.md', 'docs/uploads.md', 'README.md'];
const docs = docFiles.map((f) => readFileSync(path.join(root, f), 'utf8'));

/**
 * A route is documented when its path appears literally, or when a curly-brace
 * expansion in the docs covers it, e.g.
 * `/v1/assets/:id/multipart/{create,part-url,complete,abort}`.
 */
function documented(route) {
  for (const text of docs) {
    if (text.includes(route)) return true;
    const m = route.match(/^(.*)\/([^/]+)$/);
    if (m) {
      const [, prefix, last] = m;
      const re = new RegExp(
        `${prefix.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}/\\{[^}]*\\b${last.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b[^}]*\\}`,
      );
      if (re.test(text)) return true;
      const braced = new RegExp(
        `${prefix.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\{[^}]*\\b${last.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b[^}]*\\}`,
      );
      if (braced.test(text)) return true;
    }
  }
  return false;
}

/**
 * Paths mentioned in the docs that look like API routes. The lookbehind skips
 * paths that are part of a full URL (a Whisper endpoint, an S3 object URL…) —
 * those are not this API's routes.
 */
const mentioned = new Set();
for (const text of docs) {
  for (const m of text.matchAll(/(?<![A-Za-z0-9._/-])(\/(?:v1|health)\/[A-Za-z0-9:_\-/]*)/g)) {
    mentioned.add(m[1].replace(/[.,)]+$/, ''));
  }
}

const undocumented = [];
console.log(`Routes found: ${routes.size} paths in apps/api/src/{routes,mcp,oauth}\n`);
console.log('Method(s)                Path');
console.log('-'.repeat(80));
for (const route of [...routes.keys()].sort()) {
  const methods = [...routes.get(route)].sort().join(',');
  const ok = documented(route);
  if (!ok) undocumented.push(route);
  console.log(`${methods.padEnd(24)} ${route}${ok ? '' : '   ← UNDOCUMENTED'}`);
}

/** Documented paths that match no route (allowing :params and prefixes). */
const known = [...routes.keys()];
const stale = [...mentioned].filter((p) => {
  if (known.includes(p)) return false;
  // tolerate prefixes and trailing partial paths used in prose
  return !known.some((r) => r.startsWith(p) || p.startsWith(r));
}).sort();

if (stale.length > 0) {
  console.log(`\nDocumented paths matching no route:\n  ${stale.join('\n  ')}`);
}

if (undocumented.length > 0) {
  console.error(`\nFAIL — undocumented routes: ${undocumented.join(', ')}`);
  process.exit(1);
}
if (stale.length > 0) {
  console.error('\nFAIL — the paths above are documented but not served.');
  process.exit(1);
}
console.log('\nOK — every route is documented and every documented path exists.');
