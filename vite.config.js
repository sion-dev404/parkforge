import { defineConfig } from 'vite';
import { resolve } from 'path';
export default defineConfig({
  build: {
    rollupOptions: {
      input: { main: resolve(__dirname, 'index.html'), admin: resolve(__dirname, 'admin.html') }
    },
    chunkSizeWarningLimit: 1500
  },
  server: { proxy: { '/api': 'http://127.0.0.1:8787' } }
});
