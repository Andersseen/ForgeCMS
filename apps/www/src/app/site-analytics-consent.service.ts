import { DOCUMENT, DestroyRef, Injectable, PLATFORM_ID, inject, signal } from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import { NavigationEnd, Router } from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { filter } from 'rxjs';
import { isPublicAnalyticsPath } from './public-path';

const CONSENT_KEY = 'forgecms-analytics-consent';
const PRODUCTION_HOST = 'forgecms.dev';
const COLLECTOR = '/api/analytics/collect';

/** Spec 131: a yes given to Umami (`accepted`) is not a yes to Forge Analytics, so that visitor is asked again. */
const ACCEPTED = 'accepted:forge';

export type AnalyticsConsent = 'unset' | 'accepted' | 'declined';

export function parseConsent(stored: string | null): AnalyticsConsent {
  if (stored === ACCEPTED) return 'accepted';
  return stored === 'declined' ? 'declined' : 'unset';
}

export function canCountVisit(
  consent: AnalyticsConsent,
  hostname: string,
  pathname: string,
  doNotTrack: string | null = null
): boolean {
  return (
    consent === 'accepted' &&
    doNotTrack !== '1' &&
    hostname === PRODUCTION_HOST &&
    isPublicAnalyticsPath(pathname)
  );
}

export function shouldShowAnalyticsChoices(
  consent: AnalyticsConsent,
  hostname: string,
  pathname: string
): boolean {
  return consent === 'unset' && hostname === PRODUCTION_HOST && isPublicAnalyticsPath(pathname);
}

/**
 * The visitor's choice and, only after a yes, one pageview per public page.
 *
 * The site sends the pageview itself instead of using `ForgeAnalyticsTracker`: the package's tracker counts
 * from the moment it is created and cannot be paused, so it could not honour "off until you allow it" nor a
 * choice withdrawn halfway through a visit. The collector, the storage and the dashboard are Forge's.
 */
@Injectable({ providedIn: 'root' })
export class SiteAnalyticsConsentService {
  private readonly document = inject(DOCUMENT);
  private readonly router = inject(Router);
  private readonly browser = isPlatformBrowser(inject(PLATFORM_ID));
  private readonly view = this.browser ? this.document.defaultView : null;
  private lastPath: string | null = null;
  readonly consent = signal<AnalyticsConsent>(this.readConsent());

  constructor() {
    if (!this.view) return;
    // The first navigation can end before this service exists; a path is counted once either way.
    this.countVisit();
    this.router.events
      .pipe(
        filter((event): event is NavigationEnd => event instanceof NavigationEnd),
        takeUntilDestroyed(inject(DestroyRef))
      )
      .subscribe(() => this.countVisit());
  }

  accept(): void {
    this.setConsent('accepted');
    this.countVisit();
  }

  decline(): void {
    this.setConsent('declined');
  }

  private setConsent(consent: Exclude<AnalyticsConsent, 'unset'>): void {
    this.consent.set(consent);
    try {
      this.view?.localStorage.setItem(CONSENT_KEY, consent === 'accepted' ? ACCEPTED : consent);
    } catch {
      // The in-memory choice still applies for this page session.
    }
  }

  private readConsent(): AnalyticsConsent {
    try {
      return parseConsent(this.view?.localStorage.getItem(CONSENT_KEY) ?? null);
    } catch {
      return 'unset';
    }
  }

  private countVisit(): void {
    const view = this.view;
    if (!view) return;
    const { hostname, pathname } = view.location;
    if (pathname === this.lastPath) return;
    if (!canCountVisit(this.consent(), hostname, pathname, view.navigator.doNotTrack)) return;
    // The referrer describes the arrival, not the pages read afterwards.
    const referrer = this.lastPath === null ? this.document.referrer : '';
    this.lastPath = pathname;
    void view
      .fetch(COLLECTOR, {
        method: 'POST',
        keepalive: true,
        credentials: 'omit',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ pathname, ...(referrer && { referrer }) })
      })
      .catch(() => {
        // A lost pageview never reaches the visitor.
      });
  }
}
