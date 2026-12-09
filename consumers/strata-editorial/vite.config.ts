import analog from '@analogjs/platform';
import { angularLinker } from '@forge-cms/admin/vite';
import { strataServerComponents } from '@strata-sc/server-components/vite';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import { defineConfig } from 'vite';

/**
 * libSQL loads its native binding with a computed `require('@libsql/<platform>')` that Nitro's file
 * tracer cannot follow, so a `node-server` build would ship without it and fail at startup. Resolve the
 * binding(s) actually installed on the build machine through the real dependency chain
 * (@forge-cms/db → @libsql/client → libsql) and trace them explicitly.
 */
function libsqlNativeBindings(): string[] {
  const from = (id: string, parent: NodeRequire) => createRequire(parent.resolve(id));
  try {
    const libsql = from(
      'libsql',
      from('@libsql/client', from('@forge-cms/db', createRequire(import.meta.url)))
    );
    const platforms = [
      'darwin-arm64',
      'darwin-x64',
      'linux-x64-gnu',
      'linux-arm64-gnu',
      'linux-x64-musl',
      'linux-arm64-musl',
      'win32-x64-msvc'
    ];
    return platforms.flatMap((platform) => {
      try {
        return [libsql.resolve(`@libsql/${platform}`)];
      } catch {
        return [];
      }
    });
  } catch {
    return [];
  }
}

// Stock create-analog setup plus the Strata plugin, exactly as Strata's "Consumer setup" documents it:
//   - the Strata plugin runs before analog();
//   - ssr.noExternal: ['tslib'] (Analog/Nitro requirement for decorated server components).
// EDITORIAL_BUILD_ID gives every release a distinct build identity (SC-BUILD-IDENTITY), so a document and
// a script from two deployments are refused instead of hydrated across versions.
const cloudflare = process.env['BUILD_PRESET'] === 'cloudflare-pages';
if (cloudflare && !process.env['EDITORIAL_PUBLIC_ORIGIN']) {
  // Pages has no process environment at plugin init, so the trusted origin is a BUILD constant. Refuse to
  // produce a build whose cookie-authenticated mutations could never pass the CSRF check.
  throw new Error(
    'Cloudflare build requires EDITORIAL_PUBLIC_ORIGIN (e.g. https://editorial.example).'
  );
}

export default defineConfig(() => ({
  build: {
    target: ['es2020'],
    // Hidden maps are written for the confidentiality scan and never referenced from a bundle.
    sourcemap: 'hidden' as const
  },
  resolve: { mainFields: ['module'] },
  ssr: { noExternal: ['tslib'] },
  plugins: [
    // The published admin is partially compiled: the Angular linker (Babel) must run for it. Before Strata and Analog.
    angularLinker(),
    strataServerComponents({
      root: import.meta.dirname,
      sourceDir: 'src/app',
      generatedDir: 'src/generated/server-components',
      buildId: process.env['EDITORIAL_BUILD_ID']
    }),
    analog({
      // Every document is rendered per request (no build-time prerender of `/`).
      prerender: { routes: [] },
      // Node (default `node-server`): libSQL is a native client, kept external and traced with its binding.
      // Cloudflare Pages (`BUILD_PRESET=cloudflare-pages`): everything is bundled into the Worker; D1 is used.
      nitro: {
        // An exception escaping a plain h3 route is logged by class only (Nitro's default prints the error object).
        errorHandler: resolve(import.meta.dirname, 'src/server/error-handler.ts'),
        ...(cloudflare
          ? {
              // Pages has no process environment at plugin init: the trusted public origin is a build constant.
              replace: {
                __EDITORIAL_BUILD_ID__: JSON.stringify(process.env['EDITORIAL_BUILD_ID'] ?? 'dev'),
                __EDITORIAL_PUBLIC_ORIGIN__: JSON.stringify(
                  process.env['EDITORIAL_PUBLIC_ORIGIN'] ?? ''
                )
              }
            }
          : {
              externals: { external: ['@libsql/client'], traceInclude: libsqlNativeBindings() },
              // The build identity the running server reports in its diagnostics (same value as Strata's buildId).
              replace: {
                __EDITORIAL_BUILD_ID__: JSON.stringify(process.env['EDITORIAL_BUILD_ID'] ?? 'dev')
              }
            })
      }
    })
  ]
}));
