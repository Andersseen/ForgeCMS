import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { injectT } from '@etyma/angular';
import { LmnArrowRightIcon } from 'lumen-icons/arrow-right';
import { i18n } from '../i18n/i18n';
import { SiteLocaleService } from '../i18n/site-locale.service';

@Component({
  selector: 'forge-cms-reasons-section',
  standalone: true,
  imports: [RouterLink, LmnArrowRightIcon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section id="reasons" class="forge-home-section" aria-labelledby="reasons-title">
      <div class="forge-home-inner">
        <h2 id="reasons-title" class="forge-section-title">{{ t('reasons.title') }}</h2>
        <ol class="forge-reasons">
          <li>
            <h3>{{ t('reasons.angular.title') }}</h3>
            <p>{{ t('reasons.angular.body') }}</p>
            <a class="forge-text-link" [routerLink]="site.docsPath('angular-quickstart')"
              >{{ t('reasons.angular.link') }} <lmn-arrow-right [size]="14"
            /></a>
          </li>
          <li>
            <h3>{{ t('reasons.data.title') }}</h3>
            <p>{{ t('reasons.data.body') }}</p>
            <a class="forge-text-link" [routerLink]="site.docsPath('collections')"
              >{{ t('reasons.data.link') }} <lmn-arrow-right [size]="14"
            /></a>
          </li>
          <li>
            <h3>{{ t('reasons.deploy.title') }}</h3>
            <p>{{ t('reasons.deploy.body') }}</p>
            <a class="forge-text-link" [routerLink]="site.docsPath('deployment')"
              >{{ t('reasons.deploy.link') }} <lmn-arrow-right [size]="14"
            /></a>
          </li>
        </ol>
      </div>
    </section>
  `
})
export class ReasonsSectionComponent {
  protected readonly t = injectT(i18n);
  protected readonly site = inject(SiteLocaleService);
}
