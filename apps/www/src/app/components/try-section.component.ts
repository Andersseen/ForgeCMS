import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { injectT } from '@etyma/angular';
import { VoltNativeButton } from '@voltui/components';
import { LmnArrowRightIcon } from 'lumen-icons/arrow-right';
import { LmnArrowTopRightOnSquareIcon } from 'lumen-icons/arrow-top-right-on-square';
import { DEMO_ADMIN_URL, DEMO_APP_URL, DEMO_CREDENTIALS } from '../demo-access';
import { i18n } from '../i18n/i18n';
import { SiteLocaleService } from '../i18n/site-locale.service';
import { ProductShotComponent } from './product-shot.component';

@Component({
  selector: 'forge-cms-try-section',
  standalone: true,
  imports: [
    RouterLink,
    VoltNativeButton,
    LmnArrowRightIcon,
    LmnArrowTopRightOnSquareIcon,
    ProductShotComponent
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section id="try" class="forge-home-section is-raised" aria-labelledby="try-title">
      <div class="forge-home-inner forge-try">
        <div>
          <p class="forge-section-mark">{{ t('tryit.mark') }}</p>
          <h2 id="try-title" class="forge-section-title mt-5">{{ t('tryit.title') }}</h2>
          <p class="forge-home-lede">{{ t('tryit.lede') }}</p>
          <div class="forge-access">
            <p>{{ t('tryit.access') }}</p>
            <dl>
              <div>
                <dt>{{ t('tryit.email') }}</dt>
                <dd>
                  <code>{{ account.email }}</code>
                </dd>
              </div>
              <div>
                <dt>{{ t('tryit.password') }}</dt>
                <dd>
                  <code>{{ account.password }}</code>
                </dd>
              </div>
            </dl>
          </div>
          <ol class="forge-steps">
            @for (step of steps; track step) {
              <li>{{ t(step) }}</li>
            }
          </ol>
          <div class="mt-8 flex flex-wrap gap-3">
            <a voltButton [href]="adminUrl" target="_blank" rel="noreferrer"
              >{{ t('tryit.openAdmin') }} <lmn-arrow-top-right-on-square [size]="16"
            /></a>
            <a voltButton variant="outline" [href]="siteUrl" target="_blank" rel="noreferrer"
              >{{ t('tryit.openSite') }} <lmn-arrow-top-right-on-square [size]="16"
            /></a>
          </div>
          <a class="forge-text-link mt-6" [routerLink]="site.path('/demo')"
            >{{ t('tryit.more') }} <lmn-arrow-right [size]="14"
          /></a>
        </div>
        <div class="forge-try-shots">
          <forge-cms-product-shot name="lumea-admin" [alt]="t('tryit.adminAlt')" />
          <img
            class="forge-product-shot"
            src="/product/lumea-site.webp"
            [alt]="t('tryit.siteAlt')"
            width="2560"
            height="1600"
            loading="lazy"
            decoding="async"
          />
        </div>
      </div>
    </section>
  `
})
export class TrySectionComponent {
  protected readonly t = injectT(i18n);
  protected readonly site = inject(SiteLocaleService);
  protected readonly account = DEMO_CREDENTIALS[0];
  protected readonly adminUrl = DEMO_ADMIN_URL;
  protected readonly siteUrl = DEMO_APP_URL;
  protected readonly steps = ['tryit.steps.0', 'tryit.steps.1', 'tryit.steps.2'] as const;
}
