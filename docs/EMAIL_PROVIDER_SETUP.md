# Production email: choose, buy and set up

Written for: the developer who sets up the live email service for Actovara.

Status: the app already sends email through any SMTP server. Only the server settings change. Today the server uses a test Gmail account, which must be replaced before real use.

## 1. What the app needs

The app sends these emails: invitations, password resets, action assignments, action links to outside contacts, share notices, and compliance reminders with unsubscribe links.

The app reads these settings from `backend/.env` on the server (see `backend/src/config/env.ts`):

| Setting | Example | Notes |
|---|---|---|
| `SMTP_HOST` | `smtp.provider.example` | Empty means no email is sent. |
| `SMTP_PORT` | `587` | 587 uses STARTTLS. 465 uses SSL from the start. |
| `SMTP_SECURE` | `false` | Use `true` only for port 465. |
| `SMTP_USER` | the SMTP username from the provider | |
| `SMTP_PASSWORD` | the SMTP password or API key from the provider | Secret. Never put it in the repo. |
| `SMTP_FROM` | `Actovara <no-reply@mail.actovara.com>` | Required when `SMTP_HOST` is set. Must use the verified sending domain. |

Note: the app does not yet receive bounce or complaint events from the provider. Check the provider's dashboard for those.

## 2. Choose a provider

Pick a transactional email service. These are the common options:

| Provider | Good for | Watch for |
|---|---|---|
| Postmark | Reliable delivery for app emails, simple setup | Keep transactional and marketing mail separate |
| Amazon SES | Low cost at volume, UK and EU regions | Starts in a sandbox. You must request production access first |
| SendGrid | Established, well documented | Check the current plan limits |
| Mailgun | Developer-friendly, EU region available | Check the current plan limits |
| Resend | Simple API and dashboard | Newer. Check the current plan limits |

Before you choose, check on the provider's own pricing page: free allowances, price per 1,000 emails, and any monthly minimum. Prices change, so this guide does not list them.

Recommendation: start with Postmark or Amazon SES. Choose a region in the UK or EU if the provider offers one, because the app holds compliance data about UK properties. Check that the provider offers a data processing agreement (DPA) and sign it if you need one.

## 3. Buy and sign up

1. Create the account with a company or project email address, not a personal Gmail.
2. Turn on two-factor authentication for the account.
3. Choose the region (UK or EU if available).
4. Add billing. Note who holds the account and where the invoices go.
5. Keep the account owner and the password in your team's password manager.

## 4. Add a sending domain

Send from a subdomain such as `mail.actovara.com`. This keeps the main domain's reputation separate.

1. In the provider's dashboard, add the domain `mail.actovara.com`.
2. The provider shows DNS records to add. You will normally add:
   - an SPF record (a TXT record on `mail.actovara.com`)
   - one or two DKIM records (usually CNAME or TXT records with names like `selector._domainkey.mail.actovara.com`)
   - a return-path or bounce domain record (usually a CNAME)
3. Add a DMARC record on `_dmarc.actovara.com`. Start with a monitoring policy:
   `v=DMARC1; p=none; rua=mailto:<a mailbox you read>`
   Move to `p=quarantine` only after the reports show no problems.
4. Wait for DNS to update, then press "verify" in the provider's dashboard. Verification can take up to a few hours.

Check the records from your computer:

```
nslookup -type=TXT mail.actovara.com
nslookup -type=TXT _dmarc.actovara.com
```

## 5. Create the SMTP credentials

1. In the provider's dashboard, create SMTP credentials (or an API key used as the SMTP password). Give them only the send permission.
2. Note the host, port, username and password. Do not paste them into chat, email or the repo.

## 6. Update the server

Edit `/opt/actovara/backend/.env` on the server. Back up the file first.

```
SMTP_HOST=<provider SMTP host>
SMTP_PORT=587
SMTP_SECURE=false
SMTP_USER=<provider SMTP username>
SMTP_PASSWORD=<provider SMTP password or key>
SMTP_FROM=Actovara <no-reply@mail.actovara.com>
```

Then:

1. Restart the API: `systemctl restart actovara-api`.
2. Check that it started: `systemctl is-active actovara-api`.
3. Remove the test Gmail values from `.env`. Revoke the Gmail app password used for testing in the Google account settings.

## 7. Test before you tell anyone

1. Invite a mailbox you own from Team. Confirm the email arrives, the link starts with https, and it is not in spam.
2. Run a reset password for that mailbox. Confirm the link works.
3. Send an action link to that mailbox. Confirm the link opens.
4. Check the headers of one email for `spf=pass`, `dkim=pass` and `dmarc=pass`. Most mail apps show these under "show original" or "view source".
5. Send a test to a third-party checker that scores your domain (for example mail-tester.com). Aim for a high score before go-live.
6. Check the delivery log in the app: the notification log should show `sent` for each email, and `failed` with an error where something went wrong.

## 8. Go-live checklist

- [ ] Provider account has two-factor authentication and is owned by a company address.
- [ ] Sending domain `mail.actovara.com` is verified.
- [ ] SPF, DKIM and DMARC pass in the headers.
- [ ] `SMTP_*` values are set on the server only, and the Gmail test values are removed.
- [ ] The API restarted and is healthy.
- [ ] Invite, reset, action link and reminder emails each arrived and their links work over https.
- [ ] Bounce and complaint alerts go to a mailbox someone reads.
- [ ] The provider's DPA is signed, and the region is recorded.
- [ ] The SMTP credentials are in the team password manager, not in chat or the repo.

## 9. If email stops working

- If `SMTP_HOST` is empty, the app sends nothing and the log shows `failed` ("No email provider is configured").
- A 5xx reply from the provider means the address or sender was refused. Check the sending domain and the address.
- A timeout or connection error means the host, port or firewall is wrong. Check the port is open from the server.
- After a credentials change, restart the API.
