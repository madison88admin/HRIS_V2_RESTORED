# Post-Deploy Smoke Checklist — feature/pe-and-bulk-import

Run after merging to main and redeploying. ~15 minutes with the test accounts.
Test accounts (dev only): `test.employee@example.com`, `test.supervisor@example.com`,
`test.manager@example.com`, `executive.evaluator@example.com` — all `12345678`.

---

## 1. Login & reachability

- [ ] Login page loads; **no CORS / failed-resource errors** in DevTools (API base must resolve — check `VITE_API_URL` is set in the prod build, not the localhost fallback).
- [ ] `test.employee` logs in and lands on the dashboard without errors.

## 2. Self-rating

- [ ] Open the PE → form shows the **correct factor count** — 8 factors total (7 self-rated + HR adherence) for rank-and-file, 9 (8 self-rated + HR adherence) with the Leadership KPI for leadership roles — and the employee's **name**, not email.
- [ ] Fill all factors + comments → summary total = **100/100** (90/100 before HR rates adherence; HR-only factor shows no employee/evaluator columns).
- [ ] Submit → status advances to **Supervisor Rating**; submitted scores + comments persist server-side.

## 3. Full review flow

- [ ] **Supervisor** (Evaluator 1) rates → PE advances to **Evaluator 2 Review**.
- [ ] **Evaluator 2** uses **Agree with Scores** → advances to **Evaluator 3 Review**.
- [ ] **Evaluator 3 / executive** opens Override: with no changes, Submit is **blocked** with the "use Agree with Scores" warning; with a real change (e.g. kpi1 30→24) it submits with a factor + overall comment.
- [ ] After E3 submits, PE reaches **Under Review** and the Evaluator 3 column (with `(S)` inheritance where unchanged) is visible.
- [ ] A **leadership PE** walks the same path with the Leadership KPI present at every step.

## 4. Admin totals

- [ ] Admin Performance list shows the **post-override score** for the walked PE (94(A-) if kpi1 30→24), not the stale supervisor value.
- [ ] Admin detail dialog: section subtotals **reconcile to the total** (e.g. 40/40 + 30/30 + 30/30 = 100); Future KPI rows show the **"Next Evaluation Period"** placeholder, no "Max 10 pts" fake rows.
- [ ] Score summary chips show each evaluator's own total (Employee / Supervisor / Evaluator 2 / HR) and the Evaluator 3 chip once past E3 review.

## 5. PDF generation

- [ ] Generate the PE PDF → employee **name** in the header (not email); factor groups correct (leadership PDF has **Productivity max 40**, not 60); totals match the screen (100 or the overridden value).

---

**If anything above fails**, capture the request/response from DevTools and the PE `_id` from the URL — the fix is almost always in the display path, not the stored scores.
