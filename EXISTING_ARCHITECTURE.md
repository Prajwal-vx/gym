# Existing Architecture — IRONFORGE GYM

## 1. High-Level Architecture

IRONFORGE GYM is currently a **client-only static web application** with a lightweight Node.js local development server and built-in test runner.

```
┌────────────────────────────────────────────────────────────────────────────┐
│ Browser (Single Page: index.html + css/site.css)                           │
│                                                                            │
│  config.js ──┐                                                             │
│  security-utils.js ──┐                                                     │
│  data-store.js ──────┼──▶ member-service.js ──▶ members.js (UI layer)      │
│  app-logic.js ───────┼──▶ app.js (UI controller, admin, gallery, forms)    │
│                      │            │                                        │
│                      ▼            ▼                                        │
│              window.localStorage (all access via data-store.js, 10 keys)   │
└────────────────────────────────────────────────────────────────────────────┘
         │                                           │
         ▼ (External CDNs)                           ▼ (User Action)
  Google Fonts / Font Awesome / Unsplash      WhatsApp Web (wa.me)
```

`js/data-store.js`, `js/member-service.js`, `js/app-logic.js`, and `js/security-utils.js` are UMD/factory modules: they run without a DOM and export factories/functions via CommonJS for Node tests, while attaching globals in the browser. `tools/lint.mjs` enforces the script order.

---

## 2. Script Load Order & Global Dependencies

`index.html` loads seven classic (non-module) scripts in strict order at the bottom of `<body>`:

1. **`js/config.js`**: Defines `window.IRONFORGE_CONFIG` (frozen object with `gymWhatsApp`, `contactEmail`, `contactPhone`).
2. **`js/security-utils.js`**: UMD-style IIFE attaching helpers to `window` in the browser and exporting via `module.exports` in Node.js. Contains output encoding, input validation, CSV/tel sanitization, phone normalization, image magic-byte sniffing, PBKDF2 admin auth (`createAdminAuth`), PBKDF2 member password hashing (with bounded parameter validation), and 1RM/barbell plate math.
3. **`js/data-store.js`**: Single persistence boundary. Exports `STORAGE` (8 domain keys), `MAX_RECORDS = 200`, `createStore()` and globals `getData`, `saveData`, `replaceData`, `removeData`, `getObject`, `setObject`, `writeValue`, `getRawStorage`, `newId`. Handles unavailable storage, malformed JSON, quota failures, record caps, and optional toast notifications without assuming `showToast` exists.
4. **`js/member-service.js`**: DOM-free member domain service (`createMemberService`, browser global `MemberService`): seeding, registration/login (PBKDF2 + legacy plaintext migration), 12-hour session snapshots refreshed from the source member record, duplicate checks, plan switching, reminders, payments, 16-athlete class booking cap, and PR records. Returns structured `{ ok, code, message, member }` results; no rendering or toasts.
5. **`js/members.js`**: Thin member portal/admin UI and event layer over `MemberService`. Preserves existing global function names (`ensureMemberSeedData`, `getCurrentMember`, `setCurrentMember`, `getMemberByCredentials`, `getMemberStatus`, `saveMemberRecord`, `refreshAllMemberData`, `markMemberPaid`, `sendMemberReminder`, `switchMemberPlan`, `toggleMemberClassBooking`, `getSlotBookingCount`, `isMemberBooked`, `makeSlotKey`, `saveMemberPr`, `deleteMemberPr`, etc.) and renders the member dashboard, notifications, bookings, PRs, and admin member list (with escaped dynamic values).
6. **`js/app-logic.js`**: DOM-free pure application logic (`createAppLogic`, browser global `AppLogic`): core field validation, record builders for trial/inquiry/contact, macro/strength/billing calculations, CSV serialization with formula neutralization, next-class schedule lookup, and `FIELD_LIMITS` / `WEEKLY_CLASSES` constants.
7. **`js/app.js`**: UI controller and event wiring: navigation/scroll, modals/focus trap, forms via `AppLogic`, WhatsApp handoff, calculators, billing toggle, filters, admin auth/dashboard/pagination/CSV, photo upload/WebP optimization, lightbox/likes, hero live status, timetable updates, and single delegated click handler (`bindUiEvents`, including `[data-member-action]`).

---

## 3. Data Flow Traces

### A. Lead / Inquiry / Trial Submission
1. User submits `#contact-form`, `#trial-form`, or `#inquiry-form`.
2. `app.js` intercepts `submit`, runs `validateCoreFields()` delegating to `AppLogic.validateCoreFields()` (`js/app-logic.js`), then shapes the record with `AppLogic.buildTrialRecord` / `buildInquiryRecord` / `buildContactRecord`.
3. `saveData(STORAGE.trials | STORAGE.inquiries | STORAGE.messages, data)` prepends to `localStorage` through `js/data-store.js` (capped at 200).
4. Optional WhatsApp handoff opens `https://wa.me/<gymWhatsApp>?text=...`.

### B. Member Authentication & Portal
1. On `window.load`, `ensureMemberSeedData()` seeds `Aarav Sharma` if `ig_members` is empty.
2. User logs in via `#member-login-form` -> `handleMemberLogin()` -> `MemberService.getMemberByCredentials()` -> `verifyMemberPassword()` (PBKDF2-SHA256; legacy plaintext upgraded on success) -> `MemberService.setCurrentMember()` writes a 12-hour `ig_member_session` snapshot (no password) and reads refresh from `ig_members`.
3. `renderMemberDashboard()` un-hides `#memberDashboard`, renders pass, status, notifications, booked classes, and PRs (with escaped dynamic values), and calls `refreshTimetableUI()` to update timetable slot badges from a single bookings read.

### C. Staff Admin Dashboard
1. User clicks "Staff Admin" -> `openAdminPanel()` checks `AdminAuth.isProvisioned()`.
2. First run: `adminProvision()` derives PBKDF2-SHA256 (310k iterations) verifier into `ig_admin_verifier`; it refuses to overwrite an existing verifier.
3. Subsequent runs: `adminLogin()` verifies passcode with 5-attempt exponential lockout (`ig_admin_lock`); passcode changes require the current passcode via `AdminAuth.change()`.
4. On unlock, `loadAdminData()` renders paginated/searchable inquiries, trials, members, and uploaded photos.

---

## 4. Tooling & Serving Architecture

- **`tools/dev-server.mjs`**: Loopback-only (`127.0.0.1`) HTTP server serving an explicit `ALLOWED_FILES` whitelist with security headers (`X-Content-Type-Options`, `Referrer-Policy`, `X-Frame-Options`, `Content-Security-Policy`, `Permissions-Policy`). Serves `GET`/`HEAD` only (`405` otherwise), rejects malformed URI encodings (`400`), and serves the custom 404 page for unknown/encoded traversal paths.
- **`tools/static-performance.mjs`**: Negotiates `br` / `gzip` / `identity`, caches compressed buffers in memory keyed by `mtimeMs-size`, emits `ETag` and `Cache-Control`, and tracks rolling p95 request latency over 1,000 requests.
- **`tools/lint.mjs`**: Zero-dependency static quality gate run by `npm run lint`: syntax checks all `js/*.js` and `tools/*.mjs`, verifies `index.html` script order/asset existence/no inline scripts, CSP/inline-handler hygiene, storage boundary (`localStorage`/`sessionStorage` only in `js/data-store.js`), forbidden dynamic APIs, nginx `limit_req_zone` context, and dev-server whitelist coverage of index assets.
- **`deploy/nginx.conf.example`**: Production reverse-proxy template with TLS 1.2+, HSTS, full header CSP (including `frame-ancestors 'none'`), `limit_req_zone` at file scope (valid when included from `http {}`; still to be tested with `nginx -t` on the host), rate limiting (`30r/m`, burst 60), and 7-day static asset caching.
- **Tests (`npm test`, `npm run test:performance`)**: Node built-in test runner; 58 unit/domain/security tests plus 4 server/performance tests. `npm run verify` runs syntax check, lint, both suites.
- **CI (`.github/workflows/quality.yml`)**: Node 22/24 matrix running `npm run check`, `npm run lint`, `npm test`, `npm run test:performance`.
