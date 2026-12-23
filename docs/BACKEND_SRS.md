# Actovara MVP: Backend Software Requirements Specification (Backend SRS)

**Document Version:** 2.2 (Design approved by developer; client confirmation pending)
**Date:** 05 December 2026
**Prepared For:** Sardip Dhami, Fire & Safety Compliance Ltd
**Target Stack:** NestJS (TypeScript, Node.js 22+ LTS) · Prisma ORM · PostgreSQL 15+ · Nginx
**Target Server:** ZenVM 3 Managed VPS (`206.162.244.42` · Ubuntu 24.04.5 LTS · 4 vCPU · 16 GB RAM · `actovara.com`)

---

## 1. Purpose & Scope

This specification summarises the **backend, API, security, storage and deployment scope** of the **Actovara MVP** (**Know. Act. Prove.**), including property photographs and external action links.

Detailed design: database `docs/07-database-design.md`, API `docs/08-api-contract.md`, access rules `docs/14-access-rules.md`. Order of work and acceptance checks: `planning/BACKEND_MASTER_ROADMAP.md`.

**Not in the MVP:** contractor directory, automated reminders to external contacts, mobile inspection modules, a dedicated contractor portal, and Right to Rent. A Selective Licence type is added only if requested. No penalty amounts are hard-coded.

---

## 2. Infrastructure & Security Architecture

### 2.1 Server & Hosting

- **Reverse Proxy & TLS:** Nginx with Let's Encrypt certificates for `actovara.com`, `app.actovara.com`, `api.actovara.com` and `staging.actovara.com`.
- **Environments:** staging and production with separate databases, files and secrets. Staging uses synthetic data and test email.
- **Application Runtime:** Node.js 22+ LTS running the NestJS API, managed by systemd or PM2.
- **Database:** PostgreSQL 15+ with **Row-Level Security (RLS)**; not reachable from the internet.
- **Job Queue:** PostgreSQL-based.
- **Private File Storage:** private disk on the server, backed up off-server. Files are never public; downloads need a permission check or a signed link valid for 5 minutes.
- **Upload Safety:** file type detected from content; **every upload is malware scanned** (ClamAV) and cannot be downloaded until it passes. Certificates, evidence and attachments: PDF, JPG, PNG or HEIC up to 20 MB. Property photographs: PNG, JPG or WebP up to 5 MB.
- **Backups:** encrypted, off-server backups of database and files. Target: daily, 30 days' retention, point-in-time recovery, with a tested restore.
- **Hosting Location:** UK/EEA is required for hosting and backups; the location is to be confirmed.

### 2.2 Multi-Tenant Isolation & Roles

- **Tenant Isolation:** every tenant table carries `orgId`, enforced by foreign keys, server-side scoping and RLS. The organisation comes only from the session or a secure token, never from the request. Another organisation's record returns `404`.
- **Roles:**
  - `platform_admin`: organisations, seat limits, global document types and a restricted support audit view. No access to customer property data.
  - `org_admin`: full control within the organisation, including action verification, closure and reopening, landlord share links, team, settings and audit log.
  - `manager`: properties, requirements, certificates, actions, evidence, external action links, reports and CSV imports. **Blocked at API level** from verifying, closing or reopening actions, waiving required evidence, managing team, organisation settings, document types or share links, and viewing the audit log.

---

## 3. Core Data (PostgreSQL)

| Area                          | Tables                                                                                                                                              |
| ----------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| Organisation and identity     | `Organisation`, `User` (status `invited` / `active` / `deactivated`), `Session`, `InviteToken`, `PasswordResetToken`, `LoginThrottle`, `OrgCounter` |
| Files                         | `StoredFile` (checksum and malware scan status)                                                                                                     |
| Properties and compliance     | `Property`, `ComplianceType`, `LegislationRef`, `PropertyRequirement`, `Certificate` (versioned)                                                    |
| Actions                       | `Action`, `ActionUpdate` (timeline), `ActionAttachment`, `Evidence`, `ActionLink` (external contacts)                                               |
| Reports and sharing           | `Report` (immutable snapshot and PDF), `ShareLink`, `ShareAccess`                                                                                   |
| Notifications, imports, audit | `NotificationLog`, `ImportDraft`, `ImportLog`, `AuditLog` (append-only)                                                                             |

Columns, keys, indexes and RLS rules are defined in `docs/07-database-design.md`.

---

## 4. Backend Modules & Business Logic

1. **Authentication & Team** (`/api/auth/*`, `/api/team/*`)
   - Server-side sessions in HTTP-only Secure cookies; Argon2id or bcrypt (cost 12 or higher).
   - Invitations, forgot and reset password with hashed, single-use, expiring tokens.
   - Rate limits, lockout after repeated failures, CSRF protection, security headers, strict CORS.
   - Seat limits, role changes, deactivation, resending an expired invitation.
2. **Status & RAG Engine** (server is the source of truth)
   - Requirement status: `not_applicable` (reason required), `missing`, `store_only`, `overdue`, `due_soon` (within the organisation's due-soon window), `valid`.
   - Property RAG: `red` for any overdue or missing requirement, or any overdue or urgent open action; `amber` for any due-soon requirement or any open action; otherwise `green`.
   - Document types marked as not affecting RAG stay visible but are excluded from RAG, counts and gauges.
3. **Dashboard** (`/api/dashboard`): readiness gauges; overdue, missing and due-soon shown separately; open and urgent actions; verification queue. No wording that implies legal compliance.
4. **Properties & Document Types** (`/api/properties/*`, `/api/compliance-types/*`)
   - Create, edit, archive, restore, search; property photograph upload, replace and remove.
   - Applicable requirements are created with a property. Global and organisation document types, with versioned legislation text.
5. **Certificates** (`/api/certificates/*`): upload, expiry calculation, version history; earlier versions stay downloadable.
6. **Corrective Actions & External Links** (`/api/actions/*`, `/api/public/action-links/*`)
   - Lifecycle `open → in_progress → awaiting_verification → closed`, with request-more and reopen. Completion by evidence or written confirmation; evidence can be made mandatory.
   - Attachments when raising an action. A secure link is emailed to an external contact: valid 1 to 90 days, can be withdrawn, usable more than once while valid. The contact can view, comment, upload evidence and confirm completion, but never close the action.
7. **Reports & Landlord Share Links** (`/api/reports/*`, `/api/share-links/*`, `/api/public/share/*`)
   - Server-generated PDF from an immutable snapshot, with unique reference and disclaimer.
   - Read-only landlord view with expiry, optional password, revocation and access log.
8. **CSV Imports** (`/api/imports/*`)
   - **Property import** and **certificate import**: column mapping, preview, validation and duplicate detection. Valid rows are imported; rejected rows are reported. Import history is kept.
   - Date formats: `dd/mm/yyyy`, `yyyy-mm-dd`, `dd Mon yyyy`.
   - Imported certificates carry no document until one is uploaded as a new version (proposed). Certificate import needs a frontend addition.
9. **Email, Reminders & Notifications** (`/api/notifications/*`)
   - Transactional email with delivery log and retries (provider and sender domain to be chosen).
   - Daily reminders per organisation timezone, plus overdue-action and assignment emails, without duplicates. **Proposed default: 90, 60, 30, 14 and 7 days before expiry**, configurable per organisation; to be confirmed.
   - Notification preferences and unsubscribe. Invitations and password resets are always sent.
10. **Platform Console** (`/api/admin/*`): create, suspend and reactivate organisations; seat limits.
11. **Audit Trail** (`/api/audit-events`): append-only record of changes, uploads, logins and failed logins, verification, exports, downloads, shares and revocations, with before and after values where relevant.

---

## 5. Testing, Delivery & Acceptance

- **Automated Tests:** roles, organisation isolation, RAG and status rules, certificate versions, action lifecycle, token links, uploads; run in CI on every push.
- **API Contract:** the frontend runs against the live API (`NEXT_PUBLIC_USE_MOCKS=false`) as described in `docs/08-api-contract.md`.
- **Quality:** security review (OWASP Top 10), accessibility (WCAG 2.2 AA), performance at an agreed load, and a successful restore from backup.
- **Staging Acceptance:** client acceptance testing on `staging.actovara.com` with written approval before production.
- **Launch:** GDPR items (ICO registration, privacy policy, terms, retention including audit logs for 7 years, subprocessors, data location), monitoring, and handover of source code and documentation.

---

## 6. To Be Confirmed

- Client sign-off of the frontend, including the 19, 24 and 26 November changes.
- Agreed budget and scope.
- Email provider and sender domain; default reminder days.
- Hosting and backup location.

**Demo accounts**

| Role           | Email                                                                             | Password              |
| -------------- | --------------------------------------------------------------------------------- | --------------------- |
| Platform admin | [daniel@actovara.example](mailto:daniel@actovara.example)                         | Demo-ddf11692a7165a98 |
| Org admin      | [hannah.clarke@demolettings.example](mailto:hannah.clarke@demolettings.example)   | Demo-ddf11692a7165a98 |
| Manager        | [james.patel@demolettings.example](mailto:james.patel@demolettings.example)       | Demo-ddf11692a7165a98 |
| Manager        | [olivia.bennett@demolettings.example](mailto:olivia.bennett@demolettings.example) | Demo-ddf11692a7165a98 |
