---
title: Fields
description: All 16 field kinds, their options, and how composite fields nest.
group: Content modelling
order: 2
---

Fields are created with `defineField.<kind>(options)`. Every kind accepts these base options:

| Option         | Type          | Meaning                                                                                                                      |
| -------------- | ------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| `label`        | `string`      | Admin UI label. Defaults to a humanised field name                                                                           |
| `required`     | `boolean`     | Enforced on every write by `validateCollection`                                                                              |
| `defaultValue` | `unknown`     | Applied on **create** when the incoming value is `undefined`                                                                 |
| `unique`       | `boolean`     | Single-field unique index. For a constraint spanning multiple fields, see [Collections § Indexes](/docs/collections#indexes) |
| `index`        | `boolean`     | Creates an index on the column                                                                                               |
| `access`       | `FieldAccess` | Per-field read/write rules — see [Access control](/docs/access-control)                                                      |
| `hooks`        | `FieldHooks`  | `beforeValidate` / `beforeChange` / `afterRead` — see [Hooks](/docs/hooks)                                                   |

## Scalar kinds

### `text`

```ts
defineField.text({ required: true, minLength: 3, maxLength: 120 });
```

### `textarea`

Same options as `text`; the admin renders a multi-line input.

### `number`

```ts
defineField.number({ min: 0, max: 5 });
```

### `decimal`

Since 1.12. An exact amount, such as a price:

```ts
defineField.decimal({ scale: 2, min: '0', max: '9999.99', currency: 'EUR' });
```

The value is a **string** (`'19.90'`), in the database, on Local API reads and in HTTP responses. A JavaScript number is
refused, because `0.1 + 0.2` has already lost the amount.

- `scale` is the number of decimals stored. `'19.9'` is saved as `'19.90'`; `'19.999'` is refused, never rounded.
- `precision` limits the digits in total. The default and maximum is 38.
- `currency` is a label for the admin. Forge does no conversion, arithmetic or formatting.
- Write digits and one point: no spaces, commas, `+` or exponent.
- You can filter with an exact value, `ne`, `in` and `null`, written with every decimal (`'19.90'`). `gt`, `lt`, `contains`
  and sorting answer `400`: amounts are stored as text, and text order is not numeric order.

A text field that already holds prices keeps working. Changing a field's kind, or its `scale`, needs a
[reviewed migration](/docs/schema-upgrades).

### `boolean`

```ts
defineField.boolean({ defaultValue: false });
```

### `date`

```ts
defineField.date({ withTime: true });
```

A date is an ISO-8601 string in `toISOString()` form everywhere: in the database, on Local API reads
and in HTTP responses (`"2026-01-15T10:30:00.000Z"`). Writes accept a `Date` or any string `Date` can
parse (a numeric timestamp too, though the typed input only advertises `Date | string`); Forge stores
the canonical string, so every adapter returns the same value. Parse it with `new Date(value)` when you
need a `Date`.

### `email`

`text` plus format validation.

### `select`

```ts
defineField.select({ options: ['draft', 'review', 'published'], defaultValue: 'draft' });
```

Values outside `options` fail validation. The admin renders a native select.

### `slug`

```ts
defineField.slug({ autoGenerate: true, sourceField: 'title' });
```

- A slug you supply is **normalised** (`"Láser & Piel"` → `laser-piel`) rather than rejected.
- With `autoGenerate: true` and no value, it is derived from `sourceField` — or from `title`/`name`
  if you do not name one.
- On update, an existing non-empty slug is **kept**: renaming a title does not silently break a URL.
  Clear the field explicitly to regenerate it.
- The same `slugify()` is exported from `@forge-cms/core`, so client-side previews match the server.

### `json`

An escape hatch: any JSON-serialisable value, stored in a `TEXT` column, validated only as
"serialisable". Prefer `group`/`array` when the shape is known — you get validation and a real
admin form.

### `richtext`

```ts
defineField.richtext();
```

The value is `RichTextContent` — an array of nodes, each with a `type`, optional `text`, optional
`children`, and open-ended extra keys for marks and node data. The format is deliberately close to
what Slate/Lexical-style editors produce.

```ts
const body: RichTextContent = [
  {
    type: 'paragraph',
    children: [
      { type: 'text', text: 'Hello ' },
      { type: 'text', text: 'world', bold: true }
    ]
  }
];
```

The admin edits it with a real editor, and `<forge-rich-text>` renders it in Angular. Add
`media: { collection: 'media' }` to allow images. Since 1.12 it can be
[localized](/docs/collections#localization). See [Rich text](/docs/rich-text).

### `relation`

```ts
defineField.relation({ collection: 'categories' }); // one id
defineField.relation({ collection: 'tags', many: true }); // an array of ids
```

Stored as ids. Ask for `depth: 1` on a read and they are replaced with the referenced documents,
using **one batched query per relation field** — not one per document. Written ids must exist, and
`onDelete` (`restrict` by default, `cascade`, `set-null`) is enforced atomically — see
[Relation integrity](/docs/collections). Only top-level, non-localized relations are supported; one
inside a `group`/`array`/`blocks` is refused at startup.

### `upload`

```ts
defineField.upload({ collection: 'media' });
```

Structurally a single `relation` pointing at an upload-enabled collection, but it tells the admin to
render a media picker and the client to expect file metadata. See [Uploads](/docs/uploads). Like a
relation it must name an existing document, and it always **restricts**: a media document cannot be
deleted while an `upload` field still points at it.

## Composite kinds

Composite values are stored as JSON in a single `TEXT` column and validated recursively. They cannot
be queried into — filtering happens on scalar columns only.

### `group`

A fixed set of nested fields, stored as one object:

```ts
address: defineField.group({
  fields: {
    street: defineField.text({ required: true }),
    city: defineField.text(),
    postcode: defineField.text()
  }
});
// → { street: string; city: string; postcode: string }
```

### `array`

A repeatable list of rows that all share one shape:

```ts
faqs: defineField.array({
  minRows: 1,
  maxRows: 10,
  fields: {
    question: defineField.text({ required: true }),
    answer: defineField.textarea({ required: true })
  }
});
// → { question: string; answer: string }[]
```

### `blocks`

The page-builder primitive: a repeatable list where each row picks one of several shapes,
discriminated by `blockType`.

```ts
import { defineBlock, defineField } from '@forge-cms/core';

const hero = defineBlock({
  slug: 'hero',
  label: 'Hero',
  fields: {
    headline: defineField.text({ required: true }),
    align: defineField.select({ options: ['left', 'center'] })
  }
});

const richText = defineBlock({
  slug: 'richText',
  fields: { body: defineField.richtext() }
});

const pages = defineCollection({
  slug: 'pages',
  fields: {
    title: defineField.text({ required: true }),
    layout: defineField.blocks({ blocks: [hero, richText], minRows: 1 })
  }
});
```

Since 1.12, blocks declared with literal slugs are typed as a union, so comparing `blockType` gives you that block's fields:

```ts
for (const block of page.layout) {
  switch (block.blockType) {
    case 'hero':
      block.headline; // string
      break;
    case 'richText':
      block.body; // RichTextContent | null | undefined
      break;
    default:
      // A stored row whose block you have since removed or renamed (`UnknownBlock`).
      break;
  }
}
```

The `default` case is real: a read returns stored rows without validating them, so a block you removed from the schema can
still arrive. Writing one back is refused.

- Declare blocks with `defineBlock`. If even one slug is only known as `string`, the rows stay `BlockValue`
  (`Record<string, unknown> & { blockType: string }`).
- `BlockRow<typeof hero>` is one row's type. For JSON from somewhere else, `isBlock(hero, row)` checks the values too.
- When you build a row in a separate variable, add `as const` to its `blockType`, or use `satisfies BlockInput<typeof hero>`.
- Two blocks cannot share a slug in one field, and a block cannot have a field named `blockType`.

A `relation` or `upload` inside a block is refused at startup. Keep references in top-level fields.

Nesting is arbitrary — a `group` inside an `array` inside a `blocks` row validates, and the admin's
`ForgeFieldControlComponent` recurses into itself to render it.

## Showing a field conditionally

Any field accepts `admin.visibleWhen`, which shows it in the admin only when a sibling field matches. It changes the form,
not permissions or validation. See [Conditional fields](/docs/editorial-workspace#conditional-fields).

## Validation

Every write runs `validateCollection`, which returns errors shaped like:

```ts
{ field: 'title', message: 'title is required', code: 'required' }
```

Codes are `required` or `type_<kind>` (`type_text`, `type_number`, `type_relation`, …). Over HTTP
they arrive as `400 { error, details: ValidationError[] }`; through the Local API they are thrown as
`ValidationFailedError` carrying the same `details`.

Partial updates validate what you send: a required field already present on the stored record does
not have to be repeated in a `PUT` body.
