# Git Workflow

**Last Updated:** April 29, 2026

## Branch Strategy

```
main          → Production only, CI/CD deployments
develop       → Integration branch, all features merge here
feature/*     → Feature branches (feature/ats-pipeline)
fix/*         → Bug fixes (fix/jwt-expiry)
```

**Required merge path for all future work:**

```
feature branch → develop (PR) → main (PR)
```

Direct feature pushes to main are not allowed.

---

## Setup

```bash
# Initial setup
git clone https://github.com/tipanyya06/HRIS-V2.git
cd HRIS-V2
git checkout develop

# Create a feature branch
git checkout -b feature/your-feature-name
```

> Always verify your current branch before staging or committing.
> If you are on `main`, switch to `develop` or a new `feature/*` branch first.
>
> ```bash
git branch --show-current
git status --short --branch
```
>
> **Important:** Do not perform commits, pushes, or branch changes without explicit approval first. Always ask for permission and confirm the plan before making workflow changes.

---

## Pre-Commit Safety Checklist

Before you make any commit, follow this checklist:

- Confirm you are on the correct branch: `git branch --show-current`
- Confirm the working tree is clean for the intended changes: `git status --short --branch`
- Group related changes into a single commit scope
- Do not commit directly on `main`
- Prepare the full plan for the proposed commit and workflow changes
- Obtain explicit approval for the full plan before committing, pushing, or changing branches
- Update related markdown docs (`TODO_PRIVACY_POLICY.md`, `COMMIT_GROUP_REVIEW.md`, etc.) when package-level feature work is completed so documentation stays aligned with the actual commits.

## Commit Messages

Always verify your branch before committing. Do not commit directly on `main`.

Follow **Conventional Commits**:

```
feat: add interview scheduling API
fix: resolve JWT token expiry issue
docs: update database schema
test: add unit tests for applicant model
chore: upgrade dependencies
refactor: remove unused ApplyForm page
```

---

## Pull Request Workflow

1. Push to your feature branch
   ```bash
   git push origin feature/your-feature
   ```

2. Create PR on GitHub
   - Title: `feat: short description`
   - Description: List changes, reference issues
   - Target: `develop` branch (NOT `main`)

3. Code Review
   - Address feedback
   - Push updates (new commits added to PR automatically)

4. Merge
   - Squash and merge (one clean commit per feature)
   - Delete branch after merge

---

## Release to Production

```bash
git checkout main
git pull origin main
git merge develop
git tag -a v1.0.0 -m "Release version 1.0.0"
git push origin main
git push origin v1.0.0
```

---

## Test Policy

Always run full suite after each approved fix:
```bash
cd server
npx vitest run
```

Rules:
- Do NOT use `npm test`
- Test count must remain stable unless explicitly approved
- No test changes used to hide regressions
- Stop if a fix breaks unrelated flow and reassess before continuing

---

## Common Issues

### Branch Protection Error
```
Error: Protected branch requires PR review
```
→ Requires at least 1 approval before merging

### Merge Conflict
```bash
git pull origin develop
# Fix conflicts in editor
git add .
git commit -m "resolve merge conflict"
git push origin feature/your-feature
```

### Undo Last Commit
```bash
git reset --soft HEAD~1
```

---

## Best Practices

✅ Commit frequently with meaningful messages
✅ Keep branches short-lived (< 1 week)
✅ Always pull before pushing
✅ Never force push to shared branches
✅ Write tests for new features
✅ Link commits to GitHub issues: `git commit -m "fix: issue #42"`

---

## Commit Group Strategy (UI/Patch Work)

When doing UI patch or hardening work, group commits by scope:

| Group | Purpose | Commit Type |
|-------|---------|-------------|
| UI Navigation Fixes | Expose already-built functionality | `fix(ui): ...` |
| UI Hardening / Display Bug Fixes | Correct rendering issues | `fix(ui): ...` |
| Workflow UI Integrity Fixes | Ensure UI reflects documented flow | `fix(onboarding): ...` |
| Documentation Drift Cleanup | Bring docs in line with code | `docs: ...` |
| Dead Code / Cleanup | Remove unused UI | `refactor(ui): ...` |
| Product Scope Decision | New module or removal | `feat(admin): ...` or `refactor(admin): ...` |

Do not mix product scope decisions into unrelated patch commits.

---

*Madison 88 Git Workflow Guide*
