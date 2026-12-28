# Security Audit — IRONFORGE GYM

**Audit Date:** 2026-12-28
**Reference Standard:** OWASP Top 10 (2021) and OWASP ASVS (client-side/static context)
**Scope note:** Findings below record the pre-refactoring baseline and current disposition. This is a source review, not a penetration test or production certification.

---

## 1. Existing Security Strengths

The codebase has already undergone a prior security hardening pass (documented in `SECURITY.md`) with strong foundations:
- **Strict CSP (`index.html`)**: `default-src 'self'; script-src 'self'; object-src 'none'; frame-src 'none'; base-uri 'self'; form-action 'self'` — zero `unsafe-inline` scripts/styles and zero inline `on*` event handlers (regression-tested in `tests/security.test.mjs`).
- **Admin Passcode Cryptography (`js/security-utils.js`)**: Random 16-byte salt + PBKDF2-HMAC-SHA256 (310,000 iterations) via WebCrypto, constant-time comparison (`timingSafeEqual`), 5-attempt exponential lockout (30s to 15m), legacy leaked passcode denylist. Stored verifier parameters (iteration count 1,000–2,000,000, 16-byte salt, 32-byte hash) are validated before use so tampered localStorage fails closed.
- **Member Password Hashing (`js/security-utils.js`)**: PBKDF2-HMAC-SHA256 (260,000 iterations) with random 16-byte salt, bounded iterations/base64 decoding and password length limits (max 1,024 for hashing, 256 in the member form/domain).
- **Upload Hardening (`js/app.js`, `js/security-utils.js`)**: Magic-byte sniffing (`png`, `jpeg`, `gif`, `webp`), SVG excluded, 5 MB file limit, 20-photo cap, DOM-API rendering (`createElement`/`setAttribute`/`textContent`) for uploaded photos.
- **CSV & URI Sanitization (`js/security-utils.js`)**: `sanitizeCsvCell()` neutralizes formula injection (CWE-1236); `sanitizeTel()` strips non-phone characters.
- **Dev Server Hardening (`tools/dev-server.mjs`)**: Binds to `127.0.0.1` only, explicit `ALLOWED_FILES` whitelist, security headers.

---

## 2. Security Vulnerabilities & Gaps Found

### SEC-01 [Mitigated for accidental UI use; not production authorization] Admin-Only Functions & Actions
- **Location:** `js/app.js:689`, `js/app.js:882-907`, `js/members.js:298-325`
- **Baseline finding:** Those operations did not check the dashboard state.
- **Current disposition:** Admin actions now check `adminUnlocked`, member payment/reminder handlers are gated, and the self-payment UI action is removed. `adminProvision()` refuses to overwrite an existing verifier (changes must go through authenticated `AdminAuth.change()`), and "Forgot passcode" (`adminResetAccess`) now clears only admin data keys (inquiries, trials, messages, photos) instead of every `STORAGE` key, preserving member accounts and bookings. `[data-member-action]` handling was folded into the single `bindUiEvents()` delegation. This only blocks accidental invocation through the normal UI. Browser users can alter code and localStorage; it is not a security boundary for real data.

### SEC-02 [Resolved in the demo UI; production payments remain unimplemented] Self-Service Payment Bypass
- **Location:** `index.html:911`, `js/app.js:1387`, `js/members.js:312-325`
- **Finding:** The Member Portal exposes `<button data-action="member-pay-self">Mark as paid</button>`, which invokes `markMemberPaid(getCurrentMember()?.id)` without any payment verification or admin authorization.
- **Current disposition:** Removed from the member portal and gated the local mark-paid function as an admin dashboard action. No real payment processing exists. A backend must update membership only after verified payment events.

### SEC-03 [Resolved for the local demo] Plaintext Password Fallback & Unmigrated Legacy Passwords
- **Location:** `js/members.js:25-31`, `js/members.js:103-110`
- **Current disposition:** Seed creation now fails closed if hashing fails. A matching legacy local demo password is upgraded to PBKDF2 on successful login. Password records remain user-controlled browser data and do not provide production identity security.

### SEC-04 [Resolved] Admin Change-Passcode Uses `window.prompt()`
- **Location:** `js/app.js:718-727`
- **Current disposition:** Replaced with masked password inputs inside the dashboard and clear the fields after submission, cancellation, or dashboard lock.

### SEC-05 [Resolved] `404.html` CSP & `dev-server.mjs` Header Parity Gaps
- **Location:** `404.html:8`, `tools/dev-server.mjs:31-36`
- **Finding:**
  1. `404.html` `<meta>` CSP omits `connect-src 'self'` and `form-action 'self'` (both present in `index.html`).
  2. `tools/dev-server.mjs` does not send a `Content-Security-Policy` HTTP response header (unlike `deploy/nginx.conf.example`), so `frame-ancestors 'none'` is not enforced during local testing.
  3. `tools/dev-server.mjs:67` checks `absPath.startsWith(ROOT)` without a trailing `path.sep` (safe today only because `ALLOWED_FILES` is an exact `Map`, but brittle if ever extended).
- **Current disposition:** 404 meta policy now includes `connect-src` and `form-action`; the local server sends a CSP response header and checks a path-separator boundary. It also sends `Permissions-Policy`, rejects non-GET/HEAD requests with `405` (`Allow: GET, HEAD`), returns `400` for malformed URI decoding, and keeps `HEAD` bodies empty; `tests/performance.test.mjs` covers these server paths.

### SEC-06 [Partially resolved] Missing `maxlength` Attributes & Numeric Bounds on Inputs
- **Location:** `index.html`, `js/app.js:407-417`
- **Finding:** Most form inputs (`#cf-name`, `#cf-message`, `#trial-note`, `#inq-note`, `#new-member-name`, etc.) lack HTML `maxlength` attributes, and `calculateMacros()` does not clamp extreme numeric values (`age`, `weight`, `height`).
- **Current disposition:** Added `maxlength` to contact/trial/inquiry name, phone and email fields, and member email/phone/password inputs; length clamping still occurs in JS. Calculator values are clamped in `js/app-logic.js`. Some note/select fields rely on JS clamping; all server-bound data still needs server-side validation when a backend exists.

### SEC-07 [Partially resolved] Client-Side Tampering & Missing Session Expiry
- **Location:** `js/security-utils.js:295-320`
- **Finding:** Because `ig_admin_lock` is stored in `localStorage`, a user with DevTools access can clear it (inherent to static client-side architecture, documented in `SECURITY.md`). Additionally, `ig_member_session` has no expiration timestamp.
- **Current disposition:** Member session snapshots expire after 12 hours and are checked against the local member list. LocalStorage tampering remains inherent and this is not a trusted session.

### SEC-08 [Resolved] `SECURITY.md` Accuracy
- **Location:** `SECURITY.md:74`, `README.md:45`
- **Current disposition:** Updated the security notes to describe the current strict CSP and the actual test limitations.

### SEC-09 [Resolved] Stored `innerHTML` IDs/dates in member views & CSV whitespace padding
- **Location:** `js/members.js`, `js/security-utils.js`, `js/app-logic.js`
- **Current disposition:** Member/PR IDs and date strings interpolated into admin/member templates are escaped before insertion. `sanitizeCsvCell` also neutralizes formula triggers preceded by leading whitespace (e.g., `" =1+1"`). All Web Storage access is routed through `js/data-store.js`, enforced by `tools/lint.mjs`.

## Production blockers

- LocalStorage, client-side passcodes, and UI booleans cannot protect real member data. Implement server-side identity and authorization before using these features operationally.
- Form submissions do not reach the gym unless the visitor explicitly completes the WhatsApp handoff.
- Payment status is local demo state. No payment provider or server verification exists.
- There is no server-side file upload, malware scanning, rate limiting, audit log, or persistent shared storage.
- `deploy/nginx.conf.example` now declares `limit_req_zone` at file scope before `server {}` (valid when included from `http {}`), but the example has not been validated with `nginx -t` on the target host; operators must do that before use.
