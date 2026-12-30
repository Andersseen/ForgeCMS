---
'@forge-cms/runtime': patch
'@forge-cms/angular': patch
'@forge-cms/admin': patch
---

Fixes for things an editor could do that lost work or could only fail.

- **A `locale` the collection or global does not declare is now a `400`** that lists the valid ones, when reading and writing, in the Local API and over HTTP. Before, a typo stored a translation nothing ever showed. It must match exactly, so `es-MX` no longer reads as `es`: map the visitor's language to one of your `locales` first. Translations already stored under another code are kept; the Collections guide shows how to find them.
- **Creating in an `upload: true` collection over HTTP needs the file.** A JSON `POST` is a `400`; `runtime.create` in server code still accepts one. **New** in the admin asks for the file and no longer offers its URL, type or size as text boxes. A multipart create also accepts numbers, booleans, lists and per-language texts, sent as JSON.
- **The generic list of a collection managed by the auth adapter is read-only** and links to the Users page. Its refusal no longer reads "You don't have permission". Hosts with their own `collections` route pass the runtime: `describeCollections(runtime.getCollections(), runtime)`.
- **The alternative text of an image is asked for**, in the picker and in the media library, instead of being filled with the file name.
- **The title of a row opens its document.**
