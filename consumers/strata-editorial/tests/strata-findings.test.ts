// Executable pins of the Strata RC contract the consumer depends on (ADOPTION-REPORT.md, findings S-1, S-2).
// S-1 and S-2 are RESOLVED in 1.0.0-rc.0; these tests now pin the CORRECTED behaviour and the consumer's use
// of it. Historical (pre-RC) behaviour stays recorded in ADOPTION-REPORT.md. Nothing here patches Strata.
import { Controller, Get } from '@strata-sc/core';
import { registerControllers } from '@strata-sc/analog';
import type { NitroRouter, StrataAnalogRequest } from '@strata-sc/analog';
import { SESSION_COOKIE_NAME } from '@forge-cms/auth';
import { describe, expect, it, vi } from 'vitest';

import { configuredPublicOrigin, parseOrigin } from '../src/server/lib/public-origin';
import { csrfGuard } from '../src/server/strata/editorial.controller';

type Handler = (event: never) => unknown;

function probe(publicOrigin?: string) {
  let seen: URL | undefined;
  @Controller('/api/probe')
  class ProbeController {
    @Get('/')
    read(request: StrataAnalogRequest) {
      seen = request.url;
      return { ok: true };
    }
  }
  const handlers: Handler[] = [];
  const router: NitroRouter = {
    add: (_path, handler) => {
      handlers.push(handler as never);
      return undefined;
    }
  };
  registerControllers(router, [ProbeController], publicOrigin ? { publicOrigin } : {});
  // The shape H3 1.15 hands a node-server route: no `web`, a Node request with a Host header.
  const call = async (headers: Record<string, string>, path = '/api/probe/?q=a%20b&x=1&x=2') => {
    await handlers[0]?.({
      method: 'GET',
      path,
      headers: new Headers(headers),
      context: {},
      node: { req: { method: 'GET', url: path, headers } }
    } as never);
    return seen;
  };
  return call;
}

describe('S-1 (resolved in 1.0.0-rc.0): request.url origin', () => {
  it('is exactly publicOrigin whatever Host / X-Forwarded-* / Forwarded say; path and query are kept', async () => {
    const url = await probe('https://editorial.example')({
      host: 'evil.example:9',
      'x-forwarded-host': 'evil.example',
      'x-forwarded-proto': 'http',
      forwarded: 'host=evil.example;proto=http'
    });
    expect(url?.origin).toBe('https://editorial.example');
    expect(url?.pathname).toBe('/api/probe/');
    expect(url?.search).toBe('?q=a%20b&x=1&x=2');
  });

  it('without publicOrigin is TRANSPORT information (never forwarded headers), so the consumer ignores it', async () => {
    const url = await probe()({
      host: 'editorial.example:8443',
      'x-forwarded-proto': 'https',
      'x-forwarded-host': 'attacker.example'
    });
    expect(url?.origin).toBe('http://editorial.example:8443');
    expect(url?.origin).not.toContain('attacker');
  });
});

describe('trusted public origin configuration', () => {
  it('accepts a bare http(s) origin and normalises it', () => {
    expect(parseOrigin('https://editorial.example/')).toBe('https://editorial.example');
    expect(parseOrigin('http://127.0.0.1:4610')).toBe('http://127.0.0.1:4610');
  });

  it.each([
    '',
    'editorial.example',
    'ftp://x.example',
    'https://x.example/path',
    'https://u:p@x.example',
    'https://x.example/?q=1'
  ])('rejects %j at the initialization boundary', (bad) => {
    expect(() => parseOrigin(bad)).toThrow();
  });

  it('is undefined when unset and throws when set but malformed', () => {
    expect(configuredPublicOrigin({ process: { env: {} } })).toBeUndefined();
    expect(
      configuredPublicOrigin({ process: { env: { EDITORIAL_PUBLIC_ORIGIN: 'https://a.example' } } })
    ).toBe('https://a.example');
    expect(() =>
      configuredPublicOrigin({ process: { env: { EDITORIAL_PUBLIC_ORIGIN: 'nope' } } })
    ).toThrow();
  });
});

describe('csrfGuard (ForgeCMS assertCsrfSafe against the trusted origin)', () => {
  const request = (headers: Record<string, string>, origin = 'https://editorial.example') =>
    ({
      method: 'POST',
      url: new URL('/api/editorial/posts/1/status', origin),
      headers: new Headers(headers)
    }) as unknown as StrataAnalogRequest;
  const run = (headers: Record<string, string>, origin?: string) =>
    csrfGuard({ request: request(headers, origin) } as never);

  it('fails closed when no trusted origin is configured', async () => {
    vi.stubEnv('EDITORIAL_PUBLIC_ORIGIN', '');
    // process.env is read live by configuredPublicOrigin(); an empty value means unset.
    expect(
      await run({ cookie: `${SESSION_COOKIE_NAME}=x`, origin: 'https://editorial.example' })
    ).toMatchObject({ allow: false, status: 403 });
    vi.unstubAllEnvs();
  });

  it('allows the same origin, refuses cross-origin and Origin-less cookie mutations', async () => {
    vi.stubEnv('EDITORIAL_PUBLIC_ORIGIN', 'https://editorial.example');
    expect(
      await run({ cookie: `${SESSION_COOKIE_NAME}=x`, origin: 'https://editorial.example' })
    ).toMatchObject({ allow: true });
    expect(
      await run({ cookie: `${SESSION_COOKIE_NAME}=x`, origin: 'https://evil.example' })
    ).toMatchObject({ allow: false, status: 403 });
    expect(
      await run({
        cookie: `${SESSION_COOKIE_NAME}=x`,
        origin: 'https://evil.example',
        'x-forwarded-host': 'editorial.example'
      })
    ).toMatchObject({ allow: false });
    expect(await run({ cookie: `${SESSION_COOKIE_NAME}=x` })).toMatchObject({ allow: false });
    vi.unstubAllEnvs();
  });
});
