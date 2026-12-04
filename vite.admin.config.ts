import { existsSync, renameSync, rmSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import react from '@vitejs/plugin-react';
import { defineConfig, type Plugin } from 'vite';

const rootDir = fileURLToPath(new URL('.', import.meta.url));

function standalonePlatformAdminPlugin(): Plugin {
  return {
    name: 'standalone-platform-admin',
    configureServer(server) {
      server.middlewares.use((req, _res, next) => {
        if (req.method === 'GET' && req.url) {
          const [pathname, search = ''] = req.url.split('?');
          const isInternalOrAsset =
            pathname.startsWith('/@') ||
            pathname.startsWith('/src/') ||
            pathname.startsWith('/node_modules/') ||
            pathname.startsWith('/assets/') ||
            pathname === '/platform-admin/index.html' ||
            pathname.split('/').pop()?.includes('.');

          if (!isInternalOrAsset) {
            req.url = `/platform-admin/index.html${search ? `?${search}` : ''}`;
          }
        }
        next();
      });
    },
    closeBundle() {
      const builtHtml = resolve(rootDir, 'dist-admin/platform-admin/index.html');
      const rootHtml = resolve(rootDir, 'dist-admin/index.html');
      const tempSubdir = resolve(rootDir, 'dist-admin/platform-admin');
      if (existsSync(builtHtml)) {
        renameSync(builtHtml, rootHtml);
        if (existsSync(tempSubdir)) {
          rmSync(tempSubdir, { recursive: true, force: true });
        }
      }
    },
  };
}

export default defineConfig({
  plugins: [react(), standalonePlatformAdminPlugin()],
  publicDir: false,
  server: {
    port: 5174,
    strictPort: false,
    watch: {
      ignored: ['**/dist/**', '**/dist-admin/**'],
    },
  },
  build: {
    outDir: 'dist-admin',
    emptyOutDir: true,
    rollupOptions: {
      input: {
        admin: resolve(rootDir, 'platform-admin/index.html'),
      },
      output: {
        manualChunks: {
          'vendor-react': ['react', 'react-dom', 'react-dom/client'],
          'vendor-supabase': ['@supabase/supabase-js'],
        },
      },
    },
  },
});
