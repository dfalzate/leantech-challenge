/// <reference types="vitest/config" />
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// The browser calls `/api/*` on the Vite origin and Vite forwards it to the
// backend, so the backend needs no CORS setup. In Docker the target is the
// backend service (API_PROXY_TARGET=http://backend:3000).
const apiProxyTarget = process.env.API_PROXY_TARGET ?? 'http://localhost:3000'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    strictPort: true,
    proxy: {
      '/api': {
        target: apiProxyTarget,
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/api/, ''),
      },
    },
  },
  test: {
    environment: 'jsdom',
    setupFiles: ['./test/setup.ts'],
    include: ['test/**/*.test.{ts,tsx}'],
    env: {
      // Node's fetch cannot resolve relative URLs, so tests use an absolute
      // base that the MSW handlers intercept.
      VITE_API_BASE_URL: 'http://localhost/api',
      // Local-time formatting (hold expiry) must not depend on the machine.
      TZ: 'UTC',
    },
  },
})
