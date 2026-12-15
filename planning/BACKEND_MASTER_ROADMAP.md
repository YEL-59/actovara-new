# Actovara MVP: Master Execution File (Backend → Deployment, 0% → 100%)

> **This is the only file used to execute and track the work.** Work top to bottom, one task at a time.
> **Stack:** NestJS (Node.js 22+ LTS, TypeScript) · Prisma · PostgreSQL 15+ with Row-Level Security · Nginx
> **Server:** ZenVM 3 (`206.162.244.42`, Ubuntu 24.04.5 LTS) · `actovara.com`, `app.`, `api.`, `staging.`
> **Current position:** Stage 8 done; Stage 9 partly done. Waiting on the developer: Stage 0, 2.6 and 9.1 (GitHub), 3.1 and 5.4 (email provider), Gate 6 (client demo), 9.2 (S-01), 9.5 and Stage 10 (server) · **Progress:** uncommitted on branch stage-3-auth

---

## How to execute (mandatory)

1. Take the **first unticked task**. Never start a later one.
2. Build only that task.
3. Run its **Check**. If it fails, fix it and run it again. Do not continue on a failure.
4. Tick the box only after the Check passes, update **Current position**, and add one line to `planning/MEMORY.md` (task, files touched, check result).
5. After the last task of a stage, run the **Stage Gate**. All earlier tests must still pass.
6. Record the gate in the tracker (date + result), update `PROJECT_STATUS.md`, and commit.
7. Stop and report. Start the next stage only after the developer says `Proceed`.

A task that cannot be checked yet (waiting on a client answer, account or credential) is marked `BLOCKED: <reason>` and stays unticked. Its stage gate cannot pass.

**Standard Gate (SG)**, from Stage 2 onward:

```bash
npm run build --prefix backend
npm run lint --prefix backend
npm test --prefix backend
npm run test:e2e --prefix backend
npm run build --prefix frontend
npm run validate-contracts
```

All must exit with code 0.

**Prompt to start or resume a session:**

```text
Read planning/BACKEND_MASTER_ROADMAP.md and planning/MEMORY.md. Execute the first unticked task only, run its Check, show me the result, then tick it. Stop at every Stage Gate and wait for "Proceed".
```

---

## Progress tracker

| Stage | Title                                             | Progress  | Status                  | Gate passed (date)                                                  |
| ----- | ------------------------------------------------- | --------- | ----------------------- | ------------------------------------------------------------------- |
| 0     | Safety and decisions                              | 0%        | `DEFERRED` (not passed) |                                                                     |
| 1     | Design: ERD, API contract, approval               | 0 → 10%   | `PASSED`                | 2026-12-05: developer approved with proposals; 0.4–0.6 deferred     |
| 2     | Database, RLS, audit foundation, seed, CI         | 10 → 25%  | `DEFERRED` (not passed) | Gate 2 deferred by the developer on 2026-12-05; 2.6 open            |
| 3     | Auth, roles, tenant isolation, team, email        | 25 → 40%  | `IN PROGRESS`           | Gate 3 SG + 403/404 verified (2026-12-05); 3.1 blocked (Q-EMAIL-01) |
| 4     | Files, properties, catalogue, certificates, RAG   | 40 → 55%  | `PASSED`                | 2026-12-05: SG + live property → certificate → RAG walk             |
| 5     | Actions, evidence, external links                 | 55 → 70%  | `IN PROGRESS`           | 5.4 blocked (Q-EMAIL-01); SG + live walk with test email passed     |
| 6     | Dashboard, PDF reports, share links, audit viewer | 70 → 80%  | `IN PROGRESS`           | SG passed 2026-12-05; client demo pending                           |
| 7     | CSV import, reminders, platform admin             | 80 → 85%  | `PASSED`                | 2026-12-05: SG                                                      |
| 8     | Connect frontend to the live API                  | 85 → 90%  | `PASSED`                | 2026-12-05: SG + browser journey as admin and manager               |
| 9     | Full testing, security, backup and restore        | 90 → 95%  | `IN PROGRESS`           | 9.3 and 9.4 passed; 9.1, 9.2, 9.5 blocked                           |
| 10    | Server, staging, production, handover             | 95 → 100% | `LOCKED`                |                                                                     |

---

## Stage 0: Safety and decisions

> **Deferred by the developer on 2026-12-05** so that Stage 1 can start. No task here is done or verified. Until 0.1 to 0.3 pass: no push, pull or merge with `origin`, and no server credentials on this PC. 0.4 to 0.6 are still needed before Gate 1.

- [ ] **0.1** Secure GitHub. From a clean device: revoke all tokens, SSH keys, OAuth apps and sessions; change the password; enable 2FA; remove unknown collaborators, deploy keys, webhooks and workflows; protect `main`.
      _Check:_ the repository security log shows no unknown access afterwards.
      `BLOCKED: needs the repository owner's account actions` (checked 2026-12-05: all 5 remote branches carry the malware, including `clean/external-action-links`).
- [ ] **0.2** Scan this PC for malware, or rebuild it.
      _Check:_ the scan is clean, including startup entries and scheduled tasks.
- [ ] **0.3** Replace the infected `origin/main` with the clean local history. **Never pull or merge it.** Needs explicit developer approval.
      _Check:_ after a fetch 24 hours later, `origin/main` matches local and has no `init` files or `node init` scripts.
- [ ] **0.4** Client sign-off of the frontend, including the 19, 24 and 26 Nov changes.
      _Check:_ written approval saved in `inputs/client_comms/`.
- [ ] **0.5** Confirm budget and scope: agreed price ($6,000 in the proposal, $4,000 in the 16 Nov client message) and open questions Q-BUD-01 to 03.
      _Check:_ answers recorded in `planning/open-questions.md`.
- [ ] **0.6** Confirm: email provider and sender domain (Q-EMAIL-01); default reminder days (from 90/60/30/14/7); hosting and backup location (the developer brief requires UK/EEA); file storage (VPS disk or S3-compatible); job queue (PostgreSQL-based, or Redis); malware scanner.
      _Check:_ every item has a recorded decision.

**Gate 0:** 0.1–0.3 done before any push or server credential. 0.4–0.6 done before Gate 1.

---

## Stage 1 (0 → 10%): Design, no application code

- [x] **1.1** Rewrite `docs/07-database-design.md`, replacing the template content, with the Actovara ERD: Organisation, User, InviteToken, PasswordResetToken, Session, Property, ComplianceType, PropertyRequirement, Certificate, Action, ActionUpdate, ActionAttachment, Evidence, ActionLink, Report, ShareLink, ShareAccess, Notification, NotificationLog, ImportLog, AuditLog.
      _Check:_ every type in `frontend/src/types/domain.ts` maps to a table or column; keys, indexes and RLS rule listed per table.
- [x] **1.2** Rewrite `docs/08-api-contract.md`: remove template endpoints (categories, items, orders) and cover every Actovara call.
      _Check:_ every function in `frontend/src/services/*.service.ts` has an endpoint with request, response, role and errors.
- [x] **1.3** Rewrite `planning/BACKEND_PLAN.md`: request flowchart, module list, endpoint matrix, status `AWAITING APPROVAL`.
      _Check:_ Mermaid diagrams render; no Express, Mongo or template entities remain.
- [x] **1.4** Define access rules for the three roles, platform admin under RLS, public token routes and background jobs.
      _Check:_ a role × endpoint table exists.
- [x] **1.5** Align `docs/BACKEND_SRS.md` with this file (reminder days, certificate import, scanning).
      _Check:_ no contradictions between the two.

**Gate 1:** developer reviews ERD, contract and plan and replies `OK` or `Proceed`. No backend code before this.

> **Passed 2026-12-05.** Developer approved with the proposals. Tasks 0.4 to 0.6 deferred; developer accepted the risk of rework.

---

## Stage 2 (10 → 25%): Database foundation

- [x] **2.1** Set up NestJS and Prisma in `backend/` with config validation, `.env.example`, response envelope, global error handler, request ID, structured logs and `GET /api/health`.
      _Check:_ build passes; health returns 200 with database status.
- [x] **2.2** Write `schema.prisma` and the first migration from the approved ERD.
      _Check:_ `npx prisma validate` passes; `npx prisma migrate reset` rebuilds an empty database cleanly.
- [x] **2.3** Enable RLS on all tenant tables (`app.current_org_id`); the application connects as a user that does not own the tables and cannot bypass RLS.
      _Check:_ tests prove organisation A cannot select, insert, update or delete organisation B's rows; no context set returns no rows.
- [x] **2.4** Audit foundation: append-only `AuditLog` and one shared audit service (actor, role, entity, before/after, IP, time).
      _Check:_ `UPDATE` and `DELETE` on `AuditLog` fail for the application database user.
- [x] **2.5** Seed: platform admin, demo organisation, admin, manager, properties and compliance types matching the frontend catalogue (including HMO Licence). **No Right to Rent** (excluded from the MVP). Selective Licence only if the client asks. No hard-coded penalty amounts.
      _Check:_ `npx prisma db seed` runs twice without duplicates; no seed password is usable in production.
- [ ] **2.6** CI pipeline running the Standard Gate and `npm audit` on every push.
      _Check:_ a green run; a deliberately failing test turns it red.
      `BLOCKED: skipped by the developer (2026-12-05). .github/workflows/ci.yml is written but has never run, on GitHub or locally; needs a push after 0.1-0.3`

**Gate 2:** SG + 2.3 and 2.4 tests.

> **Deferred 2026-12-05, not passed.** The developer accepts that Stage 3 starts without CI.

---

## Stage 3 (25 → 40%): Auth, roles, team, email

- [ ] **3.1** Email service with templates, plain-text versions, delivery log, retries and a test mode.
      _Check:_ a real test email arrives; SPF, DKIM and DMARC pass; failures are logged.
      `BLOCKED: built with a test mode (2026-12-05); needs an email provider and sender domain (Q-EMAIL-01) for the real send and SPF/DKIM/DMARC`
- [x] **3.2** Login, logout, me; Argon2id or bcrypt (cost ≥ 12); HTTP-only Secure cookie sessions.
      _Check:_ tests for success, wrong password, inactive user, suspended organisation, expired session.
- [x] **3.3** Forgot/reset password and accept invite with hashed, single-use, expiring tokens (reset: 60 minutes).
      _Check:_ reused and expired tokens fail; unknown emails get the same response as known ones.
- [x] **3.4** Protection: rate limits on `/api/auth/*`, lockout after repeated failures, CSRF protection, security headers (HSTS, CSP, nosniff, frame deny), strict CORS.
      _Check:_ tests show lockout, rate limit and CSRF rejection; headers present.
- [x] **3.5** Role guards (`platform_admin`, `org_admin`, `manager`) and tenant context taken only from the session.
      _Check:_ role × endpoint tests; a forged `organisationId` in a request is ignored or rejected.
- [x] **3.6** Team and settings: invite, role change, deactivate, seat limit, organisation profile, due-soon window, reminder days, timezone.
      _Check:_ invite over the seat limit fails; deactivated user loses access at once; a manager gets 403.
- [x] **3.7** Audit login, failed login, logout, invite, role and settings changes.
      _Check:_ each produces exactly one audit record.

**Gate 3:** SG + cross-tenant requests return 403/404.

---

## Stage 4 (40 → 55%): Files, properties, catalogue, certificates, RAG

- [x] **4.1** Private file storage: server-side type detection, size limits (certificates 20 MB; photos 5 MB), organisation-scoped paths, checksums, downloads by permission check or link expiring within 15 minutes.
      _Check:_ a renamed executable and an oversize file are rejected; no file is reachable by a public URL.
- [x] **4.2** Malware scanning on every upload.
      _Check:_ the EICAR test file is blocked; unscanned files cannot be downloaded.
- [x] **4.3** Status and RAG engine matching `frontend/src/mocks/engine.ts`, including `affectsRag: false`. Red: overdue or missing requirement, or overdue or urgent open action. Amber: due soon or any open action. Otherwise green.
      _Check:_ unit tests for every status and RAG rule, including date and timezone boundaries.
- [x] **4.4** Properties: create, edit, archive, restore, search, filters, assigned manager, contacts, photo upload/replace/remove.
      _Check:_ integration tests; creating a property creates its requirements.
- [x] **4.5** Document types: global and organisation types, applicability, renewal months or expiry on upload, store only, `affectsRag`, versioned legislation text.
      _Check:_ adding or widening a type attaches it to existing properties; organisation types stay private.
- [x] **4.6** Requirements: applicable / not applicable with mandatory reason, renewal override.
      _Check:_ missing reason is rejected; override changes the calculated expiry.
- [x] **4.7** Certificates: upload, expiry calculation, versions, history, download (PDF, JPG, PNG, HEIC).
      _Check:_ version 2 becomes current and version 1 stays downloadable; all writes and downloads are audited.

**Gate 4:** SG + manual test: create property → upload certificate → correct status and RAG.

> **Passed 2026-12-05.** SG, and the manual walk through the live local API: new property red; certificate expired = red, due in 20 days = amber, due in 300 days = green.

---

## Stage 5 (55 → 70%): Corrective actions and external links

- [x] **5.1** Actions: create, edit, assign, filter, priority, due date (with change reason), timeline.
      _Check:_ integration tests; every change adds a timeline entry and audit record.
- [x] **5.2** Attachments and evidence.
      _Check:_ files follow 4.1 and 4.2; uploads to closed actions return 409.
- [x] **5.3** Lifecycle: `open → in_progress → awaiting_verification → closed`; completion by evidence or written confirmation; `evidenceRequired`; verify, request more, reopen.
      _Check:_ every allowed and forbidden transition tested; a manager cannot verify, close, reopen or waive evidence.
- [ ] **5.4** External links: send by email, hashed token, 1–90 days, withdrawal, access count, bounce status.
      _Check:_ the email arrives; expired or withdrawn links return 410, unknown tokens 404.
      `BLOCKED: built and tested with the test email transport (2026-12-05); "the email arrives" and bounce status (POST /webhooks/email) need an email provider (Q-EMAIL-01)`
- [x] **5.5** External page API: view, comment, upload evidence, confirm completion; rate limited.
      _Check:_ response contains no owners, internal notes or other actions; confirmation moves to awaiting verification, never to closed; audited as `external`.

**Gate 5:** SG + manual test: raise with photo → send link → contact completes → admin verifies and closes.

> **Not passed: 5.4 is blocked.** SG passes, and the live walk (raise with photo, send link, contact completes, manager refused, admin verifies and closes) passed with the email held by the test transport.

---

## Stage 6 (70 → 80%): Know, Act, Prove

- [x] **6.1** Dashboard: readiness gauges, separate overdue / missing / due soon, open and urgent actions, verification queue. No wording that implies legal compliance.
      _Check:_ figures match a hand-calculated seed data set.
- [x] **6.2** Reports: immutable snapshot with unique reference.
      _Check:_ changing data later does not change an existing report.
- [x] **6.3** Server-generated PDF: property, requirements, certificate references, open and closed actions, completion and verification, evidence references, disclaimer, timestamp.
      _Check:_ downloaded PDF reviewed page by page, including a long report.
- [x] **6.4** Landlord share links: expiry, optional password, revocation, access log.
      _Check:_ public response contains only the contract fields; revoked, expired and wrong-password cases tested.
- [x] **6.5** Audit log viewer with filters and before/after differences; includes export, share, download and revoke events.
      _Check:_ manager gets 403; no tenant sees another's records.

**Gate 6:** SG + client demo of dashboard and PDF.

> **Not passed: client demo pending.** SG passes (2026-12-05).

---

## Stage 7 (80 → 85%): Import, reminders, platform admin

- [x] **7.1** Property CSV import: template, column mapping, preview, validation, duplicate detection, valid rows committed, row errors reported.
      _Check:_ tests with good, bad, duplicate and large files.
- [x] **7.2** Certificate CSV import (in the proposal; **needs a frontend addition**), accepting the date formats agreed in Stage 1.
      _Check:_ unmatched property, bad date and duplicate rows are reported, not silently imported.
      `Note: backend done; the certificate import screen and a certificate without a file are frontend change F5 (Stage 8)`
- [x] **7.3** Import history: user, time, rows, errors.
      _Check:_ each import appears once.
- [x] **7.4** Daily reminder job on the days agreed in 0.6, per organisation timezone, with duplicate prevention, delivery log and failure alert.
      _Check:_ running twice sends once; tests with a fixed clock for every threshold.
      `Note: default days 90/60/30/14/7 (Gate 1). Failure alert is an "ALERT:" error log; alert delivery is 10.9`
- [x] **7.5** Overdue action and assignment emails, notification preferences, unsubscribe link.
      _Check:_ an unsubscribed user receives no reminders; invites and password resets still send.
      `Note: the /unsubscribe/:token page is frontend change F8 (Stage 8)`
- [x] **7.6** Platform admin: create, suspend, reactivate organisations, seat limits, global catalogue, support audit view.
      _Check:_ suspended organisation cannot log in; platform admin cannot read customer property data.

**Gate 7:** SG.

> **SG passed 2026-12-05.** All Stage 7 tasks ticked.

---

## Stage 8 (85 → 90%): Live frontend

- [x] **8.1** Set `NEXT_PUBLIC_USE_MOCKS=false` and the API URL; connect auth, cookies and CSRF.
      _Check:_ login, refresh and logout work in the browser.
- [x] **8.2** Connect, one at a time, testing each: team and settings · properties · document types and requirements · certificates · actions and external links · dashboard · reports and shares · imports · notifications and audit · platform admin.
      _Check:_ each screen works on real data with no console or network errors.
      `Note: done 2026-12-05; frontend changes F1 to F10 made; 24 of 24 write journeys passed in headless Chrome (docs/16-test-report.md)`
- [x] **8.3** Remove demo controls and demo data from the production build.
      _Check:_ no role switcher or mock data in the built app.
      `Note: live builds swap the demo fixtures for empty modules (frontend/next.config.mjs); the demo build still works`
- [x] **8.4** All 6 UI states on every screen: success, loading, empty, error, responsive (`<640`, `640–1024`, `>1024`), keyboard focus.
      _Check:_ a per-route checklist, all passed.
      `Note: checked by browser script per route and role; results in docs/16-test-report.md`

**Gate 8:** SG + full journey in the browser as admin and as manager.

> **Passed 2026-12-05.** SG (89 unit, 417 e2e, builds, contracts); full browser journey as admin and as manager.

---

## Stage 9 (90 → 95%): Quality, security, recovery

- [ ] **9.1** End-to-end tests of core journeys; unit and integration tests for all modules.
      _Check:_ 100% of tests pass in CI.
      `BLOCKED: 89 unit and 417 e2e tests pass locally, but CI has not run (2.6, needs the GitHub push). The frontend has no automated tests in the repository`
- [ ] **9.2** Security review: OWASP Top 10, tenant isolation, uploads, tokens, secrets, dependencies.
      _Check:_ no open critical or high findings.
      `BLOCKED: review saved in docs/15-security-review.md. Production npm audit is clean (Next.js upgraded to 15.5.29). Open critical: S-01, the compromised remote repository (Stage 0)`
- [x] **9.3** Accessibility (WCAG 2.2 AA) and performance (agreed load; developer brief suggests 100 concurrent users).
      _Check:_ results saved; failures fixed.
      `Note: axe WCAG A/AA clean on all routes; 100 users for 60 s, 0 errors, p95 97 ms, on the development machine. Not done: manual screen-reader pass; load target not agreed by the client; repeat on staging`
- [x] **9.4** `npm run validate` and `npm run audit-assets`.
      _Check:_ both exit 0.
      `Note: the validator still listed the starter template files (Express, items, orders); its file list now names this project's files (scripts/validate-project.ps1 and .sh)`
- [ ] **9.5** Encrypted off-server backups of database and files, with retention (developer brief: daily, 30 days, point-in-time recovery) and a restore runbook.
      _Check:_ a restore into an empty environment succeeds; time taken is recorded.
      `BLOCKED: backend/ops/backup.sh, restore.sh and RESTORE.md written; local restore into an empty PostgreSQL passed (backup 1.8 s, restore 2.4 s). Off-server copy and point-in-time recovery need the server`

**Gate 9:** SG + test report, security results and restore evidence saved.

> **Not passed:** 9.1, 9.2 and 9.5 are blocked. SG, test report, security results and local restore evidence are saved.

---

## Stage 10 (95 → 100%): Deployment and handover

### Server

- [ ] **10.1** Harden the VPS: updates, non-root `deploy` user, SSH keys only, root and password login off, firewall (22, 80, 443), fail2ban, automatic security updates.
      _Check:_ root and password SSH are refused; only those ports are open from outside. Keep a second session or provider console open while changing SSH.
- [ ] **10.2** Install Node.js 22 LTS, PostgreSQL 15+, Nginx, the malware scanner, and Redis only if chosen in 0.6.
      _Check:_ all services restart after a reboot; database is not reachable from the internet.
- [ ] **10.3** DNS records and Let's Encrypt certificates.
      _Check:_ all domains serve valid HTTPS; `certbot renew --dry-run` passes.

### Staging

- [ ] **10.4** Staging with its own database, files, secrets and test email, synthetic data only, not indexed.
      _Check:_ health returns 200 on staging.
- [ ] **10.5** Deploy script: pull a tagged commit → install → build → `npx prisma migrate deploy` → restart → health check, with rollback.
      _Check:_ a deploy and a rollback both succeed on staging.
- [ ] **10.6** Client acceptance testing.
      _Check:_ written client approval; all blocking issues fixed.

### Pre-launch

- [ ] **10.7** GDPR: ICO registration, privacy policy and terms, retention policy (developer brief: audit logs 7 years), data subject requests, subprocessors, data location, maintenance arrangement.
      _Check:_ client confirms each in writing.

### Production

- [ ] **10.8** Deploy production with separate database and secrets, no demo seed, first platform admin created securely. Needs explicit approval.
      _Check:_ health, login, upload, email and PDF smoke tests pass.
- [ ] **10.9** Monitoring: errors, uptime, disk space, certificate expiry, reminder job, backups.
      _Check:_ a test failure produces an alert.
- [ ] **10.10** Production backup and restore check.
      _Check:_ first production backup restores successfully elsewhere.
- [ ] **10.11** Handover: source code, ERD, API docs, test report, deployment and recovery guides, admin guide, credentials by a secure channel, support terms.
      _Check:_ client confirms receipt.

**Gate 10 (100%):** all boxes ticked, production healthy, written client sign-off.
