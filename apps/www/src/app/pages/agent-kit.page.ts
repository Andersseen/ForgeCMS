import { ChangeDetectionStrategy, Component } from '@angular/core';
import { AgentKitSectionComponent } from '../components/agent-kit-section.component';

import { FooterComponent } from '../components/footer.component';

@Component({
  selector: 'forge-cms-agent-kit-page',
  standalone: true,
  imports: [AgentKitSectionComponent, FooterComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="forge-marketing landing-bg">
      <main id="main-content" tabindex="-1">
        <forge-cms-agent-kit-section />
      </main>
      <forge-cms-footer />
    </div>
  `
})
export class AgentKitPage {}
