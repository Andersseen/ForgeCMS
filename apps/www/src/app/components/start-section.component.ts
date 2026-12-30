import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { injectT } from '@etyma/angular';
import { VoltNativeButton } from '@voltui/components';
import { LmnArrowRightIcon } from 'lumen-icons/arrow-right';
import { CURRENT_FORGE_VERSION } from '../forge-release';
import { i18n } from '../i18n/i18n';
import { SiteLocaleService } from '../i18n/site-locale.service';
import { InstallCommandComponent } from './install-command.component';

@Component({
  selector: 'forge-cms-start-section',
  standalone: true,
  imports: [RouterLink, VoltNativeButton, LmnArrowRightIcon, InstallCommandComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section id="start" class="forge-home-section is-raised" aria-labelledby="start-title">
      <div class="forge-home-inner forge-start">
        <h2 id="start-title" class="forge-section-title">{{ t('start.title') }}</h2>
        <p class="forge-home-lede">{{ t('start.body') }}</p>
        <forge-cms-install-command />
        <a voltButton size="lg" [routerLink]="site.docsPath('angular-quickstart')"
          >{{ t('start.guide') }} <lmn-arrow-right [size]="16"
        /></a>
        <p class="forge-home-note">{{ t('hero.note', { version }) }}</p>
      </div>
    </section>
  `
})
export class StartSectionComponent {
  protected readonly t = injectT(i18n);
  protected readonly site = inject(SiteLocaleService);
  protected readonly version = CURRENT_FORGE_VERSION;
}
