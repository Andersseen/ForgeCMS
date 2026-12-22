# Security policy

## Supported versions

ForgeCMS is published as twelve `@forge-cms/*` packages that always share one version. Security fixes are made against, and released on, the **latest `1.x`**
(currently `1.11.x`); see [docs/SUPPORT.md](docs/SUPPORT.md) for the semver and deprecation rules. Older lines are not patched — upgrade to the latest release.
`0.x` and release candidates are unsupported.

## Reporting a vulnerability

**Please do not publish exploit details in a public issue, pull request or discussion.**

Report privately through GitHub's _private vulnerability reporting_:

1. Go to the [Security tab of Andersseen/ForgeCMS](https://github.com/Andersseen/ForgeCMS/security) and choose **Report a vulnerability**
   (direct link: <https://github.com/Andersseen/ForgeCMS/security/advisories/new>).
2. Describe the affected package(s) and version, the impact, and steps to reproduce. The report is visible only to you and the maintainer.

No security email address is published; use the GitHub flow above.

### What to expect

ForgeCMS is maintained by an individual maintainer. There is **no response-time commitment or SLA**. A report is acknowledged and assessed on a best-effort basis,
a confirmed vulnerability is fixed in a patch release of the affected packages, and the fix is described in the package changelogs once it is released. Please
allow time for a fix before any public disclosure.

## Not a security report

Ordinary bugs, questions and feature requests belong in [GitHub issues](https://github.com/Andersseen/ForgeCMS/issues). If you are unsure whether something is security
relevant, use the private reporting path above rather than a public issue.

## Security properties worth knowing

The auth, access-control, CSRF, upload-ownership and secret-handling guarantees are documented in the
[browser auth](apps/www/src/content/docs/browser-auth.md), [machine auth](apps/www/src/content/docs/machine-auth.md),
[access control](apps/www/src/content/docs/access-control.md) and [uploads](apps/www/src/content/docs/uploads.md) guides, and the evidence for them is in the
[release dossier](docs/1.0-RELEASE-DOSSIER.md#g-security). Known design bounds (for example stateless-token logout and the password-hash cost) are listed there
and in [docs/LIMITATIONS.md](docs/LIMITATIONS.md); they are documented limits, not undisclosed issues.

Three responsibilities stay with the host application:

- **Rules apply only where they are asked for.** The HTTP handlers always enforce access; the Local API does so when you pass `overrideAccess: false`. Direct adapter calls never do.
- **Tenant isolation is what your rules say.** ForgeCMS evaluates the queries your `access` functions return (on reads, versions, creates, updates and deletes); it has no built-in notion
  of a tenant. Protect the tenant field itself against updates, as [access control](apps/www/src/content/docs/access-control.md) shows.
- **The first administrator.** Until one exists, whoever creates the first user becomes administrator. Use `handleBootstrapAdmin` with an installation secret on anything reachable from
  the internet, and keep public signup off (or `requireInitialized: true`) until then.

Upload defaults deserve a deliberate choice: Forge sets no size cap unless the host does. See [uploads](apps/www/src/content/docs/uploads.md#limits-and-delivery).
