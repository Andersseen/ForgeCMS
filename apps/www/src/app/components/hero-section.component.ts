import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { injectT } from '@etyma/angular';
import { RouterLink } from '@angular/router';
import { VoltBadge, VoltNativeButton } from '@voltui/components';
import { LmnArrowRightIcon } from 'lumen-icons/arrow-right';
import { CURRENT_FORGE_VERSION } from '../forge-release';
import { i18n } from '../i18n/i18n';
import { SiteLocaleService } from '../i18n/site-locale.service';
import { HeroEmberComponent } from './hero-ember.component';
import { LiveModelComponent } from './live-model.component';

@Component({
  selector: 'forge-cms-hero-section',
  standalone: true,
  imports: [
    RouterLink,
    VoltBadge,
    VoltNativeButton,
    LmnArrowRightIcon,
    HeroEmberComponent,
    LiveModelComponent
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section id="product" class="forge-product-hero">
      <div class="forge-hero-stage">
        <div class="forge-hero-intro">
          <volt-badge variant="secondary" class="forge-release-badge">{{
            t('hero.badge', { version })
          }}</volt-badge>
          <h1>
            {{ t('hero.title.0') }}<br />{{ t('hero.title.1')
            }}<br class="forge-hero-mobile-break" />
            {{ t('hero.title.2') }}
          </h1>
          <p>{{ t('hero.lede') }}</p>
          <div class="forge-hero-actions">
            <a
              voltButton
              size="lg"
              [routerLink]="site.docsPath('angular-quickstart')"
              class="forge-brand-button"
              >{{ t('hero.startBuilding') }} <lmn-arrow-right [size]="20"
            /></a>
          </div>
        </div>
        <div class="forge-hero-platforms">
          <span>{{ t('hero.platforms.0') }}</span
          ><span>{{ t('hero.platforms.1') }}</span
          ><span>{{ t('hero.platforms.2') }}</span>
        </div>
        <forge-cms-hero-ember />
      </div>
      <forge-cms-live-model />
    </section>
  `
})
export class HeroSectionComponent {
  protected readonly version = CURRENT_FORGE_VERSION;
  protected readonly t = injectT(i18n);
  protected readonly site = inject(SiteLocaleService);
}
