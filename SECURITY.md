# SECURITY.md

Security model, audit decisions, and remaining risks for this site.

## 1. Application model & trust boundaries

Fully static site — no server, no database, no runtime dependencies. Every
"attack surface" that requires a backend (SQLi, SSRF, CSRF, IDOR, command
injection, webhooks, payments) is structurally absent. The real boundaries are:

```
Visitor input → localStorage → rendered back into the admin dashboard
Uploaded file → FileReader data URL → <img> in admin photo grid
Third-party CDNs (fonts, icons, stock photos) → page integrity
```

All three are treated as untrusted (see fixes below).

## 2. Security decisions & rationale

### 2.1 The removed default admin password (was CRITICAL)
The original code shipped a plaintext password in `app.js`, compared
client-side, printed it to the browser console for every visitor, **and**
revealed it in the failure toast. Anyone could "become admin" instantly, and
the credential risked reuse elsewhere.

**Fix:** no credential ships in source anymore. The admin passcode is
provisioned on first use in a given browser and stored only as a
random-salted PBKDF2-SHA256 verifier (310k iterations, WebCrypto — no custom
crypto). Wrong attempts trigger exponential lockout. The previously leaked
default is on a permanent denylist.

**Honest limits:** client-side gating is *not* access control. The dashboard
only ever shows the current browser's `localStorage`, so there is nothing
cross-user to protect. Treat the passcode as anti-shoulder-surfing friction on
shared staff machines, nothing more.

### 2.2 Stored XSS via the admin photo grid (was HIGH)
Uploaded filenames were interpolated unescaped into `alt="${p.name}"` inside
an `innerHTML` template — a file named `"><img src=x onerror=...>.png`
executed attacker script in the dashboard. `p.src` was also unvalidated.

**Fix:** the photo grid is rebuilt exclusively with DOM APIs
(`createElement`/`textContent`/`setAttribute`) so attribute injection is
structurally impossible; `src` must pass a raster-image data-URL allowlist
(SVG deliberately excluded); uploads are verified by magic bytes (not
name/MIME), capped at 5 MB and 20 photos; quota errors are surfaced instead of
silently failing. Inquiries/trials were already escaped via `escapeHtml()` —
covered by regression tests.

### 2.3 Member passwords stored in plaintext (was CRITICAL)
Member passwords were stored unencrypted in localStorage (`password: 'ironforge123'`).
Any script running in the same origin (including malicious extensions or XSS)
could read these passwords directly. This is a severe security vulnerability.

**Fix:** PBKDF2-SHA256 password hashing (260,000 iterations, WebCrypto) is used for
new accounts and the demo account. Existing plaintext local demo records are upgraded
after successful login; seed creation fails closed if WebCrypto is unavailable. Member
sessions expire after 12 hours and are checked against the local member list. These
controls improve the demo but do not provide production authentication: users control
their browser storage and JavaScript environment. A real service needs server-side
password hashing (Argon2id or bcrypt), authentication, and session revocation.

### 2.4 Deceptive submission flow (business-logic finding)
Forms claimed "our team will contact you within 2 hours" while the data never
left the visitor's browser — the gym received nothing. Sensitive answers
(health conditions) also sat in `localStorage` indefinitely.

**Fix (within static constraints):** every form gained an explicit
"Send via WhatsApp" action that hands the validated submission to the gym's
number, so the promise is actually fulfillable. Local storage is capped (200
records/form) and "Reset local admin data" wipes inquiries, trials, messages,
and photos on request (member accounts and class bookings are kept). All
storage access goes through `js/data-store.js`, enforced by `tools/lint.mjs`.
**Proper fix:** add a backend (see §4).

### 2.5 Hardening added
- **CSP** via `<meta>` and the local server response header: `default-src 'self'`,
  no `object`, no frames, `base-uri 'self'`, `form-action 'self'`, tight `img-src`
  (`self`, `data:`, Unsplash), and no inline script/style. The production proxy
  should additionally set `frame-ancestors 'none'` (impossible in `<meta>`).
- **SRI** on the Font Awesome CDN asset (Google Fonts CSS cannot be pinned —
  dynamic per-UA response; acceptable: it is style/font only under CSP).
- **Input validation**: bounded lengths, email/phone allowlists (CRLF-safe),
  clamped every stored field, corrupted-`localStorage` fail-safe.
- **Cookie/session/sessionStorage**: N/A — the site holds no credentials.
- **Stored crypto parameters**: PBKDF2 iteration counts, salt/hash base64 lengths,
  password length upper bounds, and CSV leading-whitespace formula triggers are
  validated before use, so tampered `localStorage` verifiers fail closed instead
  of causing unbounded derivation or weak verification.

## 3. Verified attack paths (regression-tested)

`npm test` covers: XSS payload escaping, email/phone injection
(including CRLF header-injection shapes), data-URL/SVG/JS-URI rejections,
magic-byte sniffing (PNG/JPEG/GIF/WebP accept, SVG/EXE reject), PBKDF2
provisioning (no plaintext at rest, unique salts, policy enforcement
including the leaked default), lockout semantics (correct passcode refused
while locked), change-passcode authorization, reset fail-safety, corrupted/tampered
storage and PBKDF2 parameter validation, member password hashing
(PBKDF2-SHA256 with timing-safe verification), CSV whitespace formula padding,
the central storage adapter (quota/malformed/unavailable handling), DOM-free
member domain flows (seed, register, login/legacy upgrade, 12h session expiry,
plans, reminders, payments, 16-athlete booking cap, PR CRUD, storage failure
paths), and pure app logic (validation, calculators, CSV, next class).
`npm run test:performance` additionally checks dev-server compression/caching,
security headers, GET/HEAD-only handling, 404/400/traversal responses, and
script whitelist coverage. `tools/lint.mjs` enforces script order, the storage
boundary, and absence of inline scripts/handlers and dangerous dynamic APIs.
These are unit, domain, and static/server regression checks; the app has no
browser end-to-end suite.

## 4. Remaining risks / manual actions

1. **No backend** — the structural limitation. For real lead capture and real
   admin security, add a small server-side endpoint (hosted form service,
   serverless function, or your own API) with server-side validation, rate
   limiting, spam protection (honeypot + delay), and an access-controlled
   admin area. The WhatsApp handoff is a stopgap, not a system of record.
2. **PII/health data in localStorage** — if the gym keeps using the local
   flow, disclose it on the page (privacy notice) and honor deletion requests
   (the "Reset local admin data" and browser clearing are the mechanisms).
3. **Rotate anything the old password touched.** The default was public in
   page source and git history — treat it as burned wherever it was reused.
4. **Deployment hardening** — apply `deploy/nginx.conf.example` (TLS, HSTS,
   header CSP with `frame-ancestors`, `nosniff`, `Permissions-Policy`), keep
   the origin private, and enable backups/monitoring at the host.
5. **Third-party availability** — fonts/icons/Unsplash load from CDNs;
   if availability matters, self-host these assets.
