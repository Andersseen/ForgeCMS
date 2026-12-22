import { ChangeDetectionStrategy, Component, DOCUMENT, inject } from '@angular/core';
import { RouterOutlet } from '@angular/router';
import { injectT } from '@etyma/angular';
import { i18n } from '../i18n/i18n';
import { HeaderComponent } from './header.component';

/**
 * The frame every public page renders into. It is a parent route, so the header is one element that
 * stays mounted while Product, Demo and Docs change below it, instead of being rebuilt by each page
 * (which made the whole navigation jump).
 */
@Component({
  selector: 'forge-cms-public-shell',
  standalone: true,
  imports: [RouterOutlet, HeaderComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="forge-public forge-shell min-h-screen">
      <a class="forge-skip-link" href="#main-content" (click)="skip($event)">{{
        t('common.skipToContent')
      }}</a>
      <forge-cms-header />
      <router-outlet />
    </div>
  `
})
export class PublicShellComponent {
  private readonly document = inject(DOCUMENT);
  protected readonly t = injectT(i18n);

  /** `<base href="/">` would turn the bare fragment into a trip to the landing page. */
  protected skip(event: Event): void {
    const main = this.document.getElementById('main-content');
    if (!main) return;
    event.preventDefault();
    main.focus();
    main.scrollIntoView();
  }
}
