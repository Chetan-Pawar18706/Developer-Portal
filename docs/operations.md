# DevPortal operations guide

This guide covers production configuration, startup, health checks, backups, email
delivery, security operations and incident runbooks. The API contract is documented in
[`openapi.yaml`](./openapi.yaml); local setup and role rules are in the repository
[`README.md`](../README.md).

## 1. Deployment topology

The supplied Compose stack has three services:

| Service | Image / build | Purpose |
| --- | --- | --- |
| `frontend` | `frontend/Dockerfile` → Nginx | Serves the Angular build and proxies `/api` and `/socket.io` to the backend. Published on `${APP_PORT:-8080}`. |
| `backend` | `backend/Dockerfile` → compiled Node.js | Express API, Socket.IO server, scheduled jobs and the email queue worker. Not published directly. |
| `mongo` | `mongo:7` | Persistent application database. No host port is published. |

Named volumes:

- `mongo-data` stores the MongoDB data directory.
- `backend-uploads` stores private project files and avatars. It must be backed up with
  the database; database records alone cannot restore downloads.

The frontend build uses same-origin paths (`/api`, `socketUrl: ''`). Nginx adds
`X-Forwarded-For`/`X-Forwarded-Proto`, so keep `TRUST_PROXY=1` unless another trusted
load balancer sits in front of Nginx; in that case increase the hop count.

### Start, stop and inspect

```bash
cp backend/.env.example backend/.env
# Edit backend/.env: real JWT/TOTP secrets, SMTP credentials, CLIENT_URL.
docker compose up --build -d
docker compose ps
docker compose logs -f backend
docker compose logs -f frontend
```

Open `http://localhost:8080`. Use `CLIENT_URL=http://localhost:8080 APP_PORT=8080` for
local Compose, or the public HTTPS origin and port in a real deployment. TLS should be
terminated by an external proxy or load balancer in front of the Nginx container.

Stop the stack without deleting data with `docker compose down`. `docker compose down -v`
also deletes MongoDB data and uploads; use it only for disposable environments.

## 2. Required production configuration

`backend/src/config/env.ts` validates configuration before the server starts. In
production it exits with an error when:

- a JWT secret is still a placeholder (`change-me`, `example`, `test-secret`, etc.);
- the three JWT secrets are not distinct;
- `TOTP_ENCRYPTION_KEY` is all zeroes or a repeated value;
- SMTP is selected while host/user/password still contain example values; or
- any required URL, secret or connection string is missing or malformed.

Generate independent secrets, for example:

```bash
node -e "console.log(require('crypto').randomBytes(48).toString('base64url'))"
node -e "console.log(require('crypto').randomBytes(48).toString('base64url'))"
node -e "console.log(require('crypto').randomBytes(48).toString('base64url'))"
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

Use the first three outputs for `JWT_SECRET`, `JWT_REFRESH_SECRET` and
`JWT_RESET_SECRET`; use the fourth for `TOTP_ENCRYPTION_KEY`. Never commit
`backend/.env`.

Key operational settings:

| Variable | Production guidance |
| --- | --- |
| `NODE_ENV` | `production` |
| `CLIENT_URL` | Exact browser origin allowed by CORS, including scheme and port |
| `TRUST_PROXY` | `1` for the supplied Nginx proxy; more only for additional trusted proxies |
| `MAIL_PROVIDER` | `smtp` in production |
| `EMAIL_WORKER_INTERVAL_MS` | `15000` (15 seconds) is the default; lower values increase polling load |
| `PORT` | `5000` inside the container |

## 3. Health, logs and scheduled work

`GET /api/health` is used by the backend Docker health check and by Compose readiness.
It returns `503` until MongoDB is usable. Nginx is healthy once it can serve the SPA.

The backend logs:

- startup/shutdown and configuration failures;
- email delivery attempts and final failures;
- scheduled notification/health job errors; and
- the stack trace for unhandled API errors (without secrets).

The backend runs:

- the durable email worker every `EMAIL_WORKER_INTERVAL_MS`;
- notification jobs (see `src/jobs/notification.job.ts`); and
- project-health jobs (see `src/jobs/projectHealth.job.ts`).

Run only one backend instance unless the underlying jobs are made distributed. A single
instance is the supported deployment in this repository because scheduled jobs and
Socket.IO state are in-process. Uploads are stored on the `backend-uploads` volume rather
than shared object storage, so horizontal scaling requires replacing the storage service
and adding a shared adapter.

## 4. Backups and restore

Back up both MongoDB and the upload volume. Example maintenance-window backup:

```bash
mkdir -p backups
docker compose exec -T mongo mongodump --archive --gzip > backups/mongo-$(date +%F).gz
docker run --rm -v devportal_backend-uploads:/data -v "$PWD/backups:/backup" alpine \
  tar czf /backup/uploads-$(date +%F).tgz -C /data .
```

Restore into an empty environment:

```bash
docker compose up -d mongo
docker compose exec -T mongo mongorestore --archive --gzip < backups/mongo-YYYY-MM-DD.gz
docker run --rm -v devportal_backend-uploads:/data -v "$PWD/backups:/backup" alpine \
  sh -c 'cd /data && tar xzf /backup/uploads-YYYY-MM-DD.tgz'
docker compose up -d backend frontend
```

Verify by signing in, opening a project with an attachment and downloading it, then
checking that unread notifications and dashboards load. Test a restore periodically.

## 5. Email queue

All outbound mail is stored in the `emailjobs` collection before delivery, so a
temporary SMTP outage does not block registration or password-reset requests.

- New jobs are `pending` with `nextAttemptAt` set to now.
- The worker claims one job at a time (`processing`), increments `attempts` and sends it.
- Success sets `status: sent` and `sentAt`.
- Failure retries after 1 minute, 5 minutes, 15 minutes, then 1 hour; after
  `maxAttempts` (5) the job becomes `failed`.
- Jobs stuck in `processing` for more than 10 minutes are re-queued automatically.
- `lastError` contains the most recent error, truncated for safe storage.

Useful MongoDB queries:

```js
// Queue size by state
db.emailjobs.aggregate([{ $group: { _id: "$status", count: { $sum: 1 } } }])

// Recent failures
db.emailjobs.find({ status: "failed" }).sort({ updatedAt: -1 }).limit(20)

// Requeue a transient failure after fixing SMTP
db.emailjobs.updateMany(
  { status: "failed", updatedAt: { $gte: ISODate("2026-01-01") } },
  { $set: { status: "pending", attempts: 0, nextAttemptAt: new Date(), lastError: null } }
)
```

If registration returns `502 Unable to send the verification email`, the queue write
itself failed (usually MongoDB unavailable), not the SMTP delivery. Registration rolls the
new user back so the address can be retried cleanly.

## 6. Authentication and session operations

### Email verification

Self-registration creates an unverified client and a 10-minute, 6-digit code. Five wrong
attempts invalidate the code. Unverified accounts cannot log in. The resend endpoint
always returns a generic success response so it cannot be used to enumerate accounts.

If mail delivery is delayed, check the `emailjobs` collection and backend logs before
telling a user to register again. Resending replaces the previous code.

### Multi-device sessions

Each login or refresh appends a hashed refresh token to `refreshTokenHashes` (maximum 10;
the oldest is dropped). Refreshing rotates only the presented token, so other devices stay
signed in. Logout removes only that token. Password reset clears every session and any
in-progress 2FA challenge.

If a refresh cookie is reported as invalid unexpectedly, confirm that the request is
reaching the same backend deployment and that HTTPS/cookie settings have not changed.
Clearing cookies forces a fresh login.

### 2FA recovery

Users should first try a backup code. Administrators can reset a user from
`Admin → Users` or with:

```http
POST /api/users/{userId}/2fa/reset
Authorization: Bearer <admin access token>
```

This clears the active secret, pending setup secret, backup codes and challenge, then
revokes every refresh-token session. The user signs in with their password and enrolls
again. Resetting 2FA does not change the password and does not verify the email address.

### Secret rotation

- **JWT secrets:** rotating `JWT_SECRET` invalidates access tokens immediately; rotating
  `JWT_REFRESH_SECRET` signs out every device. Plan a maintenance window or accept that
  users must sign in again.
- **TOTP encryption key:** rotating `TOTP_ENCRYPTION_KEY` makes existing authenticator
  enrollments unreadable. Disable/reset 2FA for affected users before rotating, or have
  them re-enroll afterwards.
- **SMTP credentials:** update `backend/.env`, recreate the backend container, and inspect
  failed jobs. Existing queued mail is retried automatically.

## 7. Project archive and permanent deletion

- `PATCH /api/projects/{id}/archive` (admin/pm) sets `status: archived`, retains all
  records and removes the project from active lists.
- `DELETE /api/projects/{id}` (admin only) permanently removes the project,
  requirements, tasks, issues, comments, files, notifications and activity logs. It also
  revokes project socket access and deletes stored file versions. This is not reversible;
  use archive unless data erasure is intended.

Deletion removes database rows before storage files. If storage cleanup fails, the API
still completes the database deletion and logs the number of files that could not be
removed. Inspect the upload volume and remove orphans according to the data-retention
policy.

## 8. CI and release checks

`.github/workflows/ci.yml` runs on pushes and pull requests to `main`:

1. Backend: `npm ci`, `npm run build`, `npm test`.
2. Frontend: `npm ci`, `npm run build`, `npm test -- --watch=false`.
3. Docker: builds both production images after the test jobs pass.

Before deploying, confirm the workflow is green and the images were built from the
intended commit. The OpenAPI file can be linted or imported into Postman/Swagger UI; the
frontend/backend builds intentionally do not depend on it at runtime.

## 9. Incident checklists

### API does not start

1. `docker compose logs backend`.
2. If validation fails, fix the named environment variable; production rejects
   placeholders by design.
3. If MongoDB is unreachable, check `docker compose ps mongo` and its health log.
4. Confirm the `backend/.env` file exists and is readable by the container.

### Login failures spike

1. Check `/api/health` and backend logs for 5xx errors or rate limits.
2. Confirm `CLIENT_URL` matches the browser origin and HTTPS settings.
3. Check whether the account is deactivated or email-unverified.
4. For 2FA lockouts, use a backup code or the admin reset endpoint.

### Emails are delayed

1. Check `emailjobs` status counts and `lastError`.
2. Verify SMTP host/port/credentials and provider restrictions (for example Gmail app
   passwords and sender verification).
3. Requeue failed jobs only after the provider issue is resolved.
4. If the queue is empty and mail is still missing, check spam/junk filtering and the
   recipient address stored on the job.

### Suspected secret exposure

1. Rotate all JWT secrets, SMTP credentials and `TOTP_ENCRYPTION_KEY`.
2. Invalidate refresh sessions by rotating `JWT_REFRESH_SECRET` or clearing
   `refreshTokenHashes`.
3. Reset 2FA for accounts whose authenticator secrets may be exposed.
4. Review access logs, repository history and CI logs for leaked values, then redeploy
   from a clean commit.
