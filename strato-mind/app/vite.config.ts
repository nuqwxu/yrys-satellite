import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig({
  // номер сборки APK (0 = локальная/веб-версия): по нему приложение узнаёт, что вышла новая
  define: { __APP_BUILD__: JSON.stringify(Number(process.env.STRATO_BUILD ?? 0)) },
  // относительные пути: одна сборка работает в Capacitor, на GitHub Pages (подпапка) и с сервера ноутбука
  base: './',
  plugins: [
    react(),
    tailwindcss(),
    VitePWA({
      registerType: 'autoUpdate',
      injectRegister: 'script-defer',
      includeAssets: ['icon.svg', 'icon-192.png', 'icon-512.png'],
      manifest: {
        name: 'STRATO-MIND Mission Control',
        short_name: 'STRATO-MIND',
        description: 'Mission Control школьного атмосферного спутника STRATO-MIND (YRYS Satellite Launch 2027)',
        lang: 'ru',
        display: 'standalone',
        orientation: 'any',
        background_color: '#0a0f1a',
        theme_color: '#0a0f1a',
        start_url: '.',
        scope: '.',
        icons: [
          { src: 'icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,svg,png,woff2}'],
        maximumFileSizeToCacheInBytes: 4 * 1024 * 1024,
        navigateFallbackDenylist: [/^\/api/, /^\/ws/],
      },
    }),
  ],
  build: { chunkSizeWarningLimit: 1200 },
  server: { port: 5174 },
  test: { environment: 'node', include: ['tests/**/*.test.ts'] },
});
