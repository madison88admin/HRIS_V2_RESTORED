# HRIS V2 Secure Split Handoff

## Purpose
This document is the implementation handoff for splitting HRIS V2 into one frontend client, one public gateway/BFF, and separate backend repositories for the active domains only: P1, P2, P3, and P4.

P5, P6, and P7 are future tracks and are not part of the near-term rollout.

## Quick Read
If you want the shortest version, follow this:
1. Keep one frontend.
2. Put all browser traffic through one gateway.
3. Split the backend into separate repos with separate databases.
4. Use shared contracts for APIs and events.
5. Use BullMQ + Redis for async work.
6. Move code one domain at a time.
7. Do not delete monolith code until parity, reconciliation, and rollback checks pass.
8. Treat this as a migration plan until the new repos are actually built and deployed.

## Current Scope
- One frontend client only.
- One public gateway/BFF only.
- Separate backend repos for P1-P4 only.
- Separate databases per backend repo.
- Shared contracts package for API and event schemas.
- Future tracks P5-P7 remain out of scope for now.

## Repository Layout
- `hris-client` - single frontend SPA.
- `hris-gateway` - public API gateway/BFF, the only internet-facing backend.
- `hris-contracts` - shared OpenAPI and event schema package.
- `hris-core` - P1 identity/core services.
- `hris-performance` - P2 performance management.
- `hris-ld` - P3 learning and development.
- `hris-ta` - P4 talent acquisition.

## Current Frontend Reality Check
This repo already contains the one-client frontend, so the handoff must reflect both client progress and backend split progress.

### Frontend surface already present
- Public pages: Home, AboutUs, ContactUs, Careers, JobBoard, MeetingCalendar.
- Auth pages: Login, Signup, PendingApproval.
- Applicant pages: ApplicantDashboard, ApplicantInterviews, ApplicantPreEmployment, ApplicantSavedJobs, MyApplications, ApplicantLayout.
- Employee pages: EmployeeDashboard, EmployeeProfile, EmployeeTraining, EmployeePerformance, EmployeeOnboarding, EmployeeDocuments, EmployeeSettings, EmployeeContactHR, EmployeeAnnouncements.
- Admin pages: AdminDashboard, AdminJobs, AdminApplicants, AdminInterviews, AdminPreEmployment, AdminPerformance, AdminPIPs, AdminRegularization, AdminTraining, AdminRequests, AdminReports, AdminOnboarding, AdminOnboardingSurveys, AdminOffboarding, AdminAnnouncements, AdminEmployees, AdminInquiries, AdminSettings, AdminActivityLogs, AdminList, AdminATS.

### Frontend progress already made
- Auth restore flow exists in the client store.
- Private route / router guard flow exists in the client router.
- Shared API client is already used for backend requests.
- Employee Contact HR state issue was already fixed in the frontend.

### Frontend alignment rule
- Keep the frontend as the single client in this repo.
- The frontend must always route through `hris-gateway` once Sprint 1 starts.
- Any future microservice split must preserve the current frontend routes and user flows.

## System Flow
1. User opens the single frontend client.
2. Frontend calls only `hris-gateway`.
3. Gateway verifies JWT and origin, applies rate limits, then routes internally.
4. P1 issues and revokes identity tokens.
5. P4 handles job, applicant, interview, and pre-employment workflows.
6. P1 handles employee requests and identity-bound employee operations.
7. P3 handles training and expiry workflows.
8. P2 handles evaluations, PE outcomes, and PIP/regularization logic.
9. Domain services communicate through versioned contracts and events, not direct browser access.

## Implementation Order
1. Lock P1 auth and token authority first.
2. Create the shared contracts package.
3. Add gateway/BFF and force all frontend traffic through it.
4. Extract P4 first because it has the cleanest business boundary.
5. Extract P3 next because it is mostly isolated.
6. Extract P2 after event handling is stable because it is tightly coupled to onboarding.
7. Keep P1 as the core authority and continue hardening it across all phases.
8. Leave P5-P7 for later once P1-P4 are stable.

## Required Rules Before Any Split
- Frontend must never call domain services directly.
- Gateway must be the only public backend.
- Each backend repo must own its own database.
- Each repo must have separate credentials and least-privilege DB access.
- All cross-service communication must use versioned API or event contracts.
- Service-to-service auth must be enforced, preferably with mTLS.
- JWT claim shape, token storage key, and auth response format must be frozen on Day 1.
- Canonical JWT claim for new tokens: `{ sub, role, isActive, iat, exp, jti }`.
- Transition rule: tokens without `jti` are accepted only for backward compatibility during migration; newly issued tokens must include `jti`.
- CORS must allow only the frontend origin at the gateway layer.
- Secrets must come from a managed vault or KMS, not shared static `.env` values.
- Egress must be deny-by-default with explicit allowlists.
- Logs must redact sensitive data.
- Every cutover must have rollback, reconciliation, and monitoring in place.

## Phase Map
- P1 Core: auth, admins, employees, requests, settings, notifications, logs, uploads.
- P2 Performance: performance module, PE scheduler, PIP, regularization.
- P3 L&D: training module and expiry notifications.
- P4 Talent Acquisition: jobs, applications, interviews, pre-employment.
- P5 Time Keeping: future track only.
- P6 Payroll Integration: future track only.
- P7 Migration/Optimization/Decommissioning: future track only.

## Canonical Ownership Matrix (Validated)
Use this matrix as the single ownership source when any section appears to overlap.

### Final Decision Lock
- `requests` belongs to `hris-core`.
- `announcements` stays in the monolith until post Gate 7 review.
- `hireSaga` belongs to `hris-ta` and is implemented during extraction (it does not exist as a standalone saga in the monolith today).

### Move to hris-core (P1)
- auth
- admins
- employees
- requests
- settings
- notifications
- logs
- upload

### Move to hris-ta (P4)
- jobs
- applications
- interviews
- preEmployment

### Move to hris-ld (P3)
- training
- trainingExpiryJob

### Move to hris-performance (P2)
- performance
- PE scheduler/background job

### Stay in monolith until post Gate 7 review
- onboarding
- reports
- offboarding
- inquiries
- announcements

## Detailed Phase Flow
### P1 Core
- Own login, JWT issuance and revocation, user identity, and access control.
- Serve as the trusted identity source for all other repos.
- Own notification fan-out only as an internal consumer, not as a public browser target.
- Treat notifications, logs, settings, and upload as shared infrastructure concerns in the first split wave; decide later whether any of them should become separate services.

### P4 Talent Acquisition
- Own job posting, applicant lifecycle, interview scheduling, and pre-employment records.
- Emit hire and pre-employment approval events.
- Use a saga for hire flow so partial failures can be compensated.
- Saga ownership for hire flow:
	- `hris-ta` owns the hire decision and emits `applicant.hired`.
	- `hris-core` owns user creation, identity activation, and company email assignment.
	- `hris-ta` owns pre-employment approval state and emits `preemployment.approved`.
	- The monolith onboarding flow remains the checklist consumer until it is extracted later.
	- If user creation fails, `hris-core` emits `user.create_failed` from the service layer and `hris-ta` reverts the applicant stage.
	- If pre-employment approval is later revoked, `hris-ta` emits a compensating event and onboarding remains blocked.
	- Compensation must be idempotent so the same failure cannot revert the applicant twice.

### P3 Learning and Development
- Own training records, course completion, and expiry triggers.
- Publish expiry events to the shared event channel.

### P2 Performance Management
- Own performance evaluations, dispositions, PIP, and regularization outcomes.
- Consume onboarding-related events from P1/P4 instead of direct writes across repos.
- The direct `performance -> onboarding` import in the monolith must become an event contract before P2 extraction.
- P2 must not be moved until the onboarding acknowledgment path has an event-driven replacement and a passing contract test.

## Checklist To Implement Safely
1. Define ownership for every model and endpoint before moving code.
2. Define the gateway route map before splitting repos.
3. Define the shared contract package before service extraction.
4. Define the hire saga and compensation rules before P4 extraction.
5. Define event names, payloads, and versioning rules before P3 and P2 extraction.
6. Define DB ownership and credentials per repo before deployment.
7. Add environment validation so each repo fails fast on missing secrets.
8. Add integration tests for gateway routing, auth, and CORS before cutover.
9. Add contract tests for each backend repo against the shared client expectations.
10. Add reconciliation checks for any workflow that moves data across repos.
11. Add monitoring and alerts before production rollout.
12. Keep rollback steps documented for every phase.
13. Add a rollback trigger before any cutover: revert traffic if gateway health fails twice in a row, contract tests fail in production, or the post-cutover error rate exceeds the agreed threshold for more than one check window.

## Go / No-Go Gates
- Gate 1: P1 auth and gateway contract approved.
- Gate 2: Shared contracts package approved.
- Gate 3: P4 extraction design approved.
- Gate 4: P4 cutover rehearsal passes.
- Gate 5: P3 readiness passes.
- Gate 6: P2 readiness passes.
- Gate 7: P1-P4 stability review passes.

## Rollback Triggers
- Roll back P4 if the gateway becomes unavailable for two consecutive health checks.
- Roll back P4 if login, hire, or pre-employment contract tests fail after cutover.
- Roll back P4 if the post-cutover error rate stays above the approved threshold for the full observation window.
- Roll back any phase if reconciliation shows mismatched records that cannot be corrected safely.
- Roll back any phase if the frontend cannot complete its primary flow through the gateway.

## Final Clarifications
- This document is a transfer plan, not an implementation summary.
- Only markdown files should change while this handoff is being refined.
- The codebase should stay unchanged until explicit implementation approval is given.

## Verification Checklist
- Gateway is the only public entry point.
- Frontend cannot reach internal services directly.
- JWT validation works end-to-end.
- CORS rejects non-approved origins.
- Every service has its own DB user and cannot read other service databases.
- Contract tests pass before each merge.
- Hire flow compensation works when a downstream step fails.
- Rollback works without data corruption.
- Logs, traces, and metrics are active.
- Sensitive fields are redacted from logs and notifications.
- Onboarding and performance cross-repo integration is covered by an event contract before P2 moves.
- JWT schema is unchanged after the split starts unless the shared contracts package is version-bumped first.
- `jti` is required on newly issued tokens to support revocation; acceptance of non-`jti` tokens is temporary compatibility mode only.

## What To Avoid
- Do not split the frontend.
- Do not let the browser talk to internal services.
- Do not introduce P5-P7 early.
- Do not share one database user across all services.
- Do not skip contract tests.
- Do not move P2 before hire and onboarding contracts are stable.
- Do not rely on shared `.env` secrets across repos.

## First 30 Days
1. Freeze new backend feature work in the monolith.
2. Inventory every current route, model, and job for P1-P4.
3. Tag each item with one owner and one target repo.
4. Build `hris-contracts` first.
5. Build `hris-gateway` second.
6. Route all browser traffic through the gateway.
7. Harden P1 auth authority.
8. Design P4 extraction and the hire saga.
9. Add contract tests, reconciliation checks, and rollback notes.
10. Approve P4 only after all gates pass.

## Repo-By-Repo Starting Point
1. `hris-contracts` first.
2. `hris-gateway` second.
3. `hris-core` third.
4. `hris-ta` fourth.
5. `hris-ld` fifth.
6. `hris-performance` sixth.

## Coding Structure Indicator
Use the existing monolith as the structural template until each domain is extracted.

### Backend file pattern
For each domain repo, keep the same internal shape the monolith already uses:
1. Routes in `*.routes.js`
2. Controllers in `*.controller.js`
3. Services in `*.service.js`
4. Models in `*.model.js`
5. Jobs or schedulers in `jobs/` or domain-owned job files

### Frontend file pattern
Keep the current React SPA structure:
1. Pages in `client/src/pages/`
2. Shared UI in `client/src/components/`
3. Auth state in `client/src/store/`
4. API calls in `client/src/lib/api.js`
5. Route protection in `client/src/router/`

### Rule of thumb
If a file already exists in the monolith, copy its shape first and only change the placement, not the business flow.

## Coding Rules
These rules apply while the split is being built and after each repo is extracted.

### Backend rules
1. Use ES modules only: `import` and `export`, never `require`.
2. Keep route, controller, service, and model layers separate.
3. Put business logic in services, not in routes.
4. Use `try/catch` around async handlers and return `{ error: "string" }` on failure.
5. Read `req.user.id` for authenticated user identity, never trust request-body user IDs.
6. Keep JWT, auth, and role checks in middleware or auth services only.
7. Use Winston logger calls only; do not use `console.log`.
8. Keep MongoDB models and hooks inside the domain that owns the data.
9. Use least-privilege DB users per repo.
10. Keep event emission in service-layer code, not in controllers.

### Frontend rules
1. Use React with `import React from "react"` at the top of every JSX file.
2. Use the shared API client only; do not call backend services directly.
3. Use Zustand for auth state and React hooks for local component state.
4. Prefer controlled inputs and explicit loading/error state.
5. Use ternary rendering instead of `&&` short-circuit rendering.
6. Keep protected routing inside the router layer, not inside pages.
7. Use Tailwind classes for layout and styling.

### Data and API rules
1. Keep request and response shapes stable until the gateway cutover is complete.
2. Version every shared contract before breaking changes.
3. Keep event names, payloads, and consumers aligned with `hris-contracts`.
4. Never share one database user across services.
5. Never let the browser talk to internal services directly.

### Change-management rules
1. Make one bounded change at a time.
2. Copy existing behavior first, then optimize later.
3. Do not rewrite working business logic during extraction unless fixing a confirmed bug.
4. Run parity, reconciliation, and rollback checks before deleting old code.
5. Keep cleanup PRs separate from feature PRs.

## First Files To Create
### hris-contracts
- OpenAPI files for core, performance, training, and talent acquisition.
- Event schemas for applicant hired, pre-employment approved, PE disposition, and training expiry.

### hris-gateway
- Server entry.
- Auth verification middleware.
- CORS middleware.
- Rate limiter.
- Service map.
- Route proxies.

### hris-core
- Auth, users, employees, admins, requests, settings, notifications, logs, and upload modules.

### hris-ta
- Jobs, applications, interviews, pre-employment, and hire saga.

### hris-ld
- Training module and training expiry job.

### hris-performance
- Performance module and performance scheduler.

## Current Monolith Reality Check
This is the source repo you have today, so the transfer plan must match these real modules and routes.

### Current mounted routes in `server/src/server.js`
- `/api/auth`
- `/api/jobs`
- `/api/applications`
- `/api/interviews`
- `/api/employees`
- `/api/announcements`
- `/api/notifications`
- `/api/inquiries`
- `/api/training`
- `/api/offboarding`
- `/api/reports`
- `/api/performance`
- `/api/admins`
- `/api/logs`
- `/api/upload`
- `/api/requests`
- `/api/pre-employment`
- `/api/settings`
- `/api/onboarding`

### Status source-of-truth note
- For migration decisions, treat the live codebase as source-of-truth for module existence.
- `settings` and `inquiries` are present in the current monolith code and mounted routes.
- If an older status document marks them as missing, use that document only as historical progress context.

### Current background jobs and startup behavior
- `server/src/jobs/trainingExpiryJob.js`
- `server/src/modules/onboarding/onboardingPEScheduler.js`
- MongoDB connects once through `server/src/config/db.js`
- The current app starts all routes from one Express server today

### Exact transfer classification for current code
#### Move first with minimal behavior changes
- `server/src/modules/auth`
- `server/src/modules/admins`
- `server/src/modules/jobs`
- `server/src/modules/applications`
- `server/src/modules/interviews`
- `server/src/modules/requests`
- `server/src/modules/preEmployment`
- `server/src/modules/training`
- `server/src/jobs/trainingExpiryJob.js`
- `server/src/modules/performance`

#### Transfer clarification for move-first set
- `server/src/modules/requests` moves with `hris-core`.
- `server/src/modules/jobs`, `server/src/modules/applications`, `server/src/modules/interviews`, and `server/src/modules/preEmployment` move with `hris-ta`.

#### Keep in the monolith until P1-P4 are stable
- `server/src/modules/onboarding`
- `server/src/modules/reports`
- `server/src/modules/offboarding`
- `server/src/modules/inquiries`
- `server/src/modules/announcements`

#### Keep as shared infrastructure concerns during transfer
- `server/src/modules/notifications`
- `server/src/modules/settings`
- `server/src/modules/logs`
- `server/src/modules/upload`
- shared middleware and logger utilities

## Flow Alignment With MASTER_FLOW_MAP
This handoff is the target split plan. `MASTER_FLOW_MAP.md` remains the current-state flow reference for the monolith.

### What stays true from the master flow map
- Hiring still begins in the public applicant flow and ends in employee creation.
- Pre-employment approval remains the hard gate before hire.
- Onboarding still depends on pre-employment and feeds into performance.
- Performance evaluation still controls regularization and PIP outcomes.
- Offboarding still terminates access and records departure state.
- Requests, training, reports, notifications, and logs remain cross-cutting system functions.

### How the master flows map into the split target
- Hiring flow maps to `hris-ta` plus the P1 identity boundary.
- Pre-employment approval maps to `hris-ta` first, with P1 consuming the approval event.
- Onboarding stays in the monolith until the P1/P2/P4 contract is stable, then it is gradually isolated.
- Performance evaluation maps to `hris-performance`.
- Training maps to `hris-ld`.
- Offboarding stays in the source repo until the active split is stable, then moves only if it is still worth isolating.
- Reports remain in the source repo during the first split wave because they aggregate across multiple domains.

### Document rule
- Use `MASTER_FLOW_MAP.md` to understand how the current system behaves today.
- Use this handoff document to understand how the current system should be transferred into separate repos with minimal change.
- Do not treat the target split as already implemented.

## No-Rebuild Transfer Rule
1. Do not redesign business logic while extracting a module.
2. Move one module boundary at a time: routes, controller, service, model, and job files.
3. Keep the same API request and response shape until the gateway is live.
4. Keep the same JWT claim contract and token storage key.
5. Introduce the gateway as a routing layer before changing service internals.
6. Replace direct cross-module imports only after the new repo passes tests.
7. Keep the old implementation in place until the new repo reaches parity.
8. Delete the old code only after contract, reconciliation, and rollback checks pass.

## Recommended Transfer Order From Current Code
1. Extract `auth` and the identity boundary into `hris-core`.
2. Extract `requests` into `hris-core`.
3. Extract `jobs`, `applications`, `interviews`, and `preEmployment` into `hris-ta`.
4. Extract `training` and `trainingExpiryJob` into `hris-ld`.
5. Extract `performance` into `hris-performance`.
6. Leave `onboarding`, `reports`, `offboarding`, `inquiries`, and `announcements` in the source repo until the new repos are stable.
7. Keep `notifications`, `settings`, `logs`, and `upload` as shared infrastructure concerns until you decide whether they belong in core or a dedicated shared service.

## Existing Code To Transfer First
This section maps the current monolith modules to the new repos so the migration stays incremental and does not rewrite business logic.

### Move into hris-core first
- `server/src/modules/auth`
- `server/src/modules/admins`
- `server/src/modules/employees`
- `server/src/modules/requests`
- `server/src/modules/settings`
- `server/src/modules/notifications`
- `server/src/modules/logs`
- `server/src/modules/upload`
- Shared auth middleware and user identity helpers

### Move into hris-ta first
- `server/src/modules/jobs`
- `server/src/modules/applications`
- `server/src/modules/interviews`
- `server/src/modules/preEmployment`

### Move into hris-ld first
- `server/src/modules/training`
- `server/src/jobs/trainingExpiryJob.js`

### Move into hris-performance first
- `server/src/modules/performance`
- Performance scheduler or PE background jobs

### Keep in the source repo until the new servers are stable
- `server/src/modules/onboarding`
- `server/src/modules/reports`
- `server/src/modules/inquiries`
- `server/src/modules/announcements`
- `server/src/modules/offboarding`

## How To Transfer Without Rewriting Everything
1. Copy the existing route, controller, service, model, and job files into the new repo with the same behavior first.
2. Keep request and response shapes unchanged while the gateway is introduced.
3. Keep the same JWT claim contract and token storage key so the frontend does not break.
4. Replace direct internal imports with API calls through the gateway only after the new repo is working.
5. Move one bounded context at a time and keep the old implementation available until the new one passes tests.
6. Use the shared contracts package to keep both old and new servers aligned during transition.
7. Add compatibility shims in the monolith only where needed to avoid breaking the frontend.
8. Decommission old code only after parity, reconciliation, and rollback checks pass.

## Practical Split Rule
- If a module is mostly self-contained, move it early.
- If a module is tightly coupled to onboarding or performance, keep it in the source repo until the contract is stable.
- If a module only serves the frontend through one API, route it through the gateway first and move the backend later.
- Do not change business rules during the transfer unless a bug is being fixed.

## Day 1-30 Execution Sequence
### Days 1-3: Freeze and inventory
1. Freeze new backend feature work in the monolith.
2. Inventory every current backend route, model, and job for P1-P4.
3. Tag each item with one owner and one target repo.
4. Identify every direct browser-to-service path that must be removed.

### Days 4-7: Contracts first
1. Draft the initial `hris-contracts` package structure.
2. Define API response shapes for core, performance, training, and talent acquisition.
3. Define the first four event schemas.
4. Review contract versioning and deprecation rules.

### Days 8-10: Gateway first
1. Create `hris-gateway` repo scaffold.
2. Add auth verification, CORS restriction, request ID injection, and rate limiting.
3. Define the internal service map.
4. Make the frontend talk only to the gateway endpoint.

### Days 11-15: Core authority hardening
1. Confirm P1 owns JWT issue/revoke and user identity.
2. Separate any remaining auth-sensitive logic from non-core modules.
3. Ensure DB credentials are unique for P1.
4. Add basic auth and gateway integration tests.

### Days 16-20: P4 extraction design
1. Split talent acquisition into its own repo plan.
2. Define hire saga steps and compensation flow.
3. Define pre-employment ownership and approval events.
4. Prepare P4 DB schema and least-privilege account.

### Days 21-24: Shared verification
1. Add contract tests between frontend and gateway.
2. Add contract checks for P4 event payloads.
3. Add reconciliation checks for hire flow.
4. Add rollback and failure simulation notes.

### Days 25-30: Readiness gate
1. Confirm gateway is the only public backend.
2. Confirm frontend cannot call internal services directly.
3. Confirm all secrets are scoped per repo.
4. Confirm rollback, monitoring, and alerting are defined before extraction.
5. Approve P4 extraction only if all gates pass.

## Decision Summary
- Keep one client.
- Use a gateway/BFF.
- Split backend by active domains P1-P4 only.
- Lock P1 auth first.
- Use shared contracts.
- Use separate databases and least privilege.
- Treat P5-P7 as future work only.

## Final Implementation Appendix
This appendix is the concrete build checklist for turning the handoff into repos without rewriting the whole system.

### Repo Scaffold Checklist
#### hris-contracts
1. Create `package.json` and publish scope.
2. Add `openapi/` for core, performance, training, and talent acquisition.
3. Add `events/` for hired, pre-employment approved, PE disposition, and training expiry.
4. Add a versioning policy file.
5. Add contract tests that validate schema compatibility.

#### hris-gateway
1. Create `package.json` and runtime entry.
2. Add `src/server.js`.
3. Add middleware for JWT verification, CORS, rate limiting, and request IDs.
4. Add route proxy files for core, performance, training, and TA.
5. Add service map config using environment variables.
6. Add health and smoke test routes.

#### hris-core
1. Create auth, users, employees, admins, requests, settings, notifications, logs, and upload modules.
2. Keep JWT issue/revoke and user identity here.
3. Add DB connection file and environment validation.
4. Add auth and identity tests first.

#### hris-ta
1. Create jobs, applications, interviews, and pre-employment modules.
2. Add `hireSaga.js` for the hire flow.
3. Add pre-employment approval event emission.
4. Add hire, interview, and pre-employment tests.

#### hris-ld
1. Create training module.
2. Add training expiry job.
3. Add expiry event emission and dedupe checks.
4. Add training lifecycle tests.

#### hris-performance
1. Create performance module.
2. Add PE scheduler/background job.
3. Add PIP and regularization flow handlers.
4. Add evaluation and outcome tests.

### CI Checklist Per Repo
1. Lint must pass.
2. Unit tests must pass.
3. Contract tests must pass.
4. No direct browser-to-service route may exist outside the gateway.
5. Secrets validation must pass.
6. Build must succeed.
7. Smoke test or health check must succeed before merge.
8. Deployment must fail if contract versions are incompatible.

### Safe Cutover Flow
1. Keep the monolith as the source of truth while the new repo is being built.
2. Mirror the existing logic in the new repo with minimal behavior change.
3. Route read traffic through the gateway first.
4. Move write traffic only after the new repo passes tests.
5. Keep a compatibility shim in the monolith if the frontend still depends on the old path.
6. Reconcile records between old and new stores after each cutover.
7. Remove old routes only after parity and rollback are verified.

### Acceptance Criteria Before Deleting Old Code
1. Same API response shape.
2. Same JWT behavior.
3. Same role-based access behavior.
4. Same event payloads and contract versions.
5. Same business outcomes in hire, training, performance, and request flows.
6. Successful rollback drill.
7. Successful reconciliation check.

### Suggested Merge Order
1. Merge `hris-contracts` first.
2. Merge `hris-gateway` second.
3. Merge `hris-core` third.
4. Merge `hris-ta` fourth.
5. Merge `hris-ld` fifth.
6. Merge `hris-performance` sixth.
7. Only then start removing monolith routes one by one.

## Concrete No-Leftover Code Plan
Use this section to prevent abandoned routes, dead modules, and hidden dependencies during extraction.

### Mandatory tracking artifacts (create before Sprint 1)
1. Route Ownership Registry: one row per monolith route with columns: current owner, target repo, migration sprint, cutover date, monolith removal PR, status.
2. Module Ownership Registry: one row per module folder with the same fields.
3. Deferred List: explicit list of modules intentionally kept in monolith, with review date.
4. Decommission Checklist: required checks before deleting old code.

### No-leftover migration rule
For every route moved out of monolith, complete all steps in order:
1. Add target implementation in new repo.
2. Pass parity tests (request/response, auth, role checks).
3. Switch gateway route to target repo.
4. Run reconciliation check.
5. Keep monolith compatibility shim for one observation window.
6. Remove monolith route in a dedicated cleanup PR.
7. Mark route as removed in Route Ownership Registry.

If step 6 is skipped, the route is considered unfinished.

### Monolith cleanup cadence
1. End of each sprint: open one cleanup PR containing only dead route/module removals.
2. Never mix cleanup with feature changes.
3. Require a checklist sign-off in the cleanup PR description.

### Definition of done for each extracted domain
1. Gateway points only to the new service for that domain.
2. Monolith routes for that domain are deleted or explicitly shimmed with retirement date.
3. Reconciliation report attached.
4. Rollback drill result attached.
5. Registry updated to `completed`.

## Event Bus and Cache Decision (MERN)
This project should use one Redis-based backbone to avoid operational sprawl.

### Recommended default
1. Use BullMQ + Redis as the event and job transport for service-to-service async workflows.
2. Use the same Redis provider for short-lived cache keys where needed.
3. Keep HTTP callbacks only for synchronous gateway-to-service request paths, not for saga/event transport.

### Why this is the best fit here
1. Node.js native ecosystem and simple developer ergonomics.
2. Supports retries, backoff, and dead-letter patterns needed for hire saga and PE/onboarding events.
3. Avoids adding a second database technology just for queues.

### Provider guidance
1. Production: managed Redis (Upstash or equivalent).
2. Local development: Docker Redis container.
3. Keep queue names, event names, and payload schemas aligned with `hris-contracts`.

### When to use raw Redis cache only
Use raw Redis cache for read acceleration only (for example, expensive GET responses) where cache invalidation rules are clear.

### When graphile-worker is appropriate
Only consider graphile-worker if PostgreSQL is already an approved and permanent part of the architecture. For this Mongo-first split, adding Postgres only for queues increases complexity without clear benefit.

## Hard Preconditions Before Sprint 1
1. Monolith feature freeze is active.
2. Event transport decision is recorded: BullMQ + Redis.
3. Route and Module Ownership registries exist.
4. Cleanup cadence and decommission checklist are approved.