# ADR-0013: Admin-managed local accounts, no SSO
- Status: Accepted
- Date: 2026-11-04
- Deciders: Product owner, engineering team
- Supersedes: the optional Microsoft Entra ID (Office 365) login of ADR-0001 / ADR-0002 (`AUTH_PROVIDER=entra`)

## Context
The first plan kept Microsoft 365 single sign-on as an optional adapter. The product owner decided that the app will **not use
any SSO**: an administrator creates every user by hand, with an `@innovogroup.com` e-mail address, and the system generates the
password. (The Entra ID app registration for **SharePoint sync**, ADR-0008, is unrelated: it is a server-to-server read
permission, not a user login, and stays.)

## Decision
- **Local accounts only.** No `AuthProvider` adapter for Entra / OIDC; `AUTH_PROVIDER` is removed. Login = e-mail + password,
  session in an httpOnly cookie, RBAC guard per route (unchanged).
- **Admin creates users** (permission `user:manage`): e-mail, name, role, projects. No self sign-up.
- **Allowed domain:** the e-mail must end with `@` + `ALLOWED_EMAIL_DOMAIN` (default `innovogroup.com`, compared
  case-insensitively); otherwise `EMAIL_DOMAIN_NOT_ALLOWED`. The domain is configuration, not a constant (CONTRIBUTING.md 4.7).
- **Random password:** the server generates a cryptographically random password (≥ 16 characters) and returns it **once** in
  the create / reset response so the admin can pass it on. Only an argon2 hash is stored; the password is never logged,
  e-mailed or shown again.
- **First login:** `mustChangePassword = true` until the user sets a new password (team default, to confirm).
- **Reset:** no self-service "forgot password"; an admin resets, which generates a new random password (shown once) and sets
  `mustChangePassword` again. Admins can also change the role and disable a user (disabled users cannot log in; their history
  stays).
- **Protection:** 5 failed logins → account locked for 15 minutes (`ACCOUNT_LOCKED`); password policy for user-chosen
  passwords: ≥ 12 characters.
- **First admin:** created by a seed / CLI command at installation with a generated password printed once to the console.

## Consequences
+ No dependency on IT for user login; works the same on-prem and on Azure.
+ One less adapter to build, test and secure.
− Users have one more password; password resets go through an admin.
− The admin must pass the temporary password on through a safe channel (in person, Teams message).

## Amendment A1 (2026-11-25): no e-mail at all (D62), strong passwords (D61)
**Context.** The product owner decided that the app sends **no e-mail** (D62): the e-mail address is only the sign-in name;
company mail stays in Outlook, independent of the app. Every password a user sets must be strong (D61).

**Decision.**
1. **No e-mail.** The API has no SMTP client, no `SMTP_*` / `SMTP_DISABLED` setting and no `notifications` module. The
   e-mail address stays the unique sign-in name and must still be on `ALLOWED_EMAIL_DOMAIN`; it is never written to.
2. **Temporary passwords are shown once on screen** (create user, admin reset; the first admin and `admin:reset` print it
   once on the console) and the admin passes them on in person or by Teams. Nothing is e-mailed; there is still no
   self-service "forgot password".
3. **Password rule (D61)**, one rule in `packages/contracts` (`password.ts`) for the API, the mock and the web checklist:
   12 to 200 characters, a letter, a digit, a special character, not a common password, not containing the e-mail name
   (its local part or a part of it of 3+ characters), different from the current one. A failure is 422
   `PASSWORD_TOO_WEAK` with `failedRules`. Generated temporary passwords (20 characters, one of each character class,
   cryptographically random) always meet it; this replaces "password policy: ≥ 12 characters" above.
4. The notices that used to be planned as e-mails are shown in the app to admins (D62): failed and held syncs on the Import
   page (`GET /imports/attention`), ended months not closed (`GET /months/awaiting-close`); overdue stays on the dashboard
   and register.

**Consequences.**
+ Nothing to configure or ask IT for (no SMTP relay, no sender address); no mail can leak a password.
− Admins only learn about a failed sync or an open month when they open the app.
