import analog from '@analogjs/platform';
import angular from '@analogjs/vite-plugin-angular';
import nitro from '@analogjs/vite-plugin-nitro';
import { defineConfig } from 'vite';
import { angularLinker } from '@forge-cms/angular/vite';

export default defineConfig({
  build: { target: ['es2022'] },
  resolve: { mainFields: ['module'] },
  plugins: [
    // ForgeCMS ships partial Ivy code, which has to be linked at build time.
    angularLinker(),
    analog(),
    angular({ liveReload: false }),
    nitro({
      ssr: true,
      prerender: { routes: [] },
      // Nitro options sit at the same level as the Analog ones.
      preset: 'cloudflare-module',
      // Cloudflare configuration lives in `wrangler.jsonc`; Nitro does not generate its own.
      cloudflare: { deployConfig: false, nodeCompat: true },
      // The admin panel is client-only.
      routeRules: {
        '/admin/**': { ssr: false },
        '/api/**': { headers: { 'x-robots-tag': 'noindex' } }
      }
    })
  ]
});
