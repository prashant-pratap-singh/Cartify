import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  server: {
    port: 3000,
    // The API runs separately in development; same-origin /api in production.
    proxy: {
      '/api': { target: process.env.VITE_API_PROXY || 'http://localhost:5000', changeOrigin: true },
    },
  },
  preview: { port: 3000 },
  build: {
    // backend/app.js serves frontend/build in production.
    outDir: 'build',
    emptyOutDir: true,
  },
});
