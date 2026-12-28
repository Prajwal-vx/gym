# Codebase Audit — IRONFORGE GYM

**Audit Date:** 2026-12-28
**Scope:** Complete pre-refactoring inspection of `D:\Progress\gym`, including all project files and working-tree artifacts

> **Historical baseline:** File sizes, line numbers, and findings below describe the project **before** the remediation pass. Completed changes and current status are tracked in `TECHNICAL_DEBT.md`, `SECURITY_AUDIT.md`, `EXISTING_ARCHITECTURE.md`, and `PRODUCTION_READINESS.md`.

---

## 1. Project Structure

```

The four audit documents were already present as untracked working-tree files. They are retained and corrected as part of this work. No `AGENTS.md` instructions existed at audit time; a CI quality workflow (`.github/workflows/quality.yml`) was added afterward.
d:\Progress\gym\
├── 404.html                      (24 lines, 1,217 bytes)   Custom 404 page
├── index.html                    (1,278 lines, 85,681 bytes) Single-page application markup
├── package.json                  (15 lines, 602 bytes)      Project metadata & npm scripts
├── README.md                     (95 lines, 5,207 bytes)    Project overview & run instructions
├── SECURITY.md                   (113 lines, 6,336 bytes)   Threat model & security notes
├── assets/
│   └── favicon.svg               (224 bytes)                SVG site icon
├── css/
│   └── site.css                  (1,858 lines, 61,515 bytes) Monolithic stylesheet
├── deploy/
│   └── nginx.conf.example        (75 lines, 3,754 bytes)    Example hardened Nginx config
├── js/
│   ├── app.js                    (1,513 lines, 62,417 bytes) Monolithic UI, forms, calculators, admin, gallery
│   ├── config.js                 (6 lines, 229 bytes)       Public frozen contact config
│   ├── data-store.js             (37 lines, 1,101 bytes)    localStorage persistence adapter
│   ├── members.js                (606 lines, 24,096 bytes)  Member auth, bookings, PRs, admin member list
│   └── security-utils.js         (479 lines, 18,820 bytes)  DOM-free validation, crypto, plate/1RM helpers
├── tests/
│   ├── performance.test.mjs      (61 lines, 2,848 bytes)    Dev server & compression tests (4 tests)
│   └── security.test.mjs         (353 lines, 14,320 bytes)  Security & helper unit tests (30 tests)
└── tools/
    ├── dev-server.mjs            (100 lines, 4,532 bytes)   Loopback-only HTTP static server
    └── static-performance.mjs    (49 lines, 1,927 bytes)    Brotli/gzip cache & rolling p95 latency
```

---

## 2. Technology Stack & Dependencies

| Layer | Technology | Details |
|---|---|---|
| Markup | HTML5 | Single-page site (`index.html`) + `404.html`, strict `<meta>` CSP |
| Styling | Vanilla CSS3 | Single file (`css/site.css`, 1,858 lines) using CSS custom properties |
| Frontend JS | Vanilla ES2020+ | 5 browser scripts loaded sequentially via `<script>` tags; no bundler/transpiler |
| Runtime Dependencies | **Zero** | `package.json` declares no `dependencies` or `devDependencies` |
| External CDNs | Google Fonts, Font Awesome 6.5.0, Unsplash | Fonts (`Bebas Neue`, `Inter`, `Oswald`), icons (with SRI), stock photography |
| Dev/Test Tooling | Node.js `>=18` | Built-in `node --test`, `node --check`, `node:http`, `node:zlib` |
| Deployment Target | Static Web Server / Nginx | `deploy/nginx.conf.example` |

---

## 3. Frontend-to-Backend & Storage Communication

There is **no backend server** and **no database**. All state is persisted locally in the visitor's browser `localStorage` via `STORAGE` keys defined in `js/data-store.js` (and ad-hoc keys in other files):

| Storage Key | Defined In | Purpose | Record Cap |
|---|---|---|---|
| `ig_inquiries` | `js/data-store.js` | Membership inquiry modal submissions | 200 |
| `ig_trials` | `js/data-store.js` | Free trial modal submissions | 200 |
| `ig_messages` | `js/data-store.js` | Contact form messages | 200 |
| `ig_photos` | `js/data-store.js` | Admin-uploaded gallery photos (base64 data URLs) | 20 |
| `ig_members` | `js/data-store.js` | Member accounts, notifications, and PRs | Unbounded |
| `ig_member_session` | `js/data-store.js` | Active logged-in member snapshot | 1 object |
| `ig_class_bookings` | `js/data-store.js` | Member class slot reservations (16-athlete cap/slot) | 200 |
| `ig_photo_likes` | `js/app.js` (inline string) | Visitor photo likes map | Unbounded |
| `ig_admin_verifier` | `js/security-utils.js` | PBKDF2-SHA256 admin passcode verifier | 1 object |
| `ig_admin_lock` | `js/security-utils.js` | Admin failed-attempt counter & lockout timestamp | 1 object |

External outbound communication is limited to:
- **WhatsApp Handoff**: `window.open('https://wa.me/...')` with URL-encoded form data (`js/app.js`).
- **Mailto / Tel Links**: Standard `mailto:` and `tel:` links populated from `window.IRONFORGE_CONFIG`.

---

## 4. Database Schema & Relationships (Client-Side)

Because persistence is `localStorage` JSON arrays, there are no foreign-key constraints or migrations:
- **Member (`ig_members`)**: `{ id, name, email, phone, plan, password: { v, alg, iterations, saltB64, hashB64 }, amount, lastPaymentDate, nextDueDate, createdAt, notifications[], prs[] }`
- **Class Booking (`ig_class_bookings`)**: `{ id, memberId, slotKey, day, time, program, bookedAt }` — soft-linked to `member.id` via `memberId` and timetable DOM cells via `slotKey` (`${day}|${time}|${program}`).
- **Inquiry / Trial / Message**: Flat JSON objects with `id: Date.now()` and `timestamp: new Date().toLocaleString()`.

---

## 5. Mock Data & Fake / Simulated Functionality

1. **Seeded Demo Member (`js/members.js:ensureMemberSeedData`)**: Automatically inserts a demo member (`Aarav Sharma`, `member@ironforge.in`, password `ironforge123`, plan `Elite`, 3 PRs) into `localStorage` on page load if `ig_members` is empty. Displayed in `index.html` with a "Fill Demo" button.
2. **Self-Service "Mark as Paid" (Resolved)**: The Member Portal previously exposed `data-action="member-pay-self"`, which called `markMemberPaid(getCurrentMember()?.id)` without payment or staff authorization. The action was removed and mark-paid is now an admin-gated dashboard action only.
3. **Hardcoded Weekly Schedule Data (`js/app.js:updateHeroFloorStatus`)**: `weeklyClasses` is hardcoded in JS and duplicates the HTML `#schedule` table in `index.html`.
4. **Local-Only Form Persistence**: Contact, Trial, and Inquiry forms still save only to the visitor's own `localStorage`; real delivery depends on the user clicking "Send via WhatsApp". A backend remains a production prerequisite.

---

## 6. Oversized Files & Tightly Coupled Modules

> **Remediation update:** Pure calculators/validation/CSV/schedule logic moved to `js/app-logic.js`; member domain logic moved to `js/member-service.js`; storage moved behind `js/data-store.js`; `js/members.js` is now a thin UI/event layer over `MemberService`. `js/app.js` remains the DOM controller.

- **`js/app.js` (1,513 lines baseline)**: Mixed 12+ unrelated concerns (scroll spy, modals/focus trap, form validation, WhatsApp handoff, 3 fitness calculators, billing toggle, schedule/gallery filters, admin auth/dashboard/pagination/CSV, photo upload/WebP optimization, lightbox/likes, hero live status, and global event binding).
- **`js/members.js` (606 lines baseline)**: Mixed data access (`localStorage` reads/writes), authentication, membership business logic, class booking logic, PR tracking, member dashboard DOM rendering, and admin member-list DOM rendering.
- **Global Scope Coupling**: Scripts communicate via implicit globals (`showToast`, `closeModal`, `lastModalTrigger`, `adminPage`, `refreshTimetableUI`, `getCurrentMember`, `getData`, `saveData`, `STORAGE`). `js/data-store.js` calls `showToast()` which is not defined until `js/app.js` loads.
- **`index.html` (1,278 lines)** & **`css/site.css` (1,858 lines)**: Large single files, though clean and well-sectioned.

---

## 7. Duplicated & Unnecessary Code (Baseline; resolved unless noted)

1. **Bypassed `data-store.js`:** `js/members.js` and `js/app.js` frequently call `localStorage.getItem` / `localStorage.setItem` / `localStorage.removeItem` directly instead of using `data-store.js`, losing `try/catch` error handling.
2. **Duplicated Phone Normalization**: `String(...).replace(/[^0-9]/g, '')` is repeated in `js/members.js` (4 places), `js/app.js` (3 places), and `js/security-utils.js` (`sanitizeTel`).
3. **Event Listener Placement**: Admin member actions have a separate top-level delegated click listener in `js/app.js`, outside the main `bindUiEvents()` delegation. This is not currently duplicated, but increases implicit coupling and complicates authorization review.
4. **Duplicate Unit Test (Resolved)**: The two `clampText` cases in `tests/security.test.mjs` were merged.
5. **Stale Documentation Counts (Resolved)**: README commands, file layout, and test counts were updated to match current files; exact counts remain in the test output rather than hard-coded prose.

---

## 8. Missing Tests & Quality Infrastructure (Resolved/current status)

- **Tests added after baseline:**
  - `tests/data-store.test.mjs`: persistence adapter reads/writes, caps, malformed JSON, unavailable/overflowing storage, plain-object guards, monotonic IDs.
  - `tests/members.test.mjs`: DOM-free member domain service (seed, registration, login/upgrade, sessions, plans, reminders, payments, 16-athlete booking cap, PR CRUD, storage failures).
  - `tests/app-logic.test.mjs`: core field validation, record builders, macro/strength/billing calculators, CSV formula neutralization/serialization, next-class schedule helper.
  - `tests/security.test.mjs`: extended with PBKDF2 parameter validation (member + admin verifiers), empty/mismatched timing-safe comparisons, phone-digit normalization, CSV whitespace padding.
  - `tests/performance.test.mjs`: extended with dev-server method/404/400/HEAD, security headers, and script-whitelist checks.
- **Quality gates:**
  - `tools/lint.mjs` (zero-dependency static gate) checks JS syntax, script load order, inline script/CSP hygiene, storage boundary (no Web Storage outside `js/data-store.js`), dangerous dynamic APIs, nginx `limit_req_zone` context, and dev-server whitelist coverage.
  - `.github/workflows/quality.yml` runs `npm run check`, `npm run lint`, `npm test`, and `npm run test:performance` on Node 22/24.
  - No browser E2E suite or formatter/ESLint config exists because the project keeps zero dev dependencies; E2E coverage is listed as a production-readiness upgrade.
- `PRODUCTION_READINESS.md` exists and documents remaining backend blockers.

## 9. Audit Limits

This is a static code and configuration review. No production deployment, browser session, external service account, or real gym data was available. No claim is made about third-party uptime, hosting configuration, or production behavior. At audit time the project contained 30 security tests and 4 performance/server tests; post-remediation suites are 33 security tests + 8 data-store + 10 member-service + 7 app-logic (58 unit/domain) and 4 server/performance tests. Test presence does not establish browser end-to-end coverage.
