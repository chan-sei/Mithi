import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  root: process.cwd(),
  plugins: [react()],
  server: {
    port: 5174,
    proxy: { '/api': { target: 'http://127.0.0.1:8001', changeOrigin: true, rewrite: path => path.replace(/^\/api/, '') } },
  },
  resolve: { alias: { '@': '/src' } },
});
