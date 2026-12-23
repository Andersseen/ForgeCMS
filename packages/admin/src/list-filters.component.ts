import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  output,
  signal
} from '@angular/core';
import type { FieldMeta } from '@forge-cms/angular';
import { ForgeAdminI18n } from './admin-i18n.js';
import {
  MAX_FILTERS,
  coerceFilterValue,
  filterableFields,
  operatorsFor,
  sortFilters,
  type FilterOperator,
  type ListFilter
} from './list-filters.js';

const CONTROL =
  'h-9 rounded-md border border-input bg-transparent px-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring';

/**
 * The schema-aware filter builder (spec 117). It only edits a list of {@link ListFilter}s; the
 * workspace owns them (in the URL) and the server applies them before pagination. Only fields and
 * operators the backend supports are offered. Plain native controls, so it is keyboard- and
 * screen-reader-usable without custom widgets.
 */
@Component({
  selector: 'forge-list-filters',
  host: { class: 'forge-admin' },
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (fieldsAvailable().length > 0) {
      <div class="relative" (keydown.escape)="close(trigger)">
        <button
          #trigger
          type="button"
          class="inline-flex h-9 items-center rounded-md border border-border px-3 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          [attr.aria-expanded]="open() ? 'true' : 'false'"
          aria-controls="forge-filters-panel"
          (click)="toggle()"
        >
          {{ filters().length > 0 ? m().filtersCount(filters().length) : m().filtersButton }}
        </button>
        @if (open()) {
          <div
            id="forge-filters-panel"
            role="group"
            [attr.aria-label]="m().filtersHeading"
            class="absolute left-0 top-full z-30 mt-1 w-[min(92vw,26rem)] space-y-3 rounded-md border border-border bg-background p-3 shadow-md"
          >
            <div class="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <label class="space-y-1 text-xs font-medium">
                <span class="block">{{ m().filterField }}</span>
                <select
                  class="w-full {{ control }}"
                  [value]="draftField()"
                  (change)="onField($any($event.target).value)"
                >
                  @for (field of fieldsAvailable(); track field.name) {
                    <option [value]="field.name" [selected]="field.name === draftField()">
                      {{ field.label }}
                    </option>
                  }
                </select>
              </label>
              <label class="space-y-1 text-xs font-medium">
                <span class="block">{{ m().filterOperator }}</span>
                <select
                  class="w-full {{ control }}"
                  (change)="draftOp.set($any($event.target).value)"
                >
                  @for (op of operators(); track op) {
                    <option [value]="op" [selected]="op === draftOp()">
                      {{ m().filterOperatorLabel(op, current()?.kind ?? '') }}
                    </option>
                  }
                </select>
              </label>
            </div>
            <label class="block space-y-1 text-xs font-medium">
              <span class="block">{{ m().filterValue }}</span>
              @switch (current()?.kind) {
                @case ('select') {
                  <select
                    class="w-full {{ control }}"
                    [attr.aria-invalid]="invalid() ? 'true' : null"
                    [attr.aria-describedby]="invalid() ? 'forge-filter-error' : null"
                    (change)="draftValue.set($any($event.target).value)"
                  >
                    <option value="" [selected]="draftValue() === ''"></option>
                    @for (option of current()?.options ?? []; track option) {
                      <option [value]="option" [selected]="option === draftValue()">
                        {{ option }}
                      </option>
                    }
                  </select>
                }
                @case ('boolean') {
                  <select
                    class="w-full {{ control }}"
                    [attr.aria-invalid]="invalid() ? 'true' : null"
                    [attr.aria-describedby]="invalid() ? 'forge-filter-error' : null"
                    (change)="draftValue.set($any($event.target).value)"
                  >
                    <option value="" [selected]="draftValue() === ''"></option>
                    <option value="true" [selected]="draftValue() === 'true'">
                      {{ m().filterBoolTrue }}
                    </option>
                    <option value="false" [selected]="draftValue() === 'false'">
                      {{ m().filterBoolFalse }}
                    </option>
                  </select>
                }
                @default {
                  <input
                    class="w-full {{ control }}"
                    [type]="inputType()"
                    [value]="draftValue()"
                    [attr.aria-invalid]="invalid() ? 'true' : null"
                    [attr.aria-describedby]="invalid() ? 'forge-filter-error' : null"
                    (input)="draftValue.set($any($event.target).value)"
                    (keydown.enter)="$event.preventDefault(); add()"
                  />
                }
              }
            </label>
            @if (invalid()) {
              <p id="forge-filter-error" class="text-xs text-destructive" role="alert">
                {{ m().filterInvalid }}
              </p>
            }
            @if (filters().length >= max) {
              <p class="text-xs text-muted-foreground">{{ m().filterLimit(max) }}</p>
            }
            <div class="flex flex-wrap items-center gap-2">
              <button
                type="button"
                class="h-8 rounded-md bg-primary px-3 text-xs font-medium text-primary-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50"
                [disabled]="filters().length >= max"
                (click)="add()"
              >
                {{ m().filterAdd }}
              </button>
              @if (filters().length > 0) {
                <button
                  type="button"
                  class="h-8 rounded-md border border-border px-3 text-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  (click)="filtersChange.emit([])"
                >
                  {{ m().filterClearAll }}
                </button>
              }
              <button
                type="button"
                class="ml-auto h-8 rounded-md px-2 text-xs text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                (click)="close(trigger)"
              >
                {{ m().viewDismissShort }}
              </button>
            </div>
          </div>
        }
      </div>
    }
    @if (filters().length > 0) {
      <ul class="flex flex-wrap items-center gap-1.5" [attr.aria-label]="m().filtersHeading">
        @for (filter of filters(); track chipKey(filter)) {
          <li
            class="inline-flex items-center gap-1 rounded-full border border-border bg-muted px-2 py-0.5 text-xs"
          >
            <span>{{ describe(filter) }}</span>
            <button
              type="button"
              class="rounded-full px-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              [attr.aria-label]="m().filterRemove(describe(filter))"
              (click)="remove(filter)"
            >
              <span aria-hidden="true">×</span>
            </button>
          </li>
        }
      </ul>
    }
  `
})
export class ForgeListFiltersComponent {
  protected readonly m = inject(ForgeAdminI18n).m;
  protected readonly control = CONTROL;
  protected readonly max = MAX_FILTERS;

  fields = input.required<readonly FieldMeta[]>();
  filters = input<readonly ListFilter[]>([]);
  filtersChange = output<ListFilter[]>();

  protected readonly open = signal(false);
  protected readonly draftField = signal('');
  protected readonly draftOp = signal<FilterOperator>('eq');
  protected readonly draftValue = signal('');
  protected readonly invalid = signal(false);

  protected readonly fieldsAvailable = computed(() => filterableFields(this.fields()));
  protected readonly current = computed<FieldMeta | undefined>(() => {
    const all = this.fieldsAvailable();
    return all.find((field) => field.name === this.draftField()) ?? all[0];
  });
  protected readonly operators = computed<FilterOperator[]>(() => {
    const field = this.current();
    return field === undefined ? [] : operatorsFor(field);
  });
  protected readonly inputType = computed(() => {
    const kind = this.current()?.kind;
    return kind === 'number'
      ? 'number'
      : kind === 'date'
        ? this.current()?.withTime === true
          ? 'datetime-local'
          : 'date'
        : 'text';
  });

  protected toggle(): void {
    if (!this.open()) this.reset(this.current());
    this.open.update((value) => !value);
  }

  /** Closes the panel and returns focus to the button that opened it. */
  protected close(trigger?: HTMLElement): void {
    if (!this.open()) return;
    this.open.set(false);
    trigger?.focus();
  }

  private reset(field: FieldMeta | undefined): void {
    const target = field ?? this.fieldsAvailable()[0];
    this.draftField.set(target?.name ?? '');
    this.draftOp.set(target === undefined ? 'eq' : (operatorsFor(target)[0] ?? 'eq'));
    this.draftValue.set('');
    this.invalid.set(false);
  }

  protected onField(name: string): void {
    this.reset(this.fieldsAvailable().find((field) => field.name === name));
  }

  protected add(): void {
    const field = this.current();
    if (field === undefined || this.filters().length >= MAX_FILTERS) return;
    const op = this.operators().includes(this.draftOp()) ? this.draftOp() : this.operators()[0]!;
    let value = this.draftValue();
    // `datetime-local` has no zone; a filter on an instant is sent as the ISO instant it denotes.
    if (field.kind === 'date' && field.withTime === true && value !== '') {
      const parsed = new Date(value);
      if (!Number.isNaN(parsed.getTime())) value = parsed.toISOString();
    }
    if (coerceFilterValue(field, op, value) === undefined) {
      this.invalid.set(true);
      return;
    }
    this.invalid.set(false);
    const next: ListFilter = { field: field.name, op, value };
    const exists = this.filters().some(
      (f) => f.field === next.field && f.op === next.op && f.value === next.value
    );
    if (!exists) this.filtersChange.emit(sortFilters([...this.filters(), next]));
    this.draftValue.set('');
  }

  protected remove(filter: ListFilter): void {
    this.filtersChange.emit(this.filters().filter((f) => f !== filter));
  }

  protected chipKey(filter: ListFilter): string {
    return `${filter.field}:${filter.op}:${filter.value}`;
  }

  protected describe(filter: ListFilter): string {
    const field = this.fields().find((f) => f.name === filter.field);
    const kind = field?.kind ?? '';
    const value =
      kind === 'boolean'
        ? filter.value === 'true'
          ? this.m().filterBoolTrue
          : this.m().filterBoolFalse
        : filter.value;
    return this.m().filterDescribe(
      field?.label ?? filter.field,
      this.m().filterOperatorLabel(filter.op, kind),
      value
    );
  }
}
