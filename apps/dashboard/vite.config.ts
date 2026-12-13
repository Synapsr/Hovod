import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig, type Plugin, type PreviewServer, type ViteDevServer } from 'vite';
import react from '@vitejs/plugin-react';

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

/**
 * Load src/theme-init.js as a classic, render-blocking script at the top of the dashboard's
 * <head>, so the saved appearance is applied before the first paint. The CSP has no
 * 'unsafe-inline' for scripts, so it cannot be inlined; in a build it is emitted with a
 * content hash (the API caches non-HTML files as immutable).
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
      const code = readFileSync(source, 'utf8');
      const hash = createHash('sha256').update(code).digest('hex').slice(0, 8);
      fileName = `assets/theme-init-${hash}.js`;
      this.emitFile({ type: 'asset', fileName, source: code });
    },
    transformIndexHtml(html, ctx) {
      // The embed entry follows the organization's theme only.
      if (!ctx.path.endsWith('/index.html')) return;
      const tag = `<script src="${isBuild ? `${base}${fileName}` : `${base}src/theme-init.js`}"></script>`;
      // Right after the theme-color meta, which the script updates.
      const meta = /<meta name="theme-color"[^>]*>/;
      if (!meta.test(html)) throw new Error('index.html: missing <meta name="theme-color">');
      return html.replace(meta, (m) => `${m}\n    ${tag}`);
    },
  };
}

const root = fileURLToPath(new URL('.', import.meta.url));

export default defineConfig({
  plugins: [react(), embedEntryPlugin(), themeInitPlugin()],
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
