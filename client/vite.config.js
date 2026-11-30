import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    // Requests to /api are passed on to the backend, so the browser sees one website.
    proxy: { '/api': 'http://127.0.0.1:4000' },
  },
});
