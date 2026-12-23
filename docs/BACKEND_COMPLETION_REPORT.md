# Backend Completion Report

**Date:** 15 December 2026
**Checked against:** `docs/BACKEND_SRS.md` (v2.2), `planning/BACKEND_MASTER_ROADMAP.md`, and the live staging server (`http://www.actovara.com`, API at `/api`).
**Written for:** the developer and the client (Fire & Safety Compliance Ltd), to show what is built, what is tested, and what is still open.

---

## 1. Summary

The backend logic is built and connected to the frontend through the API. Platform admin, org admin and manager roles work through the API, and the role rules are enforced on the server. The staging server runs the API, the database and the web app.

The project is not ready to launch. Five things remain open before a browser test works end to end (section 4): HTTPS, SMTP email, the malware scanner, scheduled backups, and the client's written sign-off.

---

## 2. Verified

| Area | What was checked | Result |
|---|---|---|
| Automated tests | Backend unit and policy tests, run locally | 89 of 89 passed, 8 suites |
| Build | `nest build` and `next build` | Pass (local and server) |
| Database | Migrations on the server's Postgres 16 | All applied, roles `actovara_owner` and `actovara_app` in place |
| Platform admin | Logged in via API, created organisation `QA Test Lettings` with first org admin | 201, invitation recorded |
| Org admin | Logged in via API, invited a manager | 201, member appears in `/team` |
| Manager | Tried to invite a member via API | 403 (blocked as the SRS requires) |
| Login | Demo accounts for each role | 200 for all, via API |
| CSRF / origin | Sign-in from a foreign origin | 403 (blocked) |
| Frontend connection | Frontend built with `NEXT_PUBLIC_USE_MOCKS=false`; services call the live API | Connected. Every frontend endpoint path has a matching backend controller |

Role behaviour: the session provider used by the app is the live one whenever `NEXT_PUBLIC_USE_MOCKS=false`, which the staging build uses. An earlier note in this project suggested the app still used a demo session. That was wrong for the live build.

---

## 3. Built but not yet verified end to end

- **Invitation emails.** The invitation is created and recorded, but the email fails with `No email provider is configured`. The invited person can't sign in until SMTP is set up. The developer will configure SMTP.
- **Reminders and notifications.** The reminder timer is in the code. It hasn't been checked against real due dates on staging.
- **Certificate, property and CSV imports; reports; landlord share links; external action links.** Modules exist and are wired to the API. They haven't been tested in a browser.
- **Audit log.** Module exists. Not checked against live events.

---

## 4. Open blockers and gaps

| # | Gap | Effect | Needed |
|---|---|---|---|
| 1 | **No HTTPS.** The server only serves `http://`. | The session cookie is marked `Secure`, so browsers will not store it over plain HTTP. **Sign-in from a browser fails** even though the API accepts the login. | A contact email for Let's Encrypt, then certbot for `www.actovara.com` and `backend.actovara.com` |
| 2 | **No SMTP / email provider.** | Invitations, password resets and reminders are recorded as `failed`. | The developer's SMTP settings (to be added) |
| 3 | **No malware scanner (ClamAV).** | Uploads are scanned by a required step. Without ClamAV, uploads are expected to fail closed. Not yet tested. | Install ClamAV on the server, then test an upload |
| 4 | **No scheduled backups.** `ops/backup.sh` exists but is not scheduled and no restore has been tested. | SRS requires daily encrypted off-server backups with a tested restore. | Cron job, off-server copy, one restore test |
| 5 | **Client sign-off pending.** The SRS lists "Client sign-off of the frontend" as open. The client's last message (26 Nov) said "happy with the frontend and close to approving". | Not formally approved in writing. | Client's written approval |

Other items in the SRS still open: the email provider and sender domain, default reminder days (proposed 90/60/30/14/7), and the hosting and backup location (UK/EEA required).

---

## 5. Staging data

- Demo organisation **Demo Lettings Ltd** with four accounts (platform admin, org admin, two managers). These are for testing only.
- QA records created during this check: organisation **QA Test Lettings** and invited member **QA Manager** (`qa.manager@example.com`). Both are test data and can be removed.
- The demo password is stored on the server at `/root/actovara-secrets/demo-password.txt`. It should be changed after testing.

---

## 6. Recommended order

1. Give a contact email, so HTTPS can be set up (unblocks browser sign-in).
2. Developer provides SMTP settings, which are then configured and tested with an invitation.
3. Install ClamAV and test one upload.
4. Schedule backups and run one restore.
5. Run the browser test pass: platform admin → create organisation → org admin accepts invite → invite manager → manager works through properties, certificates and actions.
6. Obtain the client's written approval against the frontend and this report.
