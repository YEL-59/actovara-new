# Acceptance evidence: Actovara backend

**Audience:** client (non-technical).
**Prepared:** 2026-12-19. **Test results quoted:** from the local test run recorded on 2026-12-05 in `docs/16-test-report.md`. The tests were not re-run for this document.

## How to read this document

Each item has one of three statuses:

- **Done:** the behaviour is covered by automated tests or a recorded check, and the evidence file is named.
- **Partly:** some of the work is done and verified, but a part the agreed scope requires is still missing.
- **Not yet:** not done, or blocked by something outside the development work.

"Evidence" names the file in this repository where the check can be read. Tests that run on a developer's machine are not the same as tests that run on a shared build server. The build server (CI) has not run yet, so every result below is a local result.

## Summary

| # | Area | Status | Main gap |
|---|------|--------|----------|
| 1 | Multi-tenant data isolation | Partly | Passed locally. The build server has not run it, and the formal gate (Gate 2) was deferred. |
| 2 | Certificate version history | Done | None for the agreed behaviour. |
| 3 | RAG (red, amber, green) calculations | Done | None for the agreed rules. |
| 4 | Audit logging | Done | None for the agreed events. |
| 5 | Backup and recovery | Partly | Local restore passed. No off-server copy and no point-in-time recovery yet. |
| 6 | Remaining backend items | Not yet | See section 6. |

## 1. Multi-tenant data isolation

**Status: Partly**

What is verified:

- The application connects to the database as a user that cannot bypass row-level security and owns no tables. Row-level security is forced on every tenant table. (`backend/test/rls.e2e-spec.ts`, `backend/prisma/roles.sql`)
- For each tenant table, organisation A cannot read, insert, update, hand over or delete organisation B's rows, and a request with no organisation context sees and changes nothing. (`backend/test/rls.e2e-spec.ts`)
- Over HTTP, requests from another organisation to properties, requirements, certificates, reports, share links, actions, external links, imports and team members return 404. A platform administrator gets no tenant data, even if a request names an organisation. A manager gets 403 on admin-only routes. A forged organisation in a request or sign-in is rejected. (`backend/test/actions.e2e-spec.ts`, `backend/test/certificates.e2e-spec.ts`, `backend/test/prove.e2e-spec.ts`, `backend/test/imports.e2e-spec.ts`, `backend/test/team.e2e-spec.ts`, `backend/test/roles.e2e-spec.ts`)
- Recorded result on 2026-12-05: 417 of 417 end-to-end tests passed locally. (`docs/16-test-report.md`)

Why it is only Partly:

- The build server has never run these tests. The CI pipeline file exists (`.github/workflows/ci.yml`) but has not run. Task 2.6 is blocked until the code is pushed to the repository host.
- Gate 2 (database, row-level security and audit foundation) was deferred by the developer on 2026-12-05 and has not been formally passed.

## 2. Certificate version history

**Status: Done**

- Uploading a second certificate makes it the current version, and the first version stays in the history and can still be downloaded. (`backend/test/certificates.e2e-spec.ts`, roadmap item 4.7)
- Expiry is calculated from the renewal cycle, or from the entered date or override. (`backend/src/modules/certificates/expiry.spec.ts`)
- Each upload and each download creates an audit record. (`backend/test/certificates.e2e-spec.ts`)
- Accepted file types include PDF, JPG, PNG and HEIC. (`backend/test/certificates.e2e-spec.ts`, `backend/src/modules/files/file-type.ts`)

Source of the status: roadmap item 4.7 is ticked, and its check is covered by the test named above. Results are local (see the note at the top).

## 3. RAG (red, amber, green) calculations

**Status: Done**

- Unit tests cover every status and every RAG rule: red for an overdue or missing requirement or an overdue or urgent open action; amber for a requirement due soon or any open action; green otherwise. (`backend/src/modules/status/status.spec.ts`, rules in `backend/src/modules/status/status.engine.ts`)
- Requirements marked as not affecting RAG are left out of the RAG, counts and next-due date. (`backend/src/modules/status/status.spec.ts`)
- Timezone and date boundaries are tested: UK summer time (midnight London time, not UTC), a US Eastern evening, and UK clock changes in spring and autumn. (`backend/src/modules/status/status.spec.ts`, `backend/src/common/local-time.spec.ts`)
- Roadmap item 4.3 is ticked. Gate 4 (manual walk: new property red, expired certificate red, certificate due in 20 days amber, due in 300 days green) passed on 2026-12-05. (`planning/BACKEND_MASTER_ROADMAP.md`)

Not checked for this document: that the backend rules match the frontend's own rule file line by line. The roadmap says they match, but this document did not re-check it.

## 4. Audit logging

**Status: Done**

- The audit log is append-only for the application: updates and deletes are refused with a permission error. (`backend/test/audit.e2e-spec.ts`, task 2.4)
- Each audit record holds the actor, role, entity, before and after values (with secrets redacted), network address, request ID and database time. A back-dated time is ignored. (`backend/test/audit.e2e-spec.ts`, `backend/src/modules/audit/audit.spec.ts`)
- Sign-in and sign-out, failed sign-ins (including lockout and suspended organisations), invitations, password resets, role changes and settings changes each create exactly one record, and refused requests create none. (`backend/test/audit-events.e2e-spec.ts`, task 3.7)
- The audit viewer shows export, share, download, revoke, create and update events with filters and before/after differences. An organisation administrator sees only their own organisation's records. A manager gets 403. (`backend/test/prove.e2e-spec.ts`, task 6.5)

## 5. Backup and recovery

**Status: Partly**

Done and verified locally:

- Backup scripts exist: an encrypted database dump, an encrypted files archive, checksums, and a 30-day local retention rule. (`backend/ops/backup.sh`, `backend/ops/restore.sh`)
- Restore runbook exists. (`backend/ops/RESTORE.md`)
- Local drill on 2026-12-05 into two new, empty PostgreSQL instances: backup took 1.8 seconds, restore took 2.4 seconds, row counts matched in 26 tables, files were identical, sign-in and file download worked on the restored copy, and a second restore into a non-empty database was refused. (`backend/ops/RESTORE.md`, drill record)

Not done yet:

- **Off-server copy:** the backup script can call a copy command, but no off-server storage has been set up and the drill was not run from an off-server copy. This needs the production server.
- **Point-in-time recovery:** not set up. Recovery is only possible to the moment of each daily backup until continuous archiving (for example pgBackRest) is configured on the server.
- **Realistic-size restore:** the drill used a very small data set. It must be repeated on staging with realistic volume (task 10.10).
- Task 9.5 is recorded as blocked in `planning/BACKEND_MASTER_ROADMAP.md` for these reasons.

## 6. Remaining backend items

These are the items that are not yet done. All are blocked, or locked behind a blocked item, in `planning/BACKEND_MASTER_ROADMAP.md`.

| Item | Status | What is missing | Blocked by |
|------|--------|-----------------|------------|
| 2.6 CI pipeline (standard checks and dependency audit on every push) | Not yet | The pipeline has never run. | Code has not been pushed to the repository host. |
| 3.1 Email service (real delivery, SPF, DKIM and DMARC) | Not yet | Only the test transport is tested. A real test email has not been sent, and the sender domain is not set up. | Email provider and sender domain not yet chosen. |
| 5.4 External links by email (delivery and bounce status) | Not yet | Built and tested with the test transport only. Real delivery and bounce tracking are not verified. | Same as 3.1. |
| Gate 6 (dashboard and PDF client demo) | Not yet | The client demo has not taken place. Automated checks passed on 2026-12-05. | Client demo date. |
| 9.1 End-to-end and full automated tests in CI | Not yet | 89 unit and 417 end-to-end tests pass locally. The frontend has no automated tests in the repository, and CI has not run. | Same as 2.6. |
| 9.2 Security review | Not yet | The review is saved (`docs/15-security-review.md`) and the production dependencies are clean, but the review is not closed. One open item sits outside the application code and is being handled separately. | Outside the code. |
| 9.5 Off-server backups and point-in-time recovery | Partly | See section 5. | Needs the production server and off-server storage. |
| Stage 10 Server, staging, production and handover | Not yet (locked) | Server hardening, staging, DNS and HTTPS, deploy and rollback scripts, GDPR documents, production deployment, monitoring, production restore check and handover. | Needs the server, the email provider, the GDPR confirmations and the client's written approval. |

Items 2.6, 3.1, 5.4, 9.1, 9.2 and 9.5 need an external decision or account. Items 3.1, 5.4 and 9.5 also need the server to be set up.

## Evidence files

- `planning/BACKEND_MASTER_ROADMAP.md`: task status, gates and blockers
- `docs/16-test-report.md`: local test results (2026-12-05)
- `docs/15-security-review.md`: security review status
- `backend/ops/RESTORE.md`, `backend/ops/backup.sh`, `backend/ops/restore.sh`: backup and recovery
- `backend/test/*.e2e-spec.ts` and `backend/src/**/*.spec.ts`: automated tests named in each section
- `backend/prisma/roles.sql`: database roles
- `.github/workflows/ci.yml`: CI pipeline, not yet run
