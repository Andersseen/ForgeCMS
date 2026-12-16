---
'@forge-cms/core': minor
'@forge-cms/auth': minor
'@forge-cms/runtime': minor
'@forge-cms/angular': minor
'@forge-cms/admin': minor
---

Opt-in sign in with a one-time code sent by email (spec 112). Nothing changes unless a host enables it.

**core.** The `EmailSender`, `EmailMessage`, `LoginCodeEmailInput` and `LoginCodeEmailTemplate` types and `defaultLoginCodeEmail`. Forge depends on no email provider; the host passes the transport.

**auth.** `UsersCollectionAuthAdapter({ loginCode: { enabled, emailSender, ttlSeconds, maxAttempts, resendCooldownSeconds, template, siteName } })` adds `requestLoginCode` and `verifyLoginCode`. Six-digit CSPRNG codes, stored only as an HMAC keyed from `AUTH_SECRET` and bound to the user (new `_forge_login_codes`, created by `syncSchema()` only when enabled), single use, expiring, burned after `maxAttempts`, replaced by a new request. Only existing users receive codes; the request answers identically for any address. The session is the same one `login` issues. `AuthFailureReason` gains `'invalid-code'`; `AuthAdapter` gains the optional `loginCodeEnabled`, `requestLoginCode`, `verifyLoginCode`.

**runtime.** `handleLoginCodeRequest` and `handleLoginCodeVerify` (404 unless enabled). `AuthAttempt.action` widens to include `'login-code-request'` and `'login-code-verify'`; `DatabaseAuthThrottle` gains the `loginCodeRequestClient`, `loginCodeRequestAccount` and `loginCodeVerifyClient` budgets; `rateLimitBindingAuthThrottle` covers the new actions. A custom throttle that switches exhaustively on `action` needs a case for them only if the host enables login codes.

**angular.** `CmsApiService.requestLoginCode` / `verifyLoginCode`, `ForgeAuthSession.requestLoginCode` / `verifyLoginCode`.

**admin.** The sign-in page offers "Sign in with a code" when `forgeAdminAuthRoutes({ loginCode: true })` (or the `loginCode` input) is set, with a resend cooldown and "Use password instead". English and Spanish sign-in messages (`locale: 'es'`). The page is unchanged when the option is off.
