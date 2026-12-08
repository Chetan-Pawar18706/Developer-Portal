# Detailed Project Documentation

## DevPortal — Client-Developer Communication & Project Management Platform

> **Document scope:** This document follows the requested 10-section academic report
> structure. The original outline used example roles (Admin, Faculty, Student) and
> example tables (Student, College, Faculty, Feedback, Subjects, Notices, etc.). Those
> were template placeholders. Every heading is preserved, but the content below describes
> the **actual implemented system in this repository**: DevPortal, with the roles
> **admin, pm, developer, client**, the real Mongoose collections and the real workflows.
>
> **Verification:** All facts, field names, statuses, routes and limits are taken from the
> source code (`backend/src`, `frontend/src`), `README.md`, `TESTING.md`,
> `SECURITY_REVIEW.md` and `docs/openapi.yaml`. The builds were re-run while preparing
> this document: `backend npm run build` passed and `frontend ng build` passed (only
> bundle-size budget warnings).

---

## Table of Contents

1. [Introduction](#1-introduction)
2. [System Information](#2-system-information)
3. [Requirement Analysis](#3-requirement-analysis)
4. [ER Diagram](#4-er-diagram)
5. [Data Flow Diagram (DFD)](#5-data-flow-diagram-dfd)
6. [Data Dictionary](#6-data-dictionary)
7. [Design](#7-design)
8. [Testing](#8-testing)
9. [Project Conclusion](#9-project-conclusion)
10. [References](#10-references)

---

## 1. Introduction

### 1.1 Core Purpose

DevPortal is a role-based **client–developer communication and project management
platform**. It exists to replace scattered email threads, chat messages and spreadsheets
with one auditable delivery workflow. A client creates a project, submits requirements
and follows progress; the delivery team reviews those requirements, breaks them into
tasks, assigns work, logs time and publishes deliverables; the client reviews the work,
raises issues, discusses changes, exchanges files and finally signs off on delivery.

The platform solves four practical problems:

1. **Scope ambiguity** — requirements are stored as structured, versioned records with
   acceptance criteria instead of being buried in chat history.
2. **Ownership confusion** — every task has a reporter, an optional assignee, a status,
   a priority, an estimate and a due date.
3. **Visibility gap** — clients get a live, role-safe view of progress, issues and files
   without seeing internal team discussion.
4. **Accountability gap** — every meaningful change writes an activity-log entry and,
   where relevant, a notification; final delivery is recorded as a formal sign-off with
   rating and feedback.

The system is implemented as two applications:

```text
backend/    Node.js + Express 4 + strict TypeScript + Mongoose + MongoDB
            REST API under /api, Socket.IO realtime layer, background jobs
frontend/   Angular 22 standalone SPA with signals, OnPush and SCSS
            Lazy-loaded routes, Angular Material, CDK drag-drop, TipTap editor
docker-compose.yml   MongoDB + backend + Nginx-served frontend
```

### 1.2 User Roles (Admin, PM, Developer, Client)

The system has four authenticated roles plus an unauthenticated **visitor** who can only
use the public pages. Permissions are enforced on the **backend** by authentication,
role and project-membership middleware; Angular guards and the `*appHasRole` directive
mirror them in the UI but are not the security boundary.

| Role | Core responsibility | Key permissions | Explicit restrictions |
| --- | --- | --- | --- |
| **Admin** | Platform governance | Manage users (role, active/inactive), reset 2FA, triage contact messages, view any project, permanently delete projects, view all dashboards and reports | Still subject to the same validation and audit rules; destructive actions are admin-only |
| **PM** | Requirement review and delivery planning | Review/approve/reject requirements, create and assign tasks, manage project members, triage issues, convert issues to tasks, archive projects, view PM dashboards | Cannot give the client-only delivery sign-off |
| **Developer** | Execution of assigned work | View and update assigned tasks, update subtasks, reorder the board, log time, comment, react, mention teammates, upload files | Cannot update unassigned tasks, cannot manage members, cannot change roles |
| **Client** | Project owner and reviewer | Create projects and requirements, submit/withdraw requirements, approve or request changes on delivered tasks, raise issues, comment (non-internal), upload files, sign off delivery, view only own projects | Never receives internal comments or internal files; cannot change roles or other clients' projects |
| **Visitor** | Public information and enquiry | View About/Contact pages, submit a validated contact message | No access to any project or user data |

**Authorization layers (all backend-enforced):**

1. `authenticate` — validates the `Bearer` access token, re-reads the user from MongoDB
   and rejects missing, inactive or deleted accounts.
2. `allow(...roles)` — role gate for a route.
3. `projectAccess` — loads `req.params.id`, checks the caller is the client or a project
   member (admin bypasses), attaches the hydrated project to `req.project`.
4. Entity access middleware — `requirementAccess`, `taskAccess`, `issueAccess`,
   `commentAccess`, `fileAccess` verify the entity belongs to the project in scope.
5. Service-level rules — ownership checks, approved-scope locking, internal filtering,
   assignment checks and status-transition rules.

### 1.3 Key Features

| # | Feature | Description |
| --- | --- | --- |
| 1 | **Authentication** | 15-minute JWT access token, 7-day httpOnly refresh cookie, bcrypt (12 rounds) password hashing, refresh-token rotation |
| 2 | **Multi-device sessions** | Up to 10 independent refresh-token hashes; logging out one device leaves the others valid |
| 3 | **Email verification** | Self-registration stores `emailVerified: false`, sends a 10-minute 6-digit code, and blocks login until verification |
| 4 | **Password reset (OTP)** | Generic response, single-use bcrypt-hashed 6-digit OTP, 10-minute expiry, 5-attempt lockout, 60-second resend cooldown |
| 5 | **Optional 2FA (TOTP)** | Authenticator-app setup with QR code, encrypted secret, 10 one-time backup codes, challenge token after password step, admin-assisted recovery |
| 6 | **RBAC + membership isolation** | Admin/PM/developer/client gates and per-project stakeholder checks on every project-scoped route |
| 7 | **Project lifecycle** | Draft → submitted → in_review → active → on_hold/completed → archived, with priority, budget, tags, dates, health and members |
| 8 | **Requirement workflow** | Draft → submitted → under_review → clarification/approved/rejected, version history, acceptance criteria, approved-scope locking, linked change requests |
| 9 | **Task workspace** | Kanban board, sortable list and calendar views, drag-and-drop ordering, assignment, priorities, due dates, labels, subtasks, time logs, client review |
| 10 | **Issue tracking** | Bug/question/change_request/feedback, severity, statuses, PM auto-assignment, client close/reopen, staff progress, issue-to-task conversion |
| 11 | **Communication** | Polymorphic comment threads on projects/requirements/tasks/issues, mentions, emoji reactions, internal notes, realtime updates over Socket.IO |
| 12 | **File exchange** | Multi-file upload (up to 20 files), folders, internal/private flag, previews, downloads, version history, private disk storage |
| 13 | **Activity log** | Project-scoped audit trail with actor, action, entity and metadata |
| 14 | **Notifications** | Assignment, mention, requirement/issue/project status change, client review, due reminder and overdue notifications, email preferences |
| 15 | **Dashboards & reports** | Role-aware dashboards, PM workload, issue aging, project health, PDF project reports |
| 16 | **Search** | Access-aware search across projects, requirements, tasks and issues |
| 17 | **Public website** | Landing, About and Contact pages with honeypot and rate limiting; admin contact-message triage |
| 18 | **Developer profiles** | Work details, skills, website/GitHub/LinkedIn, uploaded PNG/JPEG avatar or http(s) URL, public profile view with full-size image viewer |
| 19 | **Branded PWA-ready UI** | SVG logo set, dark-mode-safe favicon, Apple/PWA icons, web manifest, OG image, consistent auth layout |
| 20 | **Deployment & CI** | Dockerfiles for both apps, Nginx reverse proxy, Compose health checks, GitHub Actions build/test/image workflow, environment validation at startup |

### 1.4 System Impact

| Area | Without the platform | With DevPortal |
| --- | --- | --- |
| Requirement clarity | Verbal scope and email threads; no version history | Versioned requirements with acceptance criteria and review notes |
| Task ownership | Unclear who is doing what | Assignee, reporter, status, priority, estimate and due date on every task |
| Client visibility | Manual status emails | Live project dashboard, task board, issue list and activity feed |
| Internal discussion | Internal notes accidentally shared | `isInternal` flag filtered in services and public DTOs; clients never receive internal items |
| File exchange | Attachments scattered across email/chat | Private, versioned, folder-based file store scoped to a project |
| Accountability | No reliable history | Activity log for every meaningful change plus notifications |
| Delivery acceptance | Informal “done” message | Formal sign-off with signer, timestamp, rating, note and feedback |
| Security | Ad-hoc access control | Backend RBAC, membership isolation, rate limits, sanitisation, path-traversal guards |
| Onboarding | Inconsistent screens | Branded, responsive auth flow and role-specific dashboards |

**Who benefits:**

- **Clients** get a single place to see progress and approve work.
- **PMs** get requirement-to-task traceability, workload and aging views.
- **Developers** get a focused list of assigned work with clear priorities.
- **Admins** get user governance, audit trails and operational controls.
- **Academically**, the project demonstrates a full-stack, security-conscious,
  test-covered implementation of a real business workflow.

---

## 2. System Information

### 2.1 Flow Diagram

The end-to-end flow from opening the application to role-specific work:

```mermaid
flowchart TD
    A[User opens DevPortal] --> B{Public page?}
    B -- Yes --> B1[Landing / About / Contact]
    B1 --> B2[Submit contact message]
    B2 --> D6[(ContactMessage)]
    B -- No --> C[Login / Register]
    C --> C1{Email verified?}
    C1 -- No --> C2[Verify email with 6-digit code]
    C2 --> C1
    C1 -- Yes --> C3{2FA enabled?}
    C3 -- Yes --> C4[Submit TOTP or backup code]
    C4 --> C3
    C3 -- No --> E[Access token + refresh cookie issued]
    E --> F[Load current role and isActive from MongoDB]
    F --> G{Role}
    G -- admin --> H[Admin workspace]
    G -- pm --> I[PM workspace]
    G -- developer --> J[Developer workspace]
    G -- client --> K[Client workspace]

    H --> H1[Manage users and roles]
    H --> H2[Triage contact messages]
    H --> H3[Delete/oversee projects]
    I --> I1[Review requirements]
    I --> I2[Create and assign tasks]
    I --> I3[Triage issues]
    J --> J1[Update assigned tasks]
    J --> J2[Log time]
    K --> K1[Create project]
    K --> K2[Submit requirements]
    K --> K3[Review tasks and sign off]
    K --> K4[Raise issues and upload files]

    H1 --> L[Zod validation]
    H2 --> L
    H3 --> L
    I1 --> L
    I2 --> L
    I3 --> L
    J1 --> L
    J2 --> L
    K1 --> L
    K2 --> L
    K3 --> L
    K4 --> L

    L --> M[(MongoDB collections)]
    L --> N[(ActivityLog)]
    L --> O[(Notification)]
    O --> P[Socket.IO room event]
    O --> Q[(EmailJob queue)]
```

**Reading the diagram:**

- Public pages do not pass through the auth guard.
- Login is a two-step flow when 2FA is enabled; the password step alone issues only a
  short-lived challenge token.
- The role is always re-read from the database, never trusted from the access-token claim.
- Every write passes through Zod validation and then persists business data, an activity
  entry and, where relevant, a notification and realtime event.
- Email is never sent inside the request; it is queued in `EmailJob` and delivered by a
  retrying worker.

### 2.2 Purpose / Objectives

1. **Capture requirements formally** — structured title, rich description, MoSCoW
   priority, functional/non-functional type, acceptance criteria and attachments.
2. **Make review explicit** — PM approval, rejection or clarification with a written
   review note; approved scope is locked against silent edits.
3. **Trace delivery** — every task can point back to its source requirement or issue.
4. **Assign and measure work** — assignments, estimates, time logs, subtasks and status.
5. **Give clients safe visibility** — progress, issues, files and non-internal comments.
6. **Separate internal and client communication** — one `isInternal` flag enforced in
   services and DTOs.
7. **Record accountability** — activity log plus notifications for meaningful changes.
8. **Provide secure authentication** — email verification, OTP reset, optional 2FA,
   rotating multi-device refresh sessions.
9. **Protect the API** — validation, sanitisation, rate limits, CSP, no-store caching.
10. **Deliver a maintainable product** — layered backend, typed frontend, automated tests,
    Docker deployment and CI.

### 2.3 Advantages

- **Single source of truth** for projects, requirements, tasks, issues, files and
  discussion.
- **Defence in depth** — role gate + membership gate + entity gate + service rule.
- **Traceability** — requirement versions, issue/task links, activity log and sign-off.
- **Real-time collaboration** — membership-aware Socket.IO rooms with revalidation.
- **Role-focused UX** — each role sees only relevant navigation and actions.
- **Private file handling** — extension/MIME allowlist, 25 MB limit, 20-file limit,
  server-side path resolution, internal flag.
- **Resilient mail** — durable MongoDB email queue with exponential backoff and retries.
- **Operational readiness** — environment validation, Docker Compose health checks,
  Nginx security headers, CI pipeline.
- **Test coverage** — Jest + supertest + mongodb-memory-server on the backend,
  Vitest/jsdom unit tests on the frontend.
- **Accessibility-minded UI** — labelled fields, keyboard-friendly dialogs, responsive
  layouts, dark theme support.

### 2.4 Disadvantages

- **Setup cost** — MongoDB, environment variables and seed users must be configured
  before the app is useful.
- **Single-process assumption** — rate-limit state, Socket.IO rooms, cron jobs and disk
  uploads are in-process, so horizontal scaling needs Redis/object storage.
- **Local disk uploads** — no virus scanning or presigned object-storage URLs yet.
- **Email dependency** — real SMTP credentials are needed in production; Ethereal is
  development-only.
- **Rich text risk surface** — sanitisation rules must be maintained as the editor
  changes.
- **Learning curve** — the role matrix and internal/external distinction need onboarding
  for new clients and staff.
- **No native mobile app** — responsive web only.
- **English-only UI** — no internationalisation yet.

---

## 3. Requirement Analysis

### 3.1 Hardware Requirements

| Component | Minimum | Recommended | Notes |
| --- | --- | --- | --- |
| Server CPU | Dual-core 2.0 GHz | 4-core 2.5 GHz+ | Node.js API, Socket.IO and jobs share one process |
| Server RAM | 4 GB | 8 GB+ | MongoDB plus API plus Nginx |
| Server storage | 20 GB | 50 GB+ SSD | Uploads volume grows with project files |
| Database | Local MongoDB 7 | MongoDB replica set with backups | Docker Compose supplies MongoDB 7 |
| Network | 10 Mbps | 100 Mbps broadband | Realtime updates and file uploads need stable bandwidth |
| Client device | 2 GB RAM laptop/PC | 4 GB+ modern browser | Chrome, Edge, Firefox or Safari current versions |
| Mobile device | Modern smartphone | 4 GB+ RAM | Responsive layout, no native app required |
| Backup | Manual `mongodump` | Scheduled off-site backup + restore drills | See `docs/operations.md` |

### 3.2 Software Requirements

| Layer | Requirement |
| --- | --- |
| **Backend runtime** | Node.js 22+ (CI uses Node 24), Express 4, strict TypeScript 5.9 |
| **Backend packages** | Mongoose 9, zod 4, bcryptjs, jsonwebtoken, cookie-parser, multer, Socket.IO, nodemailer, node-cron, pdfkit, qrcode, helmet, cors, morgan, express-rate-limit, express-mongo-sanitize, sanitize-html |
| **Database** | MongoDB 7 (Docker) or a reachable MongoDB URI |
| **Frontend runtime** | Angular 22 standalone components, TypeScript 6, RxJS 7.8, zone.js |
| **Frontend packages** | Angular Material/CDK, ng2-charts + Chart.js, socket.io-client, TipTap starter-kit/link/placeholder |
| **Authentication** | JWT access 15 min, refresh 7 days httpOnly cookie, bcrypt 12 rounds, TOTP 2FA |
| **Testing** | Jest 30 + supertest + mongodb-memory-server, Vitest 4 + jsdom |
| **Linting/formatting** | ESLint + typescript-eslint, Prettier, `.editorconfig` |
| **Build tooling** | `tsc` for backend, Angular CLI build/esbuild for frontend |
| **Containers** | Docker + Docker Compose, Nginx for the SPA and reverse proxy |
| **CI** | GitHub Actions (backend build/test, frontend build/test, Docker image builds) |
| **Security** | HTTPS/HSTS at the reverse proxy in production, Helmet CSP, `Cache-Control: no-store`, rate limits, input sanitisation |
| **Browser** | Current Chrome/Edge/Firefox/Safari with JavaScript enabled |

**Environment variables (backend, validated at startup):**

| Variable | Required | Purpose |
| --- | --- | --- |
| `NODE_ENV` | No (default `development`) | `development`, `test` or `production` |
| `PORT` | No (default 5000) | API port |
| `MONGO_URI` | Yes | MongoDB connection string |
| `JWT_SECRET` | Yes (32+ chars) | Access-token signing |
| `JWT_REFRESH_SECRET` | Yes (32+ chars) | Refresh-token signing |
| `JWT_RESET_SECRET` | Yes (32+ chars) | Reset/challenge signing |
| `TOTP_ENCRYPTION_KEY` | Yes (64 hex chars) | Encrypts TOTP secrets at rest |
| `TOTP_ISSUER` | No (default `DevPortal`) | Authenticator-app issuer label |
| `CLIENT_URL` | Yes (valid URL) | CORS origin and email links |
| `TRUST_PROXY` | No (default 1) | Proxy hops for secure cookies and IP limits |
| `MAIL_PROVIDER` | No (`smtp`/`ethereal`) | Mail transport selection |
| `SMTP_HOST/PORT/USER/PASS/FROM` | Yes for SMTP | Outbound mail |
| `CONTACT_RECEIVER_EMAIL` | No | Contact-form notification recipient |
| `EMAIL_WORKER_INTERVAL_MS` | No (default 15000) | Queue worker polling interval |

In production, startup **fails** if JWT secrets are placeholders, repeated, or identical
to each other, if `TOTP_ENCRYPTION_KEY` is a repeated/zero value, or if SMTP settings
still contain template values.

### 3.3 System Modules (Admin, PM, Developer, Client)

#### Admin Module

| Sub-module | Responsibility |
| --- | --- |
| User administration | List/search users, create users, change role, activate/deactivate, reset 2FA |
| Contact triage | Read public messages, set `new` → `read` → `resolved`, view request metadata |
| Platform oversight | Access every project, view reports, permanently delete projects with cascade |
| Audit | Activity log entries and user-admin actions recorded |
| Security control | Admin-only routes for role changes, 2FA reset and project deletion |

#### PM Module

| Sub-module | Responsibility |
| --- | --- |
| Requirement review | Approve, reject or request clarification with a review note |
| Scope control | Approved requirements locked; change requests linked to the parent |
| Task planning | Create tasks from requirements or issues, assign developers, set priority/estimate/due date |
| Member management | Add/remove project members; removal revokes Socket.IO access |
| Issue triage | Update status, assign, convert an issue into a task |
| Delivery monitoring | PM dashboard with workload, aging and project health |
| Project lifecycle | Archive projects; edit project metadata |

#### Developer Module

| Sub-module | Responsibility |
| --- | --- |
| My tasks | Assigned task list, board and calendar views |
| Task updates | Status, subtasks, labels, ordering (only for assigned tasks) |
| Time logging | Log 0.25–24 hours per entry with an optional note |
| Collaboration | Comment, mention, react, upload files |
| Personal dashboard | Assigned counts, logged hours, upcoming/overdue work |

#### Client Module

| Sub-module | Responsibility |
| --- | --- |
| Project creation | Create a project with description, priority, dates, budget and tags |
| Requirements | Draft, submit, edit drafts, withdraw, attach files, view versions |
| Review | Approve delivered tasks or request changes |
| Issues | Raise bug/question/change_request/feedback with severity and steps |
| Communication | Comment on client-visible threads; upload non-internal files |
| Delivery | Sign off with rating, note and feedback |
| Visibility | Only own projects; internal comments/files never returned |

#### Shared Cross-Cutting Module

| Sub-module | Responsibility |
| --- | --- |
| Authentication | Register, verify email, login, 2FA challenge, refresh, logout, reset |
| Authorization | Role gate, project membership, entity access, service rules |
| Validation | Zod schemas for body/query/params |
| Error handling | Central handler with `{ success, data, message }` envelope |
| Files | Multer validation, private storage, versioning, downloads |
| Notifications | In-app notifications, email queue, Socket.IO events |
| Audit | Activity log for meaningful changes |
| Search | Access-aware text search |
| Reports | Dashboard aggregations and PDF generation |
| Jobs | Due reminders, overdue detection, project health, email retries |

---

## 4. ER Diagram

### 4.1 Concept of ER Diagram

An Entity-Relationship (ER) diagram is a visual blueprint of the stored data. It shows:

- which **entities** (objects) exist,
- which **attributes** each entity has,
- how entities are **related**,
- the **cardinality** of each relationship.

DevPortal uses MongoDB through Mongoose, so the physical storage unit is a
**collection**, not a table, and a record is a **document**. The ER concepts still apply:

- A Mongoose schema maps to an entity type.
- A document field maps to an attribute.
- `_id` is the primary key.
- `ref` fields are foreign keys (stored as `ObjectId`).
- Nested schemas are **embedded documents** (no separate collection).
- Arrays of `ObjectId` implement one-to-many or many-to-many links.
- `Comment` is **polymorphic**: `entityType` + `entityId` point at a project,
  requirement, task or issue.

### 4.2 ER Model Components (Entity, Attributes, Primary Key, Relationship, Cardinality)

| Component | Meaning | DevPortal example |
| --- | --- | --- |
| **Entity** | A stored object type | `User`, `Project`, `Requirement`, `Task`, `Issue`, `File`, `Comment` |
| **Attribute** | A field on an entity | `email`, `status`, `dueDate`, `isInternal`, `rating` |
| **Primary Key (PK)** | Unique record identifier | MongoDB `_id` (`ObjectId`) |
| **Foreign Key (FK)** | Reference to another entity | `Task.assignee → User._id`, `Task.project → Project._id` |
| **Unique Key (UK)** | Duplicate values forbidden | `User.email`, `EmailVerification.email` |
| **Relationship** | Link between entities | User *owns* Project; PM *assigns* Task; Issue *converts to* Task |
| **Cardinality** | How many records may participate | One Project has many Tasks (`1:M`) |
| **Embedded document** | Nested object inside a parent | `Project.deliverySignOff`, `Task.clientReview`, `Task.timeLogs[]` |
| **Polymorphic link** | Type + id pair instead of a fixed FK | `Comment.entityType` + `Comment.entityId` |
| **Text index** | Search-optimised index | `Project.title/description`, `Task.title/description/labels` |
| **TTL index** | Database auto-deletion | `PasswordReset.expiresAt`, `EmailVerification.expiresAt` |

**Cardinality notation used below:**

- `1:1` — one record relates to exactly one other record (embedded sign-off in a project).
- `1:M` — one parent has many children.
- `M:N` — many records on both sides (users and projects through `members`).

### 4.3 ER Diagram (Mermaid source)

```mermaid
erDiagram
    USER ||--o{ PROJECT : "owns as client"
    USER }o--o{ PROJECT : "member of"
    USER ||--o{ REQUIREMENT : "creates"
    USER ||--o{ TASK : "reports / assigned"
    USER ||--o{ ISSUE : "raises / assigned"
    USER ||--o{ COMMENT : "authors"
    USER ||--o{ FILE : "uploads"
    USER ||--o{ NOTIFICATION : "receives"
    USER ||--o{ ACTIVITYLOG : "performs"
    USER ||--o{ PASSWORD_RESET : "requests"
    USER ||--o| EMAIL_VERIFICATION : "verifies"
    PROJECT ||--o{ REQUIREMENT : "contains"
    PROJECT ||--o{ TASK : "contains"
    PROJECT ||--o{ ISSUE : "contains"
    PROJECT ||--o{ FILE : "stores"
    PROJECT ||--o{ COMMENT : "scopes"
    PROJECT ||--o{ ACTIVITYLOG : "records"
    REQUIREMENT ||--o{ TASK : "breaks into"
    REQUIREMENT ||--o| REQUIREMENT : "change request of"
    ISSUE ||--o| TASK : "converted to"
    COMMENT ||--o{ COMMENT : "replies to"
    COMMENT }o--o{ FILE : "links"
    REQUIREMENT }o--o{ FILE : "links"
    ISSUE }o--o{ FILE : "links"

    USER {
        ObjectId _id PK
        string name
        string email UK
        string passwordHash
        string role
        boolean isActive
        boolean emailVerified
        boolean twoFactorEnabled
        string[] refreshTokenHashes
        string theme
    }
    PROJECT {
        ObjectId _id PK
        ObjectId client FK
        string title
        string description
        string status
        string priority
        string health
        number budget
        ObjectId[] members "embedded user + role"
        object deliverySignOff "embedded"
    }
    REQUIREMENT {
        ObjectId _id PK
        ObjectId project FK
        ObjectId createdBy FK
        string title
        string description
        string[] acceptanceCriteria
        string priority
        string type
        string status
        string reviewNote
        ObjectId changeRequestOf FK
        object[] versions "embedded"
        object[] attachments "embedded"
        ObjectId[] fileIds FK
    }
    TASK {
        ObjectId _id PK
        ObjectId project FK
        ObjectId requirement FK
        ObjectId assignee FK
        ObjectId reporter FK
        string title
        string status
        string priority
        number estimateHours
        Date dueDate
        number order
        object[] subtasks "embedded"
        object[] timeLogs "embedded"
        object clientReview "embedded"
        ObjectId linkedIssue FK
    }
    ISSUE {
        ObjectId _id PK
        ObjectId project FK
        ObjectId raisedBy FK
        ObjectId assignedTo FK
        string title
        string type
        string severity
        string status
        string stepsToReproduce
        ObjectId linkedTask FK
        object[] attachments "embedded"
        ObjectId[] fileIds FK
    }
    FILE {
        ObjectId _id PK
        ObjectId project FK
        ObjectId uploadedBy FK
        string name
        string originalName
        string mimeType
        number size
        string storagePath
        string folder
        boolean isInternal
        number version
        object[] versions "embedded"
    }
    COMMENT {
        ObjectId _id PK
        ObjectId project FK
        ObjectId author FK
        string entityType
        ObjectId entityId
        string text
        boolean isInternal
        ObjectId parent FK
        object[] reactions "embedded"
        object[] attachments "embedded"
        ObjectId[] fileIds FK
    }
    NOTIFICATION {
        ObjectId _id PK
        ObjectId user FK
        ObjectId project FK
        string type
        string message
        string link
        boolean isRead
    }
    ACTIVITYLOG {
        ObjectId _id PK
        ObjectId project FK
        ObjectId actor FK
        string action
        string entityType
        ObjectId entityId
        object meta
    }
    CONTACT_MESSAGE {
        ObjectId _id PK
        string name
        string email
        string subject
        string message
        string status
        string ip
        string userAgent
    }
    PASSWORD_RESET {
        ObjectId _id PK
        ObjectId userId FK
        string email
        string otpHash
        Date expiresAt "TTL"
        number attempts
    }
    EMAIL_VERIFICATION {
        ObjectId _id PK
        ObjectId user FK
        string email UK
        string otpHash
        Date expiresAt "TTL"
        number attempts
    }
    EMAIL_JOB {
        ObjectId _id PK
        string to
        string subject
        string status
        number attempts
        Date nextAttemptAt
    }
```

### 4.4 Relationship Reference

| Relationship | Cardinality | Implementation |
| --- | --- | --- |
| User → Project (owner) | `1:M` | `Project.client → User._id` |
| User ↔ Project (membership) | `M:N` | `Project.members[] = { user, role }` |
| Project → Requirement | `1:M` | `Requirement.project → Project._id` |
| Project → Task | `1:M` | `Task.project → Project._id` |
| Project → Issue | `1:M` | `Issue.project → Project._id` |
| Project → File | `1:M` | `File.project → Project._id` |
| Project → Comment | `1:M` | `Comment.project → Project._id` |
| Project → ActivityLog | `1:M` | `ActivityLog.project → Project._id` |
| Project → Notification | `1:M` | `Notification.project → Project._id` |
| Requirement → Task | `1:M` | `Task.requirement → Requirement._id` (nullable) |
| Requirement → Requirement | `1:1` (optional) | `Requirement.changeRequestOf → Requirement._id` |
| Issue ↔ Task | `1:1` | `Issue.linkedTask` and `Task.linkedIssue` |
| Requirement/Issue/Comment ↔ File | `M:N` | `fileIds: ObjectId[]` |
| Comment → Comment | `1:M` | `Comment.parent → Comment._id` |
| Comment → any entity | Polymorphic `M:1` | `entityType` + `entityId` |
| User → PasswordReset | `1:M` (one active by email) | `PasswordReset.userId`, unique `email` |
| User → EmailVerification | `1:1` | unique `user`, unique `email` |
| EmailJob | Standalone queue | Created by services, consumed by worker |

### 4.5 Notes for Drawing the ER Diagram

1. Place `USER` at the centre; draw ownership and membership links to `PROJECT`.
2. Group `REQUIREMENT`, `TASK`, `ISSUE`, `FILE`, `COMMENT` under `PROJECT`.
3. Show `REQUIREMENT → TASK` and `ISSUE → TASK` with distinct labels.
4. Mark embedded documents (`members`, `versions`, `timeLogs`, `clientReview`,
   `deliverySignOff`) with a dashed border or “embedded” note.
5. Mark `COMMENT` as polymorphic and explain `entityType + entityId`.
6. Label every foreign-key arrow with the source field, e.g. `assignee → User._id`.
7. Add a note on `isInternal`: *never returned to clients*.
8. Include a legend for `PK`, `FK`, `UK`, `embedded` and `TTL`.
9. Keep auth-support collections (`PASSWORD_RESET`, `EMAIL_VERIFICATION`, `EMAIL_JOB`)
   visually separate from delivery entities; they are infrastructure, not domain data.

---

## 5. Data Flow Diagram (DFD)

### 5.1 Zero Level DFD

The whole platform as one process with external entities and data stores:

```mermaid
flowchart LR
    CLIENT[Client] -->|project, requirement, issue, comment, file, sign-off| P0((0.0 DevPortal))
    PM[PM] -->|review, task, assign, triage, member| P0
    DEV[Developer] -->|task update, time log, comment, file| P0
    ADMIN[Admin] -->|user, role, 2FA reset, contact status, delete| P0
    VISITOR[Visitor] -->|contact message| P0

    P0 -->|login, dashboard, progress, notifications| CLIENT
    P0 -->|review queue, workload, alerts| PM
    P0 -->|assigned tasks, updates| DEV
    P0 -->|user lists, audit, triage queue| ADMIN
    P0 -->|public pages, enquiry acknowledgement| VISITOR

    P0 -->|identity, roles, sessions| D1[(D1 Users)]
    P0 -->|projects, members, sign-off| D2[(D2 Projects)]
    P0 -->|requirements, tasks, issues| D3[(D3 Delivery)]
    P0 -->|comments, files, versions| D4[(D4 Collaboration)]
    P0 -->|notifications, activity, email queue| D5[(D5 Signals)]
    P0 -->|contact messages| D6[(D6 Contact)]
    P0 -->|reset/verification OTPs| D7[(D7 Auth Tokens)]

    D1 --> P0
    D2 --> P0
    D3 --> P0
    D4 --> P0
    D5 --> P0
    D6 --> P0
    D7 --> P0
```

**Level-0 checklist:**

- Exactly one process bubble: `0.0 DevPortal`.
- External entities: Client, PM, Developer, Admin, Visitor.
- Data stores D1–D7 shown as cylinders; arrows labelled with the data exchanged.
- Return arrows show reads as well as writes.
- Internal process numbering belongs to Level 1, not here.

### 5.2 One Level DFD (Admin, PM, Developer, Client)

```mermaid
flowchart TD
    C[Client] --> P1[1.0 Client Workspace]
    PM[PM] --> P2[2.0 PM Workspace]
    D[Developer] --> P3[3.0 Developer Workspace]
    A[Admin] --> P4[4.0 Admin Workspace]
    V[Visitor] --> P5[5.0 Public Contact]

    P1 --> D2[(D2 Projects)]
    P1 --> D3[(D3 Delivery)]
    P1 --> D4[(D4 Collaboration)]
    P1 --> D5[(D5 Signals)]

    P2 --> D3
    P2 --> D2
    P2 --> D1[(D1 Users)]
    P2 --> D5

    P3 --> D3
    P3 --> D4
    P3 --> D5

    P4 --> D1
    P4 --> D2
    P4 --> D5
    P4 --> D6[(D6 Contact)]

    P5 --> D6

    S[6.0 Shared Services: Auth, RBAC, Validation, Search, Jobs] --> D1
    S --> D3
    S --> D5
    S --> D7[(D7 Auth Tokens)]
    P1 --> S
    P2 --> S
    P3 --> S
    P4 --> S
```

#### 5.2.1 One Level DFD — Client

| Flow | From | Process | To / Store | Data |
| --- | --- | --- | --- | --- |
| C1 | Client | 1.1 Register / verify email | D1, D7 | name, email, password, OTP |
| C2 | Client | 1.2 Create project | D2 | title, description, priority, dates, budget, tags |
| C3 | Client | 1.3 Draft / submit requirement | D3 | title, description, acceptance criteria, attachments |
| C4 | Client | 1.4 Review delivered task | D3 | `approved` or `changes_requested` + note |
| C5 | Client | 1.5 Raise issue | D3 | type, severity, description, steps, attachments |
| C6 | Client | 1.6 Comment / upload file | D4 | non-internal text, file metadata, private path |
| C7 | Client | 1.7 Sign off delivery | D2, D5 | signedBy, signedAt, rating, note, feedback |
| C8 | Client | 1.8 Read progress | D2, D3, D4 | dashboard, tasks, issues, activity, files |

#### 5.2.2 One Level DFD — PM

| Flow | From | Process | To / Store | Data |
| --- | --- | --- | --- | --- |
| P1 | PM | 2.1 Review requirement | D3, D5 | status, review note, activity, notification |
| P2 | PM | 2.2 Create / assign task | D3, D5 | task, assignee, priority, estimate, due date |
| P3 | PM | 2.3 Triage issue | D3, D5 | status, assignedTo, resolution progress |
| P4 | PM | 2.4 Convert issue to task | D3, D5 | `linkedIssue`, `linkedTask`, activity |
| P5 | PM | 2.5 Manage members | D2, D1 | membership add/remove, socket revocation |
| P6 | PM | 2.6 Archive project | D2, D5 | status `archived`, activity |
| P7 | PM | 2.7 Monitor delivery | D3, D5 | workload, aging, health, hours |

#### 5.2.3 One Level DFD — Developer

| Flow | From | Process | To / Store | Data |
| --- | --- | --- | --- | --- |
| D1 | Developer | 3.1 View assigned tasks | D3 | filtered task list |
| D2 | Developer | 3.2 Update task | D3, D5 | status, subtasks, labels, order, activity |
| D3 | Developer | 3.3 Log time | D3, D5 | hours (0.25–24), note, date |
| D4 | Developer | 3.4 Comment / mention | D4, D5 | comment, mentions, reactions, notification |
| D5 | Developer | 3.5 Upload file | D4 | file metadata, version, private path |
| D6 | Developer | 3.6 Read notifications | D5 | unread list, mark-read |

#### 5.2.4 One Level DFD — Admin

| Flow | From | Process | To / Store | Data |
| --- | --- | --- | --- | --- |
| A1 | Admin | 4.1 Manage users | D1 | create user, role, active status |
| A2 | Admin | 4.2 Reset 2FA | D1, D7 | clear secrets, backup codes, challenges, sessions |
| A3 | Admin | 4.3 Triage contact messages | D6 | status `new`/`read`/`resolved` |
| A4 | Admin | 4.4 View reports / activity | D2, D3, D5 | counts, health, audit trail |
| A5 | Admin | 4.5 Delete project | D2, D3, D4, D5 | cascade delete + stored file removal |
| A6 | Admin | 4.6 Oversee any project | D2, D3, D4 | membership bypass without editing private data |

#### 5.2.5 One Level DFD — Public Visitor

| Flow | From | Process | To / Store | Data |
| --- | --- | --- | --- | --- |
| V1 | Visitor | 5.1 Open public pages | — | landing, About, Contact content |
| V2 | Visitor | 5.2 Submit enquiry | D6 | name, email, subject, message, honeypot, ip/userAgent |
| V3 | Visitor | 5.3 Request password reset | D1, D7 | email, hashed OTP |
| V4 | Visitor | 5.4 Register | D1, D7 | account, verification OTP |

**Level-1 checklist:**

- Number processes `1.0`–`6.0`; sub-flows as `1.1`, `2.1`, etc.
- Keep store names identical to Level 0 (balancing rule).
- Show shared auth/RBAC/validation as a common process used by all roles.
- Show notification and activity output from every write process.
- Client arrows must never point directly at internal-only data.

---

## 6. Data Dictionary

### 6.1 Table Names and Purpose

In MongoDB terms these are **collections**; the report keeps the “table” wording.

| # | Collection | Purpose |
| --- | --- | --- |
| 1 | `users` | Identity, role, profile, preferences, theme, refresh sessions, 2FA state |
| 2 | `projects` | Client-owned project, members, status, priority, budget, health, sign-off |
| 3 | `requirements` | Client requirements with versions, acceptance criteria and review state |
| 4 | `tasks` | Work items with assignment, subtasks, time logs and client review |
| 5 | `issues` | Bugs, questions, change requests and feedback with severity/status |
| 6 | `files` | Private project file metadata, folder, internal flag and versions |
| 7 | `comments` | Polymorphic discussion threads on projects/requirements/tasks/issues |
| 8 | `notifications` | Per-user in-app notification with type, message, link and read flag |
| 9 | `activitylogs` | Project-scoped audit events with actor, action, entity and metadata |
| 10 | `contactmessages` | Public enquiry with status, request metadata and timestamps |
| 11 | `passwordresets` | Single-use hashed reset OTP with expiry and attempt counter |
| 12 | `emailverifications` | Single-use hashed verification OTP per user/email |
| 13 | `emailjobs` | Durable outbound-mail queue with retries and error state |

### 6.2 Table Structures (Fields, Types, Keys)

**Conventions**

- `_id` is the MongoDB `ObjectId` primary key unless stated otherwise.
- `ObjectId → X` denotes a Mongoose `ref` foreign key.
- `select:false` fields are excluded from queries by default and must be requested
  explicitly (secrets, hashes, private storage paths).
- Embedded subdocuments use `_id: false` and are shown with dot notation
  (`members.user`, `deliverySignOff.rating`).
- `createdAt`/`updatedAt` are added by Mongoose `timestamps` unless a custom form is noted.
- Enum values are enforced twice: Zod at the API boundary and Mongoose `enum` at the
  model layer.
- Text indexes support search; TTL indexes delete expired OTP documents automatically.
- No `any` types are used in domain models; statuses are literal unions generated from
  `as const` arrays.

### 6.3 All Table Structures

#### 6.3.1 User (`users`)

| Field | Type | Required | Default | Key | Description |
| --- | --- | --- | --- | --- | --- |
| `_id` | ObjectId | auto | — | PK | User identifier |
| `name` | String(2–80) | Yes | — | — | Display name |
| `email` | String | Yes | — | UK | Lowercase login email |
| `passwordHash` | String | Yes | — | select:false | bcrypt hash, 12 rounds |
| `role` | Enum | Yes | `client` | — | `admin`/`pm`/`developer`/`client` |
| `avatar` | String ≤2048 | No | `null` | — | Avatar URL or internal reference |
| `avatarStoragePath` | String ≤1000 | No | `null` | select:false | Private avatar file path |
| `avatarMimeType` | String ≤100 | No | `null` | select:false | `image/png` or `image/jpeg` |
| `jobTitle` | String ≤120 | No | `null` | — | Work title |
| `company` | String ≤120 | No | `null` | — | Company |
| `location` | String ≤120 | No | `null` | — | Location |
| `bio` | String ≤1000 | No | `null` | — | Short biography |
| `skills` | String[] | No | `[]` | — | Skill tags |
| `website` | String ≤2048 | No | `null` | — | Personal website |
| `github` | String ≤200 | No | `null` | — | GitHub handle or URL |
| `linkedin` | String ≤200 | No | `null` | — | LinkedIn handle or URL |
| `isActive` | Boolean | Yes | `true` | — | Inactive users receive `401` |
| `emailVerified` | Boolean | Yes | `true` (seeded/admin-created) | — | Self-registration sets `false` |
| `notificationPrefs` | Embedded | Yes | all `true` | — | `emailOnAssignment`, `emailOnMention`, `emailOnStatusChange`, `emailOnReminder` |
| `theme` | Enum | Yes | `light` | — | `light`/`dark` |
| `refreshTokenHash` | String | No | `null` | select:false | Legacy single-session hash |
| `refreshTokenHashes` | String[] ≤10 | No | `[]` | select:false | Independent device sessions |
| `twoFactorEnabled` | Boolean | Yes | `false` | — | TOTP enabled flag |
| `twoFactorSecret` | String | No | `null` | select:false | Encrypted TOTP secret |
| `twoFactorPendingSecret` | String | No | `null` | select:false | Temporary setup secret |
| `twoFactorPendingExpiresAt` | Date | No | `null` | select:false | Setup expiry |
| `backupCodes` | String[] | No | `[]` | select:false | Hashed one-time codes |
| `backupCodesGeneratedAt` | Date | No | `null` | select:false | Generation time |
| `twoFactorChallengeHash` | String | No | `null` | select:false | Short-lived login challenge |
| `twoFactorChallengeExpiresAt` | Date | No | `null` | select:false | Challenge expiry |
| `twoFactorChallengeAttempts` | Number | Yes | `0` | select:false | Wrong-code counter |
| `createdAt` | Date | auto | — | — | Creation timestamp |
| `updatedAt` | Date | auto | — | — | Last update timestamp |

#### 6.3.2 Project (`projects`)

| Field | Type | Required | Default | Key | Description |
| --- | --- | --- | --- | --- | --- |
| `_id` | ObjectId | auto | — | PK | Project identifier |
| `title` | String(3–120) | Yes | — | text index | Project title |
| `description` | String(10–5000) | Yes | — | text index | Project brief |
| `client` | ObjectId → User | Yes | — | FK, index | Owning client |
| `status` | Enum | Yes | `draft` | index | `draft`/`submitted`/`in_review`/`active`/`on_hold`/`completed`/`archived` |
| `priority` | Enum | Yes | `medium` | — | `low`/`medium`/`high`/`critical` |
| `members` | Embedded[] | No | `[]` | index on `members.user` | `{ user: ObjectId → User, role: UserRole }`, `_id:false` |
| `startDate` | Date | No | `null` | — | Planned start |
| `dueDate` | Date | No | `null` | — | Planned delivery |
| `tags` | String[] | No | `[]` | — | Searchable labels |
| `budget` | Number ≥0 | No | `0` | — | Project budget |
| `health` | Enum | Yes | `on_track` | — | `on_track`/`at_risk`/`off_track` |
| `deliverySignOff.signedBy` | ObjectId → User | No | `null` | FK | Client who signed |
| `deliverySignOff.signedAt` | Date | No | `null` | — | Sign-off time |
| `deliverySignOff.note` | String ≤1000 | No | `''` | — | Sign-off note |
| `deliverySignOff.rating` | Number 1–5 | No | `null` | — | Client rating |
| `deliverySignOff.feedback` | String ≤2000 | No | `''` | — | Client feedback |
| `createdAt`, `updatedAt` | Date | auto | — | — | Timestamps |

#### 6.3.3 Requirement (`requirements`)

| Field | Type | Required | Default | Key | Description |
| --- | --- | --- | --- | --- | --- |
| `_id` | ObjectId | auto | — | PK | Requirement identifier |
| `project` | ObjectId → Project | Yes | — | FK, index | Parent project |
| `title` | String(3–160) | Yes | — | text index | Requirement title |
| `description` | String ≤20000 | Yes | — | text index | Rich description (sanitised) |
| `acceptanceCriteria` | String[] | No | `[]` | text index | Definition of done |
| `priority` | Enum | Yes | `should` | — | MoSCoW: `must`/`should`/`could`/`wont` |
| `type` | Enum | Yes | `functional` | — | `functional`/`non_functional` |
| `status` | Enum | Yes | `draft` | index | `draft`/`submitted`/`under_review`/`clarification`/`approved`/`rejected` |
| `versions` | Embedded[] | No | `[]` | — | `{ title, description, editedBy, editedAt }`, `_id:false` |
| `attachments` | Embedded[] | No | `[]` | — | `{ name, http(s) url, mimeType, size, uploadedBy, uploadedAt }` |
| `fileIds` | ObjectId[] → File | No | `[]` | FK | Linked private files |
| `createdBy` | ObjectId → User | Yes | — | FK | Author |
| `reviewNote` | String ≤2000 | No | `''` | — | PM review comment |
| `changeRequestOf` | ObjectId → Requirement | No | `null` | FK, index | Parent requirement |
| `createdAt`, `updatedAt` | Date | auto | — | — | Timestamps |

#### 6.3.4 Task (`tasks`)

| Field | Type | Required | Default | Key | Description |
| --- | --- | --- | --- | --- | --- |
| `_id` | ObjectId | auto | — | PK | Task identifier |
| `project` | ObjectId → Project | Yes | — | FK, index | Parent project |
| `requirement` | ObjectId → Requirement | No | `null` | FK, index | Source requirement |
| `title` | String(3–160) | Yes | — | text index | Task title |
| `description` | String ≤20000 | No | `''` | text index | Details |
| `assignee` | ObjectId → User | No | `null` | FK, index | Assigned developer |
| `reporter` | ObjectId → User | Yes | — | FK | Creator |
| `status` | Enum | Yes | `todo` | index | `todo`/`in_progress`/`in_review`/`blocked`/`done` |
| `priority` | Enum | Yes | `medium` | — | `low`/`medium`/`high`/`critical` |
| `estimateHours` | Number 0–10000 | No | `0` | — | Estimate |
| `dueDate` | Date | No | `null` | — | Deadline |
| `labels` | String[] | No | `[]` | text index | Labels |
| `order` | Number ≥0 | Yes | `0` | compound index | Board position |
| `subtasks` | Embedded[] | No | `[]` | — | `{ title, done }`, `_id:false` |
| `timeLogs` | Embedded[] | No | `[]` | — | `{ user, hours 0.25–24, note, date }` |
| `clientReview.status` | Enum | Yes | `pending` | — | `pending`/`approved`/`changes_requested` |
| `clientReview.note` | String ≤2000 | No | `''` | — | Client note |
| `clientReview.by` | ObjectId → User | No | `null` | FK | Reviewer |
| `clientReview.at` | Date | No | `null` | — | Review time |
| `linkedIssue` | ObjectId → Issue | No | `null` | FK, index | Converted issue |
| `createdAt`, `updatedAt` | Date | auto | — | — | Timestamps |

#### 6.3.5 Issue (`issues`)

| Field | Type | Required | Default | Key | Description |
| --- | --- | --- | --- | --- | --- |
| `_id` | ObjectId | auto | — | PK | Issue identifier |
| `project` | ObjectId → Project | Yes | — | FK, index | Parent project |
| `title` | String(3–160) | Yes | — | text index | Issue title |
| `description` | String(10–20000) | Yes | — | text index | Details |
| `type` | Enum | Yes | `bug` | — | `bug`/`question`/`change_request`/`feedback` |
| `severity` | Enum | Yes | `medium` | index | `low`/`medium`/`high`/`critical` |
| `status` | Enum | Yes | `open` | index | `open`/`in_discussion`/`in_progress`/`resolved`/`closed`/`reopened` |
| `stepsToReproduce` | String ≤10000 | No | `''` | — | Reproduction steps |
| `raisedBy` | ObjectId → User | Yes | — | FK | Reporter |
| `assignedTo` | ObjectId → User | No | `null` | FK, index | Assignee |
| `attachments` | Embedded[] | No | `[]` | — | `{ name, http(s) url, mimeType, size }` |
| `fileIds` | ObjectId[] → File | No | `[]` | FK | Linked private files |
| `linkedTask` | ObjectId → Task | No | `null` | FK, index | Converted task |
| `createdAt`, `updatedAt` | Date | auto | — | — | Timestamps |

#### 6.3.6 File (`files`)

| Field | Type | Required | Default | Key | Description |
| --- | --- | --- | --- | --- | --- |
| `_id` | ObjectId | auto | — | PK | File identifier |
| `project` | ObjectId → Project | Yes | — | FK, index | Parent project |
| `name` | String ≤300 | Yes | — | text index | Display name |
| `originalName` | String ≤300 | Yes | — | text index | Uploader filename |
| `mimeType` | String ≤120 | Yes | — | — | Validated MIME |
| `size` | Number ≤25 MB | Yes | — | — | Byte size |
| `storagePath` | String ≤1000 | Yes | — | select:false | Private disk path |
| `folder` | Enum | Yes | `other` | index | `requirements`/`designs`/`deliverables`/`contracts`/`other` |
| `uploadedBy` | ObjectId → User | Yes | — | FK | Uploader |
| `isInternal` | Boolean | Yes | `false` | index | Hidden from clients |
| `version` | Number ≥1 | Yes | `1` | — | Current version |
| `versions` | Embedded[] | No | `[]` | — | `{ storagePath, size, uploadedBy, uploadedAt }` |
| `createdAt`, `updatedAt` | Date | auto | — | — | Timestamps |

#### 6.3.7 Comment (`comments`)

| Field | Type | Required | Default | Key | Description |
| --- | --- | --- | --- | --- | --- |
| `_id` | ObjectId | auto | — | PK | Comment identifier |
| `project` | ObjectId → Project | Yes | — | FK, index | Scope |
| `entityType` | Enum | Yes | — | compound index | `project`/`requirement`/`task`/`issue` |
| `entityId` | ObjectId | Yes | — | compound index | Polymorphic target |
| `author` | ObjectId → User | Yes | — | FK | Commenter |
| `text` | String ≤10000 | Yes | — | — | Sanitised rich text |
| `mentions` | ObjectId[] → User | No | `[]` | FK | Mentioned users |
| `parent` | ObjectId → Comment | No | `null` | FK, index | Thread parent |
| `isInternal` | Boolean | Yes | `false` | — | Hidden from clients |
| `reactions` | Embedded[] | No | `[]` | — | `{ emoji ≤16, users: ObjectId[] }` |
| `attachments` | Embedded[] | No | `[]` | — | `{ name, http(s) url, mimeType, size }` |
| `fileIds` | ObjectId[] → File | No | `[]` | FK | Linked files |
| `editedAt` | Date | No | `null` | — | Last edit |
| `createdAt`, `updatedAt` | Date | auto | — | — | Timestamps |

#### 6.3.8 Notification (`notifications`)

| Field | Type | Required | Default | Key | Description |
| --- | --- | --- | --- | --- | --- |
| `_id` | ObjectId | auto | — | PK | Notification identifier |
| `user` | ObjectId → User | Yes | — | FK, compound index | Recipient |
| `project` | ObjectId → Project | Yes | — | FK | Context |
| `type` | Enum | Yes | — | — | `task_assigned`/`mention`/`requirement_status_changed`/`issue_status_changed`/`task_client_review`/`project_status_changed`/`task_due_reminder`/`task_overdue` |
| `message` | String ≤500 | Yes | — | — | Human-readable text |
| `link` | String ≤1000 | Yes | — | — | Frontend route |
| `isRead` | Boolean | Yes | `false` | compound index | Read flag |
| `createdAt`, `updatedAt` | Date | auto | — | — | Timestamps |

#### 6.3.9 ActivityLog (`activitylogs`)

| Field | Type | Required | Default | Key | Description |
| --- | --- | --- | --- | --- | --- |
| `_id` | ObjectId | auto | — | PK | Activity identifier |
| `project` | ObjectId → Project | Yes | — | FK, index | Scope |
| `actor` | ObjectId → User | Yes | — | FK | Who performed the action |
| `action` | Enum (27 values) | Yes | — | — | `project_created`, `task_status_changed`, `issue_converted_to_task`, etc. |
| `entityType` | Enum | Yes | — | — | `project`/`member`/`status`/`requirement`/`task`/`comment`/`issue` |
| `entityId` | ObjectId | No | `null` | — | Affected entity |
| `meta` | Mixed | No | `{}` | — | Additional context |
| `createdAt` | Date | auto | — | — | No `updatedAt` for audit rows |

#### 6.3.10 ContactMessage (`contactmessages`)

| Field | Type | Required | Default | Key | Description |
| --- | --- | --- | --- | --- | --- |
| `_id` | ObjectId | auto | — | PK | Message identifier |
| `name` | String(2–80) | Yes | — | — | Sender name |
| `email` | String ≤254 | Yes | — | — | Lowercase sender email |
| `subject` | String(3–150) | Yes | — | — | Subject |
| `message` | String(10–2000) | Yes | — | — | Sanitised message |
| `status` | Enum | Yes | `new` | compound index | `new`/`read`/`resolved` |
| `ip` | String ≤100 | Yes | — | — | Request IP (admin-only) |
| `userAgent` | String ≤500 | Yes | — | — | Browser metadata (admin-only) |
| `createdAt`, `updatedAt` | Date | auto | — | — | Timestamps |

#### 6.3.11 PasswordReset (`passwordresets`)

| Field | Type | Required | Default | Key | Description |
| --- | --- | --- | --- | --- | --- |
| `_id` | ObjectId | auto | — | PK | Reset request identifier |
| `userId` | ObjectId → User | Yes | — | FK, index | Account |
| `email` | String | Yes | — | UK | Normalised email |
| `otpHash` | String | Yes | — | select:false | bcrypt hash of 6-digit OTP |
| `expiresAt` | Date | Yes | — | TTL index | 10-minute expiry; auto-deleted |
| `attempts` | Number ≥0 | Yes | `0` | — | Locked at 5 |
| `lastSentAt` | Date | Yes | now | — | 60-second resend cooldown |
| `createdAt` | Date | auto | — | — | Creation time |

#### 6.3.12 EmailVerification (`emailverifications`)

| Field | Type | Required | Default | Key | Description |
| --- | --- | --- | --- | --- | --- |
| `_id` | ObjectId | auto | — | PK | Verification identifier |
| `user` | ObjectId → User | Yes | — | UK, index | Account |
| `email` | String | Yes | — | UK, index | Verified address |
| `otpHash` | String | Yes | — | select:false | Hashed 6-digit code |
| `expiresAt` | Date | Yes | — | TTL index | 10-minute expiry |
| `attempts` | Number ≥0 | Yes | `0` | — | Wrong-code counter |
| `lastSentAt` | Date | Yes | — | — | Resend cooldown |
| `createdAt`, `updatedAt` | Date | auto | — | — | Timestamps |

#### 6.3.13 EmailJob (`emailjobs`)

| Field | Type | Required | Default | Key | Description |
| --- | --- | --- | --- | --- | --- |
| `_id` | ObjectId | auto | — | PK | Job identifier |
| `to` | String ≤320 | Yes | — | — | Recipient |
| `subject` | String ≤300 | Yes | — | — | Subject |
| `text` | String ≤100000 | Yes | — | — | Plain-text body |
| `html` | String ≤500000 | Yes | — | — | HTML body |
| `status` | Enum | Yes | `pending` | compound index | `pending`/`processing`/`sent`/`failed` |
| `attempts` | Number ≥0 | Yes | `0` | — | Delivery attempts |
| `maxAttempts` | Number ≥1 | Yes | `5` | — | Retry cap |
| `nextAttemptAt` | Date | Yes | now | compound index | Backoff schedule |
| `lastError` | String ≤2000 | No | `null` | — | Last SMTP error |
| `sentAt` | Date | No | `null` | — | Successful delivery time |
| `createdAt`, `updatedAt` | Date | auto | — | — | Timestamps |

### 6.4 Enum Reference

| Enum | Values |
| --- | --- |
| `UserRole` | `admin`, `pm`, `developer`, `client` |
| `UserTheme` | `light`, `dark` |
| `ProjectStatus` | `draft`, `submitted`, `in_review`, `active`, `on_hold`, `completed`, `archived` |
| `ProjectPriority` | `low`, `medium`, `high`, `critical` |
| `ProjectHealth` | `on_track`, `at_risk`, `off_track` |
| `RequirementStatus` | `draft`, `submitted`, `under_review`, `clarification`, `approved`, `rejected` |
| `RequirementPriority` | `must`, `should`, `could`, `wont` |
| `RequirementType` | `functional`, `non_functional` |
| `TaskStatus` | `todo`, `in_progress`, `in_review`, `blocked`, `done` |
| `TaskPriority` | `low`, `medium`, `high`, `critical` |
| `TaskClientReviewStatus` | `pending`, `approved`, `changes_requested` |
| `IssueType` | `bug`, `question`, `change_request`, `feedback` |
| `IssueSeverity` | `low`, `medium`, `high`, `critical` |
| `IssueStatus` | `open`, `in_discussion`, `in_progress`, `resolved`, `closed`, `reopened` |
| `FileFolder` | `requirements`, `designs`, `deliverables`, `contracts`, `other` |
| `CommentEntityType` | `project`, `requirement`, `task`, `issue` |
| `NotificationType` | `task_assigned`, `mention`, `requirement_status_changed`, `issue_status_changed`, `task_client_review`, `project_status_changed`, `task_due_reminder`, `task_overdue` |
| `ActivityAction` | `project_created`, `project_updated`, `project_archived`, `delivery_signed_off`, `status_changed`, `member_added`, `member_removed`, `requirement_created`, `requirement_updated`, `requirement_status_changed`, `requirement_change_requested`, `task_created`, `task_updated`, `task_status_changed`, `task_deleted`, `task_time_logged`, `task_subtasks_updated`, `task_client_reviewed`, `comment_created`, `comment_updated`, `comment_deleted`, `comment_reacted`, `issue_created`, `issue_updated`, `issue_status_changed`, `issue_assigned`, `issue_converted_to_task` |
| `ContactStatus` | `new`, `read`, `resolved` |
| `EmailJobStatus` | `pending`, `processing`, `sent`, `failed` |

### 6.5 Index Summary

| Collection | Indexes |
| --- | --- |
| `users` | unique `email`; unique/index `user`+`email` on verification |
| `projects` | `client`, `members.user`, `status`, text on `title`+`description` |
| `requirements` | `project`; `(project, status)`, `(project, priority)`, `(project, type)`, `(project, createdAt)`, `changeRequestOf`; text on `title`+`description`+`acceptanceCriteria` |
| `tasks` | `project`; `(project, status, order)`, `assignee`, `requirement`; text on `title`+`description`+`labels` |
| `issues` | `project`; `(project, status, severity, createdAt)`, `assignedTo`, `linkedTask`; text on `title`+`description` |
| `files` | `project`; `(project, folder, createdAt)`, `(project, isInternal, createdAt)`; text on `originalName`+`name` |
| `comments` | `project`; `(entityType, entityId, createdAt)`, `parent` |
| `notifications` | `(user, isRead, createdAt)` |
| `activitylogs` | `(project, createdAt)` |
| `contactmessages` | `(status, createdAt)` |
| `passwordresets` | unique `email`; TTL `expiresAt` |
| `emailverifications` | unique `user`, unique `email`; TTL `expiresAt` |
| `emailjobs` | `(status, nextAttemptAt, createdAt)`, `(status, updatedAt)` |

---

## 7. Design

### 7.1 Screenshots

The repository does **not** commit screenshot images (they are environment-specific and
can leak personal data). The table below is the complete capture plan used for the
academic report. Take each screenshot from the running application, save it under
`docs/screenshots/`, and add the caption to the report.

| # | Screen | Route | Role | Suggested file | Caption |
| --- | --- | --- | --- | --- | --- |
| 1 | Landing page | `/` | Visitor | `01-landing.png` | Public hero, feature overview and role walkthrough |
| 2 | About page | `/about` | Visitor | `02-about.png` | Mission, tech stack and team placeholders |
| 3 | Contact page | `/contact` | Visitor | `03-contact.png` | Validated enquiry form with honeypot and contact details |
| 4 | Login | `/auth/login` | Visitor | `04-login.png` | Split-screen branded login with show/hide password |
| 5 | Register | `/auth/register` | Visitor | `05-register.png` | Registration with password-strength meter and inline errors |
| 6 | Forgot password | `/auth/forgot-password` | Visitor | `06-forgot.png` | Generic reset request screen |
| 7 | Verify OTP | `/auth/verify-otp` | Visitor | `07-verify-otp.png` | Six-box OTP entry with resend countdown |
| 8 | Reset password | `/auth/reset-password` | Visitor | `08-reset.png` | New password with confirm validation |
| 9 | Email verification | `/auth/verify-email` | Visitor | `09-verify-email.png` | Post-registration code verification |
| 10 | Two-factor challenge | `/auth/two-factor.png` | Visitor | `10-two-factor.png` | Authenticator code or backup code step |
| 11 | Dashboard | `/dashboard` | All signed-in | `11-dashboard.png` | Role-aware cards, charts and recent activity |
| 12 | Project list | `/projects` | All signed-in | `12-projects.png` | Status, health, priority and filters |
| 13 | Create project | `/projects/new` | Client/PM/Admin | `13-project-create.png` | Typed reactive form with validation |
| 14 | Project overview | `/projects/:id/overview` | Members | `14-project-overview.png` | Progress, team, health and sign-off state |
| 15 | Project activity | `/projects/:id/activity` | Members | `15-activity.png` | Audit trail with actor and timestamp |
| 16 | Requirement list | `/projects/:id/requirements` | Members | `16-requirements.png` | Review states, priorities and filters |
| 17 | Requirement detail | `/projects/:id/requirements/:id` | Members | `17-requirement-detail.png` | Version history, acceptance criteria and comments |
| 18 | Task board | `/projects/:id/tasks` | Members | `18-task-board.png` | Drag-and-drop board with assignee and review badges |
| 19 | Task dialog | `/projects/:id/tasks` | Members | `19-task-dialog.png` | Details, subtasks, time logs and client review |
| 20 | Issue list | `/projects/:id/issues` | Members | `20-issues.png` | Severity/status filters and conversion action |
| 21 | Issue detail | `/projects/:id/issues/:issueId` | Members | `21-issue-detail.png` | Steps, attachments and discussion |
| 22 | Files | `/projects/:id/files` | Members | `22-files.png` | Folder tree, internal badge and versions |
| 23 | Discussion | `/projects/:id/discussion` | Members | `23-discussion.png` | Threaded comments, mentions and reactions |
| 24 | Reports | `/projects/:id/reports` | Members | `24-reports.png` | Delivery report and PDF export |
| 25 | Global tasks | `/tasks` | All signed-in | `25-my-tasks.png` | Cross-project assigned work |
| 26 | Global issues | `/issues` | All signed-in | `26-all-issues.png` | Cross-project issue tracking |
| 27 | Global files | `/files` | All signed-in | `27-all-files.png` | Document library |
| 28 | Search | `/search` | All signed-in | `28-search.png` | Access-aware results across entity types |
| 29 | Notifications | `/notifications` | All signed-in | `29-notifications.png` | Read/unread notification centre |
| 30 | Profile | `/profile` | All signed-in | `30-profile.png` | Work details, social links, avatar and preferences |
| 31 | Security | `/profile/security` | All signed-in | `31-security.png` | 2FA setup, QR code and backup codes |
| 32 | Public developer profile | `/users/:id` | All signed-in | `32-developer-profile.png` | Public work profile and image viewer |
| 33 | Admin users | `/admin/users` | Admin | `33-admin-users.png` | Role, status and 2FA-reset controls |
| 34 | Contact messages | `/admin/contact-messages` | Admin | `34-admin-contact.png` | Triage queue with status changes |
| 35 | 403 / 404 | `/403`, unknown | All | `35-errors.png` | Friendly error pages |
| 36 | Mobile auth | `/auth/login` | Visitor | `36-mobile-auth.png` | Responsive header and form at 390 px width |

**Screenshot guidelines:**

1. Seed realistic demo data; avoid names like `test123` in the final report.
2. Hide tokens, cookies, private file paths and personal email addresses where possible.
3. Use 100% browser zoom and a consistent 1440 px width for desktop shots.
4. Capture one mobile shot per major flow to prove responsiveness.
5. Add a one-line caption explaining what each screenshot proves.

### 7.2 UI and Interaction Design

| Aspect | Design decision |
| --- | --- |
| **Framework** | Angular 22 standalone components, no NgModules |
| **Change detection** | `OnPush` on components; signals for local and shared state |
| **State** | Feature stores (`TaskStore`, `IssueStore`, `ProjectStore`, `RequirementStore`) using signals |
| **Routing** | Lazy-loaded feature routes; auth, guest, role, 2FA and password-reset guards |
| **Forms** | Typed reactive forms with inline validation and server-error mapping |
| **Layout** | Public shell (landing/about/contact) and authenticated main layout with sidebar navigation |
| **Charts** | `ng2-charts` + Chart.js for dashboard visualisations |
| **Rich text** | TipTap starter-kit with link and placeholder extensions |
| **Drag and drop** | Angular CDK for board ordering with optimistic update and rollback |
| **Realtime** | `socket.io-client` service with membership-aware rooms |
| **Theme** | Light/dark theme persisted per user (`theme` field), CSS variables |
| **Accessibility** | Labelled inputs, focus states, keyboard-closable dialogs, visible focus rings |
| **Responsiveness** | CSS grid/flex layouts, slim mobile auth header, collapsible navigation |
| **Feedback** | Loading skeletons, empty states, status badges, snackbars, confirm dialogs |

**Brand tokens (single source of truth in `frontend/src/assets/brand/brand-tokens.scss`):**

| Token | Light value | Purpose |
| --- | --- | --- |
| `--brand-blue` | `#2563eb` | Primary actions and links |
| `--brand-violet` | `#7c3aed` | Accent and gradients |
| `--brand-highlight` | `#bfdbfe` | Highlights and focus surfaces |
| `--brand-ink` | `#0f172a` (dark: `#f8fafc`) | Primary text |
| `--brand-soft` | `#7c3aed` (dark: `#c4b5fd`) | Secondary accents |
| `--brand-surface-dark` | `#0f172a` | Dark surfaces |

Changing a token and running `npm run icons` regenerates the SVG/PNG/ICO assets, so
branding stays consistent across favicon, PWA icons, Open Graph image and email logo.

### 7.3 Architecture Design

**Backend layers (strict dependency direction):**

```text
routes/        HTTP path, middleware chain, Zod validation wiring
controllers/   Request/response handling; no business logic
services/      Business rules, authorization decisions, aggregation, DTO shaping
models/        Mongoose schemas, enums, indexes, references
middleware/    auth, allow, projectAccess, entity access, validate, rateLimit, errors
sockets/       Socket.IO handshake, rooms, event emission
jobs/          node-cron jobs for reminders, overdue checks and project health
utils/         ApiError, asyncHandler, tokens, cookies, response envelope, TOTP, crypto
config/        env validation, database connection, multer configuration
```

**Request lifecycle:**

```text
HTTP request
  → helmet / cors / cookie-parser / json limit / mongo-sanitize / no-store
  → global API rate limiter
  → authenticate (verify JWT, reload user)
  → allow(roles) (optional)
  → validate({ params, query, body }) (Zod)
  → projectAccess / entity access (optional)
  → controller
  → service (business rules + DB)
  → { success, data, message } response
  → central error handler on failure
```

**Frontend structure:**

```text
core/       guards, interceptors, models, services, API envelope types
shared/     layout, brand components, dialogs, pipes, directives, utilities
features/   auth, dashboard, projects, requirements, tasks, issues,
            communication, files, reports, search, notifications,
            profile, admin, errors, landing, public
```

**API surface (grouped):**

| Group | Representative endpoints |
| --- | --- |
| Auth | `POST /api/auth/register`, `/login`, `/verify-email`, `/refresh`, `/logout`, `/forgot-password`, `/verify-otp`, `/reset-password`, `/two-factor/verify`, `/two-factor/resend` |
| Users | `GET/PATCH /api/users/me`, `POST /api/users/me/avatar`, `GET /api/users/:id`, admin role/status/2FA-reset routes |
| Projects | `GET/POST /api/projects`, `GET/PATCH/DELETE /api/projects/:id`, `/archive`, `/members`, `/status`, `/sign-off`, `/activity`, `/dashboard`, `/report.pdf` |
| Requirements | Nested under projects plus `PATCH /api/requirements/:id`, `/submit`, `/withdraw`, `/review`, `/change-request` |
| Tasks | Nested under projects plus `GET/PATCH/DELETE /api/tasks/:id`, `/move`, `/time-logs`, `/subtasks`, `/client-review` |
| Issues | Nested under projects plus `GET/PATCH /api/issues/:id`, `/status`, `/assign`, `/convert-to-task` |
| Comments | `GET/POST /api/comments`, `PATCH/DELETE /api/comments/:id`, `/reactions` |
| Files | `GET/POST /api/files`, `GET /api/files/:id/download`, `/versions`, `DELETE /api/files/:id` |
| Notifications | `GET /api/notifications`, `PATCH /api/notifications/:id/read`, `/read-all` |
| Reports/Dashboard | `GET /api/dashboard`, `/api/dashboard/pm`, project dashboards, PDF reports |
| Search | `GET /api/search?q=` with access filtering |
| Contact | `POST /api/contact`, admin `GET /api/contact`, `PATCH /api/contact/:id/status` |
| Health | `GET /api/health` |

The machine-readable contract lives in `docs/openapi.yaml` (OpenAPI 3.0).

### 7.4 Security Design

| Control | Implementation |
| --- | --- |
| Password storage | bcrypt, 12 rounds, `passwordHash` excluded from queries |
| Access tokens | JWT, 15 minutes, `type: access` claim checked |
| Refresh tokens | JWT, 7 days, httpOnly/SameSite/Secure (production) cookie, hashed at rest, rotated per session |
| Session cap | Up to 10 independent refresh hashes |
| Role freshness | Current role and `isActive` re-read from MongoDB on every authenticated request |
| Email verification | 6-digit OTP, bcrypt hash, 10-minute expiry, 5 attempts, resend cooldown |
| Password reset | Generic response, hashed OTP, 10-minute TTL document, 5 attempts, session invalidation |
| 2FA | TOTP with encrypted secret, QR setup, 10 hashed backup codes, short-lived challenge, attempt limit, admin reset |
| Authorization | Role gate + project membership + entity access + service ownership rules |
| Internal data | `isInternal` filtering for comments and files; public DTOs omit storage paths |
| Input validation | Zod body/query/params schemas; enum and length limits |
| NoSQL injection | `express-mongo-sanitize` plus Zod rejection of operator objects |
| XSS | `sanitize-html` for rich text; Angular escaping; Helmet CSP |
| Path traversal | `LocalDiskStorage.resolvePath` rejects paths outside the upload root |
| Upload safety | Extension + MIME allowlist, 25 MB, 20 files, per-user limit, private disk storage |
| Rate limiting | Global API 1000/15 min; login/register 20; OTP send/verify; reset; upload 60; search 120; contact 5 |
| Transport/headers | Helmet, CSP, `X-Content-Type-Options: nosniff`, `Referrer-Policy: no-referrer` |
| Caching | `Cache-Control: no-store` on all `/api` responses |
| Errors | Central handler, static 404, no stack traces or internal paths in responses |
| Audit | Activity log + user-admin actions |
| Secrets | Environment validation rejects placeholders/repeated values in production |

---

## 8. Testing

### 8.1 Testing Strategy (Unit, Integration, System)

| Level | What is tested | Tooling | Example |
| --- | --- | --- | --- |
| **Unit** | Pure functions, models, stores, components | Jest, Vitest/jsdom | `hashPassword`, TOTP validation, `TaskStore` rollback |
| **Integration** | Routes + middleware + services + database | Jest + supertest + `mongodb-memory-server` | Login → cookie → refresh; requirement approve → activity |
| **System** | Complete role-to-role delivery flow | Manual smoke + automated specs | Client creates → PM assigns → developer completes → client signs off |
| **Security** | RBAC, membership, injection, XSS, internal visibility | `security.test.ts`, route tests | Client cannot patch roles; internal comment hidden |
| **Realtime** | Socket rooms and membership revalidation | `socket.server.test.ts` | Removed member stops receiving room events |
| **Frontend** | Guards, interceptors, stores, services, forms, routes | Angular unit-test builder (Vitest) | `roleGuard` redirect; contact validation |
| **Regression** | Existing behaviour after changes | Full suites + CI | Branding/auth changes do not alter API contracts |

**Test commands:**

```bash
# Backend
cd backend
npm run build
npm test -- --coverage
npm audit

# Frontend
cd frontend
npm run build
npm test -- --watch=false
npm audit
```

Backend tests use an in-memory MongoDB, so no external database is required. Test mode
raises rate limits (except the contact limiter, which is intentionally tested at its real
limit).

### 8.2 Comprehensive Test Cases Table

The catalog below is the same set maintained in `TESTING.md`; it is reproduced here for
report completeness.

| ID | Area | Steps | Expected result | Automated coverage |
| --- | --- | --- | --- | --- |
| TC-01 | Auth | Log in with a valid seeded account. | `200`, access token in body, httpOnly refresh cookie, correct role. | `auth.test.ts` |
| TC-02 | Auth | Log in with a wrong password. | `401`, no access token issued. | `auth.test.ts` |
| TC-03 | Auth | Call `/refresh` with a valid refresh cookie. | New access token and rotated refresh cookie. | `auth.test.ts` |
| TC-04 | Auth | Deactivate a user, then call an authenticated route. | `401`; current `isActive` checked every request. | `security.test.ts` |
| TC-05 | RBAC | Client calls `PATCH /api/users/:id/role`. | `403`; admin-only. | `security.test.ts` |
| TC-06 | Projects | Client B requests project A by id. | `403`/`404`; membership enforced. | `project.service.test.ts` |
| TC-07 | Requirements | Client submits a draft, PM approves it. | `draft → submitted → under_review → approved`; activity logged. | `requirement.service.test.ts` |
| TC-08 | Requirements | Try to edit an approved requirement. | Edit rejected to protect approved scope. | `requirement.service.test.ts` |
| TC-09 | Requirements | Create a change request from an approved requirement. | New requirement stores `changeRequestOf`. | `requirement.service.test.ts` |
| TC-10 | Tasks | PM creates a task and assigns a developer. | Assignee stored; assignee notified. | `task.service.test.ts` |
| TC-11 | Tasks | Developer updates assigned then unassigned task. | Assigned succeeds; unassigned `403`. | `task.service.test.ts` |
| TC-12 | Tasks | Log `0.25` hours then `0` hours. | First accepted; second fails validation. | `task.service.test.ts` |
| TC-13 | Tasks | Move a task on the board; simulate failed save. | Order persists; Angular store rolls back. | `task.store.spec.ts` |
| TC-14 | Tasks | Client approves a delivered task. | `clientReview.status = approved`, `by`/`at` set. | `task.service.test.ts` |
| TC-15 | Issues | Client raises a bug; PM reviews it. | Auto-assigned to PM; status starts `open`. | `issue.routes.test.ts` |
| TC-16 | Issues | PM converts an issue into a task. | `linkedTask`/`linkedIssue` reference each other. | `issue.routes.test.ts` |
| TC-17 | Comments | PM writes internal comment; client lists comments. | Internal comment absent from client response. | `comment.routes.test.ts` |
| TC-18 | Comments | Mention a teammate in a comment. | Notification and realtime event sent. | `comment.routes.test.ts`, `socket.server.test.ts` |
| TC-19 | Files | Upload `.exe` and 26 MB PDF. | Both rejected by extension/MIME/size validation. | `file.routes.test.ts` |
| TC-20 | Files | Upload a new version of an existing PDF. | `version` increments; old versions retained. | `file.routes.test.ts` |
| TC-21 | Files | Mark a file internal, then list as client. | Internal file not returned. | `file.routes.test.ts` |
| TC-22 | Delivery | Client signs off a completed project with rating 4. | `deliverySignOff` stores signer, time, rating, feedback. | `sign-off.service.test.ts` |
| TC-23 | Security | Send `$where`/`$ne` operators in query params. | Rejected by Zod/mongo-sanitize. | `security.test.ts` |
| TC-24 | Security | Post rich text containing `<script>`. | Stored HTML sanitized before rendering. | `security.test.ts` |
| TC-25 | Profile | Update GitHub handle and full LinkedIn URL. | Both accepted; links render correctly. | `user.test.ts`, `profile.service.spec.ts` |
| TC-26 | Profile | Upload 2 MB PNG, then `.gif`. | PNG stored/served; `.gif` rejected. | `user.test.ts` |
| TC-27 | Profile | Paste `http(s)` avatar URL, save, open as another user. | External image shown; old file removed; broken image falls back to initials. | `user.test.ts`, `user-avatar.component.spec.ts` |
| TC-28 | Profile | Request another user's public profile. | Work/social fields returned; email/storage paths absent. | `user.test.ts` |
| TC-29 | Dashboards | Seed tasks, issues and time logs; load dashboards. | Counts, hours, workload and aging buckets match fixtures. | `dashboard.service.test.ts` |
| TC-30 | Frontend | Developer navigates to a PM-only route. | `roleGuard` redirects away. | `role.guard.spec.ts` |
| TC-31 | Search | Search projects, tasks, requirements with a keyword. | Only accessible documents returned. | `search.service.test.ts` |
| TC-32 | Notifications | Mark one then all notifications read. | Read flags update; unread count decreases. | `notification.routes.test.ts` |
| TC-33 | Avatar viewer | Open another profile and click picture. | Viewer opens; outside click/`Esc` closes. | Developer-profile component |
| TC-34 | Contact | Submit valid public message while signed out. | `201`, saved with `status: new`, ip/userAgent absent publicly. | `contact.routes.test.ts` |
| TC-35 | Contact | Submit invalid name/email/subject/message. | `422` with field details; nothing saved. | `contact.routes.test.ts` |
| TC-36 | Contact | Fill honeypot, then submit `<script>`. | Honeypot `201` without save; real text sanitized. | `contact.routes.test.ts` |
| TC-37 | Contact | POST six messages from same IP in 15 minutes. | First five succeed; sixth `429`. | `contact.routes.test.ts` |
| TC-38 | Contact | Admin lists `?status=new` and patches one resolved. | Paginated data; status persists with metadata. | `contact.routes.test.ts` |
| TC-39 | Contact | Non-admin calls list/status endpoints. | Both `403`. | `contact.routes.test.ts` |
| TC-40 | Contact form | Submit empty/short Angular form. | Inline errors; no HTTP request sent. | `contact.component.spec.ts` |
| TC-41 | Contact form | Submit valid data; simulate server failure. | Success resets form; failure keeps values and shows error snackbar. | `contact.component.spec.ts` |
| TC-42 | Public pages | Open `/about` and `/contact` signed out. | Both render in public shell; no auth redirect. | `public.routes.spec.ts` |
| TC-43 | Password reset | Request OTP for a known email, inspect database. | `200` generic response; hashed OTP, 10-minute expiry, `attempts: 0`. | `auth.test.ts` |
| TC-44 | Password reset | Verify OTP, reset password, reuse old cookie/password. | Reset succeeds; old refresh `401`; old password fails. | `auth.test.ts` |
| TC-45 | Password reset | Enter wrong OTP five times. | First four `400`; fifth `429`; OTP deleted. | `auth.test.ts` |
| TC-46 | Password reset | Resend immediately, then after 60 seconds. | Immediate `429`; after cooldown new OTP issued. | `auth.test.ts` |
| TC-47 | Password reset | Make mail transport fail. | API returns `502`; no orphan reset document. | `auth.test.ts` |
| TC-48 | Two-factor | Load security settings for a new user. | Disabled, zero backup codes, no pending setup. | `twoFactor.test.ts` |
| TC-49 | Two-factor setup | Start setup, wrong code, then current code. | QR data URL returned; wrong rejected; correct enables 2FA + 10 codes. | `twoFactor.test.ts` |
| TC-50 | Two-factor login | Log in with correct password for 2FA user. | `twoFactorRequired` + challenge token; no access token/cookie. | `twoFactor.test.ts` |
| TC-51 | Two-factor login | Submit current code for valid challenge. | Login completes; challenge cannot be reused. | `twoFactor.test.ts` |
| TC-52 | Two-factor login | Use a backup code twice. | First succeeds; consumed code rejected. | `twoFactor.test.ts` |
| TC-53 | Two-factor login | Submit wrong code five times. | First four `400`; fifth `429`; challenge invalidated. | `twoFactor.test.ts` |
| TC-54 | Two-factor settings | Disable 2FA with wrong password, then correct password + code. | Wrong `401`; correct disables 2FA; next login skips challenge. | `twoFactor.test.ts` |
| TC-55 | Email verification | Register, read queued code, verify. | No tokens at registration; verification returns token + cookie and sets `emailVerified`. | `auth.test.ts` |
| TC-56 | Email verification | Log in before verifying; request another code. | Login `403`; resend `200` and replaces code. | `auth.test.ts` |
| TC-57 | Sessions | Log in from two clients, refresh both, log out one. | Both refresh independently; logout leaves other valid. | `auth.test.ts` |
| TC-58 | 2FA recovery | Admin resets 2FA with secret, codes and sessions. | Flag false, secrets/challenges/codes cleared, sessions revoked. | `user.test.ts` |
| TC-59 | Projects | Archive an active project as PM. | Status `archived`; requirements/tasks/files remain. | Manual |
| TC-60 | Projects | Admin permanently deletes a project with related data. | `deleted: true`; related collections and stored files removed. | Manual |
| TC-61 | Email queue | Make SMTP unavailable, register, restore SMTP. | Registration succeeds; job `pending` → `sent` after worker retry. | Manual |

### 8.3 Defects & Resolutions

| ID | Finding | Severity | Before | Fix | Status |
| --- | --- | --- | --- | --- | --- |
| D-01 | Stale JWT role / deactivated users | High | Role claim trusted for 15 minutes | Load current `role` and `isActive` from DB on every request | Closed |
| D-02 | Stale Socket.IO privileges | High | Socket kept old role and cached rooms | Revalidate handshake/join/typing; revoke access on member removal | Closed |
| D-03 | Password-reset secrets logged | High | Reset URL printed to stdout | Removed log; OTPs hashed and never logged | Closed |
| D-04 | Missing rate limits | High | Refresh/logout/reset/upload/search unbounded | Global, auth, OTP, reset, upload and search limiters | Closed |
| D-05 | Unsafe attachment URL schemes | High | `javascript:` URLs accepted | Shared `httpAttachmentUrlSchema` allows only http/https | Closed |
| D-06 | Internal file storage path exposed | High | Public responses included `storagePath` | Removed from public DTOs; server resolves paths | Closed |
| D-07 | Placeholder production secrets | High | Template values could ship unchanged | Startup rejects placeholders, repeats and identical JWT secrets | Closed |
| D-08 | Unverified email addresses | High | Registration issued tokens immediately | Email verification required before login | Closed |
| D-09 | Single-session refresh token | High | Every login overwrote one hash | Up to 10 independent sessions; per-session rotation/revocation | Closed |
| D-10 | 2FA lockout with no recovery | High | Lost device needed direct DB access | Admin-only 2FA reset clears secrets/codes/sessions | Closed |
| D-11 | Permanent deletion left orphans | High | Delete left related documents/files | Admin-only cascade delete; archive remains available | Closed |
| D-12 | Path traversal risk | Medium | Paths came from persisted data | `resolvePath` rejects outside-root paths; dedicated test | Closed |
| D-13 | Seed credentials printed | Medium | Seed printed passwords | Print roles/emails only; env overrides supported | Closed |
| D-14 | Reset OTP interpolated into HTML | Medium | Raw value in email HTML | Escaped with shared `escapeHtml` helper | Closed |
| D-15 | Refresh tokens survived privilege change | Medium | Old hashes valid after role/status change | Clear hashes on role/status change | Closed |
| D-16 | Email failures lost notifications | Medium | Mail sent inside the request | Durable `emailjobs` queue with retries/backoff | Closed |
| D-17 | Verbose 404 / upload errors | Medium | Method/URL and raw multer text echoed | Static `Route not found`; generic upload error | Closed |
| D-18 | No `Cache-Control` on API | Medium | Sensitive responses could be cached | `no-store` on all `/api` responses | Closed |
| D-19 | Profile picture exposure | Medium | Public image could leak path/non-image content | 2 MB PNG/JPEG only, private store, `nosniff`, initials fallback | Closed |
| D-20 | Drafts shared across accounts | Medium | localStorage key lacked user id | Draft key includes current user id | Closed |
| D-21 | Cookie hardening verification | Medium | Needed confirmation | Automated test verifies httpOnly/SameSite/Secure/path | Closed |
| D-22 | CSP/header verification | Medium | Needed confirmation | Helmet, no-referrer and `nosniff` checked by tests | Closed |
| D-23 | Deployment had no reproducible build/CI | Medium | Manual setup only | Dockerfiles, Nginx config, Compose health checks, GitHub Actions | Closed |

### 8.4 Test Results Summary

| Layer | Spec files | Focus |
| --- | ---: | --- |
| Backend routes/integration | 10 | Auth, 2FA, users, security, health, comments, files, issues, notifications, contact |
| Backend services | 7 | Project, requirement, task, sign-off, search, dashboard, storage |
| Backend realtime | 1 | Room isolation, membership revalidation |
| Backend utilities | 1 | TOTP generation and validation |
| Frontend | 16 | Guards, auth flow, store, profile, avatar, contact, public routes, shared components |
| **Total** | **35** | **61 documented cases** in `TESTING.md` |

**Recorded outcomes:**

- Security review (6 Dec 2026): **11 high** and **12 medium** priority findings fixed;
  residual risks documented (in-memory rate limits, local disk uploads, single replica).
- Backend `npm audit`: 20 moderate advisories, **0 high/critical**; remaining advisories
  are in the Jest 30 toolchain and `node-cron` transitive `uuid`.
- Frontend `npm audit`: **0 vulnerabilities**.
- Manual smoke: client create → PM assign → developer update → client approve confirmed
  as the primary end-to-end path.
- Build verification during this document's preparation:
  `backend npm run build` ✅, `frontend ng build` ✅ (initial bundle 873.92 kB vs 600 kB
  budget; five component SCSS files 82–335 bytes over the 4 kB budget — warnings only,
  build succeeds).
- Automated test verification during this document's preparation:
  `frontend ng test --watch=false` ✅ **16 files / 54 tests passed**; backend
  `sign-off.service.test.ts` ✅ **5 tests passed** as a representative DB-backed suite.
  The full backend run was not completed locally because each DB-backed spec starts its
  own `mongodb-memory-server` instance (about 100 seconds per file on the documentation
  Windows machine); the complete suite runs in CI.

**Known non-blocking issues:**

| Issue | Impact | Recommended action |
| --- | --- | --- |
| Initial frontend bundle exceeds the 600 kB budget | Slightly slower first load | Lazy-load more shared code, review Material imports, raise budget after profiling |
| Five component SCSS files exceed 4 kB | Build warning only | Split shared styles into `styles/` partials |
| Backend Jest toolchain advisories | Test-only, no runtime path | Upgrade Jest when a compatible major is released |
| `node-cron` 3.x transitive `uuid` advisory | No user-input path | Upgrade to `node-cron` 4 when feasible |
| Rate-limit state is per process | Limits reset per replica | Move to Redis before horizontal scaling |

---

## 9. Project Conclusion

### 9.1 Implementation Details & Achievements

- Complete Express + strict TypeScript backend with layered
  routes → controllers → services → models, Zod validation and a central error envelope.
- Thirteen Mongoose collections with enums, indexes, references, embedded documents,
  TTL indexes and text-search indexes.
- JWT access tokens plus rotated multi-device refresh cookies; current role and active
  status re-read from MongoDB on every authenticated request.
- Email verification, OTP password reset and optional TOTP two-factor authentication
  with encrypted secrets, backup codes and admin recovery.
- Backend-enforced RBAC, project-membership isolation and `isInternal` filtering for
  comments and files.
- Requirement lifecycle with version history, acceptance criteria, review notes,
  approved-scope locking and linked change requests.
- Task board with assignment, subtasks, labels, ordering, time logs and client review.
- Issue lifecycle with severity, status, PM auto-assignment and issue-to-task conversion.
- Socket.IO realtime layer with membership-aware rooms and access revocation.
- Private file storage with extension/MIME/size allowlists, folder metadata, internal
  flag, version history and path-traversal protection.
- Activity log, notifications, dashboards, access-aware search, PDF reports and delivery
  sign-off.
- Durable MongoDB email queue with exponential backoff and stale-job recovery.
- Angular 22 standalone SPA with signals, OnPush, lazy routes, typed reactive forms,
  Angular Material, CDK drag-drop, TipTap and ng2-charts.
- Brand identity: SVG logo set, dark-mode-safe favicon, Apple/PWA icons, manifest,
  Open Graph image and a consistent auth layout.
- Deployment assets: backend/frontend Dockerfiles, Nginx reverse proxy with security
  headers, Compose health checks, environment validation and GitHub Actions CI.

### 9.2 Business/Academic Impact

**Business impact:**

- Communication between client and delivery team becomes traceable and audit-friendly.
- Requirement-to-task traceability reduces scope creep and missed work.
- Developers get a focused, prioritised view of assigned work.
- Internal team discussion no longer leaks to clients.
- Formal sign-off reduces delivery-acceptance disputes.
- Dashboards give PMs timely workload and aging information.
- Security hardening reduces role-escalation, XSS, injection and path-traversal risk.

**Academic impact:**

- Demonstrates a complete SDLC: requirement analysis, ER/DFD design, data dictionary,
  implementation, testing, security review, deployment and documentation.
- Shows practical use of typed full-stack development, REST design, realtime
  communication, background jobs, file handling and automated testing.
- Provides a reusable reference for role-based multi-tenant web applications.
- Documents measurable security findings and their fixes, which is stronger evidence of
  engineering maturity than feature count alone.

### 9.3 Challenges Overcome

| Challenge | Resolution |
| --- | --- |
| Stale token privileges | Re-read `role` and `isActive` from MongoDB on every request |
| Socket room staleness | Revalidate membership on handshake/join/typing; expose revoke API |
| Internal data leakage | `isInternal` filtering in services and public DTOs |
| Path traversal | `resolvePath` guard plus a dedicated storage test suite |
| Upload abuse | 25 MB limit, 20 files, extension/MIME allowlist, per-user rate limit |
| Email outages | Durable queue with retries, backoff, attempt cap and stale-job recovery |
| 2FA lockout | Admin-only reset that clears secrets, backup codes and sessions |
| Multi-device sessions | Array of hashed refresh tokens with per-session rotation |
| Noisy error messages | Static 404/upload messages and sanitised error logging |
| Favicon invisible in dark tabs | Dark surface, violet outline and white mark |
| Auth UI inconsistency | Shared `auth-layout`, `password-field` and `password-strength` |
| Logo size drift | CSS variables `--logo-size` and `--logo-font-size` from one source |
| Large Angular bundle | Lazy-loaded feature routes and per-feature chunks (further work noted) |

### 9.4 Future Scope

1. Redis-backed rate limiting and Socket.IO adapter for multi-replica deployments.
2. Object storage (S3-compatible) with presigned URLs and malware scanning.
3. Gantt-style timelines, milestones and dependency tracking.
4. Advanced analytics: velocity, cycle time, burn-down and client-satisfaction trends.
5. Email digests with per-user schedules and quiet hours.
6. Native or PWA-installable mobile experience using the same API.
7. Internationalisation and right-to-left layout support.
8. SSO/OAuth providers (Google, Microsoft, GitHub) for enterprise onboarding.
9. Automated MongoDB backup/restore drills and retention policies for `emailjobs`.
10. AI-assisted requirement summarisation and duplicate detection with human review.
11. Granular per-project notification routing and webhook integrations.
12. Accessibility audit (WCAG 2.2 AA) with automated axe checks in CI.

### 9.5 Final Recommendations

1. Keep authorization on the backend; UI hiding is not security.
2. Treat `isInternal` as a first-class rule on every new list/detail endpoint.
3. Never send raw documents over Socket.IO; use public DTOs.
4. Keep upload, rich-text and URL validation centralised and covered by tests.
5. Rotate secrets from the deployment environment; never commit `.env` files.
6. Enforce HTTPS/HSTS and `Secure` cookies in production.
7. Re-run both build and test suites after every schema or permission change.
8. Add a shared rate-limit store before scaling beyond one API replica.
9. Regenerate brand assets from tokens instead of editing icons manually.
10. Review `npm audit` output regularly and plan the Jest/node-cron major upgrades.
11. Keep `TESTING.md` and `SECURITY_REVIEW.md` updated as living documents.
12. Back up MongoDB and the uploads volume together so restores stay consistent.

---

## 10. References

### 10.1 Websites

| Source | Use |
| --- | --- |
| https://nodejs.org/ | Node.js runtime and API documentation |
| https://expressjs.com/ | Express routing, middleware and error handling |
| https://mongoosejs.com/ | Schemas, references, indexes, timestamps, TTL |
| https://angular.dev/ | Standalone components, signals, guards, lazy loading |
| https://material.angular.io/ | Angular Material components and CDK |
| https://socket.io/ | Realtime rooms, events and adapters |
| https://zod.dev/ | Runtime schema validation |
| https://jwt.io/ | JWT structure and claims |
| https://owasp.org/ | RBAC, XSS, injection, session and cookie guidance |
| https://mermaid.js.org/ | ER, DFD and flow diagram syntax |
| https://www.docker.com/ | Containerisation and Compose |
| https://nginx.org/ | Reverse proxy, SPA fallback and security headers |

### 10.2 Tools & Resources

| Tool | Purpose |
| --- | --- |
| VS Code | Code editing and debugging |
| Git & GitHub | Version control, pull requests and CI |
| Docker Compose | MongoDB, API and Nginx stack |
| Postman / curl | API request testing |
| Jest + supertest | Backend unit and integration testing |
| mongodb-memory-server | Isolated in-memory test database |
| Vitest + jsdom | Frontend unit testing |
| Angular CLI | Build, serve and test the SPA |
| ESLint + Prettier | Static analysis and formatting |
| npm audit | Dependency vulnerability checks |
| Mermaid / draw.io | Diagrams for the report |
| PDFKit + Nodemailer | PDF reports and transactional email |
| Helmet, express-rate-limit, sanitize-html | Security hardening |

### 10.3 AI Tools

| Tool | Use in project |
| --- | --- |
| ChatGPT / OpenAI | Requirement drafting, documentation structure, test-case wording |
| GitHub Copilot | Boilerplate suggestions and refactoring hints |
| Claude / Gemini | Review of diagram descriptions and report language |
| Grammarly | Grammar and clarity cleanup |

> AI-generated text and code suggestions were reviewed, corrected and verified against the
> repository. No runtime logic was accepted without a successful build and test run.

### 10.4 Project Work Declaration

I declare that this documentation describes the work carried out for the **DevPortal —
Client-Developer Communication & Project Management Platform** in this repository. The
diagrams, tables, test catalog and conclusions were prepared from the implemented code,
`README.md`, `TESTING.md`, `SECURITY_REVIEW.md`, `docs/openapi.yaml` and
`docs/operations.md`. External websites and AI tools were used only for reference,
learning and language assistance. No copied submitted work from another student or
project is included. All sources and tools that influenced the work are acknowledged
above.

| Field | Detail |
| --- | --- |
| Student name | ____________________ |
| Roll number | ____________________ |
| Project title | DevPortal — Client-Developer Communication & Project Management Platform |
| Supervisor | ____________________ |
| Submission date | ____________________ |
| Signature | ____________________ |
