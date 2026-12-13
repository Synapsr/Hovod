#!/usr/bin/env node
/**
 * The embed player must not ship the dashboard's authenticated client. Follows
 * every script `embed.html` loads (entry + modulepreload) and their static
 * imports in the built output, and fails if any of them carries the session
 * token handling or the subscription event. Run after `npm run build`.
 */
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const DIST = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'dist');
const FORBIDDEN = ['hovod_token', 'hovod:subscription-required'];

const html = await readFile(path.join(DIST, 'embed.html'), 'utf8');
const queue = [...html.matchAll(/(?:src|href)="\/(assets\/[^"]+\.js)"/g)].map((m) => m[1]);
const seen = new Set();
const problems = [];

while (queue.length > 0) {
  const file = queue.shift();
  if (seen.has(file)) continue;
  seen.add(file);
  const code = await readFile(path.join(DIST, file), 'utf8');
  for (const marker of FORBIDDEN) {
    if (code.includes(marker)) problems.push(`${file} contains "${marker}"`);
  }
  // Static imports only: `import … from "./x.js"` and bare `import "./x.js"`.
  for (const m of code.matchAll(/(?:^|[;\s}])import\s*(?:[^'"()]*?from\s*)?["'](\.\/[^"']+\.js)["']/g)) {
    queue.push(path.posix.join(path.posix.dirname(file), m[1]));
  }
}

if (problems.length > 0) {
  console.error(`The embed bundle loads dashboard client code:\n  ${problems.join('\n  ')}`);
  process.exit(1);
}
console.log(`OK — ${seen.size} embed scripts checked, no dashboard client code.`);
