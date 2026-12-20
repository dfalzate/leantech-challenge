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
  build: {
    rolldownOptions: {
      output: {
        // Vendor code changes far less often than the app, so separate chunks
        // stay cached across deploys and no single chunk exceeds 500 kB.
        // The first matching group wins.
        codeSplitting: {
          groups: [
            { name: 'mui', test: /node_modules[\\/](@mui|@emotion)[\\/]/ },
            {
              name: 'react',
              test: /node_modules[\\/](react|react-dom|react-router|scheduler)[\\/]/,
            },
            { name: 'vendor', test: /node_modules[\\/]/ },
          ],
        },
      },
    },
  },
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
