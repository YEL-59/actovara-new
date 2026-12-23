Written for: the client, a non-technical stakeholder who will check the staging site.

**Subject:** Actovara staging: first live update, connected to the API

Hello,

This is the first update where the staging site runs on the live API. Pages now load and save data through the backend, not fixed sample data. Everything is on staging with demo data only.

**What is live**
- The web app at https://www.actovara.com talks to the live backend.
- Sign-in works in a browser for all four demo accounts: Platform Admin, Org Admin, and two Managers. Each account lands on the page for its role.
- The team, properties, actions, certificates, settings and reports pages run on the backend.
- Public pages: sign-in, forgot password, and the robots and sitemap files.

**Security and access**
- The whole site runs on HTTPS. Plain http addresses redirect to https, and actovara.com redirects to www.actovara.com.
- Session cookies are Secure, HttpOnly and SameSite=Lax, so they are only sent over https and not readable by page scripts.
- Each demo account has its own password, and the old shared password no longer works.
- Permissions are enforced by the server. We tested a Manager account: it is blocked from inviting team members, viewing the full team list, and verifying actions. Those actions are for Org Admins only.
- Reset and invite links use https.

**Links and email**
- Invalid reset, invite, share, action and unsubscribe links now show a clear "not valid" message. Before, they showed a generic connection error.
- A read-only share link to a demo property works and shows the compliance summary, with an expiry date of 31 December 2026.
- We tested the email flow to a test mailbox: an invitation, an action link sent to an outside contact, and an "action assigned" email. All three were sent.

**API documentation (for review)**
- We produced an API access file listing all 58 endpoints, the roles that can use each one, and whether sign-in is needed. It doesn't include request and response details yet. We'll share it as a file, not a public link.

**Still open**
- **Favicon:** we need your approved logo file to replace the current icon.
- **Sample links:** the share link is ready. The action link and the unsubscribe page still need to be checked in a mailbox that you or the QA team can read.
- **Document-type redirect:** please confirm that the old document-type address now goes to Compliance types as expected.
- **Email delivery:** the test emails go through a test mailbox. We still need you to choose a production email provider.
- **Backups and malware scanning:** off-server backups and virus scanning on the server are not set up yet.

**What to check**
1. Open https://www.actovara.com/login and sign in with each account from the credentials list we sent separately.
2. Check that each role sees its own pages and can't open pages it shouldn't.
3. Open the share link we sent separately and check the property summary.
4. Tell us about anything that looks wrong, with the page address and the time.

Thank you,
[Your name]
Actovara
