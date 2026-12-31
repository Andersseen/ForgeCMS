import { defineBlock, defineCollection, defineField, defineGlobal } from '@forge-cms/core';
import { InMemoryDatabaseAdapter } from '@forge-cms/db';
import { UsersCollectionAuthAdapter, withAuthFields } from '@forge-cms/auth';
import { InMemoryStorageAdapter } from '@forge-cms/storage';
import {
  D1DatabaseAdapter,
  type AnalyticsEngineDataset,
  type D1Database
} from '@forge-cms/cloudflare';
import { ForgeCmsRuntime } from '@forge-cms/runtime';
import { createFirstAdmin, type FirstAdminEnv } from '../setup/first-admin';
import { logStartupFailure, startupStage } from './startup';
import { capturingEmailSender, loginCodeE2eEnabled } from './login-code';

export interface ServerEnv extends FirstAdminEnv {
  DB?: D1Database;
  AUTH_SECRET?: string;
  /** Opt-in flag for `POST /api/auth/signup` — unset (disabled) by default, see spec 054 §7. */
  FORGE_ENABLE_SIGNUP?: string;
  /** Spec 131: the site's own visit statistics. The binding writes them, the two secrets read them. */
  ANALYTICS?: AnalyticsEngineDataset;
  CLOUDFLARE_ACCOUNT_ID?: string;
  CLOUDFLARE_ANALYTICS_TOKEN?: string;
}

const pages = defineCollection({
  slug: 'pages',
  fields: {
    title: defineField.text({ required: true }),
    slug: defineField.slug({ required: true }),
    content: defineField.textarea(),
    status: defineField.select({ options: ['draft', 'published'] }),
    seo: defineField.json(),
    meta: defineField.json()
  }
});

const posts = defineCollection({
  slug: 'posts',
  drafts: true,
  // Spec 117: history, comparison and guarded restore in the admin.
  versions: true,
  admin: { useAsTitle: 'title' },
  fields: {
    title: defineField.text({ required: true }),
    slug: defineField.slug({ required: true }),
    excerpt: defineField.textarea(),
    body: defineField.textarea(),
    tags: defineField.relation({ collection: 'tags', many: true }),
    category: defineField.text(),
    publishedAt: defineField.date(),
    author: defineField.relation({ collection: 'users' })
  }
});

// The target of `posts.tags`. A relation must name a registered collection (spec 064): before it did,
// `posts.tags` pointed at a collection that did not exist and every tag id was an unchecked string.
const tags = defineCollection({
  slug: 'tags',
  admin: { useAsTitle: 'label' },
  fields: {
    label: defineField.text({ required: true })
  }
});

const products = defineCollection({
  slug: 'products',
  fields: {
    sku: defineField.text({ required: true }),
    name: defineField.text({ required: true }),
    description: defineField.textarea(),
    price: defineField.number(),
    inventory: defineField.number(),
    images: defineField.relation({ collection: 'media', many: true }),
    category: defineField.text()
  }
});

const media = defineCollection({
  slug: 'media',
  upload: true,
  fields: {
    filename: defineField.text({ required: true }),
    alt: defineField.text(),
    mimeType: defineField.text(),
    size: defineField.number(),
    dimensions: defineField.text(),
    url: defineField.text()
  }
});

// `withAuthFields` merges in the columns UsersCollectionAuthAdapter writes (passwordHash). Without
// it the generated D1 table has no such column and every createUser/login fails at runtime.
const users = withAuthFields(
  defineCollection({
    slug: 'users',
    fields: {
      email: defineField.email({ required: true }),
      name: defineField.text(),
      role: defineField.select({ options: ['admin', 'editor', 'viewer'] }),
      avatar: defineField.text(),
      status: defineField.select({ options: ['active', 'inactive'] }),
      lastLogin: defineField.date()
    }
  })
);

const categories = defineCollection({
  slug: 'categories',
  fields: {
    slug: defineField.slug({ required: true }),
    name: defineField.text({ required: true }),
    description: defineField.textarea(),
    parent: defineField.relation({ collection: 'categories' }),
    order: defineField.number()
  }
});

const forms = defineCollection({
  slug: 'forms',
  fields: {
    name: defineField.text({ required: true }),
    fields: defineField.json(),
    submissions: defineField.number(),
    webhook: defineField.text(),
    notifications: defineField.boolean()
  }
});

const navigation = defineCollection({
  slug: 'navigation',
  fields: {
    name: defineField.text({ required: true }),
    items: defineField.json(),
    location: defineField.text(),
    locale: defineField.text()
  }
});

const siteConfig = defineCollection({
  slug: 'site_config',
  fields: {
    siteName: defineField.text({ required: true }),
    description: defineField.textarea(),
    defaultLanguage: defineField.text(),
    timezone: defineField.text(),
    fromAddress: defineField.email(),
    newUserNotifications: defineField.boolean(),
    contentAlerts: defineField.boolean()
  }
});

/**
 * Demonstrates the composite field kinds from spec 022: a `group` (one nested object), an `array`
 * (repeating rows of one shape) and `blocks` (repeating rows that each pick a shape) — the
 * page-builder primitive. `/admin` renders all three recursively.
 */
const landingPages = defineCollection({
  slug: 'landing_pages',
  fields: {
    title: defineField.text({ required: true }),
    slug: defineField.slug({ required: true }),
    seo: defineField.group({
      label: 'SEO',
      fields: {
        metaTitle: defineField.text(),
        metaDescription: defineField.textarea(),
        noIndex: defineField.boolean()
      }
    }),
    highlights: defineField.array({
      label: 'Highlights',
      maxRows: 6,
      fields: {
        label: defineField.text({ required: true }),
        value: defineField.text()
      }
    }),
    sections: defineField.blocks({
      label: 'Page sections',
      blocks: [
        defineBlock({
          slug: 'hero',
          label: 'Hero',
          fields: {
            heading: defineField.text({ required: true }),
            subheading: defineField.textarea(),
            ctaLabel: defineField.text()
          }
        }),
        defineBlock({
          slug: 'feature_grid',
          label: 'Feature grid',
          fields: {
            heading: defineField.text({ required: true }),
            columns: defineField.number({ min: 1, max: 4 })
          }
        }),
        defineBlock({
          slug: 'quote',
          label: 'Quote',
          fields: {
            body: defineField.textarea({ required: true }),
            attribution: defineField.text()
          }
        })
      ]
    })
  }
});

/**
 * The real-consumer shape behind the compact + wide editor (spec 114): a price list whose eleven rows are
 * `nombre` / `precio` / `variante`. `precio` is deliberately free text — "Consultar", "Desde 45 €", "17/14 €".
 */
const priceList = defineCollection({
  slug: 'price_list',
  admin: { useAsTitle: 'title' },
  fields: {
    title: defineField.text({ required: true }),
    treatments: defineField.array({
      label: 'Treatments',
      admin: { layout: 'compact' },
      fields: {
        nombre: defineField.text({ required: true, label: 'Nombre' }),
        precio: defineField.text({ label: 'Precio' }),
        variante: defineField.boolean({ label: 'Variante' })
      }
    })
  }
});

export const collections = [
  pages,
  posts,
  tags,
  products,
  media,
  users,
  categories,
  forms,
  navigation,
  siteConfig,
  landingPages,
  priceList
];

const siteSettingsGlobal = defineGlobal({
  slug: 'site_settings',
  fields: {
    siteName: defineField.text({ required: true }),
    tagline: defineField.text(),
    maintenanceMode: defineField.boolean(),
    contactEmail: defineField.email()
  }
});

export const globals = [siteSettingsGlobal];

/**
 * Development mode is an explicit decision (spec 069), never "the secret is missing": Nitro replaces
 * `import.meta.dev` with `true` only under the Analog dev server (`pnpm dev`) and with `false` in every
 * build — deployed, or previewed with `wrangler pages dev`. A build without `AUTH_SECRET` (at least 32
 * bytes) therefore refuses to start instead of signing sessions with Forge's public dev secret.
 */
const AUTH_DEV_MODE = import.meta.dev === true;

let runtimePromise: Promise<ForgeCmsRuntime<ServerEnv>> | undefined;

/**
 * Lazily builds (and seeds) the runtime on first call. Must only be invoked from within a request
 * handler — Cloudflare Workers forbids async I/O (including crypto.randomUUID) at module/global
 * scope, so both adapter construction and seeding must wait for a real request instead of running
 * eagerly at module load time.
 *
 * A failed startup is not cached (spec 075): the request fails, the classified cause is logged, and
 * the next request tries again — so a fixed secret or a finished migration takes effect without
 * waiting for the isolate to be recycled.
 */
export function getServerRuntime(env?: ServerEnv): Promise<ForgeCmsRuntime<ServerEnv>> {
  if (!runtimePromise) {
    runtimePromise = buildRuntime(env).catch((error: unknown) => {
      runtimePromise = undefined;
      logStartupFailure(error);
      throw error;
    });
  }
  return runtimePromise;
}

async function buildRuntime(env?: ServerEnv): Promise<ForgeCmsRuntime<ServerEnv>> {
  const database = env?.DB ? new D1DatabaseAdapter() : new InMemoryDatabaseAdapter();
  const auth = await startupStage('auth', () =>
    new UsersCollectionAuthAdapter({
      devMode: AUTH_DEV_MODE,
      // Spec 112: sign-in codes exist only for the e2e suite (never in the deployed demo).
      ...(loginCodeE2eEnabled(env) && {
        loginCode: { enabled: true, emailSender: capturingEmailSender, siteName: 'ForgeCMS' }
      })
    }).init({
      ...env,
      userDatabase: database
    })
  );

  const runtime = await startupStage('configuration', () => {
    const created = new ForgeCmsRuntime<ServerEnv>({
      collections,
      globals,
      adapters: {
        database,
        auth,
        storage: new InMemoryStorageAdapter()
      },
      ...(env !== undefined && { env })
    });
    created.init();
    return created;
  });
  await startupStage('database', () => runtime.syncSchema());
  await startupStage('seed', () => seedIfEmpty(runtime));
  await createFirstAdmin(auth, env);

  return runtime;
}

async function seedIfEmpty(runtime: ForgeCmsRuntime): Promise<void> {
  const db = runtime.adapters.database;
  const auth = runtime.adapters.auth as UsersCollectionAuthAdapter;

  // site_config is seeded with exactly one record and nothing else creates one, so it's a safe,
  // cheap sentinel for "has this database already been seeded" — D1 persists across cold starts,
  // so seeding must not run more than once against the same database.
  const existing = await db.findMany({ collection: 'site_config', limit: 1 });
  if (existing.length > 0) return;

  // Seed the demo admin user so the published login credentials keep working.
  const admin = await auth.createUser({
    email: 'demo@forgecms.dev',
    password: 'forgecms-demo',
    name: 'Demo Admin',
    role: 'admin'
  });

  // Seeded through the raw adapter (below the runtime's relation checks), so every id a seeded
  // relation names must really exist — targets first, then the documents that reference them.
  await db.create('tags', { id: 'cms', label: 'CMS' });
  await db.create('tags', { id: 'angular', label: 'Angular' });

  await db.create('pages', {
    title: 'Home',
    slug: 'home',
    content: 'Welcome to ForgeCMS',
    status: 'published',
    seo: '{}',
    meta: '{}'
  });

  await db.create('pages', {
    title: 'About',
    slug: 'about',
    content: 'About us page',
    status: 'published',
    seo: '{}',
    meta: '{}'
  });

  await db.create('pages', {
    title: 'Contact',
    slug: 'contact',
    content: 'Contact page',
    status: 'draft',
    seo: '{}',
    meta: '{}'
  });

  await db.create('posts', {
    title: 'Getting Started with ForgeCMS',
    slug: 'getting-started',
    excerpt: 'Learn how to build with ForgeCMS',
    body: 'Full article content here...',
    tags: ['cms', 'angular'],
    category: 'tutorial',
    publishedAt: new Date().toISOString(),
    ...(admin.ok && { author: admin.user.id }),
    _status: 'published'
  });

  await db.create('products', {
    sku: 'PROD-001',
    name: 'ForgeCMS Pro',
    description: 'Professional CMS license',
    price: 99,
    inventory: 100,
    images: [],
    category: 'software'
  });

  // Seeded through the Local API (spec 019) rather than the raw adapter, so this row goes through
  // the same validation and hooks a real write does — and doubles as the example of calling the CMS
  // from server code with no HTTP hop.
  await runtime.create({
    collection: 'landing_pages',
    data: {
      title: 'ForgeCMS',
      slug: 'forge-cms',
      seo: {
        metaTitle: 'ForgeCMS — a CMS for Angular and Analog.js',
        metaDescription: 'TypeScript-native, edge-ready, Angular-first.',
        noIndex: false
      },
      highlights: [
        { label: 'Runtime', value: 'Cloudflare Workers' },
        { label: 'Framework', value: 'Angular + Analog.js' }
      ],
      sections: [
        {
          blockType: 'hero',
          heading: 'Content, typed end to end',
          subheading: 'Define collections in TypeScript. Query them from your server routes.',
          ctaLabel: 'Explore the admin demo'
        },
        { blockType: 'feature_grid', heading: 'Why ForgeCMS', columns: 3 },
        {
          blockType: 'quote',
          body: 'The Local API is the point: no HTTP hop between your CMS and your app.',
          attribution: 'docs/ROADMAP.md'
        }
      ]
    }
  });

  await runtime.create({
    collection: 'price_list',
    data: {
      title: 'Tarifas',
      treatments: [
        { nombre: 'Limpieza facial', precio: '55 €', variante: false },
        {
          nombre: 'Peeling químico con una denominación deliberadamente larga',
          precio: 'Desde 45 €',
          variante: true
        },
        { nombre: 'Mesoterapia', precio: 'Consultar', variante: false },
        { nombre: 'Bonos de 5 sesiones', precio: 'Bonos', variante: false },
        { nombre: 'Depilación láser (axilas)', precio: '17/14 €', variante: true },
        { nombre: 'Depilación láser (piernas)', precio: '60 €', variante: false },
        { nombre: 'Radiofrecuencia', precio: 'Desde 70 €', variante: false },
        { nombre: 'Masaje relajante', precio: '40 €', variante: false },
        { nombre: 'Hidratación profunda', precio: '', variante: false },
        { nombre: 'Tratamiento antimanchas', precio: 'Consultar', variante: true },
        { nombre: 'Revisión', precio: '0 €', variante: false }
      ]
    }
  });

  await db.create('site_config', {
    siteName: 'ForgeCMS Demo',
    description: 'An experimental CMS foundation for Angular and Analog.js',
    defaultLanguage: 'en-US',
    timezone: 'UTC',
    fromAddress: 'noreply@forgecms.dev',
    newUserNotifications: false,
    contentAlerts: false
  });
}
