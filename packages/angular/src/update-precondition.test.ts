import { describe, expect, it } from 'vitest';
import { Injector, runInInjectionContext } from '@angular/core';
import { CmsApiService, isRevisionConflict } from './api.service.js';
import { EXPECTED_UPDATED_AT_HEADER } from './transport.js';
import { FORGE_CMS_CONFIG, ForgeApiError } from './types.js';
import type { ForgeCmsConfig, ForgeTransportRequest } from './types.js';

// Spec 111 — the optional update precondition of `updateDocument` / `setDocumentStatus`.

const REVISION = '2026-12-08T10:00:00.000Z';

const json = (body: unknown, status = 200): Response =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

function setup(
  config: Omit<ForgeCmsConfig, 'transport'> = {},
  respond: () => Response = () => json({ data: { id: 'p1' } })
) {
  const requests: ForgeTransportRequest[] = [];
  const injector = Injector.create({
    providers: [
      {
        provide: FORGE_CMS_CONFIG,
        useValue: {
          ...config,
          transport: async (request: ForgeTransportRequest) => {
            requests.push(request);
            return respond();
          }
        } satisfies ForgeCmsConfig
      },
      { provide: CmsApiService, useClass: CmsApiService, deps: [] }
    ]
  });
  const api = runInInjectionContext(injector, () => injector.get(CmsApiService));
  return { api, requests };
}

describe('update precondition', () => {
  it('an update without it is byte-identical to before: same URL, same headers', async () => {
    const { api, requests } = setup();
    await api.updateDocument('posts', 'p1', { title: 'a' });
    await api.updateDocument('posts', 'p1', { title: 'a' }, { locale: 'es' });
    await api.setDocumentStatus('posts', 'p1', 'published');
    expect(requests.map((r) => [r.method, r.url, r.headers])).toEqual([
      ['PUT', '/api/v1/posts/p1', { 'content-type': 'application/json' }],
      ['PUT', '/api/v1/posts/p1?locale=es', { 'content-type': 'application/json' }],
      ['PUT', '/api/v1/posts/p1', { 'content-type': 'application/json' }]
    ]);
  });

  it('sends the revision as a header and never in the URL or the body', async () => {
    const { api, requests } = setup();
    await api.updateDocument(
      'posts',
      'p1',
      { title: 'a' },
      { locale: 'es', expectedUpdatedAt: REVISION }
    );
    await api.setDocumentStatus('posts', 'p1', 'draft', { expectedUpdatedAt: REVISION });

    expect(requests[0]?.url).toBe('/api/v1/posts/p1?locale=es');
    expect(requests[1]?.url).toBe('/api/v1/posts/p1');
    for (const request of requests) {
      expect(request.headers[EXPECTED_UPDATED_AT_HEADER]).toBe(REVISION);
      expect(request.url).not.toContain('2026');
      expect(String(request.body)).not.toContain(REVISION);
    }
    expect(requests[0]?.body).toBe(JSON.stringify({ title: 'a' }));
  });

  it('keeps the credential rules: the token only goes to a credential target, the revision is not a credential', async () => {
    const trusted = setup({ authToken: 'secret-token' });
    await trusted.api.updateDocument('posts', 'p1', {}, { expectedUpdatedAt: REVISION });
    expect(trusted.requests[0]?.headers['authorization']).toBe('Bearer secret-token');
    expect(trusted.requests[0]?.credentials).toBe('include');

    const foreign = setup({ authToken: 'secret-token', baseUrl: 'https://other.example/api/v1' });
    await foreign.api.updateDocument('posts', 'p1', {}, { expectedUpdatedAt: REVISION });
    expect(foreign.requests[0]?.headers).toEqual({
      'content-type': 'application/json',
      [EXPECTED_UPDATED_AT_HEADER]: REVISION
    });
    expect(foreign.requests[0]?.credentials).toBe('omit');
  });

  it.each([
    ['empty', ''],
    ['a line break', `${REVISION}\r\nx-injected: 1`],
    ['a list', `${REVISION}, ${REVISION}`],
    ['not a string', 42 as unknown as string],
    ['null', null as unknown as string]
  ])(
    'refuses %s before any request instead of sending an unconditional update',
    async (_l, value) => {
      const { api, requests } = setup();
      await expect(
        api.updateDocument('posts', 'p1', {}, { expectedUpdatedAt: value })
      ).rejects.toBeInstanceOf(TypeError);
      await expect(
        api.setDocumentStatus('posts', 'p1', 'draft', { expectedUpdatedAt: value })
      ).rejects.toBeInstanceOf(TypeError);
      expect(requests).toEqual([]);
    }
  );

  it('a stale revision rejects with a distinguishable 409; a uniqueness 409 is not a revision conflict', async () => {
    const stale = setup({}, () =>
      json(
        {
          error: { code: 'CONCURRENT_MODIFICATION', message: 'no longer at the expected revision' }
        },
        409
      )
    );
    const error = await stale.api
      .updateDocument('posts', 'p1', {}, { expectedUpdatedAt: REVISION })
      .catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ForgeApiError);
    expect(error).toMatchObject({ kind: 'http', status: 409, code: 'CONCURRENT_MODIFICATION' });
    expect(isRevisionConflict(error)).toBe(true);

    const unique = setup({}, () =>
      json({ error: { code: 'UNIQUE_CONSTRAINT', message: 'Slug already exists' } }, 409)
    );
    const other = await unique.api.updateDocument('posts', 'p1', {}).catch((e: unknown) => e);
    expect(isRevisionConflict(other)).toBe(false);
    expect(isRevisionConflict(new Error('x'))).toBe(false);
  });
});
