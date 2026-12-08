import { env } from 'cloudflare:workers';
import { describe } from 'vitest';
import { UsersCollectionAuthAdapter } from '@forge-cms/auth';
import { D1DatabaseAdapter, R2StorageAdapter } from '@forge-cms/cloudflare';
import { ForgeCmsRuntime } from '@forge-cms/runtime';
import { collections } from '../../src/server/api/collections.js';
import {
  runUploadPolicyTests,
  type UploadPolicyWorld
} from '../../src/tests/upload-policy.contract.js';

// Spec 111: the host's upload policy on the real Workers runtime — workerd's own streams and multipart
// parser, a local D1 database and a local R2 bucket (Miniflare; no account, nothing remote).
describe('upload policy — workerd + D1 + R2', () => {
  // One world for the file: the database outlives a test here, and only the first user is the admin.
  let shared: Promise<UploadPolicyWorld> | undefined;
  runUploadPolicyTests(() => (shared ??= build()));

  async function build(): Promise<UploadPolicyWorld> {
    const database = new D1DatabaseAdapter();
    const auth = new UsersCollectionAuthAdapter({ devMode: true }).init({
      ...env,
      userDatabase: database
    });
    const storage = new R2StorageAdapter();
    const runtime = new ForgeCmsRuntime({
      collections,
      adapters: { database, auth, storage },
      env
    });
    runtime.init();
    await runtime.syncSchema();
    const staff = await auth.createUser({
      email: `owner-${crypto.randomUUID()}@policy.test`,
      password: 'password123'
    });
    if (!staff.ok) throw new Error('could not create the fixture user');
    if (staff.user.role !== 'admin') throw new Error('the fixture user is not the first admin');
    return { runtime, storage, staffToken: staff.token, env };
  }
});
