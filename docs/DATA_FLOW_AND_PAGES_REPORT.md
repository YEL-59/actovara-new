# Data Flow and Pages Report

**Date:** 15 December 2026
**Written for:** the developer, to check how data enters the system and what each screen does on the live build.
**Basis:** code reading of `frontend/src/app` and `backend/src/modules`, plus API tests on the staging server. **No browser test has been run yet.**

---

## 1. Is development complete?

No. The backend logic and the frontend screens are built and connected to the API. The stage gates in `planning/BACKEND_MASTER_ROADMAP.md` still have open items. See section 6.

---

## 2. How data gets into the system

There are no seeded business records in production. The only data that exists is:

- **Compliance catalogue** (document types such as Gas Safety, EICR, Fire Risk Assessment). The seed creates these on every run, including production. The server has 12 types.
- **Demo organisation and users.** These exist only on the staging server, for testing. Production should not have them (roadmap 10.8).

Everything else is created from the screens, in this order on a new organisation:

1. **Platform admin** creates the organisation at `/admin/organisations`. The API creates the organisation and its first org admin, then sends an invitation email.
   - **Blocked:** the email cannot be sent until SMTP is configured, so the first org admin can't accept the invitation yet.
2. **Org admin** opens the invitation link (`/accept-invite/[token]`), sets a password, and signs in.
3. **Org admin** sets up the organisation at `/settings` (timezone, due-soon window, reminder days). Then they invite managers at `/settings/team`, which also needs email.
4. **Anyone with access** adds a property at `/properties`, using the Add property form. The API creates one requirement row for each active catalogue type that applies to that property type. Every requirement starts as `missing`, so the property shows red.
5. **Certificates** are uploaded at `/properties/[id]` (Certificates tab) or `/certificates`. Upload runs the malware scan, then the expiry is worked out and the requirement becomes `valid`.
   - **Blocked:** the server has no malware scanner, so every upload is refused (see section 4).
6. **Actions** are raised at `/actions` or from a property's Actions tab. Attachments and evidence are uploaded the same way as certificates, so they are blocked too.
7. **Bulk import** is possible at `/settings/imports` (properties and certificates). This needs the same scanner for certificate files.
8. **Reports and landlord share links** are created from a property once it has data.

---

## 3. Pages (24 routes)

Data source for every page is the live API (`NEXT_PUBLIC_USE_MOCKS=false`). "Create" means the screen can add a record.

| Route | Purpose | API calls | Creates data? | Notes |
|---|---|---|---|---|
| `/` | Entry route | none | no | Not reviewed in detail |
| `/login` | Sign in | `POST /auth/login` | no | Accounts come only from invitation or seed |
| `/forgot-password` | Request a reset link | `POST /auth/forgot-password` | email | Needs SMTP |
| `/reset-password/[token]` | Set a new password | `GET /auth/tokens/:token`, `POST /auth/reset-password` | password | Needs the emailed link |
| `/accept-invite/[token]` | First sign-in for invited users | `GET /auth/tokens/:token`, `POST /auth/accept-invite` | account | Needs the emailed link. This is the first org admin's route |
| `/dashboard` | Readiness, overdue, due soon, open actions | `GET /dashboard`, `GET /properties` | no | Empty until properties exist |
| `/properties` | Property list, search, filters | `GET /properties`, `POST /properties/:id/restore` | yes, Add property | `PropertyFormModal` calls `POST /properties`. **First data entry point** |
| `/properties/[id]` | Property detail with tabs | `GET /properties/:id`, `GET /properties/:id/requirements`, `POST /reports`, `POST /properties/:id/share-links`, `PATCH /requirements/:id` | yes: certificates, actions, reports, share links, cover photo | Tabs: overview, register, certificates, actions, reports, sharing |
| `/certificates` | All certificates and summary | `GET /certificates`, `GET /certificates/summary`, `GET /compliance-types`, `POST /certificates` (upload) | yes, upload | Upload blocked until scanner exists |
| `/actions` | Action list and board | `GET /actions`, `GET /properties`, `GET /team?status=active` (assignee list), `POST /actions` | yes, New action | Attachments on create need the scanner |
| `/actions/[id]` | Action detail and lifecycle | `GET /actions/:id`, `PATCH /actions/:id`, `POST /actions/:id/updates`, `/request-verification`, `/verify`, `/reopen`, `POST /actions/:id/evidence`, `POST /actions/:id/external-links` | yes | External link sending needs email |
| `/reports` | Report list | `GET /reports`, `POST /reports`, `POST /properties/:id/share-links` | yes, Generate report | |
| `/reports/[id]` | Report view and PDF | `GET /reports/:id`, `GET /reports/:id/file` | no | Immutable snapshot |
| `/admin/organisations` | Platform admin: organisations | `GET /admin/organisations`, `POST /admin/organisations`, `PATCH /admin/organisations/:id` | yes, create org | Platform admin only. Invitation needs email |
| `/settings` | Organisation profile and due-soon window | `GET /settings/organisation`, `PATCH /settings/organisation` | edit | |
| `/settings/team` | Team members | `GET /team`, `POST /team/invite`, `POST /team/:id/resend-invite`, `PATCH /team/:id` | yes, invite | Invitation needs email |
| `/settings/notifications` | Reminder settings and log | `GET/PATCH /settings/notifications`, `GET/PATCH /notifications/preferences`, `GET /notifications/log` | edit | Reminders need email |
| `/settings/compliance-types` | Document types | `GET /compliance-types`, `POST /compliance-types`, `PATCH /compliance-types/:id` | yes, new type | Legislation history is versioned |
| `/settings/imports` | CSV import | `GET /imports`, `POST /imports/:type/preview`, `POST /imports/:type/commit` | yes | Certificate import needs the scanner |
| `/settings/audit-log` | Audit trail | `GET /audit-events`, `GET /team` | no | Org admin only |
| `/share/[token]` | Public landlord view | `POST /public/share/:token` (password sent in body when required) | no | Read-only. Password-protected links ask for a password first |
| `/action-link/[token]` | Public external contact page | `GET/POST /public/action-links/:token`, evidence upload | yes: comments, evidence, confirm | Link is emailed to the contact |
| `/unsubscribe/[token]` | Email unsubscribe | `POST /public/unsubscribe/:token` | no | |
| `/dev/ui` | Component gallery | none | no | Hidden in production unless `NEXT_PUBLIC_ENABLE_UI_KIT=true` |

**Mock fallbacks on the live build**
- The demo share-link helper in `ShareLinksPanel` only runs when `NEXT_PUBLIC_USE_MOCKS !== 'false'`. It is inactive on the live build.
- `/login` and `/forgot-password` import mock modules, for the demo sign-in helpers. They are gated on the same flag. Code cleanup is still needed, because the mock code is bundled into the build.
- Pages with hard-coded lists (for example status and type filters) use fixed filter options only. They do not show fake records.

---

## 4. Blockers for the first real data

| # | Blocker | Effect | Fix |
|---|---|---|---|
| 1 | **No SMTP.** | Invitations (first org admin, managers), password resets, action links and reminders fail. The first org admin can't sign in. | SMTP settings from the developer |
| 2 | **No malware scanner (ClamAV).** Confirmed in code: with no scanner configured in production, every upload returns "No malware scanner is configured". | Certificates, photos, evidence, action attachments and CSV certificate import all fail. | Install ClamAV on the server and set `CLAMD_SOCKET` or `CLAMD_HOST` |
| 3 | **No HTTPS.** The session cookie is `Secure`. | Sign-in from a browser fails over plain HTTP. | Let's Encrypt certificate (needs a contact email) |
| 4 | **Browser testing not done.** | Nothing on the screens has been clicked through yet. | Run the first-data walkthrough in section 2 in a browser |

---

## 5. Tested (through the API, on the staging server)

- Platform admin creates an organisation, which creates its first org admin and an invitation: **201**.
- Org admin invites a manager: **201**. The new member appears in the team list.
- Manager tries to invite: **403**.
- Demo logins for each role: **200**.
- Sign-in from a foreign origin: **403**.
- Invitation emails are recorded as `failed` with "No email provider is configured" (expected until SMTP).

---

## 6. Open development items (from the roadmap)

- **Stage 0:** GitHub security and the infected `origin/main` (needs your decision), PC malware scan, client sign-off, budget and scope, email provider and sender domain, reminder days, hosting and backup location.
- **Stage 2.6:** CI has never run.
- **Stage 3.1:** real email sending and SPF/DKIM/DMARC.
- **Stage 5.4:** external link delivery and bounce status.
- **Stage 6:** client demo pending.
- **Stage 9:** end-to-end tests, security review (critical item S-01: compromised remote), off-server backups and restore.
- **Stage 10:** server hardening, ClamAV, DNS and certificates, staging, rollback in the deploy script, client acceptance, GDPR items, production deployment (needs approval), monitoring, handover.

Items marked done in the roadmap that depend on the missing services: 4.2 (malware scanning), 5.4 and 7.4 (email-based), 3.2 (cookies need HTTPS). They are correct in code but can't work on the server yet.
