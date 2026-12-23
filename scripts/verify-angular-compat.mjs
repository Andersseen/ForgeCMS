// Strict packed-consumer compatibility matrix for `@forge-cms/angular` and `@forge-cms/admin`
// (spec 077, roadmap C03). `pnpm release:compat` after `pnpm build`.
//
// Every combination is an external Vite + `@analogjs/vite-plugin-angular` app that installs Forge only
// from packed tarballs, with strict peers and no automatic peer installation, so an unmet or invalid
// peer fails the install instead of silently adding a second Angular. Then: one physical copy of each
// Angular package / rxjs, `tsc`, `ngc` with strict templates, a production `vite build`, and bundle
// checks (everything linked, one `getBaseHrefFromDOM`, no server code).
//
// Usage: node scripts/verify-angular-compat.mjs [combination-id …]
// FORGE_CMS_KEEP_COMPAT_TMP=1 keeps the temporary apps for inspection.

import { execFileSync } from 'node:child_process';
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { assertCleanConsumer, resolveTarballs } from './certification/artifacts.mjs';
import {
  SINGLETON_PACKAGES,
  countMethodDefinitions,
  countUnlinkedDeclarations,
  findDivergentResolutions,
  findDuplicateStoreEntries,
  locatePackage
} from './angular-compat.mjs';

/**
 * The matrix: the boundaries of every advertised peer range, plus the repository's own versions.
 * A value ending in a range (`^…`, `~…`, `>=…`) is resolved to the newest published match at run time.
 * Admin supports `@angular/* ^21.2.0 || ^22.0.0` (spec 103; `@voltui/components` 1.3 peers the same range).
 * The `angular-*` combinations install `@forge-cms/angular` alone. On Angular 22 the admin needs `lumen-icons`
 * 0.3.1+ (the first release that peers Angular 22) and `@voltui/components` 1.3.2+.
 */
export const COMBINATIONS = [
  {
    id: 'angular-min',
    description: 'lowest Angular for @forge-cms/angular',
    admin: false,
    angular: '21.0.0',
    typescript: '5.9.2',
    rxjs: '7.8.0',
    vite: '7.0.0',
    vitePluginAngular: '2.4.8',
    babel: '7.28.0'
  },
  {
    id: 'admin-min',
    description: 'lowest versions of every @forge-cms/admin peer',
    admin: true,
    angular: '21.2.0',
    typescript: '5.9.2',
    rxjs: '7.8.0',
    vite: '7.0.0',
    vitePluginAngular: '2.4.8',
    babel: '7.28.0',
    cdk: '21.2.0',
    voltui: '1.0.1',
    lumenIcons: '0.2.0'
  },
  {
    id: 'current',
    description: 'the versions the first-party apps use',
    admin: true,
    angular: '21.2.27',
    typescript: '5.9.2',
    rxjs: '7.8.2',
    vite: '7.1.4',
    vitePluginAngular: '2.4.8',
    babel: '7.29.0',
    cdk: '21.2.10',
    voltui: '1.6.0',
    lumenIcons: '0.2.0'
  },
  {
    id: 'latest-21',
    description: 'newest published version inside every admin range',
    admin: true,
    angular: '^21.2.0',
    typescript: '~5.9.2',
    rxjs: '^7.8.0',
    vite: '^8.0.0',
    vitePluginAngular: '^2.4.8',
    babel: '^7.28.0',
    cdk: '^21.2.0',
    voltui: '^1.0.1',
    lumenIcons: '^0.3.0'
  },
  {
    id: 'admin-22-min',
    description: 'Angular 22.0.0 with the admin (spec 103)',
    admin: true,
    angular: '22.0.0',
    typescript: '~6.0.0',
    rxjs: '7.8.0',
    vite: '^8.0.0',
    vitePluginAngular: '^2.8.0',
    // Angular 22.0.x's own linker still runs on Babel 7; Babel 8 starts at 22.1.
    babel: '7.29.0',
    cdk: '22.0.0',
    voltui: '1.3.2',
    lumenIcons: '0.3.1'
  },
  {
    id: 'admin-22',
    description: 'newest Angular 22.x with the admin and newest peers (spec 103)',
    admin: true,
    angular: '^22.0.0',
    typescript: '~6.0.0',
    rxjs: '^7.8.0',
    vite: '^8.0.0',
    vitePluginAngular: '^2.8.0',
    babel: '^8.0.0',
    cdk: '^22.0.0',
    voltui: '^1.0.1',
    lumenIcons: '^0.3.0'
  },
  {
    id: 'admin-22-volt-1.6',
    description: 'Angular 22 with the admin and Volt UI 1.6.0 pinned exactly (spec 115)',
    admin: true,
    angular: '^22.0.0',
    typescript: '~6.0.0',
    rxjs: '^7.8.0',
    vite: '^8.0.0',
    vitePluginAngular: '^2.8.0',
    babel: '^8.0.0',
    cdk: '^22.0.0',
    voltui: '1.6.0',
    lumenIcons: '^0.3.0'
  },
  {
    id: 'angular-22',
    description: 'newest Angular 22 for @forge-cms/angular',
    admin: false,
    angular: '^22.0.0',
    typescript: '~6.0.0',
    rxjs: '^7.8.0',
    vite: '^8.0.0',
    vitePluginAngular: '^2.8.0',
    // Angular 22's linker requires Babel 8.
    babel: '^8.0.0'
  }
];

const repoRoot = process.cwd();
const keep = process.env.FORGE_CMS_KEEP_COMPAT_TMP === '1';

function run(command, args, cwd) {
  console.log(`$ ${[command, ...args].join(' ')}`);
  execFileSync(command, args, { cwd, stdio: 'inherit', env: { ...process.env, CI: 'true' } });
}

function capture(command, args, cwd = repoRoot) {
  return execFileSync(command, args, {
    cwd,
    encoding: 'utf8',
    env: { ...process.env, CI: 'true' }
  });
}

function writeJson(path, value) {
  writeFileSync(path, `${JSON.stringify(value, null, 2)}\n`);
}

function fail(message) {
  throw new Error(message);
}

const resolved = new Map();

/** An exact version stays as is; a range becomes the newest published version that satisfies it. */
function resolveVersion(name, spec) {
  if (/^\d+\.\d+\.\d+$/.test(spec)) return spec;
  const key = `${name}@${spec}`;
  if (!resolved.has(key)) {
    const output = JSON.parse(capture('npm', ['view', key, 'version', '--json']));
    const versions = (Array.isArray(output) ? output : [output]).filter((v) => !v.includes('-'));
    const latest = versions.at(-1);
    if (latest === undefined) fail(`no published version of ${key}`);
    resolved.set(key, latest);
  }
  return resolved.get(key);
}

function pack(dir) {
  return resolveTarballs(dir, ['@forge-cms/core', '@forge-cms/angular', '@forge-cms/admin'], {
    log: (line) => console.log(line)
  });
}

function isPublished(name, version) {
  try {
    return capture('npm', ['view', `${name}@${version}`, 'version']).trim() === version;
  } catch {
    return false;
  }
}

/**
 * `@angular/build` is released on its own patch line: the framework version when it exists, else the
 * newest patch of the same minor.
 */
function buildVersion(angular) {
  if (isPublished('@angular/build', angular)) return angular;
  const [major, minor] = angular.split('.');
  return resolveVersion('@angular/build', `~${major}.${minor}.0`);
}

function manifest(combination, tarballs) {
  const angular = resolveVersion('@angular/core', combination.angular);
  const ng = (name) => [`@angular/${name}`, angular];
  const forge = {
    '@forge-cms/core': tarballs['@forge-cms/core'],
    '@forge-cms/angular': tarballs['@forge-cms/angular'],
    ...(combination.admin && { '@forge-cms/admin': tarballs['@forge-cms/admin'] })
  };
  const dependencies = {
    ...forge,
    ...Object.fromEntries(['common', 'compiler', 'core', 'platform-browser', 'router'].map(ng)),
    ...(combination.admin && {
      ...Object.fromEntries([ng('forms')]),
      // A direct peer of `@forge-cms/admin` (its modal focus trap, spec 086) as well as of VoltUI's
      // own dependency (ng-primitives).
      '@angular/cdk': resolveVersion('@angular/cdk', combination.cdk),
      '@voltui/components': resolveVersion('@voltui/components', combination.voltui),
      'lumen-icons': resolveVersion('lumen-icons', combination.lumenIcons)
    }),
    rxjs: resolveVersion('rxjs', combination.rxjs),
    tslib: '^2.3.0'
  };
  const devDependencies = {
    '@analogjs/vite-plugin-angular': resolveVersion(
      '@analogjs/vite-plugin-angular',
      combination.vitePluginAngular
    ),
    '@angular/build': buildVersion(angular),
    '@angular/compiler-cli': angular,
    typescript: resolveVersion('typescript', combination.typescript),
    vite: resolveVersion('vite', combination.vite),
    '@babel/core': resolveVersion('@babel/core', combination.babel),
    // Not Forge peers: the WebAssembly fallback of @angular/build's bundler (rolldown →
    // @napi-rs/wasm-runtime) leaves them unmet, which a strict install would otherwise report.
    '@emnapi/core': '^1.7.1',
    '@emnapi/runtime': '^1.7.1'
  };
  return {
    name: `forge-compat-${combination.id}`,
    version: '0.0.0',
    private: true,
    type: 'module',
    dependencies,
    devDependencies,
    packageManager: 'pnpm@10.11.0',
    pnpm: {
      // Forge's internal dependency (`admin` → `angular` → `core`) must resolve to the tarballs too.
      overrides: forge,
      // Same WebAssembly fallback as above, one level deeper: @oxc-parser/binding-wasm32-wasi (via
      // @angular/build 22) ships its own @emnapi 2.0.0-alpha.N (alpha.3, later alpha.6), outside @napi-rs/wasm-runtime's peer
      // range. Tolerate exactly the 2.0.0 alphas for exactly that peer; every other peer stays strict and
      // nothing installed changes.
      peerDependencyRules: {
        allowedVersions: {
          '@napi-rs/wasm-runtime>@emnapi/core': '>=2.0.0-alpha.0 <2.0.0-beta.0',
          '@napi-rs/wasm-runtime>@emnapi/runtime': '>=2.0.0-alpha.0 <2.0.0-beta.0'
        }
      }
    }
  };
}

const CONTENT = `import { defineBlock, defineCollection, defineField } from '@forge-cms/core';

const SECRET = 'SERVER_ONLY_SECRET_MARKER';

export const posts = defineCollection({
  slug: 'posts',
  drafts: true,
  fields: {
    title: defineField.text({ required: true }),
    publishedAt: defineField.date(),
    internalNote: defineField.textarea({ access: { read: ['admin'] } })
  },
  hooks: { beforeChange: [({ data }) => ({ ...data, signature: SECRET })] }
});

const hero = defineBlock({
  slug: 'hero',
  fields: { title: defineField.text({ required: true }), align: defineField.select({ options: ['left', 'center'] }) }
});
const gallery = defineBlock({
  slug: 'gallery',
  fields: {
    images: defineField.array({ required: true, fields: { url: defineField.text({ required: true }) } })
  }
});

export const articles = defineCollection({
  slug: 'articles',
  locales: ['en', 'es'],
  fields: {
    body: defineField.richtext({ localized: true }),
    seo: defineField.group({
      fields: { title: defineField.text({ required: true, localized: true }), noIndex: defineField.boolean({ required: true }) }
    }),
    layout: defineField.blocks({ blocks: [hero, gallery] }),
    price: defineField.decimal({ scale: 2, currency: 'EUR' })
  }
});

export const collections = [posts, articles];
`;

// Spec 121: a strict template narrows a block with `@switch`, and translations and amounts are typed, on every tuple.
const ARTICLE_COMPONENT = `import { Component } from '@angular/core';
import {
  ForgeRichTextComponent,
  documentResource,
  injectForgeClient,
  type CmsApiService,
  type ForgeCreateInput
} from '@forge-cms/angular';
import type { Schema } from './posts.component';

@Component({
  selector: 'app-article',
  imports: [ForgeRichTextComponent],
  template: \`
    @if (article.value(); as doc) {
      <h1>{{ doc.seo?.title?.toUpperCase() }}</h1>
      <forge-rich-text [content]="doc.body" />
      <p>{{ doc.price?.padStart(8) }}</p>
      @for (row of doc.layout ?? []; track $index) {
        @switch (row.blockType) {
          @case ('hero') { <h2 [style.text-align]="row.align">{{ row.title.toUpperCase() }}</h2> }
          @case ('gallery') {
            @for (image of row.images; track image.url) { <img [src]="image.url" alt="" /> }
          }
          @default { <p>{{ row['anything'] }}</p> }
        }
      }
    }
  \`
})
export class ArticleComponent {
  readonly article = documentResource<Schema, 'articles', 0, 'es'>(() => ({
    collection: 'articles',
    id: 'a1',
    locale: 'es'
  }));
  private readonly cms = injectForgeClient<Schema>();

  async translate(): Promise<void> {
    await this.cms.updateDocument('articles', 'a1', { seo: { title: 'Hola' } }, { locale: 'es' });
  }
}

// Never invoked. Removing any @ts-expect-error here fails tsc.
export async function rejectedArticles(cms: CmsApiService<Schema>): Promise<void> {
  type Layout = NonNullable<ForgeCreateInput<Schema, 'articles'>['layout']>;
  // @ts-expect-error - unknown block slug
  const slug: Layout = [{ blockType: 'heroo', title: 'x' }];
  // @ts-expect-error - missing required field
  const missing: Layout = [{ blockType: 'hero' }];
  // @ts-expect-error - a number is not an exact amount
  await cms.createDocument('articles', { price: 19.9, layout: [...slug, ...missing] });
  // @ts-expect-error - without a locale the whole group is replaced
  await cms.updateDocument('articles', 'a1', { seo: { title: { es: 'Hola' } } });
}
`;

const POSTS_COMPONENT = `import { Component, signal } from '@angular/core';
import {
  collectionResource,
  documentResource,
  injectForgeClient,
  type CmsApiService,
  type ForgeSchema
} from '@forge-cms/angular';
import type { collections } from './content';

export type Schema = ForgeSchema<typeof collections>;

@Component({
  selector: 'app-posts',
  template: \`
    @if (posts.error(); as error) {
      <p role="alert">{{ error.message }}</p>
    }
    @for (post of posts.value()?.docs ?? []; track post.id) {
      <h2>{{ post.title.toUpperCase() }}</h2>
      <time>{{ post.publishedAt ?? '—' }}</time>
    }
    <p>{{ first.isLoading() ? '…' : first.value()?.title }}</p>
    <button type="button" (click)="page.set(page() + 1)">Next</button>
  \`
})
export class PostsComponent {
  readonly page = signal(1);
  readonly posts = collectionResource<Schema, 'posts'>(() => ({
    collection: 'posts',
    where: { _status: 'published' },
    sort: [{ field: 'publishedAt', order: 'desc' }],
    limit: 10,
    page: this.page()
  }));
  readonly first = documentResource<Schema, 'posts'>(() => ({ collection: 'posts', id: 'p1' }));
  private readonly cms = injectForgeClient<Schema>();

  async publish(): Promise<void> {
    const created = await this.cms.createDocument('posts', { title: 'Hello', publishedAt: new Date() });
    await this.cms.setDocumentStatus('posts', created.id, 'published');
  }
}

// Never invoked. Removing any @ts-expect-error here fails tsc.
export async function rejected(cms: CmsApiService<Schema>): Promise<void> {
  // @ts-expect-error - unknown collection slug
  await cms.getDocuments('pages');
  // @ts-expect-error - unknown where field
  await cms.getDocuments('posts', { where: { nope: true } });
  // @ts-expect-error - missing required title
  await cms.createDocument('posts', {});
  const post = await cms.getDocument('posts', 'id');
  // @ts-expect-error - a date is an ISO string on the wire
  post.publishedAt?.getTime();
  // @ts-expect-error - an access-controlled field is not guaranteed
  void post.internalNote.length;
  // @ts-expect-error - a resource request's collection must be the resource's slug
  collectionResource<Schema, 'posts'>(() => ({ collection: 'pages' }));
}
`;

function appFiles(combination) {
  // Spec 087: the admin fixtures also use non-default API prefixes through the one client provider.
  const provide = combination.admin
    ? "provideForgeCms({ baseUrl: '/content-api', authBaseUrl: '/account-api', credentials: 'include' })"
    : 'provideForgeCms()';
  const adminImports = combination.admin
    ? `import {
  ForgeAdminLayoutComponent,
  forgeAdminAuthRoutes,
  forgeAdminContentRoutes,
  type ForgeAdminConfig
} from '@forge-cms/admin';
import { forgeAuthGuard } from '@forge-cms/angular';
`
    : '';
  const adminShell = combination.admin
    ? `
@Component({
  selector: 'app-admin',
  imports: [ForgeAdminLayoutComponent, RouterOutlet],
  template: '<forge-admin-layout [config]="config"><router-outlet /></forge-admin-layout>'
})
export class AdminShellComponent {
  // Spec 087: a deliberately non-default mount (\`/studio\`), not the \`/admin\` default.
  protected readonly config: ForgeAdminConfig = {
    title: 'Compat',
    basePath: '/studio',
    collections: [{ slug: 'posts' }],
    signInPath: '/studio/login'
  };
}
`
    : '';
  const adminRoutes = combination.admin
    ? `
  { path: 'studio', children: forgeAdminAuthRoutes({ signup: true, basePath: '/studio' }) },
  {
    path: 'studio',
    component: AdminShellComponent,
    canActivate: [
      forgeAuthGuard({ roles: ['admin', 'editor'], signInPath: '/studio/login', forbiddenPath: '/studio' })
    ],
    children: forgeAdminContentRoutes()
  },`
    : '';

  return {
    'index.html': `<!doctype html>
<html lang="en">
  <head><meta charset="utf-8" /><title>Forge compat</title><base href="/" /></head>
  <body><app-root></app-root><script type="module" src="/src/main.ts"></script></body>
</html>
`,
    'src/content.ts': CONTENT,
    'src/article.component.ts': ARTICLE_COMPONENT,
    'src/posts.component.ts': POSTS_COMPONENT,
    'src/main.ts': `import { Component, provideZonelessChangeDetection } from '@angular/core';
import { bootstrapApplication } from '@angular/platform-browser';
import { RouterOutlet, provideRouter, type Routes } from '@angular/router';
import { ForgeAuthSession, provideForgeCms } from '@forge-cms/angular';
${adminImports}import { ArticleComponent } from './article.component';
import { PostsComponent } from './posts.component';
${adminShell}
${
  combination.admin
    ? `
// The default \`/admin\` composition keeps compiling unchanged (spec 087 backwards compatibility).
export const legacyAdminRoutes: Routes = [
  ...forgeAdminAuthRoutes({ signup: true }),
  { path: 'admin', canActivate: [forgeAuthGuard()], children: forgeAdminContentRoutes() }
];
`
    : ''
}
const routes: Routes = [${adminRoutes}
  { path: 'article', component: ArticleComponent },
  { path: '', component: PostsComponent }
];

@Component({
  selector: 'app-root',
  imports: [RouterOutlet],
  template: '<p>{{ session.status() }}</p><router-outlet />'
})
export class AppComponent {
  protected readonly session = inject(ForgeAuthSession);
}

bootstrapApplication(AppComponent, {
  providers: [
    provideZonelessChangeDetection(),
    provideRouter(routes),
    ${provide}
  ]
}).catch((error: unknown) => console.error(error));
`.replace(
      "import { Component, provideZonelessChangeDetection } from '@angular/core';",
      "import { Component, inject, provideZonelessChangeDetection } from '@angular/core';"
    ),
    'tsconfig.json': JSON.stringify(
      {
        compilerOptions: {
          target: 'ES2022',
          module: 'ES2022',
          moduleResolution: 'bundler',
          lib: ['ES2022', 'DOM'],
          strict: true,
          exactOptionalPropertyTypes: true,
          noUncheckedIndexedAccess: true,
          skipLibCheck: true,
          experimentalDecorators: true,
          useDefineForClassFields: false,
          rootDir: 'src',
          outDir: 'out-tsc'
        },
        angularCompilerOptions: { strictTemplates: true, strictInjectionParameters: true },
        files: ['src/main.ts']
      },
      null,
      2
    ),
    'vite.config.mjs': `import angular from '@analogjs/vite-plugin-angular';
import { defineConfig } from 'vite';
import { angularLinker } from '${combination.admin ? '@forge-cms/admin/vite' : '@forge-cms/angular/vite'}';

export default defineConfig({
  plugins: [angularLinker(), angular({ tsconfig: 'tsconfig.json' })],
  build: { target: 'es2022' }
});
`,
    // Strict: an unmet or invalid peer fails the install; nothing is installed to hide it.
    '.npmrc': 'strict-peer-dependencies=true\nauto-install-peers=false\n'
  };
}

function checkSingleCopies(dir, combination) {
  const store = join(dir, 'node_modules', '.pnpm');
  const duplicates = findDuplicateStoreEntries(readdirSync(store));
  if (duplicates.length > 0) {
    fail(
      `${combination.id}: more than one copy installed — ${duplicates
        .map(({ name, entries }) => `${name}: ${entries.join(', ')}`)
        .join('; ')}`
    );
  }

  const importers = { app: dir };
  for (const name of ['@forge-cms/angular', '@forge-cms/admin', '@voltui/components']) {
    const location = locatePackage(dir, name);
    if (location !== null) importers[name] = location;
  }
  const resolutions = Object.fromEntries(
    Object.entries(importers).map(([label, from]) => [
      label,
      Object.fromEntries(SINGLETON_PACKAGES.map((name) => [name, locatePackage(from, name)]))
    ])
  );
  const divergent = findDivergentResolutions(resolutions);
  if (divergent.length > 0) {
    fail(`${combination.id}: packages resolve to different copies — ${JSON.stringify(divergent)}`);
  }
  console.log(
    `  ✓ one copy of ${SINGLETON_PACKAGES.join(', ')} for ${Object.keys(importers).join(', ')}`
  );
}

function checkBundle(dir, combination) {
  const assets = join(dir, 'dist', 'assets');
  const code = readdirSync(assets)
    .filter((file) => file.endsWith('.js'))
    .map((file) => readFileSync(join(assets, file), 'utf8'))
    .join('\n');
  const unlinked = countUnlinkedDeclarations(code);
  if (unlinked > 0)
    fail(`${combination.id}: ${unlinked} unlinked partial declarations in the bundle`);
  const definitions = countMethodDefinitions(code, 'getBaseHrefFromDOM');
  if (definitions !== 1) {
    fail(`${combination.id}: expected one getBaseHrefFromDOM definition, found ${definitions}`);
  }
  for (const marker of ['SERVER_ONLY_SECRET_MARKER', 'defineCollection']) {
    if (code.includes(marker)) fail(`${combination.id}: the browser bundle contains '${marker}'`);
  }
  console.log('  ✓ bundle: fully linked, one getBaseHrefFromDOM, no server code');
}

function installedVersions(dir, combination) {
  const names = [
    '@angular/core',
    '@angular/build',
    'typescript',
    'rxjs',
    'vite',
    '@analogjs/vite-plugin-angular',
    '@babel/core',
    ...(combination.admin ? ['@voltui/components', 'lumen-icons'] : [])
  ];
  return Object.fromEntries(
    names.map((name) => [
      name,
      JSON.parse(readFileSync(join(dir, 'node_modules', name, 'package.json'), 'utf8')).version
    ])
  );
}

function verify(combination, tarballs, workDir) {
  console.log(`\n=== ${combination.id} — ${combination.description}`);
  const dir = join(workDir, combination.id);
  mkdirSync(join(dir, 'src'), { recursive: true });
  writeJson(join(dir, 'package.json'), manifest(combination, tarballs));
  for (const [file, content] of Object.entries(appFiles(combination))) {
    writeFileSync(join(dir, file), content);
  }

  assertCleanConsumer(dir, combination.id);
  run('pnpm', ['install', '--prefer-offline'], dir);
  checkSingleCopies(dir, combination);
  run('pnpm', ['exec', 'tsc', '-p', 'tsconfig.json', '--noEmit'], dir);
  run('pnpm', ['exec', 'ngc', '-p', 'tsconfig.json'], dir);
  run('pnpm', ['exec', 'vite', 'build', '--logLevel', 'warn'], dir);
  if (!existsSync(join(dir, 'dist', 'index.html'))) fail(`${combination.id}: no dist/index.html`);
  checkBundle(dir, combination);
  return installedVersions(dir, combination);
}

const selected = process.argv.slice(2);
const combinations = selected.length
  ? COMBINATIONS.filter(({ id }) => selected.includes(id))
  : COMBINATIONS;
if (combinations.length === 0) fail(`unknown combination: ${selected.join(', ')}`);

const workDir = mkdtempSync(join(tmpdir(), 'forge-cms-compat-'));
try {
  const tarballs = pack(join(workDir, 'packs'));
  const report = [];
  for (const combination of combinations) {
    report.push({ id: combination.id, ...verify(combination, tarballs, workDir) });
  }
  console.log('\nAngular compatibility matrix passed:');
  console.table(report);
} finally {
  if (keep) console.log(`Keeping ${workDir}`);
  else rmSync(workDir, { recursive: true, force: true });
}
