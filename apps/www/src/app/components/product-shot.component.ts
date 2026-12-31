import { ChangeDetectionStrategy, Component, input } from '@angular/core';

/** A full-window screenshot of the admin in the visitor's theme (`scripts/capture/capture-stills.ts`). */
@Component({
  selector: 'forge-cms-product-shot',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @for (theme of themes; track theme) {
      <img
        [class]="'forge-product-shot forge-only-' + theme"
        [src]="'/product/' + name() + '-' + theme + '.webp'"
        [alt]="alt()"
        width="2560"
        height="1600"
        loading="lazy"
        decoding="async"
      />
    }
  `
})
export class ProductShotComponent {
  readonly name = input.required<'lumea-admin' | 'analytics'>();
  readonly alt = input.required<string>();
  protected readonly themes = ['light', 'dark'] as const;
}
