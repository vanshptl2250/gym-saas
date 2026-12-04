import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import react from '@vitejs/plugin-react';
import { defineConfig, type Plugin } from 'vite';

const rootDir = fileURLToPath(new URL('.', import.meta.url));

function isolatedAdminSubpathPlugin(): Plugin {
  return {
    name: 'isolated-platform-admin-subpath',
    configureServer(server) {
      server.middlewares.use((req, _res, next) => {
        if (req.method === 'GET' && req.url) {
          const [pathname, search = ''] = req.url.split('?');
          const isAdminSubpath =
            pathname === '/platform-admin' ||
            pathname === '/platform-admin/' ||
            (pathname.startsWith('/platform-admin/') && !pathname.split('/').pop()?.includes('.'));
          if (isAdminSubpath) {
            req.url = `/platform-admin/index.html${search ? `?${search}` : ''}`;
          }
        }
        next();
      });
    },
  };
}

export default defineConfig({
  plugins: [react(), isolatedAdminSubpathPlugin()],
  server: {
    port: 5173,
    strictPort: false,
    watch: {
      ignored: ['**/dist/**', '**/dist-admin/**'],
    },
  },
  build: {
    rollupOptions: {
      input: {
        main: resolve(rootDir, 'index.html'),
        'platform-admin': resolve(rootDir, 'platform-admin/index.html'),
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
