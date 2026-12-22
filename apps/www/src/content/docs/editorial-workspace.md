---
title: Editorial workspace
description: Filters, saved views, bulk publishing, version history, conditional fields and preview in the Forge admin.
group: Client & deploy
order: 2.5
---

The [admin](/docs/admin-ui) gives editors the tools to handle many documents and to recover from mistakes. This page shows
what they get by default and what you turn on.

## Lists

Search, filters, sorting and paging run on the server and are kept in the URL, so a view can be bookmarked, shared or
refreshed. Filters are offered for text, slug, email, number, date, boolean and select fields.

Choose the columns and the default order of a collection:

```ts
import { forgeAdminContentRoutes } from '@forge-cms/admin';

forgeAdminContentRoutes({
  lists: {
    posts: {
      columns: ['title', { field: 'price', label: 'Rate', width: '8rem' }],
      defaultSort: { field: 'price', order: 'asc' }
    }
  }
});
```

Editors can hide columns and save up to 20 views per collection. Both are stored in their browser only: they are not
shared with other people or other devices.

## Bulk publish and unpublish

On a collection with `drafts: true`, people who can write can select up to 50 documents and publish or unpublish them
together. Each document is a separate request, so some can succeed while others fail; the result lists both. A document
that somebody changed after the list loaded is left untouched. There is no bulk delete.

## Version history

A collection with `versions: true` gets a **History** button. Editors compare versions field by field and restore one
after confirming. A restore adds a new version and is refused if somebody saved in the meantime.

The versions routes must be on:

```ts
import { createForgeHandler } from '@forge-cms/runtime/h3';

export default createForgeHandler({
  getRuntime,
  routes: { versions: true }
});
```

## Conditional fields

Show a field only when another one makes it relevant:

```ts
fields: {
  bookingType: defineField.select({ options: ['internal', 'external'] }),
  bookingUrl: defineField.text({
    admin: { visibleWhen: { field: 'bookingType', operator: 'eq', value: 'external' } }
  })
}
```

- Operators: `eq`, `ne`, `in` and `isSet`.
- `field` is a simple field next to this one: in the same collection, group, array row or block.
- This only changes what is shown. A hidden field keeps its value and is still sent and validated, so never use it as a
  permission. For that, see [Access control](/docs/access-control).

## Preview

```ts
forgeAdminContentRoutes({ preview: true });
```

This adds a **Preview** button that shows the unsaved document as the server would return it. Nothing is saved or
published. To use your own layout, register a component for the collection:

```ts
forgeAdminContentRoutes({ preview: { renderers: { posts: PostPreviewComponent } } });
```

The component declares two inputs: `document` (required) and `collection`. It previews the document's data, not the
finished page of your website.

## Two people, one document

A save is refused if somebody else saved first, and what was typed stays in the form. See
[Two people editing one document](/docs/admin-ui#two-people-editing-one-document).
