---
'@forge-cms/agent': patch
---

The quickstarts bundled with the agent kit work with what `npm create analog@latest` and `npm install typescript` give you today.

- The Angular/Analog quickstart targets Analog 3, Angular 22 and Vite 8: the three Vite plugins, `h3@^1.15`, no `zone.js`, and one API route with `createForgeHandler`. The previous version built no server on Analog 3. The first administrator is created at `POST /api/auth/bootstrap`.
- The server quickstart compiles with TypeScript 6 and 7 (`"rootDir": "src"`).
- There is one recommended entry, the Angular/Analog quickstart.
