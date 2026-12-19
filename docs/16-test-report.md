# Test report — 2026-12-05

Local results on a Windows development machine, branch `stage-3-auth`, working tree not yet committed. **CI has not run** (task 2.6 is blocked on pushing to GitHub).

## Standard Gate

| Step                         | Result                 |
| ---------------------------- | ---------------------- |
| Backend build and lint       | Pass                   |
| Backend unit tests           | 89 of 89 (8 suites)    |
| Backend end-to-end tests     | 417 of 417 (19 suites) |
| Frontend production build    | Pass                   |
| `npm run validate-contracts` | Pass                   |
| `npm run validate`           | Pass                   |
| `npm run audit-assets`       | Pass                   |

The frontend has no automated tests of its own in the repository. The browser checks below were driven by temporary scripts outside the repository.

## Browser checks (headless Chrome, live API, live-mode build)

| Check                                                                                                                                                                                                                                                                                                                             | Result                                                            |
| --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------- |
| Sign in, refresh keeps the session, sign out, protected pages redirect                                                                                                                                                                                                                                                            | Pass                                                              |
| Every screen as Org Admin (21), Manager (17) and Platform Admin (1): no console or network errors                                                                                                                                                                                                                                 | Pass                                                              |
| Write journeys: property with photo, certificate upload, action with attachment, external contact page, verify and close, report, landlord link create/open/revoke, team invite, preferences, document type, requirement, organisation settings, CSV import, platform create/suspend/reactivate, and manager upload/action/report | 24 of 24                                                          |
| Six UI states per route (success, loading, error, empty where it is a list; widths 375, 800 and 1366; keyboard focus)                                                                                                                                                                                                             | Admin 138, Manager 109, Platform 7, signed-out pages 38: all pass |
| Valid landlord and contractor pages at three widths                                                                                                                                                                                                                                                                               | Pass                                                              |
| Demo build (mock data) after the framework upgrade: main screens and public demo links                                                                                                                                                                                                                                            | Pass                                                              |
| Live build contains no demo accounts, demo password or sample records                                                                                                                                                                                                                                                             | Pass                                                              |

The state, journey and width checks ran after the upgrade to Next.js 15. Later changes were limited to the accessibility fixes below and security headers.

## Accessibility (task 9.3)

axe-core, rules for WCAG 2.0, 2.1 and 2.2 level A and AA, at widths 1366 and 375, on every route and the main dialogs.

Found and fixed: grey secondary text below 4.5:1 contrast; upload buttons whose name left out their visible text; two hidden file inputs without a label; report tables that could not be scrolled by keyboard; row menu on the platform console without a name.

Result after fixes: no violations on the scanned views.

**Limit:** automated rules find only part of WCAG. A manual screen-reader pass has not been done.

## Performance (task 9.3)

100 concurrent signed-in users for 60 seconds, each reading a main screen's endpoint every 1 to 4 seconds; API and PostgreSQL on the same development machine, seeded demo data.

| Requests | Rate            | Errors | p50   | p95   | p99    | Slowest |
| -------- | --------------- | ------ | ----- | ----- | ------ | ------- |
| 2,334    | 38.9 per second | 0      | 24 ms | 97 ms | 238 ms | 614 ms  |

Slowest endpoint: dashboard (p95 209 ms).

**Limit:** the load target is the developer brief's suggestion and has not been agreed with the client. Data volume is small and writes were not included. Repeat on staging.

## Backup and restore

See `backend/ops/RESTORE.md` (drill record) and `docs/15-security-review.md` for security results.

## Not tested

Real email delivery (no provider chosen), ClamAV on a server, deployment, off-server backups and point-in-time recovery.
