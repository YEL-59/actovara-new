# 14: Access Rules (Actovara)

> **Status:** Approved by the developer at Gate 1 (2026-12-05); client confirmation pending. **Task:** 1.4 in `planning/BACKEND_MASTER_ROADMAP.md`.
> **Related:** `docs/07-database-design.md` (tables) · `docs/08-api-contract.md` (requests, responses, errors).

## 1. Principles

1. **Deny by default.** A route with no declared access rule is refused. A table with no matching policy returns no rows.
2. **Two independent layers.** Route guards decide who may call; Row-Level Security decides which rows exist. Hiding a control in the UI is not authorisation.
3. **The organisation never comes from the request.** It comes from the session, or from the record a secret token points to.
4. **Another organisation's record looks missing:** 404, not 403.
5. **State is checked on every request:** user active, organisation active, session or token not expired or revoked.

## 2. Actors and database context

The API connects as `actovara_app` (owns no tables, no `BYPASSRLS`). Migrations run as `actovara_owner`, which the running application never uses. Each request or job step is one transaction that sets the context with `SET LOCAL`.

| Actor | How identified | `app.scope` | `app.current_org_id` | Audit `actorRole` |
|---|---|---|---|---|
| Org Admin, Manager | session | `tenant` | from the session | `org_admin`, `manager` |
| Platform Admin | session, `orgId` null | `platform` | not set | `platform_admin` |
| External contact, landlord, invitee | secret token | `tenant` | from the token's record | `external` (action link) |
| Background job | internal | `tenant`, or `platform` for rows with no organisation | one organisation per transaction | `system` |
| Anonymous | none | not set | not set | `system` for failed logins |

The roles are created by `backend/prisma/roles.sql`; the policies are in the `row_level_security` migration. Application code sets the context with `runInContext` (`backend/src/database/db-context.ts`). `FORCE` also applies to the owner, so seed scripts must set a context too. The lookup functions in section 4 are added with the features that use them (Stage 3 onward).

## 3. Table access by context

`S` select, `I` insert, `U` update, `D` delete, `-` nothing. Tenant access is always limited to the current organisation.

| Table | Tenant | Platform |
|---|---|---|
| Organisation | S U (own row) | S I U |
| User | S I U | S I U |
| Session | S I U | S I U |
| InviteToken | S I U | S I U |
| PasswordResetToken | S I U | S I U (rows with no organisation) |
| LoginThrottle | - | - |
| OrgCounter | S I U | - |
| StoredFile | S I U | - |
| Property | S I U | - |
| ComplianceType | S (own and global), I U (own) | S I U (global only) |
| LegislationRef | S (own and global), I (own) | S I (global only) |
| PropertyRequirement | S I U | - |
| Certificate | S I U | - |
| Action | S I U | - |
| ActionUpdate | S I | - |
| ActionAttachment | S I U | - |
| Evidence | S I U | - |
| ActionLink | S I U | - |
| Report | S I | - |
| ShareLink | S I U | - |
| ShareAccess | S I | - |
| NotificationLog | S I U | S I U (rows with no organisation, and invites) |
| ImportDraft | S I U D | - |
| ImportLog | S I | - |
| AuditLog | S I | S (support view), I |

`LoginThrottle` is reached only through the login functions in section 4.

### Platform Admin limits

- No policy exists on customer property, file, action, report, share or import tables, so a coding mistake cannot expose them.
- **Console counts** come from a function that returns numbers per organisation, never records.
- **Support audit view:** the platform policy on `AuditLog` returns only `organisation`, `user`, `session` and `compliance_type` events. The limit is in the database, not only in the API.
- **Global document types:** the request saves the type only. A background job then attaches it to matching properties, one organisation at a time. The response says it will be added, without a count.
- A Platform Admin cannot sign in as, or act as, a customer user.

## 4. Lookups before the organisation is known

These `SECURITY DEFINER` functions are the only way across organisations. Each has a fixed `search_path`, is executable only by `actovara_app`, takes an exact value and returns the minimum columns.

| Function | Input | Returns | Used by |
|---|---|---|---|
| `auth_user_by_email` | email | user id, org id, role, status, password hash, organisation status | login, forgot password |
| `auth_throttle_attempt`, `auth_throttle_clear` | email hash | attempts, locked until | login, reset password |
| `session_by_hash` | token hash | session id, user id, org id, CSRF secret, expiry, revocation, user and organisation status | session guard |
| `invite_by_hash`, `reset_by_hash` | token hash | token id, user id, org id, expiry, used | invite and reset |
| `share_link_by_hash` | token hash | link id, org id | landlord page |
| `action_link_by_hash` | token hash | link id, org id, action id | external action page |
| `notification_by_provider_id` | provider message id | notification id, org id | email webhook |
| `platform_org_counts` | none (platform scope only) | org id, active users, property count | platform console |
| `org_type_code_exists` | code (platform scope only) | yes or no | creating a global type |
| `job_active_organisations` | none | org ids, timezones | background jobs |

`FORCE ROW LEVEL SECURITY` also binds the table owner, which runs these functions, so the owner has a read-only policy on exactly the tables they read. The application never connects as the owner.

## 5. Role and endpoint matrix

`Yes` allowed, `-` refused (403 for a signed-in user). Numbers refer to the conditions below the table. **No session** shows who may call without signing in.

| Endpoint | PA | OA | M | No session | Database context |
|---|---|---|---|---|---|
| `GET /health` | Yes | Yes | Yes | anyone | none |
| `POST /webhooks/email` | Yes | Yes | Yes | signed request | signature, lookup, tenant |
| `POST /auth/login` | Yes | Yes | Yes | anyone | lookup |
| `POST /auth/logout` | Yes (1) | Yes (1) | Yes (1) | - | by role |
| `GET /auth/me` | Yes (1) | Yes (1) | Yes (1) | - | by role |
| `GET /auth/csrf` | Yes (1) | Yes (1) | Yes (1) | - | by role |
| `POST /auth/forgot-password` | Yes | Yes | Yes | anyone | lookup |
| `GET /auth/tokens/:token` | Yes | Yes | Yes | token holder | lookup, tenant |
| `POST /auth/reset-password` | Yes | Yes | Yes | token holder | lookup, tenant |
| `POST /auth/accept-invite` | Yes (8) | Yes (8) | Yes (8) | token holder | lookup, tenant |
| `GET /settings/organisation` | - | Yes | Yes | - | tenant |
| `PATCH /settings/organisation` | - | Yes | - | - | tenant |
| `GET /settings/notifications` | - | Yes | Yes | - | tenant |
| `PATCH /settings/notifications` | - | Yes | - | - | tenant |
| `GET /team` | - | Yes | - | - | tenant |
| `GET /team?status=active` | - | Yes (6) | Yes (6) | - | tenant |
| `POST /team/invite` | - | Yes | - | - | tenant |
| `PATCH /team/:userId` | - | Yes | - | - | tenant |
| `POST /team/:userId/resend-invite` | - | Yes | - | - | tenant |
| `GET /notifications/preferences` | - | Yes (7) | Yes (7) | - | tenant |
| `PATCH /notifications/preferences` | - | Yes (7) | Yes (7) | - | tenant |
| `GET /notifications/log` | - | Yes | - | - | tenant |
| `POST /public/unsubscribe/:token` | Yes | Yes | Yes | token holder | signed token, tenant |
| `GET /properties` | - | Yes | Yes | - | tenant |
| `GET /properties/:id` | - | Yes | Yes | - | tenant |
| `POST /properties` | - | Yes | Yes | - | tenant |
| `PATCH /properties/:id` | - | Yes | Yes | - | tenant |
| `POST /properties/:id/archive` | - | Yes | Yes | - | tenant |
| `POST /properties/:id/restore` | - | Yes | Yes | - | tenant |
| `POST /properties/:id/cover` | - | Yes | Yes | - | tenant |
| `DELETE /properties/:id/cover` | - | Yes | Yes | - | tenant |
| `GET /properties/:id/requirements` | - | Yes | Yes | - | tenant |
| `PATCH /requirements/:id` | - | Yes | Yes | - | tenant |
| `GET /compliance-types` | Yes (4) | Yes | Yes | - | by role |
| `POST /compliance-types` | Yes (3) | Yes (3) | - | - | by role |
| `PATCH /compliance-types/:id` | Yes (3) | Yes (3) | - | - | by role |
| `GET /files/:signedToken` | Yes | Yes | Yes | token holder | signed token, tenant |
| `GET /certificates` | - | Yes | Yes | - | tenant |
| `GET /certificates/summary` | - | Yes | Yes | - | tenant |
| `GET /certificates/:id/history` | - | Yes | Yes | - | tenant |
| `GET /certificates/:id/file` | - | Yes | Yes | - | tenant |
| `POST /certificates` | - | Yes | Yes | - | tenant |
| `GET /actions` | - | Yes | Yes | - | tenant |
| `GET /actions/:id` | - | Yes | Yes | - | tenant |
| `POST /actions` | - | Yes | Yes | - | tenant |
| `PATCH /actions/:id` | - | Yes | Yes (2) | - | tenant |
| `POST /actions/:id/attachments` | - | Yes | Yes | - | tenant |
| `GET /actions/:id/files/:fileId` | - | Yes | Yes | - | tenant |
| `POST /actions/:id/updates` | - | Yes | Yes | - | tenant |
| `POST /actions/:id/evidence` | - | Yes | Yes | - | tenant |
| `POST /actions/:id/request-verification` | - | Yes | Yes | - | tenant |
| `POST /actions/:id/verify` | - | Yes | - | - | tenant |
| `POST /actions/:id/reopen` | - | Yes | - | - | tenant |
| `GET /actions/:id/external-links` | - | Yes | Yes | - | tenant |
| `POST /actions/:id/external-links` | - | Yes | Yes | - | tenant |
| `POST /external-links/:id/revoke` | - | Yes | Yes | - | tenant |
| `GET /public/action-links/:token` | Yes | Yes | Yes | token holder | lookup, tenant |
| `POST /public/action-links/:token/comments` | Yes | Yes | Yes | token holder | lookup, tenant |
| `POST /public/action-links/:token/evidence` | Yes | Yes | Yes | token holder | lookup, tenant |
| `POST /public/action-links/:token/complete` | Yes | Yes | Yes | token holder | lookup, tenant |
| `GET /public/action-links/:token/files/:fileId` | Yes | Yes | Yes | token holder | lookup, tenant |
| `GET /dashboard` | - | Yes | Yes | - | tenant |
| `GET /reports` | - | Yes | Yes | - | tenant |
| `GET /reports/:id` | - | Yes | Yes | - | tenant |
| `POST /reports` | - | Yes | Yes | - | tenant |
| `GET /reports/:id/file` | - | Yes | Yes | - | tenant |
| `GET /properties/:id/share-links` | - | Yes | - | - | tenant |
| `POST /properties/:id/share-links` | - | Yes | - | - | tenant |
| `POST /share-links/:id/revoke` | - | Yes | - | - | tenant |
| `GET /share-links/:id/accesses` | - | Yes | - | - | tenant |
| `POST /public/share/:token` | Yes | Yes | Yes | token holder | lookup, tenant |
| `GET /imports` | - | Yes | Yes | - | tenant |
| `POST /imports/:type/preview` | - | Yes | Yes | - | tenant |
| `POST /imports/:type/commit` | - | Yes | Yes | - | tenant |
| `GET /audit-events` | Yes (5) | Yes (5) | - | - | by role |
| `GET /admin/organisations` | Yes | - | - | - | platform |
| `POST /admin/organisations` | Yes | - | - | - | platform |
| `PATCH /admin/organisations/:id` | Yes | - | - | - | platform |

### Conditions

1. Own session and own account only.
2. Manager cannot see or change `evidenceRequired`; changing it returns 403.
3. Platform Admin works on global types only; Org Admin on own organisation types only. Editing a global type as Org Admin returns 403.
4. Platform Admin sees global types only.
5. Platform Admin gets the support view only (section 3) and may filter by organisation. Org Admin sees the own organisation.
6. Returns active users only. The full team list is a separate, Org Admin route.
7. Changes only the signed-in user's own preferences.
8. Organisation status is checked: suspended returns 403 on invite acceptance.

## 6. Public token routes

RLS limits a token request to one organisation. It does **not** limit it to one record, so each service below must also restrict every query to the id the token resolved to.

| Token | Reaches | May do | Refused when | Rate limit |
|---|---|---|---|---|
| Sign in and forgot password (no token) | none | sign in, ask for a reset link | locked for 15 minutes after 10 failures (423) | 10 per minute per IP; other `/auth` routes 120 |
| Invite (7 days, single use) | one user | check, accept | used, expired, organisation suspended | 10 per minute per IP |
| Password reset (60 minutes, single use) | one user | check, set password | used, expired, user not active | 10 per minute per IP |
| Landlord share link, optional password | one property, minimal summary | view | expired, revoked, property archived, organisation suspended (410); wrong password (401, then 429) | 30 per minute per IP |
| External action link (1 to 90 days) | one action, its attachments and external conversation | view, comment, upload evidence if allowed, confirm completion, open attachments | expired, withdrawn, property archived, organisation suspended (410); closed or awaiting review for uploads and completion (409) | 60 reads and 10 writes per minute per link and IP |
| Signed file URL (5 minutes, HMAC) | one file | download | expired or altered, file not scanned clean | 60 per minute per IP |
| Unsubscribe (HMAC) | one user's preference | unsubscribe | altered | 10 per minute per IP |

- Random tokens are 32 bytes and stored hashed. Signed tokens carry the organisation and record ids and an expiry or purpose, and are verified before any query.
- Tokens are never written to logs; paths are masked in Nginx and application logs.
- A token never creates a session, except accepting an invite.
- An external contact can never verify, close, reopen, or see owners, internal notes, other actions or other contacts.

## 7. Background jobs

| Job | Runs | Scope | Writes | Skips |
|---|---|---|---|---|
| Reminders (certificates, overdue actions) | daily, per organisation timezone | tenant, per organisation | NotificationLog (duplicate key), AuditLog | suspended organisations, unsubscribed users, archived properties |
| Send email | on queue | tenant or platform, per message | NotificationLog, ActionLink email status | messages already sent |
| Malware scan | on upload | tenant, per file | StoredFile scan status, AuditLog if infected | files already scanned |
| Attach document type | after a global type is created, widened or reactivated | tenant, per organisation | PropertyRequirement, AuditLog | existing requirements |
| Clean up import drafts | hourly | tenant, per organisation | deletes expired ImportDraft | none |

- Queue payloads hold ids only, no personal data or tokens. An email that needs a link gets its token when it is built.
- A job never loops over several organisations inside one transaction.
- A failure for one organisation is logged and alerted, and does not stop the others.

## 8. Tests that must prove these rules

| Test | Task |
|---|---|
| Organisation A cannot select, insert, update or delete B's rows, for every tenant table | 2.3 |
| With no context set, every table returns no rows | 2.3 |
| Platform scope returns nothing from tables marked `-` | 2.3 |
| `UPDATE` and `DELETE` on AuditLog fail | 2.4 |
| Every row of the matrix in section 5, for each role and without a session | 3.5 |
| A forged `orgId` in a request changes nothing | 3.5 |
| A token cannot reach a second record of the same organisation | 5.5, 6.4 |
| Suspended organisation: no login, no public links, no reminders | 7.6 |
