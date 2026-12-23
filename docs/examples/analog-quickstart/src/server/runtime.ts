import { UsersCollectionAuthAdapter } from '@forge-cms/auth';
import { InMemoryDatabaseAdapter } from '@forge-cms/db';
import { DatabaseAuthThrottle, ForgeCmsRuntime } from '@forge-cms/runtime';
import { InMemoryStorageAdapter } from '@forge-cms/storage';
import { collections } from './collections';

let server: ReturnType<typeof buildServer> | undefined;

/** Built on the first request (not at module load) and shared afterwards. */
export function getServer() {
  server ??= buildServer();
  return server;
}

async function buildServer() {
  // Signs the session tokens: at least 32 bytes of randomness, the same value on every start.
  const secret = process.env['AUTH_SECRET'];
  if (!secret) throw new Error('AUTH_SECRET is not set. Start the app with your .env file.');
  const env = { AUTH_SECRET: secret };

  // DEVELOPMENT ADAPTERS: everything is lost when the server restarts. A real deployment uses a durable
  // profile (D1 + R2, or libSQL + S3): see the Deployment guide.
  const database = new InMemoryDatabaseAdapter();
  const auth = new UsersCollectionAuthAdapter().init({ ...env, userDatabase: database });

  const runtime = new ForgeCmsRuntime({
    collections,
    adapters: { database, auth, storage: new InMemoryStorageAdapter() },
    env
  });
  runtime.init();
  await runtime.syncSchema();

  // Sign-in attempt limits, kept in the same database.
  const authThrottle = new DatabaseAuthThrottle({ database });
  await authThrottle.syncSchema();
  return { runtime, authThrottle };
}
