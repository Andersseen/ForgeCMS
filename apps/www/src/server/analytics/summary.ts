import {
  ANALYTICS_DATE_RANGES,
  AnalyticsEngineQueryClient,
  type AnalyticsDateRange,
  type AnalyticsSummaryResult
} from '@forge-cms/cloudflare';
import { SITE_ID } from './collect';

/** The `dataset` of the `ANALYTICS` binding in the root wrangler.toml. */
export const ANALYTICS_DATASET = 'forgecms_site';

export interface SummaryEnv {
  /** Server-only secrets for the Analytics Engine SQL API. Without them the dashboard says "not configured". */
  CLOUDFLARE_ACCOUNT_ID?: string;
  CLOUDFLARE_ANALYTICS_TOKEN?: string;
}

export function parseRange(value: unknown): AnalyticsDateRange | undefined {
  return ANALYTICS_DATE_RANGES.find((range) => range === value);
}

/** The caller must have checked that the user is an admin. */
export async function getSummary(
  range: AnalyticsDateRange,
  env: SummaryEnv,
  createClient: (
    options: ConstructorParameters<typeof AnalyticsEngineQueryClient>[0]
  ) => Pick<AnalyticsEngineQueryClient, 'getSummary'> = (options) =>
    new AnalyticsEngineQueryClient(options)
): Promise<{ configured: false } | ({ configured: true } & AnalyticsSummaryResult)> {
  const { CLOUDFLARE_ACCOUNT_ID: accountId, CLOUDFLARE_ANALYTICS_TOKEN: apiToken } = env;
  if (!accountId || !apiToken) return { configured: false };
  const client = createClient({ accountId, apiToken, dataset: ANALYTICS_DATASET });
  return { configured: true, ...(await client.getSummary(SITE_ID, range)) };
}
