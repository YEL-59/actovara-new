# Client Open Questions & Zero-Assumption Log (`planning/open-questions.md`)

> **Zero-Assumption Policy (`AGENTS.md` Mandate 4)**: AI agents must NEVER invent client requirements. Any missing, ambiguous, or contradictory specifications discovered during intake (`TASK-001`) or execution must be recorded here.

---

## Active Questions

| ID | Topic / Feature | Question for Client / Developer | Impact on Development | Status | Resolution |
|---|---|---|---|---|---|
| Q-P2-01 | Phase 2: mobile site inspections | Client (19 Nov) asked whether inspections (checklists, findings, photos, create actions, property history) fit Phase 2, starting with mobile-responsive web. Not requested for MVP. Needs Phase 2 scope + estimate; offline support TBD. | None for MVP; future module (InspectionTemplate, Inspection, Finding → Action) | Backlog | Architecture fit confirmed in reply draft 2026-11-19 |
| Q-BUD-01 | Budget/timeline confirmation | Client asked to confirm all updates stay within the fixed budget and timeline. | Commercial; developer must confirm | Open (Jannatul) | - |
| Q-BUD-02 | Budget: 24 Nov refinements | Client asked whether (1) closing actions by written confirmation and (2) custom document types fit the existing MVP and agreed budget. Built as extensions of existing modules (TASK-MOD-001). | Commercial; developer must confirm | Open (Jannatul) | Reply draft marks it [CONFIRM] |
| Q-BUD-03 | Budget: external action links (26 Nov) | Sardip asked what is MVP vs backend vs Phase 2 for emailing actions to external contacts and attachments at creation. Frontend built (TASK-MOD-002); backend email/tokens proposed within the backend stage. | Commercial; developer must confirm | Open (Jannatul) | Reply draft marks it [CONFIRM] |
| Q-015 | Dashboard trend figures | The dashboard shows trend values that are fixed demo numbers. Remove them, or record daily snapshots? | Database design and dashboard API | Decided by developer | Remove (Gate 1, 2026-12-05); tell the client |
| Q-EMAIL-01 | Email provider for external links | Which transactional email service and sender domain (e.g. Postmark, SendGrid, SES) should be used? The client's domain needs SPF/DKIM. | Needed in backend stage | Open | - |
| Q-022 | Resending invites | The frontend has no way to resend an expired invitation. | API contract, team screen | Decided by developer | Add it (Gate 1, 2026-12-05) |

---

## Resolved Questions Archive

| ID | Topic | Question | Final Resolution (Client Confirmed) | Date Resolved |
|---|---|---|---|---|
| - | - | - | - | - |
