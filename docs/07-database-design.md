# 07: Database Design (Actovara, PostgreSQL + Prisma)

> **Status:** Approved by the developer at Gate 1 (2026-12-05); client confirmation pending. The schema is written in task 2.2.
> **Source of shapes:** `frontend/src/types/domain.ts`. **Execution file:** `planning/BACKEND_MASTER_ROADMAP.md` (task 1.1).

## 1. Conventions

- Primary keys are UUIDs, returned by the API as `_id`.
- Column names below are the Prisma field names (camelCase), mapped to snake_case in the database. `orgId` becomes `org_id`.
- Instants are `timestamptz` in UTC. Calendar dates (issue, review, expiry, due) are `date`.
- Every tenant table carries its own `orgId`, including child tables.
- References between tenant tables use composite foreign keys `(orgId, parentId)`, so a row cannot point into another organisation.
- History is never hard-deleted by the application: records are archived, deactivated, revoked or superseded. Foreign keys are `ON DELETE RESTRICT`.
- Derived values (RAG, requirement status, overdue flags, counts) are calculated on the server at read time, because they change with the date.

## 2. Entity relationship diagram

```mermaid
erDiagram
    Organisation ||--o{ User : has
    Organisation ||--o{ Property : owns
    Organisation |o--o{ ComplianceType : defines
    Organisation ||--o{ ImportLog : records
    Organisation ||--o{ ImportDraft : holds
    Organisation ||--o{ OrgCounter : numbers
    Organisation |o--o{ AuditLog : records
    User ||--o{ Session : opens
    LoginThrottle {
        string emailHash PK
    }
    User ||--o{ InviteToken : receives
    User ||--o{ PasswordResetToken : requests
    User |o--o{ Property : manages
    User ||--o{ Action : owns
    ComplianceType ||--o{ LegislationRef : versions
    ComplianceType ||--o{ PropertyRequirement : applied_as
    Property ||--o{ PropertyRequirement : requires
    PropertyRequirement ||--o{ Certificate : versions
    Property ||--o{ Action : has
    Certificate |o--o{ Action : prompts
    Action ||--o{ ActionUpdate : timeline
    Action ||--o{ ActionAttachment : references
    Action ||--o{ Evidence : proves
    Action ||--o{ ActionLink : shared_by
    Property ||--o{ Report : snapshots
    Property ||--o{ ShareLink : shared_by
    ShareLink ||--o{ ShareAccess : logs
    StoredFile |o--o| Certificate : file
    StoredFile ||--o| ActionAttachment : file
    StoredFile ||--o| Evidence : file
    StoredFile ||--o| Report : pdf
    StoredFile |o--o| Property : cover
    Organisation ||--o{ NotificationLog : sends
```

## 3. RLS rules

The application connects as `actovara_app`, which owns no tables and has no `BYPASSRLS`. Migrations run as a separate owner. Every table uses `ENABLE` and `FORCE ROW LEVEL SECURITY`. Each request runs in a transaction that sets `app.current_org_id` and `app.scope` with `SET LOCAL`. With nothing set, no rows are visible.

| Rule | Meaning |
|---|---|
| **T** | Select, insert and update only where `orgId = app.current_org_id`. |
| **TG** | As T, plus rows with `orgId IS NULL` are readable by tenants. Global rows are writable only with `app.scope = 'platform'`. |
| **P** | As T, and `app.scope = 'platform'` may also read and write (organisation administration). |
| **C** | Follows the parent row's rule through its own `orgId`; nullable only for platform-level users. |
| **A** | Append-only: select and insert only. `UPDATE`, `DELETE` and `TRUNCATE` are not granted, and a trigger rejects them. |

**Lookups before the organisation is known** (login email, session, invite, reset, share and action-link tokens) use narrow `SECURITY DEFINER` functions. Each takes an exact email or token hash and returns only the ids needed to set the context. The role, route and context rules are in `docs/14-access-rules.md`.

Platform admins have **no** policy on property, certificate, action, report or share tables. The console's property and user counts come from a function returning numbers only.

## 4. Tables

`PK` primary key, `FK` foreign key, `UQ` unique, `IX` index, `?` nullable.

### 4.1 Organisation and identity

| Table | Columns | Keys and indexes | RLS |
|---|---|---|---|
| **Organisation** | id, name, legalName?, email, phone?, addressLine1, addressLine2?, city, postcode, reminderThresholds int[], dueSoonDays, reminderRecipients text[], timezone, seatLimit, status (`active`, `suspended`), createdAt, updatedAt | PK id; IX status | P (own row: `id = app.current_org_id`) |
| **User** | id, orgId?, name, email, role (`platform_admin`, `org_admin`, `manager`), status (`invited`, `active`, `deactivated`), jobTitle?, passwordHash?, notificationPrefs jsonb, lastLoginAt?, createdAt, updatedAt | PK id; UQ lower(email); UQ (orgId, id); IX (orgId, status); check: `orgId` is null only for platform_admin | P |
| **Session** | id, userId, orgId?, tokenHash, csrfSecret, ip, userAgent, createdAt, lastSeenAt, expiresAt, revokedAt? | PK id; FK userId; UQ tokenHash; IX userId, expiresAt | C |
| **InviteToken** | id, userId, orgId?, tokenHash, expiresAt, usedAt?, createdAt | PK id; FK userId; UQ tokenHash | C |
| **PasswordResetToken** | id, userId, orgId?, tokenHash, expiresAt, usedAt?, createdAt | PK id; FK userId; UQ tokenHash | C |
| **LoginThrottle** | emailHash, failedCount, lockedUntil?, updatedAt | PK emailHash. Counts failures for any email, known or not | no tenant access; login functions only |
| **OrgCounter** | orgId, name (`action`, `property`, `report:<prefix>`), value | PK (orgId, name) | T |

### 4.2 Files

| Table | Columns | Keys and indexes | RLS |
|---|---|---|---|
| **StoredFile** | id, orgId, storageKey, name, mimeType, sizeBytes, checksum, scanStatus (`pending`, `clean`, `infected`, `failed`), createdAt | PK id; UQ storageKey; UQ (orgId, id); IX (orgId, scanStatus) | T |

Only certificates created by CSV import may have no file.

Files live in private storage under `storageKey`. Only `clean` files can be downloaded.

### 4.3 Properties and compliance

| Table | Columns | Keys and indexes | RLS |
|---|---|---|---|
| **Property** | id, orgId, reference, name, addressLine1, addressLine2?, city, postcode, type (`residential`, `hmo`, `commercial`, `mixed`), units?, floors?, managerId?, contacts jsonb, coverFileId?, coverPreset?, status (`active`, `archived`), createdAt, updatedAt | PK id; UQ (orgId, lower(reference)); UQ (orgId, id); FK managerId, coverFileId; IX (orgId, status), (orgId, managerId) | T |
| **ComplianceType** | id, orgId?, name, code, category, applicableTo text[], defaultRenewalMonths?, storeOnly, affectsRag (default true), sortOrder, active, createdAt, updatedAt | PK id; UQ code where orgId is null; UQ (orgId, code) where not null; check months 1–120; a trigger blocks an organisation code that duplicates a global one | TG |
| **LegislationRef** | id, complianceTypeId, orgId?, version, text, effectiveFrom, editedBy, createdAt | PK id; FK complianceTypeId; UQ (complianceTypeId, version) | TG + A |
| **PropertyRequirement** | id, orgId, propertyId, complianceTypeId, applicability (`applicable`, `not_applicable`), naReason?, renewalMonthsOverride?, createdAt, updatedAt | PK id; FK propertyId, complianceTypeId; UQ (propertyId, complianceTypeId); UQ (orgId, id); check: `naReason` required when not applicable | T |
| **Certificate** | id, orgId, propertyId, requirementId, complianceTypeId, version, isCurrent, issueDate, reviewDate?, expiryDate?, expiryCalculated, fileId?, notes?, uploadedById, uploadedByName, supersededAt?, createdAt | PK id; FK requirementId, propertyId, complianceTypeId, fileId; UQ (requirementId, version); UQ requirementId where isCurrent; UQ (orgId, id); IX (orgId, expiryDate) where isCurrent | T |

### 4.4 Actions

| Table | Columns | Keys and indexes | RLS |
|---|---|---|---|
| **Action** | id, orgId, reference, propertyId, requirementId?, certificateId?, title, description?, source (`manual`, `report_finding`), sourceRef?, priority, ownerId, dueDate, status, evidenceRequired, completionMethod?, completionNote?, completedById?, completedByLinkId?, completedAt?, externalContact?, verifiedById?, verifiedAt?, closureSummary?, reopenCount, createdAt, updatedAt | PK id; UQ (orgId, reference); UQ (orgId, id); FK propertyId, requirementId, certificateId, ownerId; IX (orgId, status, dueDate), (orgId, propertyId), (orgId, ownerId); check: closed requires verifiedById and verifiedAt | T |
| **ActionUpdate** | id, orgId, actionId, authorUserId?, authorLinkId?, authorName, type, body?, completionMethod?, external, fromStatus?, toStatus?, createdAt | PK id; FK actionId; IX (actionId, createdAt); check: exactly one author id | T + A |
| **ActionAttachment** | id, orgId, actionId, fileId, description?, uploadedById, uploadedByName, createdAt | PK id; FK actionId, fileId; IX actionId | T |
| **Evidence** | id, orgId, actionId, fileId, description, status (`submitted`, `accepted`, `rejected`), uploadedById?, uploadedByLinkId?, uploadedByName, external, reviewedById?, reviewedByName?, reviewedAt?, createdAt | PK id; FK actionId, fileId; IX (actionId, status) | T |
| **ActionLink** | id, orgId, actionId, contactName, contactEmail, contactRole, contactCompany?, message?, allowEvidence, tokenHash, tokenHint, expiresAt, createdById, createdByName, createdAt, emailStatus (`queued`, `sent`, `delivered`, `bounced`, `failed`), revokedAt?, revokedById?, revokedByName?, accessCount, lastAccessedAt? | PK id; FK actionId; UQ tokenHash; IX actionId | T |

### 4.5 Reports and sharing

| Table | Columns | Keys and indexes | RLS |
|---|---|---|---|
| **Report** | id, orgId, propertyId, reference, generatedById, generatedByName, generatedAt, fileId, snapshot jsonb, snapshotData jsonb, disclaimerVersion | PK id; UQ (orgId, reference); FK propertyId, fileId; IX (orgId, propertyId, generatedAt) | T + A |
| **ShareLink** | id, orgId, propertyId, tokenHash, tokenHint, passwordHash?, expiresAt, createdById, createdByName, createdAt, revokedAt?, revokedById?, revokedByName?, accessCount, lastAccessedAt? | PK id; FK propertyId; UQ tokenHash; UQ (orgId, id); IX (orgId, propertyId) | T |
| **ShareAccess** | id, orgId, shareLinkId, accessedAt, ip, userAgent, outcome (`granted`, `bad_password`, `expired`, `revoked`) | PK id; FK shareLinkId; IX (shareLinkId, accessedAt) | T + A |

### 4.6 Notifications, imports, audit

| Table | Columns | Keys and indexes | RLS |
|---|---|---|---|
| **NotificationLog** | id, orgId?, userId?, recipientEmail, type, subject, entityType?, entityId?, threshold?, dedupeKey?, status (`queued`, `sent`, `delivered`, `bounced`, `failed`), attempts, lastError?, providerMessageId?, sentAt?, createdAt | PK id; UQ dedupeKey; IX (orgId, createdAt), (status) | C |
| **ImportDraft** | id, orgId, importType, fileName, dateFormat, csvText, mapping jsonb, createdById, createdAt, expiresAt | PK id; IX expiresAt | T (deleted after commit or expiry) |
| **ImportLog** | id, orgId, importType (`properties`, `certificates`), fileName, dateFormat, totalRows, importedCount, skippedCount, errorCount, errors jsonb, status (`completed`, `partial`, `failed`), createdById, createdByName, createdAt | PK id; IX (orgId, createdAt) | T |
| **AuditLog** | id, orgId?, actorId?, actorName, actorRole (`platform_admin`, `org_admin`, `manager`, `external`, `system`), action, entityType, entityId?, summary, before jsonb?, after jsonb?, ip, requestId, createdAt | PK id; IX (orgId, createdAt), (orgId, entityType, entityId) | A; select: own organisation, or platform scope for support view; insert: current organisation or platform |

`dedupeKey` for reminders is `certificateId:threshold:recipient:expiryDate`, so a renewed certificate starts a new cycle.

## 5. Type coverage (`domain.ts`)

| Type | Stored as |
|---|---|
| `Address` | Address columns on Organisation and Property |
| `Organisation` | Organisation (`settings.*` are columns) |
| `User` | User |
| `Property` | Property. `coverImageUrl` is `coverPreset` or a signed URL for `coverFileId`; `ragStatus`, `counts`, `nextDue` derived |
| `ComplianceType` | ComplianceType + LegislationRef (`legislationRefs`) |
| `PropertyRequirement` | PropertyRequirement. `currentCertificateId` is the current Certificate; `status`, `nextDueDate` derived |
| `Certificate` | Certificate + StoredFile (`file`); `uploadedBy` is `uploadedById`, `uploadedByName` |
| `Action` | Action. `completion.*`, `closure.*` are columns (`closure.summary` = `closureSummary`); `attachments` is ActionAttachment; `isOverdue` derived |
| `ActionUpdate` | ActionUpdate (`author` = author id and name) |
| `ActionAttachment` | ActionAttachment |
| `Evidence` | Evidence |
| `ActionLink` | ActionLink (`contact.*` are `contact*` columns) |
| `FileSummary` | StoredFile |
| `Report` | Report |
| `ReportSnapshotData` | `Report.snapshotData` |
| `ShareLink` | ShareLink (`passwordProtected` = `passwordHash` present) |
| `ShareAccess` | ShareAccess |
| `NotificationLog` | NotificationLog |
| `AuditEvent` | AuditLog |
| `ImportLog` | ImportLog |
| `ImportPreview` | ImportDraft; the preview is recalculated from it (`importId` = ImportDraft id) |
| `ImportPreviewRow`, `ImportRowError`, `ImportDuplicate` | Calculated from ImportDraft; final errors in `ImportLog.errors` |
| `CreateOrganisationInput` | Request body: creates Organisation, User and InviteToken |
| `DashboardSummary` | Derived. `kpis.trends` is removed (Q-015) |
| `PublicActionView` | Derived from ActionLink, Action, attachments and external timeline entries |
| `PublicShareView` | Derived, minimal fields only |
| `RequirementView`, `CertificateView`, `ActionView`, `ActionDetail`, `ReportView`, `TeamPayload`, `AdminOrganisationView` | Derived joins |
| `SignedFileUrl` | Generated on request, not stored |
| `ApiEnvelope`, `ListQuery` | Transport only |

## 6. Differences from the roadmap's table list

- Added: **LoginThrottle** (lockout without revealing whether an email exists), **StoredFile** (one place for scanning and checksums), **LegislationRef**, **OrgCounter** (safe numbering), **ImportDraft** (the preview step).
- Not added: a separate **Notification** table. NotificationLog holds the queue state, delivery log and duplicate key.

## 7. Open points

| Point | Current design | Decide by |
|---|---|---|
| Dashboard trend figures (Q-015) | Removed; no table | Decided at Gate 1 |
| Default reminder days | 90, 60, 30, 14, 7 | Decided at Gate 1 |
| Job queue | PostgreSQL-based; no Redis | Decided at Gate 1 |
| Retention and deletion of organisations (task 10.7) | No automatic deletion | Before production |
