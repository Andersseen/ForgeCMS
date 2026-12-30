import { ChangeDetectionStrategy, Component } from '@angular/core';
import { AnalyticsSectionComponent } from '../components/analytics-section.component';

import { FooterComponent } from '../components/footer.component';

@Component({
  selector: 'forge-cms-analytics-page',
  standalone: true,
  imports: [AnalyticsSectionComponent, FooterComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="forge-marketing landing-bg">
      <main id="main-content" tabindex="-1">
        <forge-cms-analytics-section />
      </main>
      <forge-cms-footer />
    </div>
  `
})
export class AnalyticsPage {}
