import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import tailwindcss from '@tailwindcss/vite'


// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    // The API only accepts requests from this port (FRONTEND_ORIGIN), so stop
    // with an error if it is busy instead of quietly moving to another port.
    port: 5173,
    strictPort: true,
    // Forward /api to the backend, so the app and API share one address as in production.
    proxy: {
      '/api': process.env.API_PROXY_TARGET || 'http://127.0.0.1:3000',
    },
  },
  // Screen tests: run with `npm test`. jsdom gives the tests a browser-like page in Node.
  test: {
    environment: 'jsdom',
    setupFiles: './src/test/setup.js',
    include: ['src/**/*.test.{js,jsx}'],
    restoreMocks: true,
  },
})
