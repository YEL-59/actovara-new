# Deploy readiness checklist: Actovara staging

Status: NOT READY. Nothing in this checklist has been run. Do not run any deploy command until every item in section 0 is ticked.

---

## 0. Hard blockers (must be cleared first)

- [ ] **0.1 HARD BLOCKER: replace the deploy SSH key from a clean device.**
  The deploy key `actovara_deploy_ed25519` on this PC may be exposed (see memory `pc-malware-scanner`, 2026-12-09). Generate a new key on a clean device, add the new public key to the server, and remove the old one. Confirm the key used since 14 Dec was created on a clean device. Until then, treat the key as compromised.
  _Check:_ `ssh` login works with the new key only, and the old key is removed from the server's `authorized_keys`.

- [ ] **0.2 HARD BLOCKER: do not pull, push, fetch or merge `origin/main`.**
  The remote repository `origin/main` was compromised (see memory `remote-compromise-2026-11`). It must not be pulled or pushed until the developer confirms that credentials were rotated and the remote was cleaned or overwritten with the clean history.
  _Check:_ the developer confirms in writing that credentials were rotated and the remote was cleaned. Until then, no git pull, push or fetch against origin.

- [ ] **0.3 Check the branch that was pushed on 17 Dec.**
  Commit `57a4d20` was pushed to `origin/fresh-2026-12-15` on 17 Dec. Before any further push, confirm that this branch's history is clean (no `init` files, no `node init` scripts, no `_0x` obfuscated code, no `runOn: folderOpen` tasks).
  _Check:_ the grep scan in memory `remote-compromise-2026-11` returns nothing on the branch being deployed.

- [ ] **0.4 Clean working tree.**
  The 17 Dec server deploy was built from a working tree with uncommitted changes. Deploy only from a committed, tagged commit.
  _Check:_ `git status` is clean on the deploy commit, and the tag is recorded in `planning/MEMORY.md`.

- [x] **0.5 Domain decision made.**
  Layout follows the client's confirmed structure: actovara.com and www for marketing, app.actovara.com for live, staging.actovara.com for testing.
  _Check:_ recorded in `planning/MEMORY.md` on 2026-12-19.

---

## 1. Build the staging frontend

- [ ] Set `SITE_NOINDEX=true` in the build environment, for staging builds only. This adds the noindex and nofollow headers, the robots meta tag, and the robots.txt block.
  _Check:_ `curl -I` on the staging site returns `X-Robots-Tag: noindex, nofollow, noarchive`, and `/robots.txt` disallows all crawlers.
- [ ] Set `NEXT_PUBLIC_API_URL` and `NEXT_PUBLIC_SITE_URL` to the staging URLs (https only).
  _Check:_ no `http://` URL appears in the built bundle.
- [ ] Run `npm run build --prefix frontend` with 0 errors.
- [ ] Run the backend gate: `npm run build --prefix backend`, `npm test --prefix backend`.

## 2. Server access protection

- [ ] Decide the staging access method (for example HTTP basic auth at nginx, an IP allowlist, or both). Record the choice in `planning/decisions.md`.
  _Check:_ an anonymous request to the staging site is refused before any page is served.
- [ ] Keep the API and the web app behind the same protection, or document why the API is exempt.
- [ ] Confirm the staging database and files are separate from production, with synthetic data only (roadmap 10.4).

## 3. DNS

- [ ] Create DNS records for the subdomains chosen in 0.5 (app. and staging.). Use the layout confirmed by the developer.
- [ ] Keep the apex and www records pointing at the current server.
  _Check:_ `dig` returns the expected address for each name from two resolvers.

## 4. HTTPS

- [ ] Issue Let's Encrypt certificates for every new subdomain.
- [ ] Confirm the apex-to-www and http-to-https redirects still work (QA-012, QA-001).
- [ ] Confirm HSTS is set and the certificate expiry is monitored (roadmap 10.9).
  _Check:_ `curl -I http://<name>` returns 301 to https, and the certificate is valid for at least 30 days.

## 5. Backup

- [ ] Run `backend/ops/backup.sh` on the staging server, and confirm that the backup is encrypted.
- [ ] Copy the backup off the server to an encrypted location in the UK or EEA (decision 0.6).
  _Check:_ a restore from the off-server copy passes into an empty PostgreSQL database using `backend/ops/restore.sh`.
- [ ] Confirm retention (daily, 30 days) and schedule the job (roadmap 9.5).
- [ ] Point-in-time recovery: record as not yet in place until tested.

## 6. Deploy

- [ ] Deploy a tagged commit only: install, build, `npx prisma migrate deploy`, restart, health check (roadmap 10.5).
- [ ] Confirm rollback works on a test tag.
- [ ] Confirm no demo seed runs on staging unless `SEED_DEMO_DATA` is set deliberately, and no demo passwords are stored in the repository or the server `.env` files.
- [ ] Remove old rotation backups and `.env` copies from the server, after the developer confirms.

## 7. After deploy

- [ ] Log the deploy (tag, date, result) in `planning/MEMORY.md` and `PROJECT_STATUS.md`.
- [ ] Send the staging URL and the access method to the client through the agreed secure channel, not in plain email.
- [ ] Update the client draft in `inputs/client_comms/` once DNS and HTTPS are live.

---

## Open questions for the developer

1. The subdomain layout. Recommended: app. (live) and staging. (testing), as agreed in docs/BACKEND_SRS.md and the client's list. The current staging runs on www.
2. The staging access method (section 2).
3. Email provider and sender domain (Q-EMAIL-01). Needed before the staging build can send real email.
4. Backup location and provider (decision 0.6, UK or EEA).
