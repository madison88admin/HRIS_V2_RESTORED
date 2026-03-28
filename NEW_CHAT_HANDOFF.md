# New Chat Handoff

Project: Madison 88 HRIS/ATS

## Current Working Context

This chat is in analysis/planning mode. No code changes should be assumed from this handoff unless explicitly stated in the next chat.

The current task is a repo-grounded UI and architecture audit against:
- `MASTER_FLOW_MAP.md`
- `ONBOARDING_FLOW.md`
- `HIRE_PIPELINE.md`
- `DEVELOPMENT.md`
- `SYSTEM_REFERENCE.md`

Authority rule:
- Current repo files and docs override older pasted AI notes when they conflict.

## Stack

Frontend:
- React 18
- Vite
- Tailwind CSS
- React Router

Backend:
- Node.js
- Express
- MongoDB
- Mongoose

Other:
- Supabase Storage
- Brevo email
- JWT auth
- Vitest test suite

## Test Rule

Always run:
- `cd server`
- `npx vitest --run`

Do not use:
- `npm test`

User rule:
- run full suite after each approved fix
- do not add tests casually
- test count stability matters
- never change tests to hide a bug

## Repo-Grounded UI Audit Findings

### Public/Auth
Live routes confirmed in `client/src/router/AppRouter.jsx`:
- `/`
- `/jobs`
- `/careers`
- `/about-us`
- `/contact-us`
- `/meeting-calendar`
- `/login`
- `/signup`

Important truth:
- router uses `/signup`, not `/register`

### Applicant
Confirmed routed and built:
- `/applicant/dashboard`
- `/applicant/applications`
- `/applicant/saved-jobs`
- `/applicant/interview`
- `/applicant/pre-employment`
- `/applicant/browse-jobs`

Important truth:
- no dedicated applicant notifications page
- applicant notifications are bell/layout-driven, not page-driven

### Employee
Confirmed routed and built:
- `/employee/dashboard`
- `/employee/profile`
- `/employee/announcements`
- `/employee/contact-hr`
- `/employee/documents`
- `/employee/training`
- `/employee/performance`
- `/employee/settings`
- `/employee/onboarding`

Important truth:
- `/employee/documents` exists and is functional
- it is missing from employee sidebar nav in `EmployeeLayout.jsx`

### Admin
Confirmed routed and built:
- dashboard
- jobs
- applicants
- pre-employment
- ats
- interviews
- employees
- onboarding
- onboarding surveys
- training
- performance
- pips
- regularization
- offboarding
- admins
- requests
- inquiries
- logs
- announcements
- reports
- settings
- notifications route

Important truth:
- `Onboarding Surveys`, `Active PIPs`, and `Regularization` are already in admin sidebar and already routed
- older notes saying these are missing are stale
- `AdminNotifications.jsx` exists but is only a placeholder page and is not in sidebar

## Apply Flow Decision

Current live apply UX:
- `ApplyModal` inside `JobBoard.jsx`

Inactive/unrouted page:
- `ApplyForm.jsx`

Important comparison:
- `ApplyModal` is the active and more complete flow
- `ApplyForm.jsx` is not routed and uses a weaker application contract

Recommended decision:
- keep `ApplyModal`
- delete `ApplyForm.jsx` as cleanup

## Documentation Drift

Confirmed:
- `DEVELOPMENT.md` still says `/register`
- live router uses `/signup`

This is a docs-only mismatch.

## Approved Next Fix Order

Execute in this exact order:
1. Add `/employee/documents` to employee sidebar nav in `EmployeeLayout.jsx`
2. Fix certificate encoding bug in `EmployeeTraining.jsx`
3. Fix duplicate payroll section in `EmployeeProfile.jsx`
4. Fix missing onboarding checklist items
5. Fix Unknown badge on employee dashboard
6. Update `DEVELOPMENT.md` route naming drift
7. Delete `ApplyForm.jsx` as cleanup
8. Decide on admin notifications — complete or remove

After each fix:
- run full suite with `npx vitest --run` inside `server/`

## Commit Grouping Strategy

Use these groups:
- UI Navigation Fixes
- UI Hardening / Display Bug Fixes
- Workflow UI Integrity Fixes
- Documentation Drift Cleanup
- Dead Code / Cleanup
- Product Scope Decision

Do not mix the admin notifications decision into unrelated patch commits.

## Guardrails

- Analysis before mutation
- One fix at a time
- Full suite after each fix
- No unauthorized new tests
- No reverting unrelated user changes
- No scope creep hidden inside patch work
- Keep repo/docs as source of truth over stale external notes

## Open Decision

Admin notifications still needs a product choice:
- finish as a real module
- or remove placeholder route/page

This should be handled last, after the patch-scope fixes above.
