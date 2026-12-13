#!/usr/bin/env node
// Check repository Markdown without fetching external URLs.
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, posix } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const files = execFileSync('git', ['ls-files', '-z', '--cached', '--others', '--exclude-standard'], {
  cwd: root, encoding: 'utf8',
}).split('\0').filter(Boolean);
const paths = new Set(['.']);
const anchors = new Map();
const links = [];

for (const file of files) {
  if (!existsSync(posix.join(root, file))) continue;
  paths.add(file);
  for (let dir = posix.dirname(file); dir !== '.'; dir = posix.dirname(dir)) paths.add(dir);
  if (!/\.md$/i.test(file)) continue;

  const ids = new Set();
  anchors.set(file, ids);
  let fence;
  const lines = readFileSync(posix.join(root, file), 'utf8').split(/\r?\n/);
  for (const [i, line] of lines.entries()) {
    if (fence) {
      if (fence.test(line)) fence = undefined;
      continue;
    }
    const marker = line.match(/^ {0,3}(`{3,}|~{3,})/)?.[1];
    if (marker) {
      fence = new RegExp(`^ {0,3}${marker[0]}{${marker.length},}\\s*$`);
      continue;
    }

    // GitHub keeps repeated spaces as repeated hyphens and numbers duplicate headings.
    const heading = line.match(/^ {0,3}#{1,6}\s+(.+?)(?:\s+#+\s*)?$/)?.[1]
      ?? (/^ {0,3}(?:=+|-+)\s*$/.test(lines[i + 1]) ? line.trim() : '');
    if (heading) {
      const slug = heading.trim().toLowerCase().replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
        .replace(/[^\p{L}\p{M}\p{N}_ -]/gu, '').replaceAll(' ', '-');
      let id = slug;
      for (let n = 1; ids.has(id); n++) id = `${slug}-${n}`;
      ids.add(id);
    }

    const prose = line.replace(/(`+).*?\1/g, '');
    for (const [, id] of prose.matchAll(/<[^>]*\b(?:id|name)=["']([^"']+)["']/gi)) ids.add(id);
    // Inline links and images, reference definitions and HTML links.
    const destinations = /(?:\]\(\s*|^ {0,3}\[[^\]]+\]:\s*)(?:<([^>]+)>|((?:[^\s<>()]|\([^()]*\))+))|\b(?:href|src)=["']([^"']+)["']/gi;
    for (const [, angled, plain, html] of prose.matchAll(destinations)) {
      const url = angled ?? plain ?? html;
      if (!/^(?:[a-z][\w+.-]*:|\/\/)/i.test(url)) links.push({ file, line: i + 1, url });
    }
  }
}

for (const { file, line, url } of links) {
  const [path, fragment] = url.split('#');
  const name = decodeURIComponent(path.split('?')[0]);
  const base = name.startsWith('/') ? '.' : posix.dirname(file);
  const target = name ? posix.join(base, name).replace(/\/$/, '') : file;
  if (!paths.has(target) || (fragment && !anchors.get(target)?.has(decodeURIComponent(fragment)))) {
    console.error(`${file}:${line}: broken link ${url}`);
    process.exitCode = 1;
  }
}
console.log(`Checked ${links.length} local links in ${anchors.size} Markdown files.`);
