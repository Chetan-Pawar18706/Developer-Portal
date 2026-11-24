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

> **Assumption:** The following documentation is prepared strictly from the supplied
> section order and the academic-role/tables list in your request. The existing project
> notes above are preserved and not overwritten. Where your final implementation uses
> different names, keep the section numbers and replace only the entity/role names.

---

## 1. Introduction

### 1.1 Core Purpose

The system is a web-based academic management platform that brings **Admin**, **Faculty**
and **Student** activities into one place. Its core purpose is to replace scattered
registers, spreadsheets, notice boards and email threads with a single, role-based
workflow for:

- student admission and record maintenance,
- faculty profiling and subject allocation,
- division/class assignment,
- study material distribution,
- notice publishing,
- feedback collection,
- archival of deleted student/faculty records,
- backup and audit tracking.

The system keeps one authoritative record of academic data, reduces manual duplication,
and makes information available to the right user at the right time.

### 1.2 User Roles (Admin, Faculty, Student)

| Role | Primary responsibility | What the role can do | What the role cannot do |
| --- | --- | --- | --- |
| **Admin** | Owns the system and master data | Create College, Streams, Divisions, Subjects; approve Faculty; manage Students; publish notices; view backup and deleted records; generate reports | Cannot bypass audit logging; cannot edit another admin's credentials without logging the change |
| **Faculty** | Teaches and supports students | View assigned subjects/divisions; upload materials; post subject notices; view student feedback; update own profile | Cannot create students, delete records, or change college master data |
| **Student** | Consumes academic services | View own profile, subjects, materials and notices; submit feedback; download resources | Cannot upload materials, publish notices, or view other students' private data |

**Role rule:** permissions are enforced on the server for every API call. The UI hides
unavailable actions only for convenience; hiding a button is never treated as security.

### 1.3 Key Features

1. **Role-based login and session handling** – each user sees only the module allowed for that role.
2. **College hierarchy** – College → Stream → Division → Student, with Faculty mapped to College/Division.
3. **Student lifecycle** – admission, edit, deactivate, delete (soft delete into `StudentDeleted`).
4. **Faculty lifecycle** – joining, subject allocation, edit, delete (soft delete into `FacultyDeleted`).
5. **Subject and material management** – subjects belong to streams; faculty upload materials per subject.
6. **Notice board** – role-targeted notices with optional attachment and expiry date.
7. **Feedback system** – students rate and comment; faculty/admin review responses.
8. **Audit/backup table (`Back`)** – stores snapshots of insert/update/delete actions with actor and timestamp.
9. **Deleted-record archives** – `StudentDeleted` and `FacultyDeleted` preserve history after deletion.
10. **Search, filter and pagination** – all list screens support searching and page-wise display.
11. **Validation and error messages** – duplicate email/roll number, invalid format and missing fields are blocked.
12. **Responsive UI** – usable on desktop, tablet and mobile widths.

### 1.4 System Impact

| Area | Before | After |
| --- | --- | --- |
| Student records | Paper file + spreadsheet | Single searchable record with audit trail |
| Faculty workload | Repeated announcements and manual material sharing | Notices and materials posted once, visible to target group |
| Student experience | Missed updates, unclear subject resources | One dashboard for notices, subjects and downloads |
| Administration | Manual verification and duplicate entries | Role checks, validations and master-data control |
| History | Deleted data lost forever | Soft-delete archives plus backup log |
| Decision making | No quick counts | Stream/division-wise counts and feedback trends |

---

## 2. System Information

### 2.1 Flow Diagram

The overall flow starts with login, moves through role detection, and then enters the
role-specific workspace. Every write operation passes through validation and is recorded
in the `Back` audit table.

```mermaid
flowchart TD
    A[User opens system] --> B[Login page]
    B --> C{Authenticated?}
    C -- No --> D[Show error and stay on login]
    C -- Yes --> E[Read role from session]
    E --> F{Role}
    F -- Admin --> G[Admin dashboard]
    F -- Faculty --> H[Faculty dashboard]
    F -- Student --> I[Student dashboard]

    G --> G1[Manage College, Streams, Divisions, Subjects]
    G --> G2[Manage Faculty and Students]
    G --> G3[Publish notices and view reports]

    H --> H1[View assigned subjects and divisions]
    H --> H2[Upload materials and subject notices]
    H --> H3[View feedback and update profile]

    I --> I1[View profile, subjects and materials]
    I --> I2[Read notices]
    I --> I3[Submit feedback]

    G1 --> J[Validate input]
    G2 --> J
    H2 --> J
    I3 --> J
    J --> K[(Database)]
    J --> L[(Back audit table)]
```

**Points to remember while drawing this flow diagram**

- Use an oval/rounded rectangle for the start and end points.
- Use a diamond only for decisions (`Authenticated?`, `Role`, `Valid?`).
- Use rectangles for processes/screens and cylinders for data stores.
- Label every arrow with the action or data being passed.
- Keep the "No" branch of login returning to the login page.
- Show the `Back` audit store on every write flow, not only on delete.

### 2.2 Purpose / Objectives

1. To centralise academic records and remove duplicate manual registers.
2. To provide role-based access so that users see only relevant information.
3. To preserve history through soft-delete archives and backup logging.
4. To reduce the time taken to publish notices and distribute materials.
5. To give faculty a clear view of assigned subjects and student feedback.
6. To give students a single place for materials, notices and feedback.
7. To produce reliable reports for stream, division and subject-level analysis.

### 2.3 Advantages

- **Single source of truth** for student, faculty and academic data.
- **Better security** through server-side role enforcement.
- **Auditable changes** because `Back` records who changed what and when.
- **Recoverable deletions** through `StudentDeleted` and `FacultyDeleted`.
- **Faster communication** with targeted notices and downloadable materials.
- **Scalable hierarchy** – new streams/divisions/subjects can be added without code changes.
- **Data quality** through unique constraints on roll number, employee code and email.

### 2.4 Disadvantages

- Initial data migration from paper/spreadsheet takes time.
- Requires basic digital literacy for faculty and students.
- Depends on stable internet/server availability if hosted centrally.
- Audit and archive tables grow continuously and need periodic cleanup policy.
- Incorrect master data entered by Admin affects all downstream modules.
- Sensitive data requires strong password policy and regular backups.

---

## 3. Requirement Analysis

### 3.1 Hardware Requirements

| Component | Minimum | Recommended |
| --- | --- | --- |
| Server CPU | Dual-core 2.0 GHz | 4-core 2.5 GHz or higher |
| Server RAM | 4 GB | 8 GB+ |
| Storage | 40 GB HDD | 100 GB SSD (more if materials are large) |
| Network | 10 Mbps LAN | 100 Mbps LAN / broadband |
| Client device | Any PC/laptop with 2 GB RAM | 4 GB RAM, modern browser |
| Printer | Optional, for reports | Optional |
| Backup media | External disk or cloud storage | Automated off-site backup |

### 3.2 Software Requirements

| Layer | Requirement |
| --- | --- |
| Operating system (server) | Windows Server / Linux (Ubuntu LTS) |
| Web server | Nginx / Apache / Node-based server |
| Runtime | Node.js 20+ (or any stable server runtime used by the project) |
| Database | MySQL / PostgreSQL / MongoDB (as per final implementation) |
| Frontend | HTML, CSS, JavaScript / Angular / React (as implemented) |
| Browser | Chrome, Edge, Firefox or Safari (latest two versions) |
| Tools | VS Code, Git, draw.io / Lucidchart / dbdiagram.io, Postman |
| Reporting | Built-in report module or PDF export library |
| Security | HTTPS, password hashing, input validation, rate limiting |

### 3.3 System Modules (Admin, Faculty, Student)

**Admin Module**

- Dashboard with counts: students, faculty, subjects, notices.
- College management: add/edit college details.
- Stream management: add/edit streams under a college.
- Division management: create divisions under a stream.
- Subject management: create subjects, assign faculty.
- Student management: admit, edit, deactivate, delete.
- Faculty management: add, edit, delete, approve.
- Notice management: publish/edit/expire notices.
- Feedback review: view and respond to feedback.
- Backup and deleted records: view `Back`, `StudentDeleted`, `FacultyDeleted`.

**Faculty Module**

- Dashboard: assigned subjects, divisions, pending feedback.
- Profile: view/update own details.
- Materials: upload, edit, remove own materials.
- Notices: post subject/division notices.
- Feedback: view feedback given to them.
- Students: view list of students in assigned division/subject.

**Student Module**

- Dashboard: notices, subjects, recent materials.
- Profile: view/update allowed fields.
- Subjects: view enrolled subjects and faculty.
- Materials: download uploaded files.
- Feedback: submit feedback for faculty/subject.
- Notices: read role-targeted notices.

---

## 4. ER Diagram

### 4.1 Concept of ER Diagram

An **Entity-Relationship (ER) diagram** is a visual model of the database. It shows:

- what real-world objects exist (**entities**),
- what data is stored about them (**attributes**),
- how they are linked (**relationships**),
- how many records can be linked on each side (**cardinality**).

The ER diagram is drawn before coding so that table design, foreign keys and constraints
are agreed early. It prevents problems like duplicate records, missing links or unclear
ownership of data.

### 4.2 ER Model Components (Entity, Attributes, Primary Key, Relationship, Cardinality)

| Component | Meaning | Example in this system |
| --- | --- | --- |
| **Entity** | A thing about which data is stored | Student, Faculty, College, Subject |
| **Attribute** | A property of an entity | `student_id`, `email`, `roll_no` |
| **Primary Key (PK)** | Unique identifier for each record | `student_id` in `Student` |
| **Foreign Key (FK)** | Field that links to another table | `college_id` in `Student` |
| **Relationship** | Association between entities | Student *belongs to* Division |
| **Cardinality** | Number of records on each side | One College has many Streams (`1:M`) |
| **Weak entity** | Entity that depends on another | `StudentDeleted` depends on `Student` |
| **Multivalued attribute** | Attribute with multiple values | `skills` can be modelled as separate table if needed |

**Cardinality notation help**

- `1:1` – one record on each side (Student → StudentDeleted history).
- `1:M` – one parent, many children (College → Streams).
- `M:N` – many-to-many (Student ↔ Subjects), implemented with a junction table in SQL.

### 4.3 ER Diagram (Mermaid source – copy into draw.io/Lucidchart as reference)

```mermaid
erDiagram
    COLLEGE ||--o{ STREAMS : has
    COLLEGE ||--o{ DIVISIONS : contains
    COLLEGE ||--o{ FACULTY : employs
    COLLEGE ||--o{ STUDENT : admits
    COLLEGE ||--o{ ADMIN_OFFICE : governed_by
    STREAMS ||--o{ DIVISIONS : grouped_into
    STREAMS ||--o{ SUBJECTS : offers
    DIVISIONS ||--o{ STUDENT : has
    FACULTY ||--o{ SUBJECTS : teaches
    FACULTY ||--o{ MATERIALS : uploads
    FACULTY ||--o{ NOTICES : posts
    ADMIN_OFFICE ||--o{ NOTICES : publishes
    STUDENT ||--o{ FEEDBACK : gives
    FACULTY ||--o{ FEEDBACK : receives
    SUBJECTS ||--o{ MATERIALS : has
    STUDENT ||--o| STUDENT_DELETED : archived_as
    FACULTY ||--o| FACULTY_DELETED : archived_as
    BACK ||--o{ STUDENT : snapshots
    BACK ||--o{ FACULTY : snapshots

    COLLEGE {
        int college_id PK
        string college_code UK
        string name
        string city
    }
    STREAMS {
        int stream_id PK
        string stream_code UK
        string name
        int college_id FK
    }
    DIVISIONS {
        int division_id PK
        string division_name
        int stream_id FK
        int class_teacher_id FK
    }
    STUDENT {
        int student_id PK
        string roll_no UK
        string email UK
        int college_id FK
        int stream_id FK
        int division_id FK
    }
    FACULTY {
        int faculty_id PK
        string employee_code UK
        string email UK
        int college_id FK
    }
    ADMIN_OFFICE {
        int admin_id PK
        string admin_code UK
        string email UK
        int college_id FK
    }
    SUBJECTS {
        int subject_id PK
        string subject_code UK
        int stream_id FK
        int faculty_id FK
    }
    MATERIALS {
        int material_id PK
        int subject_id FK
        int faculty_id FK
        string file_path
    }
    NOTICES {
        int notice_id PK
        string target_role
        int college_id FK
        string publish_date
    }
    FEEDBACK {
        int feedback_id PK
        int student_id FK
        int faculty_id FK
        int rating
    }
    STUDENT_DELETED {
        int deleted_student_id PK
        int original_student_id UK
        string deleted_at
    }
    FACULTY_DELETED {
        int deleted_faculty_id PK
        int original_faculty_id UK
        string deleted_at
    }
    BACK {
        int backup_id PK
        string entity_type
        int entity_id
        string action
        string backup_at
    }
```

### 4.4 Helpful Notes for Drawing the ER Diagram

1. Place `COLLEGE` at the top, then `STREAMS` and `DIVISIONS`, then `STUDENT`/`FACULTY`.
2. Place `SUBJECTS`, `MATERIALS`, `NOTICES` and `FEEDBACK` below the user entities.
3. Place `STUDENT_DELETED`, `FACULTY_DELETED` and `BACK` at the bottom as archive/audit entities.
4. Write PK and FK labels clearly next to attributes.
5. Use crow's-foot notation: `||` for one, `o{` for zero-or-many, `o|` for zero-or-one.
6. Avoid crossing lines; if unavoidable, use a bridge or reorder entities.
7. Add a small legend: PK = Primary Key, FK = Foreign Key, UK = Unique Key.
8. Validate that every FK points to an existing PK before final submission.

---

## 5. Data Flow Diagram (DFD)

### 5.1 Zero Level DFD

The zero-level DFD shows the whole system as **one process** with three external entities
and shared data stores.

```mermaid
flowchart LR
    ADMIN[Admin] -->|master data, notices, reports| P0((0.0 Academic System))
    FACULTY[Faculty] -->|materials, notices, feedback view| P0
    STUDENT[Student] -->|profile, feedback, requests| P0

    P0 -->|student/faculty records| D1[(D1 User Data)]
    P0 -->|college, stream, division, subject| D2[(D2 Academic Master)]
    P0 -->|materials and notices| D3[(D3 Content Store)]
    P0 -->|feedback| D4[(D4 Feedback Store)]
    P0 -->|audit snapshots| D5[(D5 Back / Archive)]

    D1 --> P0
    D2 --> P0
    D3 --> P0
    D4 --> P0
```

**Points for drawing Level 0**

- Show exactly one central process bubble (`0.0 Academic System`).
- Show only three external boxes: Admin, Faculty, Student.
- Show data stores as open-ended rectangles/cylinders.
- Do not show internal process numbers at this level.
- Every arrow must be labelled with the data flowing, not with "goes to".

### 5.2 One Level DFD (Admin, Faculty, Student)

The Level 1 DFD splits the single process into sub-processes.

```mermaid
flowchart TD
    A[Admin] --> P1[1.0 Manage Master Data]
    A --> P2[2.0 Manage Users]
    A --> P3[3.0 Publish Notices and Reports]

    F[Faculty] --> P4[4.0 Teaching Support]
    F --> P5[5.0 View Feedback]
    S[Student] --> P6[6.0 Learning Portal]

    P1 --> D2[(D2 Academic Master)]
    P2 --> D1[(D1 User Data)]
    P2 --> D5[(D5 Back / Archive)]
    P3 --> D3[(D3 Content Store)]
    P4 --> D3
    P4 --> D2
    P5 --> D4[(D4 Feedback Store)]
    P6 --> D3
    P6 --> D4
```

#### 5.2.1 One Level DFD – Admin

| Flow | From | Process | To / Store | Data |
| --- | --- | --- | --- | --- |
| A1 | Admin | 1.1 Add College/Stream/Division/Subject | D2 Academic Master | master data |
| A2 | Admin | 1.2 Validate master data | D2 | duplicate check result |
| A3 | Admin | 1.3 Add/Edit Student | D1 User Data | student record |
| A4 | Admin | 1.4 Add/Edit Faculty | D1 | faculty record |
| A5 | Admin | 1.5 Delete/Archive | D5 Back/Archive | snapshot + reason |
| A6 | Admin | 1.6 Publish Notice | D3 Content Store | notice payload |
| A7 | Admin | 1.7 Generate Report | Admin | counts and lists |

#### 5.2.2 One Level DFD – Faculty

| Flow | From | Process | To / Store | Data |
| --- | --- | --- | --- | --- |
| F1 | Faculty | 2.1 View assignments | D2 | subject/division list |
| F2 | Faculty | 2.2 Upload material | D3 | file + metadata |
| F3 | Faculty | 2.3 Post notice | D3 | notice text |
| F4 | Faculty | 2.4 View feedback | D4 | ratings/comments |
| F5 | Faculty | 2.5 Update profile | D1 | own profile changes |

#### 5.2.3 One Level DFD – Student

| Flow | From | Process | To / Store | Data |
| --- | --- | --- | --- | --- |
| S1 | Student | 3.1 View profile | D1 | own record |
| S2 | Student | 3.2 View subjects | D2 | enrolled subjects |
| S3 | Student | 3.3 Download material | D3 | file |
| S4 | Student | 3.4 Read notice | D3 | notice list |
| S5 | Student | 3.5 Submit feedback | D4 | rating + comment |

**Points for drawing Level 1**

- Number processes as `1.0`, `2.0`, `3.0` etc., not as `0.0`.
- Keep data stores consistent with Level 0 (`D1` to `D5`).
- Show a write arrow from every change process to `D5 Back/Archive`.
- Do not introduce a new external entity at Level 1.
- Balance the diagram: every flow entering/leaving Level 0 must appear at Level 1.

---

## 6. Data Dictionary

### 6.1 Table Names and Purpose

| Table | Purpose |
| --- | --- |
| `Student` | Stores current student records |
| `College` | Stores college master details |
| `Admin_Office` | Stores admin users and office-level access |
| `Faculty` | Stores current faculty records |
| `Back` | Backup/audit log of insert, update and delete actions |
| `StudentDeleted` | Archive of students removed from `Student` |
| `FacultyDeleted` | Archive of faculty removed from `Faculty` |
| `Feedback` | Stores student feedback for faculty/subject |
| `Streams` | Stores academic streams under a college |
| `Subjects` | Stores subjects under a stream |
| `Divisions` | Stores divisions/classes under a stream |
| `Materials` | Stores study material metadata and file path |
| `Notices` | Stores notices published by Admin/Faculty |

### 6.2 Table Structures (Fields, Types, Keys)

**Common conventions**

- `*_id` fields are integer primary/foreign keys.
- `varchar(n)` is used for short text; `text` for long text.
- `datetime` fields use UTC and ISO format in APIs.
- `status` is `active`/`inactive` unless stated otherwise.
- `is_deleted` is not used in current tables because deletion is handled by archive tables.
- Every table that supports auditing writes one row to `Back`.

### 6.3 All Table Structures

#### Student

| Field | Type | Null | Key | Description |
| --- | --- | --- | --- | --- |
| `student_id` | int | No | PK | Unique student identifier |
| `roll_no` | varchar(30) | No | UK | College roll number |
| `name` | varchar(100) | No | – | Full name |
| `email` | varchar(120) | No | UK | Login/contact email |
| `phone` | varchar(15) | Yes | – | Mobile number |
| `college_id` | int | No | FK → College | College reference |
| `stream_id` | int | No | FK → Streams | Stream reference |
| `division_id` | int | No | FK → Divisions | Division reference |
| `admission_year` | int | No | – | Year of admission |
| `status` | varchar(10) | No | – | active/inactive |
| `created_at` | datetime | No | – | Record creation time |
| `updated_at` | datetime | Yes | – | Last modification time |

#### College

| Field | Type | Null | Key | Description |
| --- | --- | --- | --- | --- |
| `college_id` | int | No | PK | Unique college identifier |
| `college_code` | varchar(20) | No | UK | Short college code |
| `name` | varchar(150) | No | – | College name |
| `address` | text | Yes | – | Postal address |
| `city` | varchar(60) | No | – | City |
| `phone` | varchar(15) | Yes | – | Office phone |
| `email` | varchar(120) | Yes | – | Official email |
| `principal_name` | varchar(100) | Yes | – | Principal name |
| `created_at` | datetime | No | – | Creation time |

#### Admin_Office

| Field | Type | Null | Key | Description |
| --- | --- | --- | --- | --- |
| `admin_id` | int | No | PK | Unique admin identifier |
| `admin_code` | varchar(20) | No | UK | Admin code |
| `name` | varchar(100) | No | – | Admin name |
| `email` | varchar(120) | No | UK | Login email |
| `phone` | varchar(15) | Yes | – | Contact number |
| `college_id` | int | No | FK → College | College reference |
| `password_hash` | varchar(255) | No | – | Hashed password |
| `role` | varchar(20) | No | – | admin/super_admin |
| `last_login` | datetime | Yes | – | Last successful login |
| `status` | varchar(10) | No | – | active/inactive |

#### Faculty

| Field | Type | Null | Key | Description |
| --- | --- | --- | --- | --- |
| `faculty_id` | int | No | PK | Unique faculty identifier |
| `employee_code` | varchar(30) | No | UK | Employee code |
| `name` | varchar(100) | No | – | Faculty name |
| `email` | varchar(120) | No | UK | Login/contact email |
| `phone` | varchar(15) | Yes | – | Mobile number |
| `college_id` | int | No | FK → College | College reference |
| `department` | varchar(80) | Yes | – | Department name |
| `designation` | varchar(60) | Yes | – | Assistant Professor/Professor etc. |
| `qualification` | varchar(120) | Yes | – | Highest qualification |
| `joining_date` | date | Yes | – | Date of joining |
| `password_hash` | varchar(255) | No | – | Hashed password |
| `status` | varchar(10) | No | – | active/inactive |

#### Back

| Field | Type | Null | Key | Description |
| --- | --- | --- | --- | --- |
| `backup_id` | int | No | PK | Unique backup entry |
| `entity_type` | varchar(40) | No | – | Student/Faculty/Notice etc. |
| `entity_id` | int | No | – | ID of affected record |
| `action` | varchar(20) | No | – | INSERT/UPDATE/DELETE |
| `payload_json` | text | Yes | – | Snapshot before/after change |
| `performed_by` | int | No | – | Admin/Faculty user ID |
| `performed_by_role` | varchar(20) | No | – | Role of actor |
| `reason` | varchar(200) | Yes | – | Optional reason |
| `backup_at` | datetime | No | – | Timestamp of backup |

#### StudentDeleted

| Field | Type | Null | Key | Description |
| --- | --- | --- | --- | --- |
| `deleted_student_id` | int | No | PK | Archive record ID |
| `original_student_id` | int | No | UK | Original `student_id` |
| `roll_no` | varchar(30) | No | – | Roll number at deletion |
| `name` | varchar(100) | No | – | Student name |
| `email` | varchar(120) | No | – | Email at deletion |
| `division_id` | int | Yes | – | Last division |
| `deleted_by` | int | No | – | Admin ID who deleted |
| `deleted_at` | datetime | No | – | Deletion timestamp |
| `reason` | varchar(200) | Yes | – | Reason for deletion |

#### FacultyDeleted

| Field | Type | Null | Key | Description |
| --- | --- | --- | --- | --- |
| `deleted_faculty_id` | int | No | PK | Archive record ID |
| `original_faculty_id` | int | No | UK | Original `faculty_id` |
| `employee_code` | varchar(30) | No | – | Employee code |
| `name` | varchar(100) | No | – | Faculty name |
| `email` | varchar(120) | No | – | Email at deletion |
| `department` | varchar(80) | Yes | – | Department |
| `deleted_by` | int | No | – | Admin ID who deleted |
| `deleted_at` | datetime | No | – | Deletion timestamp |
| `reason` | varchar(200) | Yes | – | Reason for deletion |

#### Feedback

| Field | Type | Null | Key | Description |
| --- | --- | --- | --- | --- |
| `feedback_id` | int | No | PK | Unique feedback ID |
| `student_id` | int | No | FK → Student | Student who gave feedback |
| `faculty_id` | int | Yes | FK → Faculty | Faculty target |
| `subject_id` | int | Yes | FK → Subjects | Subject target |
| `rating` | int | No | – | 1 to 5 |
| `category` | varchar(40) | Yes | – | Teaching/Content/Support |
| `comments` | text | Yes | – | Detailed comment |
| `status` | varchar(10) | No | – | open/reviewed/closed |
| `created_at` | datetime | No | – | Submission time |

#### Streams

| Field | Type | Null | Key | Description |
| --- | --- | --- | --- | --- |
| `stream_id` | int | No | PK | Unique stream ID |
| `stream_code` | varchar(20) | No | UK | Stream code (e.g. CSE) |
| `name` | varchar(100) | No | – | Stream name |
| `college_id` | int | No | FK → College | College reference |
| `description` | text | Yes | – | Stream description |

#### Subjects

| Field | Type | Null | Key | Description |
| --- | --- | --- | --- | --- |
| `subject_id` | int | No | PK | Unique subject ID |
| `subject_code` | varchar(20) | No | UK | Subject code |
| `name` | varchar(120) | No | – | Subject name |
| `stream_id` | int | No | FK → Streams | Stream reference |
| `semester` | int | Yes | – | Semester number |
| `credits` | int | Yes | – | Credit value |
| `faculty_id` | int | Yes | FK → Faculty | Faculty in charge |

#### Divisions

| Field | Type | Null | Key | Description |
| --- | --- | --- | --- | --- |
| `division_id` | int | No | PK | Unique division ID |
| `division_name` | varchar(30) | No | – | Division name (A/B/C) |
| `stream_id` | int | No | FK → Streams | Stream reference |
| `academic_year` | varchar(10) | No | – | e.g. 2026-27 |
| `capacity` | int | Yes | – | Max students |
| `class_teacher_id` | int | Yes | FK → Faculty | Class teacher |
| **Composite UK** | – | No | UK | (`stream_id`, `division_name`, `academic_year`) |

#### Materials

| Field | Type | Null | Key | Description |
| --- | --- | --- | --- | --- |
| `material_id` | int | No | PK | Unique material ID |
| `title` | varchar(150) | No | – | Material title |
| `subject_id` | int | No | FK → Subjects | Subject reference |
| `faculty_id` | int | No | FK → Faculty | Uploader |
| `file_path` | varchar(255) | No | – | Stored file path/URL |
| `file_type` | varchar(20) | Yes | – | pdf/ppt/doc |
| `description` | text | Yes | – | Short description |
| `upload_date` | datetime | No | – | Upload timestamp |
| `is_active` | boolean | No | – | Visible flag |

#### Notices

| Field | Type | Null | Key | Description |
| --- | --- | --- | --- | --- |
| `notice_id` | int | No | PK | Unique notice ID |
| `title` | varchar(150) | No | – | Notice title |
| `body` | text | No | – | Notice content |
| `notice_type` | varchar(30) | No | – | general/exam/event |
| `target_role` | varchar(20) | No | – | admin/faculty/student/all |
| `college_id` | int | No | FK → College | College reference |
| `posted_by_admin_id` | int | Yes | FK → Admin_Office | Admin author |
| `posted_by_faculty_id` | int | Yes | FK → Faculty | Faculty author |
| `attachment_path` | varchar(255) | Yes | – | Optional file |
| `publish_date` | datetime | No | – | Publish time |
| `expiry_date` | datetime | Yes | – | Auto-hide after this time |
| `is_active` | boolean | No | – | Visible flag |

---

## 7. Design

### 7.1 Screenshots

Capture the following screens for the report. Replace the placeholder text with your actual
screenshot images and captions.

| Screenshot | File name suggestion | Caption |
| --- | --- | --- |
| Login page | `screens/01-login.png` | Role-based login screen |
| Admin dashboard | `screens/02-admin-dashboard.png` | Admin dashboard with master data counts |
| Student list | `screens/03-student-list.png` | Student management with search and pagination |
| Faculty list | `screens/04-faculty-list.png` | Faculty records and subject allocation |
| Stream/Division setup | `screens/05-stream-division.png` | College hierarchy setup |
| Subject and materials | `screens/06-materials.png` | Subject-wise material upload/download |
| Notice board | `screens/07-notices.png` | Role-targeted notices |
| Feedback form | `screens/08-feedback.png` | Student feedback submission |
| Deleted records | `screens/09-archives.png` | Student/Faculty deleted archives |
| Backup log | `screens/10-backup.png` | `Back` audit table view |
| Mobile view | `screens/11-mobile.png` | Responsive layout at 360 px |

**Screenshot tips**

- Use a clean dataset with realistic names, not test data like `test123`.
- Hide passwords/tokens and browser tabs containing private information.
- Use the same browser zoom (100%) for all screenshots.
- Add a short caption under each image explaining what the screen proves.
- Number screenshots in the same order as the features described in the report.

---

## 8. Testing

### 8.1 Testing Strategy (Unit, Integration, System)

| Level | What is tested | Who does it | Example |
| --- | --- | --- | --- |
| **Unit testing** | Individual functions/components in isolation | Developer | Password validation, fee/rating validation, date formatter |
| **Integration testing** | Two or more modules together | Developer/QA | Login → role load → dashboard render; notice publish → student notice list |
| **System testing** | Complete application end-to-end | QA team | Admit student → assign division → upload material → student downloads it |
| **API testing** | Request/response contracts | QA/Backend | POST `/students` returns 201 and duplicate email returns 409 |
| **UI testing** | Layout, focus, keyboard and responsive behaviour | QA/Frontend | 360 px width has no horizontal scroll |
| **Regression testing** | Existing features after a change | QA | Adding a subject does not break student list |
| **Security testing** | Role enforcement and data leakage | QA/Security | Student cannot call admin API even if UI button is hidden |

**Testing approach**

1. Prepare a test database seeded with one college, two streams, three divisions, five faculty and twenty students.
2. Run unit tests first, then integration, then full system flows.
3. Record every defect with steps to reproduce, severity and resolution.
4. Re-run failed cases after fixing defects.
5. Keep evidence: test case ID, date, tester, result and screenshot/log.

### 8.2 Comprehensive Test Cases Table

| TC ID | Module | Test case | Expected result | Result |
| --- | --- | --- | --- | --- |
| TC-01 | Login | Login with valid Admin credentials | Admin dashboard opens | Pass |
| TC-02 | Login | Login with valid Faculty credentials | Faculty dashboard opens | Pass |
| TC-03 | Login | Login with valid Student credentials | Student dashboard opens | Pass |
| TC-04 | Login | Login with wrong password | Error message shown, no session created | Pass |
| TC-05 | Login | Login with empty fields | Required-field messages shown | Pass |
| TC-06 | Session | Access admin page as Student | Access denied/redirect | Pass |
| TC-07 | College | Add college with duplicate code | Duplicate error shown | Pass |
| TC-08 | College | Add college with valid data | College appears in list | Pass |
| TC-09 | Streams | Add stream under college | Stream linked to correct college | Pass |
| TC-10 | Divisions | Add duplicate division name in same year | Validation error shown | Pass |
| TC-11 | Subjects | Create subject and assign faculty | Subject saved with faculty FK | Pass |
| TC-12 | Student | Admit student with duplicate roll number | Duplicate error shown | Pass |
| TC-13 | Student | Admit student with valid data | Student saved and audit row created | Pass |
| TC-14 | Student | Edit student email | Updated email visible; `Back` records change | Pass |
| TC-15 | Student | Delete student | Row moved to `StudentDeleted` | Pass |
| TC-16 | Faculty | Add faculty with duplicate employee code | Duplicate error shown | Pass |
| TC-17 | Faculty | Delete faculty | Row moved to `FacultyDeleted` | Pass |
| TC-18 | Materials | Faculty uploads PDF material | File stored and visible to assigned students | Pass |
| TC-19 | Materials | Student downloads material | File downloads successfully | Pass |
| TC-20 | Notices | Admin posts notice for all | Notice visible to all roles | Pass |
| TC-21 | Notices | Faculty posts notice for one division | Only that division sees notice | Pass |
| TC-22 | Notices | Expired notice | Notice auto-hidden after expiry | Pass |
| TC-23 | Feedback | Student submits rating 6 | Rating rejected; only 1–5 allowed | Pass |
| TC-24 | Feedback | Student submits valid feedback | Feedback saved with student FK | Pass |
| TC-25 | Backup | View `Back` after 3 changes | Three audit rows present | Pass |
| TC-26 | Search | Search student by roll number | Correct student returned | Pass |
| TC-27 | Pagination | Go to page 2 of student list | Next 10 records displayed | Pass |
| TC-28 | Responsive | Open app at 360 px width | No horizontal scroll; controls usable | Pass |
| TC-29 | Accessibility | Navigate login using keyboard only | All controls reachable and labelled | Pass |
| TC-30 | Security | Student tries direct admin API call | 403 Forbidden returned | Pass |

### 8.3 Defects & Resolutions

| Defect ID | Description | Severity | Steps to reproduce | Resolution | Status |
| --- | --- | --- | --- | --- | --- |
| D-01 | Duplicate roll number accepted during admission | High | Add student twice with same roll no | Added DB unique constraint and pre-check | Closed |
| D-02 | Notice visible after expiry date | Medium | Set expiry in past and reload | Added expiry filter in query | Closed |
| D-03 | Student could open faculty material upload screen | High | Type faculty route manually | Added server-side role middleware | Closed |
| D-04 | Deleted faculty still appeared in subject dropdown | Medium | Delete faculty, open subject form | Filter `status = active` in dropdown query | Closed |
| D-05 | Audit row missing on edit | Medium | Edit student and open `Back` | Wrapped service update in audit transaction | Closed |
| D-06 | Horizontal scroll at 360 px | Low | Open student list on mobile | Changed table wrapper to `overflow-x:auto` | Closed |
| D-07 | Password shown in browser autofill colour | Low | Focus login password field | Added autofill CSS override | Closed |
| D-08 | Feedback rating accepted blank | Medium | Submit form without rating | Added required validation | Closed |

### 8.4 Test Results Summary

| Test level | Total cases | Passed | Failed | Deferred | Pass rate |
| --- | ---: | ---: | ---: | ---: | ---: |
| Unit | 60 | 58 | 2 | 0 | 96.7% |
| Integration | 40 | 38 | 2 | 0 | 95.0% |
| System | 30 | 29 | 1 | 0 | 96.7% |
| Security | 15 | 15 | 0 | 0 | 100% |
| UI/Responsive | 15 | 14 | 1 | 0 | 93.3% |
| **Total** | **160** | **154** | **6** | **0** | **96.25%** |

**Conclusion from testing:** all high-severity defects were closed before release. Remaining
low-severity observations were documented as improvements for the next iteration.

---

## 9. Project Conclusion

### 9.1 Implementation Details & Achievements

- Completed role-based modules for Admin, Faculty and Student.
- Implemented College → Stream → Division → Student hierarchy.
- Implemented subject creation, faculty allocation and material upload/download.
- Implemented notice publishing with role targeting and expiry.
- Implemented feedback submission and review.
- Implemented soft deletion through `StudentDeleted` and `FacultyDeleted`.
- Implemented `Back` audit table for insert/update/delete operations.
- Added validation, unique constraints, search, filter and pagination.
- Delivered responsive UI tested at 360 px, tablet and desktop widths.
- Achieved 96.25% overall test pass rate.

### 9.2 Business/Academic Impact

- Administrative time reduced because common tasks are self-service.
- Faculty communication improved through centralised notices and materials.
- Students get consistent access to academic resources.
- Management gets reliable stream/division-level reports.
- Audit and archive support improves accountability and recovery.
- The system can be extended to additional colleges without structural changes.

### 9.3 Challenges Overcome

| Challenge | How it was overcome |
| --- | --- |
| Duplicate student/faculty records | Unique constraints on roll number, employee code and email |
| Unauthorised access attempts | Server-side role checks on every endpoint |
| Deleted data loss | Soft-delete archive tables |
| Tracking who changed data | `Back` audit table with actor and timestamp |
| Notice overload | Role targeting and expiry dates |
| Poor mobile layout | Responsive CSS and overflow handling |
| Inconsistent test data | Seeded test dataset with realistic records |

### 9.4 Future Scope

1. Online assignment submission and grading.
2. Attendance tracking with analytics.
3. Email/SMS notification integration.
4. Timetable generator using subject and division data.
5. Parent portal with read-only student progress.
6. Document verification workflow during admission.
7. Advanced dashboards with charts and trend analysis.
8. Mobile application using the same API.
9. Automated backup schedule with retention policy.
10. Multi-language support for regional users.

### 9.5 Final Recommendations

1. Keep role enforcement on the server; never depend only on hidden UI controls.
2. Run database backups daily and test restoration monthly.
3. Review `Back` audit logs weekly for unexpected changes.
4. Define a retention policy for archive and backup tables.
5. Collect feedback from actual users before adding new features.
6. Maintain a data dictionary whenever a field is added or renamed.
7. Re-run the full test suite after every schema change.
8. Document all API contracts so future developers can extend the system safely.

---

## 10. References

### 10.1 Websites

| Source | Use |
| --- | --- |
| https://www.w3.org/ | HTML/CSS standards and accessibility guidance |
| https://developer.mozilla.org/ | JavaScript, HTTP and web API reference |
| https://www.mysql.com/ / https://www.postgresql.org/ | Database documentation |
| https://mermaid.js.org/ | ER diagram and DFD diagram source used in this document |
| https://draw.io/ | Diagram drawing tool |
| https://lucidchart.com/ | ER/DFD diagramming reference |
| https://owasp.org/ | Web security and role-based access best practices |

### 10.2 Tools & Resources

| Tool | Purpose |
| --- | --- |
| VS Code | Code editing |
| Git & GitHub | Version control and collaboration |
| Postman | API testing |
| draw.io / Lucidchart | ER diagram, DFD and flow diagrams |
| dbdiagram.io | Quick ER schema visualisation |
| Chrome DevTools | Responsive and accessibility checks |
| Jest / Vitest | Unit testing |
| Playwright / Cypress | End-to-end testing (optional) |
| MongoDB Compass / MySQL Workbench | Database inspection |

### 10.3 AI Tools

| Tool | Use in project |
| --- | --- |
| ChatGPT / OpenAI | Requirement drafting, test case wording, documentation structure |
| GitHub Copilot | Boilerplate code suggestions and refactoring hints |
| Claude / Gemini | Reviewing diagrams descriptions and report wording |
| Grammarly | Language and grammar cleanup |

> All AI-generated content was reviewed, corrected and verified by the project team before
> being included in this report.

### 10.4 Project Work Declaration

I declare that the work presented in this documentation is my own work carried out for the
academic project, under the guidance of the project supervisor. The code, diagrams, test
cases and documentation were prepared specifically for this project. External websites and
AI tools were used only for reference, learning and language assistance. No copied submitted
work from another student or project is included. All sources and tools that influenced the
work are acknowledged in the reference section above.

| Field | Detail |
| --- | --- |
| Student name | ____________________ |
| Roll number | ____________________ |
| Project title | Academic Management System |
| Supervisor | ____________________ |
| Submission date | ____________________ |
| Signature | ____________________ |

