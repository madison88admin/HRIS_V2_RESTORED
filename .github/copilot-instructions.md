Madison 88 HRIS/ATS - v3.1.1 | HEAD: 8a7ef88
Stack: React+Vite | Node/Express | MongoDB | JWT+AES-256 | Brevo | Supabase

GROUND RULES:
- Do NOT rewrite existing code. Add or patch only what is explicitly described.
- Work only on files I name. Do not touch adjacent modules.
- State changed files + why before I review anything.

CONVENTIONS (backend):
- User model: modules/auth/user.model.js - single source of truth, filter by role
- Field names: governmentIds.philhealth | emergencyContact.contact (case-sensitive)
- Pagination: import { paginate } from utils/paginate.js - never inline math
- Response shape: { success: true, data, total, page, totalPages }
- Email: non-blocking, always try/catch, logger.error() on failure
- logActivity: after success, before res.json(), fire-and-forget, never blocking
- Route protection: verifyToken first, then employee routes, then requireRole
- No console.log - Winston only (logger.info / logger.error / logger.warn)
- JSDoc on every route and model field

CONVENTIONS (frontend):
- import React from "react" at top of every JSX file
- API calls: import api from 'lib/api.js' only - no direct axios or fetch
- Button props: isLoading={bool} isDisabled={bool} - never disabled= or loading=
- Error extraction: const extractErrorMessage = (err, fb) => { const m = err?.response?.data?.error; if (typeof m === "string") return m; return fb; }
- Response guard: res.data?.data || res.data || [] with Array.isArray() check
- Tailwind only - inline style only for hex: #223B5B #2596BE #162840
- Badges: inline spans only, no Badge component
- Debounce: 500ms setTimeout/clearTimeout, reset page to 1 on search change

BACKLOG (do not touch without explicit instruction):
- Job slot decrement on hire
- Offer letter PDF generation
- Token blacklist / JTI
- byDepartment filter bug in reports
