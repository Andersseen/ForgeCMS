import { ChangeDetectionStrategy, Component, RESPONSE_INIT, inject } from '@angular/core';
import { Meta, Title } from '@angular/platform-browser';
import { RouterLink } from '@angular/router';
import { injectT } from '@etyma/angular';
import { i18n } from '../i18n/i18n';
import { SiteLocaleService } from '../i18n/site-locale.service';
import { FooterComponent } from '../components/footer.component';

@Component({
  selector: 'forge-cms-not-found-page',
  standalone: true,
  imports: [RouterLink, FooterComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="forge-public landing-bg">
      <main
        id="main-content"
        tabindex="-1"
        class="mx-auto w-full max-w-7xl px-5 py-20 md:px-8 md:py-28"
      >
        <p class="forge-section-mark">404</p>
        <h1 class="forge-display mt-4 text-4xl md:text-6xl">{{ t('notFound.title') }}</h1>
        <p class="mt-5 max-w-[60ch] text-muted-foreground">
          {{ t('notFound.body') }}
        </p>
        <a class="mt-8 inline-flex underline" [routerLink]="site.path('/')">{{
          t('notFound.home')
        }}</a>
      </main>
      <forge-cms-footer />
    </div>
  `
})
export class NotFoundPage {
  protected readonly t = injectT(i18n);
  protected readonly site = inject(SiteLocaleService);

  constructor() {
    const response = inject(RESPONSE_INIT, { optional: true });
    if (response) response.status = 404;
    inject(Meta).updateTag({ name: 'robots', content: 'noindex, nofollow' });
    inject(Title).setTitle(this.t('seo.notFound'));
  }
}
