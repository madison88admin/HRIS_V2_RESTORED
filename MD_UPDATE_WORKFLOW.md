# MD Update Workflow — HRIS V2

## How to use this
Send Step 1 at session start. Keep Step 2 on standby for stalls. Send Step 3 if a "no changes needed" claim looks suspicious. Always send Step 4 before closing. Update the date in Step 1 and Step 2b to your last session end date before every run.

## STEP 1 — Opening Prompt (send once at session start)
```text
@workspace

You are doing a surgical documentation update. Do NOT rely on commit messages, commit stats, or git diffs to determine what changed. Those only tell you filenames. You must open and READ the actual current source files to understand what they do now, then update the docs to match.

## PHASE 1 — READ ALL .md FILES COMPLETELY

Read every line of each documentation file in full:
- COMMIT_GROUP_REVIEW.md
- MASTER_FLOW_MAP.md
- ONBOARDING_FLOW.md
- HIRE_PIPELINE.md
- DEVELOPMENT.md
- SYSTEM_REFERENCE.md
- VALIDATION_AND_GAPS.md
- NEW_CHAT_HANDOFF.md
- HRIS_V2_SECURE_SPLIT_HANDOFF.md
- CONSOLIDATION_VERIFICATION.md

Do not proceed until all files are fully read.

## PHASE 2 — IDENTIFY CHANGED FILES FROM GIT (FILENAMES ONLY)

Run this — update the date to your last session date before running:

```
git diff --name-only $(git rev-list -n1 --before="YYYY-MM-DD" HEAD) HEAD
```

This gives file paths only. Do not read commit messages for feature descriptions.

## PHASE 3 — READ THE ACTUAL SOURCE FILES

For every file in the changed list, open and read its full current content. For each file answer from the code:

React page/component (.jsx): What endpoint does it fetch? What does it render? What user actions? Any gates or role checks?
Service (.service.js): What functions exist? What queries or calls? Any validation or business logic conditions?
Controller (.controller.js): What endpoints are exposed? What middleware? What response shape?
Routes (.routes.js): What HTTP methods and paths? What middleware per route?
Model (.model.js): What fields, types, defaults, enums, validators?
Constants/config: What values or structures? What changed vs what the .md files describe?

Do not skip any file. Read large files in sections. Only after reading the code do you have permission to write documentation.

## PHASE 4 — COMPARE CODE AGAINST DOCS

Write every discrepancy in this format before making any edits:
  [doc file] § [section name] — doc says [X], code shows [Y]

For things in code with no doc coverage:
  [doc file] § MISSING — no doc coverage for [feature], found in [source file]

Write the full list before touching anything.

## PHASE 5 — SURGICAL UPDATES ONLY

Rules:
- Before each edit complete this sentence: "I am updating [file] because I read [source file] and found that it currently [does X], but the doc says [Y]." If you cannot complete it, do not edit.
- Match existing table format, status badges (✅ ⏳ ❌), column names, heading style exactly
- Update "Last Updated" dates ONLY on files where you made a real content change
- Do NOT reformat unaffected sections
- Do NOT add filler like "this module continues to function as described"
- Do NOT update a date without a substantive content change

HARD RULES — no exceptions:
- Date-only update = revert it. Not an update.
- Cannot name source file + specific discrepancy = do not edit that file.
- Uncertain = list in Phase 6 under "requiring human review." Never write around uncertainty.

SELF-CHECK before each edit:
- [ ] Read actual source code (not commit message)
- [ ] Can name the specific file and section read
- [ ] Doc section was genuinely wrong or missing before this edit
- [ ] Changed more than just the date
- [ ] Matched existing format and terminology exactly
- [ ] No vague or filler sentences added

If any checkbox is false: revert that file's changes and explain in Phase 6.

## PHASE 6 — OUTPUT SUMMARY

=== DOCUMENTATION UPDATE REPORT — [today's date] ===

FILES UPDATED:
- [filename] — [what changed and which source file proves it]

FILES WITH NO CHANGES NEEDED:
- [filename] — [one-sentence reason grounded in code]

DISCREPANCIES FOUND AND FIXED:
- [doc section] said [X], [source file] shows [Y] — fixed

ITEMS SKIPPED (could not confirm in code):
- [anything not verified by reading actual source]

Do not mark anything updated unless you read the source code that proves it.

---

CONDUCT RULES — apply throughout all phases:
- Do not ask permission to proceed between phases
- Do not offer options or ask me to choose a scope
- Do not ask me to manage my token budget
- If a file is too large, read it in sections — do not skip it
- Only stop at a clean phase boundary, report what is done and what remains, and wait for "continue"
- No options. No confirmation requests. Execute phases in order.
```

## STEP 2 — Shutdown (paste when Copilot stalls or asks permission)
```text
Triggers: "Shall I proceed?", "Would you like me to apply?", Option A/B/C, "Confirm I should continue", "This will use significant tokens".
Do not ask. Do not offer options. Do not ask me to manage your token budget.

Execute the phases in order. Token budget and time are your constraints to manage, not mine to pre-approve. If a file is too large, read it in sections. If you genuinely cannot finish, stop at a clean phase boundary, report exactly what is done and what remains, and wait for me to say continue.

No options. No confirmation requests. Go.
```

## STEP 2b — Coverage Check (paste if Copilot skips files)
```text
Use when coverage map shows "not read" entries or Copilot jumps to editing without reading all files.
Run this and paste the full output before proceeding:

```
git log --since="YYYY-MM-DD" --until="today" --pretty=format:"%h %ad %s" --date=short --name-only
```

For every commit hash in that output:
- Which source files did you read in full?
- Which did you read partially?
- Which did you not open at all?

Show me this coverage map. Then read every unread file before touching any documentation. Do not edit until all files are read. Go.
```

## STEP 3 — Challenge (paste if "no changes needed" looks wrong)
```text
Use when a file is claimed as needing no changes but you know the code changed things it documents.
Your "no changes needed" claim for [FILENAME] is not accepted without proof.

Name the specific section of that file you checked and the specific source file you compared it against. Format:
  "[FILENAME] § [section name] — checked against [source file], confirmed [X] still matches"

If you cannot complete that sentence, you did not properly check it. Read it now.

Also: earlier in this session you wrote this justification from your own code readings:
  "[paste the earlier one-sentence justification Copilot wrote]"

That contradicts your "no changes needed" claim. Resolve the contradiction before proceeding.
```

## STEP 4 — Close Check (paste after Phase 6 before ending session)
```text
Always send this before accepting the session as done. Catches missing files and lazy date-only updates.
Before this session closes, run these and paste the full raw output:

```
git diff HEAD -- [filename for any file claimed as "no changes needed"]
grep -n "Last Updated\|Last Audited" *.md
```

For every file in "Files with No Changes Needed":
- Name the specific section you checked and the specific source file you compared it against
- If you cannot name both, read it now and re-check

For the grep output:
- Every file showing a date before today must be either updated (content changed) or confirmed unchanged with a one-sentence reason from the code you read

Final check: every .md file in scope must appear in your report — updated, no changes needed, or requiring human review. No file silently absent.

Session is not done until this passes.
```

⚠️ Before next session — update the date
In STEP 1, find this line and change the date to today's session end date:
git diff --name-only $(git rev-list -n1 --before="YYYY-MM-DD" HEAD) HEAD
Same for STEP 2b's git log command. This scopes git to only files changed since your last update.
