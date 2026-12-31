import { ChangeDetectionStrategy, Component } from '@angular/core';
import { PackagesSectionComponent } from '../components/packages-section.component';
import { CapabilitiesSectionComponent } from '../components/capabilities-section.component';
import { FooterComponent } from '../components/footer.component';

@Component({
  selector: 'forge-cms-packages-page',
  standalone: true,
  imports: [PackagesSectionComponent, CapabilitiesSectionComponent, FooterComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="forge-marketing landing-bg">
      <main id="main-content" tabindex="-1">
        <forge-cms-packages-section />
        <forge-cms-capabilities-section />
      </main>
      <forge-cms-footer />
    </div>
  `
})
export class PackagesPage {}
