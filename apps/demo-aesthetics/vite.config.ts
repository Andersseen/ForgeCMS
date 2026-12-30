import analog from '@analogjs/platform';
import tailwindcss from '@tailwindcss/vite';
import { defineConfig } from 'vitest/config';
import tsconfigPaths from 'vite-tsconfig-paths';
import { angularLinker } from '@forge-cms/admin/vite';

export default defineConfig(({ mode }) => ({
  plugins: [
    angularLinker(),
    analog({
      // The public site is rendered on the server (spec 129). The development server stays client-only: Analog
      // renders there outside Nitro, so the page could not read the API in process.
      ssr: mode === 'production',
      // Nothing is rendered at build time: the content is in the deployment's database.
      prerender: { routes: [] },
      nitro: {
        preset: 'cloudflare-pages',
        // Private or signed-in screens have nothing for a visitor's first paint, and never render for a session.
        routeRules: { '/admin/**': { ssr: false }, '/login': { ssr: false } }
      }
    }),
    tailwindcss(),
    tsconfigPaths()
  ],
  optimizeDeps: {
    include: [
      '@angular/common',
      '@angular/core',
      '@angular/platform-browser',
      '@angular/router',
      'zone.js',
      'rxjs'
    ],
    exclude: ['@angular/compiler']
  },
  ssr: {
    noExternal: ['@angular/**', 'zone.js', 'rxjs']
  },
  test: {
    include: ['src/**/*.test.ts'],
    environment: 'node'
  }
}));
