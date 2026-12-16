# Sign in with a one-time code — Cloudflare Workers + D1

A minimal Worker that adds opt-in login codes (spec 112) next to normal password login. Email + password
keeps working; this only adds the two routes `POST /api/auth/login-code/request` and `/verify`.

- `src/worker.ts` — the runtime on D1, `DatabaseAuthThrottle` in the same database, the three auth routes.
- `src/email.ts` — `FakeEmailSender` (tests, local development) and `ResendEmailSender` (a real provider over
  `fetch`; any provider fits the same `EmailSender` interface).

```bash
# local, with the in-memory fake sender (a test reads fake.lastCode(email))
wrangler dev
# production
wrangler secret put AUTH_SECRET && wrangler secret put RESEND_API_KEY
```

Notes: the fake sender must never run in production (the code would be readable); `AUTH_SECRET` is also what
keys the code hash, so rotating it invalidates pending codes along with every session. See the
[auth guide](../../../apps/www/src/content/docs/browser-auth.md#sign-in-with-a-one-time-code-opt-in).
