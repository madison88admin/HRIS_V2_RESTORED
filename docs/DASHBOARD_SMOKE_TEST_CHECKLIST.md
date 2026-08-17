# Dashboard Smoke-Test Checklist (post-deploy, one pass)

Covers every dashboard behavior implemented and **live-verified during this session** on the
Admin Dashboard. Run this in order after deploy — each step proves one underlying change.
Expected values below reflect the seed data at the time of writing (Aug 12, 2026); **what
matters is the behavior, not the exact number** — flag any row where the number contradicts
the behavior described.

## 0. Pre-flight gates (run before deploy)

- [ ] Client test suite: `cd client && npx vitest run` → **9 files / 159 tests pass**
- [ ] Cache unit tests: `cd server && npx vitest run src/tests/unit/cache.unit.test.js` → **7/7**
- [ ] Performance-summary classifier: `cd client && npx vitest run src/test/unit/performanceSummary.test.js` → **15/15**
- [ ] Production build: `cd client && npx vite build` → succeeds
- [ ] Server unit suite shows only the documented pre-existing baseline (18 files / 57 known failures) — no new failures
- [ ] Related non-dashboard deploy items from this session (separate checklist):
  - Leadership-role override migration (`setLeadershipOverrideForApril`) + evaluator/leadership audit — run against prod DB before/with deploy
  - PE validation/scoring/draft commits — smoke via the PE UAT checklist, not this one

## 1. KPI row (captions must be truthful)

- [ ] **Total Employees = 88** with caption **"88 active"** (NOT "active this month" — the count is all-time active headcount)
- [ ] **Open Jobs = 6** with caption **"0 drafts"**
- [ ] **Applications = 3** with caption **"1 hired total"** (NOT "hired this month" — `byStage.hired` is all-time)
- [ ] **Upcoming Interviews = 0** with caption **"All future scheduled"** (NOT "Scheduled this week" — counts every future-dated interview)
- [ ] **Deltas** (+7%, −100%, 0%) come from the server's real month-over-month math — there must be **no client-side fabricated fallbacks** (verified: delta fields removed from client, computed in `/reports/dashboard`)
- [ ] **On Leave KPI** reads a real count (employee `status: 'on-leave'`); placeholder value only if no employee is on leave

## 2. Performance Summary card

- [ ] **Period label reads "FEB 2026 – AUG 2026"** (window start = today − 6 months, end = today) — NOT hardcoded "January"
- [ ] Donut shows **0% COMPLIANT · PASS 0 · PENDING 71 · FAIL/PIP 0** on seed data
- [ ] **Classification is terminal-gated**: an in-flight PE (self-rating → deliberation) counts as PENDING even with a provisional disposition — it must never show as PASS before reaching a terminal status
- [ ] **No double-count**: a PE that ends `completed`/`acknowledged` with `disposition: 'fail'` is FAIL only, never PASS+FAIL
- [ ] Compliance % can never exceed 100%

## 3. Urgent banner

- [ ] Baseline reads **"54 items need your attention"** with breakdown: **23 onboarding checklist overdue · 20 PEs need creating · 6 PE overdue · 3 training overdue · 1 request approval · +1 more**
- [ ] **Counts are case counts, not line items**: "23 onboarding checklist overdue" = employees affected (the drill-down lists 592 past-due items across those 23 — case-vs-line-item is intentional)
- [ ] **"20 PEs need creating"** is present and reflects the real `/performance/needs-create` summary (20 overdue + due-soon actionables)
- [ ] **Probationary-PE row is not double-counted** between "PE overdue"/"PE due soon" and "PEs need creating"
- [ ] **Survey rows are pinned**: seed one overdue + one due-soon survey assignment → banner shows **"1 overdue survey · 1 survey due soon"** right after the top-5 backlog, even though their counts are small. (Verify, then delete the seed data.)
- [ ] **No fabricated survey counts**: with zero survey assignments in the DB, the banner shows no survey rows (they no longer assume every employee owes 5 surveys)
- [ ] Collapsed view shows top 5 by count + pinned rows with a **"+N more"** expander; clicking expands to all rows; the hidden count excludes pinned rows
- [ ] No "Leave Requests" chip anywhere (removed — no leave-request flow exists)

## 4. Pending Actions card

- [ ] Tier 1 (**NEEDS IMMEDIATE ATTENTION**): Expired Trainings **3** (OVERDUE), Overdue Checklists **23**, Performance Evaluations **6** (OVERDUE)
- [ ] Tier 2 (**ALSO NEEDS ATTENTION**): Pending Requests **1** (subtitle shows the actual request type, e.g. "Incident request awaiting approval"), **Need New Performance Evaluation 20** (badge OVERDUE, subtitle "20 overdue, 0 due soon"), Performance Evaluations **DUE SOON 1**
- [ ] **Due-soon subtitles all interpolate the shared 3-day constant**: "Probationary evaluations due within 3 days", "Employees with checklist items due within 3 days", "Certifications expiring within 3 days", "Surveys due within the next 3 days" — no hardcoded number, and PE/checklist/training/surveys all use the same window
- [ ] Green chips: **Draft Jobs** and **Active PIPs** render (real sources); **Active PIPs** reflects the real PIP data, not a never-populated field
- [ ] **All systems clear** appears only when every count is 0 — and it is independent of any removed leave field

## 5. Drill-downs (each count is one click from the underlying records)

- [ ] **Overdue Checklists → `/admin/onboarding?overdue=1`**: employee-level panel lists exactly **23 employees**, each with name/department/"N overdue" chip and per-item overdue detail (e.g. "Document Requirements Checklist 29 day(s) overdue"); header badge matches the dashboard's 23; normal `/admin/onboarding` table still works after leaving
- [ ] **Surveys Overdue → `/admin/onboarding-surveys?status=overdue`**: lands pre-filtered to Overdue, lists only overdue assignments with working **View** + **Remind Employee** actions (reminder opens a "Send Reminder?" confirmation)
- [ ] **Surveys Due Soon → `/admin/onboarding-surveys?status=due-soon`**: filter shows "Due Soon" (added to the status dropdown), lists only due-soon assignments

## 6. Surveys (real-assignment pipeline)

- [ ] **Auto-assign scheduler**: create a temp employee hired ~1h ago → the daily job (6:30AM) or a manual run creates exactly **5 pending assignments** (pre-joining due hire−1, week-1 +7, 30-day +30, 90-day +90, 120-day +120); a second run creates **0** (idempotent)
- [ ] Dashboard counts update from those assignments (`/onboarding/summary` → `surveys.overdue` / `surveys.dueSoon`), and the assign path clears the dashboard cache so the morning run shows immediately (no 60s lag)
- [ ] **Submit flow**: an employee submits an overdue survey → assignment flips to `submitted` with rating stored, the admin list shows Submitted, and the dashboard count drops on the next poll
- [ ] **Due-soon is not submittable yet**: a survey due in 2 days returns 400 "not yet available" — it becomes submittable on its due date (by design)
- [ ] Cleanup rule: deleting an assignment is respected — the job never resurrects it once the hire ages out of the 72h window

## 7. Cache freshness

- [ ] **Immediate invalidation on mutations**: create a job → Open Jobs KPI ticks **6 → 7** on the next refresh (no 60s staleness); delete it → back to **6**. Same for interview create/status/schedule mutations. (Hire/application/onboarding/request/announcement/performance mutations already invalidated; jobs + interviews were the missing gaps — fixed this session)
- [ ] Cache is bounded (LRU, newest 100) and `_t` cache-busting params no longer create unbounded unique keys

## 8. Onboarding overview parity (read-only sanity)

- [ ] Checklist item **statuses** shown on the admin overview match exactly what the employee sees on their own onboarding page (same 32-item template merge, same due-meta, same status source) — spot-check any employee
- [ ] Known non-gating finding (report, do not block): the overview's aggregate `checklistTotal` reads the raw stored array, so employees with an empty stored checklist (23 today) show "0 of 0" in the header completion-rate math while their rows list 32 merged items — cosmetic skew in the overall rate, per-row progress cells are correct

## Cleanup / hygiene after the pass

- [ ] Delete all temp employees/assignments created for steps 3/6 (verify DB survey count returns to the pre-test value)
- [ ] Console clean on every page visited (no React errors, no failed network requests other than expected 401s before login)
- [ ] If any behavior diverges from this checklist, capture the exact row + number and open it as a defect before sign-off
