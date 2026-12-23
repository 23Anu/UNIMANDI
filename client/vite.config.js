import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

const sharedProxy = {
  '/api': {
    target: 'http://127.0.0.1:5000',
    changeOrigin: true,
    timeout: 30000,
    proxyTimeout: 30000,
    configure: (proxy) => {
      proxy.on('error', (_err, _req, res) => {
        if (res && !res.headersSent && typeof res.writeHead === 'function') {
          res.writeHead(503, { 'Content-Type': 'application/json' });
          res.end(
            JSON.stringify({
              error: {
                code: 'BACKEND_UNAVAILABLE',
                message: 'Backend server is starting or unreachable. Please wait a moment and try again.',
              },
            })
          );
        }
      });
    },
  },
  '/uploads': {
    target: 'http://127.0.0.1:5000',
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
        manualChunks(id) {
          if (!id.includes("node_modules")) return undefined;
          if (/[/\\](react|react-dom|react-router|react-router-dom)[/\\]/.test(id)) {
            return "vendor-react";
          }
          if (id.includes("@tanstack/react-query") || id.includes("@tanstack\\react-query")) {
            return "vendor-query";
          }
          if (
            id.includes("socket.io-client") ||
            id.includes("engine.io-client") ||
            id.includes("socket.io-parser")
          ) {
            return "vendor-socket";
          }
          if (/[/\\](jsqr|qrcode\.react)[/\\]/.test(id)) {
            return "vendor-qr";
          }
          return undefined;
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
