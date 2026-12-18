import { UsersCollectionAuthAdapter } from '@forge-cms/auth';
import { D1DatabaseAdapter, type D1Database } from '@forge-cms/cloudflare';
import { ForgeCmsRuntime } from '@forge-cms/runtime';
import { collections } from './collections';

export interface ServerEnv {
  DB?: D1Database;
  AUTH_SECRET?: string;
  SETUP_TOKEN?: string;
}

// One isolate, one binding set: cache the promise, but never a rejected one (the next request retries).
let built: Promise<ForgeCmsRuntime<ServerEnv>> | undefined;

export function getRuntime(env: ServerEnv): Promise<ForgeCmsRuntime<ServerEnv>> {
  built ??= build(env).catch((error: unknown) => {
    built = undefined;
    throw error;
  });
  return built;
}

// Built on the first request: Workers does not allow I/O at module load.
async function build(env: ServerEnv): Promise<ForgeCmsRuntime<ServerEnv>> {
  if (!env.DB) throw new Error('Missing D1 binding "DB"');
  const database = new D1DatabaseAdapter();
  const auth = new UsersCollectionAuthAdapter().init({ ...env, userDatabase: database });
  // No `storage`: this CMS has no uploads.
  const runtime = new ForgeCmsRuntime<ServerEnv>({
    collections,
    adapters: { database, auth },
    env
  });
  runtime.init();
  await runtime.syncSchema();
  return runtime;
}
