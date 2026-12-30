import {
  ChangeDetectionStrategy,
  Component,
  inject,
  input,
  linkedSignal,
  output,
  signal
} from '@angular/core';
import { VoltButton } from '@voltui/components';
import { ForgeAdminI18n } from './admin-i18n.js';

let nextAltId = 0;

/**
 * Asks for an image's alternative text (spec 128). The file name is never offered as one: a screen reader would
 * read "IMG_2041.jpg", and the editor would believe the description was already written. Presentational: the host
 * saves what {@link save} emits. It also works inside another form, whose submit it never triggers.
 */
@Component({
  selector: 'forge-alt-text',
  host: { class: 'forge-admin' },
  standalone: true,
  imports: [VoltButton],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="space-y-2 rounded-md border border-border p-3">
      <label class="block text-sm font-medium" [for]="id">{{ m().richAlt }}</label>
      <p class="text-xs text-muted-foreground" [id]="id + '-hint'">{{ m().altAsk(name()) }}</p>
      <input
        type="text"
        data-forge-alt
        [id]="id"
        class="h-9 w-full rounded-md border border-input bg-transparent px-3 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        [value]="text()"
        [disabled]="busy()"
        [attr.aria-invalid]="missing() ? 'true' : null"
        [attr.aria-describedby]="id + '-hint' + (missing() || error() ? ' ' + id + '-error' : '')"
        (input)="text.set($any($event.target).value); missing.set(false)"
        (keydown.enter)="$event.preventDefault(); submit()"
      />
      @if (missing() || error()) {
        <p class="text-xs text-destructive" role="alert" [id]="id + '-error'">
          {{ missing() ? m().altRequired : error() }}
        </p>
      }
      <div class="flex items-center gap-2">
        <volt-button
          type="button"
          size="sm"
          data-forge-alt-save
          [disabled]="busy()"
          (click)="submit()"
        >
          {{ m().altSave }}
        </volt-button>
        @if (dismissible()) {
          <volt-button
            type="button"
            size="sm"
            variant="ghost"
            [disabled]="busy()"
            (click)="dismiss.emit()"
          >
            {{ m().altLater }}
          </volt-button>
        }
      </div>
    </div>
  `
})
export class ForgeAltTextComponent {
  protected readonly m = inject(ForgeAdminI18n).m;
  /** The file's name, only to say which image is being described. */
  name = input.required<string>();
  value = input('');
  busy = input(false);
  error = input<string | null>(null);
  dismissible = input(true);

  save = output<string>();
  dismiss = output<void>();

  protected readonly id = `forge-alt-text-${nextAltId++}`;
  protected readonly text = linkedSignal(() => this.value());
  protected readonly missing = signal(false);

  protected submit(): void {
    if (this.busy()) return;
    const text = this.text().trim();
    if (text === '') this.missing.set(true);
    else this.save.emit(text);
  }
}
