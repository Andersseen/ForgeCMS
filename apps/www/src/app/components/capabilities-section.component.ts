import { ChangeDetectionStrategy, Component } from '@angular/core';
import { injectT } from '@etyma/angular';
import { i18n } from '../i18n/i18n';
import { capabilityGroups } from '../landing-data';

@Component({
  selector: 'forge-cms-capabilities-section',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section id="capabilities" class="forge-home-section" aria-labelledby="surface-title">
      <div class="forge-home-inner forge-surface-list">
        <h2 id="surface-title">{{ t('bento.surface') }}</h2>
        <div class="forge-surface-grid">
          @for (group of groups; track group.id) {
            <div [attr.data-capability-group]="group.id">
              <h3>{{ t(group.title) }}</h3>
              <ul>
                @for (item of group.items; track item) {
                  <li>{{ t(item) }}</li>
                }
              </ul>
            </div>
          }
        </div>
      </div>
    </section>
  `
})
export class CapabilitiesSectionComponent {
  protected readonly t = injectT(i18n);
  protected readonly groups = capabilityGroups;
}
