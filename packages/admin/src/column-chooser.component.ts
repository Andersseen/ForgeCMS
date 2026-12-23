import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  output,
  signal
} from '@angular/core';
import { ForgeAdminI18n } from './admin-i18n.js';

export interface ChooserColumn {
  name: string;
  label: string;
}

/**
 * Column chooser (spec 117): which of the columns the schema/host offers this editor wants to see.
 * A local display preference — it never grants access to anything the server does not send.
 */
@Component({
  selector: 'forge-column-chooser',
  host: { class: 'forge-admin' },
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="relative" (keydown.escape)="closePanel(trigger)">
      <button
        #trigger
        type="button"
        class="inline-flex h-9 items-center rounded-md border border-border px-3 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        [attr.aria-expanded]="open() ? 'true' : 'false'"
        aria-controls="forge-columns-panel"
        (click)="open.set(!open())"
      >
        {{ m().columnsButton }}
      </button>
      @if (open()) {
        <fieldset
          id="forge-columns-panel"
          class="absolute left-0 top-full z-30 mt-1 max-h-80 w-[min(92vw,18rem)] overflow-y-auto rounded-md border border-border bg-background p-3 shadow-md"
        >
          <legend class="text-xs font-medium">{{ m().columnsHeading }}</legend>
          <ul class="mt-2 space-y-1">
            @for (column of columns(); track column.name) {
              <li>
                <label class="flex items-center gap-2 text-sm">
                  <input
                    type="checkbox"
                    class="h-4 w-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    [checked]="isShown(column.name)"
                    (change)="toggle(column.name, $any($event.target).checked)"
                  />
                  <span>{{ column.label }}</span>
                </label>
              </li>
            }
          </ul>
          <p class="mt-2 text-xs text-muted-foreground">{{ m().columnsHint }}</p>
          <button
            type="button"
            class="mt-2 rounded-md border border-border px-2 py-1 text-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            (click)="shownChange.emit(null)"
          >
            {{ m().columnsReset }}
          </button>
        </fieldset>
      }
    </div>
  `
})
export class ForgeColumnChooserComponent {
  protected readonly m = inject(ForgeAdminI18n).m;
  /** Every column the schema/host offers, in display order. */
  columns = input.required<readonly ChooserColumn[]>();
  /** Names currently visible. */
  visible = input.required<readonly string[]>();
  /** `null` = back to the host/default columns. */
  shownChange = output<string[] | null>();

  protected readonly open = signal(false);
  private readonly visibleSet = computed(() => new Set(this.visible()));

  protected closePanel(trigger: HTMLElement): void {
    if (!this.open()) return;
    this.open.set(false);
    trigger.focus();
  }

  protected isShown(name: string): boolean {
    return this.visibleSet().has(name);
  }

  protected toggle(name: string, checked: boolean): void {
    const next = new Set(this.visible());
    if (checked) next.add(name);
    else next.delete(name);
    // Keep the offered order, whatever order the boxes were ticked in.
    this.shownChange.emit(
      this.columns()
        .filter((c) => next.has(c.name))
        .map((c) => c.name)
    );
  }
}
