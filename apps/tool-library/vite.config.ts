import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
import { ferryServiceWorker } from '../../scripts/vite-plugin-ferry-sw';

export default defineConfig({
  base: './',
  plugins: [react(), ferryServiceWorker({ appKey: 'tool-library' })],
  build: {
    outDir: 'dist',
    sourcemap: true,
    target: 'es2022',
  },
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts'],
    globals: false,
  },
});
