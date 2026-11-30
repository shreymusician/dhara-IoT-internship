import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    // Requests to /api (and the live-update WebSocket) are passed on to the backend,
    // so the browser sees one website. The address is left unchanged so the backend
    // can check that a WebSocket really comes from our own pages.
    proxy: { '/api': { target: 'http://127.0.0.1:4000', ws: true } },
  },
});
