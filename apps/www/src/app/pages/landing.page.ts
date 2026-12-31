import { ChangeDetectionStrategy, Component } from '@angular/core';
import { HeroSectionComponent } from '../components/hero-section.component';
import { VideoSectionComponent } from '../components/video-section.component';
import { ReasonsSectionComponent } from '../components/reasons-section.component';
import { TrySectionComponent } from '../components/try-section.component';
import { FitSectionComponent } from '../components/fit-section.component';
import { StartSectionComponent } from '../components/start-section.component';
import { FooterComponent } from '../components/footer.component';

/** Spec 130. "Who is behind it" goes between the comparison and the start once the maintainer writes it. */
@Component({
  selector: 'forge-cms-landing',
  standalone: true,
  imports: [
    HeroSectionComponent,
    VideoSectionComponent,
    ReasonsSectionComponent,
    TrySectionComponent,
    FitSectionComponent,
    StartSectionComponent,
    FooterComponent
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="forge-marketing landing-bg">
      <main id="main-content" tabindex="-1">
        <forge-cms-hero-section />
        <forge-cms-video-section />
        <forge-cms-reasons-section />
        <forge-cms-try-section />
        <forge-cms-fit-section />
        <forge-cms-start-section />
      </main>
      <forge-cms-footer [invitation]="false" />
    </div>
  `
})
export class LandingPage {}
