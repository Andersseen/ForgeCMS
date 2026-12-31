// @vitest-environment node
import { afterEach, describe, expect, it, vi } from 'vitest';
import { UsersCollectionAuthAdapter } from '@forge-cms/auth';
import { InMemoryDatabaseAdapter } from '@forge-cms/db';
import { createFirstAdmin } from './first-admin';

const PASSWORD = 'a long passphrase for the test';

async function installation() {
  const db = new InMemoryDatabaseAdapter();
  const auth = new UsersCollectionAuthAdapter({ devMode: true }).init({ userDatabase: db });
  await auth.syncSchema();
  return { db, auth };
}

describe('createFirstAdmin (spec 132)', () => {
  afterEach(() => vi.restoreAllMocks());

  it('creates the administrator of an installation without users, who can sign in', async () => {
    const { auth } = await installation();
    await createFirstAdmin(auth, {
      FORGE_ADMIN_EMAIL: ' Owner@Example.com\n',
      FORGE_ADMIN_PASSWORD: PASSWORD
    });
    expect(await auth.listUsers()).toMatchObject([{ email: 'owner@example.com', role: 'admin' }]);
    expect((await auth.login('owner@example.com', PASSWORD)).ok).toBe(true);
  });

  it('never touches an installation that has users: no reset, no second administrator', async () => {
    const { auth } = await installation();
    await auth.createUser({
      email: 'a@example.com',
      password: 'the first password',
      role: 'admin'
    });
    await createFirstAdmin(auth, {
      FORGE_ADMIN_EMAIL: 'a@example.com',
      FORGE_ADMIN_PASSWORD: PASSWORD
    });
    expect(await auth.listUsers()).toHaveLength(1);
    expect((await auth.login('a@example.com', 'the first password')).ok).toBe(true);
    expect((await auth.login('a@example.com', PASSWORD)).ok).toBe(false);
  });

  it('does nothing unless both values are there', async () => {
    const { auth } = await installation();
    await createFirstAdmin(auth, undefined);
    await createFirstAdmin(auth, { FORGE_ADMIN_EMAIL: 'a@example.com' });
    await createFirstAdmin(auth, { FORGE_ADMIN_PASSWORD: PASSWORD });
    expect(await auth.listUsers()).toEqual([]);
  });

  it('refuses a short password or a bad address, keeps the site up and logs neither value', async () => {
    const { auth } = await installation();
    const log = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    await createFirstAdmin(auth, {
      FORGE_ADMIN_EMAIL: 'owner@example.com',
      FORGE_ADMIN_PASSWORD: 'elevenchars'
    });
    await createFirstAdmin(auth, {
      FORGE_ADMIN_EMAIL: 'not-an-address',
      FORGE_ADMIN_PASSWORD: PASSWORD
    });
    expect(await auth.listUsers()).toEqual([]);
    const logged = JSON.stringify(log.mock.calls);
    expect(logged).toContain('weak-password');
    expect(logged).toContain('invalid-email');
    for (const value of ['elevenchars', PASSWORD, 'owner@example.com', 'not-an-address'])
      expect(logged).not.toContain(value);
  });

  it('a database failure does not stop the site either', async () => {
    const { auth } = await installation();
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    vi.spyOn(auth, 'bootstrapAdmin').mockRejectedValue(new Error('D1 is away'));
    await expect(
      createFirstAdmin(auth, {
        FORGE_ADMIN_EMAIL: 'owner@example.com',
        FORGE_ADMIN_PASSWORD: PASSWORD
      })
    ).resolves.toBeUndefined();
  });
});
