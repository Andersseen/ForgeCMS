/// <reference types="vitest" />

import { defineConfig } from 'vite';
import analog from '@analogjs/platform';
import angular from '@analogjs/vite-plugin-angular';
import nitro from '@analogjs/vite-plugin-nitro';
import { angularLinker } from '@forge-cms/admin/vite';

// https://vitejs.dev/config/
export default defineConfig(() => ({
  build: {
    target: ['es2022']
  },
  resolve: {
    mainFields: ['module']
  },
  plugins: [
    // Forge ships partial-Ivy code; the official linker compiles it at build time.
    angularLinker(),
    analog(),
    angular(),
    // `ssr: false`: the pages render in the browser. The API routes run on the server either way.
    nitro({ ssr: false })
  ],
  test: {
    globals: true,
    environment: 'jsdom',
    setupFiles: ['src/test-setup.ts'],
    include: ['**/*.spec.ts'],
    reporters: ['default']
  }
}));
