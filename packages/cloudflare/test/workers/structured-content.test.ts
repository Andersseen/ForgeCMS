import { env } from 'cloudflare:workers';
import { describe } from 'vitest';
import { InMemoryAuthAdapter } from '@forge-cms/auth';
import { InMemoryStorageAdapter } from '@forge-cms/storage';
import { ForgeCmsRuntime, createForgeRouter } from '@forge-cms/runtime';
import {
  runStructuredContentContractTests,
  structuredContentSchema
} from '@forge-cms/testing/contracts';
import { D1DatabaseAdapter } from '../../src/d1.adapter.js';

// Spec 121's real-D1 evidence, inside workerd against Miniflare's local D1 (SQLite), with the fixtures the
// InMemory and libSQL runs use. Local workerd, not production D1.

/** A runtime whose bearer token `admin` is an administrator, over one adapter instance. */
async function runtimeOver(database: D1DatabaseAdapter, prefix: string) {
  const auth = new InMemoryAuthAdapter();
  auth.registerSession('admin', { user: { id: 'admin', roles: ['admin'] } });
  const runtime = new ForgeCmsRuntime({
    env,
    ...structuredContentSchema(prefix),
    adapters: { database, auth, storage: new InMemoryStorageAdapter() }
  });
  runtime.init();
  await runtime.syncSchema();
  return runtime;
}

function fetchThrough(runtime: ForgeCmsRuntime) {
  const route = createForgeRouter({ getRuntime: () => runtime, cookieSecure: false });
  return (request: Request) => route({ env: {}, request });
}

describe('D1DatabaseAdapter — real local D1 binding', () => {
  runStructuredContentContractTests(async ({ prefix, gate }) => {
    const open = () => new D1DatabaseAdapter().init(env);
    const a = await runtimeOver(gate.wrap(open()), prefix);
    const b = await runtimeOver(gate.wrap(open()), prefix);
    const raw = await runtimeOver(open(), prefix);
    return { contenders: [a, b], database: raw.adapters.database, fetch: fetchThrough(a) };
  });
});
