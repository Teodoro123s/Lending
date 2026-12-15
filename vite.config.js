import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { defineConfig } from 'vite'
import { VitePWA } from 'vite-plugin-pwa'

export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
    VitePWA({
      registerType: 'autoUpdate',
      manifest: {
        name: 'Ledgerly Personal Lending Tracker',
        short_name: 'Ledgerly',
        description: 'A private, offline-first personal lending tracker.',
        theme_color: '#244b3a',
        background_color: '#f5f7f3',
        display: 'standalone',
        start_url: '/',
        icons: [
          { src: '/ledgerly-icon.svg', sizes: 'any', type: 'image/svg+xml', purpose: 'any maskable' },
        ],
      },
      workbox: {
        navigateFallback: '/index.html',
        globPatterns: ['**/*.{js,css,html,svg,png,ico,woff2}'],
      },
    }),
  ],
})
