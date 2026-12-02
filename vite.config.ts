import path from 'node:path'
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), tailwindcss()],
  define: {
    global: 'globalThis',
    'process.env': {},
  },
  resolve: {
    alias: { '@': path.resolve(__dirname, './src') },
    mainFields: ['module', 'browser', 'main'],
  },
  optimizeDeps: {
    include: ['algosdk', 'buffer', '@perawallet/connect', '@blockshake/defly-connect', 'lute-connect'],
  },
  server: {
    proxy: {
      '/api': {
        // API_PROXY_TARGET points the dev proxy at the API server when it runs on another port.
        target: process.env.API_PROXY_TARGET || 'http://localhost:3001',
        changeOrigin: true,
      },
    },
  },
})
