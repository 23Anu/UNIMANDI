import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

const sharedProxy = {
  '/api': {
    target: 'http://localhost:5000',
    changeOrigin: true,
  },
  '/uploads': {
    target: 'http://localhost:5000',
    changeOrigin: true,
  },
};

const sharedHeaders = {
  "Cross-Origin-Opener-Policy": "same-origin-allow-popups",
};

// https://vitejs.dev/config/
export default defineConfig({
  plugins: [react()],
  build: {
    rollupOptions: {
      output: {
        manualChunks: {
          "vendor-react": ["react", "react-dom", "react-router-dom"],
          "vendor-query": ["@tanstack/react-query"],
          "vendor-socket": ["socket.io-client"],
          "vendor-qr": ["jsqr", "qrcode.react"],
        },
      },
    },
  },
  server: {
    host: true,
    port: 3000,
    allowedHosts: true,
    headers: sharedHeaders,
    proxy: sharedProxy,
  },
  preview: {
    host: true,
    port: 4173,
    headers: sharedHeaders,
    proxy: sharedProxy,
  },
});
