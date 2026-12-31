import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import type { AnalyticsEngineDataset } from '@forge-cms/cloudflare';
import { collectPageview } from './collect';
import { getSummary, parseRange } from './summary';

function dataset() {
  const points: unknown[] = [];
  const binding: AnalyticsEngineDataset = { writeDataPoint: (point) => void points.push(point) };
  return { binding, points };
}
const visit = (body: Record<string, unknown>, binding?: AnalyticsEngineDataset) =>
  collectPageview({
    body,
    dataset: binding,
    requestHost: 'forgecms.dev',
    countryHeader: 'es'
  });

describe('collector (spec 131)', () => {
  it('stores the path, the referring host and the country, and nothing else', () => {
    const { binding, points } = dataset();
    visit(
      {
        pathname: '/es/demo/?utm=1&email=a@b.co#x',
        referrer: 'https://news.example.com/article?id=7',
        ip: '203.0.113.9',
        siteId: 'other-site',
        visitorId: 'v_1'
      },
      binding
    );
    expect(points).toEqual([
      {
        indexes: ['forgecms.dev'],
        blobs: ['pageview', '/es/demo', 'news.example.com', 'ES', ''],
        doubles: [1]
      }
    ]);
  });

  it('ignores the admin, unknown paths and invalid bodies pretending to be pages', () => {
    const { binding, points } = dataset();
    for (const pathname of ['/admin/users', '/api/v1/posts', '/buy-pills', '/docs/a/b'])
      visit({ pathname }, binding);
    expect(points).toEqual([]);
  });

  it('writes nothing, without failing, where there is no dataset (previews, local)', () => {
    expect(() => visit({ pathname: '/' })).not.toThrow();
  });
});

describe('summary (spec 131)', () => {
  it('accepts only the ranges of the dashboard', () => {
    expect(parseRange('7d')).toBe('7d');
    expect(parseRange('1y')).toBeUndefined();
    expect(parseRange(['7d'])).toBeUndefined();
  });

  it('says it is not configured without both secrets, and never calls Cloudflare', async () => {
    const createClient = vi.fn();
    expect(await getSummary('7d', {}, createClient)).toEqual({ configured: false });
    expect(await getSummary('7d', { CLOUDFLARE_ACCOUNT_ID: 'a' }, createClient)).toEqual({
      configured: false
    });
    expect(createClient).not.toHaveBeenCalled();
  });

  it('reads the dataset the binding writes', async () => {
    // Vitest runs from apps/www or from the repository root.
    const wrangler = readFileSync(
      ['../../wrangler.toml', 'wrangler.toml'].find((path) => existsSync(path)) ?? '',
      'utf8'
    );
    const createClient = vi.fn((_options: { dataset: string }) => ({
      getSummary: vi.fn().mockResolvedValue({ totals: {} })
    }));
    await getSummary(
      '30d',
      { CLOUDFLARE_ACCOUNT_ID: 'a', CLOUDFLARE_ANALYTICS_TOKEN: 't' },
      createClient
    );
    const used = createClient.mock.calls[0]?.[0].dataset;
    expect(wrangler).toContain(`dataset = "${used}"`);
  });
});
