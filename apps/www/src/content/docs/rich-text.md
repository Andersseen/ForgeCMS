---
title: Rich text
description: Edit formatted text with links and images, and render it safely in Angular.
group: Content modelling
order: 2.5
---

Since 1.11 a `richtext` field opens a real editor in the admin, and `@forge-cms/angular` renders the result. The value is
still the same open JSON tree, so existing content keeps working without a migration.

## Declare the field

```ts
import { defineCollection, defineField } from '@forge-cms/core';

export const media = defineCollection({
  slug: 'media',
  upload: true,
  fields: { filename: defineField.text(), contentType: defineField.text() }
});

export const posts = defineCollection({
  slug: 'posts',
  fields: {
    title: defineField.text({ required: true }),
    body: defineField.richtext({ media: { collection: 'media' } })
  }
});
```

`media.collection` names the upload collection that images come from. The runtime refuses to start if it is not an upload
collection. Without `media`, the editor works but has no image tool.

## What editors can do

| Tool         | Details                                                                                    |
| ------------ | ------------------------------------------------------------------------------------------ |
| Blocks       | Paragraphs, headings 2–4, quotes, bulleted and numbered lists                              |
| Marks        | Bold, italic, underline, inline code                                                       |
| Links        | `http`, `https`, `mailto`, `tel` and relative addresses; anything else is refused          |
| Images       | Pick one from the media collection or upload a new one, with alt text or marked decorative |
| Paste        | Formatting is reduced to what the editor supports; scripts and styles are dropped          |
| Edit as JSON | Always available for content the editor cannot represent                                   |

A block the editor does not know is shown as protected and written back unchanged.

### Keyboard

| Keys                               | Action                                              |
| ---------------------------------- | --------------------------------------------------- |
| `Ctrl/Cmd` + `B`, `I`, `U`, `E`    | Bold, italic, underline, code                       |
| `Ctrl/Cmd` + `K`                   | Link                                                |
| `Ctrl/Cmd` + `Z`, with `Shift` too | Undo, redo                                          |
| `Tab`, `Shift` + `Tab`             | Indent and outdent in a list; elsewhere, move focus |
| `Alt` + `F10`                      | Go to the toolbar                                   |

## Render it in Angular

```ts
import { Component, input } from '@angular/core';
import { ForgeRichTextComponent, type ForgeRichTextImageResolver } from '@forge-cms/angular';

@Component({
  selector: 'app-post-body',
  imports: [ForgeRichTextComponent],
  template: `<forge-rich-text [content]="body()" [resolveImage]="resolveImage" />`
})
export class PostBodyComponent {
  readonly body = input.required<unknown>();
  readonly images = input<Record<string, string>>({});

  protected readonly resolveImage: ForgeRichTextImageResolver = ({ id }) => {
    const src = this.images()[id];
    return src ? { src } : null;
  };
}
```

- Text is always escaped and `innerHTML` is never used. It also works with server rendering.
- An image is stored as a collection and an id, never as a URL. `resolveImage` turns that reference into an address you
  trust; return `null` when the image is not available.
- A link that the policy refuses, such as `javascript:`, is shown as plain text.
- For your own node types, pass a component as `nodeRenderer`. It receives the stored node in an input named `node`.

Outside Angular, `toRichTextRenderModel` and `richTextPlainText` from `@forge-cms/core` give you the same safe model
without a framework.

## Limits

- No tables, colours, alignment, embeds or code blocks.
- No image captions, crops or variants. The library panel shows the first 24 images and has no search.
- Deleting an uploaded image does not update the text that uses it; the image is then shown as unavailable.
- A top-level `richtext` field can be [localized](/docs/collections#localization) since 1.12; one inside a group, array or
  block cannot. Its content cannot be queried.
