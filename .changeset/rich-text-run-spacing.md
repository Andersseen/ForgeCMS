---
'@forge-cms/angular': patch
---

`<forge-rich-text>` no longer adds a space around each run of text, so punctuation next to bold, code or a link stays attached (`signal(),` instead of `signal() ,`).
