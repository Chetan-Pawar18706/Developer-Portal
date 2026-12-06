# Testing

This is the single source of truth for the project's test cases and automated test
inventory. The platform has two automated layers:

- **Backend** — Jest + supertest + `mongodb-memory-server` (no external MongoDB required).
- **Frontend** — Angular unit tests run by the Angular unit-test builder.

Playwright/e2e tooling is intentionally not part of this repository.

## Commands

```bash
# Backend unit + integration tests with coverage
cd backend
npm run build
npm test -- --coverage
npm audit

# Frontend unit tests
cd frontend
npm run build
npm test -- --watch=false
npm audit
```

## Test cases

Each case lists the precondition/steps, expected result and the automated spec that
covers it.

| ID | Area | Steps | Expected result | Coverage |
| --- | --- | --- | --- | --- |
| TC-01 | Auth | Log in with a valid seeded account. | `200`, access token in body, httpOnly refresh cookie, correct role. | Backend `auth.test.ts` |
| TC-02 | Auth | Log in with a wrong password. | `401`, no access token issued. | Backend `auth.test.ts` |
| TC-03 | Auth | Call `/refresh` with a valid refresh cookie. | New access token and rotated refresh cookie. | Backend `auth.test.ts` |
| TC-04 | Auth | Deactivate a user, then call an authenticated route with their token. | `401`; current `isActive` is checked on every request. | Backend `security.test.ts` |
| TC-05 | RBAC | Client calls `PATCH /api/users/:id/role`. | `403`; role changes are admin-only. | Backend `security.test.ts` |
| TC-06 | Projects | Client B requests project A by id. | `403`/`404`; project membership is enforced in the service. | Backend `project.service.test.ts` |
| TC-07 | Requirements | Client submits a draft requirement, PM approves it. | Status moves `draft → submitted → under_review → approved`; activity is logged. | Backend `requirement.service.test.ts` |
| TC-08 | Requirements | Try to edit an approved requirement. | Edit is rejected to protect approved scope. | Backend `requirement.service.test.ts` |
| TC-09 | Requirements | Create a change request from an approved requirement. | New requirement stores `changeRequestOf`. | Backend `requirement.service.test.ts` |
| TC-10 | Tasks | PM creates a task and assigns a developer. | Assignee is stored; assignee receives a notification. | Backend `task.service.test.ts` |
| TC-11 | Tasks | Developer updates an assigned task, then an unassigned one. | Assigned update succeeds; unassigned update is `403`. | Backend `task.service.test.ts` |
| TC-12 | Tasks | Log `0.25` hours and then `0` hours. | First is accepted; second fails model validation. | Backend `task.service.test.ts` |
| TC-13 | Tasks | Move a task in the board and simulate a failed save. | Order persists; the Angular store rolls back optimistic state. | Frontend `task.store.spec.ts` |
| TC-14 | Tasks | Client approves a delivered task. | `clientReview.status = approved`, `by` and `at` are set. | Backend `task.service.test.ts` |
| TC-15 | Issues | Client raises a bug; PM reviews it. | Issue is auto-assigned to the PM and status starts at `open`. | Backend `issue.routes.test.ts` |
| TC-16 | Issues | PM converts an issue into a task. | `issue.linkedTask` and `task.linkedIssue` reference each other. | Backend `issue.routes.test.ts` |
| TC-17 | Comments | PM writes an internal comment; client lists comments. | Internal comment is absent from the client response. | Backend `comment.routes.test.ts` |
| TC-18 | Comments | Mention a teammate in a comment. | Mentioned user receives a notification and realtime event. | Backend `comment.routes.test.ts`, `socket.server.test.ts` |
| TC-19 | Files | Upload `.exe` and a 26 MB PDF. | Both are rejected by extension/MIME/size validation. | Backend `file.routes.test.ts` |
| TC-20 | Files | Upload a new version of an existing PDF. | `version` increments and previous `versions` entries remain. | Backend `file.routes.test.ts` |
| TC-21 | Files | Mark a file internal, then list as client. | Internal file is not returned to the client. | Backend `file.routes.test.ts` |
| TC-22 | Delivery | Client signs off a completed project with rating 4. | `deliverySignOff` stores signer, time, rating and feedback. | Backend `sign-off.service.test.ts` |
| TC-23 | Security | Send `$where`/`$ne` operators in query parameters. | Request is rejected by Zod/mongo-sanitize validation. | Backend `security.test.ts` |
| TC-24 | Security | Post rich text containing `<script>`. | Stored HTML is sanitized before rendering. | Backend `security.test.ts` |
| TC-25 | Profile | Update GitHub with a handle and LinkedIn with a full URL. | Both are accepted; links render correctly on the public profile. | Backend `user.test.ts`, Frontend `profile.service.spec.ts` |
| TC-26 | Profile | Upload a 2 MB PNG, then a `.gif`. | PNG is stored and served; `.gif` is rejected. | Backend `user.test.ts` |
| TC-27 | Profile | Paste an `http(s)` avatar URL, save, then open the profile as another user. | The external image is shown; the previous uploaded file is removed. Broken images fall back to initials instead of showing alt text. | Backend `user.test.ts`, Frontend `user-avatar.component.spec.ts` |
| TC-28 | Profile | Request another user's public profile. | Work/social details are returned; email and storage paths are absent. | Backend `user.test.ts` |
| TC-29 | Dashboards | Seed known tasks, issues and time logs, then load dashboards. | Counts, hour totals, workload and aging buckets match the fixtures. | Backend `dashboard.service.test.ts` |
| TC-30 | Frontend | Developer navigates to a PM-only route. | `roleGuard` redirects the user away from the route. | Frontend `role.guard.spec.ts` |
| TC-31 | Search | Search projects, tasks and requirements with a common keyword. | Only documents the caller may access are returned. | Backend `search.service.test.ts` |
| TC-32 | Notifications | Mark one notification read, then mark all read. | Read flags update and unread count decreases. | Backend `notification.routes.test.ts` |
| TC-33 | Avatar viewer | Open another user's profile and click their picture. | Full-size viewer opens; clicking outside or pressing `Esc` closes it. | Frontend developer-profile component |
| TC-34 | Contact | Submit a valid public message from a signed-out browser. | `201`, message is saved with `status: new`, and `ip`/`userAgent` are absent from the public response. | Backend `contact.routes.test.ts` |
| TC-35 | Contact | Submit short/invalid name, email, subject and message. | `422` with field details; nothing is saved. | Backend `contact.routes.test.ts` |
| TC-36 | Contact | Fill the `website` honeypot, then submit text containing `<script>`. | Honeypot returns `201` without saving; real text is sanitized before storage. | Backend `contact.routes.test.ts` |
| TC-37 | Contact | POST six messages from the same IP inside 15 minutes. | First five succeed; the sixth returns `429` with the standard error envelope. | Backend `contact.routes.test.ts` |
| TC-38 | Contact | Admin lists messages with `?status=new` and patches one to `resolved`. | Paginated admin data is returned; status updates persist and include request metadata. | Backend `contact.routes.test.ts` |
| TC-39 | Contact | Non-admin calls the list and status endpoints. | Both return `403`. | Backend `contact.routes.test.ts` |
| TC-40 | Contact form | Submit an empty/short form in Angular. | Inline errors appear and no HTTP request is sent. | Frontend `contact.component.spec.ts` |
| TC-41 | Contact form | Submit valid data, then simulate a server failure. | Success snackbar and form reset; failure keeps values and shows the error snackbar. | Frontend `contact.component.spec.ts` |
| TC-42 | Public pages | Open `/about` and `/contact` with no session. | Both render inside the public shell; no auth guard redirects and the Contact side panel shows `chetanpawar8125@gmail.com`. | Frontend `public.routes.spec.ts` |
| TC-43 | Password reset | Request an OTP for a known email, then inspect the database. | `200` generic response; a single `passwordresets` document stores a bcrypt hash, expiry 10 minutes ahead, and `attempts: 0`. | Backend `auth.test.ts` |
| TC-44 | Password reset | Verify the OTP, reset the password, then reuse the old refresh cookie and old password. | Reset succeeds; refresh cookie is cleared, old refresh returns `401`, old password fails and the new password logs in. | Backend `auth.test.ts` |
| TC-45 | Password reset | Enter the wrong OTP five times for one request. | First four return `400`; the fifth returns `429`, and the OTP document is deleted. | Backend `auth.test.ts` |
| TC-46 | Password reset | Resend immediately, then again after the 60-second cooldown. | Immediate resend returns `429`; after the cooldown a new OTP is issued. | Backend `auth.test.ts` |
| TC-47 | Password reset | Make the mail transport fail while sending an OTP. | API returns `502` and no orphan `passwordresets` document remains. | Backend `auth.test.ts` |
| TC-48 | Two-factor | Load account security for a new user. | Status is `enabled: false`, zero backup codes and no pending setup; 2FA stays optional. | Backend `twoFactor.test.ts` |
| TC-49 | Two-factor setup | Start setup, scan the QR/secret, submit a wrong code, then the current code. | QR data URL and setup key are returned; wrong code is rejected; correct code enables 2FA and returns 10 backup codes. | Backend `twoFactor.test.ts` |
| TC-50 | Two-factor login | Log in with a correct password for a 2FA-enabled user. | Response contains `twoFactorRequired` and a short-lived challenge token, but no access token or refresh cookie. | Backend `twoFactor.test.ts` |
| TC-51 | Two-factor login | Submit the current authenticator code for a valid challenge. | Login completes, access token and refresh cookie are issued, and the challenge can no longer be reused. | Backend `twoFactor.test.ts` |
| TC-52 | Two-factor login | Use a backup code once, then reuse it for a new challenge. | First verification succeeds; the consumed code is rejected the second time. | Backend `twoFactor.test.ts` |
| TC-53 | Two-factor login | Submit the wrong code five times for one challenge. | First four return `400`; the fifth returns `429` and invalidates the challenge. | Backend `twoFactor.test.ts` |
| TC-54 | Two-factor settings | Try to disable 2FA with a wrong password, then the correct password and code. | Wrong password is `401`; the correct request disables 2FA and the next login skips the challenge. | Backend `twoFactor.test.ts` |
| TC-55 | Email verification | Register a new account, read the queued test email code, then call `/api/auth/verify-email`. | Registration returns no tokens; the user is stored with `emailVerified: false`; verification returns an access token, sets the refresh cookie and flips `emailVerified` to `true`. | Backend `auth.test.ts` |
| TC-56 | Email verification | Log in before verifying the email, then request another verification code. | Login returns `403` asking the user to verify; resend returns a generic `200` and replaces the code. | Backend `auth.test.ts` |
| TC-57 | Sessions | Log in from two clients, refresh both cookies, then log out one device. | Both refreshes succeed initially with independently rotated cookies; logging out one device leaves the other refresh cookie valid. | Backend `auth.test.ts` |
| TC-58 | 2FA recovery | Admin resets 2FA for a user with a secret, backup codes and active sessions. | `twoFactorEnabled` becomes `false`, all 2FA secrets/challenges/backup codes are cleared, and `refreshTokenHashes` is empty. | Backend `user.test.ts` |
| TC-59 | Projects | Archive an active project as PM. | `PATCH /api/projects/:id/archive` succeeds, status becomes `archived`, and requirements/tasks/files remain. | Manual (project administration card) |
| TC-60 | Projects | As admin, permanently delete a project with requirements, tasks, files and comments. | `DELETE /api/projects/:id` returns `deleted: true`; related collections and stored file versions are removed; the project list no longer contains it. | Manual (admin project administration card) |
| TC-61 | Email queue | Make SMTP unavailable, register a user, then restore SMTP and wait for the worker. | Registration still succeeds; an `emailjobs` document is `pending` with the SMTP error in `lastError`; the worker marks it `sent` after recovery. | Manual (inspect `emailjobs`; worker starts with the server) |

## Automated suite inventory

| Layer | Files | Focus |
| --- | --- | --- |
| Backend routes | `auth.test.ts`, `twoFactor.test.ts`, `user.test.ts`, `security.test.ts`, `health.test.ts`, `comment.routes.test.ts`, `file.routes.test.ts`, `issue.routes.test.ts`, `notification.routes.test.ts`, `contact.routes.test.ts` | HTTP status codes, cookies, validation, role/project gates, internal visibility, email verification, multi-device refresh sessions, 2FA challenge/setup/backup-code flows and admin 2FA reset, public contact limits and admin triage. |
| Backend services | `project.service.test.ts`, `requirement.service.test.ts`, `task.service.test.ts`, `sign-off.service.test.ts`, `search.service.test.ts`, `dashboard.service.test.ts`, `storage.service.test.ts` | Business rules, aggregation, path-traversal rejection. |
| Backend realtime | `socket.server.test.ts` | Room isolation, membership revalidation, live updates. |
| Frontend | `app.spec.ts`, `landing.component.spec.ts`, `role.guard.spec.ts`, `auth.service.spec.ts`, `auth.interceptor.spec.ts`, `task.store.spec.ts`, `profile.service.spec.ts`, `user-avatar.component.spec.ts`, `contact.component.spec.ts`, `public.routes.spec.ts` | Guards, token flow, store optimistic updates, profile API, avatar URL resolution, public contact validation/submission states and unauthenticated public routing. |

## Manual smoke test

After seeding, sign in as each demo user and confirm that the client can create a
project, the PM can review and assign work, the developer can update an assigned task,
and the client can approve it.

To check the profile flow:

1. Open **Profile** as a developer.
2. Upload a PNG/JPEG picture or paste an `http(s)` image URL, then save work/social details.
3. Sign in as another user and open a project's **Team** list.
4. Click a member name to open the public developer profile.
5. Click the profile picture to open the full-size viewer.

To check the OTP password-reset flow:

1. Sign out, open `/auth/forgot-password` and submit a registered email.
2. Confirm the email arrives with a 6-digit code and the UI opens `/auth/verify-otp`.
3. Paste the code into the six boxes; confirm focus moves automatically and six digits
   auto-submit. Verify the 60-second resend countdown disables the resend button.
4. Set a new password with the show/hide toggle and confirm-password validation.
5. Sign in with the new password and confirm the old session can no longer refresh.
6. Open `/auth/reset-password` directly in a fresh tab and confirm the guard redirects
   back to `/auth/forgot-password`.

To check optional two-factor authentication:

1. Sign in, open **Profile**, then choose **Manage security** (or the profile menu →
   **Security**).
2. Confirm the card says two-factor authentication is off, then choose **Set up
   authenticator app**.
3. Scan the QR code with an authenticator app (or enter the setup key), submit the
   current 6-digit code, and save the 10 backup codes shown after enabling. If the code
   is rejected, remove older DevPortal entries, re-scan the current QR code and confirm
   the phone's date/time is automatic.
4. Sign out and sign in again. After the password step, confirm the app opens
   `/auth/two-factor`; verify with the authenticator code.
5. Sign out, sign in again, choose **Use a backup code**, and confirm one code works once.
6. Return to **Manage security**, disable 2FA with your password and a current code, then
   confirm the next login no longer asks for a second step.

To check email verification and multi-device sessions:

1. Sign out and register a new client account from `/auth/register`.
2. Confirm the UI opens `/auth/verify-email`, no session is created, and the SMTP
   provider or Ethereal preview shows a 6-digit code.
3. Enter the code and confirm the SPA opens the dashboard; try the same code again and
   confirm it is rejected. Request a resend and confirm the previous code is replaced.
4. Sign in from a second browser or private window. Refresh both tabs and confirm both
   remain signed in; sign out one and confirm the other still refreshes.

To check admin 2FA recovery and project lifecycle actions:

1. Enable 2FA on a test user, then sign in as admin and open `/admin/users`.
2. Click the reset-2FA (lock) action for that user and confirm the user is signed out and
   can enroll again after signing in.
3. As PM, open a project's **Project administration** card and archive it; confirm it stays
   available in archived views.
4. As admin, create a disposable project with a task and uploaded file, choose **Delete
   permanently**, and confirm the project, related data and downloads are gone.

To check the public pages and contact flow:

1. Sign out (or use a private window), then open `/about` and `/contact`.
2. Confirm the header/footer About and Contact links work and the active link is highlighted.
3. Submit a short invalid form to see inline errors, then submit a valid message.
4. Sign in as admin and open `/admin/contact-messages`; read the message and set it to
   `resolved`.
5. Submit six valid messages from the same browser within 15 minutes and confirm the sixth
   is rate limited.

`SECURITY_REVIEW.md` documents the security audit, dependency-audit results and hardening
decisions.
