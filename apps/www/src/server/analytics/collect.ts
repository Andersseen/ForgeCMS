import {
  AnalyticsEngineWriter,
  NoopAnalyticsWriter,
  sanitizeCountry,
  sanitizePathname,
  sanitizeReferrerHost,
  type AnalyticsEngineDataset
} from '@forge-cms/cloudflare';
import { isPublicAnalyticsPath } from '../../app/public-path';

export const SITE_ID = 'forgecms.dev';

export interface CollectInput {
  body: Record<string, unknown>;
  /** Absent in previews and locally: then nothing is written. */
  dataset: AnalyticsEngineDataset | undefined;
  requestHost: string;
  /** The `CF-IPCountry` request header. */
  countryHeader: string | undefined;
}

/** Spec 131: one visit to a public page. The recipe of the Analytics guide, plus the list of public pages. */
export function collectPageview({ body, dataset, requestHost, countryHeader }: CollectInput): void {
  const pathname = sanitizePathname(body['pathname']);
  if (!isPublicAnalyticsPath(pathname)) return;
  const writer = dataset
    ? new AnalyticsEngineWriter().init({ ANALYTICS: dataset })
    : new NoopAnalyticsWriter();
  writer.recordPageview({
    siteId: SITE_ID,
    // `/demo` and `/demo/` are one page.
    pathname: pathname.length > 1 ? pathname.replace(/\/$/, '') : pathname,
    referrerHost: sanitizeReferrerHost(body['referrer'], requestHost),
    country: sanitizeCountry(countryHeader)
  });
}
