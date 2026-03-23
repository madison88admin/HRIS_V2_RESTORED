# Madison 88 HRIS/ATS — Copilot Instructions
> Stack: React 18 + Vite | Node/Express | MongoDB | JWT+AES-256 | Brevo | Supabase
> Version: v3.1.1 | HEAD: 507081d

---

## GROUND RULES
- Do NOT rewrite existing code. Add or patch only what is explicitly described.
- Work only on files I name. Do not touch adjacent modules.
- State changed files + why before I review anything.
- ES Modules only — import/export everywhere. Never require().

---

## SYSTEM OVERVIEW
Madison 88 is a full HRIS/ATS. Users move through: applicant → hired → employee.

### User Roles
super-admin | admin | hr | employee | applicant

- super-admin: full system access, manages other admins
- admin: core HR operations, hiring, reports
- hr: HR-specific functions, training, benefits
- employee: internal dashboard and profile
- applicant: job application portal only, no employee access

---

## ARCHITECTURE

### Backend
- Auth: JWT-based, stored in req.user after verifyToken middleware
- userId: always from req.user.id — never from request body
- Errors: always return { error: 'string' } — never expose stack traces
- Logging: Winston only — logger.info / logger.error / logger.warn — no console.log
- Models: Mongoose schemas with validation and pre-save hooks
- User model: modules/auth/user.model.js — single source of truth, filter by role
- Field names (case-sensitive): governmentIds.philhealth | emergencyContact.contact
- Pagination: import { paginate } from utils/paginate.js — never inline math
- Response shape: { success: true, data, total, page, totalPages }
- Email: non-blocking, always try/catch, logger.error() on failure
- logActivity: after success, before res.json(), fire-and-forget, never blocking
- Route protection: verifyToken first, then employee routes, then requireRole
- JSDoc on every route and model field

### Frontend
- State: Zustand for auth store — React hooks for component state
- API: import api from 'lib/api.js' only — no direct axios or fetch
- Routes: protected routes redirect unauthorized users based on role
- import React from "react" at top of every JSX file
- Button props: isLoading={bool} isDisabled={bool} — never disabled= or loading=
- Rendering: ternary conditionals only — never && short-circuit rendering
- Error extraction:
	const extractErrorMessage = (err, fb) => {
		const m = err?.response?.data?.error;
		if (typeof m === "string") return m;
		return fb;
	}
- Response guard: res.data?.data || res.data || [] with Array.isArray() check
- Tailwind only — inline style only for brand hex: #223B5B #2596BE #162840
- Badges: inline spans only — no Badge component
- Debounce: 500ms setTimeout/clearTimeout, reset page to 1 on search change

---

## BACKLOG — DO NOT TOUCH WITHOUT EXPLICIT INSTRUCTION
- Job slot decrement on hire
- Offer letter PDF generation
- Token blacklist / JTI
- byDepartment filter bug in reports
