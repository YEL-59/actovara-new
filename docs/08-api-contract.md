# 08: API Contract (Actovara, NestJS)

> **Status:** Approved by the developer at Gate 1 (2026-12-05); client confirmation pending.
> **Mirrors:** `frontend/src/services/*.service.ts` and `frontend/src/types/domain.ts`. **Data model:** `docs/07-database-design.md`. **Execution file:** `planning/BACKEND_MASTER_ROADMAP.md` (task 1.2).
> **Validation:** `npm run validate-contracts`
> Where this contract differs from the mock layer, the contract wins. Section 12 lists the frontend changes needed.

## 1. Global conventions

- **Base URL:** `http://localhost:5000/api` (local), `https://api.actovara.com/api` (production). Staging uses its own host.
- **Format:** JSON. Uploads are `multipart/form-data`.
- **IDs:** UUID strings, returned as `_id`.
- **Dates:** instants are ISO 8601 UTC. Calendar dates (issue, review, expiry, due) are accepted as `YYYY-MM-DD` or ISO 8601 and stored as dates.
- **Authentication:** server-side session in an HTTP-only, Secure, `SameSite=Lax` cookie. No bearer tokens, nothing in `localStorage`.
- **CSRF:** every `POST`, `PATCH` and `DELETE` made with a session cookie sends `X-CSRF-Token`, obtained from `GET /auth/csrf`. Login, forgot password, reset password, accept invite, public token routes and webhooks do not use it. They require an allowed `Origin` (webhooks require a provider signature).
- **Tenant:** the organisation comes only from the session. An `orgId` in a request body or query is ignored (platform routes excepted).
- **CORS:** only the configured application origins, with credentials.

**Success envelope**

```json
{ "success": true, "statusCode": 200, "message": "OK", "requestId": "...", "meta": { "page": 1, "limit": 25, "total": 42, "totalPage": 2 }, "data": {} }
```

`meta` is present on paginated lists only. Creating a resource returns 201. Every success carries `requestId`, which matches the server log entry.

**Error envelope**

```json
{ "success": false, "statusCode": 400, "code": "BAD_REQUEST", "message": "Enter a title.", "errorSources": [{ "path": "title", "message": "Enter a title." }], "requestId": "..." }
```

`code` is a stable value for each status (for example `NOT_FOUND`, `FORBIDDEN`, `TOO_MANY_REQUESTS`, `INTERNAL_ERROR`). Clients should branch on `code`, not on `message`. Unknown routes return `NOT_FOUND` with the message "The requested address does not exist."

**Health:** `GET /api/health` returns `{ "status": "ok" }` only in production and staging. Other environments also include `database` and `uptime`.

**Pagination:** `page` (default 1), `limit` (maximum 500, because the pickers in the UI request 500).

**Roles**

| Code | Meaning |
|---|---|
| **PA** | `platform_admin` |
| **OA** | `org_admin` |
| **M** | `manager` |
| **User** | any signed-in user (PA, OA, M) |
| **Public** | no session |
| **Token** | no session; a secret token in the URL grants access to one thing |

**Common errors.** These apply to every route and are not repeated in the tables.

| Status | When | Applies to |
|---|---|---|
| 400 | Body or query fails validation; `errorSources[].path` names the field. Unknown body fields are rejected | all |
| 401 | No session, or the session expired or was revoked | session routes |
| 403 | Role not allowed, CSRF token missing or wrong, or organisation suspended | session routes |
| 404 | Not found, including records of another organisation | all |
| 413 | Request or file too large | writes |
| 429 | Rate limit exceeded | all |
| 500 | Unexpected error; details are logged with `requestId`, never returned | all |

## 2. System

| Method and path | Role | Request | Response | Errors |
|---|---|---|---|---|
| `GET /health` | Public | none | `{ status, database, uptime }` | 503 database unreachable |
| `POST /webhooks/email` | Public (signed) | provider delivery event | `null`; updates `NotificationLog.status` and `ActionLink.emailStatus` | 401 bad signature |

## 3. Authentication

| Service call | Method and path | Role | Request | Response `data` | Errors |
|---|---|---|---|---|---|
| `authService.login` | `POST /auth/login` | Public | `{ email, password, remember }` | `{ user, org }` (`org` is `null` for PA); sets the session cookie | 401 wrong credentials or inactive user (one generic message, with attempts left when 3 or fewer); 403 organisation suspended; 423 locked |
| `authService.logout` | `POST /auth/logout` | User | none | `null`; revokes the session | common |
| (session restore, task 8.1) | `GET /auth/me` | User | none | `{ user, org }` | common |
| (CSRF) | `GET /auth/csrf` | User | none | `{ csrfToken }` | common |
| `authService.forgotPassword` | `POST /auth/forgot-password` | Public | `{ email }` | `null`; same response whether or not the account exists | 400 malformed email |
| `authService.checkToken` | `GET /auth/tokens/:token` | Token | query `type=invite\|password_reset` | `{ status: valid\|expired\|used\|invalid, email?, name?, orgName?, role?, expiresAt? }`; always 200 | common |
| `authService.resetPassword` | `POST /auth/reset-password` | Token | `{ token, password }` | `null`; revokes all of the user's sessions | 400 password policy; 404 unknown token; 410 expired or used |
| `authService.acceptInvite` | `POST /auth/accept-invite` | Token | `{ token, name, password }` | `{ user }`; activates the account and sets the session cookie | 400 password policy; 403 organisation suspended; 404 unknown token; 410 expired or used |

**Team:** a seat is taken by every user who is not deactivated. Reactivating someone who never set a password returns them to `invited` and sends a new link.

**Rules (working defaults, Q-021):** password of at least 12 characters with a letter and a number, not common, not containing the email name. Lock for 15 minutes after 10 failures, counted for any email. Reset links last 60 minutes, invites 7 days. All tokens are single use and stored hashed.
**Sessions:** without `remember`, a browser-session cookie that ends after 12 idle hours; with it, 30 days.

## 4. Settings, team, notifications

| Service call | Method and path | Role | Request | Response `data` | Errors |
|---|---|---|---|---|---|
| `organisationService.get` | `GET /settings/organisation` | OA, M | none | `Organisation` | common |
| `organisationService.update` | `PATCH /settings/organisation` | OA | `{ name?, legalName?, email?, phone?, address?, timezone? }` | `Organisation` | 400 |
| `organisationService.getNotificationSettings` | `GET /settings/notifications` | OA, M | none | `{ reminderThresholds[], dueSoonDays, reminderRecipients[], timezone }` | common |
| `organisationService.updateNotificationSettings` | `PATCH /settings/notifications` | OA | any of the above; `dueSoonDays` 1–365; thresholds are whole days 0–365, de-duplicated and sorted | settings | 400 |
| `teamService.list` | `GET /team` | OA | none | `TeamPayload { users[], seatLimit, activeCount }` (`activeCount` includes invited users) | common |
| `teamService.assignees` | `GET /team?status=active` | OA, M | query `status=active` | `User[]` (active users, for owner and manager pickers) | common |
| `teamService.invite` | `POST /team/invite` | OA | `{ name, email, role: org_admin\|manager }` | `User` (201); sends the invite email | 400 email already in use; 409 no free seat |
| `teamService.update` | `PATCH /team/:userId` | OA | `{ role?, status?: active\|deactivated }` | `User`; deactivation revokes sessions at once | 409 last active Org Admin, no free seat on reactivation, or activating a user who has not accepted the invite |
| (resend invite) | `POST /team/:userId/resend-invite` | OA | none | `User`; cancels earlier invite links and sends a new one | 409 user is not awaiting an invite |
| `notificationsService.getMyPreferences` | `GET /notifications/preferences` | OA, M | none | `{ thresholds[], overdueActions, unsubscribed }` | common |
| `notificationsService.updateMyPreferences` | `PATCH /notifications/preferences` | OA, M | any of the above | preferences | 400 |
| `notificationsService.log` | `GET /notifications/log` | OA | query `type?, status?, page?, limit?` | `NotificationLog[]` + `meta` | common |
| (unsubscribe link, task 7.5) | `POST /public/unsubscribe/:token` | Token | none | `null`; sets `unsubscribed`. Invites and password resets still send | 404 invalid token |

## 5. Properties, requirements, document types

| Service call | Method and path | Role | Request | Response `data` | Errors |
|---|---|---|---|---|---|
| `propertiesService.list` | `GET /properties` | OA, M | query `search?, type?, rag?, actionStatus?=has_open\|has_overdue\|none, status?=active\|archived\|all (default active), sort?=address\|name\|next_due\|rag\|open_actions, order?, page?, limit? (50)` | `Property[]` + `meta` | common |
| `propertiesService.get` | `GET /properties/:id` | OA, M | none | `Property` | 404 |
| `propertiesService.create` | `POST /properties` | OA, M | `{ name, reference?, address, type, units?, floors?, managerId?, contacts?[], coverImageUrl? (preset path only) }` | `Property` (201); creates requirements for active types that apply | 400 bad UK postcode, duplicate reference, inactive manager |
| `propertiesService.update` | `PATCH /properties/:id` | OA, M | any create field; blank `reference` keeps the current one | `Property`; a type change adds missing requirements and removes none | 400; 409 archived |
| `propertiesService.archive` | `POST /properties/:id/archive` | OA, M | `{ reason? }` | `Property` | 409 already archived |
| `propertiesService.restore` | `POST /properties/:id/restore` | OA, M | none | `Property` | 409 already active |
| (photo upload) | `POST /properties/:id/cover` | OA, M | multipart `file`: PNG, JPG or WebP, maximum 5 MB | `Property` | 400 type; 409 archived; 413 |
| (photo remove) | `DELETE /properties/:id/cover` | OA, M | none | `Property` | 409 archived |
| `propertiesService.requirements` | `GET /properties/:id/requirements` | OA, M | none | `RequirementView[]` sorted by type order | 404 |
| `propertiesService.updateRequirement` | `PATCH /requirements/:id` | OA, M | `{ applicability, naReason?, renewalMonthsOverride? (1–240 or null) }` | `PropertyRequirement` | 400 reason missing; 409 archived |
| `complianceTypesService.list` | `GET /compliance-types` | User | query `active?` | `ComplianceType[]` sorted by `sortOrder` (global plus own organisation; PA sees global) | common |
| `complianceTypesService.create` | `POST /compliance-types` | PA, OA | `{ name, code, category, applicableTo[], storeOnly, defaultRenewalMonths (1–120 or null), affectsRag?, sortOrder?, legislation? }` | `ComplianceType` (201); PA creates global (attached to properties by a background job), OA creates organisation types | 400 code already used |
| `complianceTypesService.update` | `PATCH /compliance-types/:id` | PA (global), OA (own) | any create field except `code`, plus `active` | `ComplianceType` | 403 OA editing a global type; 404 |

**Computed fields.** `ragStatus`, `counts`, `nextDue`, requirement `status` and `nextDueDate` are calculated by the server. `coverImageUrl` is a preset path or a short-lived signed URL.
**Archived properties** are read-only: every write under them returns 409.
**Document types.** Expiry mode: `storeOnly: true` has no expiry or reminders; `storeOnly: false` with months is a fixed cycle; with `null` months the expiry is entered on upload. `affectsRag: false` keeps the requirement status visible but excludes it from RAG, counts, `nextDue`, gauges and urgent lists. Creating, widening or reactivating a type attaches it to matching properties; requirements are never deleted. New legislation text appends a version. Both writes are audited with before and after.

## 6. Files and certificates

**Upload rules.** PDF, JPG, PNG or HEIC, maximum 20 MB. The type is detected from file content, not the name or header. Every file is malware scanned; until `scanStatus` is `clean` it cannot be downloaded.
**Signed URLs.** File routes return `SignedFileUrl { url, expiresAt, fileName, mimeType }`, valid for 5 minutes. Downloads are audited.

| Service call | Method and path | Role | Request | Response `data` | Errors |
|---|---|---|---|---|---|
| (signed download) | `GET /files/:signedToken` | Token | none | file bytes, `nosniff`, attachment or inline by type | 410 expired; 404 |
| `certificatesService.list` | `GET /certificates` | OA, M | query `propertyId?, typeId?, status?, current? (true), search?, sort?=urgent\|expiry\|uploaded, page?, limit? (25)` | `CertificateView[]` + `meta` | common |
| `certificatesService.summary` | `GET /certificates/summary` | OA, M | query `propertyId?` | `{ current, overdue, dueSoon, valid, stored, calculated }` | common |
| `certificatesService.history` | `GET /certificates/:id/history` | OA, M | none | `CertificateView[]`, newest version first, with `supersededAt` | 404 |
| `certificatesService.fileUrl` | `GET /certificates/:id/file` | OA, M | none | `SignedFileUrl` | 404; 409 not scanned clean |
| `certificatesService.upload` | `POST /certificates` | OA, M | multipart `requirementId, issueDate, expiryDate?, reviewDate?, notes?, file` | `Certificate` (201); becomes the current version | 400 future issue date, expiry not after issue, expiry required, file type, infected file; 409 not applicable or archived |

## 7. Corrective actions

Lifecycle: `open → in_progress → awaiting_verification → closed`. `awaiting_verification → in_progress` on "request more"; `closed → in_progress` on reopen. Every change writes an `ActionUpdate` and an audit record.
`ActionView` = `Action` + `propertyName, ownerName, verifiedByName?, completedByName?`.

| Service call | Method and path | Role | Request | Response `data` | Errors |
|---|---|---|---|---|---|
| `actionsService.list` | `GET /actions` | OA, M | query `propertyId?, status? (including not_closed), priority?, ownerId?, overdue?, search?, sort?=due\|priority\|created, page?, limit? (25)` | `ActionView[]` + `meta`; without `propertyId`, active properties only | common |
| `actionsService.get` | `GET /actions/:id` | OA, M | none | `{ action: ActionView, updates: ActionUpdate[], evidence: Evidence[] }` | 404 |
| `actionsService.create` | `POST /actions` | OA, M | `{ propertyId, certificateId?, title, description?, source, sourceRef?, priority, ownerId, dueDate, evidenceRequired? }` | `Action` (201) | 400 inactive owner, certificate of another property; 409 archived |
| `actionsService.update` | `PATCH /actions/:id` | OA, M | `{ title?, description?, priority?, ownerId?, dueDate?, dueDateReason?, evidenceRequired? }` | `Action` | 400 due date change without reason; 403 manager changing `evidenceRequired`; 409 closed |
| `actionsService.addAttachment` | `POST /actions/:id/attachments` | OA, M | multipart `file, description?` | `ActionAttachment` (201) | 400 file; 409 closed |
| `actionsService.fileUrl` | `GET /actions/:id/files/:fileId` | OA, M | none | `SignedFileUrl` (attachment or evidence of this action) | 404; 409 not scanned clean |
| `actionsService.addUpdate` | `POST /actions/:id/updates` | OA, M | `{ body, status?: in_progress }` | `ActionUpdate` (201) | 409 closed |
| `actionsService.addEvidence` | `POST /actions/:id/evidence` | OA, M | multipart `file, description` | `Evidence` (201) | 400; 409 closed |
| `actionsService.requestVerification` | `POST /actions/:id/request-verification` | OA, M | `{ method: evidence\|confirmation, note }` | `Action` | 400 note missing; 409 wrong status, no usable evidence, or confirmation when evidence is required |
| `actionsService.verify` | `POST /actions/:id/verify` | OA | `{ decision: accept\|request_more, summary?, reason?, acceptedEvidenceIds[], requireEvidence? }` | `Action` | 400 summary or reason missing, no accepted evidence when completed with evidence; 409 not awaiting verification |
| `actionsService.reopen` | `POST /actions/:id/reopen` | OA | `{ reason }` | `Action`; clears completion and closure, increments `reopenCount` | 400; 409 not closed |

- **Completion:** `completion { method, note, completedBy, completedAt, externalContact? }` records the latest submission. It is cleared on request-more and reopen. Only OA can change `evidenceRequired`, so an owner cannot waive it.
- **Accept** records `closure { verifiedBy, verifiedAt, summary }`; listed evidence becomes `accepted`, the rest `rejected`.
- **Attachments** are reference files, separate from completion evidence. The create form uploads them straight after `POST /actions`.

## 8. External action links

A 32-byte random token, stored hashed, with expiry, withdrawal and access count. Public pages send `Referrer-Policy: no-referrer` and `X-Robots-Tag: noindex`.

| Service call | Method and path | Role | Request | Response `data` | Errors |
|---|---|---|---|---|---|
| `actionLinksService.list` | `GET /actions/:id/external-links` | OA, M | none | `ActionLink[]`, newest first | 404 |
| `actionLinksService.send` | `POST /actions/:id/external-links` | OA, M | `{ name, email, role: contractor\|facilities_manager\|landlord\|tenant\|resident\|other, company?, message?, days (1–90), allowEvidence }` | `{ link, url }` (201); `url` is returned once. `allowEvidence` is forced on when evidence is required | 400; 409 closed or archived |
| `actionLinksService.revoke` | `POST /external-links/:id/revoke` | OA, M | none | `ActionLink` | 409 already withdrawn |
| `publicActionService.view` | `GET /public/action-links/:token` | Token | none | `PublicActionView`; counts the access | 404 unknown; 410 withdrawn, expired or unavailable |
| `publicActionService.comment` | `POST /public/action-links/:token/comments` | Token | `{ body }` | `PublicActionView` | 404; 409 closed; 410 |
| `publicActionService.uploadEvidence` | `POST /public/action-links/:token/evidence` | Token | multipart `file, description` | `PublicActionView` | 400; 404; 409 uploads off, closed or awaiting verification; 410 |
| `publicActionService.complete` | `POST /public/action-links/:token/complete` | Token | `{ note }` | `PublicActionView`; moves to `awaiting_verification`, never to `closed` | 400; 404; 409 wrong status or evidence required and none; 410 |
| `publicActionService.fileUrl` | `GET /public/action-links/:token/files/:fileId` | Token | none | `SignedFileUrl` (attachments only) | 404; 409 not scanned clean; 410 |

`PublicActionView` holds the organisation, property name and address, the one action, the manager's message, attachments and the external conversation. It never holds owners, internal notes, other actions or other contacts. Public writes are audited with `actorRole: external`. Rate limits apply per token and per IP.

## 9. Dashboard, reports, share links

| Service call | Method and path | Role | Request | Response `data` | Errors |
|---|---|---|---|---|---|
| `dashboardService.get` | `GET /dashboard` | OA, M | query `propertyId?` | `DashboardSummary` over active properties; `openActions` items are `ActionView` | 404 |
| `reportsService.list` | `GET /reports` | OA, M | query `propertyId?, search?` | `ReportView[]`, newest first | common |
| `reportsService.get` | `GET /reports/:id` | OA, M | none | `ReportView` with `snapshotData` | 404 |
| `reportsService.generate` | `POST /reports` | OA, M | `{ propertyId }` | `Report` (201): immutable snapshot, unique reference, server-generated PDF | 404; 409 archived |
| `reportsService.fileUrl` | `GET /reports/:id/file` | OA, M | none | `SignedFileUrl` to the PDF; audited | 404 |
| `sharingService.list` | `GET /properties/:id/share-links` | OA | none | `ShareLink[]` | 404 |
| `sharingService.create` | `POST /properties/:id/share-links` | OA | `{ expiresAt (date, up to 365 days; valid to the end of that day in the organisation timezone), password? (8 or more) }` | `{ shareLink, url }` (201); `url` is returned once | 400; 409 archived |
| `sharingService.revoke` | `POST /share-links/:id/revoke` | OA | none | `ShareLink` | 409 already revoked |
| `sharingService.accesses` | `GET /share-links/:id/accesses` | OA | none | `ShareAccess[]`, newest first | 404 |
| `publicShareService.view` | `POST /public/share/:token` | Token | `{ password? }` | `PublicShareView` | 401 password required (no `errorSources`) or wrong (`path: password`); 404 unknown; 410 with `errorSources: [{ path: reason, message: expired\|revoked\|unavailable }]`; 429 after 5 wrong passwords in 15 minutes |

- **Dashboard:** `gauges { overall, certificatesInDate, actionsClosed }`, `kpis`, `urgentRequirements` (overdue, missing, due soon), `openActions` (the UI derives the verification queue from it), `properties` (separate `counts`), `lastUpdated`. `kpis.trends` is not returned (Q-015).
- **Public share** returns only the `PublicShareView` fields: no files, notes, owners, evidence, people or audit data. Every attempt on a known link is logged.
- **Reports** list certificates and evidence by reference, include completion and verification details and a versioned disclaimer. Disclaimer wording is a placeholder (Q-011).

## 10. Imports and audit

| Service call | Method and path | Role | Request | Response `data` | Errors |
|---|---|---|---|---|---|
| `importsService.list` | `GET /imports` | OA, M | query `importType?, page?, limit? (15)` | `ImportLog[]` + `meta` | common |
| `importsService.preview` | `POST /imports/:type/preview` (`properties` or `certificates`) | OA, M | JSON `{ type, fileName, csvText (maximum 2 MB), dateFormat, mapping? }` | `ImportPreview`; stores a draft, imports nothing | 400 no header or data row; 413 |
| `importsService.commit` | `POST /imports/:type/commit` | OA, M | `{ importId, skipDuplicates? (true) }` | `{ log, importedCount, skippedCount, errorCount }` (201) | 400 no valid rows; 404 draft unknown or expired; 409 already committed |
| `auditService.list` | `GET /audit-events` | OA, PA | query `entityType?, entityId?, actorId?, action?, from?, to?, search?, page?, limit? (25)`; PA also `orgId?` | `AuditEvent[]` + `meta`, newest first | common |

- **Import commit** takes the type from the stored draft, so the path segment is not trusted. Rows are re-validated at commit. A duplicate property reference is always skipped; a duplicate certificate imported with `skipDuplicates: false` becomes a new version. `dateFormat` is `dd/mm/yyyy`, `yyyy-mm-dd` or `dd Mon yyyy`.
- **Imported certificates have no file**, so `Certificate.file` is absent until one is uploaded as a new version.
- **Platform support view:** PA sees only `organisation`, `user`, `session` and `compliance_type` events, never customer property data.

## 11. Platform console

| Service call | Method and path | Role | Request | Response `data` | Errors |
|---|---|---|---|---|---|
| `adminService.organisations` | `GET /admin/organisations` | PA | query `search?, status?` | `AdminOrganisationView[]` (counts only) | common |
| `adminService.createOrganisation` | `POST /admin/organisations` | PA | `CreateOrganisationInput`; `seatLimit` 1–500 (default 15) | `{ organisation, adminUser, inviteSent }` (201). `inviteSent: false` if the email could not be queued | 400 bad postcode, email already in use |
| `adminService.setStatus` | `PATCH /admin/organisations/:id` | PA | `{ status: active\|suspended }` | `Organisation`; suspension revokes all its sessions and blocks its public links | 404 |
| `adminService.updateSeatLimit` | `PATCH /admin/organisations/:id` | PA | `{ seatLimit }` (1–500) | `Organisation` | 404; 409 below seats in use |

`demoService` is mock-only and has no endpoint.

## 12. Frontend changes needed (Stage 8, certificate import in 7.2)

| # | Change | Reason |
|---|---|---|
| F1 | Fetch and send the CSRF token; replace the demo session with `GET /auth/me` | session security |
| F2 | Upload property photos to `/properties/:id/cover` instead of sending a data URL; drop SVG from the picker | file safety |
| F3 | `ActionLink.emailStatus` also allows `queued` and `failed` | real email delivery |
| F4 | Hide editing of global document types from Org Admins | only PA may change global types |
| F5 | Allow a certificate without a file; add the certificate CSV import screen if missing | CSV import has no files |
| F6 | `importsService.commit` must not depend on the mock draft to choose the path | it falls back to `properties` |
| F7 | Remove the dashboard trend figures | no data behind them (Q-015) |
| F8 | Add `/unsubscribe/:token` page | email unsubscribe link |
| F9 | Send only preset paths in `coverImageUrl`; never send a signed URL back on property edit | follows from F2 |
| F10 | Add "Resend invite" on the team screen | an expired invitation can otherwise not be replaced |

## 13. Decisions taken at Gate 1 (2026-12-05)

| Point | Decision |
|---|---|
| Session lifetime | 12 idle hours; 30 days with "remember me" |
| Platform support audit view | organisation, user, session and document-type events only |
| Imported certificates without a file | allowed |
| Resending an expired invite (Q-022) | added: `POST /team/:userId/resend-invite` |
| Dashboard trends (Q-015) | removed; `kpis.trends` is not returned |
| Default reminder days | 90, 60, 30, 14, 7 |

## 14. Implementation notes (Stages 4 to 7, 2026-12-05)

Choices made while building, where this document did not settle a point. Change them here and in the code together.

| Point | As built |
|---|---|
| Requirement renewal override | Leaving the field out keeps it; `null` removes it. It affects only expiries calculated afterwards |
| Manager and `evidenceRequired` | A manager sees it but cannot change it (403) |
| CSV import limits | 2 MB and 5000 rows; a preview lasts 1 hour and can be committed once |
| Report disclaimer | Placeholder, version 1, until the client supplies the wording (Q-011). PDF fonts cover Western European text only |
| Reminder schedule | A user receives the days that are in both the organisation list and their own list; day `0` can be chosen personally. A missed run sends only the nearest reminder |
| Reminder recipients | The property manager, plus the organisation reminder addresses, or all active Org Admins when that list is empty |
| Reminder timing | Hourly job inside the API process, sending from 07:00 in the organisation's timezone. A failed reminder is tried again on later runs, up to 6 attempts |
| Overdue action email | Once per action, due date and owner; not while awaiting verification |
| Job organisation list | Read in platform scope under the existing policy; the `job_active_organisations` function in docs/14 was not needed |
| Unsubscribe token | Signed with `FILE_SIGNING_SECRET`; does not expire; changing that secret breaks old links |
