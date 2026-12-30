import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { VoltNativeButton } from '@voltui/components';
import { LmnArrowRightIcon } from 'lumen-icons/arrow-right';
import { SiteLocaleService } from '../i18n/site-locale.service';
import { analyticsFacts } from '../landing-data';
import { ProductShotComponent } from './product-shot.component';

/** The experimental Analytics page of the admin: what it measures, what it never stores and how it looks. */
@Component({
  selector: 'forge-cms-analytics-section',
  standalone: true,
  imports: [RouterLink, VoltNativeButton, LmnArrowRightIcon, ProductShotComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section id="analytics" class="forge-analytics-section" aria-labelledby="analytics-title">
      <div class="mx-auto w-full max-w-7xl px-5 py-20 md:px-8 md:py-28">
        <div class="grid gap-10 lg:grid-cols-[0.8fr_1.2fr] lg:gap-16">
          <div>
            <p class="forge-section-mark">
              {{ t('analytics.mark') }}
              <span class="forge-experimental-badge ml-1">{{ t('common.experimental') }}</span>
            </p>
            <h1 id="analytics-title" class="forge-section-title mt-5">
              {{ t('analytics.title') }}
            </h1>
            <p class="mt-5 max-w-[46ch] leading-7 text-muted-foreground">
              {{ t('analytics.lede') }}
            </p>
            <ul class="forge-privacy-chips" [attr.aria-label]="t('analytics.guarantees')">
              @for (item of facts.privacy; track item) {
                <li>{{ t(item) }}</li>
              }
            </ul>
            <a voltButton class="mt-8" [routerLink]="site.docsPath('analytics')">
              {{ t('analytics.docs') }}
              <lmn-arrow-right [size]="16" />
            </a>
          </div>

          <figure>
            <forge-cms-product-shot name="analytics" [alt]="t('shots.analyticsAlt')" />
            <figcaption class="forge-home-note">{{ t('shots.analyticsNote') }}</figcaption>
          </figure>
        </div>
      </div>
    </section>
  `
})
export class AnalyticsSectionComponent {
  protected readonly site = inject(SiteLocaleService);
  protected readonly t = this.site.i18n.t;
  protected readonly facts = analyticsFacts;
}
