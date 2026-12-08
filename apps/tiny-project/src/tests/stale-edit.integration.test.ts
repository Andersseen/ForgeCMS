/// <reference types="node" />
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import { Injector, runInInjectionContext } from '@angular/core';
import {
  ApiValidationError,
  CmsApiService,
  FORGE_CMS_CONFIG,
  ForgeApiError,
  fetchTransport,
  isRevisionConflict,
  type ForgeCmsConfig,
  type ForgeTransport
} from '@forge-cms/angular';
import type { ApiContext } from '@forge-cms/api';
import { UsersCollectionAuthAdapter, defineUsersCollection } from '@forge-cms/auth';
import { defineCollection, defineField } from '@forge-cms/core';
import {
  InMemoryDatabaseAdapter,
  LibSqlDatabaseAdapter,
  type DatabaseAdapter
} from '@forge-cms/db';
import { ForgeCmsRuntime, handleLogin, handleRead, handleUpdate } from '@forge-cms/runtime';
import { InMemoryStorageAdapter } from '@forge-cms/storage';

/**
 * Spec 111 acceptance: two signed-in editors, each a real `CmsApiService` with its own cookie jar,
 * editing one document over **real HTTP** — SDK → `handleUpdate` → the Local API's atomic conditional
 * write → the database. Public package exports only; no mocked transport and no mocked database.
 */

const isStaff = (user: { role?: string } | null) =>
  user?.role === 'admin' || user?.role === 'editor';
const fields = { title: defineField.text({ required: true }), body: defineField.text() };
const access = {
  read: () => true,
  update: ({ user }: { user: { role?: string } | null }) => isStaff(user)
};
const collections = [
  defineUsersCollection(),
  defineCollection({ slug: 'pages', fields, access }),
  defineCollection({ slug: 'articles', versions: true, drafts: true, fields, access })
];

const USERS = {
  ana: { email: 'ana@stale.test', password: 'ana-password-123', role: 'admin' as const },
  ben: { email: 'ben@stale.test', password: 'ben-password-123', role: 'editor' as const },
  vera: { email: 'vera@stale.test', password: 'vera-password-123', role: 'viewer' as const }
};

const adapters: [string, () => DatabaseAdapter][] = [
  ['InMemory', () => new InMemoryDatabaseAdapter()],
  ['libSQL', () => new LibSqlDatabaseAdapter('file::memory:')]
];

describe.each(adapters)('stale edits over real HTTP on %s', (_name, makeDatabase) => {
  let server: Server;
  let origin: string;
  let runtime: ForgeCmsRuntime;
  let database: DatabaseAdapter;

  async function toWebRequest(req: IncomingMessage): Promise<Request> {
    const chunks: Buffer[] = [];
    for await (const chunk of req) chunks.push(chunk as Buffer);
    const headers = new Headers();
    for (const [key, value] of Object.entries(req.headers)) {
      if (typeof value === 'string') headers.set(key, value);
    }
    const method = req.method ?? 'GET';
    return new Request(`${origin}${req.url ?? '/'}`, {
      method,
      headers,
      ...(method !== 'GET' && chunks.length > 0 && { body: Buffer.concat(chunks) })
    });
  }

  async function route(request: Request): Promise<Response> {
    const url = new URL(request.url);
    const [, api, version, collection, id] = url.pathname.split('/');
    const context = (params: Record<string, string> = {}): ApiContext => ({
      request,
      params,
      env: undefined
    });
    if (url.pathname === '/api/auth/login') {
      return handleLogin(context(), { runtime, cookie: { secure: false } });
    }
    if (api === 'api' && version === 'v1' && collection !== undefined && id !== undefined) {
      const params = { collection, id: decodeURIComponent(id) };
      if (request.method === 'GET') return handleRead(context(params), { runtime });
      if (request.method === 'PUT') return handleUpdate(context(params), { runtime });
    }
    return new Response('{}', { status: 404 });
  }

  /** One browser: its own cookie jar over the public `fetchTransport`. */
  async function browser(user: { email: string; password: string }): Promise<CmsApiService> {
    const cookies = new Map<string, string>();
    const transport: ForgeTransport = async (request) => {
      const headers: Record<string, string> = { ...request.headers, origin };
      if (cookies.size > 0) {
        headers['cookie'] = [...cookies].map(([name, value]) => `${name}=${value}`).join('; ');
      }
      const response = await fetchTransport({ ...request, headers });
      for (const line of response.headers.getSetCookie()) {
        const [name, value = ''] = line.split(';')[0]!.split('=');
        cookies.set(name!.trim(), value);
      }
      return response;
    };
    const config: ForgeCmsConfig = {
      baseUrl: `${origin}/api/v1`,
      authBaseUrl: `${origin}/api/auth`,
      trustedOrigins: [origin],
      transport
    };
    const injector = Injector.create({
      providers: [
        { provide: FORGE_CMS_CONFIG, useValue: config },
        { provide: CmsApiService, useClass: CmsApiService, deps: [] }
      ]
    });
    const api = runInInjectionContext(injector, () => injector.get(CmsApiService));
    await api.login(user.email, user.password);
    return api;
  }

  beforeAll(async () => {
    database = makeDatabase();
    database.init();
    const auth = new UsersCollectionAuthAdapter({ devMode: true }).init({ userDatabase: database });
    runtime = new ForgeCmsRuntime({
      collections,
      adapters: { database, auth, storage: new InMemoryStorageAdapter() }
    });
    runtime.init();
    await runtime.syncSchema();
    for (const user of Object.values(USERS)) {
      const created = await auth.createUser(user);
      if (!created.ok) throw new Error(`could not seed ${user.email}`);
    }
    server = createServer((req: IncomingMessage, res: ServerResponse) => {
      void (async () => {
        const response = await route(await toWebRequest(req));
        const headers: Record<string, string | string[]> = {};
        response.headers.forEach((value, key) => {
          if (key !== 'set-cookie') headers[key] = value;
        });
        const setCookie = response.headers.getSetCookie();
        if (setCookie.length > 0) headers['set-cookie'] = setCookie;
        res.writeHead(response.status, headers);
        res.end(Buffer.from(await response.arrayBuffer()));
      })();
    });
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  });

  afterAll(async () => {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  });

  describe.each(['pages', 'articles'])('%s', (collection) => {
    const versioned = collection === 'articles';
    const seed = async () =>
      String((await runtime.create({ collection, data: { title: 'v0', body: 'original' } })).id);
    const stored = (id: string) => runtime.findByID({ collection, id });

    it('two sessions open the same revision: the first save commits, the second is refused and keeps nothing on the server', async () => {
      const id = await seed();
      const [ana, ben] = await Promise.all([browser(USERS.ana), browser(USERS.ben)]);

      const anaCopy = await ana.getDocument(collection, id);
      const benCopy = await ben.getDocument(collection, id);
      expect(anaCopy['updated_at']).toBe(benCopy['updated_at']);
      const opened = String(anaCopy['updated_at']);

      const saved = await ana.updateDocument(
        collection,
        id,
        { title: 'ana' },
        { expectedUpdatedAt: opened }
      );
      expect(String(saved['updated_at']) > opened).toBe(true);

      const refused = await ben
        .updateDocument(
          collection,
          id,
          { title: 'ben', body: 'ben body' },
          { expectedUpdatedAt: opened }
        )
        .catch((error: unknown) => error);
      expect(refused).toBeInstanceOf(ForgeApiError);
      expect(refused).toMatchObject({ status: 409, code: 'CONCURRENT_MODIFICATION' });
      expect(isRevisionConflict(refused)).toBe(true);

      // The first save is intact.
      expect(await stored(id)).toMatchObject({ title: 'ana', body: 'original' });

      // Reload, then save: accepted, on top of the first editor's work.
      const reloaded = await ben.getDocument(collection, id);
      expect(reloaded['title']).toBe('ana');
      await ben.updateDocument(
        collection,
        id,
        { body: 'ben body' },
        { expectedUpdatedAt: String(reloaded['updated_at']) }
      );
      expect(await stored(id)).toMatchObject({ title: 'ana', body: 'ben body' });
      if (versioned) {
        // Created, first save, save after reload: the refused save left no snapshot behind.
        const history = await runtime.listVersions({ collection: 'articles', documentId: id });
        expect(history).toHaveLength(3);
      }
    });

    it('simultaneous conditional saves from two sessions: exactly one commits', async () => {
      const id = await seed();
      const [ana, ben] = await Promise.all([browser(USERS.ana), browser(USERS.ben)]);
      const opened = String((await ana.getDocument(collection, id))['updated_at']);

      const results = await Promise.allSettled(
        Array.from({ length: 6 }, (_, i) =>
          (i % 2 === 0 ? ana : ben).updateDocument(
            collection,
            id,
            { title: `writer ${i}` },
            { expectedUpdatedAt: opened }
          )
        )
      );
      const won = results.filter((r) => r.status === 'fulfilled');
      expect(won).toHaveLength(1);
      for (const lost of results.filter((r) => r.status === 'rejected')) {
        expect(isRevisionConflict(lost.reason)).toBe(true);
      }
      const winner = won[0]?.status === 'fulfilled' ? won[0].value['title'] : undefined;
      expect((await stored(id)).title).toBe(winner);
    });

    it('a viewer is refused with 403 and an invalid document with 400, never as a conflict', async () => {
      const id = await seed();
      const [ben, vera] = await Promise.all([browser(USERS.ben), browser(USERS.vera)]);
      const opened = String((await ben.getDocument(collection, id))['updated_at']);

      for (const revision of [opened, '1999-01-01T00:00:00.000Z']) {
        const denied = await vera
          .updateDocument(collection, id, { title: 'x' }, { expectedUpdatedAt: revision })
          .catch((error: unknown) => error);
        expect(denied).toMatchObject({ status: 403 });
        expect(isRevisionConflict(denied)).toBe(false);
      }

      const invalid = await ben
        .updateDocument(collection, id, { title: '' }, { expectedUpdatedAt: opened })
        .catch((error: unknown) => error);
      expect(invalid).toBeInstanceOf(ApiValidationError);
      expect(await stored(id)).toMatchObject({ title: 'v0' });

      // Neither refusal consumed the revision.
      await ben.updateDocument(collection, id, { title: 'ok' }, { expectedUpdatedAt: opened });
      expect((await stored(id)).title).toBe('ok');
    });

    it('an update without a revision still overwrites, as in every earlier 1.x release', async () => {
      const id = await seed();
      const [ana, ben] = await Promise.all([browser(USERS.ana), browser(USERS.ben)]);
      await ana.updateDocument(collection, id, { title: 'ana' });
      await ben.updateDocument(collection, id, { title: 'ben' });
      expect((await stored(id)).title).toBe('ben');
    });

    if (versioned) {
      it('publishing is conditional too: a stale publish is refused and the draft stays a draft', async () => {
        const id = await seed();
        const [ana, ben] = await Promise.all([browser(USERS.ana), browser(USERS.ben)]);
        const opened = String((await ben.getDocument(collection, id))['updated_at']);
        await ana.updateDocument(
          collection,
          id,
          { title: 'ana draft' },
          { expectedUpdatedAt: opened }
        );

        const refused = await ben
          .setDocumentStatus(collection, id, 'published', { expectedUpdatedAt: opened })
          .catch((error: unknown) => error);
        expect(isRevisionConflict(refused)).toBe(true);
        expect(await stored(id)).toMatchObject({ title: 'ana draft', _status: 'draft' });

        const current = String((await stored(id)).updated_at);
        await ben.setDocumentStatus(collection, id, 'published', { expectedUpdatedAt: current });
        expect((await stored(id))._status).toBe('published');
      });
    }
  });
});
