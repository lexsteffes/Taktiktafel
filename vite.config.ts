import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import { VitePWA } from 'vite-plugin-pwa'

// base: die App liegt unter https://lexsteffes.github.io/Taktiktafel/
// VitePWA: macht die App installierbar und offline nutzbar (alle Dateien werden
// beim ersten Öffnen auf dem Gerät gespeichert und bei Updates erneuert).
export default defineConfig({
  base: '/Taktiktafel/',
  plugins: [
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['favicon.png', 'apple-touch-icon.png'],
      manifest: {
        name: 'Taktiktafel',
        short_name: 'Taktiktafel',
        description: 'Taktiktafel für Grafiken und Animationen',
        lang: 'de',
        theme_color: '#3D7A28',
        background_color: '#F3F4F6',
        display: 'standalone',
        orientation: 'any',
        icons: [
          { src: 'icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,png,jpg,svg,woff2}'],
        navigateFallback: 'index.html',
      },
    }),
  ],
})
