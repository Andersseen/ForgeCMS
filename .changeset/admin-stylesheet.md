---
'@forge-cms/admin': minor
'@forge-cms/angular': patch
'@forge-cms/agent': patch
---

`@forge-cms/admin/styles.css`: a compiled stylesheet, so the admin looks right without Tailwind in your app.

```css
@import '@forge-cms/admin/styles.css';
```

Before this, an admin installed by following the guides was plain HTML: nothing said that the templates need Tailwind. The rules only match inside the admin (each component now carries the class `forge-admin`), so your own pages keep their styles. Apps that already compile the admin's classes with their own Tailwind need no change.
