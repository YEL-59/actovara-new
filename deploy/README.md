# Deploy folder: staging deploy steps

Status: **NOT RUN. Blocked.** Do not run `npm run deploy` until every blocker below is cleared.
Nothing here contains secrets. Keys and passwords stay in `~/.ssh` and the server's own files.

## Blockers (from `planning/DEPLOY_READINESS.md`, section 0)

1. The deploy key `~/.ssh/actovara_deploy` may be exposed. Replace it from a clean device, add the new public key to the server, and remove the old one from `authorized_keys`.
2. Rotate the GitHub credentials and confirm the remote was cleaned. No pull, push or fetch against `origin` until then.
3. The root SSH password was pasted into chat on 2026-12-19. Change it and turn off password login.
4. Scan the branch being deployed (no `init` files, no `node init`, no `_0x` code, no `runOn: folderOpen`).
5. Deploy from a committed, tagged commit, with a clean `git status`.
6. DNS: add A records `app` and `staging` pointing to 206.162.244.42 (the client's confirmed layout: app.actovara.com live, staging.actovara.com testing).

## Known issue in `scripts/deploy.js`

The script builds the **server** with no `SITE_NOINDEX` setting, so a run as-is would leave staging indexable. Before any deploy, set `SITE_NOINDEX=true` in the server's frontend build environment (for example in `frontend/.env.production.local` on the server, which the script never overwrites). Confirm with `curl -I https://<staging>/` that `X-Robots-Tag: noindex, nofollow, noarchive` is returned.

## Steps once the blockers are cleared

1. Commit the changes and tag the commit, for example `staging-2026-12-xx`.
2. Confirm `git status` is clean.
3. Set `DEPLOY_HOST`, `DEPLOY_USER`, `DEPLOY_KEY` and `DEPLOY_KNOWN_HOSTS` only if they differ from the defaults in `scripts/deploy.js`.
4. Set `SITE_NOINDEX=true` on the server (see above).
5. Run `npm run deploy` from the project root.
6. Check: `curl -I https://<staging>/` shows the noindex header, `/robots.txt` disallows all, and the health checks in the script pass.
7. Log the tag, date and result in `planning/MEMORY.md` and `PROJECT_STATUS.md`.
