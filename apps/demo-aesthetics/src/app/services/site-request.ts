import { InjectionToken } from '@angular/core';

/** What a server render can do that a browser cannot: read the site's API in process, and choose the page's status. */
export interface SiteRequest {
  readonly read: (path: string) => Promise<Response>;
  readonly status: (code: number) => void;
}

/** Provided per request by `main.server.ts`; absent in the browser. */
export const SITE_REQUEST = new InjectionToken<SiteRequest>('lumea.site-request');
