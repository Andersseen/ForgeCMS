import { ViewportScroller } from '@angular/common';
import {
  DOCUMENT,
  inject,
  makeEnvironmentProviders,
  provideEnvironmentInitializer,
  type EnvironmentProviders
} from '@angular/core';
import {
  NavigationEnd,
  NavigationStart,
  Router,
  Scroll,
  type ActivatedRouteSnapshot,
  type ViewTransitionInfo
} from '@angular/router';
import { filter } from 'rxjs';

/** Height of the sticky header (`--hero-header` in styles.css). */
export const HEADER_HEIGHT = 73;

/** The URL path a snapshot tree stands for, without query or fragment. */
export function snapshotPath(root: ActivatedRouteSnapshot): string {
  const segments: string[] = [];
  for (let route: ActivatedRouteSnapshot | null = root; route; route = route.firstChild)
    segments.push(...route.url.map((segment) => segment.path));
  return `/${segments.join('/')}`;
}

/** Only a real page change is animated: a `#heading` link or a query change stays an ordinary scroll. */
export function onViewTransitionCreated({ transition, from, to }: ViewTransitionInfo): void {
  if (snapshotPath(from) === snapshotPath(to)) transition.skipTransition();
}

/**
 * Docs markdown renders just after its page does, so the router restores "back" on a page that is still
 * too short. Hold the position while the page settles; let go as soon as the reader does anything.
 */
function holdPosition(view: Window, top: number): void {
  const stop = new AbortController();
  const observer = new ResizeObserver(() => {
    const room = view.document.documentElement.scrollHeight - view.innerHeight;
    if (room >= top) view.scrollTo({ top, behavior: 'instant' });
  });
  stop.signal.addEventListener('abort', () => observer.disconnect());
  for (const type of ['wheel', 'touchstart', 'keydown', 'pointerdown', 'popstate'])
    view.addEventListener(type, () => stop.abort(), { passive: true, signal: stop.signal });
  view.setTimeout(() => stop.abort(), 1500);
  observer.observe(view.document.body);
}

const pathOf = (url: string): string => url.split(/[?#]/, 1)[0] ?? '/';

/**
 * Makes a page change land in place. `html` scrolls smoothly for anchors, and the router's own scroll
 * would inherit that and glide through the new page; so a forward navigation to another page goes to
 * the top at once, before the new page is captured. Anchors stop below the sticky header.
 */
export function providePageLanding(): EnvironmentProviders {
  return makeEnvironmentProviders([
    provideEnvironmentInitializer(() => {
      const document = inject(DOCUMENT);
      const view = document.defaultView;
      const root = document.documentElement;
      const router = inject(Router);
      inject(ViewportScroller).setOffset([0, HEADER_HEIGHT]);
      let pending: number | undefined;
      // One timer at a time: a leftover from the previous page must not cut this one's change short.
      const smoothAgainIn = (delay: number): void => {
        view?.clearTimeout(pending);
        pending = view?.setTimeout(() => root.style.removeProperty('scroll-behavior'), delay);
      };
      let previous = '';
      let restoring = false;
      router.events
        .pipe(
          filter(
            (event) =>
              event instanceof NavigationStart ||
              event instanceof NavigationEnd ||
              event instanceof Scroll
          )
        )
        .subscribe((event) => {
          if (event instanceof NavigationStart) {
            restoring = event.navigationTrigger === 'popstate';
            return;
          }
          if (event instanceof Scroll) {
            // The router scrolls on this same event; hand smooth scrolling back once it has.
            smoothAgainIn(0);
            if (view && event.position) holdPosition(view, event.position[1]);
            return;
          }
          const path = pathOf(event.urlAfterRedirects);
          // The first navigation is the page load itself: the browser owns that position.
          if (previous !== '' && path !== previous) {
            root.style.setProperty('scroll-behavior', 'auto');
            // The router skips its scroll while the app is hydrating, so do not rely on it alone.
            smoothAgainIn(1000);
            if (!restoring) view?.scrollTo({ top: 0, left: 0 });
          }
          previous = path;
        });
    })
  ]);
}
