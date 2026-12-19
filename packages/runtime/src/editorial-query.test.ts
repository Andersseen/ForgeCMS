import { describe } from 'vitest';
import { InMemoryAuthAdapter } from '@forge-cms/auth';
import { InMemoryDatabaseAdapter, LibSqlDatabaseAdapter } from '@forge-cms/db';
import { InMemoryStorageAdapter } from '@forge-cms/storage';
import {
  runEditorialQueryContractTests,
  type EditorialRuntime
} from '@forge-cms/testing/contracts';
import { ForgeCmsRuntime } from './runtime.js';

// Spec 117: the editorial list contract (300 documents; filters, pagination, access, bulk conflicts and
// guarded restore) on the two in-process adapters. D1 runs the same contract inside workerd
// (packages/cloudflare/test/workers/editorial-query.test.ts).

const adapters = {
  InMemory: () => new InMemoryDatabaseAdapter(),
  libSQL: () => {
    const database = new LibSqlDatabaseAdapter('file::memory:');
    database.init();
    return database;
  }
} as const;

for (const [name, make] of Object.entries(adapters)) {
  describe(`editorial query contract — ${name}`, () => {
    runEditorialQueryContractTests(async (collection) => {
      const runtime = new ForgeCmsRuntime({
        collections: [collection],
        adapters: {
          database: make(),
          auth: new InMemoryAuthAdapter(),
          storage: new InMemoryStorageAdapter()
        }
      });
      runtime.init();
      await runtime.syncSchema();
      return runtime as unknown as EditorialRuntime;
    });
  });
}
