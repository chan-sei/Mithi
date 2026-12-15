import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

export default defineConfig({
  plugins: [react()],

  server: {
    port: 5173,
    proxy: {
      '/api': {
        target: process.env.MITHI_BACKEND_URL || 'http://127.0.0.1:18144',
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/api/, ''),
      },
      '/employee': {
        target: 'http://127.0.0.1:18147',
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/employee/, ''),
      },
      '/administrator': {
        target: 'http://127.0.0.1:18148',
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/administrator/, ''),
      },
    },
  },

  resolve: {
    alias: { '@': '/src' },
  },
});
