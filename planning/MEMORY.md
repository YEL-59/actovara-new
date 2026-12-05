# 🧠 Project Memory Bank & Continuous Session State

> **Purpose**: This file is the permanent memory of the project. Whenever a prompt is executed, the AI automatically logs the prompt summary, modified files, and verified system state here. When starting a fresh session or resuming the next day, the AI reads this file first to instantly restore 100% context with minimal token usage and zero workflow mismatch.

---

## 1. 📌 Active System State Snapshot (বর্তমান প্রজেক্টের লাইভ স্টেট)
*This section is automatically updated at the end of every prompt/task.*

- **Project Name**: Actovara — Know. Act. Prove. (Compliance & Action Management Platform)
- **Last Active Session**: 2026-11-24 (client revision TASK-MOD-001)
- **Overall Progress**: `17% (1/6 Tasks Completed — TASK-004 Frontend Aligned & Verified; TASK-001 Ready for PostgreSQL ERD/API Gate)`
- **Language Preference**: `EN` *(Configurable via `npm run settings` or `settings.json`: `en` or `bn`)*
- **Current Execution Strategy**: `FRONTEND_FIRST` *(Supports `FIGMA_TO_FULLSTACK`, `BOTH_FULLSTACK`, `BACKEND_FIRST`)*
- **Active Backend Stack**: `NESTJS_PRISMA_POSTGRES` *(Implemented runtime: `EXPRESS_MONGOOSE`; Plan/Blueprint templates: `EXPRESS_PRISMA_POSTGRES`, `NESTJS_PRISMA_POSTGRES`, `FASTAPI_PYTHON`, `CUSTOM_ANY`)*
- **Next Project Task**: `Awaiting Client Frontend Sign-Off → then TASK-001 (PostgreSQL ERD & API Contract Gate)`
- **Overall System Health**: `FRONTEND_READY_FOR_CLIENT_SIGNOFF` (`tsc --noEmit` & `next build` pass; backend paused until client confirms)
- **Recently Touched Files**:
  - `frontend/src/types/domain.ts`, `frontend/src/mocks/engine.ts`, `frontend/src/components/dashboard/PropertyOverviewCard.tsx`, `frontend/src/components/dashboard/PropertyOverviewList.tsx`, `frontend/src/components/dashboard/KpiRow.tsx`, `planning/task.md`, `PROJECT_STATUS.md`, `planning/MEMORY.md`

---

## 2. ⚡ Cumulative Rolling Summary (টোকেন সাশ্রয়ী সামগ্রিক সারসংক্ষেপ)
*A high-density snapshot (<150 words) enabling any new AI session to grasp the entire project trajectory instantly.*

- **Status**: Workspace initialized to a clean starting state via `scripts/new-project.js`.
- **Next Action**: Drop client materials (PDF briefs, Telegram chat exports, Figma links, UI screenshots) into `inputs/`, run `npm run inputs`, and execute `TASK-001` to generate `PRD_AND_PLAN.md`, `planning/BACKEND_PLAN.md`, `docs/07-database-design.md`, and `docs/08-api-contract.md`.

---

## 3. 📜 Chronological Prompt & Task Execution Log (প্রম্পট ও কাজের ইতিহাস)
*Every user prompt, feature change, bug fix, and task completion is recorded here chronologically.*

| # | Time | User Prompt / Goal | Actions Taken & Files Modified | Verification / Build | Next Ready Step |
|---|---|---|---|---|---|
| 01 | 2026-11-17 18:03 | Initialize clean project state (`npm run new-project`) | Reset `PROJECT_STATUS.md`, `planning/MEMORY.md`, `planning/task.md`, `planning/updateplanning.md`, `planning/open-questions.md`, and `planning/tasks/TASK-001..006.md`. | Verified Clean (0% state) | Execute `TASK-001` |

---

## 4. 🌅 Next-Day / Fresh Session Resume Protocol (পরবর্তী দিন বা নতুন চ্যাটে শুরু করার নিয়ম)

### In English:
```text
Read PROJECT_STATUS.md and planning/MEMORY.md (Checkpoint: 2026-11-17 18:03) to restore session state and execute the next task [TASK-001].
```

### বাংলায়:
```text
PROJECT_STATUS.md এবং planning/MEMORY.md (চেকপয়েন্ট: 2026-11-17 18:03) দেখে সেশন স্টেট রিস্টোর করো এবং পরবর্তী টাস্কটি [TASK-001] এক্সিকিউট করো।
```

---

## Migration Note (2026-11-17)
- Project migrated from Avengers Protocol v1.0 to EasyTemplate v2.0 (see `planning/decisions.md` ADR-004).
- **Existing work**: `frontend/` already holds the Actovara Next.js app (auth, dashboard, properties, certificates, actions, reports, settings, admin, share) on mock data in `frontend/src/mocks/`. Do not regenerate it from scratch.
- **Backend**: `backend/` is a NestJS + Prisma stub. Scaffold per ADR-003 after the Backend Pre-Execution Gate.
- **Client inputs**: `inputs/client_docs/` (PDF, DOCX briefs, Telegram chat, Jannatul reply 16-11).
- Pre-migration backup: `C:\Users\Tofayel\Desktop\actovara-new_BACKUP_before_easytemplate_v2`.

## Fix (2026-11-18): Sidebar detached when a modal/drawer opens
- Cause: `useFocusTrap` set `body { overflow: hidden }`; with `html { overflow-x: clip }` the body became its own scroll container, so the sticky sidebar jumped to its unscrolled position (looked cut off on scrolled pages, e.g. /actions/act_011 "Upload evidence").
- Fix: scroll lock moved to `<html>` with scrollbar-width padding compensation in `frontend/src/lib/hooks/useFocusTrap.ts`.

## Client revision (2026-11-19): Sardip — closing corrective actions (MVP) + Phase 2 inspections question
- Source: `inputs/modifications/telegram_chats/telegram_chat.txt`.
- Finding: the verify/close/reopen flow already existed (`actions.service.ts` verify/reopen and the detail page), but only on the action record and only for Org Admin (`action.verify`). The Actions tab had no lifecycle controls.
- Built:
  - `frontend/src/components/actions/ActionQuickActions.tsx` (new): a ⋯ menu per row/card with Verify & close, Request more evidence, Request verification, Add progress note, Upload evidence, Reopen and Open record, depending on status and permission. It reuses the existing modals.
  - `ActionTable.tsx` / `ActionBoard.tsx`: menu, `onChanged` reload, and `VerifiedMeta` ("Verified by X · date").
  - `actions/page.tsx`: Org Admin banner "N awaiting your verification → Review now".
  - `actions/[id]/page.tsx`: verifier name from `verifiedByName`; button renamed "Review evidence & close"; demo link to switch to Org Admin.
  - `VerifyActionModal`: new `initialDecision` prop. `ActionView.verifiedByName` added (types + service mapper). `docs/08-api-contract.md` §2.6 documents the action lifecycle endpoints.
- Phase 2 inspections: reply only, logged as Q-P2-01. Budget confirmation is Q-BUD-01 (Jannatul to confirm).
- Reply draft: `inputs/client_comms/reply_2026-11-19_sardip.md`.

## Client revision (2026-11-24): Sardip — close actions by confirmation + custom document types
- Source: `inputs/modifications/telegram_chats/telegram_chat.txt`. Spec: `planning/tasks/TASK-MOD-001.md`. Contract: `docs/08-api-contract.md` §2.6 (updated), §2.7 (new).
- **Actions:** `Action.evidenceRequired` + `Action.completion { method: evidence|confirmation, note, completedBy, completedAt }`. "Submit for verification" (renamed from "Request verification") offers *With evidence* / *By confirmation*. A completion note is required for both. Org Admin verification is unchanged, but evidence is only required to accept when the completion was with evidence. Only an Org Admin can change `evidenceRequired`; request-more can set it.
- **Document types:** `ComplianceType.affectsRag` (default true) excludes a type from RAG, counts, nextDue, gauges, dashboard urgent/overdue and report counts. Expiry mode is derived in `frontend/src/lib/documents.ts` (renewal / on_upload = `storeOnly:false` + months `null` / none). Creating or widening a type now attaches it to existing properties (previous gap). Category is free text. The Settings tab is renamed "Document Types" (route unchanged).
- **Seed:** `MOCK_DB_VERSION` 6 (resets browser demo data). Org types INS (insurance, expiry on upload, not in RAG; expired at Elm House, which stays green) and TDP (store only, not in RAG). ACT-0031 is closed by confirmation, ACT-0032 is awaiting verification by confirmation. Urgent seeded actions require evidence.
- Touched: `types/domain.ts`, `lib/documents.ts` (new), `mocks/{engine,seed,helpers}.ts`, `services/{actions,certificates,dashboard,imports,reports}.service.ts`, `components/actions/{ActionLifecycleModals,ActionQuickActions,ActionFormModal,ActionTable}.tsx`, `app/(app)/actions/[id]/page.tsx`, `components/settings/{ComplianceTypeModal,SettingsNav}.tsx`, `app/(app)/settings/{compliance-types/page,layout}.tsx`, `components/property-detail/RegisterTab.tsx`, `components/certificates/CertificateUploadModal.tsx`, `components/reports/ReportSheet.tsx`.
- Budget: Q-BUD-02 (Jannatul to confirm). Reply draft: `inputs/client_comms/reply_2026-11-24_sardip.md`.
- Verification: `tsc --noEmit` 0 errors; `npm run build --prefix frontend` passed (20/20 pages). Backend gate not run (no node_modules, backend on hold, untouched).

## SECURITY (2026-11-24): origin/main compromised — push halted
- `git fetch` showed origin/main force-updated to `3f1409f`. It forges the 19 Nov commit (same author, message and date) but adds obfuscated JS after a long run of tabs in `frontend/postcss.config.js`, new `init`/`frontend/init`/`backend/init` files, and `node init &&` in the dev/build scripts.
- The initial commit `e7e4060` already contained `.vscode/tasks.json` (hidden, `runOn: folderOpen`, running `node .vscode/ini`, an obfuscated payload) and `.vscode/settings.json` with `task.allowAutomaticTasks: true`. The local working tree had already been cleaned (19 Nov 14:31) but the cleanup was not committed.
- The local working tree was scanned and is clean: no `init` files, no `node init`, no obfuscated code outside node_modules, no git hooks.
- Resolved on the remote: committed the cleanup (`c5c13d5`) and the revision (`48fb0d4`), scanned the tree (clean), then force-pushed with a lease pinned to `3f1409f`. origin/main is now `48fb0d4`. Still open: rotate GitHub credentials, scan the machine, protect the branch, and optionally purge `.vscode/ini` from the 17 Nov history.

## Client revision (2026-11-26): Sardip — external action links + attachments when raising (TASK-MOD-002)
- Sardip is happy with the frontend and ready for backend subject to this point. He is travelling Thu/Fri.
- Built: attachments on actions (new action form + action record), and "Send to external contact", which emails a secure link (`/action-link/[token]`) where a contact without an account can view, comment, upload evidence and confirm completion. This returns the action to awaiting_verification for Org Admin verify/close, with history on the timeline and audit log (`actorRole: 'external'`). Links expire and can be withdrawn. Contract §2.8. Seed v7 (demo link on ACT-0012).
- Phase 2 suggestions in the reply: contact directory, reminders to externals, SMS/WhatsApp, multi-action email, contractor portal. Budget: Q-BUD-03. Draft: `inputs/client_comms/reply_2026-11-26_sardip.md`.
- Verification: `tsc --noEmit` 0 errors. `next build` was not run, to avoid clobbering the user's running dev server.

## SECURITY (2026-11-26): origin/main re-infected
- Fetch showed origin/main force-updated to `affb099`, a forged copy of `48fb0d4` (committer timezone UTC, like `3f1409f`) with the same payload: `init` files, `node init` scripts and an obfuscated `postcss.config.js`. The lockfile differs by line endings only. The local tree scanned clean.
- The new work is committed as `baab9ce` (scanned clean), pushed to branch `clean/external-action-links`, then force-pushed over `affb099` to main on the user's OK (26 Nov). The user changed their password; the remaining steps are token/key revocation and branch protection.

## Review (2026-12-05): BACKEND_MASTER_ROADMAP.md check
- Verdict: stage order is usable, but fix before approval: Right to Rent seed (excluded from MVP), reminder thresholds (proposal: 90/60/30/14/7), missing proposal items (certificate CSV import, malware scanning, CI/CD, monitoring, login/export/download audit), email and audit log scheduled too late. docs/07, BACKEND_PLAN.md and schema.prisma are still template content.
- SECURITY: last-fetched origin/main (`47edad9`, fetched 30 Nov) is infected again (`init` files, `node init` scripts, obfuscated postcss.config.js). Local tree has no `init` files or `node init` scripts. Do not pull or merge.
- Files touched: this log only. No build run.

## Roadmap rewrite (2026-12-05)
- `planning/BACKEND_MASTER_ROADMAP.md` rewritten as the single execution file: Stages 0–10, a check per task, stage gates, review fixes applied. No task executed yet; next is 0.1.
- Touched: that file, this log, PROJECT_STATUS.md. No build run. `docs/BACKEND_SRS.md` not yet aligned (task 1.5).

## Task 0.1 (2026-12-05): BLOCKED, not ticked
- Read-only check of the remote. All 5 branches carry the payload (`init` files, `node init` scripts, 33,990-character line in postcss.config.js): main `47edad9`, clean/external-action-links `7cac29b` (tampered), and 3 dependabot branches built on `47edad9`.
- Local main `baab9ce` is the clean history. Nothing pushed, merged or checked out; temporary inspection refs removed.
- Account settings and security log not checked (`gh` not authenticated). Needs the owner.
- Touched: planning/BACKEND_MASTER_ROADMAP.md, this log. No build run.

## Task 1.1 (2026-12-05): DONE
- Stage 0 deferred by the developer (not verified). No push/pull/merge with origin until 0.1-0.3 pass.
- Rewrote docs/07-database-design.md: Mermaid ERD, 24 tables with keys, indexes and RLS rules, type coverage.
- Check: script confirmed all 38 interfaces in domain.ts are mapped, stored fields have a column or mapping note, every diagram entity has a table. Mermaid rendering not tested.
- Touched: docs/07-database-design.md, planning/BACKEND_MASTER_ROADMAP.md, planning/open-questions.md (Q-015), PROJECT_STATUS.md, this log. No build run (docs only). Next: 1.2.

## Build check (2026-12-05)
- Frontend: `tsc --noEmit` 0 errors; `next build` passed (20/20 static pages). `validate-contracts` passed (format check only).
- Backend: not buildable yet (no source, tsconfig, nest-cli.json or node_modules); created in task 2.1. No frontend ESLint config.
- Local malware indicator scan before running: nothing found. Touched: this log only.

## Task 1.2 (2026-12-05): DONE
- Rewrote docs/08-api-contract.md for Actovara (template endpoints removed): endpoints with role, request, response and errors; frontend changes F1-F9; Gate 1 decisions in section 13.
- docs/07-database-design.md: added Property.coverPreset, made Certificate.fileId optional (CSV imports have no file). Added Q-022 to open-questions.
- Check: script matched all 70 service functions (demo.service excluded, mock-only) to a method and path, 0 problems; `npm run validate-contracts` exit 0. No build run (docs only). Next: 1.3.

## Task 1.3 (2026-12-05): written, NOT ticked
- Rewrote planning/BACKEND_PLAN.md: 2 flowcharts, module list, 78-row endpoint matrix generated from docs/08, status AWAITING APPROVAL.
- Check: matrix rows match the contract (78/78); no Express, Mongo or template entities found. Mermaid render check NOT run: the command (download Mermaid to scratchpad, render in headless Chrome) was denied by the auto mode classifier. No build run (docs only).

## Task 1.3 (2026-12-05): DONE
- Developer confirmed all 3 Mermaid diagrams render. Ticked.

## Task 1.4 (2026-12-05): DONE
- New docs/14-access-rules.md: actors and RLS context, table access, SECURITY DEFINER lookups, role x endpoint matrix, token routes, background jobs, required tests.
- Gap fixed: added LoginThrottle table to docs/07 (replaces User.failedLoginCount/lockedUntil); references updated in docs/08 and BACKEND_PLAN.
- Check: matrix has all 77 unique routes (78 contract rows), 38 routes match frontend permissions.ts, 25 ERD tables covered, 0 problems; validate-contracts exit 0. docs/07 diagram changed (LoginThrottle added), re-render not verified. Next: 1.5, then Gate 1.

## Task 1.5 (2026-12-05): DONE, stopped at Gate 1
- Rewrote docs/BACKEND_SRS.md as v2.1 aligned with the roadmap and design docs (sessions not JWT, reminder days, certificate import, malware scanning, tables, paths, open items). Previous v2.0 was untracked; copy kept only in the session scratchpad.
- Check: term and table script 0 problems plus manual review. No build run (docs only). Gate 1 not passed; nothing committed. Roadmap: 0.4-0.6 are required before Gate 1 and are still open.

## Gate 1 (2026-12-05): PASSED
- Developer approved with proposals; deferred 0.4-0.6 and accepted the risk of rework. Decisions applied to docs/07, 08, 14, BACKEND_PLAN, BACKEND_SRS (v2.2), open-questions; added POST /team/:userId/resend-invite (F10).
- No psql, PostgreSQL folder or service found on this PC. Committed locally on a branch, not pushed. Next: 2.1 after Proceed.

## Task 2.1 (2026-12-05): built, NOT ticked
- backend/: NestJS 11, Prisma 7.10 (pg adapter), TypeScript 5.9; config validation, .env.example, envelope, error filter, validation pipe, request ID, pino logs with token masking, GET /api/health. Template schema and token-login packages removed. Packages installed with --ignore-scripts.
- Check: build and lint exit 0; 10 unit and 4 e2e tests pass; built server returns 503 with the database unreachable and masks a share token in logs. Real 200 not tested: PostgreSQL installer still open.
- npm audit: 3 high in the production tree (prisma -> @prisma/config -> effect; forced fix would downgrade Prisma, not applied), 22 total with dev. Revisit before 2.6.

## Task 2.1 (2026-12-05): DONE
- PostgreSQL 17.12 installed at C:\Program Files\PostgreSQL (service postgresql-x64-17), listening on localhost only; database actovara_dev; backend/.env created (git-ignored).
- Check: build, lint, 10 unit and 4 e2e tests passed; built server GET /api/health returned 200 with database up. Not committed (waits for Gate 2). Next: 2.2.

## Task 2.2 (2026-12-05): DONE
- backend/prisma/schema.prisma (25 models, 22 enums) and migration 20261205073340_init, with hand-written partial/expression indexes, CHECK constraints and 7 integrity triggers. RLS (2.3) and append-only protection (2.4) not yet added. docs/07: ShareLink UQ (orgId, id). .gitattributes keeps migration SQL as LF.
- Check: prisma validate passed; prisma migrate reset --force (developer gave explicit consent) rebuilt actovara_dev cleanly: 25 tables, 0 rows, no drift; 12 of 12 rule tests rejected bad data; build, lint, 10 unit and 4 e2e tests passed.
- npm cache cleared at developer request (C: 3.47 -> 8.42 GB). Prisma blocks reset by an AI agent without fresh explicit consent. Next: 2.3.

## Task 2.3 (2026-12-05): DONE
- Roles actovara_owner (tables, migrations; MIGRATION_DATABASE_URL) and actovara_app (DATABASE_URL, no BYPASSRLS, owns nothing) via backend/prisma/roles.sql; generated passwords only in backend/.env. Migration 20261205090000_row_level_security: RLS forced on 25 tables, 67 policies, minimal grants. Helper src/database/db-context.ts (runInContext). Added dev deps pg, @types/pg.
- Check: 174 e2e tests passed (isolation per table, no-context, platform limits), same on a fresh temporary database (created, tested, dropped); build, lint, 10 unit tests, health 200 as actovara_app, no drift. Next: 2.4.

## Task 2.4 (2026-12-05): DONE
- Migration 20261205100000_audit_append_only: statement triggers reject UPDATE/DELETE/TRUNCATE on audit_logs, action_updates, reports, share_accesses, legislation_refs (also for the owner); database sets audit created_at. New modules/audit (AuditService.record in the same transaction, secret redaction, request info); trust proxy limited to loopback.
- Check: UPDATE/DELETE on audit_logs fail for actovara_app; 12 unit and 209 e2e tests passed (also on a fresh temporary database), build, lint, no drift, health 200. Note for 10.7: any retention purge needs the owner to disable the trigger deliberately. Next: 2.5.

## Task 2.5 (2026-12-05): DONE
- src/database/seed/* (12 global document types always; demo org, 4 users, org types INS/TDP, 8 properties, 83 requirements only with NODE_ENV=development|test and a local database), src/common/password.ts (Argon2id, @node-rs/argon2). npm run db:seed. Demo password only from SEED_DEMO_PASSWORD (generated into backend/.env). Certificates and actions are not seeded.
- Check: npx prisma db seed twice, second run changed nothing; production-mode seed on a temporary database created 12 types and 0 users; weak password refused; build, lint, 27 unit and 209 e2e tests passed. Next: 2.6 (needs a GitHub push; blocked by Stage 0).

## Task 2.6 (2026-12-05): SKIPPED, not ticked; Gate 2 deferred
- .github/workflows/ci.yml replaces the old template workflow (Standard Gate with Postgres 17, actions pinned to commits, npm audit: backend blocks on critical, frontend report-only). Never run: the local simulation was stopped and cleaned up when the developer skipped 2.6. Frontend build and validate-contracts from the Standard Gate not run on the Stage 2 commit.
- Open: frontend Next.js 14.2.23 has critical npm advisories (needs a major upgrade, developer decision) before 9.2/launch. Stage 2 committed locally on stage-2-database (a19d233 plus records commit), not pushed. Next: 3.1 after Proceed; its check needs an email provider (Q-EMAIL-01).

## Task 3.1 (2026-12-05): built in test mode, BLOCKED, not ticked
- modules/email: 6 templates (text + HTML), EmailService.queue/deliver with NotificationLog, 3 attempts, permanent errors not retried; test transport outside production, production fails as unconfigured. APP_URL env. Retries are in-process (durable worker with 7.4).
- Check not met: no provider or domain (Q-EMAIL-01), so no real email, SPF/DKIM/DMARC.
## Task 3.2 (2026-12-05): DONE
- modules/auth: login/logout/me, Argon2id, HttpOnly Secure SameSite=Lax cookie, hashed session token, 12h idle or 30 day remember, global SessionGuard (deny by default, @Public). Migration 20261205120000_auth_sessions: sessions.remember, auth_user_by_email and session_by_hash, owner read policies.
- Not yet: lockout, rate limits, CSRF, CORS/headers (3.4); role guards (3.5); auth audit records (3.7).
- Check: success, wrong password, inactive user, suspended organisation, expired session covered; 38 unit and 237 e2e tests passed; build, lint, no drift; live login/me/logout with the seeded Org Admin. Uncommitted. Next: 3.3.

## Task 3.3 (2026-12-05): DONE (email in test mode)
- Forgot/reset password, check token, accept invite; hashed single-use tokens (reset 60 min, invite 7 days), new request cancels earlier ones, reset signs out all sessions. AccountService.invite() ready for 3.6/7.6. common/background.ts answers forgot-password before lookup. Migration 20261205130000_auth_tokens (invite_by_hash, reset_by_hash).
- Check: reused and expired tokens fail; unknown and known emails get identical responses; 38 unit and 253 e2e tests passed; build, lint, no drift; live server confirmed. Uncommitted. Next: 3.4.
- Developer asked (2026-12-05) about doing 3.1 locally: offered SMTP transport, local test mail server in tests, dev preview folder; 3.1 stays blocked until a real provider and domain (SPF/DKIM/DMARC).

## Task 3.4 (2026-12-05): DONE
- Lockout (10 failures, 15 min, any email; migration 20261205140000_login_throttle), rate limits on /api/auth (10/min sensitive, 120 other, in memory, single process), CSRF token + Origin check (GET /auth/csrf), security headers, CORS limited to APP_URL.
- Check: lockout, rate limit and CSRF rejection tests pass, headers present; 38 unit and 282 e2e tests; build, lint, no drift; confirmed on a live server. Uncommitted. Next: 3.5.
- Clients without a browser must send an Origin header on public writes. Frontend still uses mocks (connect in Stage 8).

## Task 3.5 (2026-12-05): DONE
- modules/auth/roles.ts (@Roles, role sets, @Tenant from the session only) and RolesGuard; a non-public route without roles is refused.
- Check: role x endpoint tests (probe routes), every real route matched against docs/14 section 5, forged organisation ids ignored or rejected; 38 unit and 321 e2e tests; build, lint, no drift. Uncommitted. Next: 3.6.

## Task 3.6 (2026-12-05): DONE
- modules/team (list, assignees, invite, resend, role/status change; seat limit under an org row lock; last-admin rule; deactivation revokes sessions and links) and modules/organisations (profile, timezone, due-soon days, reminder days and recipients). Contract note: reactivating a never-joined user returns to invited with a new link.
- Check: invite over seat limit fails, deactivated user loses access at once, manager gets 403; 38 unit and 359 e2e tests; build, lint, no drift, validate-contracts. 3.5 and 3.6 uncommitted. Next: 3.7. Notification preferences and log remain for 7.5.
