/// <reference types="vitest/config" />
import react from '@vitejs/plugin-react'
import { defineConfig, loadEnv } from 'vite'

// https://vite.dev/config/
export default defineConfig(({ mode }) => {
  // The browser calls `/api/*` on the Vite origin and Vite forwards it to the
  // backend, so the backend needs no CORS setup. API_PROXY_TARGET comes from
  // frontend/.env or the shell (the shell wins); in Docker it is the backend
  // service (http://backend:3000). Vite doesn't load .env files for its own
  // config, hence loadEnv; the '' prefix includes variables without VITE_.
  const env = loadEnv(mode, import.meta.dirname, '')
  const apiProxyTarget = env.API_PROXY_TARGET || 'http://localhost:3000'

  return {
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
  }
})
