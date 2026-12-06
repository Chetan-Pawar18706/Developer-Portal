# Security Review

Date: 6 December 2026
Scope: complete repository (`backend`, `frontend`, deployment files).

## Executive summary

The platform's authorization model, project isolation, NoSQL-injection defences and
rich-text sanitisation were already structurally sound. Earlier review passes tightened
stale JWT privileges, missing endpoint rate limits, unsafe attachment URL schemes,
internal metadata exposure, socket room staleness, verbose errors, unsafe password-reset
output, and per-user draft isolation.

The production-hardening pass added startup rejection of placeholder secrets, email
verification for self-registration, independent multi-device refresh sessions, mandatory
re-enrollment after an admin 2FA reset, durable queued email with retries, real
admin-only project deletion, and a Docker/Nginx deployment with CI. No secrets were found
in tracked files. `.env` files remain ignored and `.env.example` documents every required
setting, including `TRUST_PROXY` and the seed-password overrides.

## Findings and fixes

### High priority

| Finding | Before | Fix |
| --- | --- | --- |
| Stale JWT role / deactivated users | `authenticate` trusted the `role` claim in a 15-minute access token, so a demotion or deactivation remained effective until expiry. | `backend/src/middleware/auth.ts` now loads the user's current `role` and `isActive` from MongoDB on every authenticated request. Deactivated or deleted users receive 401. |
| Stale Socket.IO privileges | A connected socket kept its original role and cached project list, including staff rooms. | `backend/src/sockets/socket.server.ts` re-reads the user on handshake, revalidates membership on `project:join` and `typing`, and exposes `revokeProjectAccess`, called when a member is removed in `project.service.ts`. |
| Password-reset secrets logged | The legacy flow wrote the reset URL to stdout outside tests. | Removed the log and replaced reset links with single-use, hashed 6-digit OTPs. Reset tokens are short-lived and never logged. |
| Missing rate limits | Only register/login/forgot-password were limited. Refresh, logout, reset, uploads, search and the whole API were unbounded. | Added global API, refresh/logout, OTP send/resend/verify, reset, upload and search limiters in `backend/src/middleware/rateLimit.ts` and wired them in `app.ts`, `auth.routes.ts`, `file.routes.ts`, `project.routes.ts` and `routes/index.ts`. OTP send/resend is limited per email and per IP. Test mode uses high limits so suites stay deterministic. |
| Unsafe attachment URL schemes | Attachment schemas accepted any valid URL, including `javascript:`. | Added shared `httpAttachmentUrlSchema` used by requirement, comment and issue attachment schemas. Only `http`/`https` URLs are accepted. |
| Internal file storage path exposed | Public file/version responses included `storagePath`. | Removed from `PublicFile`, `PublicFileVersion` and the Angular `FileVersion` model. Downloads continue to use server-side path resolution. |
| Placeholder production secrets | `.env.example` values could be copied unchanged into production, leaving JWT/TOTP/SMTP credentials predictable. | `backend/src/config/env.ts` now rejects placeholder or repeated values and non-distinct JWT secrets when `NODE_ENV=production`; startup fails before the server listens. |
| Unverified email addresses | Self-registration issued tokens immediately, so an attacker could claim an address they did not control. | Registration now stores `emailVerified: false`, sends a 10-minute 6-digit code, issues no tokens, and blocks login until `/auth/verify-email` succeeds. Codes are bcrypt-hashed, expire, and lock after five wrong attempts. |
| Single-session refresh token | Every login overwrote one refresh hash, silently signing out all other devices. A copied cookie also had no independent-session model. | `refreshTokenHashes` stores up to 10 independent sessions; refresh rotates only the presented token and logout revokes only that session. Password reset and admin 2FA reset clear every session. |
| 2FA lockout with no recovery path | A user who lost both the authenticator and backup codes needed direct database access. | Added `POST /api/users/:id/2fa/reset` (admin only), which clears secrets, pending setup, backup codes and challenges and revokes all sessions. It is rate-limited and audited through the user-admin action. |
| Permanent deletion left orphan records | `DELETE /api/projects/:id` only archived or left related documents and stored files behind. | DELETE is now admin-only and cascades through requirements, tasks, issues, comments, files, notifications and activity logs; it revokes project socket access and removes stored file versions. Archiving remains available at `PATCH /api/projects/:id/archive`. |

### Medium priority

| Finding | Before | Fix |
| --- | --- | --- |
| Path traversal risk in file storage | Paths came from persisted data; validation existed but was not directly covered. | Added `storage.service.test.ts` covering `../`, absolute paths, `./` segments and safe reads. `LocalDiskStorage.resolvePath` rejects anything outside the configured root. |
| Seed credentials printed | `npm run seed` printed demo passwords. | Seed now prints only roles and emails and supports `SEED_ADMIN_PASSWORD`, `SEED_PM_PASSWORD`, `SEED_DEVELOPER_PASSWORD`, `SEED_CLIENT_PASSWORD` overrides. |
| Reset URL interpolated into HTML | `mail.service.ts` inserted the URL directly into HTML. | The URL is escaped with the shared `escapeHtml` helper before interpolation. |
| Refresh tokens survived privilege changes | Role/status changes left old refresh-token hashes valid. | `user.service.ts` clears `refreshTokenHashes` (and legacy `refreshTokenHash`) on role or status changes. |
| Email delivery failures lost notifications | Mail was sent inside the request; an SMTP outage failed registration/reset or lost notifications. | Outbound mail is stored in MongoDB `emailjobs` and delivered by a retrying worker with exponential backoff, stale-job recovery, a 5-attempt cap and error logging. |
| Deployment had no reproducible build or CI | Production relied on manual setup and no automated Docker/CI checks existed. | Added backend/frontend Dockerfiles, a non-root backend runtime, Nginx reverse proxy with security headers and SPA fallback, Compose health checks, and a GitHub Actions build/test/image workflow. |
| Verbose 404 / upload errors | 404 messages echoed the request method and URL; unknown multer errors echoed raw messages. | 404 now returns a static `Route not found`; generic upload failures no longer expose internal text. |
| No `Cache-Control` on API responses | Sensitive API responses could be cached by intermediaries. | All `/api` responses set `Cache-Control: no-store`, including the public avatar byte route. |
| Profile picture exposure | A public image URL could leak storage paths or non-image content. | Avatars are limited to 2 MB PNG/JPEG uploads, stored under a private `avatars` folder, and served only as validated image bytes with `nosniff`; storage paths and profile fields are never returned by the image route. Users may also set an `http(s)` image URL; other schemes are rejected by Zod. Old files are removed when the avatar changes. Broken images fall back to initials instead of exposing a raw URL in the UI. |
| Requirement drafts shared across accounts on one browser | localStorage key was project/requirement only. | Draft key now includes the current user id, with an `anonymous` fallback. |
| Cookie hardening | Access/refresh cookies already used httpOnly, SameSite, Secure in production and scoped paths. | Verified by an automated test; global limiter uses configurable `TRUST_PROXY` so production `Secure` cookies work behind one proxy hop. |
| CSP / headers | Helmet enabled with default CSP and no-referrer already set. | Confirmed with `security.test.ts`; `X-Content-Type-Options: nosniff` is enforced. |

### Accepted residual risks / operational notes

- Uploads still use `multer.memoryStorage()` because files are written to a private disk
  store in the same request; size (25 MB), count (20), extension, MIME and per-user upload
  rate limits constrain abuse. A virus scanner or object storage with presigned URLs is a
  future hardening step.
- `CLIENT_URL`, `JWT_SECRET`, `JWT_REFRESH_SECRET`, `JWT_RESET_SECRET` and mail credentials must be set from
  the deployment environment. Production startup rejects placeholder values; development
  defaults are never accepted in production.
- Rate-limit state is in-memory per process. Multiple backend replicas should use a shared
  store (for example Redis) before horizontal scaling. The supplied deployment runs one
  API replica because scheduled jobs, Socket.IO state and disk uploads are in-process.
- The durable `emailjobs` collection stores rendered message bodies and recipient
  addresses until delivery. Restrict database access, back up/restore it with the same
  controls as user data, and add a retention/pruning policy for `sent`/`failed` jobs.
- The API sets `Cache-Control: no-store`; the Angular production build should be served
  behind HTTPS with HSTS at the reverse proxy.
- Uploaded files live on the `backend-uploads` volume. Object storage with presigned URLs
  and malware scanning remains future hardening for multi-replica deployments.

## Dependency audit

Commands run from the repository root:

- `cd backend && npm audit`
- `cd frontend && npm audit`

### `backend`

Initial result: 29 moderate-severity advisories, 0 high/critical, all in development
tooling (`jest`, `eslint`, `typescript-eslint`, `glob`/`minimatch`), plus direct advisories
for `node-cron` (via `uuid`) and `sanitize-html`.

Actions:

- Applied all non-breaking fixes with `npm audit fix`.
- Upgraded `sanitize-html` to the patched 2.x line (no breaking change).
- Remaining advisories require major-version upgrades of `jest` and `node-cron`; they are
  test/runtime tooling with no user-input path into the affected `uuid` code. They are
  tracked as follow-up work and documented below.

Final result: 20 moderate-severity advisories, 0 high/critical. All remaining
advisories are in the Jest 30 test toolchain (`glob`, `minimatch`, `test-exclude`
and transitive Jest packages) or in `node-cron` 3.x via its transitive `uuid`.
Resolving them requires breaking major upgrades (`jest@29` or `node-cron@4`) and
does not affect production request handling; they are tracked as follow-up work.

### `frontend`

0 vulnerabilities across all severity levels.

## Test coverage added

- Backend route/integration tests: authentication flow and cookie flags, email
  verification (correct, wrong and resent codes), unverified-login blocking, independent
  multi-device refresh rotation, role gates, project isolation, task move ordering,
  internal comment/file visibility, upload validation (extension, size, internal flag,
  new-version body), sign-off rules, NoSQL operator injection, mass assignment,
  rich-text XSS and response hardening, profile field validation, public developer
  visibility and avatar upload/serve rules, and admin 2FA reset.
- Backend unit tests: `LocalDiskStorage` path-traversal rejection.
- Deployment checks: GitHub Actions builds both applications, runs the backend/frontend
  suites, and builds the Docker images. Project archive/delete and email retry runbooks
  are documented in `TESTING.md` and `docs/operations.md`.
- Frontend unit tests: `TaskStore` loading, filtering, grouping, optimistic move with
  rollback, realtime updates and saving states; `ProfileService` developer lookup and
  multipart avatar upload. Existing `AuthService`, `authInterceptor` and `roleGuard`
  specs were retained and exercised. The complete test-case catalog is in `TESTING.md`.

## How to run the checks

```bash
# backend (requires MongoDB available at MONGO_URI)
cd backend
npm run build
npm test -- --coverage
npm audit

# frontend
cd frontend
npm run build
npm test -- --watch=false
npm audit
```
