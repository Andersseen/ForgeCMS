import { NgTemplateOutlet } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  Injector,
  afterNextRender,
  computed,
  forwardRef,
  inject,
  input,
  linkedSignal,
  output,
  signal,
  untracked,
  viewChild,
  viewChildren
} from '@angular/core';
import { VoltButton, VoltInput, VoltSwitch, VoltTextarea } from '@voltui/components';
import { evaluateFieldCondition } from '@forge-cms/angular';
import type { BlockMeta, FieldMeta } from '@forge-cms/angular';
import { ForgeAdminI18n } from './admin-i18n.js';
import { ForgeRelationPickerComponent } from './relation-picker.component.js';
import { ForgeUploadPickerComponent } from './upload-picker.component.js';
import { ForgeRichTextEditorComponent } from './richtext-editor.component.js';
import { ForgeControlA11yDirective } from './control-a11y.directive.js';
import {
  fromDateInputValue,
  fromDateTimeLocalValue,
  toDateInputValue,
  toDateTimeLocalValue
} from './date-value.js';

/** Field kinds a compact row may contain; anything else falls back to the default layout. */
const COMPACT_KINDS: ReadonlySet<string> = new Set([
  'text',
  'textarea',
  'number',
  'decimal',
  'boolean',
  'select',
  'email',
  'url',
  'date'
]);

const FOCUSABLE =
  'input:not([disabled]):not([type="hidden"]), textarea:not([disabled]), select:not([disabled]), button:not([disabled])';

/** Kinds whose control is a native `<input>`/`<textarea>`/`<select>` that can carry `required`. */
const NATIVE_REQUIRED_KINDS = new Set([
  'text',
  'slug',
  'email',
  'number',
  'decimal',
  'date',
  'textarea',
  'json',
  'select'
]);

/**
 * Renders a single field, recursing into itself for the composite kinds (`group`, `array`,
 * `blocks`) added in spec 022. Nesting is arbitrary — a group inside an array inside a group renders
 * correctly because this component is in its own `imports` (via `forwardRef`, which is how a
 * standalone component references itself without hitting the class's temporal dead zone).
 *
 * Values flow up, never sideways: a nested control emits its own new value, and the composite branch
 * that owns it merges that into its object/array and re-emits. Nothing mutates a parent's state
 * directly, so the whole tree stays a plain immutable value the form can submit as-is.
 *
 * Accessibility (spec 086): every control is named by a real `<label for>` (or, for the widgets that
 * have no single native control, a labelled group), a field error is a stable-id element that the
 * rendered control references through `aria-describedby`, and composites expose their own error and
 * row identities. Wrapper elements carry `data-forge-invalid` so the form can focus the first one.
 */
@Component({
  selector: 'forge-field-control',
  host: { class: 'forge-admin' },
  standalone: true,
  imports: [
    NgTemplateOutlet,
    VoltInput,
    VoltTextarea,
    VoltSwitch,
    VoltButton,
    ForgeRelationPickerComponent,
    ForgeUploadPickerComponent,
    ForgeRichTextEditorComponent,
    ForgeControlA11yDirective,
    forwardRef(() => ForgeFieldControlComponent)
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @let f = field();

    @if (!visible()) {
      <!-- Hidden by admin.visibleWhen (spec 118). The value is kept and still submitted, so a server
           error on it must not vanish with the control: say why saving is blocked. -->
      @if (hiddenError(); as message) {
        <p class="text-sm font-medium text-error" role="alert" data-forge-hidden-error>
          {{ m().hiddenFieldError(f.label, message) }}
        </p>
      }
    } @else {
      @switch (f.kind) {
        @case ('group') {
          <fieldset
            class="space-y-3 rounded-md border border-border p-3"
            [id]="path()"
            [attr.data-forge-path]="path()"
            [attr.data-forge-invalid]="error() ? '' : null"
            [attr.aria-describedby]="error() ? errorId() : null"
          >
            <legend class="px-1 text-sm font-medium">
              {{ f.label }}
              @if (f.required) {
                <span class="text-destructive" aria-hidden="true">&nbsp;*</span>
                <span class="sr-only">{{ m().required }}</span>
              }
            </legend>
            @for (child of f.fields ?? []; track child.name) {
              <forge-field-control
                [field]="child"
                [value]="objectValue()[child.name]"
                [siblings]="objectValue()"
                [errors]="errors()"
                [path]="childPath(child.name)"
                [locales]="locales()"
                [activeLocale]="effectiveLocale()"
                (valueChange)="setInObject(child.name, $event)"
              />
            }
            @if (error(); as message) {
              <p [id]="errorId()" class="text-sm font-medium text-error">{{ message }}</p>
            }
          </fieldset>
        }

        @case ('array') {
          <fieldset
            class="space-y-3 rounded-md border border-border p-3"
            [id]="path()"
            [attr.data-forge-path]="path()"
            [attr.data-forge-invalid]="error() ? '' : null"
            [attr.aria-describedby]="error() ? errorId() : null"
          >
            <legend class="px-1 text-sm font-medium">
              {{ f.label }}
              @if (f.required) {
                <span class="text-destructive" aria-hidden="true">&nbsp;*</span>
                <span class="sr-only">{{ m().required }}</span>
              }
            </legend>

            @for (row of rowValues(); track rowKey(row); let rowIndex = $index) {
              <div
                #rowEl
                role="group"
                [class]="
                  compact()
                    ? 'space-y-2 rounded-md border border-border/60 p-2 sm:flex sm:items-end sm:gap-3 sm:space-y-0'
                    : 'space-y-3 rounded-md border border-border/60 p-3'
                "
                [attr.aria-label]="rowLabel($index)"
                [attr.data-forge-layout]="compact() ? 'compact' : null"
              >
                @if (!compact()) {
                  <ng-container
                    *ngTemplateOutlet="
                      rowActions;
                      context: { $implicit: { index: rowIndex, first: $first, last: $last } }
                    "
                  />
                }
                <div
                  [class]="
                    compact()
                      ? 'grid min-w-0 grid-cols-1 gap-x-3 gap-y-2 sm:flex-1 sm:grid-cols-[repeat(auto-fit,minmax(11rem,1fr))]'
                      : 'space-y-3'
                  "
                >
                  @for (child of f.fields ?? []; track child.name) {
                    <forge-field-control
                      [field]="child"
                      [value]="row[child.name]"
                      [siblings]="row"
                      [errors]="rowErrors()"
                      [path]="rowPath(rowIndex, child.name)"
                      [locales]="locales()"
                      [activeLocale]="effectiveLocale()"
                      (valueChange)="setInRow(rowIndex, child.name, $event)"
                    />
                  }
                </div>
                @if (compact()) {
                  <ng-container
                    *ngTemplateOutlet="
                      rowActions;
                      context: { $implicit: { index: rowIndex, first: $first, last: $last } }
                    "
                  />
                }
              </div>
            } @empty {
              <p class="text-sm text-muted-foreground">{{ m().noRows }}</p>
            }

            <ng-template #rowActions let-ctx>
              <div
                class="flex items-center justify-between gap-2 sm:shrink-0"
                data-forge-row-action
              >
                <span class="text-xs text-muted-foreground" aria-hidden="true">{{
                  m().rowNumber(ctx.index + 1)
                }}</span>
                <div class="flex items-center gap-1">
                  <volt-button
                    type="button"
                    variant="outline"
                    size="sm"
                    data-forge-move="up"
                    [disabled]="ctx.first"
                    (click)="moveRow(ctx.index, -1)"
                  >
                    {{ m().moveUp }}<span class="sr-only"> {{ rowLabel(ctx.index) }}</span>
                  </volt-button>
                  <volt-button
                    type="button"
                    variant="outline"
                    size="sm"
                    data-forge-move="down"
                    [disabled]="ctx.last"
                    (click)="moveRow(ctx.index, 1)"
                  >
                    {{ m().moveDown }}<span class="sr-only"> {{ rowLabel(ctx.index) }}</span>
                  </volt-button>
                  <volt-button
                    type="button"
                    variant="outline"
                    size="sm"
                    [disabled]="!canRemoveRow()"
                    (click)="removeRow(ctx.index)"
                  >
                    {{ m().remove }}<span class="sr-only"> {{ rowLabel(ctx.index) }}</span>
                  </volt-button>
                </div>
              </div>
            </ng-template>

            <p class="sr-only" role="status" aria-live="polite">{{ announcement() }}</p>
            @if (limitHint(); as hint) {
              <p class="text-xs text-muted-foreground">{{ hint }}</p>
            }
            <volt-button
              #addButton
              type="button"
              variant="outline"
              size="sm"
              [disabled]="!canAddRow()"
              (click)="addRow()"
            >
              {{ m().addRow }}<span class="sr-only"> {{ m().addToSuffix(f.label) }}</span>
            </volt-button>

            @if (error(); as message) {
              <p [id]="errorId()" class="text-sm font-medium text-error">{{ message }}</p>
            }
          </fieldset>
        }

        @case ('blocks') {
          <fieldset
            class="space-y-3 rounded-md border border-border p-3"
            [id]="path()"
            [attr.data-forge-path]="path()"
            [attr.data-forge-invalid]="error() ? '' : null"
            [attr.aria-describedby]="error() ? errorId() : null"
          >
            <legend class="px-1 text-sm font-medium">
              {{ f.label }}
              @if (f.required) {
                <span class="text-destructive" aria-hidden="true">&nbsp;*</span>
                <span class="sr-only">{{ m().required }}</span>
              }
            </legend>

            @for (row of rowValues(); track rowKey(row); let rowIndex = $index) {
              <div
                #rowEl
                role="group"
                class="space-y-3 rounded-md border border-border/60 p-3"
                [attr.aria-label]="rowLabel($index, row)"
              >
                <div class="flex items-center justify-between gap-2" data-forge-row-action>
                  <span class="text-xs font-medium">{{ blockLabel(row) }}</span>
                  <div class="flex items-center gap-1">
                    <volt-button
                      type="button"
                      variant="outline"
                      size="sm"
                      data-forge-move="up"
                      [disabled]="$first"
                      (click)="moveRow($index, -1)"
                    >
                      {{ m().moveUp }}<span class="sr-only"> {{ rowLabel($index, row) }}</span>
                    </volt-button>
                    <volt-button
                      type="button"
                      variant="outline"
                      size="sm"
                      data-forge-move="down"
                      [disabled]="$last"
                      (click)="moveRow($index, 1)"
                    >
                      {{ m().moveDown }}<span class="sr-only"> {{ rowLabel($index, row) }}</span>
                    </volt-button>
                    <volt-button
                      type="button"
                      variant="outline"
                      size="sm"
                      [disabled]="!canRemoveRow()"
                      (click)="removeRow($index)"
                    >
                      {{ m().remove }}<span class="sr-only"> {{ rowLabel($index, row) }}</span>
                    </volt-button>
                  </div>
                </div>
                @if (blockFor(row) === undefined) {
                  <p class="text-xs text-destructive">{{ m().unknownBlock(unknownType(row)) }}</p>
                }
                @for (child of blockFields(row); track child.name) {
                  <forge-field-control
                    [field]="child"
                    [value]="row[child.name]"
                    [siblings]="row"
                    [errors]="rowErrors()"
                    [path]="rowPath(rowIndex, child.name)"
                    [locales]="locales()"
                    [activeLocale]="effectiveLocale()"
                    (valueChange)="setInRow(rowIndex, child.name, $event)"
                  />
                }
              </div>
            } @empty {
              <p class="text-sm text-muted-foreground">{{ m().noBlocks }}</p>
            }

            <p class="sr-only" role="status" aria-live="polite">{{ announcement() }}</p>
            @if (limitHint(); as hint) {
              <p class="text-xs text-muted-foreground">{{ hint }}</p>
            }
            <div class="flex items-center gap-2">
              <select
                #blockPicker
                class="flex h-9 rounded-md border border-input bg-transparent px-3 py-1 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                [attr.aria-label]="m().blockTypeTo(f.label)"
                [disabled]="!canAddRow()"
              >
                @for (block of f.blocks ?? []; track block.slug) {
                  <option [value]="block.slug">{{ block.label }}</option>
                }
              </select>
              <volt-button
                #addButton
                type="button"
                variant="outline"
                size="sm"
                [disabled]="!canAddRow()"
                (click)="addBlock(blockPicker.value)"
              >
                {{ m().addBlock }}<span class="sr-only"> {{ m().addToSuffix(f.label) }}</span>
              </volt-button>
            </div>

            @if (error(); as message) {
              <p [id]="errorId()" class="text-sm font-medium text-error">{{ message }}</p>
            }
          </fieldset>
        }

        @default {
          <div
            class="space-y-1.5"
            [forgeControlA11y]="path()"
            [forgeControlInvalid]="!!error()"
            [forgeControlErrorId]="errorId()"
            [forgeControlHintId]="f.decimal ? hintId() : null"
            [forgeControlInputMode]="f.decimal ? 'decimal' : null"
            [attr.data-forge-path]="path()"
            [attr.data-forge-invalid]="error() ? '' : null"
            [attr.role]="isWidget() ? 'group' : null"
            [attr.aria-labelledby]="isWidget() ? labelId() : null"
            [attr.aria-describedby]="groupDescribesError() ? errorId() : null"
          >
            <!-- A native <label>: Volt's label only sets \`for\` inside an ngpFormField, which Forge does not use. -->
            <label
              class="text-sm font-medium leading-none text-foreground"
              [class.text-error]="!!error()"
              [attr.id]="labelId()"
              [attr.for]="
                isWidget() && f.kind !== 'relation' && f.kind !== 'upload' ? null : path()
              "
            >
              {{ f.label }}
              @if (f.required) {
                <span class="text-destructive" aria-hidden="true">&nbsp;*</span>
                @if (!hasNativeRequired()) {
                  <span class="sr-only">{{ m().required }}</span>
                }
              }
            </label>

            @if (isLocalized()) {
              <div
                role="group"
                class="mb-1 flex gap-1"
                [attr.aria-label]="m().fieldLanguage(f.label)"
              >
                @for (loc of locales(); track loc) {
                  <button
                    type="button"
                    class="rounded border px-2 py-0.5 text-xs transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    [class]="
                      loc === effectiveLocale()
                        ? 'border-primary bg-primary text-primary-foreground'
                        : 'border-border bg-transparent text-muted-foreground hover:bg-muted'
                    "
                    [attr.aria-pressed]="loc === effectiveLocale() ? 'true' : 'false'"
                    (click)="setLocale(loc)"
                  >
                    {{ loc }}
                  </button>
                }
              </div>
            }

            @switch (f.kind) {
              @case ('textarea') {
                <volt-textarea
                  [id]="path()"
                  [required]="f.required"
                  [value]="stringValue()"
                  (valueChange)="commit($event)"
                />
              }
              @case ('richtext') {
                <!-- Spec 119: the editor (and, inside it, its engine) is its own lazy chunk — never route cost. -->
                @defer (on immediate) {
                  <!-- One editor per language: undo must never bring one translation back into another. -->
                  @for (loc of [effectiveLocale()]; track loc) {
                    <forge-richtext-editor
                      [value]="current()"
                      [label]="isLocalized() ? f.label + ' (' + loc + ')' : f.label"
                      [idPrefix]="path()"
                      [media]="f.media ?? null"
                      (valueChange)="commit($event)"
                    />
                  }
                } @placeholder {
                  <p class="text-sm text-muted-foreground" role="status">{{ m().richLoading }}</p>
                } @error {
                  <p class="text-sm text-destructive" role="alert">{{ m().richLoadFailed }}</p>
                }
              }
              @case ('json') {
                <volt-textarea
                  [id]="path()"
                  [required]="f.required"
                  [value]="jsonValue()"
                  (valueChange)="emitJson($event)"
                />
              }
              @case ('boolean') {
                <!-- Named explicitly: the label's htmlFor does not reach Volt's inner switch button. -->
                <volt-switch
                  [id]="path()"
                  [ariaLabel]="f.label"
                  [checked]="Boolean(current())"
                  (checkedChange)="commit($event)"
                />
              }
              @case ('select') {
                <select
                  [id]="path()"
                  class="flex h-9 w-full rounded-md border border-input bg-transparent px-3 py-1 text-sm shadow-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  [required]="f.required"
                  (change)="onSelectChange($event)"
                >
                  <!-- On the options: a value bound on the select is set before its options exist. -->
                  <option value="" [selected]="stringValue() === ''">{{ m().selectOption }}</option>
                  @for (opt of f.options ?? []; track opt) {
                    <option [value]="opt" [selected]="opt === stringValue()">{{ opt }}</option>
                  }
                </select>
              }
              @case ('relation') {
                @if (f.relation; as relation) {
                  <forge-relation-picker
                    [inputId]="path()"
                    [collection]="relation.collection"
                    [many]="relation.many"
                    [label]="f.label"
                    [value]="current()"
                    (valueChange)="commit($event)"
                  />
                }
              }
              @case ('upload') {
                @if (f.relation; as relation) {
                  <forge-upload-picker
                    [inputId]="path()"
                    [collection]="relation.collection"
                    [label]="f.label"
                    [value]="current()"
                    (valueChange)="commit($event)"
                  />
                }
              }
              @case ('number') {
                <volt-input
                  [id]="path()"
                  type="number"
                  [required]="f.required"
                  [value]="stringValue()"
                  (valueChange)="emitNumber($event)"
                />
              }
              @case ('decimal') {
                <!-- Text, never type="number": the browser would hand back a rounded binary float. -->
                <volt-input
                  [id]="path()"
                  type="text"
                  [required]="f.required"
                  [value]="stringValue()"
                  (valueChange)="commit($event.trim() === '' ? null : $event.trim())"
                />
                <p [id]="hintId()" class="text-xs text-muted-foreground">
                  {{ m().decimalHint(f.decimal?.scale ?? 0, f.decimal?.currency) }}
                </p>
              }
              @case ('date') {
                @if (f.withTime) {
                  <volt-input
                    [id]="path()"
                    type="datetime-local"
                    [required]="f.required"
                    [value]="dateTimeValue()"
                    (valueChange)="commit(fromDateTimeLocalValue($event))"
                  />
                } @else {
                  <volt-input
                    [id]="path()"
                    type="date"
                    [required]="f.required"
                    [value]="dateValue()"
                    (valueChange)="commit(fromDateInputValue($event))"
                  />
                }
              }
              @case ('email') {
                <volt-input
                  [id]="path()"
                  type="email"
                  [required]="f.required"
                  [value]="stringValue()"
                  (valueChange)="commit($event)"
                />
              }
              @default {
                <volt-input
                  [id]="path()"
                  type="text"
                  [required]="f.required"
                  [value]="stringValue()"
                  (valueChange)="commit($event)"
                />
              }
            }

            @if (error(); as message) {
              <p [id]="errorId()" class="text-sm font-medium text-error">{{ message }}</p>
            }
          </div>
        }
      }
    }
  `
})
export class ForgeFieldControlComponent {
  field = input.required<FieldMeta>();
  value = input<unknown>();
  /** Validation errors keyed by the server's dotted field path (`seo.metaTitle`, `steps.0.label`). */
  errors = input<Record<string, string>>({});
  /** This control's own dotted path, used for error lookup and as the input id. */
  path = input<string>('');
  /** Locales available on the parent collection, when it has any. */
  locales = input<string[]>([]);
  /** The locale a parent control has already committed to (nested localized fields inherit it). */
  activeLocale = input<string>('');

  /**
   * The values of this field's siblings (the form, the group, or the array/block row it lives in), which
   * `field().visibleWhen` is evaluated against. Absent, the field is always visible (spec 118).
   */
  siblings = input<Record<string, unknown> | undefined>(undefined);

  valueChange = output<unknown>();

  private readonly injector = inject(Injector);
  private readonly rowEls = viewChildren<ElementRef<HTMLElement>>('rowEl');
  private readonly addButton = viewChild<unknown, ElementRef<HTMLElement>>('addButton', {
    read: ElementRef
  });

  protected readonly Boolean = Boolean;
  protected readonly fromDateInputValue = fromDateInputValue;
  protected readonly fromDateTimeLocalValue = fromDateTimeLocalValue;

  /** Locale this control itself picked via its own tabs, overriding `activeLocale`. */
  protected readonly localLocale = signal<string>('');

  protected readonly effectiveLocale = computed(() => {
    return this.localLocale() || this.activeLocale() || this.locales()[0] || 'en';
  });

  /** A field is only edited per-locale when it opts in *and* the collection has locales to pick from. */
  protected readonly isLocalized = computed(
    () => this.field().localized === true && this.locales().length > 0
  );

  protected setLocale(locale: string): void {
    this.localLocale.set(locale);
  }

  protected readonly errorId = computed(() => `${this.path()}-error`);
  protected readonly hintId = computed(() => `${this.path()}-hint`);
  protected readonly labelId = computed(() => `${this.path()}-label`);
  protected readonly error = computed(() => this.errors()[this.path()]);

  /** The widgets without a single native control are exposed as a group named by the label. */
  protected readonly isWidget = computed(() =>
    ['relation', 'upload', 'richtext'].includes(this.field().kind)
  );
  /** The group itself carries the error when no native control inside does (richtext; a chosen single relation). */
  protected readonly groupDescribesError = computed(() => {
    if (this.error() === undefined) return false;
    const field = this.field();
    if (field.kind === 'richtext') return true;
    if (field.kind !== 'relation' || field.relation?.many === true) return false;
    const value = this.current();
    return value !== undefined && value !== null && value !== '';
  });
  protected readonly hasNativeRequired = computed(() =>
    NATIVE_REQUIRED_KINDS.has(this.field().kind)
  );

  /**
   * A localized field's `{ en: ..., es: ... }`. A value saved before the field was localized is shown as the
   * first language's, so the editor sees it and a save keeps it instead of dropping it.
   */
  private readonly localeMap = computed<Record<string, unknown>>(() => {
    const value = this.value();
    if (value === undefined || value === null) return {};
    return typeof value === 'object' && !Array.isArray(value)
      ? (value as Record<string, unknown>)
      : { [this.locales()[0] ?? 'en']: value };
  });
  protected readonly localeValue = computed(() => this.localeMap()[this.effectiveLocale()]);

  /** What the control shows: the active locale's slice for a localized field, else the value. */
  protected readonly current = computed(() =>
    this.isLocalized() ? this.localeValue() : this.value()
  );

  /** Emits a new value, merged into the active locale (others untouched) for a localized field. */
  protected commit(newValue: unknown): void {
    if (!this.isLocalized()) {
      this.valueChange.emit(newValue);
      return;
    }
    this.valueChange.emit({ ...this.localeMap(), [this.effectiveLocale()]: newValue });
  }

  protected readonly stringValue = computed(() => {
    const value = this.current();
    return value === undefined || value === null ? '' : String(value);
  });

  protected readonly dateValue = computed(() => toDateInputValue(this.current()));
  protected readonly dateTimeValue = computed(() => toDateTimeLocalValue(this.current()));

  protected readonly jsonValue = computed(() => {
    const value = this.current();
    if (value === undefined || value === null) return '';
    return typeof value === 'string' ? value : JSON.stringify(value, null, 2);
  });

  protected readonly objectValue = computed<Record<string, unknown>>(() => {
    const value = this.value();
    return typeof value === 'object' && value !== null && !Array.isArray(value)
      ? (value as Record<string, unknown>)
      : {};
  });

  protected readonly rowValues = computed<Record<string, unknown>[]>(() => {
    const value = this.value();
    if (!Array.isArray(value)) return [];
    return value.filter(
      (row): row is Record<string, unknown> =>
        typeof row === 'object' && row !== null && !Array.isArray(row)
    );
  });

  protected readonly canAddRow = computed(() => {
    const max = this.field().maxRows;
    return max === undefined || this.rowValues().length < max;
  });

  /** `minRows` is part of the schema: at the minimum another row must not look removable. */
  protected readonly canRemoveRow = computed(() => {
    const min = this.field().minRows;
    return min === undefined || this.rowValues().length > min;
  });

  /** Says why Add or Remove is unavailable, so a disabled control is never unexplained. */
  protected readonly limitHint = computed<string | null>(() => {
    const { minRows, maxRows } = this.field();
    const count = this.rowValues().length;
    const block = this.field().kind === 'blocks';
    if (maxRows !== undefined && count >= maxRows) return this.m().maxReached(maxRows, block);
    if (minRows !== undefined && minRows > 0 && count <= minRows) {
      return this.m().minRequired(minRows, block);
    }
    return null;
  });

  protected readonly m = inject(ForgeAdminI18n).m;

  /** `admin.visibleWhen` holds for the sibling values. Presentation only: the value is kept either way. */
  protected readonly visible = computed(() =>
    evaluateFieldCondition(this.field().visibleWhen, this.siblings())
  );

  /** A server error on this hidden field (or anything under it), so a blocked save is explained, not silent. */
  protected readonly hiddenError = computed(() => {
    if (this.visible()) return undefined;
    const errors = this.errors();
    const path = this.path();
    const key = Object.keys(errors).find((k) => k === path || k.startsWith(`${path}.`));
    return key === undefined ? undefined : errors[key];
  });

  /** Opt-in compact rows: only for arrays whose every nested field is a scalar control (spec 113). */
  protected readonly compact = computed(() => {
    const f = this.field();
    return (
      f.kind === 'array' &&
      f.layout === 'compact' &&
      (f.fields ?? []).every((child) => COMPACT_KINDS.has(child.kind))
    );
  });

  /** Polite live-region text after a move; cleared by the next structural change. */
  protected readonly announcement = signal('');

  // Stable per-row identity. `@for` re-runs the track function on the OLD items too, so a key must be a pure
  // function of the row, never of its position or of state indexed by position. Rows are plain objects
  // that are replaced on each edit, so identity is carried across `setInRow` explicitly; a move keeps the
  // same objects and therefore the same keys, and the DOM row (focus, validation) goes with the content.
  private readonly rowIdentity = new WeakMap<object, number>();
  private nextRowKey = 0;

  /**
   * Row identity at the moment the current server errors arrived. Server errors are keyed by position
   * (`steps.1.title`); a move or removal afterwards must not leave an error pointing at a different row.
   */
  private readonly errorRowKeys = linkedSignal<Record<string, string>, number[]>({
    source: this.errors,
    computation: () => untracked(() => this.rowValues().map((row) => this.rowKey(row)))
  });

  /** `errors()` with the indexed keys of this array's rows re-pointed at where each row is now; a removed row's error is dropped. */
  protected readonly rowErrors = computed<Record<string, string>>(() => {
    const errors = this.errors();
    const kind = this.field().kind;
    if (kind !== 'array' && kind !== 'blocks') return errors;
    const prefix = `${this.childPath('')}`;
    const snapshot = this.errorRowKeys();
    const current = this.rowValues().map((row) => this.rowKey(row));
    const out: Record<string, string> = {};
    for (const [key, message] of Object.entries(errors)) {
      const match = key.startsWith(prefix) ? /^(\d+)(\..*)?$/.exec(key.slice(prefix.length)) : null;
      if (!match) {
        out[key] = message;
        continue;
      }
      const original = snapshot[Number(match[1])];
      const now = original === undefined ? -1 : current.indexOf(original);
      if (now >= 0) out[`${prefix}${now}${match[2] ?? ''}`] = message;
    }
    return out;
  });

  protected rowKey(row: object): number {
    let key = this.rowIdentity.get(row);
    if (key === undefined) {
      key = this.nextRowKey++;
      this.rowIdentity.set(row, key);
    }
    return key;
  }

  protected childPath(name: string): string {
    const prefix = this.path();
    return prefix ? `${prefix}.${name}` : name;
  }

  protected rowPath(index: number, name: string): string {
    return `${this.childPath(String(index))}.${name}`;
  }

  /** "Steps row 2 of 3" / "Hero block 1 of 2" — the identity of a repeated row or block. */
  protected rowLabel(index: number, row?: Record<string, unknown>): string {
    const total = this.rowValues().length;
    return row === undefined
      ? this.m().rowLabel(this.field().label, index + 1, total)
      : this.m().blockRowLabel(this.blockLabel(row), index + 1, total);
  }

  protected unknownType(row: Record<string, unknown>): string {
    return String(row['blockType'] ?? '');
  }

  protected blockFields(row: Record<string, unknown>): FieldMeta[] {
    return this.blockFor(row)?.fields ?? [];
  }

  protected blockLabel(row: Record<string, unknown>): string {
    return this.blockFor(row)?.label ?? String(row['blockType'] ?? 'Unknown block');
  }

  protected blockFor(row: Record<string, unknown>): BlockMeta | undefined {
    return this.field().blocks?.find((block) => block.slug === row['blockType']);
  }

  protected setInObject(name: string, value: unknown): void {
    this.valueChange.emit({ ...this.objectValue(), [name]: value });
  }

  protected setInRow(index: number, name: string, value: unknown): void {
    const rows = this.rowValues().map((row, i) => {
      if (i !== index) return row;
      const next = { ...row, [name]: value };
      this.rowIdentity.set(next, this.rowKey(row)); // the edited row is the same row
      return next;
    });
    this.valueChange.emit(rows);
  }

  protected addRow(): void {
    if (!this.canAddRow()) return;
    this.valueChange.emit([...this.rowValues(), {}]);
    this.focusRow('last');
  }

  protected addBlock(blockType: string): void {
    if (!blockType || !this.canAddRow()) return;
    this.valueChange.emit([...this.rowValues(), { blockType }]);
    this.focusRow('last');
  }

  protected removeRow(index: number): void {
    if (!this.canRemoveRow()) return;
    this.announcement.set('');
    this.valueChange.emit(this.rowValues().filter((_, i) => i !== index));
    this.focusRow(index);
  }

  /**
   * Moves a row one place. The row object moves as a whole — every nested value, nested block, locale
   * map and row-level key is carried with it, nothing is copied field by field — and its identity key
   * moves too, so the DOM row (and the focus and validation attached to it) goes with the content.
   */
  protected moveRow(index: number, delta: -1 | 1): void {
    const rows = this.rowValues();
    const target = index + delta;
    if (index < 0 || index >= rows.length || target < 0 || target >= rows.length) return;
    const next = [...rows];
    const [moved] = next.splice(index, 1);
    if (moved === undefined) return;
    next.splice(target, 0, moved);
    this.valueChange.emit(next);

    const block = this.field().kind === 'blocks';
    this.announcement.set(
      this.m().movedAnnouncement(
        block
          ? this.m().blockRowLabel(this.blockLabel(moved), target + 1, next.length)
          : this.m().rowLabel(this.field().label, target + 1, next.length),
        target + 1,
        next.length
      )
    );
    this.focusMove(target, delta);
  }

  /** Keeps focus on the moved row's own Move button, falling back to the other one at a boundary. */
  private focusMove(index: number, delta: -1 | 1): void {
    afterNextRender(
      () => {
        const row = this.rowEls()[index]?.nativeElement;
        const pick = (direction: 'up' | 'down') =>
          row?.querySelector<HTMLElement>(
            `[data-forge-move="${direction}"] button:not([disabled]), button[data-forge-move="${direction}"]:not([disabled])`
          );
        (pick(delta === -1 ? 'up' : 'down') ?? pick(delta === -1 ? 'down' : 'up'))?.focus();
      },
      { injector: this.injector }
    );
  }

  /** After a structural change: the added row, the row that took the removed one's place, or "Add". */
  private focusRow(which: 'last' | number): void {
    afterNextRender(
      () => {
        const rows = this.rowEls();
        const row = which === 'last' ? rows.at(-1) : rows[Math.min(which, rows.length - 1)];
        // The row's own fields, not its Remove button (which sits in the header).
        const target =
          Array.from(row?.nativeElement.querySelectorAll<HTMLElement>(FOCUSABLE) ?? []).find(
            (el) => el.closest('[data-forge-row-action]') === null
          ) ?? this.addButton()?.nativeElement.querySelector<HTMLElement>('button:not([disabled])');
        target?.focus();
      },
      { injector: this.injector }
    );
  }

  protected onSelectChange(event: Event): void {
    this.commit((event.target as HTMLSelectElement).value);
  }

  protected emitNumber(raw: string): void {
    // An empty input means "unset", not 0 — coercing it would silently write a value the user
    // never typed.
    this.commit(raw === '' ? undefined : Number(raw));
  }

  protected emitJson(raw: string): void {
    // Keep the raw string when it is not yet valid JSON: the user is mid-edit, and replacing their
    // text with a parse failure would make the field impossible to type into.
    try {
      this.commit(raw === '' ? undefined : JSON.parse(raw));
    } catch {
      this.commit(raw);
    }
  }
}
