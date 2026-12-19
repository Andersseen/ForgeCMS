import { describe, expect, it } from 'vitest';
import { Injector, runInInjectionContext } from '@angular/core';
import { CmsApiService, isRevisionConflict } from './api.service.js';
import { EXPECTED_UPDATED_AT_HEADER } from './transport.js';
import { FORGE_CMS_CONFIG, ForgeApiError } from './types.js';
import type { ForgeCmsConfig, ForgeTransportRequest } from './types.js';

// Spec 117 — typed client for the existing version endpoints.

const json = (body: unknown, status = 200): Response =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

function setup(respond: () => Response) {
  const requests: ForgeTransportRequest[] = [];
  const injector = Injector.create({
    providers: [
      {
        provide: FORGE_CMS_CONFIG,
        useValue: {
          transport: async (request: ForgeTransportRequest) => {
            requests.push(request);
            return respond();
          }
        } satisfies ForgeCmsConfig
      },
      { provide: CmsApiService, useClass: CmsApiService, deps: [] }
    ]
  });
  return { api: runInInjectionContext(injector, () => injector.get(CmsApiService)), requests };
}

describe('document version client', () => {
  it('lists, reads and restores through the existing endpoints, ids encoded', async () => {
    const { api, requests } = setup(() => json({ data: [] }));
    await api.listDocumentVersions('posts', 'a/b', { limit: 20, offset: 40 });
    await api.getDocumentVersion('posts', 'p1', 'v 1');
    await api.restoreDocumentVersion('posts', 'p1', 'v1');
    expect(requests.map((r) => [r.method, r.url])).toEqual([
      ['GET', '/api/v1/posts/a%2Fb/versions?limit=20&offset=40'],
      ['GET', '/api/v1/posts/p1/versions/v%201'],
      ['POST', '/api/v1/posts/p1/versions/v1/restore']
    ]);
    expect(requests[2]!.headers[EXPECTED_UPDATED_AT_HEADER]).toBeUndefined();
  });

  it('a conditional restore carries the revision header, never in the URL or body', async () => {
    const { api, requests } = setup(() => json({ data: { id: 'p1' } }));
    await api.restoreDocumentVersion('posts', 'p1', 'v1', {
      expectedUpdatedAt: '2026-12-08T10:00:00.000Z'
    });
    expect(requests[0]!.headers[EXPECTED_UPDATED_AT_HEADER]).toBe('2026-12-08T10:00:00.000Z');
    expect(requests[0]!.url).not.toContain('2026');
    expect(requests[0]!.body).toBeUndefined();
  });

  it('a refused restore is a recognisable revision conflict', async () => {
    const { api } = setup(() =>
      json({ error: { code: 'CONCURRENT_MODIFICATION', message: 'stale' } }, 409)
    );
    const error = await api
      .restoreDocumentVersion('posts', 'p1', 'v1', { expectedUpdatedAt: 'x' })
      .catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ForgeApiError);
    expect(isRevisionConflict(error)).toBe(true);
  });
});
