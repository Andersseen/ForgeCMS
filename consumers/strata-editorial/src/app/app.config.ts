import { provideFileRouter, withExtraRoutes } from '@analogjs/router';
import type { ApplicationConfig } from '@angular/core';
import { withComponentInputBinding } from '@angular/router';
import { provideClientHydration, withEventReplay } from '@angular/platform-browser';
import { provideSkewRecovery, provideStrataHydrationObserver } from '@strata-sc/server-components';
import type { StrataHydrationObservation } from '@strata-sc/server-components';

import { provideForgeCms } from '@forge-cms/angular';
import { provideVoltTheme } from '@voltui/components';

import { studioRoutes } from './studio/studio.routes';

/** At most a few validated observations per page go to the narrow, same-origin diagnostics endpoint. */
let reported = 0;
function reportHydration(observation: StrataHydrationObservation): void {
  if (reported++ >= 10 || typeof fetch !== 'function') return;
  const { hostSelector, outcome, buildMismatch, recoveryOutcome, failureCategory } = observation;
  void fetch('/api/diagnostics/hydration', {
    method: 'POST',
    keepalive: true,
    credentials: 'omit',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      hostSelector,
      outcome,
      buildMismatch,
      recoveryOutcome,
      failureCategory,
      discoveredBoundaries: observation.discoveredBoundaries,
      committedBoundaries: observation.committedBoundaries,
      elapsedMs: observation.elapsedMs
    })
  }).catch(() => undefined);
}

export const appConfig: ApplicationConfig = {
  providers: [
    // File routes (`src/app/pages`) plus the official ForgeCMS admin at /studio (extra route, spec 109 path C).
    // withComponentInputBinding: the admin receives its mount root (`basePath`) through route data.
    provideFileRouter(withExtraRoutes(studioRoutes), withComponentInputBinding()),
    // The admin's transport: same-origin, cookie session (no token in storage). Only /studio uses it; the
    // workspace and the Strata islands keep their own `fetch` clients.
    provideVoltTheme({ color: 'volt', style: 'soft' }),
    provideForgeCms({
      baseUrl: '/api/content',
      authBaseUrl: '/api/account',
      credentials: 'include'
    }),
    // Event replay: a click on an island before hydration finishes is replayed once, not lost or doubled.
    provideClientHydration(withEventReplay()),
    // SC-BUILD-IDENTITY: a document and a script from different deployments are never hydrated together;
    // one bounded reload recovers the new build.
    provideSkewRecovery({ reload: true }),
    // Privacy-safe commit observations (selector, outcome, counts, timing; never props or markup), kept on
    // the page for operational checks and the browser qualification.
    provideStrataHydrationObserver((observation: StrataHydrationObservation) => {
      const sink = globalThis as { __editorialHydration?: StrataHydrationObservation[] };
      (sink.__editorialHydration ??= []).push(observation);
      reportHydration(observation);
    })
  ]
};
