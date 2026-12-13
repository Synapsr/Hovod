import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig, type Plugin, type PreviewServer, type ViteDevServer } from 'vite';
import react from '@vitejs/plugin-react';
import { readPalette } from './scripts/palette.mjs';

/**
 * Serve embed.html for /embed/* in the dev and preview servers (the API does the same in
 * standalone mode) so the lightweight embed entry is used everywhere, not only in production.
 */
function embedEntryPlugin(): Plugin {
  const rewrite = (server: ViteDevServer | PreviewServer) => {
    server.middlewares.use((req, _res, next) => {
      if (req.url && /^\/embed\/[^/?#]+(?:[?#].*)?$/.test(req.url)) {
        req.url = '/embed.html';
      }
      next();
    });
  };
  return {
    name: 'hovod-embed-entry',
    configureServer: rewrite,
    configurePreviewServer: rewrite,
  };
}

/** The palette colours the build needs, read once from src/palette.css. */
const palette = readPalette();

/** The Hovod mark in its tile, in the palette's logo colours (dark first, light on a light OS). */
function faviconDataUri(): string {
  const { dark, light } = palette;
  const svg =
    '<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32" viewBox="0 0 32 32">' +
    `<style>.t{fill:${dark.logoTile}}.m{fill:${dark.logoMark}}` +
    `@media (prefers-color-scheme:light){.t{fill:${light.logoTile}}.m{fill:${light.logoMark}}}</style>` +
    '<rect class="t" width="32" height="32" rx="6"/>' +
    '<path class="m" d="M8 6h7l-1.9 8h7L22 6h7l-4.8 20h-7l1.8-8h-7l-1.8 8h-7Z"/></svg>';
  return `data:image/svg+xml,${encodeURIComponent(svg)}`;
}

/** src/theme-init.js with the page background of each theme filled in. */
function themeInitSource(code: string): string {
  const colors = JSON.stringify({ dark: palette.dark.background, light: palette.light.background });
  return code.replace('__HOVOD_THEME_COLORS__;', `${colors};`);
}

/**
 * Load src/theme-init.js as a classic, render-blocking script at the top of the dashboard's
 * <head>, so the saved appearance is applied before the first paint. The CSP has no
 * 'unsafe-inline' for scripts, so it cannot be inlined; in a build it is emitted with a
 * content hash (the API caches non-HTML files as immutable). The theme colour and the
 * favicon come from the palette.
 */
function themeInitPlugin(): Plugin {
  const source = resolve(root, 'src/theme-init.js');
  let base = '/';
  let isBuild = false;
  let fileName = '';
  return {
    name: 'hovod-theme-init',
    configResolved(config) {
      base = config.base;
      isBuild = config.command === 'build';
    },
    buildStart() {
      if (!isBuild) return;
      const code = themeInitSource(readFileSync(source, 'utf8'));
      const hash = createHash('sha256').update(code).digest('hex').slice(0, 8);
      fileName = `assets/theme-init-${hash}.js`;
      this.emitFile({ type: 'asset', fileName, source: code });
    },
    transform(code, id) {
      // Dev server: the script is served from src/.
      if (id === source) return { code: themeInitSource(code), map: null };
    },
    transformIndexHtml(html, ctx) {
      // The embed entry follows the organization's theme only.
      if (!ctx.path.endsWith('/index.html')) return;
      const tag = `<script src="${isBuild ? `${base}${fileName}` : `${base}src/theme-init.js`}"></script>`;
      const icon = `<link rel="icon" type="image/svg+xml" href="${faviconDataUri()}" />`;
      // Right after the theme-color meta, which the script updates.
      const meta = /<meta name="theme-color"[^>]*>/;
      if (!meta.test(html)) throw new Error('index.html: missing <meta name="theme-color">');
      return html.replace(
        meta,
        `<meta name="theme-color" content="${palette.dark.background}" />\n    ${tag}\n    ${icon}`,
      );
    },
  };
}

const root = fileURLToPath(new URL('.', import.meta.url));

export default defineConfig({
  plugins: [react(), embedEntryPlugin(), themeInitPlugin()],
  define: { __HOVOD_PALETTE__: JSON.stringify(palette) },
  envDir: '../../',
  build: {
    rollupOptions: {
      input: {
        main: resolve(root, 'index.html'),
        embed: resolve(root, 'embed.html'),
      },
      output: {
        manualChunks(id) {
          // Keep hls.js in its own chunk: loaded by the embed entry and the /watch route only
          if (id.includes('node_modules/hls.js/')) return 'hls';
        },
      },
    },
  },
});
