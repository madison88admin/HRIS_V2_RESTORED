# Commit Group Review

Repo-grounded grouping for the current UI/system audit follow-up. This groups the upcoming work so commits stay scoped, reviewable, and aligned with `MASTER_FLOW_MAP.md`, `ONBOARDING_FLOW.md`, `HIRE_PIPELINE.md`, and `DEVELOPMENT.md`.

## Group 1: UI Navigation Fixes
Purpose: expose already-built functionality without changing backend behavior.

Includes:
- Add `/employee/documents` to employee sidebar in `EmployeeLayout.jsx`

Assessment:
- Aligns with current live router and existing employee document page
- Improves discoverability only
- No flow expansion
- Safe to keep in patch scope

Recommended commit type:
- `fix(ui): add employee documents page to sidebar navigation`

## Group 2: UI Hardening / Display Bug Fixes
Purpose: correct rendering issues in existing employee-facing pages.

Includes:
- Fix certificate encoding bug in `EmployeeTraining.jsx`
- Fix duplicate payroll section in `EmployeeProfile.jsx`
- Fix Unknown badge on employee dashboard

Assessment:
- Patch-only improvements
- No API contract changes expected
- These are cleanup/hardening fixes for existing UI
- Should stay separate from docs cleanup and feature-scope decisions

Recommended commit type:
- `fix(ui): correct employee page rendering and display issues`

## Group 3: Workflow UI Integrity Fixes
Purpose: ensure the UI accurately reflects documented onboarding flow.

Includes:
- Fix missing onboarding checklist items

Assessment:
- High priority because it touches core onboarding visibility
- Must be checked directly against `ONBOARDING_FLOW.md` and actual onboarding template/service behavior
- Still patch-scope if it restores documented flow rather than adding new product scope

Recommended commit type:
- `fix(onboarding): restore missing checklist items in employee UI`

## Group 4: Documentation Drift Cleanup
Purpose: bring docs in line with current router truth.

Includes:
- Update `DEVELOPMENT.md` route naming from `/register` to `/signup`

Assessment:
- Pure docs correction
- No runtime risk
- Should be isolated from code fixes for clean review

Recommended commit type:
- `docs: update frontend auth route from /register to /signup`

## Group 5: Dead Code / Cleanup
Purpose: remove unused UI that conflicts with the live application flow.

Includes:
- Delete `ApplyForm.jsx` as cleanup

Assessment:
- Recommended because `ApplyModal` is the active and more complete apply flow
- Should only be removed after verifying no remaining router import, link, or docs dependency expects it
- This is cleanup, not feature removal from the live user path, since it is currently unrouted

Recommended commit type:
- `refactor(ui): remove unused ApplyForm page`

## Group 6: Product Scope Decision
Purpose: resolve whether admin notifications is a real module or dead-end surface.

Includes:
- Decide whether to complete `/admin/notifications` or remove it

Assessment:
- This is the only item in the list that is not automatically patch-only
- Two valid paths:
  - complete it and make it a real module
  - remove the placeholder route/page as cleanup
- Do not mix this decision into unrelated fixes

Recommended commit type if completed:
- `feat(admin): implement admin notifications center`

Recommended commit type if removed:
- `refactor(admin): remove placeholder admin notifications page`

## Sequence Review

Approved execution order:
1. Add `/employee/documents` to employee sidebar nav in `EmployeeLayout.jsx`
2. Fix certificate encoding bug in `EmployeeTraining.jsx`
3. Fix duplicate payroll section in `EmployeeProfile.jsx`
4. Fix missing onboarding checklist items
5. Fix Unknown badge on employee dashboard
6. Update `DEVELOPMENT.md` route naming drift
7. Delete `ApplyForm.jsx` as cleanup
8. Decide on admin notifications: complete or remove

This order is sound because it moves from:
- low-risk discoverability,
- to isolated display fixes,
- to workflow correctness,
- to docs cleanup,
- to dead-code removal,
- then finally the only product-scope decision.

## Test Policy

Per your stated rule, run full suite after each fix:
- `cd server`
- `npx vitest --run`

Review requirement after each fix:
- test count remains stable unless explicitly approved
- no test changes used to hide regressions
- stop if a fix breaks unrelated flow and reassess before continuing

## Scope Guardrails

Keep in current patch scope:
- sidebar discoverability fix
- rendering/encoding cleanup
- onboarding checklist visibility correction if it restores documented flow
- docs route naming correction
- unused unrouted page deletion

Needs explicit decision before implementation:
- whether admin notifications should exist as a first-class module

## Current Alignment With Master Plan

These planned changes improve the current system without expanding undocumented workflow scope, with one exception:
- admin notifications completion would be new scope unless already documented as a real module behavior

Everything else is consistent with a patch/hardening/UI cleanup pass.
