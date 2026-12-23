---
title: Access control
description: Collection rules, row-level query constraints, field-level rules, and roles.
group: Content modelling
order: 3
---

Access rules answer "may this user do this?" — and, when the answer is "only to some documents",
**which ones**.

## The two forms of a rule

```ts
const posts = defineCollection({
  slug: 'posts',
  access: {
    read: () => true, // anyone
    create: ['admin', 'editor'], // role list — sugar for "user's role is in this list"
    update: ({ user }) => (user ? { author: user.id } : false), // a query constraint
    delete: ['admin']
  },
  fields: {
    /* … */
  }
});
```

A rule is either a **list of role names** or a **function** returning:

| Return value | Meaning                                            |
| ------------ | -------------------------------------------------- |
| `true`       | Allowed, unrestricted                              |
| `false`      | Denied                                             |
| an object    | Allowed **only for documents matching this query** |

The function receives `{ user, operation, collection, id?, data?, doc? }` and may be async.

## Row-level rules are the point

Returning a query is what makes "authors edit only their own posts" and per-tenant isolation
expressible without writing the same `if` in every route:

```ts
access: {
  read: ({ user }) => (user?.role === 'admin' ? true : { tenantId: user?.tenantId ?? '' }),
  update: ({ user }) => (user ? { author: user.id } : false)
}
```

What the runtime does with that constraint:

- **on reads** it is AND-merged into the query — including the `totalDocs` count, so pagination
  never advertises documents you cannot see;
- **on create** it is checked against the document that is about to be stored, after defaults and hooks
  have run. If it does not match, nothing is written and the caller gets `403`. So
  `create: ({ user }) => (user ? { tenantId: user.tenantId } : false)` accepts only documents of the
  caller's own tenant, whoever sets the field. A query over `id`, `created_at` or `updated_at`, or over a
  field the collection does not have, can never be checked on create and is refused too;
- **on update and delete** it is checked against the stored document, and checked again inside the
  write itself. If another request moves the document out of your scope in between, the write is
  refused with `409` and nothing changes. This applies to globals' `update` rule too;
- **what a write returns** follows your _read_ rule. A create, update or delete whose result you may
  not read (the read rule denies it, its query does not match, or it is a draft you cannot see)
  returns only `{ id }`, so being allowed to write is never permission to read back;
- **a single read that the constraint excludes returns `404`, not `403`** — a 403 would confirm the
  document exists, which leaks ids.

An update rule decides **which** documents may be changed, not what they may become: an author who may
update their own post could still set `author` to someone else. Protect the field that decides ownership:

```ts
tenantId: defineField.text({
  access: { write: ({ operation }) => operation === 'create' }
});
```

## Field-level rules

Any field can carry its own `access`:

```ts
fields: {
  email: defineField.email({
    access: {
      read: ['admin'],           // filtered out of the response for everyone else
      write: ['admin']           // 403 if a non-admin tries to set it
    }
  }),
  internalNotes: defineField.textarea({
    access: { read: ({ user }) => user?.role !== 'viewer' }
  });
}
```

- `read` — the field is stripped from documents before they reach the caller.
- `write` — attempting to set it without permission fails the whole write with `403`.

The rules work at every depth: on fields inside `group`, `array` and `blocks`, on globals, in populated
relations and in version history.

- **A rule only narrows.** A nested field is visible (or writable) when it **and** everything around it
  is. `read: () => true` inside a group that is closed to the caller opens nothing.
- **Leaving a protected value out keeps it.** Saving a group, a row or a block without the value you were
  not shown stores your change and keeps the hidden value. Sending any value for a field you cannot read
  is a `403`, even the right one, so the answer never confirms a guess. Sending back an unchanged value you
  can read but not write is accepted.
- **Rows are matched by what you can see.** You can edit a row, reorder rows, add and remove them.
  When a change makes it impossible to tell which row a hidden value belongs to (for example rewriting
  one row and removing another in the same save), the write is a `403` instead of a guess.
- A function rule on a nested field gets the whole document in `doc`/`data` and the path in
  `fieldName` (`seo.secret`, `rows.cost`, `layout.hero.token`: the block type, no row index).
- Filtering or sorting by a field you cannot read, or by a group/array/blocks field that hides something
  from you, is refused.

Undefined means "no restriction beyond the collection rule".

## Version history

Reading a document is not permission to read everything it ever said. With `overrideAccess: false`, and
always over HTTP, a version is visible only if:

1. you can read the current document (otherwise `404`);
2. your read rule's query also matches **that version**, so a document handed to another tenant does not
   take its earlier content along;
3. on a `drafts: true` collection, the version was published, **or** you may update the document. Draft
   versions are editorial material.

Field rules apply to each version, and content of fields the schema no longer declares is left out. Hidden
versions are missing from the list and answer `404` by id; their numbers leave a gap, so a reader can tell
that other versions exist. Restoring needs update access to the document and a version you may read.

When the collection has no `access.update` rule, "may update" means the write roles of the HTTP routes
(`writeRoles`, default `admin` and `editor`).

## Roles

`@forge-cms/auth` ships three roles and helpers around them:

| Role     | Content                | Users        |
| -------- | ---------------------- | ------------ |
| `admin`  | full read/write        | manage users |
| `editor` | create / edit / delete | no           |
| `viewer` | read only              | no           |

```ts
import { isAdmin, canWriteContent, canManageUsers, userRole } from '@forge-cms/auth';
```

The same helpers are re-exported from `@forge-cms/angular` so the UI can hide what the backend would
refuse anyway.

## Two gates, not one

There are two independent checks on an HTTP write, and it is worth knowing which one rejected you:

1. **The route's `allowedRoles`** — a coarse gate configured where you mount the handler:

   ```ts
   return handleCreate(context, { runtime, allowedRoles: ['admin', 'editor'] });
   ```

2. **The collection's `access` rule** — the fine-grained one, evaluated inside the operation.

If a collection defines `access.create`, it overrides the route's static role check for that
operation; otherwise the route gate stands on its own.

## `overrideAccess`

Every Local API call takes `overrideAccess`:

```ts
// Trusted server code — access checks skipped (the default)
await runtime.create({ collection: 'posts', data });

// Acting on a request's behalf — checks enforced
await runtime.create({ collection: 'posts', data, user, overrideAccess: false });
```

The HTTP layer always passes `overrideAccess: false` plus the resolved user. **If you build a public
endpoint on the Local API, you must pass it yourself** — this is the single easiest way to
accidentally expose everything:

```ts
// A public site endpoint: run as a real anonymous visitor
const asVisitor = { overrideAccess: false, user: null } as const;
const { docs } = await runtime.find({ collection: 'services', ...asVisitor });
```

Hooks can see it too (`args.overrideAccess`), which is how a hook that hardens public writes ("force
`status` to `pending`") avoids also rewriting what your own seed script deliberately wrote.

## Status codes

| Situation                              | HTTP  |
| -------------------------------------- | ----- |
| Access denied, no authenticated user   | `401` |
| Access denied, authenticated           | `403` |
| Field-level write violation            | `403` |
| Document excluded by a read constraint | `404` |
