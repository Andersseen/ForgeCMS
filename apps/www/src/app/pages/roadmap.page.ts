import { ChangeDetectionStrategy, Component } from '@angular/core';
import { RoadmapSectionComponent } from '../components/roadmap-section.component';

import { FooterComponent } from '../components/footer.component';

@Component({
  selector: 'forge-cms-roadmap-page',
  standalone: true,
  imports: [RoadmapSectionComponent, FooterComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="forge-marketing landing-bg">
      <main id="main-content" tabindex="-1">
        <forge-cms-roadmap-section />
      </main>
      <forge-cms-footer />
    </div>
  `
})
export class RoadmapPage {}
