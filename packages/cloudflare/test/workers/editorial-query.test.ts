import { env } from 'cloudflare:workers';
import { describe } from 'vitest';
import { InMemoryAuthAdapter } from '@forge-cms/auth';
import { ForgeCmsRuntime } from '@forge-cms/runtime';
import { InMemoryStorageAdapter } from '@forge-cms/storage';
import {
  runEditorialQueryContractTests,
  type EditorialRuntime
} from '@forge-cms/testing/contracts';
import { D1DatabaseAdapter } from '../../src/d1.adapter.js';

// Spec 117: the editorial list contract (300 documents; server-side filters past the first 100 rows,
// pagination totals, row/field access, bulk conflicts, guarded restore) on the real D1 binding inside
// workerd (Miniflare's local D1). Local workerd evidence, not production D1.
describe('editorial query contract — D1 (workerd)', () => {
  runEditorialQueryContractTests(
    async (collection) => {
      const runtime = new ForgeCmsRuntime({
        env,
        collections: [collection],
        adapters: {
          database: new D1DatabaseAdapter().init(env),
          auth: new InMemoryAuthAdapter(),
          storage: new InMemoryStorageAdapter()
        }
      });
      runtime.init();
      await runtime.syncSchema();
      return runtime as unknown as EditorialRuntime;
    },
    { slug: 'editorial_items_d1', timeout: 120_000 }
  );
});
