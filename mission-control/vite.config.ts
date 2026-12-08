import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';

export default defineConfig({
  // относительные пути — сайт работает и на GitHub Pages (в подпапке), и локально
  base: './',
  plugins: [react()],
  server: { port: 5173, open: false },
  test: { environment: 'node', include: ['tests/**/*.test.ts'] },
});
