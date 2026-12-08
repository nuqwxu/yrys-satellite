import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';

export default defineConfig({
  // относительные пути — сайт работает и на GitHub Pages (в подпапке), и локально
  base: './',
  plugins: [react()],
  // самый тяжёлый чанк — Three.js (≈ 610 КБ), он грузится только вместе с 3D-сценой
  build: { chunkSizeWarningLimit: 700 },
  server: { port: 5173, open: false },
  test: { environment: 'node', include: ['tests/**/*.test.ts'] },
});
