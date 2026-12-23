import { ChangeDetectionStrategy, Component, inject, input, signal } from '@angular/core';
import type { OnInit } from '@angular/core';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { CmsApiService } from '@forge-cms/angular';
import { VoltCard } from '@voltui/components';
import { LoadingStateComponent } from './loading-state.component.js';
import { ErrorStateComponent } from './error-state.component.js';
import { EmptyStateComponent } from './empty-state.component.js';
import { PageHeaderComponent } from './page-header.component.js';
import { visibleCollections } from './content-query.js';
import { describeAdminError } from './admin-error.js';
import { ForgeAdminI18n } from './admin-i18n.js';
import { loadDashboardSummary } from './dashboard-summary.js';
import type { DashboardSummary } from './dashboard-summary.js';
import { normalizeAdminBasePath } from './mount-path.js';
import type { ForgeAdminConfig } from './config.js';

/**
 * The reusable admin dashboard (spec 115): a summary of the content the signed-in user can read,
 * from real list metadata — never from the size of a page, a configured adapter name, or a
 * constant. Collections come from the API (and `config.collections`), so no slug or schema is
 * assumed; a count that cannot be loaded says so instead of showing zero.
 */
@Component({
  selector: 'forge-admin-dashboard',
  host: { class: 'forge-admin' },
  standalone: true,
  imports: [
    RouterLink,
    VoltCard,
    PageHeaderComponent,
    LoadingStateComponent,
    ErrorStateComponent,
    EmptyStateComponent
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="space-y-6">
      <forge-page-header [title]="m().dashboardTitle" [subtitle]="m().dashboardSubtitle">
        <a actions [routerLink]="collectionsLink()" [class]="linkClass">{{
          m().dashboardOpenAll
        }}</a>
      </forge-page-header>

      <div role="status" aria-live="polite">
        @if (loading()) {
          <span class="sr-only">{{ m().dashboardLoading }}</span>
        }
      </div>

      @if (loading()) {
        <forge-loading-state variant="stat-grid" />
      } @else if (error(); as message) {
        <forge-error-state
          [title]="m().dashboardCouldntLoad"
          [message]="message"
          (retry)="load()"
        />
      } @else if (summary(); as data) {
        @if (data.collections.length === 0) {
          <forge-empty-state [title]="m().noCollections" [message]="m().noCollectionsMessage" />
        } @else {
          @if (data.partial) {
            <p role="status" class="text-sm text-muted-foreground">{{ m().dashboardPartial }}</p>
          }
          <section [attr.aria-label]="m().dashboardStatsLabel">
            <dl class="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <volt-card class="p-4">
                <dt class="text-sm text-muted-foreground">{{ m().dashboardTotalDocuments }}</dt>
                <dd class="mt-1 text-2xl font-semibold">{{ show(data.totalDocuments) }}</dd>
                <dd class="text-xs text-muted-foreground">
                  {{ m().dashboardAcrossCollections(data.collections.length) }}
                </dd>
              </volt-card>
              @if (data.hasDrafts) {
                <volt-card class="p-4">
                  <dt class="text-sm text-muted-foreground">
                    {{ m().dashboardPublishedDocuments }}
                  </dt>
                  <dd class="mt-1 text-2xl font-semibold">{{ show(data.totalPublished) }}</dd>
                </volt-card>
                <volt-card class="p-4">
                  <dt class="text-sm text-muted-foreground">{{ m().dashboardDraftDocuments }}</dt>
                  <dd class="mt-1 text-2xl font-semibold">{{ show(data.totalDrafts) }}</dd>
                </volt-card>
              }
              <volt-card class="p-4">
                <dt class="text-sm text-muted-foreground">{{ m().dashboardCollectionCount }}</dt>
                <dd class="mt-1 text-2xl font-semibold">{{ data.collections.length }}</dd>
              </volt-card>
            </dl>
          </section>

          <section aria-labelledby="forge-dash-collections" class="space-y-3">
            <h2 id="forge-dash-collections" class="text-lg font-semibold">
              {{ m().dashboardCollectionsHeading }}
            </h2>
            <ul class="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              @for (row of data.collections; track row.meta.slug) {
                <li>
                  <a
                    [routerLink]="[collectionsLink(), row.meta.slug]"
                    [attr.aria-label]="m().dashboardOpenCollection(row.meta.name)"
                    class="block"
                  >
                    <volt-card class="p-4 h-full hover:border-primary/50 transition-colors">
                      <h3 class="font-medium">{{ row.meta.name }}</h3>
                      <p class="mt-2 text-sm text-muted-foreground">
                        {{ show(row.total) }} {{ m().documentCount(row.total ?? 0) }}
                      </p>
                      @if (row.meta.drafts === true) {
                        <p class="text-xs text-muted-foreground">
                          {{ m().dashboardCollectionStats(row.published, row.drafts) }}
                        </p>
                      }
                    </volt-card>
                  </a>
                </li>
              }
            </ul>
          </section>
        }
      }
    </div>
  `
})
export class ForgeAdminDashboardComponent implements OnInit {
  private readonly api = inject(CmsApiService);
  private readonly route = inject(ActivatedRoute);
  protected readonly m = inject(ForgeAdminI18n).m;

  /** Admin config; falls back to the nearest ancestor route's `data.config`, like the content pages. */
  config = input<ForgeAdminConfig | null>(null);

  protected readonly linkClass =
    'inline-flex h-8 items-center justify-center rounded-md border px-3 text-sm font-medium transition-colors hover:bg-accent hover:text-accent-foreground focus-visible:outline-2 focus-visible:outline-offset-2';

  protected readonly loading = signal(true);
  protected readonly error = signal<string | null>(null);
  protected readonly summary = signal<DashboardSummary | null>(null);

  private effectiveConfig(): ForgeAdminConfig | null {
    const own = this.config();
    if (own) return own;
    const chain = this.route.snapshot.pathFromRoot;
    for (let i = chain.length - 1; i >= 0; i--) {
      const inherited = chain[i]?.data['config'] as ForgeAdminConfig | undefined;
      if (inherited) return inherited;
    }
    return null;
  }

  protected collectionsLink(): string {
    return `${normalizeAdminBasePath(this.effectiveConfig()?.basePath)}/collections`;
  }

  protected show(value: number | null): string {
    return value === null ? this.m().dashboardUnavailable : String(value);
  }

  ngOnInit(): void {
    void this.load();
  }

  private loadToken = 0;
  private loadAbort: AbortController | null = null;

  /** Latest-wins, like the collections index: a slow earlier load cannot replace a newer one. */
  protected async load(): Promise<void> {
    const token = ++this.loadToken;
    this.loadAbort?.abort();
    const abort = new AbortController();
    this.loadAbort = abort;
    this.loading.set(true);
    this.error.set(null);
    try {
      const all = await this.api.getCollections({ signal: abort.signal });
      if (token !== this.loadToken) return;
      const visible = visibleCollections(all, this.effectiveConfig());
      const summary = await loadDashboardSummary(this.api, visible, abort.signal);
      if (token !== this.loadToken) return;
      this.summary.set(summary);
    } catch (err) {
      if (token !== this.loadToken) return;
      this.error.set(describeAdminError(err, this.m()));
    } finally {
      if (token === this.loadToken) this.loading.set(false);
    }
  }
}
