import '@angular/compiler';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { BrowserTestingModule, platformBrowserTesting } from '@angular/platform-browser/testing';
import { NavigationEnd, Router } from '@angular/router';
import { DOCUMENT } from '@angular/common';
import { Subject } from 'rxjs';
import { isPublicAnalyticsPath } from './public-path';
import {
  SiteAnalyticsConsentService,
  canCountVisit,
  parseConsent,
  shouldShowAnalyticsChoices
} from './site-analytics-consent.service';

TestBed.initTestEnvironment(BrowserTestingModule, platformBrowserTesting());

describe('public analytics policy', () => {
  it('counts only after opt-in on the canonical production host and public routes', () => {
    expect(canCountVisit('unset', 'forgecms.dev', '/')).toBe(false);
    expect(canCountVisit('declined', 'forgecms.dev', '/')).toBe(false);
    expect(canCountVisit('accepted', 'localhost', '/')).toBe(false);
    expect(canCountVisit('accepted', '127.0.0.1', '/')).toBe(false);
    expect(canCountVisit('accepted', 'preview.forgecms.dev', '/')).toBe(false);
    expect(canCountVisit('accepted', 'forgecms.dev', '/admin/login')).toBe(false);
    expect(canCountVisit('accepted', 'forgecms.dev', '/demo')).toBe(true);
  });

  it('allows only public route shapes', () => {
    for (const path of [
      '/',
      '/demo',
      '/packages',
      '/agent-kit',
      '/analytics',
      '/roadmap',
      '/docs/introduction',
      '/privacy'
    ]) {
      expect(isPublicAnalyticsPath(path)).toBe(true);
    }
    expect(isPublicAnalyticsPath('/admin/users')).toBe(false);
    expect(isPublicAnalyticsPath('/docs/quickstart/private')).toBe(false);
    expect(isPublicAnalyticsPath('/docs-evil')).toBe(false);
  });

  it('counts the localized public pages and nothing under another prefix (spec 101)', () => {
    for (const path of [
      '/es',
      '/uk/',
      '/es/demo',
      '/uk/privacy',
      '/es/docs',
      '/uk/docs/quickstart'
    ]) {
      expect(isPublicAnalyticsPath(path), path).toBe(true);
    }
    for (const path of ['/en', '/en/demo', '/fr/demo', '/es/admin', '/uk/admin/users', '/esx']) {
      expect(isPublicAnalyticsPath(path), path).toBe(false);
    }
  });

  it('shows consent choices only on the production public site when there is no saved choice', () => {
    expect(shouldShowAnalyticsChoices('unset', 'forgecms.dev', '/')).toBe(true);
    expect(shouldShowAnalyticsChoices('accepted', 'forgecms.dev', '/')).toBe(false);
    expect(shouldShowAnalyticsChoices('declined', 'forgecms.dev', '/')).toBe(false);
    expect(shouldShowAnalyticsChoices('unset', 'localhost', '/')).toBe(false);
    expect(shouldShowAnalyticsChoices('unset', 'forgecms.dev', '/admin/login')).toBe(false);
  });

  it('respects Do Not Track even after a yes', () => {
    expect(canCountVisit('accepted', 'forgecms.dev', '/', '1')).toBe(false);
    expect(canCountVisit('accepted', 'forgecms.dev', '/', '0')).toBe(true);
  });

  it('asks again whoever said yes to Umami, and keeps every no (spec 131)', () => {
    expect(parseConsent('accepted')).toBe('unset');
    expect(parseConsent('accepted:forge')).toBe('accepted');
    expect(parseConsent('declined')).toBe('declined');
    expect(parseConsent(null)).toBe('unset');
  });
});

describe('SiteAnalyticsConsentService (spec 131)', () => {
  afterEach(() => TestBed.resetTestingModule());

  function setup(stored: string | null, path = '/') {
    const events = new Subject<unknown>();
    const store = new Map(stored === null ? [] : [['forgecms-analytics-consent', stored]]);
    const location = { hostname: 'forgecms.dev', pathname: path };
    const fetch = vi.fn((_url: string, _init: RequestInit) => Promise.resolve());
    const view = {
      location,
      fetch,
      navigator: { doNotTrack: null },
      localStorage: {
        getItem: (key: string) => store.get(key) ?? null,
        setItem: (key: string, value: string) => void store.set(key, value)
      }
    };
    TestBed.configureTestingModule({
      providers: [
        { provide: Router, useValue: { events } },
        {
          provide: DOCUMENT,
          useValue: {
            defaultView: view,
            referrer: 'https://news.example/a?b=c',
            querySelectorAll: () => []
          }
        }
      ]
    });
    const service = TestBed.inject(SiteAnalyticsConsentService);
    const go = (pathname: string) => {
      location.pathname = pathname;
      events.next(new NavigationEnd(1, pathname, pathname));
    };
    const sent = () => fetch.mock.calls.map(([, init]) => JSON.parse(init.body as string));
    return { service, go, sent, fetch, store };
  }

  it('sends nothing until the visitor says yes, then one visit per page', () => {
    const { service, go, sent, fetch, store } = setup(null);
    go('/demo');
    expect(fetch).not.toHaveBeenCalled();

    service.accept();
    go('/demo');
    go('/docs/quickstart');
    go('/admin/login');
    expect(sent()).toEqual([
      { pathname: '/demo', referrer: 'https://news.example/a?b=c' },
      { pathname: '/docs/quickstart' }
    ]);
    expect(fetch.mock.calls[0]?.[0]).toBe('/api/analytics/collect');
    expect(fetch.mock.calls[0]?.[1]).toMatchObject({ method: 'POST', credentials: 'omit' });
    expect(store.get('forgecms-analytics-consent')).toBe('accepted:forge');
  });

  it('counts the arrival of a visitor who already said yes, and stops when they change their mind', () => {
    const { service, go, sent } = setup('accepted:forge', '/packages');
    expect(sent()).toHaveLength(1);
    service.decline();
    go('/roadmap');
    expect(sent()).toHaveLength(1);
  });
});
