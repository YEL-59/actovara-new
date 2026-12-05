# Backend Pre-Execution Gate Plan (Actovara)

> **Status:** `APPROVED` by the developer at Gate 1 (2026-12-05). Roadmap tasks 0.4 to 0.6 (client sign-off, budget, client confirmation of choices) are deferred.
> **Stack:** NestJS (Node.js 22 LTS, TypeScript), Prisma, PostgreSQL 15+ with Row-Level Security, Nginx.
> **Related:** `docs/07-database-design.md` (ERD, tables, RLS) · `docs/08-api-contract.md` (requests and responses) · `docs/14-access-rules.md` (roles, RLS, tokens, jobs) · `planning/BACKEND_MASTER_ROADMAP.md` (execution, task 1.3).

## 1. Request flow

```mermaid
flowchart TD
    UI["Next.js app: signed-in pages"] --> NG["Nginx: TLS"]
    PUB["Public pages: share, action link, invite, reset"] --> NG
    NG --> EDGE["NestJS: request ID, structured log, security headers, CORS, rate limit"]
    EDGE --> KIND{"Route type"}
    KIND -->|"session"| SES["Session guard: cookie to hashed session lookup"]
    SES --> CSRF["CSRF check on writes"]
    CSRF --> ROLE["Role guard"]
    KIND -->|"token"| TOK["Narrow lookup by token hash: expiry, revocation"]
    KIND -->|"login, forgot password"| ORG["Origin check, lockout rules"]
    KIND -->|"email webhook"| SIG["Provider signature check"]
    ROLE --> VAL["Input validation: unknown fields rejected"]
    TOK --> VAL
    ORG --> VAL
    SIG --> VAL
    VAL --> TX["Database transaction: SET LOCAL organisation and scope"]
    TX --> SVC["Module controller and service"]
    SVC --> AUD["Audit service: append only"]
    SVC --> DB[("PostgreSQL with RLS")]
    AUD --> DB
    SVC --> RES["Response envelope or global error handler"]
    RES --> NG
```

## 2. Files, email and background work

```mermaid
flowchart TD
    UP["Upload"] --> DET["Detect type from content, check size"]
    DET --> STORE["Private storage with checksum"]
    STORE --> PEND["StoredFile: scan pending"]
    PEND --> SCAN["Malware scan job"]
    SCAN -->|"clean"| OK["Download allowed: permission check, 5 minute signed URL"]
    SCAN -->|"infected or failed"| NO["Download blocked"]
    EVT["Invite, reset, action link, assignment"] --> QUEUE["NotificationLog: queued"]
    CRON["Daily reminder job, per organisation timezone"] --> DEDUPE{"Dedupe key already used?"}
    DEDUPE -->|"no"| QUEUE
    DEDUPE -->|"yes"| SKIP["Skip"]
    QUEUE --> SEND["Send job with retries"]
    SEND --> PROV["Email provider"]
    PROV -->|"webhook"| STATUS["Delivery status updated"]
```

Background jobs set the organisation context for each organisation they process. Their access rules are in `docs/14-access-rules.md`, section 7.

## 3. Modules (`backend/src/`)

| Path | Responsibility | Main tables | Roadmap |
|---|---|---|---|
| `config` | Validated environment settings | none | 2.1 |
| `common` | Guards, validation, response envelope, error handler, request ID, logging | none | 2.1, 3.4, 3.5 |
| `database` | Prisma client, tenant transaction, migrations, seed | all | 2.1 to 2.5 |
| `modules/health` | Health check | none | 2.1 |
| `modules/audit` | Shared audit writer and viewer | AuditLog | 2.4, 3.7, 6.5 |
| `modules/email` | Templates, queue, sending, provider webhook | NotificationLog | 3.1 |
| `modules/auth` | Login, sessions, CSRF, invites, password reset | Session, InviteToken, PasswordResetToken, LoginThrottle | 3.2 to 3.4 |
| `modules/organisations` | Profile and reminder settings | Organisation | 3.6 |
| `modules/team` | Invites, roles, seats, deactivation | User | 3.6 |
| `modules/files` | Upload checks, private storage, scanning, signed URLs | StoredFile | 4.1, 4.2 |
| `modules/status` | Requirement status and RAG rules (no endpoints) | read only | 4.3 |
| `modules/properties` | Properties, cover photo, requirements | Property, PropertyRequirement, OrgCounter | 4.4, 4.6 |
| `modules/catalogue` | Global and organisation document types | ComplianceType, LegislationRef | 4.5 |
| `modules/certificates` | Upload, versions, expiry, downloads | Certificate | 4.7 |
| `modules/actions` | Lifecycle, timeline, attachments, evidence | Action, ActionUpdate, ActionAttachment, Evidence | 5.1 to 5.3 |
| `modules/action-links` | External links and public action page | ActionLink | 5.4, 5.5 |
| `modules/dashboard` | Gauges and KPIs | read only | 6.1 |
| `modules/reports` | Snapshots and PDF | Report | 6.2, 6.3 |
| `modules/sharing` | Landlord links and access log | ShareLink, ShareAccess | 6.4 |
| `modules/imports` | CSV preview, commit, history | ImportDraft, ImportLog | 7.1 to 7.3 |
| `modules/notifications` | Preferences, log, reminders, unsubscribe | NotificationLog, User | 7.4, 7.5 |
| `modules/platform` | Organisations, seat limits, support view | Organisation, User, InviteToken | 7.6 |

Each module has `*.module.ts`, `*.controller.ts`, `*.service.ts` and request DTOs. Controllers hold no business rules.

The database ERD is in `docs/07-database-design.md`, section 2.

## 4. Endpoint matrix

Paths are relative to `/api`. Roles: **PA** platform admin, **OA** organisation admin, **M** manager, **User** any signed-in user, **Public** no session, **Token** secret token. Common errors (400, 401, 403, 404, 413, 429, 500) are defined in contract section 1.

### System

Modules: health, email. Roadmap: 2.1, 3.1, 5.4. Contract section 2.

| Endpoint | Role | Specific errors |
|---|---|---|
| `GET /health` | Public | 503 database unreachable |
| `POST /webhooks/email` | Public (signed) | 401 bad signature |

### Authentication

Modules: auth. Roadmap: 3.2 to 3.4. Contract section 3.

| Endpoint | Role | Specific errors |
|---|---|---|
| `POST /auth/login` | Public | 401 wrong credentials or inactive user (one generic message, with attempts left when 3 or fewer); 403 organisation suspended; 423 locked |
| `POST /auth/logout` | User | common |
| `GET /auth/me` | User | common |
| `GET /auth/csrf` | User | common |
| `POST /auth/forgot-password` | Public | 400 malformed email |
| `GET /auth/tokens/:token` | Token | common |
| `POST /auth/reset-password` | Token | 400 password policy; 404 unknown token; 410 expired or used |
| `POST /auth/accept-invite` | Token | 400 password policy; 403 organisation suspended; 404 unknown token; 410 expired or used |

### Settings, team, notifications

Modules: organisations, team, notifications. Roadmap: 3.6, 7.5. Contract section 4.

| Endpoint | Role | Specific errors |
|---|---|---|
| `GET /settings/organisation` | OA, M | common |
| `PATCH /settings/organisation` | OA | 400 |
| `GET /settings/notifications` | OA, M | common |
| `PATCH /settings/notifications` | OA | 400 |
| `GET /team` | OA | common |
| `GET /team?status=active` | OA, M | common |
| `POST /team/invite` | OA | 400 email already in use; 409 no free seat |
| `PATCH /team/:userId` | OA | 409 last active Org Admin, no free seat on reactivation, or activating a user who has not accepted the invite |
| `POST /team/:userId/resend-invite` | OA | 409 user is not awaiting an invite |
| `GET /notifications/preferences` | OA, M | common |
| `PATCH /notifications/preferences` | OA, M | 400 |
| `GET /notifications/log` | OA | common |
| `POST /public/unsubscribe/:token` | Token | 404 invalid token |

### Properties, requirements, document types

Modules: properties, catalogue. Roadmap: 4.4 to 4.6. Contract section 5.

| Endpoint | Role | Specific errors |
|---|---|---|
| `GET /properties` | OA, M | common |
| `GET /properties/:id` | OA, M | 404 |
| `POST /properties` | OA, M | 400 bad UK postcode, duplicate reference, inactive manager |
| `PATCH /properties/:id` | OA, M | 400; 409 archived |
| `POST /properties/:id/archive` | OA, M | 409 already archived |
| `POST /properties/:id/restore` | OA, M | 409 already active |
| `POST /properties/:id/cover` | OA, M | 400 type; 409 archived; 413 |
| `DELETE /properties/:id/cover` | OA, M | 409 archived |
| `GET /properties/:id/requirements` | OA, M | 404 |
| `PATCH /requirements/:id` | OA, M | 400 reason missing; 409 archived |
| `GET /compliance-types` | User | common |
| `POST /compliance-types` | PA, OA | 400 code already used |
| `PATCH /compliance-types/:id` | PA (global), OA (own) | 403 OA editing a global type; 404 |

### Files and certificates

Modules: files, certificates. Roadmap: 4.1, 4.2, 4.7. Contract section 6.

| Endpoint | Role | Specific errors |
|---|---|---|
| `GET /files/:signedToken` | Token | 410 expired; 404 |
| `GET /certificates` | OA, M | common |
| `GET /certificates/summary` | OA, M | common |
| `GET /certificates/:id/history` | OA, M | 404 |
| `GET /certificates/:id/file` | OA, M | 404; 409 not scanned clean |
| `POST /certificates` | OA, M | 400 future issue date, expiry not after issue, expiry required, file type, infected file; 409 not applicable or archived |

### Corrective actions

Modules: actions. Roadmap: 5.1 to 5.3. Contract section 7.

| Endpoint | Role | Specific errors |
|---|---|---|
| `GET /actions` | OA, M | common |
| `GET /actions/:id` | OA, M | 404 |
| `POST /actions` | OA, M | 400 inactive owner, certificate of another property; 409 archived |
| `PATCH /actions/:id` | OA, M | 400 due date change without reason; 403 manager changing `evidenceRequired`; 409 closed |
| `POST /actions/:id/attachments` | OA, M | 400 file; 409 closed |
| `GET /actions/:id/files/:fileId` | OA, M | 404; 409 not scanned clean |
| `POST /actions/:id/updates` | OA, M | 409 closed |
| `POST /actions/:id/evidence` | OA, M | 400; 409 closed |
| `POST /actions/:id/request-verification` | OA, M | 400 note missing; 409 wrong status, no usable evidence, or confirmation when evidence is required |
| `POST /actions/:id/verify` | OA | 400 summary or reason missing, no accepted evidence when completed with evidence; 409 not awaiting verification |
| `POST /actions/:id/reopen` | OA | 400; 409 not closed |

### External action links

Modules: action-links. Roadmap: 5.4, 5.5. Contract section 8.

| Endpoint | Role | Specific errors |
|---|---|---|
| `GET /actions/:id/external-links` | OA, M | 404 |
| `POST /actions/:id/external-links` | OA, M | 400; 409 closed or archived |
| `POST /external-links/:id/revoke` | OA, M | 409 already withdrawn |
| `GET /public/action-links/:token` | Token | 404 unknown; 410 withdrawn, expired or unavailable |
| `POST /public/action-links/:token/comments` | Token | 404; 409 closed; 410 |
| `POST /public/action-links/:token/evidence` | Token | 400; 404; 409 uploads off, closed or awaiting verification; 410 |
| `POST /public/action-links/:token/complete` | Token | 400; 404; 409 wrong status or evidence required and none; 410 |
| `GET /public/action-links/:token/files/:fileId` | Token | 404; 409 not scanned clean; 410 |

### Dashboard, reports, share links

Modules: dashboard, reports, sharing. Roadmap: 6.1 to 6.4. Contract section 9.

| Endpoint | Role | Specific errors |
|---|---|---|
| `GET /dashboard` | OA, M | 404 |
| `GET /reports` | OA, M | common |
| `GET /reports/:id` | OA, M | 404 |
| `POST /reports` | OA, M | 404; 409 archived |
| `GET /reports/:id/file` | OA, M | 404 |
| `GET /properties/:id/share-links` | OA | 404 |
| `POST /properties/:id/share-links` | OA | 400; 409 archived |
| `POST /share-links/:id/revoke` | OA | 409 already revoked |
| `GET /share-links/:id/accesses` | OA | 404 |
| `POST /public/share/:token` | Token | 401 password required (no `errorSources`) or wrong (`path: password`); 404 unknown; 410 with `errorSources: [{ path: reason, message: expired\|revoked\|unavailable }]`; 429 after 5 wrong passwords in 15 minutes |

### Imports and audit

Modules: imports, audit. Roadmap: 6.5, 7.1 to 7.3. Contract section 10.

| Endpoint | Role | Specific errors |
|---|---|---|
| `GET /imports` | OA, M | common |
| `POST /imports/:type/preview` | OA, M | 400 no header or data row; 413 |
| `POST /imports/:type/commit` | OA, M | 400 no valid rows; 404 draft unknown or expired; 409 already committed |
| `GET /audit-events` | OA, PA | common |

### Platform console

Modules: platform. Roadmap: 7.6. Contract section 11.

| Endpoint | Role | Specific errors |
|---|---|---|
| `GET /admin/organisations` | PA | common |
| `POST /admin/organisations` | PA | 400 bad postcode, email already in use |
| `PATCH /admin/organisations/:id` | PA | 404 |
| `PATCH /admin/organisations/:id` | PA | 404; 409 below seats in use |

## 5. Existing `backend/` stub

It holds only configuration and a placeholder `prisma/schema.prisma`; `src/` is empty. In task 2.1:

- Replace the placeholder schema with one written from the approved ERD (task 2.2).
- Remove the unused token-login packages (`@nestjs/jwt`, `@nestjs/passport`, `passport`, `passport-jwt`), because the contract uses cookie sessions.
- Update NestJS, Prisma and the other versions to currently supported releases, and add the `test/jest-e2e.json` that `test:e2e` expects.

## 6. Decisions at Gate 1

| Point | Decision | Reference |
|---|---|---|
| Session lifetime | 12 idle hours; 30 days with "remember me" | contract 13 |
| Platform support audit view | organisation, user, session and document-type events only | contract 13 |
| Imported certificates without a file | allowed | contract 13 |
| Resending an expired invite | added | Q-022 |
| Dashboard trend figures | removed | Q-015 |
| Job queue | PostgreSQL-based, no Redis | roadmap 0.6 |
| File storage | private disk on the server, backed up off-server | roadmap 0.6, 9.5 |
| Malware scanner | ClamAV on the server | roadmap 0.6 |
| Default reminder days | 90, 60, 30, 14, 7 | roadmap 0.6 |
| Rate limits | as in `docs/14-access-rules.md` section 6 | task 1.4 |

Still open: email provider and sender domain (Q-EMAIL-01, needed for 3.1), hosting and backup location, budget and client sign-off.
