import { defineConfig } from 'vite';

const BACKEND = process.env.GZL1_BACKEND || 'http://localhost:8787';
const proxied = ['/api', '/go', '/s/', '/cards', '/admin'];

export default defineConfig({
  base: './',
  server: {
    port: 5173,
    strictPort: true,
    proxy: Object.fromEntries(proxied.map((p) => [p, { target: BACKEND, changeOrigin: false }])),
  },
  build: {
    target: 'es2022',
    chunkSizeWarningLimit: 1500,
    assetsInlineLimit: 0,
  },
});
