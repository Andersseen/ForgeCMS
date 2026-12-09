/// <reference types="node" />
import { afterAll, describe } from 'vitest';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { UsersCollectionAuthAdapter } from '@forge-cms/auth';
import { LibSqlDatabaseAdapter } from '@forge-cms/db';
import { ForgeCmsRuntime } from '@forge-cms/runtime';
import { InMemoryStorageAdapter } from '@forge-cms/storage';
import { collections } from '../server/api/collections';
import { runUploadPolicyTests } from './upload-policy.contract';

// Spec 111: the host's upload policy on an on-disk libSQL database with in-process object storage. The
// same contract runs against a real S3 service in `portable-storage.integration.test.ts` (`pnpm test:s3`)
// and on workerd + D1 + R2 in `test/workers/upload-policy.test.ts` (`pnpm test:cloudflare`).

const dirs: string[] = [];
afterAll(() => {
  for (const dir of dirs) rmSync(dir, { recursive: true, force: true });
});

describe('upload policy — on-disk libSQL', () => {
  runUploadPolicyTests(async () => {
    const dir = mkdtempSync(join(tmpdir(), 'forge-upload-policy-'));
    dirs.push(dir);
    const database = new LibSqlDatabaseAdapter(`file:${join(dir, 'forge.db')}`).init();
    const auth = new UsersCollectionAuthAdapter({ devMode: true }).init({ userDatabase: database });
    const storage = new InMemoryStorageAdapter();
    const runtime = new ForgeCmsRuntime({ collections, adapters: { database, auth, storage } });
    runtime.init();
    await runtime.syncSchema();
    const staff = await auth.createUser({ email: 'owner@policy.test', password: 'password123' });
    if (!staff.ok) throw new Error('could not create the fixture user');
    return { runtime, storage, staffToken: staff.token };
  });
});
