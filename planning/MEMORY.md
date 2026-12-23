# 🧠 Project Memory Bank & Continuous Session State

> **Purpose**: This file is the permanent memory of the project. Whenever a prompt is executed, the AI automatically logs the prompt summary, modified files, and verified system state here. When starting a fresh session or resuming the next day, the AI reads this file first to instantly restore 100% context with minimal token usage and zero workflow mismatch.

---

## 1. 📌 Active System State Snapshot (বর্তমান প্রজেক্টের লাইভ স্টেট)
*This section is automatically updated at the end of every prompt/task.*

- **Project Name**: Actovara — Know. Act. Prove. (Compliance & Action Management Platform)
- **Last Active Session**: 2026-12-09 (drafted reply on unmanaged VPS: we would do the initial server setup; sent 2026-12-09, awaiting client)
- **Overall Progress**: `90% (Stages 1–8 Done, Chrome SQA Verified; Stage 0 Cleanup, Email Provider & Stage 10 Deployment Pending)`
- **Language Preference**: `EN` *(Configurable via `npm run settings` or `settings.json`: `en` or `bn`)*
- **Current Execution Strategy**: `FRONTEND_FIRST` *(Supports `FIGMA_TO_FULLSTACK`, `BOTH_FULLSTACK`, `BACKEND_FIRST`)*
- **Active Backend Stack**: `NESTJS_PRISMA_POSTGRES` *(Implemented runtime: `EXPRESS_MONGOOSE`; Plan/Blueprint templates: `EXPRESS_PRISMA_POSTGRES`, `NESTJS_PRISMA_POSTGRES`, `FASTAPI_PYTHON`, `CUSTOM_ANY`)*
- **Next Project Task**: `Stage 0 (0.1–0.3 GitHub & clean-device scan) -> generate deploy SSH key for Sardip -> resolve Q-EMAIL-01 -> Stage 10 VPS/staging setup -> send first weekly client update next week`
- **Overall System Health**: `STAGE_8_AND_SQA_VERIFIED` (`89` unit + `417` e2e tests + backend/frontend builds + lint + validate-contracts + Chrome SQA pass; 3.1/5.4 BLOCKED on Q-EMAIL-01; client funded $1,500 backend milestone 2026-12-07)
- **Recently Touched Files**:
  - `inputs/client_comms/{incoming_message.md,reply_history.md,reply_2026-12-07_sardip.md}`, `planning/MEMORY.md`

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
| 02 | 2026-12-07 08:21 | Client reply & deploy SSH key (`sardlp123` / Sardip): hosting control confirmed, requested SSH public key & firewall rules, DNS on staging readiness, $1,500 milestone funded Mon 7 Dec, weekly update next week | Generated Ed25519 deploy SSH keypair at `C:\Users\Tofayel\.ssh\actovara_deploy_ed25519(.pub)` (`SHA256:6eCP6uYVHsl6EJnolim5jK1B+uGwLIXiaLkXtuOYTB4`), saved incoming message in `inputs/client_comms/incoming_message.md`, finalized ready-to-send reply with actual `.pub` key, `deploy` user setup, `22/80/443` firewall rules, DNS list, and `Q-EMAIL-01` question in `inputs/client_comms/reply_2026-12-07_sardip.md`, updated `inputs/client_comms/reply_history.md`. | SSH `.pub` verified; no app code changes | Wait for Sardip's server IP & email provider (`Q-EMAIL-01`); run Stage `0.1`–`0.2` GitHub/PC security cleanup; send first weekly progress update next week |
| 03 | 2026-12-09 | Client reply: ZenVM 3 is unmanaged; can we do the initial server setup, and is Managed Service needed? | Drafted `inputs/client_comms/reply_2026-12-09_sardip.md` (sent: we committed to the initial setup), updated `reply_history.md` | No app code changes | Wait for client OK, server IP and access; complete Stage `0.2` PC scan before connecting to the server |
| 04 | 2026-12-09 | Build a morning malware check for this PC | Created `C:\Users\Tofayel\SecurityScan` (`morning-scan.ps1`, `Run Morning Scan.bat`), outside the repo; quarantines, never deletes | Fake samples caught, clean sample passed; first PC run found no known malware in files; Defender quick scan still running | Read the Defender result; Stage `0.2` stays open until a full/offline scan |
| 05 | 2026-12-09 | Make the malware check global and automatic | Found and quarantined 39 infected items in Kilo worktree copies of 6 projects; scheduled task `SecurityScan` (sign-in + every 4 h); VS Code automatic tasks off | Full C:/D: recheck: no known malware (skips AppData, node_modules, Git history) | Treat deploy SSH key as possibly exposed: ask client to hold it, make a new one after Defender offline scan; secure GitHub from a clean device |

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

## Task 3.7 (2026-12-05): DONE; stopped before Stage 4
- Audit records for login, failed login (incl. locked, suspended, unknown email without the address), logout, invite, resend, accept (update + login), password reset, role/status and settings changes (before/after, nothing for no-op). AuditService.recordBy + changes().
- Check: each event produces exactly one record (counted by request id); 38 unit and 375 e2e tests; build, lint, no drift, validate-contracts. First e2e run had 93 failures from 5 s hook timeouts under load; jest-e2e now testTimeout 60 s, maxWorkers 2, sandbox tx 10 min. 3.7 uncommitted.
- Gate 3 not run/passed: 3.1 open; frontend build (part of the Standard Gate) not run.

## Task 4.1 & Gate 3 check (2026-12-05): 4.1 DONE; Gate 3 SG + 403/404 verified (3.1 still blocked)
- Built `backend/src/modules/files/` (`@Global()` `FilesModule`, `FilesService`, `FilesController`, `LocalFileStorage`, `file-type.ts`, `signed-url.ts`, `upload.ts`): magic-byte detection (`document`: PDF/JPG/PNG/HEIC up to 20 MB; `photo`: PNG/JPG/WebP up to 5 MB), SHA-256 checksums, org-scoped private paths (`<orgId>/<fileId>`, `backend/storage/` git-ignored, no static serving), `scanStatus === 'clean'` download gate, permission-checked download (`downloadByPermission`), HMAC-SHA256 signed download links (`GET /api/files/:signedToken`, 5 min default / 15 min max, `@RateLimit(60)` via `RateLimitGuard`, `nosniff`, `Cache-Control: no-store`, `Referrer-Policy: no-referrer`), and `env.ts` (`FILE_STORAGE_DIR`, `FILE_SIGNING_SECRET`, `API_URL`) + `.env.example`.
- Check: Standard Gate passed (`backend build`, `backend lint`, 58 unit tests incl. `files.spec.ts` + `common.spec.ts`, 379 e2e tests across 11 suites incl. `files.e2e-spec.ts` + `roles.e2e-spec.ts`, `frontend build` 20/20 pages, `validate-contracts` 0 issues). Uncommitted. Next: 4.2 (malware scanning). Gate 3 stays open while 3.1 is blocked on Q-EMAIL-01.

## Task 4.2 (2026-12-05): DONE
- Added `backend/src/modules/files/scanner.ts`: `ClamdScanner` (`zINSTREAM` TCP/Unix socket protocol, `CLAMD_HOST`/`CLAMD_PORT`/`CLAMD_SOCKET`/`CLAMD_TIMEOUT_MS` in `env.ts`), `LocalDevScanner` (detects EICAR signature in dev/test when ClamAV is absent locally), and `UnconfiguredScanner` (fails closed in staging/production when ClamAV is not configured).
- Integrated into `FilesService` (`storeUpload` blocks infected uploads with `400`, keeps nothing on disk, and writes an independent `AuditLog` entry; scanner failures hold uploads as `pending` so downloads return `409`; `scanPendingFile` re-scans `pending` files idempotently, skips already-scanned files, and quarantines/audits if infected).
- Check: Standard Gate passed (`backend build`, `backend lint`, 61 unit tests, 380 e2e tests across 11 suites, `frontend build` 20/20 pages, `validate-contracts` 0 issues). Real `clamd` daemon testing remains for Stage 10.2 server setup (ClamAV not installed locally). Uncommitted. Next: 4.3.

## Task 4.3 (2026-12-05): DONE
- Added `backend/src/modules/status/` (`@Global()` `StatusModule`, `StatusService`, `status.engine.ts`) matching `frontend/src/mocks/engine.ts`: `requirementStatus`, `evaluateRequirement`, `isActionOverdue`, `evaluateProperty`, `computeGauges`, `affectsRag: false` exclusion (status preserved on requirement, excluded from RAG/counts/`nextDue`/gauges), and timezone/DST-safe calendar-day arithmetic (`todayInTimezone`, `calendarDay`, `daysUntil`).
- Check: Standard Gate passed (`backend build`, `backend lint`, 84 unit tests incl. 23 new status/RAG/timezone/DST tests in `status.spec.ts`, 380 e2e tests across 11 suites, `frontend build` 20/20 pages, `validate-contracts` 0 issues). Uncommitted. Next: 4.4.

## Task 4.4 (2026-12-05): DONE
- Added `backend/src/modules/properties/` (`PropertiesModule`, `PropertiesController`, `PropertiesService`, `properties.dto.ts`) and shared `paginate()` in `common/api-result.ts`: `GET /properties` (search, `status`, `type`, `rag`, `actionStatus`, `sort`, `order`, pagination), `GET /properties/:id`, `POST /properties` (`OrgCounter` auto-reference, UK postcode/manager/contact/preset checks, seeds matching active `PropertyRequirement`s), `PATCH /properties/:id` (blank reference kept, type change adds missing requirements without removing any), `POST /properties/:id/archive` & `restore` (`409` on archived writes), `POST /properties/:id/cover` & `DELETE /properties/:id/cover` (5 MB photo upload, signed URL, deletes replaced/removed disk files), all audited.
- Check: Standard Gate passed (`backend build`, `backend lint`, 84 unit tests `--maxWorkers=2`, 385 e2e tests across 12 suites incl. `properties.e2e-spec.ts` and updated `roles.e2e-spec.ts`, `frontend build` 20/20 pages, `validate-contracts` 0 issues). Uncommitted. Next: 4.5.

## Task 4.5 (2026-12-05): DONE
- modules/catalogue: global and organisation document types, attach to matching properties, legislation versions. Check: catalogue e2e (attach on add/widen, organisation types private).

## Task 4.6 (2026-12-05): DONE
- catalogue/requirements.*: applicability with mandatory reason, renewal override. Check: certificates e2e (missing reason rejected, override changes expiry).

## Task 4.7 (2026-12-05): DONE
- modules/certificates: upload, expiry calculation, versions, history, audited download. Check: certificates e2e + expiry unit tests.

## Task 5.1 (2026-12-05): DONE
- modules/actions: create/edit/assign/filter, due date reason, timeline, audit. Check: actions e2e.

## Task 5.2 (2026-12-05): DONE
- actions attachments and evidence through the file service; 409 on closed actions. Check: actions e2e.

## Task 5.3 (2026-12-05): DONE
- lifecycle, verify/request more/reopen, Org Admin only. Check: actions e2e (allowed and forbidden transitions).

## Task 5.4 (2026-12-05): BLOCKED
- BLOCKED, not ticked: external links built (hashed token, expiry, revoke, count) and migration action_link_lookup; real email delivery and bounce webhook need a provider. Check: actions e2e with test transport only.

## Task 5.5 (2026-12-05): DONE
- public action page API, per-link rate limits, audited as external. Check: actions e2e incl. new 429 test.

## Task 6.1 (2026-12-05): DONE
- modules/dashboard (no trends, Q-015). Check: prove e2e against hand calculation.

## Task 6.2 (2026-12-05): DONE
- modules/reports: immutable snapshot, unique reference. Check: prove e2e.

## Task 6.3 (2026-12-05): DONE
- report.pdf.ts (new dependency pdfkit 0.19.1, installed with --ignore-scripts). Check: prove e2e; 3-page long report read page by page.

## Task 6.4 (2026-12-05): DONE
- modules/sharing + migration share_link_lookup: expiry, password, revoke, access log. Check: prove e2e.

## Task 6.5 (2026-12-05): DONE
- audit/audit-events.module.ts with filters; platform support view. Check: prove e2e.

## Task 7.1 (2026-12-05): DONE
- modules/imports: property CSV preview/commit. Check: imports e2e (good, bad, duplicate, large).

## Task 7.2 (2026-12-05): DONE
- certificate CSV import without files; frontend screen remains (F5). Check: imports e2e.

## Task 7.3 (2026-12-05): DONE
- GET /imports history. Check: imports e2e.

## Task 7.4 (2026-12-05): DONE
- modules/notifications/reminder.service.ts: hourly job, per-timezone, dedupe key, retry, ALERT log. Check: reminders e2e with fixed clock for every threshold; twice sends once.

## Task 7.5 (2026-12-05): DONE
- assignment and overdue emails, preferences, delivery log, signed unsubscribe link. Check: reminders e2e (unsubscribed gets none; invite and reset still send).

## Task 7.6 (2026-12-05): DONE
- organisations/admin.*: create, suspend, reactivate, seat limit; migration platform_console. Check: admin e2e (suspended login 403; platform cannot read properties).

## Gates 4 to 7 (2026-12-05)
- Standard Gate: backend build, lint, 89 unit and 416 e2e tests (+1 rate limit test added after, actions suite rerun), frontend build, validate-contracts.
- Live local API walk passed (RAG red/amber/green; action raise → link → complete → verify; PDF download). It left an archived "Gate check" property in the development database per run (2 runs).
- Gate 4 and Gate 7 passed. Gate 5 open (5.4). Gate 6 open (client demo). Nothing committed or pushed. Next: 8.1.

## Tasks 8.1 to 8.4 (2026-12-05): DONE, Gate 8 passed
- 8.1 live auth/CSRF: services/api.ts, lib/session-live.tsx, session-context.ts. Check: browser login/refresh/logout.
- 8.2 frontend changes F1-F10; fixed manager sharing tab 403 and unnamed platform row menu. Check: all screens clean, 24/24 write journeys.
- 8.3 next.config.mjs swaps src/mocks fixtures (src/mocks/live) in live builds; demo controls compiled out. Check: no demo data in .next; demo build still works.
- 8.4 six states per route and role in headless Chrome; tab bar scrollbar fixed. Check: all passed.

## Tasks 9.2 to 9.5 (2026-12-05)
- Next.js 14.2.23 -> 15.5.29 + React 19; overrides for postcss (frontend) and effect (backend); CI audit fails on high. Production npm audit: 0.
- Web security headers; accessibility fixes (text colour, upload buttons, file inputs, report tables). test/audit.e2e-spec.ts count scoped to its organisation.
- 9.3 DONE, 9.4 DONE (validator file list updated to this project). 9.1 blocked (CI), 9.2 blocked (remote compromise S-01), 9.5 blocked (off-server); ops/backup.sh, restore.sh, local drill passed.
- Docs: docs/15-security-review.md, docs/16-test-report.md, backend/ops/RESTORE.md.
- Final SG passed (89 unit, 417 e2e), validate and audit-assets exit 0. Nothing committed or pushed.
- frontend/.env.local sets live mode on this machine (NEXT_PUBLIC_USE_MOCKS=false); change to true for the client demo.
- The development database holds test records from the browser checks.

## Live SQA Audit, Fixes & Re-Verification (2026-12-06): DONE
- Live Chrome SQA pass (`http://localhost:3000`, `http://localhost:5000/api`, `1366x768` / `768x1024` / `375x812`) across Org Admin, Manager, Platform Admin, and signed-out flows.
- Fixed UI, RBAC, responsive & report/validation issues: `PropertyOverviewCard`, `UrgentRequirementsTable`, `OpenActionsPanel`, `Gauge`, `OverviewTab`, `Logo`, `settings/team`, `nav.ts` / `Sidebar` / `SettingsNav` / `settings/compliance-types` / `settings/audit-log`, `ReportSheet` & `report.snapshot.ts`, `properties/[id]` & `ShareLinksPanel`, `ExternalActionPanels`, `CreateOrganisationModal` & `OrgActionModals` (`SeatLimitModal`), and `admin/organisations` tablet cards.
- Re-verified all fixed items live in Chrome (0 runtime/Logo aspect errors, 0 unexpected 403s, all 3 roles + 3 viewports clean).



## SQA Defect Fixes, 15 Dec 2026 SQA re-check (2026-12-17)
- Source: `docs/Actovara_SQA_15Dec2026 (1).xlsx`, Defects sheet (QA-001..010). Status column updated per item.
- Code fixed: QA-008 one H1 per auth page (`(auth)/layout.tsx`); QA-009 forgot-password link underlined, required-field legend (`login`, `forgot-password`), amber `warn-600` raised to `#A85F00` (2.47:1 -> 4.88:1 on white) in `tailwind.config.ts`; QA-007 `public/favicon.svg` + icon metadata in `app/layout.tsx`; QA-004 `/admin/document-types` redirect added in `next.config.mjs`; `lib/site.ts` reads `NEXT_PUBLIC_SITE_URL` (default https).
- Already in 2f6eee5 and verified in code: QA-005 robots, QA-006 sitemap, QA-010 remember-me unchecked, QA-004 redirects.
- Blocked / open: QA-001 HTTPS (server work: certbot, redirect, password rotation); QA-002 OpenAPI export still open (contract doc exists); QA-003 needs sample public links from the developer.
- Build: `npm run build --prefix frontend` passed (0 errors). Served checks on `next start`: robots, sitemap, favicon.svg/ico/apple-touch, icon.png 200; document-type routes 308 to `/settings/compliance-types`. Backend not changed.
- Uncommitted work left alone: backend email module changes, `docs/BACKEND_SRS.md`, `frontend/src/app/not-found.tsx`, `inputs/`.

## QA-001 HTTPS, cookies and demo password rotation on staging (2026-12-17): DONE
- Server 206.162.244.42 (`/opt/actovara`): nginx already serves https for actovara.com and www with a Let's Encrypt cert (valid to 2027-03-17). Port 80 returns 301 to https; HSTS set. Verified over https.
- Cookie: `backend/src/modules/auth/cookies.ts` already sets `HttpOnly; Secure; SameSite=Lax; Path=/`. Verified on live Set-Cookie for all 4 demo logins. No code change needed. Lax kept (not Strict) so the session survives the top-level navigation from reset and invite emails.
- Demo passwords: the 4 demo accounts (`*.example`) shared one hash. Rotated to 4 unique random 20-char passwords with the app's Argon2 settings and password policy. Sessions active before the change were revoked (2, 3 and 7). The old shared password now returns 401. New passwords were handed to the project lead for the QA handover; they are not stored in the repo.
- Gotcha: the migration owner role `actovara_owner` gets 0 rows on `users` UPDATE under FORCE RLS. Writes must use the `actovara_app` role (`DATABASE_URL`).
- Server `.env`: `API_URL` changed from http to `https://www.actovara.com/api` (backup in `/root/rotate-backup-*/env` and `/root/env-before-api-url`, root-only).
- Deployed with `npm run deploy` (backend build and 91 tests passed before deploy). Health: api 200, web 200.
- Verified over https: sign-in works for platform_admin, org_admin and 2 managers, each with the right role from `/api/auth/me`. Reset and invite link bases resolve to `https://www.actovara.com/...` from `APP_URL`. Not checked: the actual emails in an inbox (no mail access here).
- Open follow-ups: (1) the staging server accepts only the Dec 14 deploy key `actovara_deploy`; confirm it was made on a clean device. (2) `/root/rotate-backup-*` holds old hashes and an env copy: delete after the user confirms. (3) `SEED_DEMO_PASSWORD` is not in the server `.env`; a re-seed of an empty database would create demo users with no password. (4) Uncommitted working-tree changes (backend email module, docs, not-found.tsx) were included in this deploy.
- Docs updated: `docs/QA_AUTH_CONTRACT.md` (https), `PROJECT_STATUS.md`. Nothing committed or pushed.
- Follow-up done 2026-12-17: removed the demo password section from docs/16-test-report.md (uncommitted file; it must not be committed with passwords); deleted the /root rotation backups and the .env copies on the server; QA-001 set to Fixed in both SQA workbooks. Still open: confirm the Dec 14 deploy key was made on a clean device.
- Re-check of QA reply 2026-12-17: QA-011 root cause was the server web build using NEXT_PUBLIC_API_URL=http://... on an https site (mixed content blocked; bundle had only the http URL). Fixed: server frontend/.env.production.local set to https, web rebuilt and restarted. QA-012: added nginx 443 redirect actovara.com -> https://www.actovara.com (nginx -t ok, reloaded; the old 443 block still lists the apex name, nginx warns but it is harmless). Backups in /root/fix-*. Still open: QA-007 artwork (needs the approved asset), QA-002, QA-003 (needs real sample links).
- Browser retest 2026-12-17 (headless Chrome, live https): actovara.com -> www redirect OK (QA-012). Invalid reset, invite, share, action and unsubscribe links show their own invalid/not-recognised state, no 'could not be reached' (QA-011 closed). Sign-in works in the browser for all 4 demo roles; session cookie Secure, HttpOnly, SameSite=Lax. Passwords were passed as env vars for the run only, not saved. Still open: QA-007 artwork (needs the approved asset), QA-002, QA-003.
- QA-002 (2026-12-17): added scripts/export-openapi.js (reads controller decorators, roles and public routes) and generated docs/openapi/actovara-api.json: 58 operations, OpenAPI 3.0. Body schemas not included (see docs/08). Spot-checked live as a manager: invite, team list and action verify all 403 (team list matches the EXTRA_NOTES note: managers only with status=active). docs/QA_AUTH_CONTRACT.md section 6 points to the file. Not committed.
- QA-003 (2026-12-17, partial): created a staging share link for Elm House via the app (POST /api/properties/:id/share-links, no password, expires 31 Dec 2026). Opens in headless browser (200, read-only summary). Action and unsubscribe links are only sent by email, so they need a mailbox that QA can read; not created yet.
- QA-003 (2026-12-17, test mailbox from backend/.env SMTP_USER): created action ACT-0001 (id 7fd1a81e-c63b-4fea-b3c3-99af868c5555) on Elm House; sent an action link to tofayeltuhin143@gmail.com (API emailStatus=sent). Invited the same mailbox as a manager (invite email status=sent, so the accept-invite link went out over https). Unsubscribe link needs an active owner: waiting for the mailbox owner to accept the invite, then assign ACT-0001 to that user to send the action-assigned email with the unsubscribe link. Note: the notification_logs query did not show the action_external row; use the API emailStatus instead.
- QA-003 (2026-12-17): accepted invite for the test mailbox (QA Mailbox, manager, active). Assigned ACT-0001 to that user; action_assigned email status=sent (with unsubscribe link). Mailbox status: invite sent, action_external sent, action_assigned sent. Remaining: QA opens the action link and the unsubscribe link from the mailbox.
- Skipped by the developer (2026-12-17): QA-007 favicon artwork (no artwork file received; current favicon.svg stays). QA-003 manual steps (action link comment and unsubscribe page check in the QA Mailbox) not done here. Done: QA-001, QA-002, QA-011, QA-012; QA-004..010 fixed in code earlier, not re-checked in a browser since the last deploy. Open: confirm the Dec 14 deploy key was made on a clean device; review docs/16-test-report.md before any commit. Nothing committed or pushed.
- Pushed 57a4d20 to origin/fresh-2026-12-15 (fast-forward from ea04cb7, no force). main not touched. Not pushed: docs/QA_AUTH_CONTRACT.md (contains the demo passwords added to the file on disk; must be removed before commit) and the other uncommitted working-tree files.

## 2026-12-23 — Phase A SQA fixes (from docs/Actovara_SQA_23Dec2026.xlsx)
- QA-003: `UnsubscribePanel` rejects malformed unsubscribe tokens up front (shape check: orgId.userId.signature); no button shown for them.
- QA-015: 404 page primary CTA is now "Sign in"; "Go to dashboard" is secondary.
- QA-016: login and forgot-password move focus to the first invalid field on validation error.
- QA-017: "Forgot password?" and "Back to sign in" keep the `next` param. `safeNext` already blocks external URLs.
- Not done in Phase A: QA-014 (needs support contact, open question), QA-007 (favicon artwork), QA-018 (skeleton flash), QA-019–024 (server or polish items).
- Verification: `npm run build --prefix frontend` exit 0. Browser checks not run.
- Files: frontend/src/components/sharing/UnsubscribePanel.tsx, frontend/src/app/not-found.tsx, frontend/src/app/(auth)/login/page.tsx, frontend/src/app/(auth)/forgot-password/page.tsx.
- Not committed or pushed.
