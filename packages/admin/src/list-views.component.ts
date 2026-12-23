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
import { MAX_SAVED_VIEWS, MAX_VIEW_NAME_LENGTH, type SavedView } from './saved-views.js';

/**
 * Saved-views menu (spec 117). Pure presentation: it lists the views it is given and emits what the
 * editor asked for; the workspace persists them (browser-local) and applies them to the URL. The panel
 * says plainly that views are local to this browser.
 */
@Component({
  selector: 'forge-list-views',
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
        aria-controls="forge-views-panel"
        (click)="open.update(toggle)"
      >
        {{ activeName() !== null ? m().viewActiveNamed(activeName()!) : m().viewsButton }}
      </button>
      @if (open()) {
        <div
          id="forge-views-panel"
          role="group"
          [attr.aria-label]="m().viewsHeading"
          class="absolute left-0 top-full z-30 mt-1 w-[min(92vw,22rem)] space-y-3 rounded-md border border-border bg-background p-3 shadow-md"
        >
          <p class="text-xs text-muted-foreground">{{ m().viewLocalNotice }}</p>

          @if (views().length === 0) {
            <p class="text-sm">{{ m().viewsNone }}</p>
          } @else {
            <ul class="space-y-1.5">
              @for (view of views(); track view.id) {
                <li class="flex flex-wrap items-center gap-1.5">
                  @if (renaming() === view.id) {
                    <input
                      class="h-8 min-w-0 flex-1 rounded-md border border-input bg-transparent px-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                      [attr.aria-label]="m().viewName"
                      [attr.maxlength]="nameMax"
                      [value]="renameDraft()"
                      (input)="renameDraft.set($any($event.target).value)"
                      (keydown.enter)="commitRename(view.id)"
                    />
                    <button
                      type="button"
                      class="rounded-md border border-border px-2 py-1 text-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                      (click)="commitRename(view.id)"
                    >
                      {{ m().viewSave }}
                    </button>
                  } @else {
                    <button
                      type="button"
                      class="min-w-0 flex-1 truncate rounded-md px-2 py-1 text-left text-sm hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                      [class.font-semibold]="view.id === activeId()"
                      [attr.aria-pressed]="view.id === activeId() ? 'true' : 'false'"
                      [attr.aria-label]="m().viewApply(view.name)"
                      (click)="apply.emit(view.id); open.set(false)"
                    >
                      {{ view.name }}
                    </button>
                    <button
                      type="button"
                      class="rounded-md border border-border px-2 py-1 text-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                      [attr.aria-label]="m().viewUpdate + ': ' + view.name"
                      (click)="update.emit(view.id)"
                    >
                      {{ m().viewUpdate }}
                    </button>
                    <button
                      type="button"
                      class="rounded-md border border-border px-2 py-1 text-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                      [attr.aria-label]="m().viewRename + ': ' + view.name"
                      (click)="startRename(view)"
                    >
                      {{ m().viewRename }}
                    </button>
                    <button
                      type="button"
                      class="rounded-md border border-border px-2 py-1 text-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                      [attr.aria-label]="m().viewDelete + ': ' + view.name"
                      (click)="remove.emit(view.id)"
                    >
                      {{ m().viewDelete }}
                    </button>
                  }
                </li>
              }
            </ul>
          }

          @if (canSave()) {
            <form class="flex flex-wrap items-end gap-2" (submit)="$event.preventDefault(); save()">
              <label class="min-w-0 flex-1 space-y-1 text-xs font-medium">
                <span class="block">{{ m().viewName }}</span>
                <input
                  class="h-8 w-full rounded-md border border-input bg-transparent px-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  [attr.maxlength]="nameMax"
                  [value]="draftName()"
                  [attr.aria-invalid]="error() ? 'true' : null"
                  [attr.aria-describedby]="error() ? 'forge-view-error' : null"
                  (input)="draftName.set($any($event.target).value)"
                />
              </label>
              <button
                type="submit"
                class="rounded-md border border-border px-2 py-1 text-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                {{ m().viewsSaveCurrent }}
              </button>
            </form>
          } @else {
            <p class="text-xs text-muted-foreground">{{ m().viewLimit(max) }}</p>
          }
          @if (error(); as message) {
            <p id="forge-view-error" class="text-xs text-destructive" role="alert">{{ message }}</p>
          }

          <button
            type="button"
            class="rounded-md border border-border px-2 py-1 text-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            (click)="reset.emit(); open.set(false)"
          >
            {{ m().viewDefaults }}
          </button>
        </div>
      }
    </div>
  `
})
export class ForgeListViewsComponent {
  protected readonly m = inject(ForgeAdminI18n).m;
  protected readonly max = MAX_SAVED_VIEWS;
  protected readonly nameMax = MAX_VIEW_NAME_LENGTH;

  views = input<readonly SavedView[]>([]);
  /** The view whose configuration the list currently matches, if any. */
  activeId = input<string | null>(null);
  /** Set by the workspace when a save is refused (name/limit) so the reason is announced here. */
  rejection = input<string | null>(null);

  apply = output<string>();
  /** The name for a new view of the current list state. */
  saveAs = output<string>();
  update = output<string>();
  rename = output<{ id: string; name: string }>();
  remove = output<string>();
  reset = output<void>();

  protected readonly open = signal(false);
  protected readonly draftName = signal('');
  protected readonly renaming = signal<string | null>(null);
  protected readonly renameDraft = signal('');
  private readonly localError = signal<string | null>(null);

  protected readonly toggle = (value: boolean): boolean => !value;
  protected readonly canSave = computed(() => this.views().length < MAX_SAVED_VIEWS);
  protected readonly error = computed(() => this.localError() ?? this.rejection());
  protected readonly activeName = computed(
    () => this.views().find((view) => view.id === this.activeId())?.name ?? null
  );

  protected closePanel(trigger: HTMLElement): void {
    if (!this.open()) return;
    this.open.set(false);
    trigger.focus();
  }

  protected save(): void {
    const name = this.draftName().trim();
    if (name === '') {
      this.localError.set(this.m().viewNameRequired);
      return;
    }
    this.localError.set(null);
    this.saveAs.emit(name);
    this.draftName.set('');
  }

  protected startRename(view: SavedView): void {
    this.renaming.set(view.id);
    this.renameDraft.set(view.name);
  }

  protected commitRename(id: string): void {
    const name = this.renameDraft().trim();
    if (name === '') {
      this.localError.set(this.m().viewNameRequired);
      return;
    }
    this.localError.set(null);
    this.rename.emit({ id, name });
    this.renaming.set(null);
  }
}
