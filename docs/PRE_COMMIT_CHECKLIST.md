# Pre-Commit Verification Checklist — 2026-08-13

Pairs with `docs/COMMIT_AUDIT_2026-08-13.md`. Run the **automated gates** once,
then the per-group live checks before approving that group's commit. Expected
values reference seed/test data; what matters is the behavior.

---

## 0. Automated gates (run once — cover every group)

| Command | Expected |
|---|---|
| `cd client && npx vitest run` | 161/161 pass (includes new ack-reset + cross-PE leak + performanceSummary + PendingActions tests) |
| `cd client && npm run build` | Succeeds (~1,446 modules) |
| `cd server && npx vitest run src/tests/unit` | PE 31/31, cache 7/7, no NEW failures vs the documented baseline |
| `cd server && npx vitest run src/tests/integration` (needs local MongoDB) | No new failures vs baseline; draftSaveResponse ownership tests green |

---

## G1 — PE draft-leak fix + ownership (12 files)

**App (live, on the test accounts):**
- [ ] As an evaluator (e.g. April), open another employee's PE in supervisor-rating, type scores + comments, close WITHOUT submitting. Then open your **own** PE → supervisor form is **empty**, no Earl/April-style content, **no** "Restored unsaved draft" toast.
- [ ] Open a PE you are NOT Evaluator 1 on → form empty, nothing flushes on close.
- [ ] Type an acknowledgment comment on one PE, close, open another PE → comment field is **empty**.
- [ ] While closing with a dirty form → X shows a spinner once, no double loading indicator, Escape ignored during flush.

**API (devtools/curl, optional):**
- [ ] `PATCH /api/performance/:id/self-rating` with valid payload by a non-employee → **403**.
- [ ] `saveDraft` supervisor-rating by a user who is not Evaluator 1 (incl. HR with evaluator factors) → **403**; HR saving adherenceCRR-only → 200.
- [ ] supervisor-rating submit by non-E1 with complete valid payload → **403**.

**Data (prod):**
- [ ] `node src/scripts/audit-pe-draft-leaks.mjs <prod-uri>` → 0 findings.
- [ ] `node src/scripts/audit-pe-submitted-contamination.mjs <prod-uri>` → 0 HIGH.
- [ ] `node src/scripts/cleanup-pe-draft-leaks.mjs <prod-uri>` (dry run) → 0 targets.

---

## G2 — PE scoring correctness (3 files)

**App (live):**
- [ ] Employee self-rating summary, **HR has rated** adherence → `100 / 100 pts` + "Includes HR-rated Adherence (10/10 pts)".
- [ ] Same summary, **HR not rated** → `90 / 100 pts` + "HR-rated Adherence not yet available".
- [ ] Leadership PE → footnotes read "…of **9** factors", KPI 1 max = 10, Leadership group present; non-leadership → "…of **8**", no Leadership.
- [ ] Supervisor footnote: "Supervisor-rated **7 of 8**" on non-leadership PE.
- [ ] Reference panel: HR-rated adherence factor shows the **HR rating + comment** (not "HR will rate this"); unrated shows the gray `— / max` chip; comment is the prominent element.
- [ ] Dashboard Performance Summary: a PE in self-rating→deliberation with a provisional `next-pe` disposition stays **PENDING**, never PASS.

---

## G3 — PE modal UI (9 files)

**App (live, test at ~1366×768 and 1920×1080, browser zoom 100%):**
- [ ] Modal fits the viewport with no internal overflow (no fixed 78vh body).
- [ ] Header strip: status badge + "Step X of 7" + period + SLA chip in ONE row; "View stages" expands the timeline with **no duplicated status text**; collapsing restores the status line.
- [ ] Below 1024px width: strip scrolls away with content (doesn't pin over the rating form).
- [ ] Short viewport (≤1050px height): type/padding compress inside the workspace only; side-by-side layout holds down to lg.
- [ ] X during final save → single spinner, content hidden until closed.
- [ ] Admin PE page: Role (Managerial/Rank & File) and Classification (Regular/Non-Regular) filters filter correctly; Level column reflects the leadership pin (No → Rank & File, Auto → title keywords).

---

## G4 — Evaluator assignments & Leadership KPI (11 files)

**App (live):**
- [ ] "Add evaluator" button in header; search by name, position, or department; add flow works.
- [ ] Leadership pin: set **No** → Level column shows Rank & File; set **Yes** → Managerial; **Auto** → falls back to title keywords; confirm dialog previews before saving.
- [ ] Pin change affects only the **next** PE (existing in-flight PEs keep their current `isLeadershipRole`).
- [ ] Remove evaluator: confirm dialog lists exactly which employees lose their primary evaluator; clicking a name jumps to that employee's slot editor; "View needs fix" opens the Needs Fix tab.
- [ ] After removal: pin reset to Auto; removed evaluator's **own** slot assignments intact; other employees' slots cleared; 0-evaluator employees under **Needs assignment**, missing-primary under **Needs fix**.
- [ ] Create a new PE for a pin=No evaluator → **no Leadership KPI**; pin=Yes → Leadership KPI.

**Data:**
- [ ] Re-run the evaluator/leadership audit → no `isEvaluator=true` without leadership expectation you didn't intend.

---

## G5 — Admin dashboard + cache (15 files)

**App (live):**
- [ ] KPI captions truthful: "**88 active**", "**1 hired total**", "**All future scheduled**"; deltas come from server MoM math (no client fabrication).
- [ ] Performance Summary: period label = real window (e.g. "FEB 2026 – AUG 2026"), donut = PASS/PENDING/FAIL with correct totals.
- [ ] Urgent banner: counts are **employee cases** (23 checklist · 20 needs-create · …), capped at 5 with "+N more" expander; survey rows pinned; no fabricated survey numbers.
- [ ] Pending Actions: **no Leave Requests chip**; "Overdue Checklists" → `/admin/onboarding?overdue=1` drill-down lists the same employees the banner counts; "Surveys Overdue/Due Soon" → surveys page pre-filtered by status.
- [ ] Cache: create/update a job or interview → dashboard reflects it on next load (invalidation works); silent refresh doesn't grow cache entries.

---

## G6 — Onboarding surveys + PIP (11 files)

**App (live):**
- [ ] Onboarding summary survey counts match the real assignment list (no "everyone owes 5" inflation).
- [ ] `/admin/onboarding?overdue=1` lists employees with past-due checklist items; tallies agree with the dashboard banner.
- [ ] `/admin/onboarding-surveys?status=overdue` pre-filters the list.
- [ ] Survey auto-assign: **NOT running** — no new survey docs appear automatically (job is disabled; enabled only when you finalize the process).
- [ ] PIP fail path: employee becomes `status:'terminated'` + `isActive:false` + `terminatedAt` set (verify in DB) — login/training/PE creation blocked as expected.

**Automated:** `onboarding.test.js`, `e2e.pip-termination.test.js` green.

---

## G7 — Test hygiene (9 files)

- [ ] `confirmDeliberation`, `integrity-fixes`, `submitEvaluator2And3Rating`, `acknowledgePE`, `performanceStatusFlow`, `recalculatePEScores` suites green.
- [ ] Client `buildPESteps`, `formatDate`, `DeliberationSection` tests collect and pass (import-path fixes).

---

## G8 — Migrations & ops scripts (6 files)

**Data-only (already applied to dev; verify prod state after running, do not re-run blindly):**
- [ ] Each pinned employee's `isLeadershipRole` in prod matches intent (the five No-pins, Carmela, april).
- [ ] Carmela's PE reopened to `supervisor-rating` with her submitted scores intact.
- [ ] No PE in an active stage (supervisor-rating → evaluator3-review) carries a premature `disposition`.
- [ ] `deletePEsByEmployeeNames.js` never run against prod without `--apply` review (dry-run first).

---

## G9 — Docs (3 files)

- [ ] Review `SESSION_AUDIT_2026-08-12.md` accuracy; `DASHBOARD_SMOKE_TEST_CHECKLIST.md` expectations match current behavior; decide whether AGENTS.md belongs in the repo (it only affects future AI sessions when enabled in composer settings).

---

## Verification record — 2026-08-13 (pre-deploy run, evidence-based)

Executed and confirmed:
- Client tests **161/161** · client production build **passes**
- Server unit: **318 passed / 18 failed** — all 18 failures pre-existing (test files byte-identical to HEAD; functions untouched). One NEW failure introduced by G7 (`acknowledgePE.unit.test.js` mock hoisting) was found during this audit and **fixed** (vi.hoisted) → 11/11.
- Server integration (all 9 modified files, in-memory Mongo — never touches real DB): **154/154 pass**
- Syntax check: all modified server JS pass (`package.json` JSON false-positive only)
- Import-graph smoke: **20/20 changed modules load** — no startup crash, `shared/dashboardWindows.mjs` relative imports resolve
- Deploy packaging: no Dockerfile/deploy config → whole repo ships, so the new `shared/` folder travels with the deploy (verify on the host: `shared/dashboardWindows.mjs` exists)
- `saveDraft` has exactly one caller (controller passes `req.user.role`) ✓; no circular import between onboarding modules ✓
- Integration tests use `mongo-memory-server` (testDb.js) — safe to run anywhere, never writes the real DB

Remaining human-only checks: G3 modal at 1366×768 / 1920×1080; G4 remove-evaluator behavior; G5 new (truthful) numbers; run G8 migrations on prod BEFORE the G4 code; deploy G1 client+server together.
