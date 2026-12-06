# Project: Client-Developer Communication & Project Management Platform

## Goal
Clients create projects and requirements. The dev team reviews them, creates and
assigns tasks, and updates progress. Clients review progress, raise issues, discuss via
comments, exchange files, and sign off on delivery.

## Repo layout (exactly two app folders)
project-platform/
  backend/    Node + Express + TypeScript (strict) + Mongoose + MongoDB
    src/{config,models,controllers,routes,middleware,services,sockets,utils,types}
    uploads/ (private), .env, .env.example
  frontend/   Angular (latest stable), standalone components, signals, SCSS
    src/app/{core,shared,features/{auth,dashboard,projects,requirements,tasks,
    issues,communication,files,admin}}
  docker-compose.yml, README.md

## Stack
- Backend: Express, Mongoose, zod, JWT access (15 min) + refresh (7 days, httpOnly
  cookie), bcryptjs, multer, Socket.IO, nodemailer, node-cron, pdfkit.
- Frontend: Angular Material, CDK drag-drop, typed Reactive Forms, OnPush, lazy-loaded
  routes, ng2-charts, socket.io-client, TipTap or ngx-quill.
- Tests: Jest + supertest + mongodb-memory-server (backend), Angular unit tests. Test
  cases are documented in `TESTING.md`.

## Roles
admin, pm, developer, client
- admin: everything.
- pm: reviews requirements, creates/assigns tasks, manages members.
- developer: updates only assigned tasks, logs time, discusses, uploads files.
- client: creates projects/requirements, approves/rejects, views progress, raises
  issues, comments, uploads files. Sees only their own projects.
- Comments and files have isInternal; clients must never receive internal items.
- Permissions are enforced on the BACKEND (middleware) and mirrored in Angular
  (guards + *appHasRole directive).

## API conventions
- Base path /api. Response: { success, data, message }.
- Lists: { data, total, page, limit } with pagination, sorting, filtering.
- Central error handler, zod validation middleware, auth + role + project-membership
  middleware. Layering: routes -> controllers -> services -> models.
- Machine-readable contract: `docs/openapi.yaml` (OpenAPI 3.0). Deployment, backups,
  email-queue recovery, secret rotation and incident runbooks: `docs/operations.md`.
- Self-registration requires email verification before login. Refresh cookies are
  multi-device (up to 10 independent sessions). Outbound mail is queued in MongoDB and
  retried. `DELETE /api/projects/:id` is an admin-only cascade delete; archive remains
  available at `PATCH /api/projects/:id/archive`.

## Coding rules
- TypeScript strict on both sides. No `any` unless justified in a comment.
- Complete, runnable code. No TODOs, pseudo-code, or placeholders.
- Never commit secrets. Keep .env.example up to date.
- Small single-purpose functions, meaningful names.

## Working rules for the agent
1. Work only on the part I give you. Do not start the next part.
2. Run the commands yourself (install, build, test, run). Fix errors until they pass.
3. Before finishing a part: backend `npm run build` and `npm test` pass, frontend
   `ng build` and `ng test --watch=false` pass.
4. Commit with the message "Part N: <title>".
5. End with a short report: what was built, files created, how to run it, how to test
   it manually, and any assumptions. Then stop and wait.
6. If something is ambiguous, state one assumption and continue. Do not ask questions
   unless blocked.

---

# Detailed Project Documentation (Requested Format)

> **Assumption:** Aapne sirf section titles aur subsection names diye the; example me jo
> roles/tables likhe the woh template the. Isliye neeche **same headings** rakhe gaye hain,
> lekin content is repository ke actual system â€” **DevPortal** â€” ke roles
> (**admin, pm, developer, client**) aur Mongoose collections ke hisaab se likha gaya hai.
> Upar wali existing project notes waise hi preserved hain.

---

## 1. Introduction

### 1.1 Core Purpose

DevPortal ek role-based clientâ€“developer communication aur project management platform
hai. Iska core purpose client aur development team ke beech hone wale confusions ko ek
single, auditable workflow me badalna hai.

Client project aur requirements banata hai. PM requirements review karta hai, tasks
banata aur assign karta hai. Developer sirf apne assigned tasks update karta hai, time
log karta hai aur discussion/file exchange me hissa leta hai. Client progress dekhta hai,
issues raise karta hai, comments karta hai, files share karta hai aur final delivery
sign-off deta hai.

System ke muksad:

- project scope ko documented requirements me badalna,
- requirement se task breakdown aur assignment ko trace karna,
- progress, time aur issues ko real-time dikhana,
- internal team discussion ko client se alag rakhna (`isInternal`),
- delivery approval ko recorded sign-off banana.

### 1.2 User Roles (Admin, PM, Developer, Client)

| Role | Primary responsibility | What the role can do | What the role cannot do |
| --- | --- | --- | --- |
| **Admin** | Complete system control | Users roles/status manage karna, admin area, contact messages, platform-wide settings aur reports dekhna | Client ke project data ko bina membership ke modify nahi karta; actions audit hote hain |
| **PM** | Requirement review aur delivery planning | Requirements approve/reject karna, tasks create/assign karna, members manage karna, issues review karna, progress dekhna | Developer ki private work logs ko unauthorized tareeke se nahi badalta |
| **Developer** | Assigned task execution | Sirf assigned tasks update karna, status/priority dekhna, subtasks, time logs, comments aur files | Unassigned tasks update nahi kar sakta; client-only sign-off nahi de sakta |
| **Client** | Project owner/reviewer | Projects aur requirements create karna, progress dekhna, issues raise karna, comments aur files upload karna, task approve karna aur delivery sign-off dena | Sirf apne projects dekhta hai; internal comments/files kabhi nahi milte |

**Role rule:** permissions backend middleware me enforce hote hain. Angular guards aur
`*appHasRole` directive UI ko mirror karte hain, lekin security ka actual source backend
hai.

### 1.3 Key Features

1. **JWT auth** â€“ 15-minute access token aur 7-day httpOnly refresh cookie.
2. **Role-based access control** â€“ `admin`, `pm`, `developer`, `client`.
3. **Project membership isolation** â€“ client sirf apne project dekhta hai; staff bhi
   membership ke through scoped hota hai.
4. **Requirement lifecycle** â€“ `draft â†’ submitted â†’ under_review â†’ approved/rejected`,
   versions, acceptance criteria aur change requests.
5. **Task board** â€“ statuses, priorities, assignee, subtasks, time logs, client review aur
   drag-drop ordering.
6. **Issue tracking** â€“ bug/question/change_request/feedback, severity, status aur
   issue-to-task conversion.
7. **Communication** â€“ project/requirement/task/issue par threaded comments, mentions,
   reactions aur realtime Socket.IO updates.
8. **Internal vs client-visible data** â€“ comments aur files par `isInternal`; client ko
   internal items kabhi return nahi hote.
9. **Private file storage** â€“ PDF/images/doc/xlsx/zip/txt, 25 MB limit, versioning aur
   server-side path resolution.
10. **Notifications** â€“ assignment, mention, status change, due reminder, overdue aur
    client review events.
11. **Activity log** â€“ project-scoped audit trail for every meaningful change.
12. **Delivery sign-off** â€“ client rating, note aur timestamp ke saath project close.
13. **Dashboards** â€“ counts, hours, workload aur aging buckets.
14. **Search** â€“ access-aware search across projects, tasks aur requirements.
15. **Public pages** â€“ About/Contact unauthenticated users ke liye, honeypot aur rate limit
    ke saath.
16. **Branded UI** â€“ DevPortal logo, favicon set, PWA icons aur consistent auth screens.

### 1.4 System Impact

| Area | Before | After |
| --- | --- | --- |
| Requirement clarity | Email threads aur verbal scope | Versioned requirements with acceptance criteria |
| Task ownership | Confusion about who does what | Assignee, status aur due date clearly tracked |
| Client visibility | Manual status updates | Live progress, issues aur task review |
| Internal discussion | Client ko bhi internal notes dikhte the | `isInternal` flag se clean separation |
| Files | Scattered attachments | Private, versioned, folder-based file store |
| Accountability | No reliable history | Activity log with actor, action aur timestamp |
| Delivery | Informal \"done\" message | Formal sign-off with rating aur feedback |
| Onboarding | New users confused | Polished auth flow aur role-specific dashboards |

---

## 2. System Information

### 2.1 Flow Diagram

```mermaid
flowchart TD
    A[User opens DevPortal] --> B[Login / Register]
    B --> C{Authenticated?}
    C -- No --> D[Show inline error and stay on auth page]
    C -- Yes --> E[Load current user role and active status from DB]
    E --> F{Role}
    F -- admin --> G[Admin area]
    F -- pm --> H[PM dashboard]
    F -- developer --> I[Developer dashboard]
    F -- client --> J[Client dashboard]

    J --> J1[Create project and requirements]
    H --> H1[Review requirements and assign tasks]
    I --> I1[Update assigned tasks and log time]
    G --> G1[Manage users, roles and admin queue]

    J1 --> K[Validation and project membership check]
    H1 --> K
    I1 --> K
    G1 --> K
    K --> L[(MongoDB)]
    K --> M[(ActivityLog)]
    K --> N[(Notifications)]
    N --> O[Socket.IO realtime event]
```

**Points to remember while drawing this flow diagram**

- Start/end rounded rectangle; decision diamond; process rectangle; datastore cylinder.
- `Authenticated?` aur `Role` decisions par clear Yes/No/role labels likho.
- Login failure wapas auth page par aaye â€” session create na ho.
- Role load hamesha DB se current `role` aur `isActive` se ho, token claim se nahi.
- Har write flow me validation, database write, activity log aur notification branch dikhana.
- Socket.IO ko alag output arrow ki tarah dikhana, database store ki tarah nahi.

### 2.2 Purpose / Objectives

1. Client requirements ko structured aur reviewable banana.
2. PM ko requirement se task breakdown aur assignment me madad dena.
3. Developer ko sirf uske assigned work par focus karana.
4. Client ko real-time, role-safe progress visibility dena.
5. Internal communication aur client communication ko alag rakhna.
6. Files, comments aur issues ko project context me organize karna.
7. Har meaningful change ka audit trail aur notification generate karna.
8. Secure auth, cookie rotation aur role enforcement provide karna.
9. Consistent branding aur accessible UI deliver karna.

### 2.3 Advantages

- **Single source of truth** for projects, requirements, tasks aur issues.
- **Strong isolation** through backend membership checks aur `isInternal` filtering.
- **Traceability** through requirement versions, activity log aur delivery sign-off.
- **Real-time collaboration** through Socket.IO rooms.
- **Role-focused UX** â€“ har role ko sirf relevant screens dikhte hain.
- **Private file handling** with validated extensions, MIME types aur size limits.
- **Automated coverage** via Jest, supertest, mongodb-memory-server aur Angular specs.
- **Deployment ready** â€“ environment-based secrets, Docker compose aur audit docs.

### 2.4 Disadvantages

- Initial setup me MongoDB, env vars aur seed users configure karne padte hain.
- Socket.IO aur notifications ke liye backend process chalana zaroori hai.
- Rate-limit state in-memory hai; multiple replicas ke liye Redis chahiye.
- File uploads private disk par hote hain; object storage future improvement hai.
- Clients ko role permissions samjhane ke liye short onboarding useful hai.
- Rich text aur uploads ki sanitization/validation rules ko maintain karna padta hai.

---

## 3. Requirement Analysis

### 3.1 Hardware Requirements

| Component | Minimum | Recommended |
| --- | --- | --- |
| Server CPU | Dual-core 2.0 GHz | 4-core 2.5 GHz+ |
| Server RAM | 4 GB | 8 GB+ |
| Storage | 20 GB | 50 GB SSD (uploads ke liye extra) |
| Database | Local/remote MongoDB | Replica set with backups |
| Network | 10 Mbps | 100 Mbps / broadband |
| Client device | 2 GB RAM PC/laptop | 4 GB RAM, modern browser |
| Backup | Manual export | Scheduled off-site backup |

### 3.2 Software Requirements

| Layer | Requirement |
| --- | --- |
| Backend runtime | Node.js 20+, Express, strict TypeScript |
| Backend packages | Mongoose, zod, bcryptjs, jsonwebtoken, multer, Socket.IO, nodemailer, node-cron, pdfkit, helmet, sanitize-html |
| Database | MongoDB (local Docker compose ya hosted URI) |
| Auth | Access JWT 15 min, refresh JWT 7 days httpOnly cookie, bcrypt password hash |
| Frontend | Angular latest stable, standalone components, signals, OnPush, SCSS |
| UI packages | Angular Material, CDK drag-drop, ng2-charts, socket.io-client, rich-text editor |
| Testing | Jest + supertest + mongodb-memory-server; Angular unit tests |
| Tooling | npm scripts, ESLint/TypeScript strict checks, Git |
| Containers | Docker + docker-compose for local MongoDB/app startup |
| Security | HTTPS in production, Helmet, `Cache-Control: no-store`, rate limits, sanitization |

### 3.3 System Modules (Admin, PM, Developer, Client)

**Admin Module**

- User list, role change, active/inactive toggle.
- Admin contact-message queue: new/read/resolved.
- Platform-wide reports aur health dekhna.
- Sensitive endpoints par admin-only middleware.

**PM Module**

- Submitted requirements review, approve/reject with review note.
- Change requests aur clarification flow.
- Task create, assign, priority/due date set karna.
- Issue triage aur issue â†’ task conversion.
- Project members add/remove aur workload view.

**Developer Module**

- Assigned tasks list aur board.
- Status updates, subtasks, labels aur order changes.
- Time logs (`0.25` se `24` hours).
- Comments, mentions aur files on assigned work.
- Personal dashboard: hours, workload, aging.

**Client Module**

- Project creation aur requirement submission.
- Task review: approve / changes requested.
- Issue creation with type, severity aur steps to reproduce.
- Progress, activity, files aur non-internal comments dekhna.
- Delivery sign-off with rating aur feedback.

**Shared cross-cutting module**

- Auth/session/refresh, RBAC, project membership, validation, error envelope,
  notifications, activity logging, realtime rooms, search, file storage aur mail/PDF.

---

## 4. ER Diagram

### 4.1 Concept of ER Diagram

ER (Entity-Relationship) diagram database ka visual blueprint hai. Ye dikhata hai:

- kaunse entities/objects store hote hain,
- har entity ke paas kaunse attributes hain,
- entities kaunse relationships se judi hain,
- har relationship ki cardinality kya hai.

DevPortal MongoDB use karta hai, isliye \"table\" ki jagah **collections** hain, lekin ER
concept wahi hai. Embedded arrays (jaise `Project.members`, `Task.timeLogs`) ko diagram me
\"embedded document\" label se dikhana chahiye.

### 4.2 ER Model Components (Entity, Attributes, Primary Key, Relationship, Cardinality)

| Component | Meaning | DevPortal example |
| --- | --- | --- |
| **Entity** | Data store hone wala object | `User`, `Project`, `Requirement`, `Task` |
| **Attribute** | Entity ka field | `email`, `status`, `dueDate`, `isInternal` |
| **Primary Key (PK)** | Unique record identifier | MongoDB me `_id` ObjectId |
| **Foreign Key (FK)** | Dusre entity ka reference | `Task.assignee â†’ User._id` |
| **Relationship** | Do entities ka link | User *owns* Project; PM *assigns* Task |
| **Cardinality** | Kitne records link ho sakte hain | User `1:M` Notifications |
| **Embedded document** | Parent ke andar nested data | `Project.deliverySignOff` |
| **Unique key (UK)** | Duplicate values block | `User.email` |
| **Polymorphic link** | Entity type + entity id se link | `Comment.entityType + Comment.entityId` |

**Cardinality notation help**

- `1:1` â€“ DeliverySignOff ek project ke liye ek embedded record.
- `1:M` â€“ ek Project ke kai Requirements, Tasks, Issues, Files, Comments.
- `M:N` â€“ Users aur Projects membership ke through many-to-many.

### 4.3 ER Diagram (Mermaid source)

```mermaid
erDiagram
    USER ||--o{ PROJECT : "owns as client"
    USER }o--o{ PROJECT : "member of"
    PROJECT ||--o{ REQUIREMENT : "contains"
    PROJECT ||--o{ TASK : "contains"
    PROJECT ||--o{ ISSUE : "contains"
    REQUIREMENT ||--o{ TASK : "breaks into"
    ISSUE ||--o| TASK : "converted to"
    PROJECT ||--o{ COMMENT : "scopes"
    USER ||--o{ COMMENT : "authors"
    PROJECT ||--o{ FILE : "stores"
    USER ||--o{ FILE : "uploads"
    PROJECT ||--o{ NOTIFICATION : "context"
    USER ||--o{ NOTIFICATION : "receives"
    PROJECT ||--o{ ACTIVITYLOG : "records"
    USER ||--o{ ACTIVITYLOG : "performs"

    USER {
        ObjectId _id PK
        string name
        string email UK
        string passwordHash
        string role
        boolean isActive
        string theme
    }
    PROJECT {
        ObjectId _id PK
        string title
        ObjectId client FK
        string status
        string priority
        string health
        ObjectId members "embedded"
        ObjectId deliverySignOff "embedded"
    }
    REQUIREMENT {
        ObjectId _id PK
        ObjectId project FK
        string title
        string status
        string priority
        string type
        ObjectId versions "embedded"
        ObjectId attachments "embedded"
    }
    TASK {
        ObjectId _id PK
        ObjectId project FK
        ObjectId requirement FK
        ObjectId assignee FK
        ObjectId reporter FK
        string status
        string priority
        ObjectId timeLogs "embedded"
        ObjectId clientReview "embedded"
    }
    ISSUE {
        ObjectId _id PK
        ObjectId project FK
        ObjectId raisedBy FK
        ObjectId assignedTo FK
        string type
        string severity
        string status
        ObjectId linkedTask FK
    }
    FILE {
        ObjectId _id PK
        ObjectId project FK
        ObjectId uploadedBy FK
        string storagePath
        string folder
        boolean isInternal
        int version
    }
    COMMENT {
        ObjectId _id PK
        ObjectId project FK
        string entityType
        ObjectId entityId
        ObjectId author FK
        boolean isInternal
        ObjectId parent FK
    }
    NOTIFICATION {
        ObjectId _id PK
        ObjectId user FK
        ObjectId project FK
        string type
        boolean isRead
    }
    ACTIVITYLOG {
        ObjectId _id PK
        ObjectId project FK
        ObjectId actor FK
        string action
        string entityType
    }
    CONTACTMESSAGE {
        ObjectId _id PK
        string name
        string email
        string subject
        string status
    }
```

### 4.4 Helpful Notes for Drawing the ER Diagram

1. `USER` ko center ya upar rakho; usse `PROJECT`, `COMMENT`, `FILE`, `NOTIFICATION`,
   `ACTIVITYLOG` tak arrows nikalo.
2. `PROJECT` ke niche `REQUIREMENT`, `TASK`, `ISSUE`, `FILE`, `COMMENT` group karo.
3. `REQUIREMENT â†’ TASK` aur `ISSUE â†’ TASK` relationships alag labels se dikhao.
4. Embedded documents ko dashed box ya \"embedded\" note se mark karo; alag collection mat
   likho.
5. `Comment` polymorphic hai: `entityType` + `entityId` se kisi bhi object se link hota hai.
6. Har FK arrow par source field ka naam likho, e.g. `assignee â†’ User._id`.
7. `isInternal` par note lagao: *never returned to client*.
8. Legend me `PK`, `FK`, `UK`, `embedded` ka matlab likho.

---

## 5. Data Flow Diagram (DFD)

### 5.1 Zero Level DFD

```mermaid
flowchart LR
    CLIENT[Client] -->|project, requirement, review, issue| P0((0.0 DevPortal))
    PM[PM] -->|review, assign, triage| P0
    DEV[Developer] -->|task update, time log, files| P0
    ADMIN[Admin] -->|users, roles, admin queue| P0
    VISITOR[Visitor] -->|contact message| P0

    P0 -->|profiles and roles| D1[(D1 Users)]
    P0 -->|projects and members| D2[(D2 Projects)]
    P0 -->|requirements, tasks, issues| D3[(D3 Delivery Data)]
    P0 -->|comments and files| D4[(D4 Collaboration)]
    P0 -->|notifications and activity| D5[(D5 Signals)]
    P0 -->|contact messages| D6[(D6 Contact)]

    D1 --> P0
    D2 --> P0
    D3 --> P0
    D4 --> P0
    D5 --> P0
```

**Points for drawing Level 0**

- Sirf ek central process bubble: `0.0 DevPortal`.
- External entities: Client, PM, Developer, Admin, Visitor.
- Data stores D1â€“D6 cylinder me; arrows par data ka naam likho.
- Internal process numbers is level par mat dikhao.
- Reads aur writes dono dikhane ke liye store â†” process dono taraf arrows ho sakte hain.

### 5.2 One Level DFD (Admin, PM, Developer, Client)

```mermaid
flowchart TD
    C[Client] --> P1[1.0 Client Workspace]
    PM[PM] --> P2[2.0 PM Workspace]
    D[Developer] --> P3[3.0 Developer Workspace]
    A[Admin] --> P4[4.0 Admin Workspace]
    V[Visitor] --> P5[5.0 Public Contact]

    P1 --> D2[(D2 Projects)]
    P1 --> D3[(D3 Delivery Data)]
    P1 --> D4[(D4 Collaboration)]
    P2 --> D3
    P2 --> D1[(D1 Users)]
    P2 --> D5[(D5 Signals)]
    P3 --> D3
    P3 --> D4
    P4 --> D1
    P4 --> D5
    P5 --> D6[(D6 Contact)]

    P1 --> X[(Shared: Auth, RBAC, Validation)]
    P2 --> X
    P3 --> X
    P4 --> X
    X --> D1
```

#### 5.2.1 One Level DFD â€“ Client

| Flow | From | Process | To / Store | Data |
| --- | --- | --- | --- | --- |
| C1 | Client | 1.1 Create project | D2 Projects | project payload |
| C2 | Client | 1.2 Submit requirement | D3 Delivery Data | requirement + acceptance criteria |
| C3 | Client | 1.3 Review task | D3 | approve / changes requested |
| C4 | Client | 1.4 Raise issue | D3 | issue + severity + steps |
| C5 | Client | 1.5 Comment / upload | D4 Collaboration | non-internal comment/file |
| C6 | Client | 1.6 Sign off delivery | D2 | signedBy, signedAt, rating, feedback |

#### 5.2.2 One Level DFD â€“ PM

| Flow | From | Process | To / Store | Data |
| --- | --- | --- | --- | --- |
| P1 | PM | 2.1 Review requirement | D3 | status + review note |
| P2 | PM | 2.2 Create/assign task | D3 | task + assignee |
| P3 | PM | 2.3 Triage issue | D3 | status + assignedTo |
| P4 | PM | 2.4 Convert issue to task | D3 | linkedTask/linkedIssue refs |
| P5 | PM | 2.5 Manage members | D1/D2 | membership changes |
| P6 | PM | 2.6 Notify team | D5 Signals | notification + socket event |

#### 5.2.3 One Level DFD â€“ Developer

| Flow | From | Process | To / Store | Data |
| --- | --- | --- | --- | --- |
| D1 | Developer | 3.1 View assigned tasks | D3 | filtered task list |
| D2 | Developer | 3.2 Update task | D3 | status, subtasks, order |
| D3 | Developer | 3.3 Log time | D3 | hours + note + date |
| D4 | Developer | 3.4 Comment / mention | D4 | comment + mentions |
| D5 | Developer | 3.5 Upload file | D4 | file metadata + private path |

#### 5.2.4 One Level DFD â€“ Admin

| Flow | From | Process | To / Store | Data |
| --- | --- | --- | --- | --- |
| A1 | Admin | 4.1 Manage users | D1 | role/status changes |
| A2 | Admin | 4.2 View activity | D5 | audit trail |
| A3 | Admin | 4.3 Triage contact messages | D6 | status new/read/resolved |
| A4 | Admin | 4.4 Platform reports | D2/D3/D5 | counts and health |

**Points for drawing Level 1**

- Number processes `1.0`â€“`5.0`; sub-flows as `1.1`, `2.1` etc.
- Keep D1â€“D6 names same as Level 0 (balancing rule).
- Show shared auth/RBAC/validation as one common process used by all roles.
- Show notification/activity output from every write process.
- Client arrows should never point directly to internal-only data stores.

---

## 6. Data Dictionary

### 6.1 Table Names and Purpose

| Collection | Purpose |
| --- | --- |
| `User` | Auth identity, role, profile, preferences, hashed refresh token, theme |
| `PasswordReset` | Single-use hashed OTP, expiry, attempt counter and resend cooldown |
| `Project` | Client-owned project, members, status, priority, budget, health, sign-off |
| `Requirement` | Client requirement with versions, acceptance criteria, review state |
| `Task` | Work item derived from requirement/issue, assignment, time logs, client review |
| `Issue` | Client/staff raised bug, question, feedback or change request |
| `File` | Private project file metadata, folder, internal flag, versions |
| `Comment` | Polymorphic discussion on project/requirement/task/issue |
| `Notification` | Per-user notification with type, message, link and read flag |
| `ActivityLog` | Project-scoped audit event with actor, action, entity and metadata |
| `ContactMessage` | Public contact submission with status, honeypot-safe fields and metadata |

### 6.2 Table Structures (Fields, Types, Keys)

**Conventions**

- `_id` is the MongoDB `ObjectId` primary key.
- `*_By`, `assignee`, `client`, `actor`, `author` etc. are `ObjectId` references to `User`.
- `project` is an `ObjectId` reference to `Project` on all project-scoped collections.
- Embedded subdocuments have no `_id` and are shown with dot notation (`members.user`).
- `createdAt`/`updatedAt` come from Mongoose `timestamps`; `PasswordReset` stores only `createdAt`.
- Enum values are enforced by zod at the API boundary and by Mongoose schema `enum`.
- Unique fields: `User.email` and `PasswordReset.email`; indexes exist on project, status, assignee and text fields.

### 6.3 All Table Structures

#### User

| Field | Type | Null | Key | Description |
| --- | --- | --- | --- | --- |
| `_id` | ObjectId | No | PK | User identifier |
| `name` | String(2â€“80) | No | â€“ | Display name |
| `email` | String | No | UK | Lowercase login email |
| `passwordHash` | String | No | select:false | bcrypt hash |
| `role` | Enum | No | â€“ | `admin`/`pm`/`developer`/`client` |
| `avatar` | String | Yes | â€“ | Avatar URL or data reference |
| `avatarStoragePath` | String | Yes | select:false | Private avatar path |
| `avatarMimeType` | String | Yes | select:false | image/png or image/jpeg |
| `jobTitle`, `company`, `location` | String | Yes | â€“ | Work profile |
| `bio` | String | Yes | â€“ | Short bio |
| `skills` | String[] | No | â€“ | Skill tags |
| `website`, `github`, `linkedin` | String | Yes | â€“ | Social links |
| `isActive` | Boolean | No | â€“ | Deactivated users get 401 |
| `notificationPrefs` | Embedded | No | â€“ | emailOnAssignment/Mention/StatusChange/Reminder |
| `theme` | Enum | No | â€“ | `light`/`dark` |
| `refreshTokenHash` | String | Yes | select:false | Rotated refresh token hash |
| `createdAt`, `updatedAt` | Date | No | â€“ | Timestamps |

#### PasswordReset

| Field | Type | Null | Key | Description |
| --- | --- | --- | --- | --- |
| `_id` | ObjectId | No | PK | Reset request identifier |
| `userId` | ObjectId → `User` | No | Index | Account requesting the reset |
| `email` | String | No | Unique | Normalized account email |
| `otpHash` | String | No | select:false | bcrypt hash (12 rounds) of the 6-digit OTP |
| `expiresAt` | Date | No | TTL index | OTP expiry; document auto-deletes |
| `attempts` | Number | No | â€“ | Wrong attempts; invalidated at 5 |
| `lastSentAt` | Date | No | â€“ | 60-second resend cooldown |
| `createdAt` | Date | No | â€“ | Creation timestamp |

#### Project

| Field | Type | Null | Key | Description |
| --- | --- | --- | --- | --- |
| `_id` | ObjectId | No | PK | Project identifier |
| `title` | String(3â€“120) | No | â€“ | Project title |
| `description` | String(10â€“5000) | No | â€“ | Project brief |
| `client` | ObjectId | No | FK â†’ User | Owning client |
| `status` | Enum | No | â€“ | draft/submitted/in_review/active/on_hold/completed/archived |
| `priority` | Enum | No | â€“ | low/medium/high/critical |
| `members` | Embedded[] | No | â€“ | `{ user: ObjectId, role: UserRole }` |
| `startDate`, `dueDate` | Date | Yes | â€“ | Timeline |
| `tags` | String[] | No | â€“ | Searchable tags |
| `budget` | Number | No | â€“ | Non-negative budget |
| `health` | Enum | No | â€“ | on_track/at_risk/off_track |
| `deliverySignOff` | Embedded | No | â€“ | signedBy, signedAt, note, rating, feedback |
| `createdAt`, `updatedAt` | Date | No | â€“ | Timestamps |

#### Requirement

| Field | Type | Null | Key | Description |
| --- | --- | --- | --- | --- |
| `_id` | ObjectId | No | PK | Requirement identifier |
| `project` | ObjectId | No | FK â†’ Project | Parent project |
| `title` | String(3â€“160) | No | â€“ | Requirement title |
| `description` | String | No | â€“ | Detailed description |
| `acceptanceCriteria` | String[] | No | â€“ | Definition of done |
| `priority` | Enum | No | â€“ | must/should/could/wont |
| `type` | Enum | No | â€“ | functional/non_functional |
| `status` | Enum | No | â€“ | draft/submitted/under_review/clarification/approved/rejected |
| `versions` | Embedded[] | No | â€“ | title, description, editedBy, editedAt |
| `attachments` | Embedded[] | No | â€“ | name, http(s) url, mimeType, size, uploadedBy |
| `fileIds` | ObjectId[] | No | FK â†’ File | Linked private files |
| `createdBy` | ObjectId | No | FK â†’ User | Client author |
| `reviewNote` | String | No | â€“ | PM review note |
| `changeRequestOf` | ObjectId | Yes | FK â†’ Requirement | Parent requirement for CR |
| `createdAt`, `updatedAt` | Date | No | â€“ | Timestamps |

#### Task

| Field | Type | Null | Key | Description |
| --- | --- | --- | --- | --- |
| `_id` | ObjectId | No | PK | Task identifier |
| `project` | ObjectId | No | FK â†’ Project | Parent project |
| `requirement` | ObjectId | Yes | FK â†’ Requirement | Source requirement |
| `title` | String(3â€“160) | No | â€“ | Task title |
| `description` | String | No | â€“ | Details |
| `assignee` | ObjectId | Yes | FK â†’ User | Developer assigned |
| `reporter` | ObjectId | No | FK â†’ User | Task creator |
| `status` | Enum | No | â€“ | todo/in_progress/in_review/blocked/done |
| `priority` | Enum | No | â€“ | low/medium/high/critical |
| `estimateHours` | Number | No | â€“ | 0â€“10000 |
| `dueDate` | Date | Yes | â€“ | Deadline |
| `labels` | String[] | No | â€“ | Labels |
| `order` | Number | No | â€“ | Board position |
| `subtasks` | Embedded[] | No | â€“ | title, done |
| `timeLogs` | Embedded[] | No | â€“ | user, 0.25â€“24 hours, note, date |
| `clientReview` | Embedded | No | â€“ | pending/approved/changes_requested, by, at, note |
| `linkedIssue` | ObjectId | Yes | FK â†’ Issue | Converted issue link |
| `createdAt`, `updatedAt` | Date | No | â€“ | Timestamps |

#### Issue

| Field | Type | Null | Key | Description |
| --- | --- | --- | --- | --- |
| `_id` | ObjectId | No | PK | Issue identifier |
| `project` | ObjectId | No | FK â†’ Project | Parent project |
| `title` | String(3â€“160) | No | â€“ | Issue title |
| `description` | String(10â€“20000) | No | â€“ | Details |
| `type` | Enum | No | â€“ | bug/question/change_request/feedback |
| `severity` | Enum | No | â€“ | low/medium/high/critical |
| `status` | Enum | No | â€“ | open/in_discussion/in_progress/resolved/closed/reopened |
| `stepsToReproduce` | String | No | â€“ | Reproduction steps |
| `raisedBy` | ObjectId | No | FK â†’ User | Reporter |
| `assignedTo` | ObjectId | Yes | FK â†’ User | Assignee |
| `attachments` | Embedded[] | No | â€“ | http(s) url only |
| `fileIds` | ObjectId[] | No | FK â†’ File | Linked files |
| `linkedTask` | ObjectId | Yes | FK â†’ Task | Converted task |
| `createdAt`, `updatedAt` | Date | No | â€“ | Timestamps |

#### File

| Field | Type | Null | Key | Description |
| --- | --- | --- | --- | --- |
| `_id` | ObjectId | No | PK | File identifier |
| `project` | ObjectId | No | FK â†’ Project | Parent project |
| `name` | String | No | â€“ | Stored filename |
| `originalName` | String | No | â€“ | Uploader filename |
| `mimeType` | String | No | â€“ | Validated MIME |
| `size` | Number | No | â€“ | â‰¤ 25 MB |
| `storagePath` | String | No | select:false | Private disk path |
| `folder` | Enum | No | â€“ | requirements/designs/deliverables/contracts/other |
| `uploadedBy` | ObjectId | No | FK â†’ User | Uploader |
| `isInternal` | Boolean | No | â€“ | Client never receives internal files |
| `version` | Number | No | â€“ | Starts at 1 |
| `versions` | Embedded[] | No | â€“ | storagePath, size, uploadedBy, uploadedAt |
| `createdAt`, `updatedAt` | Date | No | â€“ | Timestamps |

#### Comment

| Field | Type | Null | Key | Description |
| --- | --- | --- | --- | --- |
| `_id` | ObjectId | No | PK | Comment identifier |
| `project` | ObjectId | No | FK â†’ Project | Scope |
| `entityType` | Enum | No | â€“ | project/requirement/task/issue |
| `entityId` | ObjectId | No | Polymorphic | Target document id |
| `author` | ObjectId | No | FK â†’ User | Commenter |
| `text` | String | No | â€“ | Sanitized rich text |
| `mentions` | ObjectId[] | No | FK â†’ User | Mentioned users |
| `parent` | ObjectId | Yes | FK â†’ Comment | Thread parent |
| `isInternal` | Boolean | No | â€“ | Hidden from clients |
| `reactions` | Embedded[] | No | â€“ | emoji + users |
| `attachments` | Embedded[] | No | â€“ | http(s) url only |
| `fileIds` | ObjectId[] | No | FK â†’ File | Linked files |
| `editedAt` | Date | Yes | â€“ | Last edit |
| `createdAt`, `updatedAt` | Date | No | â€“ | Timestamps |

#### Notification

| Field | Type | Null | Key | Description |
| --- | --- | --- | --- | --- |
| `_id` | ObjectId | No | PK | Notification identifier |
| `user` | ObjectId | No | FK â†’ User | Recipient |
| `project` | ObjectId | No | FK â†’ Project | Context |
| `type` | Enum | No | â€“ | task_assigned, mention, requirement_status_changed, issue_status_changed, task_client_review, project_status_changed, task_due_reminder, task_overdue |
| `message` | String | No | â€“ | Human-readable text |
| `link` | String | No | â€“ | Frontend route |
| `isRead` | Boolean | No | â€“ | Read flag |
| `createdAt`, `updatedAt` | Date | No | â€“ | Timestamps |

#### ActivityLog

| Field | Type | Null | Key | Description |
| --- | --- | --- | --- | --- |
| `_id` | ObjectId | No | PK | Activity identifier |
| `project` | ObjectId | No | FK â†’ Project | Scope |
| `actor` | ObjectId | No | FK â†’ User | Who performed action |
| `action` | Enum | No | â€“ | project_created, task_updated, comment_deleted, issue_converted_to_task etc. |
| `entityType` | Enum | No | â€“ | project/member/status/requirement/task/comment/issue |
| `entityId` | ObjectId | Yes | â€“ | Affected entity |
| `meta` | Mixed | No | â€“ | Additional context |
| `createdAt` | Date | No | â€“ | Only createdAt timestamp |

#### ContactMessage

| Field | Type | Null | Key | Description |
| --- | --- | --- | --- | --- |
| `_id` | ObjectId | No | PK | Message identifier |
| `name` | String(2â€“80) | No | â€“ | Sender name |
| `email` | String | No | â€“ | Sender email |
| `subject` | String(3â€“150) | No | â€“ | Subject |
| `message` | String(10â€“2000) | No | â€“ | Sanitized message |
| `status` | Enum | No | â€“ | new/read/resolved |
| `ip` | String | No | â€“ | Request metadata, admin-only |
| `userAgent` | String | No | â€“ | Request metadata, admin-only |
| `createdAt`, `updatedAt` | Date | No | â€“ | Timestamps |

---

## 7. Design

### 7.1 Screenshots

| Screenshot | File name suggestion | Caption |
| --- | --- | --- |
| Login | `screens/01-login.png` | Split-screen branded login with password show/hide and strength-safe validation |
| Register | `screens/02-register.png` | Registration with strength meter and inline errors |
| Forgot/Reset password | `screens/03-password-flow.png` | Password recovery screens |
| Dashboard | `screens/04-dashboard.png` | Role-aware dashboard cards and charts |
| Projects | `screens/05-projects.png` | Project list with status, health and filters |
| Requirements | `screens/06-requirements.png` | Requirement review and version history |
| Task board | `screens/07-task-board.png` | Drag-drop board with assignee and client review |
| Issues | `screens/08-issues.png` | Issue list with severity/status and conversion |
| Comments | `screens/09-comments.png` | Threaded discussion with mentions and internal flag |
| Files | `screens/10-files.png` | Folder-based private file manager with versions |
| Notifications | `screens/11-notifications.png` | Read/unread notification center |
| Admin users | `screens/12-admin-users.png` | Role and status management |
| Contact messages | `screens/13-admin-contact.png` | Admin triage queue |
| Profile | `screens/14-profile.png` | Public/own profile with avatar and social links |
| Mobile auth | `screens/15-auth-mobile.png` | Slim gradient header and responsive form |
| Favicon/brand | `screens/16-brand.png` | DevPortal logo, dark favicon and PWA icons |

**Screenshot tips**

- Seed realistic data; avoid `test123` names in final report.
- Hide token values, cookies, private file paths and email addresses where not needed.
- Use 100% browser zoom and consistent width for desktop shots.
- Add one-line captions explaining the feature proved by each screenshot.
- Include one mobile shot per major flow to prove responsiveness.

---

## 8. Testing

### 8.1 Testing Strategy (Unit, Integration, System)

| Level | What is tested | Tooling | Example |
| --- | --- | --- | --- |
| **Unit** | Individual functions/components | Jest, Angular unit tests | `hashPassword`, zod schema, `TaskStore` rollback |
| **Integration** | Routes + services + in-memory DB | Jest + supertest + mongodb-memory-server | Login â†’ cookie â†’ refresh; requirement approve â†’ activity log |
| **System** | Complete flows end-to-end | Manual smoke + automated specs | Client creates project â†’ PM assigns â†’ developer completes â†’ client signs off |
| **Security** | RBAC, membership, injection, XSS, internal visibility | `security.test.ts`, route tests | Client cannot call role patch; internal comment hidden |
| **Realtime** | Socket rooms and membership revalidation | `socket.server.test.ts` | Removed member cannot keep receiving room events |
| **Frontend** | Guards, stores, services, forms, public routes | Angular specs | `roleGuard` redirect, contact form validation |
| **Regression** | Existing behavior after changes | Full suites | Branding/auth UI changes do not alter API contracts |

**Commands (from `TESTING.md`)**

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

### 8.2 Comprehensive Test Cases Table

| ID | Area | Steps | Expected result | Coverage |
| --- | --- | --- | --- | --- |
| TC-01 | Auth | Log in with a valid seeded account. | `200`, access token in body, httpOnly refresh cookie, correct role. | Backend `auth.test.ts` |
| TC-02 | Auth | Log in with a wrong password. | `401`, no access token issued. | Backend `auth.test.ts` |
| TC-03 | Auth | Call `/refresh` with a valid refresh cookie. | New access token and rotated refresh cookie. | Backend `auth.test.ts` |
| TC-04 | Auth | Deactivate a user, then call an authenticated route. | `401`; current `isActive` checked every request. | Backend `security.test.ts` |
| TC-05 | RBAC | Client calls `PATCH /api/users/:id/role`. | `403`; admin-only. | Backend `security.test.ts` |
| TC-06 | Projects | Client B requests project A by id. | `403`/`404`; membership enforced. | Backend `project.service.test.ts` |
| TC-07 | Requirements | Client submits draft, PM approves it. | `draft â†’ submitted â†’ under_review â†’ approved`; activity logged. | Backend `requirement.service.test.ts` |
| TC-08 | Requirements | Try to edit an approved requirement. | Edit rejected to protect approved scope. | Backend `requirement.service.test.ts` |
| TC-09 | Requirements | Create a change request from approved requirement. | New requirement stores `changeRequestOf`. | Backend `requirement.service.test.ts` |
| TC-10 | Tasks | PM creates a task and assigns a developer. | Assignee stored; assignee notified. | Backend `task.service.test.ts` |
| TC-11 | Tasks | Developer updates assigned then unassigned task. | Assigned succeeds; unassigned `403`. | Backend `task.service.test.ts` |
| TC-12 | Tasks | Log `0.25` then `0` hours. | First accepted; second fails validation. | Backend `task.service.test.ts` |
| TC-13 | Tasks | Move task on board; simulate failed save. | Order persists; Angular store rolls back. | Frontend `task.store.spec.ts` |
| TC-14 | Tasks | Client approves a delivered task. | `clientReview.status = approved`, `by`/`at` set. | Backend `task.service.test.ts` |
| TC-15 | Issues | Client raises a bug; PM reviews it. | Auto-assigned to PM; status starts `open`. | Backend `issue.routes.test.ts` |
| TC-16 | Issues | PM converts an issue into a task. | `linkedTask`/`linkedIssue` reference each other. | Backend `issue.routes.test.ts` |
| TC-17 | Comments | PM writes internal comment; client lists comments. | Internal comment absent from client response. | Backend `comment.routes.test.ts` |
| TC-18 | Comments | Mention a teammate in a comment. | Notification and realtime event sent. | Backend `comment.routes.test.ts`, `socket.server.test.ts` |
| TC-19 | Files | Upload `.exe` and 26 MB PDF. | Both rejected by extension/MIME/size validation. | Backend `file.routes.test.ts` |
| TC-20 | Files | Upload a new version of an existing PDF. | `version` increments; old versions retained. | Backend `file.routes.test.ts` |
| TC-21 | Files | Mark a file internal, then list as client. | Internal file not returned. | Backend `file.routes.test.ts` |
| TC-22 | Delivery | Client signs off completed project with rating 4. | `deliverySignOff` stores signer, time, rating, feedback. | Backend `sign-off.service.test.ts` |
| TC-23 | Security | Send `$where`/`$ne` operators in query params. | Rejected by zod/mongo-sanitize. | Backend `security.test.ts` |
| TC-24 | Security | Post rich text containing `<script>`. | Stored HTML sanitized before rendering. | Backend `security.test.ts` |
| TC-25 | Profile | Update GitHub handle and full LinkedIn URL. | Both accepted; links render correctly. | Backend `user.test.ts`, Frontend `profile.service.spec.ts` |
| TC-26 | Profile | Upload 2 MB PNG, then `.gif`. | PNG stored/served; `.gif` rejected. | Backend `user.test.ts` |
| TC-27 | Profile | Paste `http(s)` avatar URL, save, open as another user. | External image shown; old file removed; broken image falls back to initials. | Backend `user.test.ts`, Frontend `user-avatar.component.spec.ts` |
| TC-28 | Profile | Request another user's public profile. | Work/social fields returned; email/storage paths absent. | Backend `user.test.ts` |
| TC-29 | Dashboards | Seed tasks, issues and time logs; load dashboards. | Counts, hours, workload and aging buckets match fixtures. | Backend `dashboard.service.test.ts` |
| TC-30 | Frontend | Developer navigates to PM-only route. | `roleGuard` redirects away. | Frontend `role.guard.spec.ts` |
| TC-31 | Search | Search projects, tasks, requirements with a keyword. | Only accessible documents returned. | Backend `search.service.test.ts` |
| TC-32 | Notifications | Mark one then all notifications read. | Read flags update; unread count decreases. | Backend `notification.routes.test.ts` |
| TC-33 | Avatar viewer | Open another profile and click picture. | Viewer opens; outside click/`Esc` closes. | Frontend developer-profile component |
| TC-34 | Contact | Submit valid public message while signed out. | `201`, saved with `status: new`, ip/userAgent absent publicly. | Backend `contact.routes.test.ts` |
| TC-35 | Contact | Submit invalid name/email/subject/message. | `422` with field details; nothing saved. | Backend `contact.routes.test.ts` |
| TC-36 | Contact | Fill honeypot, then submit `<script>`. | Honeypot `201` without save; real text sanitized. | Backend `contact.routes.test.ts` |
| TC-37 | Contact | POST six messages from same IP in 15 minutes. | First five succeed; sixth `429`. | Backend `contact.routes.test.ts` |
| TC-38 | Contact | Admin lists `?status=new` and patches one resolved. | Paginated data; status persists with metadata. | Backend `contact.routes.test.ts` |
| TC-39 | Contact | Non-admin calls list/status endpoints. | Both `403`. | Backend `contact.routes.test.ts` |
| TC-40 | Contact form | Submit empty/short Angular form. | Inline errors; no HTTP request sent. | Frontend `contact.component.spec.ts` |
| TC-41 | Contact form | Submit valid data; simulate server failure. | Success resets form; failure keeps values and shows error snackbar. | Frontend `contact.component.spec.ts` |
| TC-42 | Public pages | Open `/about` and `/contact` signed out. | Both render in public shell; no auth redirect; Contact shows `chetanpawar8125@gmail.com`. | Frontend `public.routes.spec.ts` |

### 8.3 Defects & Resolutions

| ID | Finding | Severity | Before | Fix | Status |
| --- | --- | --- | --- | --- | --- |
| D-01 | Stale JWT role/deactivated user | High | Access token role claim trusted for 15 min | Load current `role` and `isActive` from DB each request | Closed |
| D-02 | Stale Socket.IO privileges | High | Socket kept old role and cached rooms | Revalidate on handshake/join/typing; revoke access on member removal | Closed |
| D-03 | Password-reset secrets logged | High | Reset URL printed to stdout | Removed log; OTPs are hashed and never logged | Closed |
| D-04 | Missing rate limits | High | Refresh/logout/reset/upload/search unbounded | Added global, auth, OTP send/resend/verify, reset, upload and search limiters | Closed |
| D-05 | Unsafe attachment URL schemes | High | `javascript:` URLs accepted | Shared `httpAttachmentUrlSchema` allows only http/https | Closed |
| D-06 | Internal file storage path exposed | High | Public responses included `storagePath` | Removed from public DTOs; server resolves paths | Closed |
| D-07 | Path traversal risk | Medium | Paths came from persisted data | `LocalDiskStorage.resolvePath` rejects outside-root paths; added spec | Closed |
| D-08 | Seed credentials printed | Medium | `npm run seed` printed passwords | Print roles/emails only; support env overrides | Closed |
| D-09 | OTP interpolated into HTML | Medium | Raw value in email HTML | Escaped with shared `escapeHtml` helper | Closed |
| D-10 | Refresh tokens survived privilege change | Medium | Old hashes valid after role/status change | Clear `refreshTokenHash` on role/status change | Closed |
| D-11 | Verbose 404/upload errors | Medium | Method/URL and raw multer text echoed | Static `Route not found`; generic upload error | Closed |
| D-12 | No `Cache-Control` on API | Medium | Sensitive responses could be cached | `Cache-Control: no-store` on all `/api` responses | Closed |
| D-13 | Profile picture exposure | Medium | Public image could leak path/non-image content | 2 MB PNG/JPEG only, private store, bytes served with `nosniff`, fallback initials | Closed |
| D-14 | Requirement drafts shared across accounts | Medium | localStorage key lacked user id | Draft key now includes current user id | Closed |
| D-15 | Cookie hardening verification | Medium | Needed confirmation | Automated test verifies httpOnly/SameSite/Secure/path and `TRUST_PROXY` | Closed |
| D-16 | CSP/headers verification | Medium | Needed confirmation | Helmet, no-referrer and `nosniff` checked by `security.test.ts` | Closed |

### 8.4 Test Results Summary

| Layer | Automated files | Documented cases | Notes |
| --- | ---: | ---: | --- |
| Backend routes/integration | 9 | 24 | Auth, users, security, health, comments, files, issues, notifications, contact |
| Backend services | 7 | 14 | Project, requirement, task, sign-off, search, dashboard, storage |
| Backend realtime | 1 | 2 | Room isolation and membership revalidation |
| Frontend | 10 | 8 | Guards, auth flow, store, profile, avatar, contact, public routes |
| **Total** | **27** | **42** | Full catalog in `TESTING.md` |

**Recorded outcomes**

- Security review (18 Nov 2026): **6 high** and **10 medium** priority findings fixed.
- Backend `npm audit`: 20 moderate, **0 high/critical** remaining; all in Jest 30 toolchain
  or `node-cron` transitive `uuid`, tracked as follow-up.
- Frontend `npm audit`: **0 vulnerabilities**.
- Manual smoke: client create â†’ PM assign â†’ developer update â†’ client approve confirmed as
  the primary end-to-end path.

> Is documentation task me fresh test execution nahi kiya gaya; upar wale numbers repo ke
> `TESTING.md` aur `SECURITY_REVIEW.md` se liye gaye hain.

---

## 9. Project Conclusion

### 9.1 Implementation Details & Achievements

- Complete Express + strict TypeScript backend with layered routes/controllers/services/models.
- Mongoose models for all eleven collections with enums, indexes and references.
- JWT access + rotated refresh cookie auth with current-user RBAC on every request.
- Project membership isolation aur internal comment/file hiding backend par enforce.
- Requirement lifecycle with versions, review notes aur change requests.
- Task board with assignment, subtasks, time logs, board order aur client review.
- Issue lifecycle with severity/status aur issue-to-task conversion.
- Socket.IO notifications with room revalidation aur access revocation.
- Private file storage with extension/MIME/size validation aur versioning.
- Activity log, dashboards, search, delivery sign-off aur public contact flow.
- Angular standalone UI with signals, OnPush, lazy routes, Material aur reactive forms.
- DevPortal brand identity: SVG logo, dark-mode safe favicon, Apple/PWA icons, manifest,
  OG image aur consistent auth layout.

### 9.2 Business/Academic Impact

- Client aur dev team ke beech communication traceable aur audit-friendly hua.
- Requirement se task tak traceability milne se scope creep kam hua.
- Developers ko sirf assigned work dikhne se focus aur ownership badha.
- Internal discussions client tak leak hone se roke gaye.
- Delivery sign-off se acceptance dispute kam hua.
- Dashboards se PM ko workload aur aging ka tvarin mila.
- Security hardening se role escalation, XSS aur path traversal risks band hue.

### 9.3 Challenges Overcome

| Challenge | How it was overcome |
| --- | --- |
| Stale token privileges | DB se current role/isActive check on every request |
| Socket room staleness | Handshake aur join par membership revalidate; revoke API |
| Internal data leakage | `isInternal` filtering in services aur public DTOs |
| Path traversal | `resolvePath` guard plus dedicated storage spec |
| Upload abuse | 25 MB size, 20 files, extension/MIME allowlist, per-user limiter |
| Noisy errors | Static messages aur sanitized logs |
| Favicon invisible in dark tabs | Dark surface + violet outline + white mark SVG |
| Auth UI inconsistency | Shared `auth-layout`, `password-field` aur `password-strength` |
| Logo size drift | CSS vars `--logo-size` aur `--logo-font-size` from one place |

### 9.4 Future Scope

1. Redis-backed rate limiting for multi-replica deployments.
2. Object storage with presigned URLs aur virus scanning.
3. Gantt-style project timeline aur milestone tracking.
4. Advanced reporting: velocity, cycle time aur client satisfaction trends.
5. Email digest notifications with user-specific schedules.
6. Mobile app using the same API.
7. Multi-language UI.
8. SSO/OAuth provider support.
9. Automated backup/restore drill for MongoDB.
10. AI-assisted requirement summarization with human review.

### 9.5 Final Recommendations

1. Role aur membership checks hamesha backend par rakho; UI hiding security nahi hai.
2. Secrets sirf environment se do; `.env.example` ko update rakho.
3. Production me HTTPS, HSTS aur `Secure` cookies enforce karo.
4. Har schema change ke baad `TESTING.md` ke commands dobara chalao.
5. Internal flags ko kisi bhi naye list/detail endpoint par default filter karo.
6. Socket events par kabhi bhi raw document mat bhejo; public DTO use karo.
7. Uploads aur rich text ke validation rules ko centralized rakho.
8. Brand tokens aur icon generator se assets regenerate karo, manually edit mat karo.

---

## 10. References

### 10.1 Websites

| Source | Use |
| --- | --- |
| https://nodejs.org/ | Node.js runtime documentation |
| https://expressjs.com/ | Express routing and middleware reference |
| https://mongoosejs.com/ | Mongoose schema, refs and timestamps |
| https://angular.dev/ | Angular standalone components, signals and CLI |
| https://material.angular.io/ | Angular Material components |
| https://socket.io/ | Realtime rooms and events |
| https://zod.dev/ | Runtime schema validation |
| https://owasp.org/ | RBAC, XSS, injection and cookie best practices |
| https://mermaid.js.org/ | ER/DFD/flow diagram syntax used above |
| https://draw.io/ | Diagram drawing and layout |

### 10.2 Tools & Resources

| Tool | Purpose |
| --- | --- |
| VS Code | Code editing |
| Git & GitHub | Version control and collaboration |
| Docker Compose | Local MongoDB and app services |
| Postman | API request testing |
| Jest + supertest | Backend unit/integration tests |
| mongodb-memory-server | Isolated test database |
| Angular CLI + Karma/Jest builder | Frontend build and unit tests |
| npm audit | Dependency vulnerability checks |
| Mermaid / draw.io / Lucidchart | Diagrams |
| PDFKit + Nodemailer | PDF reports and email delivery |

### 10.3 AI Tools

| Tool | Use in project |
| --- | --- |
| ChatGPT / OpenAI | Requirement drafting, documentation structure, test-case wording |
| GitHub Copilot | Boilerplate code and refactoring suggestions |
| Claude / Gemini | Review of diagram descriptions and report language |
| Grammarly | Grammar and clarity cleanup |

> AI-generated text was reviewed, corrected and verified against the repository before
> inclusion. No runtime logic was accepted without build/test verification.

### 10.4 Project Work Declaration

I declare that this documentation describes the work carried out for the DevPortal project
in this repository. The diagrams, tables, test catalog and conclusions were prepared from
the implemented code, `TESTING.md` and `SECURITY_REVIEW.md`. External websites and AI tools
were used only for reference, learning and language assistance. No copied submitted work
from another student or project is included. All sources and tools that influenced the
work are acknowledged above.

| Field | Detail |
| --- | --- |
| Student name | ____________________ |
| Roll number | ____________________ |
| Project title | DevPortal â€“ Client-Developer Communication & Project Management Platform |
| Supervisor | ____________________ |
| Submission date | ____________________ |
| Signature | ____________________ |
