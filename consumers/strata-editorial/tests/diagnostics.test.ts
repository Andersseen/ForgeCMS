import { describe, expect, it } from 'vitest';

import {
  correlationId,
  createDiagnostics,
  outcomeOf,
  routeClass,
  safeMethod,
  sanitize
} from '../src/server/diagnostics/diagnostics';
import { CANARIES, EDITORS } from '../scripts/fixture';

const lines = () => {
  const out: string[] = [];
  const log = createDiagnostics({
    build: 'test-build',
    sink: (l) => out.push(l),
    now: () => new Date('2026-12-02T00:00:00.000Z')
  });
  return { out, log };
};

describe('structured diagnostics', () => {
  it('emits one JSON object per line with timestamp, event, build, correlation id, outcome and duration', () => {
    const { out, log } = lines();
    log.emit(
      'request.complete',
      { route: 'editorial.api', method: 'GET', status: 200, outcome: 'ok', durationMs: 12.4 },
      'abcd1234-ef'
    );
    expect(out).toHaveLength(1);
    expect(out[0]).not.toContain('\n');
    expect(JSON.parse(out[0]!)).toEqual({
      ts: '2026-12-02T00:00:00.000Z',
      event: 'request.complete',
      build: 'test-build',
      cid: 'abcd1234-ef',
      route: 'editorial.api',
      method: 'GET',
      status: 200,
      outcome: 'ok',
      durationMs: 12
    });
  });

  it('drops unknown fields and every non-token string: secrets cannot ride on an event', () => {
    const { out, log } = lines();
    const secrets = [
      CANARIES.authSecret,
      EDITORS.ana.email,
      EDITORS.ana.password,
      CANARIES.anaDraft,
      'forge_session=abc.def',
      'Bearer eyJhbGciOi',
      'file:/var/lib/forge-editorial/editorial.db',
      'libsql://user:token@db.example',
      '/api/editorial/posts?q=secret-search',
      'Error: Cannot read private title\n    at x (/srv/app.js:1:1)'
    ];
    for (const secret of secrets) {
      log.emit('controller.failure', {
        errorClass: secret,
        route: secret,
        body: secret,
        cookie: secret,
        email: secret,
        message: secret,
        stack: secret
      });
      log.emit('auth.failure', {
        route: secret,
        status: 401,
        password: secret,
        authorization: secret
      });
      log.emit('hydration', {
        host: secret,
        outcome: secret,
        failureCategory: secret,
        recovery: secret,
        props: secret
      });
    }
    const all = out.join('\n');
    for (const secret of secrets) expect(all).not.toContain(secret);
    expect(all).not.toMatch(/forge_session|Bearer|libsql|editorial\.db|secret-search|Cannot read/);
    for (const line of out) expect(() => JSON.parse(line)).not.toThrow();
  });

  it('sanitize keeps only valid typed fields', () => {
    expect(
      sanitize('request.complete', {
        route: 'a b',
        status: '200',
        durationMs: -5,
        method: 'GET',
        extra: 1
      })
    ).toEqual({
      method: 'GET',
      durationMs: 0
    });
    expect(
      sanitize('controller.failure', { errorClass: 'TypeError', route: 'editorial.api' })
    ).toEqual({ errorClass: 'TypeError', route: 'editorial.api' });
    expect(
      sanitize('hydration', { buildMismatch: 'yes', discovered: 3.7, committed: Number.NaN })
    ).toEqual({ discovered: 4 });
  });

  it('a hostile correlation id (log injection, oversize, unicode) is replaced; a good one is kept', () => {
    const generated = () => 'generated-0001';
    for (const bad of [
      'x\n{"event":"forged"}',
      'a'.repeat(200),
      'short',
      '<script>alert(1)</script>',
      'id with spaces 12345',
      'ünïcode-correlation-id',
      ''
    ]) {
      expect(correlationId(bad, generated)).toBe('generated-0001');
    }
    expect(correlationId('3f2b1c9e-aaaa-4bbb-8ccc-123456789abc', generated)).toBe(
      '3f2b1c9e-aaaa-4bbb-8ccc-123456789abc'
    );
    expect(correlationId(undefined, generated)).toBe('generated-0001');
    // And the emitter itself refuses a bad id even if a caller forgot to validate.
    const { out, log } = lines();
    log.emit('db.health', { state: 'ok' }, 'x\n{"event":"forged"}');
    expect(out[0]).not.toContain('forged');
    expect(JSON.parse(out[0]!)).not.toHaveProperty('cid');
  });

  it('route classes never contain slugs, ids or query strings', () => {
    expect(routeClass('/posts/ana-draft-investigation')).toBe('post.document');
    expect(routeClass('/api/editorial/posts/abc123/status')).toBe('editorial.api');
    expect(routeClass('/api/content/users/42')).toBe('content.api');
    expect(routeClass('/studio/collections/posts/doc-9')).toBe('studio.page');
    expect(routeClass('/workspace/xyz')).toBe('workspace.page');
    expect(routeClass('/anything/else')).toBe('other');
    expect(safeMethod('PROPFIND')).toBe('OTHER');
    expect([200, 204, 301, 400, 401, 403, 404, 429, 500].map(outcomeOf)).toEqual([
      'ok',
      'ok',
      'ok',
      'client-error',
      'refused',
      'refused',
      'client-error',
      'throttled',
      'server-error'
    ]);
  });

  it('a canary shaped like every allowed vocabulary is still only accepted when it IS a member', () => {
    const { out, log } = lines();
    log.emit('request.complete', {
      route: CANARIES.authSecret,
      method: CANARIES.anaDraft,
      outcome: 'DRAFT_CANARY',
      status: 200,
      durationMs: 1
    });
    log.emit('db.health', { state: CANARIES.benDraft });
    expect(out.join('')).not.toMatch(/CANARY/);
  });

  it('a failing sink never throws into the request', () => {
    const log = createDiagnostics({
      build: 'b',
      sink: () => {
        throw new Error('disk full');
      }
    });
    expect(() => log.emit('app.start', { runtime: 'node' })).not.toThrow();
  });
});
