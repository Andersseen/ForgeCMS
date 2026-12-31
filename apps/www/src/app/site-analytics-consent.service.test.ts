import { describe, expect, it } from 'vitest';
import {
  canLoadAnalytics,
  isPublicAnalyticsPath,
  sanitizeUmamiPageview,
  shouldShowAnalyticsChoices,
  umamiTrackerConfiguration
} from './site-analytics-consent.service';

describe('public analytics policy', () => {
  it('loads only after opt-in on the canonical production host and public routes', () => {
    expect(canLoadAnalytics('unset', 'forgecms.dev', '/')).toBe(false);
    expect(canLoadAnalytics('declined', 'forgecms.dev', '/')).toBe(false);
    expect(canLoadAnalytics('accepted', 'localhost', '/')).toBe(false);
    expect(canLoadAnalytics('accepted', '127.0.0.1', '/')).toBe(false);
    expect(canLoadAnalytics('accepted', 'preview.forgecms.dev', '/')).toBe(false);
    expect(canLoadAnalytics('accepted', 'forgecms.dev', '/admin/login')).toBe(false);
    expect(canLoadAnalytics('accepted', 'forgecms.dev', '/demo')).toBe(true);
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
    // The locale is part of the reported path (one pageview per page view), never a parameter.
    expect(
      sanitizeUmamiPageview('event', { website: 'x', url: 'https://forgecms.dev/es/demo?utm=1#a' })
    ).toEqual({ website: expect.any(String), url: '/es/demo' });
  });

  it('shows consent choices only on the production public site when there is no saved choice', () => {
    expect(shouldShowAnalyticsChoices('unset', 'forgecms.dev', '/')).toBe(true);
    expect(shouldShowAnalyticsChoices('accepted', 'forgecms.dev', '/')).toBe(false);
    expect(shouldShowAnalyticsChoices('declined', 'forgecms.dev', '/')).toBe(false);
    expect(shouldShowAnalyticsChoices('unset', 'localhost', '/')).toBe(false);
    expect(shouldShowAnalyticsChoices('unset', 'forgecms.dev', '/admin/login')).toBe(false);
  });

  it('configures the official tracker without credentials or custom events', () => {
    expect(umamiTrackerConfiguration()).toEqual({
      src: 'https://umami.andersseen.dev/script.js',
      websiteId: '95f4f3dd-9700-4985-9753-63fe142abbeb',
      domains: 'forgecms.dev',
      excludeSearch: 'true',
      excludeHash: 'true',
      doNotTrack: 'true',
      beforeSend: '__forgeCmsUmamiBeforeSend'
    });
    expect(JSON.stringify(umamiTrackerConfiguration())).not.toMatch(
      /token|password|secret|api.?key/i
    );
  });

  it('forwards the unnamed event used by Umami pageviews as only website id and public path', () => {
    expect(
      sanitizeUmamiPageview('event', {
        website: '95f4f3dd-9700-4985-9753-63fe142abbeb',
        hostname: 'forgecms.dev',
        url: 'https://forgecms.dev/docs/quickstart?token=private#secret',
        title: 'Sensitive title',
        referrer: 'https://private.example/path?email=secret',
        screen: '1920x1080',
        language: 'en-US'
      })
    ).toEqual({
      website: '95f4f3dd-9700-4985-9753-63fe142abbeb',
      url: '/docs/quickstart'
    });
  });

  it('rejects custom events, invalid URLs, private routes, and other hostnames', () => {
    expect(
      sanitizeUmamiPageview('event', {
        url: 'https://forgecms.dev/',
        name: 'signup',
        data: { email: 'private@example.com' }
      })
    ).toBe(false);
    expect(sanitizeUmamiPageview('event', { url: 'not a url %' })).toBe(false);
    expect(sanitizeUmamiPageview('event', { url: 'https://forgecms.dev/admin' })).toBe(false);
    expect(sanitizeUmamiPageview('event', { url: 'https://elsewhere.example/' })).toBe(false);
  });
});
