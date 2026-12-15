# Security review (task 9.2) — 2026-12-05

Reviewer: Claude Code (internal review of the working tree on branch `stage-3-auth`). This is not an independent penetration test.

## Result

**Task 9.2 is not closed.** The application and its production dependencies have no known open critical or high finding, but one critical item outside the code is still open: the repository compromise (S-01).

## Open findings

| ID | Severity | Finding | Needed to close |
|---|---|---|---|
| S-01 | Critical | The remote repository `origin/main` was force-pushed with malware (November 2026). Roadmap Stage 0 has not been completed. | Rotate every credential that could have been exposed, secure the GitHub account, decide how to overwrite the remote (tasks 0.1 to 0.3). |
| S-02 | Medium | No malware scanner is installed. In staging and production uploads stay `pending` and cannot be downloaded until ClamAV is configured (fails closed). | Install ClamAV on the server (task 10.2) and set `CLAMD_HOST` or `CLAMD_SOCKET`. |
| S-03 | Low | The web application's Content-Security-Policy does not restrict scripts. | Add a nonce-based `script-src`. |
| S-04 | Low | `npm audit` reports moderate advisories in development-only packages (backend 19, frontend 5). `npm audit --omit=dev` reports none at any level in either application. | Review at the next dependency update. |
| S-05 | Info | `.vscode/launch.json` and `settings.json` contain settings from an unrelated project. Neither runs anything by itself. | Remove when convenient. |

## Fixed during this review

| Finding | Severity before | Fix |
|---|---|---|
| Next.js 14.2.23: authorisation bypass, remote code execution and denial-of-service advisories | Critical | Upgraded to Next.js 15.5.29 and React 19; PostCSS pinned to a fixed version |
| `effect` below 3.22.1 through the Prisma CLI | High | Pinned with an npm override |
| Web application sent no anti-framing, `nosniff`, referrer or HSTS headers, and advertised `X-Powered-By` | Medium | Added in `frontend/next.config.mjs`; token pages use `no-referrer` and `noindex` |
| Demo accounts, demo password and sample records were part of the live build | Medium | Live builds swap the fixture modules for empty ones |
| CI reported frontend advisories without failing | Process | CI now fails on high or critical in both applications |

## Coverage against OWASP Top 10 (2021)

| Area | What protects it | Evidence |
|---|---|---|
| A01 Access control | Deny-by-default guards; roles on every route; forced PostgreSQL Row-Level Security per organisation | `roles.e2e-spec.ts`, `rls.e2e-spec.ts` |
| A02 Cryptography | Argon2id passwords; session and link tokens stored as SHA-256 hashes; signed, short-lived file URLs; `Secure`, `httpOnly` cookie | `auth.e2e-spec.ts`, `files.e2e-spec.ts` |
| A03 Injection | Parameterised queries through Prisma; strict request validation that rejects unknown fields | `common.spec.ts`, module suites |
| A04 Insecure design | Append-only audit log; completion by an external contact still needs verification by an Org Admin | `audit.e2e-spec.ts`, `actions.e2e-spec.ts` |
| A05 Misconfiguration | Security headers on both applications; configuration validated at start; generic message for unexpected errors | Header check on the local build; `common.spec.ts` |
| A06 Vulnerable components | `npm audit` in CI | See above |
| A07 Authentication | Lockout after 10 failures for 15 minutes, per-address rate limits, CSRF token, password policy (12 characters minimum), sessions revoked on suspension | `protection.e2e-spec.ts`, `account.e2e-spec.ts` |
| A08 Integrity | Pinned GitHub Actions; installs run without package scripts | `.github/workflows/ci.yml` |
| A09 Logging | Audit log; request logs carry no headers or bodies and mask tokens in URLs | Local API log inspected: tokens shown as `[redacted]` |
| A10 SSRF | The API makes no request to an address supplied by a user | Code review |
| Uploads | Type decided from file bytes, size limits, private storage outside the web root | `files.e2e-spec.ts`, `files.spec.ts` |
| Secrets | `.env` files and stored uploads are ignored by Git; a pattern scan of files Git would commit found placeholders only | 2026-12-05 scan |
