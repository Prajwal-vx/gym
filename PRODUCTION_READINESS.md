# Production Readiness — IRONFORGE GYM

**Review date:** 2026-12-28  
**Current status:** Static marketing demo; not ready to handle real member records, payments, or lead submissions.

## Release decision

The current application is suitable for a static demonstration and local preview. It is not a production membership system. Forms save in the visitor's own browser, accounts are browser-local, and the admin passcode only gates a UI that anyone can alter with developer tools. No payment is collected or confirmed. The WhatsApp handoff is a user-initiated message and is not a reliable submission or system of record.

## Readiness checks

| Area | Status | Evidence / work required |
|---|---|---|
| Build and runtime | Ready for static preview | No build step or third-party package dependencies; Node.js 22+ local server |
| Client-side security | Demo safeguards present | Strict CSP, output escaping, raster upload checks, bounded PBKDF2 parameter validation, centralized storage adapter, and regression tests; all browser state remains user-controlled |
| Authentication and authorization | Not production-ready | Replace local member login and admin UI gate with server-managed identities, role/resource checks, secure sessions, revocation, and recovery |
| Lead capture | Not production-ready | Add a server/API or managed form endpoint, server-side validation, abuse controls, retention policy, and delivery monitoring |
| Payments | Not implemented | Integrate a payment provider on the server and update membership only from verified provider events; remove all client-side payment state authority |
| Data storage | Not production-ready | Move PII and membership records out of localStorage into a managed database with migrations and access control |
| Uploads | Demo only | Validate type, size, dimensions, and malware risk on a server; store outside the web root or in private object storage and serve with safe headers |
| Logging and monitoring | Incomplete | Local server logs request timings only. Add production error, availability, security, and business-flow monitoring with alert ownership |
| Backups and recovery | Not configured | Define database/object backup schedule, retention, encryption, restore tests, RPO/RTO, and incident ownership after backend adoption |
| Deployment | Example only | Review `deploy/nginx.conf.example` against host topology; use TLS, security headers, access logs, `nginx -t`-tested config, and an immutable release/rollback process |
| CI and quality gates | Partial | GitHub Actions runs syntax checks, zero-dependency static lint (`tools/lint.mjs`), 58 unit/domain/security tests, and 4 server/performance tests on Node 22/24. No formatter, dependency scan (zero dependencies), or browser E2E suite is configured |
| Documentation | Partial | Architecture/security/debt/audit docs exist. Add operational runbooks and privacy/retention notices before collecting real data |

## Environment and secrets

`js/config.js` contains public contact information and is delivered to every visitor; it must never contain credentials. This project currently has no secret-bearing server environment. Any future API credentials must stay server-side in the hosting platform's secret store and be rotated through a documented process.

## Database and migration plan

There is no database or migration system today. Before onboarding real users, select a managed database, define versioned schema migrations and rollback rules, enforce uniqueness and foreign keys, and make writes transactional where business state depends on multiple records. Export or discard demo localStorage data explicitly; do not silently treat it as authoritative production data.

## Deployment and rollback

1. Configure an HTTPS static origin and verify the response headers, CSP, 404 handling, cache policy, and CDN behavior in the target host.
2. Run `npm run verify` (syntax checks, `tools/lint.mjs`, `npm test`, `npm run test:performance`) in CI and on the release candidate.
3. Deploy an immutable release and smoke-check the home page, forms, member flows, admin UI, and browser console.
4. Keep the previous static artifact available for rollback. For a future backend, pair each release with a tested migration and rollback/forward-fix plan.

The sample Nginx config now declares `limit_req_zone` at file scope before `server {}` (valid when the file is included from the host's `http {}` context). It has not been validated on a live Nginx host; run `nginx -t` on the actual host before using it.

## Production exit criteria

Do not use this app as the source of truth for real members until a backend owns authentication, authorization, validation, persistence, payment confirmation, backups, monitoring, and recovery. Add integration and browser end-to-end coverage for those server flows, and have an operator validate the deployment and rollback procedure in the target environment.
