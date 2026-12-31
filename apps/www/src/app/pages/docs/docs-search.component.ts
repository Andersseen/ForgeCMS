import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  computed,
  inject,
  signal,
  viewChild
} from '@angular/core';
import { RouterLink } from '@angular/router';
import { injectT } from '@etyma/angular';
import { i18n } from '../../i18n/i18n';
import { SiteLocaleService } from '../../i18n/site-locale.service';
import { searchDocs, type DocsSearchSection } from './docs-search';

const INDEXES = {
  en: () => import('virtual:docs-search/en'),
  es: () => import('virtual:docs-search/es'),
  uk: () => import('virtual:docs-search/uk')
};

/**
 * The docs search box (spec 129). The index is a chunk of this build, loaded on first use. Results are ordinary
 * links in reading order: Tab and the arrow keys walk them, Escape returns to the box. In a translated site the
 * articles without a translation are found in English and marked as such, as in the sidebar.
 */
@Component({
  selector: 'forge-cms-docs-search',
  standalone: true,
  imports: [RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { '(document:pointerdown)': 'closeOutside($event)' },
  template: `
    <search
      class="forge-docs-search"
      (keydown.escape)="escape()"
      (keydown.arrowdown)="move($event, 1)"
      (keydown.arrowup)="move($event, -1)"
    >
      <label class="sr-only" for="docs-search">{{ t('docs.search.label') }}</label>
      <input
        #box
        id="docs-search"
        type="search"
        autocomplete="off"
        spellcheck="false"
        aria-controls="docs-search-results"
        [placeholder]="t('docs.search.label')"
        [value]="query()"
        (focus)="load(); open.set(true)"
        (input)="search(box.value)"
      />
      <p class="sr-only" role="status">
        @if (showing()) {
          {{ status() }}
        }
      </p>
      <div id="docs-search-results">
        @if (showing()) {
          <div class="forge-docs-search-panel">
            @if (failed()) {
              <p>{{ t('docs.search.failed') }}</p>
            } @else if (results().length > 0) {
              <ul>
                @for (
                  result of results();
                  track result.section.slug + '#' + result.section.anchor
                ) {
                  <li>
                    <a
                      [routerLink]="site.docsPath(result.section.slug)"
                      [fragment]="result.section.anchor || undefined"
                      [attr.hreflang]="site.hasDoc(result.section.slug) ? null : 'en'"
                      (click)="close()"
                    >
                      <strong>
                        {{ result.section.page }}
                        @if (result.section.heading) {
                          <span aria-hidden="true">›</span> {{ result.section.heading }}
                        }
                        @if (!site.hasDoc(result.section.slug)) {
                          <abbr class="forge-docs-lang" [attr.title]="t('docs.englishOnlyLabel')">{{
                            t('docs.englishOnly')
                          }}</abbr>
                        }
                      </strong>
                      <span>{{ result.excerpt }}</span>
                    </a>
                  </li>
                }
              </ul>
            } @else if (sections() !== null) {
              <p>{{ t('docs.search.none') }}</p>
            }
          </div>
        }
      </div>
    </search>
  `
})
export class DocsSearchComponent {
  protected readonly t = injectT(i18n);
  protected readonly site = inject(SiteLocaleService);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly box = viewChild.required<ElementRef<HTMLInputElement>>('box');

  protected readonly query = signal('');
  protected readonly open = signal(false);
  protected readonly failed = signal(false);
  protected readonly sections = signal<readonly DocsSearchSection[] | null>(null);
  protected readonly results = computed(() => searchDocs(this.sections() ?? [], this.query()));
  protected readonly showing = computed(() => this.open() && this.query().trim().length > 1);
  protected readonly status = computed(() => {
    if (this.failed()) return this.t('docs.search.failed');
    if (this.sections() === null) return '';
    const count = this.results().length;
    return count === 0 ? this.t('docs.search.none') : this.t('docs.search.count', { count });
  });
  private loading = false;

  protected async load(): Promise<void> {
    if (this.loading || this.sections() !== null) return;
    this.loading = true;
    this.failed.set(false);
    try {
      const locale = this.site.locale();
      const english = (await INDEXES.en()).default;
      const own = locale === 'en' ? [] : (await INDEXES[locale]()).default;
      const translated = new Set(own.map((section) => section.slug));
      this.sections.set([...own, ...english.filter((section) => !translated.has(section.slug))]);
    } catch {
      this.failed.set(true);
    } finally {
      this.loading = false;
    }
  }

  protected search(value: string): void {
    this.query.set(value);
    this.open.set(true);
    // The box can be used before the page is hydrated, or after a load that failed.
    void this.load();
  }

  protected close(): void {
    this.open.set(false);
  }

  protected escape(): void {
    if (!this.showing()) return;
    this.close();
    this.box().nativeElement.focus();
    // Focusing opens it again.
    this.close();
  }

  protected closeOutside(event: Event): void {
    if (!this.host.nativeElement.contains(event.target as Node)) this.close();
  }

  protected move(event: Event, step: 1 | -1): void {
    if (!this.showing()) return;
    const links = this.host.nativeElement.querySelectorAll<HTMLElement>(
      '.forge-docs-search-panel a'
    );
    const stops = [this.box().nativeElement, ...Array.from(links)];
    const next = stops[stops.indexOf(event.target as HTMLElement) + step];
    if (next === undefined) return;
    event.preventDefault();
    next.focus();
  }
}
