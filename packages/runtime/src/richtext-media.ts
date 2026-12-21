import type {
  AnyField,
  ArrayFieldOptions,
  BlocksFieldOptions,
  CollectionDefinition,
  FieldMap,
  GlobalDefinition,
  GroupFieldOptions,
  RichTextFieldOptions
} from '@forge-cms/core';

function* richTextFields(fields: FieldMap, prefix = ''): Generator<[string, AnyField]> {
  for (const [name, field] of Object.entries(fields)) {
    const path = prefix === '' ? name : `${prefix}.${name}`;
    switch (field.kind) {
      case 'richtext':
        yield [path, field];
        break;
      case 'group':
        yield* richTextFields((field.options as GroupFieldOptions).fields, path);
        break;
      case 'array':
        yield* richTextFields((field.options as ArrayFieldOptions).fields, path);
        break;
      case 'blocks':
        for (const block of (field.options as BlocksFieldOptions).blocks) {
          yield* richTextFields(block.fields, `${path}.${block.slug}`);
        }
        break;
      default:
        break;
    }
  }
}

/**
 * `richtext({ media: { collection } })` (spec 119) must name an upload-enabled collection: the editor lists
 * and uploads images through it. Refused at startup rather than surfacing as a broken image picker.
 */
export function validateRichTextMediaSchema(
  collections: readonly CollectionDefinition[],
  globals: readonly GlobalDefinition[] = []
): string[] {
  const uploads = new Set(collections.filter((c) => c.upload === true).map((c) => c.slug));
  const registered = new Set(collections.map((c) => c.slug));
  const owners = [
    ...collections.map((c) => ({ label: `Collection '${c.slug}'`, fields: c.fields })),
    ...globals.map((g) => ({ label: `Global '${g.slug}'`, fields: g.fields }))
  ];
  const errors: string[] = [];
  for (const owner of owners) {
    for (const [path, field] of richTextFields(owner.fields)) {
      const media = (field.options as RichTextFieldOptions).media;
      if (media === undefined) continue;
      const slug = (media as { collection?: unknown }).collection;
      if (typeof slug !== 'string' || slug === '') {
        errors.push(`${owner.label}: field '${path}' has media without a collection slug.`);
      } else if (!registered.has(slug)) {
        errors.push(
          `${owner.label}: field '${path}' media collection '${slug}' is not registered.`
        );
      } else if (!uploads.has(slug)) {
        errors.push(
          `${owner.label}: field '${path}' media collection '${slug}' is not upload-enabled (upload: true).`
        );
      }
    }
  }
  return errors;
}
