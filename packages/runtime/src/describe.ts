import type { AuthAdapter } from '@forge-cms/auth';
import type {
  AnyField,
  FieldCondition,
  ArrayFieldOptions,
  BlocksFieldOptions,
  CollectionDefinition,
  DateFieldOptions,
  DecimalFieldOptions,
  FieldMap,
  GlobalDefinition,
  GroupFieldOptions,
  RelationFieldOptions,
  RichTextFieldOptions,
  SelectFieldOptions,
  UploadFieldOptions
} from '@forge-cms/core';

/** One selectable shape of a `blocks` field. Mirrors `BlockMeta` in `@forge-cms/angular`. */
export interface BlockDescription {
  slug: string;
  label: string;
  fields: FieldDescription[];
}

/**
 * The client-facing description of a field. Mirrors `FieldMeta` in `@forge-cms/angular` — the admin
 * UI builds its form from this, so composite fields have to carry their nested structure or the form
 * has no way to render them.
 */
export interface FieldDescription {
  name: string;
  kind: string;
  label: string;
  required: boolean;
  options?: string[];
  relation?: { collection: string; many: boolean };
  fields?: FieldDescription[];
  blocks?: BlockDescription[];
  minRows?: number;
  maxRows?: number;
  /** `array` fields only: the admin row layout hint (spec 113). */
  layout?: 'compact';
  /** `date` fields only: the value is a date-time, not a calendar date (core `withTime`). */
  withTime?: boolean;
  /** `decimal` fields only (spec 121): what an exact-amount input needs to explain and show. */
  decimal?: { scale: number; precision?: number; min?: string; max?: string; currency?: string };
  localized?: boolean;
  /** Admin-only show/hide rule over a sibling field (spec 118). Presentation, never access control. */
  visibleWhen?: FieldCondition;
  /** `richtext` fields only: the upload collection the editor may insert images from (spec 119). */
  media?: { collection: string };
}

export interface CollectionDescription {
  slug: string;
  name: string;
  description: string;
  fieldDefinitions: FieldDescription[];
  /** `true` when the collection has draft/published status. The admin renders a status column. */
  drafts?: boolean;
  /** `true` when the collection records document versions (spec 117): the admin may offer history. */
  versions?: boolean;
  /** `true` when the collection accepts multipart uploads. The admin offers a file input. */
  upload?: boolean;
  /**
   * `true` when the auth adapter owns this collection's lifecycle (spec 128): generic create, edit and delete are
   * refused for everyone, so the admin points at its Users page instead of offering them.
   */
  authManaged?: boolean;
  /** Supported locales when the collection has localized fields. */
  locales?: string[];
  /** Field name whose value the admin should use as a document's display title (spec 052). */
  useAsTitle?: string;
  /** Field names the admin should show as list columns (spec 052). Presentational hint only. */
  defaultColumns?: string[];
}

export interface GlobalDescription {
  slug: string;
  name: string;
  description: string;
  fieldDefinitions: FieldDescription[];
  /** `true` when the global has draft/published status. */
  drafts?: boolean;
  /** Supported locales when the global has localized fields. */
  locales?: string[];
}

/** `durationMinutes` → `Duration minutes`, for fields that declare no explicit label. */
function humaniseFieldName(name: string): string {
  const spaced = name.replace(/([a-z0-9])([A-Z])/g, '$1 $2').replace(/[_-]+/g, ' ');
  return spaced.charAt(0).toUpperCase() + spaced.slice(1).toLowerCase();
}

/** `service_categories` → `Service categories`. Slugs are what the admin shows as a title. */
function humanise(slug: string): string {
  const spaced = slug.replace(/[_-]+/g, ' ').trim();
  return spaced.charAt(0).toUpperCase() + spaced.slice(1);
}

function describeField(name: string, field: AnyField): FieldDescription {
  const base: FieldDescription = {
    name,
    kind: field.kind,
    label: field.options.label ?? humaniseFieldName(name),
    required: field.options.required ?? false,
    ...(field.options.localized === true && { localized: true }),
    ...(field.options.admin?.visibleWhen !== undefined && {
      visibleWhen: field.options.admin.visibleWhen
    })
  };

  switch (field.kind) {
    case 'select':
      return { ...base, options: (field.options as SelectFieldOptions).options };

    case 'date':
      return (field.options as DateFieldOptions).withTime === true
        ? { ...base, withTime: true }
        : base;

    case 'decimal': {
      const { scale, precision, min, max, currency } = field.options as DecimalFieldOptions;
      return {
        ...base,
        decimal: {
          scale,
          ...(precision !== undefined && { precision }),
          ...(min !== undefined && { min }),
          ...(max !== undefined && { max }),
          ...(currency !== undefined && { currency })
        }
      };
    }

    case 'relation': {
      const options = field.options as RelationFieldOptions;
      return { ...base, relation: { collection: options.collection, many: options.many ?? false } };
    }

    case 'upload': {
      const options = field.options as UploadFieldOptions;
      return { ...base, relation: { collection: options.collection, many: false } };
    }

    case 'richtext': {
      const media = (field.options as RichTextFieldOptions).media;
      return media === undefined ? base : { ...base, media: { collection: media.collection } };
    }

    case 'group':
      return { ...base, fields: describeFields((field.options as GroupFieldOptions).fields) };

    case 'array': {
      const options = field.options as ArrayFieldOptions;
      return {
        ...base,
        fields: describeFields(options.fields),
        ...(options.minRows !== undefined && { minRows: options.minRows }),
        ...(options.maxRows !== undefined && { maxRows: options.maxRows }),
        ...(options.admin?.layout === 'compact' && { layout: 'compact' as const })
      };
    }

    case 'blocks': {
      const options = field.options as BlocksFieldOptions;
      return {
        ...base,
        blocks: options.blocks.map((block) => ({
          slug: block.slug,
          label: block.label ?? block.slug,
          fields: describeFields(block.fields)
        })),
        ...(options.minRows !== undefined && { minRows: options.minRows }),
        ...(options.maxRows !== undefined && { maxRows: options.maxRows })
      };
    }

    default:
      return base;
  }
}

/** `access: { read: [], write: [] }` — a system field (e.g. `passwordHash`) no role may read or write. */
function isInternalField(field: AnyField): boolean {
  const access = field.options.access;
  return (
    Array.isArray(access?.read) &&
    access.read.length === 0 &&
    Array.isArray(access.write) &&
    access.write.length === 0
  );
}

/** Internal fields are not part of the client-facing description: no form can edit them, no read can show them. */
export function describeFields(fields: FieldMap): FieldDescription[] {
  return Object.entries(fields)
    .filter(([, field]) => !isInternalField(field))
    .map(([name, field]) => describeField(name, field));
}

export function describeCollection(collection: CollectionDefinition): CollectionDescription {
  const admin = collection.admin;
  return {
    slug: collection.slug,
    name: admin?.label ?? humanise(collection.slug),
    description: admin?.description ?? `Content collection for ${collection.slug}`,
    fieldDefinitions: describeFields(collection.fields),
    ...(collection.drafts === true && { drafts: true }),
    ...(collection.versions !== undefined && collection.versions !== false && { versions: true }),
    ...(collection.upload === true && { upload: true }),
    ...(collection.locales !== undefined &&
      collection.locales.length > 0 && { locales: collection.locales }),
    ...(admin?.useAsTitle !== undefined && { useAsTitle: admin.useAsTitle }),
    ...(admin?.defaultColumns !== undefined &&
      admin.defaultColumns.length > 0 && { defaultColumns: admin.defaultColumns })
  };
}

/**
 * What `GET /api/v1/collections` answers. Pass the runtime too: only its auth adapter knows which collections
 * it manages (`authManaged`), and without it the description cannot say so.
 */
export function describeCollections(
  collections: readonly CollectionDefinition[],
  runtime?: { readonly adapters: { readonly auth: Pick<AuthAdapter, 'managesCollection'> } }
): CollectionDescription[] {
  return collections.map((collection) => ({
    ...describeCollection(collection),
    ...(runtime?.adapters.auth.managesCollection?.(collection.slug) === true && {
      authManaged: true
    })
  }));
}

export function describeGlobal(global: GlobalDefinition): GlobalDescription {
  return {
    slug: global.slug,
    name: humanise(global.slug),
    description: `Singleton configuration for ${global.slug}`,
    fieldDefinitions: describeFields(global.fields),
    ...(global.drafts === true && { drafts: true }),
    ...(global.locales !== undefined && global.locales.length > 0 && { locales: global.locales })
  };
}

export function describeGlobals(globals: readonly GlobalDefinition[]): GlobalDescription[] {
  return globals.map(describeGlobal);
}
