# Auth and Public Link Contract (for QA)

Written for: QA testers checking sign-in, session and public links on the staging server.
Status: matches the code on branch `fresh-2026-12-15`. The full OpenAPI spec is not published (see the last section).

## 1. Base URL and origin

- API base: `https://www.actovara.com/api` (the nginx proxy sends `/api/` to the NestJS server).
- Web app: `https://www.actovara.com`. Plain `http://` requests get a 301 redirect to https (QA-001, done 2026-12-17).
- The API checks the `Origin` header on every state-changing request (POST, PUT, PATCH, DELETE). The origin must equal `APP_URL`. A request from another origin, or one with no `Origin`, gets **403** with `"This request came from another site."`

## 2. Auth endpoints

| Method | Path                        | Auth                          | Body / notes                                                                          |
| ------ | --------------------------- | ----------------------------- | ------------------------------------------------------------------------------------- |
| GET    | `/api/auth/csrf`            | none                          | Returns a CSRF token. Send it back as header `X-CSRF-Token` on POST/PUT/PATCH/DELETE. |
| POST   | `/api/auth/login`           | none, CSRF + Origin           | `{ "email", "password", "remember": boolean }`. Sets the session cookie.              |
| GET    | `/api/auth/me`              | session cookie                | Returns the signed-in user. 401 without a session.                                    |
| POST   | `/api/auth/logout`          | session cookie, CSRF + Origin | Clears the session cookie.                                                            |
| POST   | `/api/auth/forgot-password` | none, CSRF + Origin           | Always answers the same way, so it does not reveal whether an email exists.           |
| GET    | `/api/auth/tokens/:token`   | none                          | Checks a reset or invite token before the form is shown.                              |
| POST   | `/api/auth/reset-password`  | none, CSRF + Origin           | Token + new password.                                                                 |
| POST   | `/api/auth/accept-invite`   | none, CSRF + Origin           | Token + new password for an invited user.                                             |

### Session cookie

- Name: `actovara_session`.
- Flags: `HttpOnly; SameSite=Lax; Path=/`, plus `Secure`.
- `Secure` means browsers only store the cookie over **https**. The staging site is served over https, so the browser keeps the session.
- `remember: true` gives a long-lived cookie. `remember: false` (the default on the sign-in form since this fix) ends the cookie with the browser session.
- Rate limits and account lockout apply to `/auth/login`.

### Roles

- `platform_admin`, `org_admin`, `manager`. Each endpoint is guarded by role at the API level. For example, a manager calling the invite endpoint gets 403.

## 3. Response envelope

Success:

```json
{ "success": true, "statusCode": 200, "message": "...", "data": {} }
```

Error:

```json
{
  "success": false,
  "statusCode": 403,
  "message": "...",
  "errorSources": [],
  "requestId": "..."
}
```

`requestId` is the value to quote when reporting a bug. 5xx messages are generic on purpose.

## 4. Public token pages (QA-003)

These pages carry a secret token in the URL. They are served with `no-referrer` and `noindex` headers and are disallowed in `robots.txt`.

| Page            | Path pattern              | Purpose                                       |
| --------------- | ------------------------- | --------------------------------------------- |
| Share view      | `/share/<token>`          | Read-only share link for a property or report |
| External action | `/action-link/<token>`    | Action link for a non-user assignee           |
| Unsubscribe     | `/unsubscribe/<token>`    | Email notification opt-out                    |
| Reset password  | `/reset-password/<token>` | From the forgot-password email                |
| Accept invite   | `/accept-invite/<token>`  | From the invitation email                     |

Test links are created by the app and sent by email. Do **not** test with a made-up token such as `/x/sample-token`. That path does not exist and shows the 404 page. To get a real token on staging, use the sending flow in the app and read the link from the email (or from the outbox the staging team provides).

## 5. Public, search-engine and discovery files

- `/robots.txt` allows `/login` and `/forgot-password`. It disallows the API, app areas and token pages.
- `/sitemap.xml` lists `/login` and `/forgot-password` only.
- `/favicon.ico`, `/apple-touch-icon.png` and `/icon.png` are served from the web app.

## 6. Not published on purpose

`/api/docs`, `/docs` and similar paths return 404 on staging. The OpenAPI/Swagger UI is not exposed publicly, because it lists every internal route. Route-level detail is in `docs/08-api-contract.md`. Share that document with QA by file, not by public URL.

**Authorisation spec (QA-002):** `docs/openapi/actovara-api.json` is an OpenAPI 3.0 file with all 58 operations, their roles and auth rules, generated from the controllers by `node scripts/export-openapi.js`. Body schemas are not included. Hand it over as a file. Do not publish it on a URL.

## 7. Test accounts

Demo accounts are on staging only and are shared by the project lead through the QA handover. This document contains no passwords.
![1797490666314](image/QA_AUTH_CONTRACT/1797490666314.png)

New demo passwords (for the QA handover; keep them out of the repo and chat history)

Role Account Password
platform_admin daniel@actovara.example DsjUEHwXKddEPAvJHX9t
org_admin hannah.clarke@demolettings.example q7gXmg9mTtMLifsoyvq2
manager james.patel@demolettings.example DNGocbRdUywyMv8XNQHW
manager olivia.bennett@demolettings.example EX6GKbjgAAtvfXsAGVfS
