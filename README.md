# IRONFORGE GYM — Static Site

Single-page marketing site for a gym. **Pure static**: vanilla HTML/CSS/JS, no backend, no database, no runtime dependencies.

## Stack

| Layer | Technology |
|---|---|
| Frontend | Vanilla HTML5 / CSS3 / JavaScript (no framework, no build step) |
| Backend | None (static hosting only) |
| Database | None — "submissions" are stored in each visitor's browser `localStorage` |
| Auth | None server-side; admin dashboard is a local UI gate (see SECURITY.md) |
| Tests | Node built-in test runner (`node --test`), no test dependencies |

## Layout

```
index.html                  Single-page markup, metadata, and CSP
404.html                    Custom not-found page
css/site.css                Responsive site and component styles
assets/favicon.svg          Site icon
js/config.js                Public contact and WhatsApp settings
js/security-utils.js        DOM-free security core (validation, image checks,
                            PBKDF2 admin passcode, member password hashing)
js/data-store.js            Single browser persistence adapter (localStorage boundary)
js/member-service.js        DOM-free member domain service (accounts, sessions,
                            plans, payments, bookings, PRs)
js/members.js               Member portal/admin UI layer over MemberService
js/app-logic.js             DOM-free validation, calculators, CSV, schedule helpers
js/app.js                   Site UI controller, forms, modals, admin, gallery,
                            animations, and event wiring
tests/security.test.mjs     Security regression tests
tests/data-store.test.mjs   Storage adapter tests
tests/members.test.mjs      Member domain service tests
tests/app-logic.test.mjs    Pure application logic tests
tests/performance.test.mjs  Compression, caching, and dev-server tests
tools/dev-server.mjs        Loopback-only static server for local testing
tools/static-performance.mjs Compression cache and latency tracker
tools/lint.mjs              Zero-dependency static quality gate
deploy/nginx.conf.example   Hardened reverse-proxy/TLS config for real deployment
.github/workflows/quality.yml CI quality checks (Node 22/24)
SECURITY.md                 Threat model, security decisions, remaining risks
```

### Architecture

The site remains a pure static, classic-script application, refactored into
DOM-free modules that are unit-tested directly in Node: `js/data-store.js`
(central storage boundary), `js/member-service.js` (member business logic),
`js/app-logic.js` (validation/calculators/CSV/schedule), and
`js/security-utils.js` (escaping, validation, hashing). UI code in
`js/members.js` and `js/app.js` keeps the existing global function names and
markup behavior. `tools/lint.mjs` enforces the script load order and prevents
direct `localStorage` access outside `js/data-store.js`.

## Run

### Performance features

The local server negotiates Brotli and gzip, caches compressed responses in memory,
and sends cache validators for browser reuse. HTML is revalidated on each visit.
Request logs include duration and a rolling p95 for the last 1,000 requests.
The dashboard displays 20 records per page and delays search updates by 250 ms.
Gallery uploads may be converted to WebP when this reduces their size. Photo likes
are saved in the current browser only.

Run `npm run test:performance` to check compression, caching, latency calculations,
and the local server together. These features operate on the static site and its
browser-local data. The project has no shared API or database to paginate or query.
Production queues, Redis, distributed tracing, backups, and scaling require a shared
backend and deployment infrastructure.

```bash
npm run serve     # local server at http://127.0.0.1:8080 (loopback only)
```

or open `index.html` directly (all features work; `file://` is treated as a secure context by Chrome/Firefox, so WebCrypto is available).

## Test / check

```bash
npm test                  # security, storage, member domain, and app-logic tests
npm run test:performance  # static server, security headers, and compression tests
npm run check             # syntax-check all browser, tool, and server JavaScript files
npm run lint              # zero-dependency static quality gate (script order, CSP,
                          # storage boundary, dangerous APIs, nginx context, whitelists)
npm run verify            # check + lint + test + test:performance
```

CI (`.github/workflows/quality.yml`) runs `check`, `lint`, `test`, and
`test:performance` on Node 22 and 24. Current test suites: 58 unit/domain/security
tests + 4 server/performance tests. There is no browser end-to-end suite yet.

Dependency audit: the project declares **zero runtime/dev dependencies** (see `package.json`) — there is no supply-chain surface to audit. (`npm audit` on this machine fails with an environment-level `EALLOWSCRIPTS` policy error from the local npm configuration; it is unrelated to this project.)

This is a static demonstration, not a production membership system: authentication, PII storage, payments, uploads, backups, and monitoring require a server backend. See [SECURITY.md](SECURITY.md) before handling real member or payment data.

## Forms & where submissions go

Because the site is static, **form data never leaves the visitor's browser by itself** — it is saved in that browser's `localStorage` (visible only in the admin dashboard of that same browser, capped at 200 records per form). Each form therefore also offers **"Send via WhatsApp"**, which opens a prefilled chat to the gym's public number. Update the public contact values in `js/config.js` for the live gym.

For real lead capture, replace `js/data-store.js` with an API adapter and point form
submissions at server routes. Keep route handlers, validation, and persistence on
the server; never put credentials in `js/config.js`. A scalable API can begin with
`POST /api/v1/inquiries`, `POST /api/v1/trials`, `POST /api/v1/messages`, and
`GET /api/v1/admin/...` routes behind server-side authentication and rate limits.

## Admin dashboard

The "Admin" link in the footer opens a **local dashboard** (inquiries, trial bookings, members, photos) that shows only the current browser's stored records:

- On first use it asks you to **create a passcode** (min 8 chars). The passcode is never stored — only a random-salted PBKDF2-SHA256 verifier (310,000 iterations) in that browser's `localStorage`.
- 5 wrong attempts lock access with exponential backoff (30s → 15 min max).
- "Change passcode" (requires current one) and "Forgot passcode" (wipes local admin data — inquiries, trials, messages, photos — while keeping member accounts and class bookings; there is deliberately no backdoor) are built in.
- The dashboard re-locks whenever the panel is closed.

> **This passcode is UI friction, not a security boundary.** There is no server to protect. Do not store real secrets behind it. See SECURITY.md.

## Deployment checklist

Use HTTPS + hardened reverse-proxy headers (see `deploy/nginx.conf.example`):

- TLS 1.2+ only, HTTP→HTTPS redirect, HSTS
- Header-based CSP (adds `frame-ancestors`, which `<meta>` cannot express)
- `X-Content-Type-Options: nosniff`, `Referrer-Policy`, `Permissions-Policy`
- No directory listing, no indexes, large-body limits
- Update the public contact values in `js/config.js`
