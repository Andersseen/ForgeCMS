import { Injectable, PendingTasks, TransferState, inject, makeStateKey } from '@angular/core';
import { ForgeApiError } from '@forge-cms/angular';
import { SITE_REQUEST } from './site-request';
import type {
  BookingRequest,
  HomePayload,
  Notice,
  SiteLocale,
  PostDetail,
  PostSummary,
  ServiceDetailPayload,
  ServicesPayload,
  SiteSettings,
  TeamMember
} from '../../shared/site-content';

interface Envelope<T> {
  data: T;
}

/** A value that came with the page is there at once, so its first render already has it. */
export type Loaded<T> = T | Promise<T>;

/**
 * The public site's data layer.
 *
 * `CmsApiService` can express every query this site makes (filters, sort, limit, depth, status —
 * spec 041), and the admin uses it. The public pages deliberately don't: each one needs several
 * collections at once, so a server endpoint composes them on the Local API (`/api/site/*`) and the
 * browser makes one request per page. The composition runs as an anonymous visitor, so access and
 * draft rules apply exactly as over HTTP, and the response is a small view model rather than raw CMS
 * documents (internal fields never leave the server).
 */
@Injectable({ providedIn: 'root' })
export class SiteApiService {
  private readonly server = inject(SITE_REQUEST, { optional: true });
  private readonly transfer = inject(TransferState);
  private readonly tasks = inject(PendingTasks);

  /**
   * On the server, reads and hands the value to the browser with the page. In the browser, takes it from there the
   * first time and asks the API afterwards, so a later visit to the same page is fresh.
   */
  private get<T>(path: string): Loaded<T> {
    const key = makeStateKey<T>(`lumea:${path}`);
    if (!this.server && this.transfer.hasKey(key)) {
      const value = this.transfer.get(key, null as T);
      this.transfer.remove(key);
      return value;
    }
    const server = this.server;
    if (!server) return this.request<T>(path);
    // The render waits for this.
    const done = this.tasks.add();
    return this.request<T>(path)
      .then((value) => {
        this.transfer.set(key, value);
        return value;
      })
      .catch((error: unknown) => {
        server.status(error instanceof ForgeApiError && error.status === 404 ? 404 : 503);
        throw error;
      })
      .finally(done);
  }

  /**
   * Failures use the SDK's structured `ForgeApiError` (spec 075), so a page can tell a real 404 from
   * an outage. The operator detail goes to the console; pages only ever show visitor copy.
   */
  private async request<T>(path: string): Promise<T> {
    const url = `/api/site/${path}`;
    let response: Response;
    try {
      response = await (this.server ? this.server.read(url) : fetch(url));
    } catch (cause) {
      console.warn(`[lumea] ${url} could not be reached`, cause);
      throw new ForgeApiError({
        kind: 'network',
        code: 'NETWORK_ERROR',
        message: `${url} could not be reached`,
        cause
      });
    }
    const body = (await response.json().catch(() => undefined)) as
      | (Partial<Envelope<T>> & { error?: { code?: string } })
      | undefined;
    if (!response.ok) {
      if (response.status !== 404) console.warn(`[lumea] ${url} failed with ${response.status}`);
      throw new ForgeApiError({
        kind: 'http',
        status: response.status,
        code: body?.error?.code ?? 'HTTP_ERROR',
        message: `${url} failed with ${response.status}`
      });
    }
    if (body === undefined || !('data' in body)) {
      throw new ForgeApiError({
        kind: 'invalid-response',
        status: response.status,
        code: 'INVALID_RESPONSE',
        message: `${url} returned an unexpected response`
      });
    }
    return body.data as T;
  }

  notices(locale: SiteLocale): Loaded<Notice[]> {
    return this.get<Notice[]>(`notices/${locale}`);
  }

  home(): Loaded<HomePayload> {
    return this.get<HomePayload>('home');
  }

  services(): Loaded<ServicesPayload> {
    return this.get<ServicesPayload>('services');
  }

  service(slug: string): Loaded<ServiceDetailPayload> {
    return this.get<ServiceDetailPayload>(`services/${encodeURIComponent(slug)}`);
  }

  team(): Loaded<TeamMember[]> {
    return this.get<TeamMember[]>('team');
  }

  journal(): Loaded<PostSummary[]> {
    return this.get<PostSummary[]>('journal');
  }

  post(slug: string): Loaded<PostDetail> {
    return this.get<PostDetail>(`journal/${encodeURIComponent(slug)}`);
  }

  settings(): Loaded<SiteSettings | null> {
    return this.get<SiteSettings | null>('settings');
  }

  async requestBooking(request: BookingRequest): Promise<{ id: string }> {
    let response: Response;
    try {
      response = await fetch('/api/site/bookings', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(request)
      });
    } catch {
      // Not retried: a lost connection leaves the server-side outcome unknown (spec 075).
      throw new Error(
        'We could not reach the clinic. Check your connection before sending the request again.'
      );
    }

    if (!response.ok) {
      const body = (await response.json().catch(() => null)) as {
        data?: { details?: { field: string; message: string }[]; code?: string; demo?: boolean };
        statusMessage?: string;
      } | null;
      // The shared public demo (spec 098) refuses with its own stable code and a visitor-safe
      // sentence; say so plainly rather than pretending the clinic took the booking.
      if (body?.data?.demo === true) {
        throw new Error(
          body.data.code === 'demo_budget_exhausted'
            ? "The shared demo has reached today's appointment-write limit. Try again later."
            : (body.statusMessage ?? 'The shared demo cannot take this request right now.')
        );
      }
      const detail = body?.data?.details?.[0]?.message;
      throw new Error(detail ?? 'We could not send your request. Please try again.');
    }

    const body = (await response.json()) as Envelope<{ id: string }>;
    return body.data;
  }
}
