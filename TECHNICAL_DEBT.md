# Technical Debt Register — IRONFORGE GYM

## Summary

The baseline codebase had strong security primitives in `js/security-utils.js` and a clean visual design, but it suffered from **monolithic file organization**, **implicit global coupling**, **inconsistent persistence handling**, **missing test coverage for core application logic**, and **absent CI/linting gates**. The remediation pass extracted DOM-free domain modules, centralized persistence, removed direct Web Storage access, added unit/domain/server tests, and added a CI quality workflow. Remaining debt is listed below with current status.

---

## Debt Items (Prioritized)

### TD-01 [Partially resolved] Large `js/app.js` DOM controller
- **Location:** `js/app.js` (about 1,545 lines)
- **Resolved:** Pure validation/payload builders, macro/strength/billing calculators, CSV serializer, and weekly schedule lookup moved to `js/app-logic.js` (unit-tested).
- **Remaining:** Moderates/UI orchestration, admin dashboard, photo pipeline, and event delegation still live in one file. Splitting those into separate browser scripts would add files without changing runtime behavior; do it when the UI grows or gains a bundler.

### TD-02 [Partially resolved] Classic-script global namespace
- **Location:** `js/data-store.js`, `js/member-service.js`, `js/app-logic.js`, `js/members.js`, `js/app.js`, `index.html`
- **Resolved:** Storage (`createStore`), member domain logic (`createMemberService`), and app logic (`createAppLogic`) are now DOM-free factories exported via CommonJS for Node tests and attached as globals in browsers. `data-store.js` no longer assumes `showToast` exists. Global names remain for backward compatibility with existing markup/event handlers and classic script loading.
- **Remaining:** Browser code still communicates through implicit globals and strict `<script>` order; migrating to ES modules/bundling is deferred until tooling is justified.

### TD-03 [Resolved] Direct `localStorage` Calls Bypassing `data-store.js`
- **Location:** `js/data-store.js`, `js/member-service.js`, `js/members.js`, `js/app.js`
- **Resolution:** All reads/writes go through `js/data-store.js` (`getData`, `saveData`, `replaceData`, `removeData`, `getObject`, `setObject`, `writeValue`, `getRawStorage`, `newId`). The adapter handles unavailable storage, malformed JSON, write failures, record caps, and safe notifications. `tools/lint.mjs` fails the build if `localStorage`/`sessionStorage` appears outside `js/data-store.js`. Admin passcode storage is passed in through `getRawStorage()`.

### TD-04 [Resolved] Missing Unit & Integration Test Coverage
- **Location:** `tests/`
- **Resolution:** Added `tests/data-store.test.mjs` (8 tests), `tests/members.test.mjs` (10 tests), and `tests/app-logic.test.mjs` (7 tests); extended `tests/security.test.mjs` (33 tests) and `tests/performance.test.mjs` (4 tests). `npm test` covers security, storage, member domain logic, and pure application logic without browser globals. No browser E2E suite exists (documented production upgrade).

### TD-05 [Resolved] Unbounded `calculateMacros` & Calculator Inputs
- **Location:** `js/app-logic.js` (`calculateMacroTargets`, `calculateStrengthZones`, `clampNumber`), `js/app.js`
- **Resolution:** Calculator values clamp to the same ranges expressed by the HTML controls, with defaults for invalid values; covered by unit tests.

### TD-06 [Resolved] Duplicated Logic & Event Listener Placement
- **Location:** `js/security-utils.js` (`normalizePhoneDigits`), `js/member-service.js`, `js/app.js`, `tests/security.test.mjs`
- **Resolution:** Phone digit stripping uses `normalizePhoneDigits`; the separate `[data-member-action]` top-level listener was folded into `bindUiEvents()`; duplicate `clampText` tests were merged; weekly class data now comes from `AppLogic.WEEKLY_CLASSES` instead of a duplicated map in `app.js`. The HTML `#schedule` table remains static marketing markup that should be kept in sync manually.

### TD-07 [Partially resolved] HTML `innerHTML` Template Interpolation vs. DOM APIs
- **Location:** `js/app.js` (`loadAdminInquiries`, `loadAdminTrials`, `calculateMacros`, `calculateOneRepMax`, `calculatePlateLoader`), `js/members.js` (`renderMemberNotifications`, `refreshAdminMemberList`, `renderMemberBookings`, `renderMemberPrs`)
- **Resolution:** Previously raw member/PR IDs and date strings in `js/members.js` now pass through `escapeHtml`; dynamic values in the remaining templates are escaped or numeric. DOM-API construction is still used for photos and pagination.
- **Remaining:** Mixing `innerHTML` templates with DOM APIs keeps a maintenance risk that a future edit forgets escaping. Migrate templates to DOM APIs if the views get more complex.

### TD-08 [Resolved in part] Code Quality & CI Automation
- **Location:** Repository root, `tools/lint.mjs`, `.github/workflows/quality.yml`
- **Resolution:** `npm run lint` runs a zero-dependency static gate (syntax, script order, CSP/inline handlers, storage boundary, dangerous APIs, nginx `limit_req_zone` context, dev-server whitelist). GitHub Actions runs `npm run check`, `npm run lint`, `npm test`, and `npm run test:performance` on Node 22/24.
- **Remaining:** No ESLint/formatter config, dependency scan (zero dependencies), or browser E2E suite.

### TD-09 [Resolved] Predictable `Date.now()` IDs
- **Location:** `js/data-store.js` (`newId`), `js/member-service.js`, `js/app.js`
- **Resolution:** `newId()` in the store is monotonic within a session and preserves numeric IDs for existing records; member/PR/booking/photo records use it instead of manual `+ 1` offsets.

### TD-10 [Low, open] Static timetable markup vs. JS schedule constants
- The weekly timetable HTML table and `AppLogic.WEEKLY_CLASSES` must be updated together when classes change; a mismatch only affects the "next class" hero status and booking slot labels.
