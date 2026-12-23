import {
  isReservedForgeSlug,
  validateCollectionIdentifiers,
  validateGlobalIdentifiers
} from './identifiers.js';
import { validateCollectionIndexes } from './collection-indexes.js';
import { validateFieldConditions } from './field-conditions.js';
import { validateFieldStructure } from './field-structure.js';
import { validateFieldMap } from './validation.js';
import type { FieldAdminOptions } from './field-conditions.js';

export type FieldKind =
  | 'text'
  | 'number'
  | 'decimal'
  | 'boolean'
  | 'date'
  | 'relation'
  | 'json'
  | 'select'
  | 'slug'
  | 'email'
  | 'textarea'
  | 'richtext'
  | 'upload'
  | 'group'
  | 'array'
  | 'blocks';

/** Field kinds whose value contains other fields. Stored as a JSON column, validated recursively. */
export const COMPOSITE_FIELD_KINDS = ['group', 'array', 'blocks'] as const;

export type CompositeFieldKind = (typeof COMPOSITE_FIELD_KINDS)[number];

export function isCompositeKind(kind: FieldKind): kind is CompositeFieldKind {
  return (COMPOSITE_FIELD_KINDS as readonly string[]).includes(kind);
}

/**
 * The authenticated user as the schema layer sees it. Structurally identical to `@forge-cms/auth`'s
 * `AuthUser` — declared here rather than imported because `@forge-cms/auth` depends on this package,
 * and an import back would be a cycle.
 */
export interface CmsUser {
  id: string;
  email?: string;
  name?: string;
  role?: string;
  roles?: string[];
  /** Generic scope strings for machine (or any) principals — see `@forge-cms/auth`'s `hasScope`. */
  scopes?: string[];
  metadata?: Record<string, unknown>;
}

export type MaybePromise<T> = T | Promise<T>;

/**
 * A `where`-shaped constraint returned by an access function to narrow which documents an operation
 * may touch. Structurally identical to `@forge-cms/db`'s `DatabaseWhere` (`Record<string, unknown>`)
 * — declared here to keep `@forge-cms/core` dependency-free.
 */
export type AccessQuery = Record<string, unknown>;

export type AccessOperation = 'read' | 'create' | 'update' | 'delete';

export interface AccessArgs {
  /** The user the operation runs as; `null` for anonymous requests. */
  user: CmsUser | null;
  operation: AccessOperation;
  collection: CollectionDefinition;
  /** Target document id — set for read-one, update and delete. */
  id?: string;
  /** Incoming body — set for create and update. */
  data?: Record<string, unknown>;
  /** The stored document as it is now — set for update and delete. */
  doc?: Record<string, unknown>;
}

/**
 * `true`/`false` grants or denies outright. Returning an {@link AccessQuery} grants access **only to
 * the documents matching it**: the constraint is AND-merged into reads, and checked against the
 * stored document on update/delete. This is what makes row-level rules ("authors may only edit their
 * own posts", per-tenant isolation) expressible.
 */
export type AccessResult = boolean | AccessQuery;

export type AccessFn = (args: AccessArgs) => MaybePromise<AccessResult>;

/** A list of role names (sugar for "user's role is in this list") or a full access function. */
export type AccessRule = string[] | AccessFn;

export interface FieldAccessArgs {
  user: CmsUser | null;
  operation: AccessOperation;
  collection: CollectionDefinition;
  fieldName: string;
  /** The stored document, when reading. */
  doc?: Record<string, unknown>;
  /** The incoming body, when writing. */
  data?: Record<string, unknown>;
}

export type FieldAccessFn = (args: FieldAccessArgs) => MaybePromise<boolean>;

export type FieldAccessRule = string[] | FieldAccessFn;

export interface FieldAccess {
  /** Roles (or a predicate) allowed to read this field. Undefined = everyone, incl. unauthenticated. */
  read?: FieldAccessRule;
  /** Roles (or a predicate) allowed to set this field. Undefined = anyone who can write the collection. */
  write?: FieldAccessRule;
}

export interface FieldHookArgs {
  /** The field's current value in the operation. */
  value: unknown;
  /** The full document/body the field belongs to. */
  data: Record<string, unknown>;
  /** The field's value before this change — only on update and read. */
  previousValue?: unknown;
  fieldName: string;
  collection: CollectionDefinition;
  operation: HookOperation;
  user: CmsUser | null;
  /** `true` when the operation skipped access control. See {@link BaseHookArgs.overrideAccess}. */
  overrideAccess?: boolean;
}

/** Returns the value to use in place of `args.value`. */
export type FieldHook = (args: FieldHookArgs) => MaybePromise<unknown>;

export interface FieldHooks {
  /** Runs before validation on create/update — normalise or derive here. */
  beforeValidate?: FieldHook[];
  /** Runs after validation, before the write. */
  beforeChange?: FieldHook[];
  /** Runs on every read, before the value reaches the caller. */
  afterRead?: FieldHook[];
}

export interface BaseFieldOptions {
  label?: string;
  required?: boolean;
  defaultValue?: unknown;
  unique?: boolean;
  index?: boolean;
  access?: FieldAccess;
  hooks?: FieldHooks;
  /**
   * When true, the field stores values per locale as `{ en: "Hello", es: "Hola" }`.
   * The stored value is a JSON object with locale codes as keys. Supported on top-level `text`, `textarea`
   * and `richtext`, and on `text`/`textarea` inside a `group`; anything else is refused at startup.
   */
  localized?: boolean;
  /** Presentational hints for admin UIs (spec 118). Purely additive; never validated against data. */
  admin?: FieldAdminOptions;
}

export interface TextFieldOptions extends BaseFieldOptions {
  minLength?: number;
  maxLength?: number;
}

export interface NumberFieldOptions extends BaseFieldOptions {
  min?: number;
  max?: number;
}

/**
 * An exact base-10 amount (spec 121). Its value is a **string** (`'19.99'`), stored with exactly `scale`
 * fraction digits. JavaScript numbers are refused: `0.1 + 0.2` has already lost the amount.
 */
export interface DecimalFieldOptions extends BaseFieldOptions {
  /** Fraction digits stored. A value with more is refused, never rounded. */
  scale: number;
  /** Digits allowed in all, integer and fraction together. Default and maximum: 38. */
  precision?: number;
  /** Inclusive bounds, as decimal strings. `min: '0'` refuses negative values. */
  min?: string;
  max?: string;
  /** ISO 4217 code shown beside the value. Metadata only: ForgeCMS never converts or formats amounts. */
  currency?: string;
}

export type BooleanFieldOptions = BaseFieldOptions;

export interface DateFieldOptions extends BaseFieldOptions {
  withTime?: boolean;
}

export interface RelationFieldOptions extends BaseFieldOptions {
  collection: string;
  many?: boolean;
  /**
   * What to do when the related document is deleted.
   * - 'restrict': Prevent deletion if any documents reference it (default)
   * - 'cascade': Delete all documents that reference it
   * - 'set-null': Set the relation field to null in referencing documents
   */
  onDelete?: 'restrict' | 'cascade' | 'set-null';
}

export interface UploadFieldOptions extends BaseFieldOptions {
  /** The upload-enabled collection this field references. */
  collection: string;
}

export type JsonFieldOptions = BaseFieldOptions;

export interface SelectFieldOptions extends BaseFieldOptions {
  options: string[];
}

export interface SlugFieldOptions extends TextFieldOptions {
  autoGenerate?: boolean;
  sourceField?: string;
}

export type EmailFieldOptions = TextFieldOptions;

export type TextareaFieldOptions = TextFieldOptions;

export interface RichTextNode {
  type: string;
  /** Leaf/text nodes. */
  text?: string;
  /** Block/element nodes. */
  children?: RichTextNode[];
  /** Marks (bold, italic, ...) and node-specific data (level, href, ...) — intentionally open. */
  [extra: string]: unknown;
}

/** A rich text document: an array of top-level block nodes. */
export type RichTextContent = RichTextNode[];

export interface RichTextFieldOptions extends BaseFieldOptions {
  /**
   * Lets the official editor insert images from this upload-enabled collection (spec 119). The stored node
   * is a reference (`{ type: 'image', collection, id, alt? | decorative? }`), never a URL. Omit it and the
   * editor offers no image action. The runtime refuses a collection that is not upload-enabled.
   */
  media?: { collection: string };
}

/** A fixed set of nested fields, stored as one JSON object. */
export interface GroupFieldOptions extends BaseFieldOptions {
  fields: FieldMap;
}

/** A repeatable list of rows, every row sharing the same nested fields. */
export interface ArrayFieldOptions extends BaseFieldOptions {
  fields: FieldMap;
  minRows?: number;
  maxRows?: number;
  /** Presentational hint for admin UIs (spec 113). Never validated or stored. */
  admin?: ArrayFieldAdminOptions;
}

/**
 * How an admin UI lays out an array's rows. `'compact'` puts one row's scalar fields side by side on wide
 * screens (and stacks them on narrow ones); an array whose rows contain nested `group`/`array`/`blocks`
 * or rich text, or any other non-scalar field, falls back to the default layout.
 */
export interface ArrayFieldAdminOptions extends FieldAdminOptions {
  layout?: 'default' | 'compact';
}

/** One named shape a `blocks` field may contain. */
export interface BlockDefinition<
  TSlug extends string = string,
  TFields extends FieldMap = FieldMap
> {
  slug: TSlug;
  label?: string;
  fields: Readonly<TFields>;
}

/**
 * A repeatable list where each row picks one of several shapes, discriminated by `blockType`.
 * This is the page-builder primitive.
 */
export interface BlocksFieldOptions extends BaseFieldOptions {
  blocks: BlockDefinition[];
  minRows?: number;
  maxRows?: number;
}

/** A row of a `blocks` field whose schema is not known at compile time. See {@link BlockRow} for the typed one. */
export type BlockValue = Record<string, unknown> & { blockType: string };

/**
 * Declaration only. An enum, not a branded string: TypeScript discriminates a union by `blockType` only while
 * every member has a unit type there, and an enum member is one that no string literal equals.
 */
declare enum UndeclaredBlockType {
  undeclared = ''
}
/** A `blockType` the schema does not declare: some string, never one of the declared slugs. */
export type UnknownBlockType = UndeclaredBlockType;

/**
 * A stored row whose block was since removed or renamed (spec 121). Reads return stored rows without
 * validating them, so a typed `blocks` value always includes this case: comparing `blockType` with a
 * literal rules it out, and it is what remains in a `default:` branch. Writing one back is refused.
 */
export interface UnknownBlock {
  blockType: UnknownBlockType;
  [field: string]: unknown;
}

export function defineBlock<TSlug extends string, TFields extends FieldMap>(
  block: BlockDefinition<TSlug, TFields>
): BlockDefinition<TSlug, TFields> {
  return block;
}

/**
 * `TOptions` is deliberately unconstrained (spec 076): the factories capture options as a literal type,
 * and a literal such as `{ collection: 'users' }` shares no key with the all-optional
 * `BaseFieldOptions`, which TypeScript's weak-type check would reject as a type argument. Each factory
 * still constrains its own options (`TextFieldOptions`, `RelationFieldOptions`, …).
 */
export interface FieldDefinition<
  TKind extends FieldKind = FieldKind,
  TValue = unknown,
  TOptions = BaseFieldOptions
> {
  kind: TKind;
  options: Readonly<TOptions>;
  __value?: TValue;
}

export type TextField = FieldDefinition<'text', string, TextFieldOptions>;
export type NumberField = FieldDefinition<'number', number, NumberFieldOptions>;
/** An exact decimal's value is a string, at rest, on Local API reads and on the wire (spec 121). */
export type DecimalField = FieldDefinition<'decimal', string, DecimalFieldOptions>;
export type BooleanField = FieldDefinition<'boolean', boolean, BooleanFieldOptions>;
/**
 * A date's value is an ISO-8601 string in `Date.prototype.toISOString()` form — at rest, on Local API
 * reads and on the wire (spec 076). Writes also accept a `Date` (see {@link FieldInputValue}).
 */
export type DateField = FieldDefinition<'date', string, DateFieldOptions>;
export type RelationField = FieldDefinition<'relation', string | string[], RelationFieldOptions>;
export type JsonField = FieldDefinition<'json', unknown, JsonFieldOptions>;
export type SelectField = FieldDefinition<'select', string, SelectFieldOptions>;
export type SlugField = FieldDefinition<'slug', string, SlugFieldOptions>;
export type EmailField = FieldDefinition<'email', string, EmailFieldOptions>;
export type TextareaField = FieldDefinition<'textarea', string, TextareaFieldOptions>;
export type RichTextField = FieldDefinition<'richtext', RichTextContent, RichTextFieldOptions>;
export type UploadField = FieldDefinition<'upload', string, UploadFieldOptions>;
export type GroupField = FieldDefinition<'group', Record<string, unknown>, GroupFieldOptions>;
export type ArrayField = FieldDefinition<'array', Record<string, unknown>[], ArrayFieldOptions>;
export type BlocksField = FieldDefinition<'blocks', BlockValue[], BlocksFieldOptions>;

export type AnyField =
  | TextField
  | NumberField
  | DecimalField
  | BooleanField
  | DateField
  | RelationField
  | JsonField
  | SelectField
  | SlugField
  | EmailField
  | TextareaField
  | RichTextField
  | UploadField
  | GroupField
  | ArrayField
  | BlocksField;

export type FieldMap = Record<string, AnyField>;

type RequiredField = { options: { required: true } };
type LocalizedText = { kind: 'text' | 'textarea'; options: { localized: true } };
type Flatten<T> = { [K in keyof T]: T[K] } & {};

/** A value of a localized field: one locale's when the call names a `locale`, otherwise one per locale. */
export type LocalizedValue<T> = T | Record<string, T>;

/**
 * The runtime value a single field definition carries, as precise as its literal options allow: `select`
 * gives its options, `group` its nested fields, `blocks` a union of its {@link BlockRow}s. Options that are not
 * literal fall back to the broad value.
 */
export type FieldValue<TField> = TField extends {
  kind: 'select';
  options: { options: readonly (infer TOption extends string)[] };
}
  ? TOption
  : TField extends { kind: 'richtext'; options: { localized: true } }
    ? LocalizedValue<RichTextContent>
    : TField extends { kind: 'group'; options: { fields: infer TNested } }
      ? string extends keyof TNested
        ? Record<string, unknown>
        : { -readonly [Key in keyof TNested]: NestedFieldValue<TNested[Key]> }
      : TField extends { kind: 'blocks'; options: { blocks: readonly (infer TBlock)[] } }
        ? BlockRows<TBlock, BlockRow<TBlock>>[]
        : TField extends FieldDefinition<FieldKind, infer TValue, infer _TOptions>
          ? TValue
          : never;

/** A group's leaf: localized text is `string` or a locale map, by whether the call named a `locale`. */
type NestedFieldValue<TField> = TField extends LocalizedText
  ? LocalizedValue<string>
  : FieldValue<TField>;

type BlockSlug<TBlock> = TBlock extends { slug: infer TSlug } ? TSlug : string;
/** One nonliteral slug could be any block, so it makes the whole field broad. */
type BlockRows<TBlock, TRow> = string extends BlockSlug<TBlock> ? BlockValue : TRow | UnknownBlock;

/**
 * One row of a `blocks` field, for a block defined with a literal slug (spec 121):
 * `BlockRow<typeof hero>` is `{ blockType: 'hero'; title: string; subtitle?: string | null }`.
 */
export type BlockRow<TBlock> = TBlock extends { slug: infer TSlug; fields: infer TFields }
  ? Flatten<
      { blockType: TSlug } & {
        -readonly [Key in keyof TFields as TFields[Key] extends RequiredField
          ? Key
          : never]: FieldValue<TFields[Key]>;
      } & {
        -readonly [Key in keyof TFields as TFields[Key] extends RequiredField
          ? never
          : Key]?: FieldValue<TFields[Key]> | null;
      }
    >
  : never;

/**
 * The runtime shape of a whole `FieldMap` — used for collections and for nested composite fields.
 * `-readonly`: a `const`-inferred nested `fields` map is readonly, the values read from it are not.
 */
export type InferFields<TFields extends FieldMap> = {
  -readonly [Key in keyof TFields]: FieldValue<TFields[Key]>;
};

/** The options a field definition was declared with — the literal type since spec 076. */
export type FieldOptionsOf<TField> =
  TField extends FieldDefinition<FieldKind, infer _TValue, infer TOptions> ? TOptions : never;

/**
 * The value a write may carry for one field (spec 076). Same as {@link FieldValue}, except that a `date`
 * also accepts a `Date` (stored as its ISO string), a `select` accepts any `string` (validated at runtime),
 * and `group`/`array`/`blocks` map their nested fields the same way. Every field of a group holding localized
 * text is optional, because a write that names a `locale` merges into the stored group. Validation accepts
 * more than this (a numeric timestamp, for example); the type advertises the representations a typed
 * caller should use.
 */
export type FieldInputValue<TField> = TField extends { kind: 'date' }
  ? Date | string
  : TField extends { kind: 'select' }
    ? string
    : TField extends { kind: 'group'; options: { fields: infer TNested extends FieldMap } }
      ? HoldsLocalizedText<TNested> extends true
        ? {
            -readonly [Key in keyof TNested]?: TNested[Key] extends LocalizedText
              ? LocalizedValue<string> | null
              : FieldInputValue<TNested[Key]> | null;
          }
        : InferInputFields<TNested>
      : TField extends { kind: 'array'; options: { fields: infer TNested extends FieldMap } }
        ? InferInputFields<TNested>[]
        : TField extends { kind: 'blocks'; options: { blocks: readonly (infer TBlock)[] } }
          ? BlockRows<TBlock, BlockInput<TBlock>>[]
          : FieldValue<TField>;

/** Whether a group's fields include localized text, at any depth of nested groups. */
type HoldsLocalizedText<TFields> = string extends keyof TFields
  ? false
  : true extends {
        [Key in keyof TFields]: TFields[Key] extends LocalizedText
          ? true
          : TFields[Key] extends { kind: 'group'; options: { fields: infer TNested } }
            ? HoldsLocalizedText<TNested>
            : false;
      }[keyof TFields]
    ? true
    : false;

/** {@link BlockRow} for writes: every value as {@link FieldInputValue}. */
export type BlockInput<TBlock> = TBlock extends { slug: infer TSlug; fields: infer TFields }
  ? Flatten<
      { blockType: TSlug } & {
        -readonly [Key in keyof TFields as TFields[Key] extends RequiredField
          ? Key
          : never]: FieldInputValue<TFields[Key]>;
      } & {
        -readonly [Key in keyof TFields as TFields[Key] extends RequiredField
          ? never
          : Key]?: FieldInputValue<TFields[Key]> | null;
      }
    >
  : never;

/** {@link InferFields} for writes: every value as {@link FieldInputValue}. */
export type InferInputFields<TFields extends FieldMap> = {
  -readonly [Key in keyof TFields]: FieldInputValue<TFields[Key]>;
};

export type HookOperation = 'create' | 'update' | 'read' | 'delete';

export interface BaseHookArgs {
  collection: CollectionDefinition;
  operation: HookOperation;
  /** The user the operation runs as; `null` for anonymous or for direct Local API calls. */
  user?: CmsUser | null;
  /**
   * `true` when the operation skipped access control — i.e. trusted server-side code (a seed
   * script, a scheduled job, a Local API call) rather than a request off the network.
   *
   * Without this a hook cannot tell the two apart, because both arrive with `user: null`. A hook
   * that hardens public writes ("force `status` to `pending`") must check it, or it will also
   * rewrite what your own server code deliberately wrote.
   */
  overrideAccess?: boolean;
}

/**
 * Args for the write pipeline. `result` is a legacy alias of `doc`, kept so `afterChange` hooks
 * written against spec 013 keep working unchanged.
 */
export interface HookContext extends BaseHookArgs {
  operation: 'create' | 'update';
  data: Record<string, unknown>;
  /** The record as it existed before this change. Only set for `update`. */
  previousData?: Record<string, unknown>;
}

export type BeforeValidateHook = (ctx: HookContext) => MaybePromise<Record<string, unknown>>;

export type BeforeChangeHook = (ctx: HookContext) => MaybePromise<Record<string, unknown>>;

export type AfterChangeHook = (
  ctx: HookContext & { doc: Record<string, unknown>; result: Record<string, unknown> }
) => MaybePromise<void>;

export interface ReadHookArgs extends BaseHookArgs {
  operation: 'read';
  doc: Record<string, unknown>;
}

/** Runs once per operation, before the query is issued. May narrow the query it is handed. */
export type BeforeReadHook = (
  ctx: BaseHookArgs & { operation: 'read'; query: AccessQuery }
) => MaybePromise<AccessQuery>;

/** Runs per document. Returns the document to hand back to the caller. */
export type AfterReadHook = (ctx: ReadHookArgs) => MaybePromise<Record<string, unknown>>;

export interface DeleteHookArgs extends BaseHookArgs {
  operation: 'delete';
  id: string;
  doc: Record<string, unknown>;
}

export type BeforeDeleteHook = (ctx: DeleteHookArgs) => MaybePromise<void>;

export type AfterDeleteHook = (ctx: DeleteHookArgs) => MaybePromise<void>;

/** Runs first on every operation, before access control resolves. Side effects only. */
export type BeforeOperationHook = (ctx: BaseHookArgs) => MaybePromise<void>;

/** Runs last on every operation, with whatever the operation is about to return. */
export type AfterOperationHook = (ctx: BaseHookArgs & { result: unknown }) => MaybePromise<void>;

export interface CollectionHooks {
  beforeOperation?: BeforeOperationHook[];
  beforeValidate?: BeforeValidateHook[];
  beforeChange?: BeforeChangeHook[];
  afterChange?: AfterChangeHook[];
  beforeRead?: BeforeReadHook[];
  afterRead?: AfterReadHook[];
  beforeDelete?: BeforeDeleteHook[];
  afterDelete?: AfterDeleteHook[];
  afterOperation?: AfterOperationHook[];
}

export interface CollectionAccess {
  /** Who may read. Undefined = public (today's default). A returned query filters the result set. */
  read?: AccessRule;
  /** Who may create. Undefined = fall back to the route's own role check. */
  create?: AccessRule;
  update?: AccessRule;
  delete?: AccessRule;
}

export interface CollectionDefinition<
  TSlug extends string = string,
  TFields extends FieldMap = FieldMap
> {
  slug: TSlug;
  fields: Readonly<TFields>;
  hooks?: CollectionHooks;
  access?: CollectionAccess;
  /** Marks this collection as upload-enabled: `POST` accepts a `multipart/form-data` body (spec 016). */
  upload?: boolean;
  /** Adds a system `_status: 'draft' | 'published'` field; unpublished docs are hidden from public reads (spec 017). */
  drafts?: boolean;
  /**
   * Enables version history for this collection. Every update creates a snapshot that can be
   * listed, compared, and restored. `autosave` has no effect yet: the runtime warns about it at startup.
   */
  versions?: boolean | { autosave?: boolean };
  /**
   * Supported locales for this collection. When set, fields marked with `localized: true`
   * store values per locale. First locale is the default/fallback.
   * Example: `['en', 'es', 'fr']`
   */
  locales?: string[];
  /**
   * Collection-level indexes, for constraints that span more than one field. Field order matters —
   * it is the column order of the generated SQL index. Single-field `unique`/`index` on
   * {@link BaseFieldOptions} keep working unchanged; this is additive sugar for the multi-field case.
   */
  indexes?: CollectionIndex[];
  /**
   * Presentational hints for admin UIs (spec 052). Purely additive metadata — never validated
   * against document data, never affects the generated DB schema.
   */
  admin?: CollectionAdminOptions;
}

/** See {@link CollectionDefinition.admin}. */
export interface CollectionAdminOptions {
  /** Overrides the humanized-slug label an admin UI would otherwise derive. */
  label?: string;
  /** Overrides the default description an admin UI would otherwise derive. */
  description?: string;
  /** Name of the field whose value should be used as a document's display title. */
  useAsTitle?: string;
  /** Field names to show as list columns. Presentational hint only, not enforced. */
  defaultColumns?: string[];
}

/** One collection-level index. See {@link CollectionDefinition.indexes}. */
export interface CollectionIndex {
  /** Field order matters: it is the column order in the generated SQL index. */
  fields: string[];
  unique?: boolean;
}

/**
 * A singleton document — a single record rather than a collection of many.
 *
 * Globals are the right shape for site-wide configuration: navigation, footer, SEO defaults,
 * theme settings. They share the same field DSL as collections but have exactly one document,
 * addressed by slug rather than by id.
 */
export interface GlobalDefinition<
  TSlug extends string = string,
  TFields extends FieldMap = FieldMap
> {
  slug: TSlug;
  fields: Readonly<TFields>;
  hooks?: CollectionHooks;
  access?: CollectionAccess;
  /** Adds a system `_status: 'draft' | 'published'` field; unpublished globals are hidden from public reads. */
  drafts?: boolean;
  /**
   * Supported locales (spec 066). Fields marked `localized: true` store one value per locale; a read or
   * write with `locale` addresses one of them, and writing one locale keeps the others. The first entry
   * is the fallback locale. Required when any field of the global is `localized`.
   */
  locales?: string[];
}

export type GlobalData<TGlobal extends GlobalDefinition> = InferFields<TGlobal['fields']>;

/**
 * A point-in-time snapshot of a document. Versions are created automatically on every update when
 * `versions: true` is set on the collection, or manually via the autosave mechanism.
 */
export interface Version {
  id: string;
  /** The id of the document this version belongs to. */
  documentId: string;
  /** Version number within the document: `1, 2, 3, …`, unique per document (not guaranteed gapless). */
  versionNumber: number;
  /**
   * The document's restorable content at this version. Automatic snapshots (since spec 062) hold every
   * declared field (`null` when unset) plus `_status` on drafts collections, never `id`/timestamps/
   * `_storageKey`. Snapshots written before spec 062 hold only the fields that update changed; a manual
   * `createVersion()` holds exactly the data it was given.
   */
  data: Record<string, unknown>;
  /** When this version was created. */
  createdAt: string;
  /** The user who created this version (null for system/autosave). */
  createdBy: string | null;
  /** Whether this is an autosave (frequent, non-publishing) version. */
  autosave: boolean;
  /** Optional human-readable label (e.g. "Fixed typo", "Initial draft"). */
  label?: string;
}

export type DraftStatus = 'draft' | 'published';

export type CollectionData<TCollection extends CollectionDefinition> = InferFields<
  TCollection['fields']
>;

/**
 * An ordered/unordered set of registered collections, as `ForgeCmsConfig.collections` carries it.
 * Mutable (not `readonly`) to match `DatabaseAdapter.syncSchema`'s existing parameter type — the
 * union-of-specific-collection-types inference `CollectionSlug`/`CollectionBySlug` rely on works the
 * same either way, since both index with `[number]` rather than relying on tuple positions.
 */
export type CollectionRegistry = CollectionDefinition[];

/** The union of registered collection slugs. `string` when the registry itself is untyped/broad. */
export type CollectionSlug<TCollections extends CollectionRegistry> = TCollections[number]['slug'];

/**
 * Registered collections keyed by slug. For a broad/untyped registry (`TCollections[number]`'s slug is
 * plain `string`, not a union of literals), key-remapping over a non-literal key produces an
 * **index-signature** type (`{ [x: string]: CollectionDefinition<string, FieldMap> }`) rather than a
 * `never`-prone `Extract`. That is what lets {@link CollectionBySlug} fall back gracefully instead of
 * resolving to `never` for a broad registry — and, unlike an `Extract<...> extends never ? ... : ...`
 * conditional, a plain indexed-access lookup on this mapped type does not turn into a deferred
 * conditional type, which matters: TypeScript structurally compares two *different* concrete
 * `ForgeCmsRuntime<Env, TCollections>` instantiations (e.g. assigning a narrowly-typed runtime to a
 * variable declared with the class's own broad default) whenever one is used where the other is
 * expected, and a deferred conditional type in a method's return position broke exactly that
 * comparison during implementation (see spec 047).
 */
type CollectionMap<TCollections extends CollectionRegistry> = {
  [TCollection in TCollections[number] as TCollection['slug']]: TCollection;
};

/** The specific collection definition for one slug. */
export type CollectionBySlug<
  TCollections extends CollectionRegistry,
  TSlug extends CollectionSlug<TCollections>
> = CollectionMap<TCollections>[TSlug] extends infer TCollection extends CollectionDefinition
  ? TCollection
  : never;

/**
 * Standard document metadata every stored record carries, alongside its declared fields.
 *
 * `_status` is always present in this type rather than conditional on a collection's `drafts: true`
 * — `defineCollection`'s current signature widens a literal `drafts: true` argument to `boolean`
 * (its parameter type declares `drafts?: boolean`, not a generic captured from the call site), so a
 * conditional type keyed on `TCollection['drafts']` would never actually narrow and `_status` would
 * be unreachable through the typed Local API on every `drafts: true` collection — a real gap found
 * building spec 055's fixture (its `posts` collection needs `runtime.update({ data: { _status:
 * 'published' } })` to type-check at all). Optional here is a deliberately small, generic fix: a
 * consumer without `drafts: true` can still (harmlessly, at the type level — the runtime already
 * validates/rejects unknown fields) mention `_status`, in exchange for every `drafts: true` consumer
 * not needing an `as Record<string, unknown>` cast to publish/unpublish through the typed API.
 */
export interface DocumentMeta {
  id: string;
  created_at: string;
  updated_at: string;
  _status?: 'draft' | 'published';
}

/** The full typed shape of a stored document: declared fields plus standard metadata. */
export type CollectionDocument<TCollection extends CollectionDefinition> =
  CollectionData<TCollection> & DocumentMeta;

/**
 * A typed Local API create/update payload: any subset of the collection's declared fields, each as its
 * write value ({@link FieldInputValue} — a `date` takes a `Date` or a string).
 */
export type CollectionInput<TCollection extends CollectionDefinition> = Partial<
  InferInputFields<TCollection['fields']> & Pick<DocumentMeta, '_status'>
>;

function createField<
  TKind extends FieldKind,
  TValue,
  TOptions extends BaseFieldOptions = BaseFieldOptions
>(kind: TKind, options: TOptions = {} as TOptions): FieldDefinition<TKind, TValue, TOptions> {
  return {
    kind,
    options
  };
}

// Spec 076: every factory is an overload pair — no options, or options captured as a `const` literal
// type — so `required: true`, `access.read`, `localized`, a relation's target slug, `many` and select
// options survive into the field's type for schema-aware clients. (A single signature with an optional,
// defaulted generic parameter would lose contextual typing of access/hook callbacks.) Every result is
// still assignable to the matching `TextField`/`RelationField`/… alias, so `FieldMap` is unchanged.
// `EmptyOptions` is the options type of a field declared with no options at all.
// eslint-disable-next-line @typescript-eslint/no-empty-object-type
type EmptyOptions = {};

function text(): FieldDefinition<'text', string, EmptyOptions>;
function text<const TOptions extends TextFieldOptions>(
  options: TOptions
): FieldDefinition<'text', string, TOptions>;
function text(options: TextFieldOptions = {}): TextField {
  return createField<'text', string, TextFieldOptions>('text', options);
}

function number(): FieldDefinition<'number', number, EmptyOptions>;
function number<const TOptions extends NumberFieldOptions>(
  options: TOptions
): FieldDefinition<'number', number, TOptions>;
function number(options: NumberFieldOptions = {}): NumberField {
  return createField<'number', number, NumberFieldOptions>('number', options);
}

/** An exact amount, as a string: `defineField.decimal({ scale: 2, min: '0', currency: 'EUR' })`. */
function decimal<const TOptions extends DecimalFieldOptions>(
  options: TOptions
): FieldDefinition<'decimal', string, TOptions>;
function decimal(options: DecimalFieldOptions): DecimalField {
  return createField<'decimal', string, DecimalFieldOptions>('decimal', options);
}

function boolean(): FieldDefinition<'boolean', boolean, EmptyOptions>;
function boolean<const TOptions extends BooleanFieldOptions>(
  options: TOptions
): FieldDefinition<'boolean', boolean, TOptions>;
function boolean(options: BooleanFieldOptions = {}): BooleanField {
  return createField<'boolean', boolean, BooleanFieldOptions>('boolean', options);
}

function date(): FieldDefinition<'date', string, EmptyOptions>;
function date<const TOptions extends DateFieldOptions>(
  options: TOptions
): FieldDefinition<'date', string, TOptions>;
function date(options: DateFieldOptions = {}): DateField {
  return createField<'date', string, DateFieldOptions>('date', options);
}

function relation<const TOptions extends RelationFieldOptions>(
  options: TOptions
): FieldDefinition<'relation', string | string[], TOptions>;
function relation(options: RelationFieldOptions): RelationField {
  return createField<'relation', string | string[], RelationFieldOptions>('relation', options);
}

/**
 * `defineField.json()` infers `unknown`, same as before. A consumer-provided generic
 * (`defineField.json<CatalogContent>()`) is a **compile-time annotation only** — it carries a type
 * through `InferFields`/`CollectionData` for DX, but does not add runtime shape validation. Callers
 * remain responsible for validating untrusted JSON at runtime. With an explicit `TValue`, TypeScript
 * cannot also infer the options literal, so they keep the broad `JsonFieldOptions` type.
 */
function json<TValue = unknown>(): FieldDefinition<'json', TValue, EmptyOptions>;
function json<TValue = unknown, const TOptions extends JsonFieldOptions = JsonFieldOptions>(
  options: TOptions
): FieldDefinition<'json', TValue, TOptions>;
function json(options: JsonFieldOptions = {}): FieldDefinition<'json', unknown, JsonFieldOptions> {
  return createField<'json', unknown, JsonFieldOptions>('json', options);
}

function select<const TOptions extends SelectFieldOptions>(
  options: TOptions
): FieldDefinition<'select', string, TOptions>;
function select(options: SelectFieldOptions): SelectField {
  return createField<'select', string, SelectFieldOptions>('select', options);
}

function slug(): FieldDefinition<'slug', string, EmptyOptions>;
function slug<const TOptions extends SlugFieldOptions>(
  options: TOptions
): FieldDefinition<'slug', string, TOptions>;
function slug(options: SlugFieldOptions = {}): SlugField {
  return createField<'slug', string, SlugFieldOptions>('slug', options);
}

function email(): FieldDefinition<'email', string, EmptyOptions>;
function email<const TOptions extends EmailFieldOptions>(
  options: TOptions
): FieldDefinition<'email', string, TOptions>;
function email(options: EmailFieldOptions = {}): EmailField {
  return createField<'email', string, EmailFieldOptions>('email', options);
}

function textarea(): FieldDefinition<'textarea', string, EmptyOptions>;
function textarea<const TOptions extends TextareaFieldOptions>(
  options: TOptions
): FieldDefinition<'textarea', string, TOptions>;
function textarea(options: TextareaFieldOptions = {}): TextareaField {
  return createField<'textarea', string, TextareaFieldOptions>('textarea', options);
}

function richtext(): FieldDefinition<'richtext', RichTextContent, EmptyOptions>;
function richtext<const TOptions extends RichTextFieldOptions>(
  options: TOptions
): FieldDefinition<'richtext', RichTextContent, TOptions>;
function richtext(options: RichTextFieldOptions = {}): RichTextField {
  return createField<'richtext', RichTextContent, RichTextFieldOptions>('richtext', options);
}

function upload<const TOptions extends UploadFieldOptions>(
  options: TOptions
): FieldDefinition<'upload', string, TOptions>;
function upload(options: UploadFieldOptions): UploadField {
  return createField<'upload', string, UploadFieldOptions>('upload', options);
}

/**
 * A fixed set of nested fields. Keeps full type inference through the nesting:
 * `defineField.group({ fields: { city: defineField.text() } })` infers `{ city: string }`.
 */
function group<const TOptions extends GroupFieldOptions>(
  options: TOptions
): FieldDefinition<'group', InferFields<TOptions['fields']>, TOptions>;
function group(options: GroupFieldOptions): GroupField {
  return createField<'group', Record<string, unknown>, GroupFieldOptions>('group', options);
}

/** A repeatable list of rows sharing one shape; infers `Row[]`. */
function array<const TOptions extends ArrayFieldOptions>(
  options: TOptions
): FieldDefinition<'array', InferFields<TOptions['fields']>[], TOptions>;
function array(options: ArrayFieldOptions): ArrayField {
  return createField<'array', Record<string, unknown>[], ArrayFieldOptions>('array', options);
}

/**
 * A repeatable list where each row picks one of `blocks`, discriminated by `blockType`. With literal
 * slugs, {@link FieldValue} is a union to narrow on `blockType` (spec 121): {@link BlockRow}.
 */
function blocks<const TOptions extends BlocksFieldOptions>(
  options: TOptions
): FieldDefinition<'blocks', BlockValue[], TOptions>;
function blocks(options: BlocksFieldOptions): BlocksField {
  return createField<'blocks', BlockValue[], BlocksFieldOptions>('blocks', options);
}

export const defineField = {
  text,
  number,
  decimal,
  boolean,
  date,
  relation,
  json,
  select,
  slug,
  email,
  textarea,
  richtext,
  upload,
  group,
  array,
  blocks
} as const;

/**
 * The reserved-Forge-prefix check lives here rather than inside `validateCollectionIdentifiers` —
 * see the comment on `RESERVED_SLUG_PREFIX` in `identifiers.ts` for why. This is specifically the
 * boundary where a *consumer* registers a collection/global, which is where a colliding slug like
 * `_forge_api_keys` must be rejected.
 */
function reservedSlugError(kind: 'Collection' | 'Global', slug: string): string[] {
  return isReservedForgeSlug(slug)
    ? [
        `${kind} slug "${slug}" uses the reserved Forge internal prefix "_forge_" and cannot be ` +
          `registered as a consumer ${kind.toLowerCase()}.`
      ]
    : [];
}

function fieldErrors(kind: 'Collection' | 'Global', slug: string, fields: FieldMap): string[] {
  return [...validateFieldStructure(fields), ...validateFieldConditions(fields)].map(
    (message) => `${kind} "${slug}" field ${message}`
  );
}

/**
 * Whether `row` is a valid row of `block` (spec 121): its `blockType` matches and its values pass the
 * block's field validation. For rows whose schema TypeScript cannot know — JSON from elsewhere, a broad
 * {@link BlockValue}. On a typed document, comparing `blockType` is enough to narrow.
 */
export function isBlock<TBlock extends BlockDefinition>(
  block: TBlock,
  row: unknown
): row is BlockRow<TBlock> {
  if (typeof row !== 'object' || row === null || Array.isArray(row)) return false;
  const record = row as Record<string, unknown>;
  return record.blockType === block.slug && validateFieldMap(block.fields, record).length === 0;
}

/**
 * What `defineCollection`/`defineGlobal` add to the returned type for a literal `drafts: true`
 * (spec 076): `{ drafts: true }`, so a schema-aware client knows the documents carry `_status`. Any other
 * value (absent, `false`, a non-literal `boolean`) adds nothing.
 */
export type DraftsFlag<TDrafts> = [TDrafts] extends [true] ? { drafts: true } : unknown;

export function defineCollection<
  TSlug extends string,
  TFields extends FieldMap,
  TDrafts extends boolean | undefined = undefined
>(
  config: CollectionDefinition<TSlug, TFields> & { drafts?: TDrafts }
): CollectionDefinition<TSlug, TFields> & DraftsFlag<TDrafts> {
  const errors = [
    ...validateCollectionIdentifiers(config),
    ...validateCollectionIndexes(config),
    ...fieldErrors('Collection', config.slug, config.fields),
    ...reservedSlugError('Collection', config.slug)
  ];
  if (errors.length > 0) {
    throw new Error(errors.join('\n'));
  }
  return config as CollectionDefinition<TSlug, TFields> & DraftsFlag<TDrafts>;
}

export function defineGlobal<
  TSlug extends string,
  TFields extends FieldMap,
  TDrafts extends boolean | undefined = undefined
>(
  config: GlobalDefinition<TSlug, TFields> & { drafts?: TDrafts }
): GlobalDefinition<TSlug, TFields> & DraftsFlag<TDrafts> {
  const errors = [
    ...validateGlobalIdentifiers(config),
    ...fieldErrors('Global', config.slug, config.fields),
    ...reservedSlugError('Global', config.slug)
  ];
  if (errors.length > 0) {
    throw new Error(errors.join('\n'));
  }
  return config as GlobalDefinition<TSlug, TFields> & DraftsFlag<TDrafts>;
}

/**
 * Turns human text into a URL slug: `"Láser & Piel"` → `"laser-piel"`.
 *
 * Lives here rather than in `@forge-cms/runtime` because it is the DSL that promises the behaviour
 * (`defineField.slug({ autoGenerate: true })`), and because apps that build slugs client-side must
 * produce exactly the same string the server would.
 */
export function slugify(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

// Runtime validation
export {
  validateField,
  validateFieldMap,
  validateCollection,
  type ValidationError,
  type ValidationErrorCode,
  type ValidationResult
} from './validation.js';

// Identifier validation
export {
  isValidIdentifier,
  assertValidIdentifier,
  isSystemField,
  getSystemFields,
  isReservedForgeSlug,
  validateCollectionIdentifiers,
  validateGlobalIdentifiers,
  IDENTIFIER_PATTERN
} from './identifiers.js';

// Declarative admin field visibility (spec 118)
export {
  evaluateFieldCondition,
  isFieldCondition,
  validateFieldConditions,
  FIELD_CONDITION_OPERATORS,
  type FieldAdminOptions,
  type FieldCondition,
  type FieldConditionValue
} from './field-conditions.js';
export { validateFieldStructure } from './field-structure.js';

// Exact decimals (spec 121)
export { DECIMAL_MAX_PRECISION, canonicalDecimal, compareDecimals } from './decimal.js';

// Collection index validation
export { validateCollectionIndexes } from './collection-indexes.js';

// Structured logging
export {
  type ForgeLogger,
  getLogger,
  setLogger,
  createSilentLogger,
  consoleLogger
} from './logger.js';

export type {
  EmailMessage,
  EmailSender,
  LoginCodeEmailInput,
  LoginCodeEmailTemplate
} from './email.js';
export { defaultLoginCodeEmail } from './email.js';

// Rich-text authoring profile, link policy, inspection and safe render model (spec 119)
export {
  RICHTEXT_PROFILE,
  RICHTEXT_MARKS,
  RICHTEXT_HEADING_LEVELS,
  RICHTEXT_MAX_LIST_DEPTH,
  RICHTEXT_INSPECT_LIMIT,
  checkRichTextHref,
  isRichTextContent,
  canonicalRichTextBlock,
  parseRichTextProfile,
  inspectRichText,
  toRichTextRenderModel,
  richTextPlainText,
  type RichTextNodeLike,
  type RichTextMark,
  type RichTextHeadingLevel,
  type RichTextListType,
  type RichTextHrefPolicy,
  type RichTextHrefRejection,
  type RichTextHrefCheck,
  type RichTextBlockStatus,
  type RichTextProfileParse,
  type RichTextImageReference,
  type RichTextInspection,
  type RichTextRenderInline,
  type RichTextRenderListItem,
  type RichTextRenderList,
  type RichTextRenderBlock,
  type RichTextRenderOptions
} from './richtext.js';
