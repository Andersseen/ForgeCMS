import { ChangeDetectionStrategy, Component } from '@angular/core';
import { injectT } from '@etyma/angular';
import { i18n } from '../i18n/i18n';

/** Spec 130: one recorded run of the product. It plays when asked, and the steps say the same in words. */
@Component({
  selector: 'forge-cms-video-section',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section id="video" class="forge-home-section is-raised" aria-labelledby="video-title">
      <div class="forge-home-inner forge-video">
        <div>
          <p class="forge-section-mark">{{ t('video.mark') }}</p>
          <h2 id="video-title" class="forge-section-title mt-5">{{ t('video.title') }}</h2>
          <ol class="forge-steps">
            @for (step of steps; track step) {
              <li>{{ t(step) }}</li>
            }
          </ol>
          <p class="forge-home-note">{{ t('video.note') }}</p>
        </div>
        <video
          controls
          muted
          playsinline
          preload="none"
          width="1280"
          height="720"
          poster="/product/forge-in-20-seconds.webp"
          [attr.aria-label]="t('video.player')"
        >
          <source src="/product/forge-in-20-seconds.mp4" type="video/mp4" />
        </video>
      </div>
    </section>
  `
})
export class VideoSectionComponent {
  protected readonly t = injectT(i18n);
  protected readonly steps = [
    'video.steps.0',
    'video.steps.1',
    'video.steps.2',
    'video.steps.3'
  ] as const;
}
