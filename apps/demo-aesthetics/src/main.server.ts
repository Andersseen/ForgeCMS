/// <reference types="vite/client" />
import '@angular/platform-server/init';
import { bootstrapApplication, type BootstrapContext } from '@angular/platform-browser';
import { renderApplication } from '@angular/platform-server';
import { AppComponent } from './app/app.component';
import { serverConfig } from './app/app.config.server';
import { SITE_REQUEST, type SiteRequest } from './app/services/site-request';

function bootstrap(context: BootstrapContext) {
  return bootstrapApplication(AppComponent, serverConfig, context);
}

/**
 * Called by Analog once per page. `req.readSite` is put there by `server/middleware/site-read.ts`. No cookie and no
 * header of the visitor is passed on: the public site is rendered as the anonymous visitor it is for everybody.
 */
export default function render(
  url: string,
  document: string,
  { req, res }: { req: { readSite?: SiteRequest['read'] }; res: { statusCode: number } }
): Promise<string> {
  const read = req.readSite;
  if (!read) throw new Error('site-read middleware did not run');
  const request: SiteRequest = { read, status: (code) => (res.statusCode = code) };
  return renderApplication(bootstrap, {
    document,
    url,
    platformProviders: [{ provide: SITE_REQUEST, useValue: request }]
  });
}
