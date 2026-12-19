# Manual upload to staging: line-by-line runbook

Run these on a CLEAN device only. Never on the PC where the malware was found (2026-12-09 and 2026-12-19).
Contains no secrets. Keys stay on the clean device. Passwords stay in your password manager.

Do not start until every gate in section 0 is ticked. If a gate fails, stop and fix it first.

---

## 0. Gates (all must pass)

- [ ] **G1. Clean device.** The device was freshly set up, or fully scanned with a current antivirus, and has no `npm` or Node files from the infected PC.
- [ ] **G2. Passwords rotated from a clean device:** GitHub, email, DNS panel, and the server root password. Password login to the server is off.
- [ ] **G3. New SSH key** generated on the clean device, public half added to the server, old key removed from the server's `authorized_keys`.
- [ ] **G4. DNS:** `staging.actovara.com` resolves to `206.162.244.42`. Check with the step in section 1.
- [ ] **G5. Release rebuilt on the clean device** from a trusted copy of the repo, not copied from the infected PC.

---

## 1. Check DNS (G4)

```bash
nslookup staging.actovara.com
```
Expect: `Address: 206.162.244.42`. If it says "Non-existent domain", stop: add the A record first.

---

## 2. Check the release archive (G5)

```bash
sha256sum actovara-release.tgz
```
Compare with the checksum you record for the clean-device build. The Dec 19 archive from the infected PC is **not valid** for this upload.

---

## 3. Extract the release into a new folder

```bash
mkdir -p ~/actovara-release
tar -xzf actovara-release.tgz -C ~/actovara-release
cd ~/actovara-release
```

---

## 4. Pin the server host key

Get the host key fingerprint from your hosting provider's control panel, then compare:

```bash
ssh-keyscan -t ed25519 206.162.244.42 > ~/.ssh/actovara_known_hosts
ssh-keygen -lf ~/.ssh/actovara_known_hosts
```
Stop if the fingerprint does not match the provider's panel.

---

## 5. Log in with the new key (test only)

```bash
ssh -i ~/.ssh/actovara_deploy_new -o IdentitiesOnly=yes root@206.162.244.42 "echo login-ok"
```
Expect: `login-ok`. If it asks for a password, G2 or G3 is not done. Stop.

---

## 6. Set the staging settings on the server

Check the file first:

```bash
ssh -i ~/.ssh/actovara_deploy_new root@206.162.244.42 \
  "grep -E 'SITE_NOINDEX|NEXT_PUBLIC_SITE_URL' /opt/actovara/frontend/.env.production.local || echo 'no lines yet'"
```

If you see `no lines yet`, add both lines:

```bash
ssh -i ~/.ssh/actovara_deploy_new root@206.162.244.42 \
  "printf 'SITE_NOINDEX=true\nNEXT_PUBLIC_SITE_URL=https://staging.actovara.com\n' >> /opt/actovara/frontend/.env.production.local"
```

If one line already exists, edit it by hand on the server. Do not add a second copy.

---

## 7. Deploy

```bash
cd ~/actovara-release
DEPLOY_HOST=206.162.244.42 \
DEPLOY_USER=root \
DEPLOY_KEY=~/.ssh/actovara_deploy_new \
DEPLOY_KNOWN_HOSTS=~/.ssh/actovara_known_hosts \
npm run deploy
```
Stop on any error. The script stops at the first failure and does not restart services.

---

## 8. Check the result

```bash
curl -I https://staging.actovara.com/ | grep -i x-robots-tag
curl -s https://staging.actovara.com/robots.txt
```
Expect:
- `X-Robots-Tag: noindex, nofollow, noarchive`
- `Disallow: /`

If the HTTPS certificate is missing, step 8 fails. Issue the certificate on the server first (Let's Encrypt for `staging.actovara.com`).

---

## 9. Record it

Write the date, the release checksum, and the result in `planning/MEMORY.md` and `PROJECT_STATUS.md`.
