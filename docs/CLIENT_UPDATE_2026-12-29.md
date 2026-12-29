**Subject:** Actovara: status update, server, email, domains and next steps

Hello Sardip,

Thank you for your message and for the review. This update answers each point in your list.

---

## 1. Deployment

- The application and the database are deployed to the VPS agreed for this project (the server at 206.162.244.42).
- The public site, the sign-in page and the backend API are all running on it.
- The latest changes, including the website content screen and the legal pages, are deployed. We will confirm the final version again after your review round.

## 2. Delivery and milestone

- The build work is complete.
- Delivery follows your review. If your review finds issues, we fix them and deliver the corrected version.
- We will confirm the delivery date in writing once the review round is closed.

## 3. What is included in the MVP

- Sign-in with four roles: Platform Admin, Organisation Admin, Manager and the other team roles.
- Properties, compliance actions, certificates, team management, settings and reports.
- Share links for read-only access and for outside contacts (view, comment, upload evidence or confirm).
- Invitations, password reset and action emails (email setup is described in section 4).
- A Website Content screen for the Platform Admin. It manages company details, the footer, the sign-in panel text, the logo and the five legal pages. You can change these yourself without a developer.
- Legal pages: privacy notice, terms of use, cookie notice, contact and support.

## 4. Email (production setup)

**What SMTP is:** SMTP is the standard way an application sends email. Our application connects to a mail service, gives it the message and the sender address, and the service delivers it to the recipient.

**Our choice: Resend.** Resend is a transactional email service. It sends the system emails (invitations, password resets, action notices and reminders) and keeps a delivery log. It is separate from any marketing email.

**How it will be set up:**
- A Resend account in the company's name, with two-factor sign-in.
- A sending subdomain, for example mail.actovara.com. Sending from a subdomain keeps the main domain's email reputation separate.
- Four DNS records added to the domain, which prove to receivers that the emails are genuine: SPF, DKIM (two records), and DMARC. Resend shows the exact values.
- The application settings on the server: the SMTP host (smtp.resend.com), port 465 (SSL) or 587 (STARTTLS), the username "resend", a password that is a Resend API key, and the sender address.

**What we need from you:**
- Confirm the sender address to use, for example no-reply@mail.actovara.com.
- Confirm who should own the Resend account (the company email address is recommended).
- Access to the DNS for actovara.com, or add the records yourself when we send them.

The API key is kept only on the server. It is never shared in email or documents.

## 5. Domain structure

| Address | Purpose |
|---|---|
| www.actovara.com | Public website: legal pages and the sign-in page |
| app.actovara.com | The signed-in application for users |
| backend.actovara.com | The API that the application uses |
| staging.actovara.com | Test copy for changes before they go live |

Current state: www and backend are set up. The app address still needs its DNS record added, and we will then enable its secure certificate. Please confirm this layout, or tell us your preferred layout before we add the record.

## 6. API documentation and testing

- The API documentation lists all endpoints, the roles that may use each one, and whether sign-in is needed.
- The automated backend tests pass. The latest run covered 8 test groups with 91 tests, all passing.
- We will send the test report and the API documentation file as attachments with the final delivery, not as public links.

## 7. Accounts and passwords

- The four demo accounts currently share one test password. This is for testing only.
- Before production, every account gets its own password. Each person receives their password through a secure link or in person, never in email or chat.
- All demo accounts are removed at production go-live, unless you tell us to keep one for training.

## 8. Still needed from you

1. Company legal name, registered address, support email and phone number.
2. The final logo file (PNG or WebP). We will also use it for the browser icon.
3. The legal text: review of the privacy notice, terms, cookie notice and contact page. A solicitor review is recommended before go-live.
4. The cookie list and the data retention periods.
5. Confirmation of the domain layout and the sender address (section 4 and section 5).

## 9. Next steps

1. You review the site and send us any mismatches in one list, with the page, what you expected and what you saw. A screenshot helps.
2. We fix the list, deploy a new version to the staging copy and let you know when it is ready to test.
3. Once you approve, we set up individual passwords, the production email and the final domain, then deliver.

Thank you,

The Actovara development team
