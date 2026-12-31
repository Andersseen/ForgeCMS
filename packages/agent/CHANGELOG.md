# @forge-cms/agent

## 1.14.1

## 1.14.0

## 1.13.1

## 1.13.0

### Patch Changes

- b0ae230: `@forge-cms/admin/styles.css`: a compiled stylesheet, so the admin looks right without Tailwind in your app.

  ```css
  @import '@forge-cms/admin/styles.css';
  ```

  Before this, an admin installed by following the guides was plain HTML: nothing said that the templates need Tailwind. The rules only match inside the admin (each component now carries the class `forge-admin`), so your own pages keep their styles. Apps that already compile the admin's classes with their own Tailwind need no change.

- ea558e3: The quickstarts bundled with the agent kit work with what `npm create analog@latest` and `npm install typescript` give you today.
  - The Angular/Analog quickstart targets Analog 3, Angular 22 and Vite 8: the three Vite plugins, `h3@^1.15`, no `zone.js`, and one API route with `createForgeHandler`. The previous version built no server on Analog 3. The first administrator is created at `POST /api/auth/bootstrap`.
  - The server quickstart compiles with TypeScript 6 and 7 (`"rootDir": "src"`).
  - There is one recommended entry, the Angular/Analog quickstart.

## 1.12.0

### Minor Changes

- 0792f21: Advanced content modeling and localization (spec 121). No migration; stored values and the REST envelope are unchanged.
  - `blocks` fields declared with literal slugs are typed as a union discriminated by `blockType`, in core and in the Angular client. A stored row whose block no longer exists is an `UnknownBlock`, left in the `default` branch. New: `BlockRow`, `BlockInput`, `isBlock`.
  - Top-level `richtext`, and `text`/`textarea` inside a `group`, can be `localized`. A write that names a `locale` keeps the other locales and the omitted fields of such a group; `null` removes that translation. Localized fields inside `array`/`blocks` are still refused at startup.
  - New `defineField.decimal({ scale })`: exact amounts as strings, never rounded, stored as text. Queries accept `eq`, `ne` and `in`; ordering, `contains` and `sort` are a `400`.
  - Admin, in English and Spanish: an exact decimal input, language buttons for localized rich text and group text, and one line per language in previews and version comparison. A value saved before its field was localized is shown as the first language and kept.
  - Fixed: in the admin, a `select` inside a block or array row showed the placeholder instead of its stored option, and the analytics range select showed `24h` while listing 7 days.
  - `documentResource` takes a `locale`.
  - `runStructuredContentContractTests` for custom adapters.
  - The Angular client accepts `locale` in `getGlobal`, `updateGlobal` and `previewDocument`.

  **Check when upgrading:** typed block inputs now require the block's required fields and a declared slug (declare blocks with `defineBlock`, or `as const`), and a row must be narrowed before its fields are read. In the client types a nested field with an `access.read` rule is optional. `defineCollection`/`defineGlobal` refuse two blocks with one slug in a field, and a block field named `blockType`.

## 1.11.1

## 1.11.0

## 1.10.0

## 1.9.0

## 1.8.0

## 1.7.0

## 1.6.0

## 1.5.0

## 1.4.0

## 1.3.0

### Patch Changes

- bbb54ed: The Agent Kit's MCP server now validates tool input with zod 4.6.7 (was 3.25.76), which carries the fix for
  GHSA-mrhx-c7xc-m3w5 (memory exhaustion while validating oversized constrained collections). zod is an internal
  dependency: no exported type or tool schema changes.

## 1.2.0

## 1.1.0

## 1.0.0

### Minor Changes

- 2e004ee: `forge-cms-agent init|sync|check` (spec 096): one command connects a coding agent - it merges the MCP entry into `.mcp.json`, copies the eight skills to `.claude/skills/` (`--target agents` for `.agents/skills/`) and
  prints the Codex snippet, replacing the manual copy steps. Idempotent, `--dry-run`, package manager picked from the lockfile, writes only inside the project (never through a symlink), never overwrites a differing entry
  or a skill folder it did not create without `--force`; `check` writes nothing and exits 1 when anything is missing or stale. New programmatic exports `installAgentKit` and `checkAgentKit`. Still experimental and
  outside the stable 1.x compatibility promise.
- 43b2d19: New **experimental** package `@forge-cms/agent` (spec 093): development-time tooling for AI coding agents. A read-only local MCP server (`pnpm exec forge-cms-mcp`) that detects how a project uses ForgeCMS, runs a few
  Forge-specific checks, searches the version-matched documentation bundled in the package, reports support facts and reads a running app's anonymous public metadata, plus an official skill pack (setup, content modelling,
  admin, localization, auth and access, Cloudflare, Analytics, migrations and recovery). It is outside the stable 1.x compatibility promise, is never a runtime dependency, and collects no telemetry. The stable packages are
  unchanged. Cloudflare Analytics stays experimental; its onboarding recipe is now documented and verified.

## 1.0.0-rc.2

### Minor Changes

- e2d2fd8: `forge-cms-agent init|sync|check` (spec 096): one command connects a coding agent - it merges the MCP entry into `.mcp.json`, copies the eight skills to `.claude/skills/` (`--target agents` for `.agents/skills/`) and
  prints the Codex snippet, replacing the manual copy steps. Idempotent, `--dry-run`, package manager picked from the lockfile, writes only inside the project (never through a symlink), never overwrites a differing entry
  or a skill folder it did not create without `--force`; `check` writes nothing and exits 1 when anything is missing or stale. New programmatic exports `installAgentKit` and `checkAgentKit`. Still experimental and
  outside the stable 1.x compatibility promise.

## 1.0.0-rc.1

### Minor Changes

- 43b2d19: New **experimental** package `@forge-cms/agent` (spec 093): development-time tooling for AI coding agents. A read-only local MCP server (`pnpm exec forge-cms-mcp`) that detects how a project uses ForgeCMS, runs a few
  Forge-specific checks, searches the version-matched documentation bundled in the package, reports support facts and reads a running app's anonymous public metadata, plus an official skill pack (setup, content modelling,
  admin, localization, auth and access, Cloudflare, Analytics, migrations and recovery). It is outside the stable 1.x compatibility promise, is never a runtime dependency, and collects no telemetry. The stable packages are
  unchanged. Cloudflare Analytics stays experimental; its onboarding recipe is now documented and verified.
