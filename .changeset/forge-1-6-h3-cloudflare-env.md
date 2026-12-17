---
'@forge-cms/runtime': minor
---

`@forge-cms/runtime/h3` exports `resolveCloudflareEnv(event)` (spec 114). On Cloudflare an _internal_ Analog page-server load (`price.server.ts` `load({ event })`, run during SSR) executes on a context with no `cloudflare` key — verified on a brand-new workerd isolate with Analog 3.2, Nitro 2, H3 1.15 and local D1 — so `event.context.cloudflare?.env` is empty there even though API routes have it. The helper returns `event.context.cloudflare.env` when present and otherwise the bindings Nitro's `cloudflare-module` entry leaves on `globalThis.__env__`, accepted only when it is a non-null object. It never reads `process.env`, and returns `undefined` on Node. `createForgeHandler`'s default is unchanged.

`handleBootstrapAdmin` / `createForgeRouter` `routes.bootstrap.secret` may now be `(env) => string | undefined`: the function receives the request's platform `env` (a Cloudflare binding such as `env.SETUP_TOKEN`), which its documentation already promised but could not do. A zero-argument function or a string keeps working; a missing or too-short secret is still a configuration error, never an open endpoint.
