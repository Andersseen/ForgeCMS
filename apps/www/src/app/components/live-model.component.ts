import { ChangeDetectionStrategy, Component, computed, signal } from '@angular/core';
import { injectT } from '@etyma/angular';
import { VoltSwitch } from '@voltui/components';
import { i18n } from '../i18n/i18n';
import { liveModelLines, liveModelShots, type LiveModelSwitch } from '../live-model';

/**
 * Spec 130: the collection and the admin it produces, side by side. A switch adds its lines to the code
 * and shows the screenshot of the admin running exactly that code. Every
 * screenshot is in the page, one above the other, so the change is a cross-fade that `prefers-reduced-motion` turns off.
 */
@Component({
  selector: 'forge-cms-live-model',
  standalone: true,
  imports: [VoltSwitch],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="forge-live" role="group" [attr.aria-label]="t('live.label')">
      <div class="forge-live-code">
        <div class="forge-live-switches" role="group" [attr.aria-label]="t('live.switches')">
          @for (item of switches; track item.id) {
            <label class="forge-live-switch">
              <volt-switch
                [checked]="state()[item.id]"
                [aria-label]="t(item.label)"
                (checkedChange)="set(item.id, $event)"
              />
              <span>{{ t(item.label) }}</span>
            </label>
          }
        </div>
        <pre
          tabindex="0"
          aria-label="services.ts"
        ><code>@for (line of lines(); track line.text) {<span
              class="forge-live-line"
              [class.is-new]="line.from !== undefined"
              >{{ line.text + '
' }}</span
            >}</code></pre>
        <p class="forge-live-effect" role="status">{{ t(effect()) }}</p>
      </div>

      <div class="forge-live-admin">
        <div class="forge-live-views" role="group" [attr.aria-label]="t('live.views')">
          @for (option of views; track option.id) {
            <button
              type="button"
              [attr.aria-pressed]="view() === option.id"
              (click)="view.set(option.id)"
            >
              {{ t(option.label) }}
            </button>
          }
        </div>
        <div class="forge-live-frame">
          @for (shot of shots(); track shot.file) {
            <img
              [class]="'forge-only-' + shot.theme"
              [class.is-shown]="shot.shown"
              [src]="'/product/editor/' + shot.file"
              [alt]="shot.shown ? t(shot.alt) : ''"
              [attr.aria-hidden]="shot.shown ? null : 'true'"
              [attr.width]="shot.width"
              [attr.height]="shot.height"
              loading="lazy"
              decoding="async"
            />
          }
        </div>
        <p class="forge-live-note">{{ t('live.note') }}</p>
      </div>
    </div>
  `
})
export class LiveModelComponent {
  protected readonly t = injectT(i18n);
  protected readonly state = signal({ drafts: false, duration: false });
  protected readonly view = signal<View>('form');
  protected readonly views = [
    { id: 'form', label: 'live.form' },
    { id: 'list', label: 'live.list' }
  ] as const;
  protected readonly switches = [
    { id: 'drafts', label: 'live.drafts' },
    { id: 'duration', label: 'live.duration' }
  ] as const;

  protected readonly lines = computed(() => liveModelLines(this.state()));

  protected readonly effect = computed(() => {
    const { drafts, duration } = this.state();
    if (drafts && duration) return 'live.effect.both' as const;
    if (drafts) return 'live.effect.drafts' as const;
    return duration ? ('live.effect.duration' as const) : ('live.effect.none' as const);
  });

  protected readonly shots = computed(() =>
    (['light', 'dark'] as const).flatMap((theme) =>
      PICTURES.map(({ view, on, alt, width, height }) => ({
        theme,
        file: liveModelShots({ drafts: on, duration: on }, theme)[view],
        alt,
        width,
        height,
        shown: view === this.view() && on === this.state()[CHANGES[view]]
      }))
    )
  );

  protected set(id: LiveModelSwitch, on: boolean): void {
    this.state.update((state) => ({ ...state, [id]: on }));
    // Show the part of the admin that this line changes.
    this.view.set(id === 'drafts' ? 'list' : 'form');
  }
}

type View = 'form' | 'list';

/** The switch each part of the admin answers to. */
const CHANGES = { list: 'drafts', form: 'duration' } as const;

/** The size is the file's, so the page keeps its place while it loads. */
const PICTURES = [
  { view: 'form', on: false, alt: 'live.formAlt', width: 1024, height: 832 },
  { view: 'form', on: true, alt: 'live.formDurationAlt', width: 1024, height: 952 },
  { view: 'list', on: false, alt: 'live.listAlt', width: 1248, height: 870 },
  { view: 'list', on: true, alt: 'live.listDraftsAlt', width: 1248, height: 870 }
] as const;
