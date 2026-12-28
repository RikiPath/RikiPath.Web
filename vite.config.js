import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { fileURLToPath, URL } from 'node:url'

export default defineConfig(({ mode }) => {
  const appRoot = fileURLToPath(new URL('.', import.meta.url));
  const env = loadEnv(mode, appRoot, '');
  const inferredTarget = (env.VITE_API_BASE || '').trim().replace(/\/api\/?$/, '');
  const backendTarget = env.VITE_BACKEND_TARGET || (/^https?:\/\//i.test(inferredTarget) ? inferredTarget : 'http://localhost:5265');
  const allowedHosts = [
    'rikipath.app.edu.vn',
    'localhost',
    '.trycloudflare.com',
    '.ngrok-free.app',
    '.ngrok-free.dev',
    '.ngrok.app',
    '.ngrok.io',
    '.loca.lt',
    '.lhr.life',
  ];
  const proxy = {
    '/api': {
      target: backendTarget,
      changeOrigin: true,
      secure: false,
    },
    '/hubs': {
      target: backendTarget,
      changeOrigin: true,
      secure: false,
      ws: true,
    },
  };
  return {
  root: appRoot,
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
      kuromoji: fileURLToPath(new URL('./node_modules/kuromoji/build/kuromoji-rikipath.js', import.meta.url)),
    },
    dedupe: ['react', 'react-dom'],
  },
  // Pre-bundle deps that only lazy routes import, so the first visit to /kanji-writing does not
  // trigger a dev re-optimization that breaks the in-flight chunk ("Đã có phiên bản mới").
  optimizeDeps: {
    include: ['hanzi-writer'],
  },
  build: {
    target: ['es2020', 'safari14'],
  },
  server: {
    host: true,
    port: 5173,
    allowedHosts,
    proxy,
  },
  preview: {
    host: true,
    port: 4173,
    allowedHosts,
    proxy,
  },
  };
})
