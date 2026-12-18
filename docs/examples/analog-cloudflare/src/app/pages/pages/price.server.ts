import type { PageServerLoad } from '@analogjs/router';
import { resolveCloudflareEnv } from '@forge-cms/runtime/h3';
import { getRuntime, type ServerEnv } from '../../../server/runtime';

// Runs during SSR. An internal page load has no `event.context.cloudflare`, so use the helper.
export const load = async ({ event }: PageServerLoad) => {
  try {
    const env = resolveCloudflareEnv<ServerEnv>(event);
    if (!env) throw new Error('No Cloudflare bindings in this request');
    const runtime = await getRuntime(env);
    const { docs } = await runtime.find({ collection: 'prices', sort: 'position', limit: 100 });
    return {
      rows: docs.map((d) => ({ nombre: String(d['nombre']), precio: String(d['precio'] ?? '') })),
      failed: false
    };
  } catch (error) {
    // Better to show no prices than outdated ones.
    console.error('Could not load prices', error);
    return { rows: [], failed: true };
  }
};
