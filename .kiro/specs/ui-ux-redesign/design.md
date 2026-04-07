# Design Document: UI/UX Redesign — Madison 88 HRIS

## Overview

This document describes the technical design for the Madison 88 HRIS frontend UI/UX redesign. The application is fully functional; the goal is to elevate visual quality, establish a consistent design system, and deliver a professional, polished experience across all portals — Public, Auth, Admin, Employee, and Applicant — without touching the backend.

All changes are frontend-only (React + Tailwind CSS). The redesign is organized into three layers:

1. **Design Token System** — a single source of truth in `tailwind.config.js`
2. **Shared Component Library** — polished, token-driven components in `client/src/components/ui/`
3. **Portal & Page Polish** — per-portal layout improvements and per-page consistency pass

The Admin Dashboard rebuild is the most complex deliverable and is specified in detail below.

---

## Architecture

The application is a React SPA (Vite) with a Node/Express backend. This redesign touches only the `client/` directory.

```
client/
  tailwind.config.js          ← design token source of truth
  src/
    index.css                 ← global font import (Inter)
    components/
      ui/                     ← shared component library
        Button.jsx
        Input.jsx
        Select.jsx
        Card.jsx
        StatusBadge.jsx
        Modal.jsx
        Table.jsx
        Toast.jsx / useToast.js
        PageHeader.jsx
        FiltersBar.jsx
        PaginationBar.jsx
        LoadingSpinner.jsx
        NotificationBell.jsx
        Badge.jsx              ← deprecated, replaced by StatusBadge
      layout/
        AdminLayout.jsx        ← sidebar + topbar shell
        EmployeeLayout.jsx
        Navbar.jsx             ← public navbar
        Footer.jsx
    pages/
      admin/                  ← admin portal pages
      employee/               ← employee portal pages
      applicant/              ← applicant portal pages
      public/                 ← public pages
      auth/                   ← login, signup, pending-approval
```

The design system flows top-down: tokens defined in `tailwind.config.js` → consumed by shared components → consumed by layout shells → consumed by pages.


---

## Components and Interfaces

### 1. Design Token System (`tailwind.config.js`)

**Current state:** Only `fontFamily` is extended. No brand color tokens, no radius scale, no shadow scale.

**Target state:**

```js
// tailwind.config.js
export default {
  theme: {
    extend: {
      colors: {
        brand: {
          primary:   '#1a3a5c',
          accent:    '#185FA5',
          highlight: '#2596BE',
          // shade variants
          'primary-light':  '#2a5080',
          'accent-light':   '#2070b8',
          'accent-dark':    '#0c447c',
        },
      },
      fontSize: {
        xs:   ['11px', { lineHeight: '16px' }],
        sm:   ['13px', { lineHeight: '20px' }],
        base: ['14px', { lineHeight: '20px' }],
        lg:   ['16px', { lineHeight: '24px' }],
        xl:   ['20px', { lineHeight: '28px' }],
        '2xl':['24px', { lineHeight: '32px' }],
        '3xl':['30px', { lineHeight: '36px' }],
      },
      borderRadius: {
        sm: '6px',
        md: '8px',
        lg: '12px',
        xl: '16px',
      },
      boxShadow: {
        card:     '0 1px 3px 0 rgb(0 0 0 / 0.08), 0 1px 2px -1px rgb(0 0 0 / 0.06)',
        dropdown: '0 4px 6px -1px rgb(0 0 0 / 0.1), 0 2px 4px -2px rgb(0 0 0 / 0.08)',
        modal:    '0 20px 25px -5px rgb(0 0 0 / 0.1), 0 8px 10px -6px rgb(0 0 0 / 0.08)',
      },
      fontFamily: {
        sans: ['Inter', 'system-ui', 'sans-serif'],
      },
    },
  },
};
```

`index.css` imports Inter from Google Fonts and sets `font-family: 'Inter', sans-serif` on `body`.

---

### 2. Button Component

Props interface:
```ts
variant: 'primary' | 'secondary' | 'danger' | 'ghost' | 'outline'
size:    'sm' | 'md' | 'lg'
isLoading?: boolean
isDisabled?: boolean
onClick?: () => void
children: ReactNode
```

Height map: `sm` → 28px, `md` → 34px, `lg` → 40px.

When `isLoading` is true: renders an SVG spinner (animated `stroke-dashoffset` circle), disables click handler.
When `isDisabled` is true: `opacity-50 cursor-not-allowed pointer-events-none`.
All variants: `transition-all active:scale-[0.98]`.

---

### 3. Input and Select Components

Input props:
```ts
label?: string
error?: string
prefix?: ReactNode
isDisabled?: boolean
// ...standard HTML input props
```

Height: 36px (`h-9`). Focus ring: `focus:ring-2 focus:ring-brand-accent focus:ring-offset-1`.
Error state: `border-red-400 focus:ring-red-400`, error message rendered below in `text-xs text-red-600`.
Prefix slot: absolute-positioned inside a relative wrapper, input gets `pl-9` when prefix is present.
Disabled: `bg-gray-50 cursor-not-allowed`.

Select mirrors Input exactly. Custom chevron: SVG `<path d="M6 9l6 6 6-6"/>` absolutely positioned right side.

---

### 4. Card Component

Props interface:
```ts
variant?: 'default' | 'flat' | 'elevated'
padding?: 'none' | 'sm' | 'md' | 'lg'
onClick?: () => void
children: ReactNode
className?: string
```

Variant styles:
- `default`: `bg-white border border-gray-200 shadow-card rounded-lg`
- `flat`: `bg-white border border-gray-200 rounded-lg` (no shadow)
- `elevated`: `bg-white shadow-modal rounded-lg` (no border)

Padding map: `none` → `p-0`, `sm` → `p-3`, `md` → `p-4` (default), `lg` → `p-6`.
When `onClick`: `cursor-pointer hover:shadow-dropdown hover:border-brand-accent transition-all`.

---

### 5. StatusBadge Component

Consolidates `Badge.jsx` and `StatusBadge.jsx`. `Badge.jsx` is deprecated.

Props:
```ts
status: string
size?: 'sm' | 'md'
```

Size map: `sm` → `text-[10px] px-2 py-0.5`, `md` → `text-[11px] px-2.5 py-0.5` (default).

Each rendered badge includes:
- A 4px colored dot (`w-1.5 h-1.5 rounded-full`) matching the badge color family
- A visually hidden `<span className="sr-only">` with the status text for screen readers
- The human-readable label

Fallback for unknown keys: neutral gray pill with capitalized raw string.

---

### 6. Modal Component

Props:
```ts
isOpen: boolean
onClose: () => void
title?: string
size?: 'sm' | 'md' | 'lg' | 'xl' | '2xl' | '3xl'
children: ReactNode
```

Size → max-width map: `sm`→384px, `md`→448px, `lg`→560px, `xl`→672px, `2xl`→800px, `3xl`→1024px.

Behavior:
- Backdrop click → `onClose()`
- `Escape` keydown → `onClose()` (via `useEffect` on `keydown`)
- Focus trap: `useEffect` queries all focusable elements inside the dialog and cycles Tab/Shift+Tab within them
- Entrance animation: backdrop `opacity-0 → opacity-100`, panel `scale-95 opacity-0 → scale-100 opacity-100` via Tailwind transition classes toggled on mount
- `role="dialog" aria-modal="true"` on the panel element

---

### 7. Table Component

Props:
```ts
columns: { key: string; label: string; render?: (row) => ReactNode }[]
data: object[]
isLoading?: boolean
emptyMessage?: string
striped?: boolean
stickyHeader?: boolean
onRowClick?: (row) => void
```

Loading state: 3 skeleton rows with `animate-pulse bg-gray-100` cells.
Empty state: centered icon + `emptyMessage` text.
Striped: odd rows `bg-white`, even rows `bg-gray-50`.
Sticky header: `thead` gets `sticky top-0 bg-white z-10`.
Row click: `cursor-pointer hover:bg-blue-50/40`.

---

### 8. Toast Component and `useToast` Hook

`useToast()` returns `{ toast }` where `toast({ type, message })` enqueues a notification.

Toast types and styles:
- `success`: green left-border, green tint bg, checkmark icon
- `error`: red left-border, red tint bg, × icon
- `warning`: amber left-border, amber tint bg, warning triangle icon
- `info`: blue left-border, blue tint bg, info circle icon

Each toast:
- `role="status"` (success/info) or `role="alert"` (error/warning)
- Auto-dismisses after 4000ms
- Progress bar: `width` transitions from 100% → 0% over 4s
- Close button: SVG × icon
- Entrance: `translate-y-2 opacity-0 → translate-y-0 opacity-100`
- Exit: `opacity-100 → opacity-0` before unmount

Multiple toasts stack vertically (newest on top) with `gap-2`.

---

### 9. PageHeader Component

Props:
```ts
title: string
subtitle?: string
breadcrumb?: string[]
tabs?: { label: string; value: string }[]
activeTab?: string
onTabChange?: (value: string) => void
action?: ReactNode
```

Renders:
1. Breadcrumb trail (if provided): `text-xs text-gray-400` with `›` separators, last item `text-gray-600`
2. Title row: `text-xl font-semibold text-brand-primary` + action slot right-aligned
3. Subtitle (if provided): `text-sm text-gray-500`
4. Tab bar (if provided): pill-style tabs below the title row
5. Bottom border: `border-b border-gray-200 pb-4 mb-4`

---

### 10. FiltersBar Component

Props:
```ts
search?: string
onSearch?: (value: string) => void
filters?: ReactNode        // arbitrary filter controls
onReset?: () => void
count?: number             // number of active filters
```

Layout: `Filters` label + vertical divider + search input (if `onSearch`) + `filters` slot + reset button (if `onReset`).
Active filter badge: small `bg-brand-accent text-white` pill on the `Filters` label when `count > 0`.
Reset button highlighted (amber outline) when `count > 0`.

---

### 11. PaginationBar Component

Props:
```ts
page: number
totalPages: number
totalRecords: number
pageSize?: number
onPage: (page: number) => void
```

Left: "Showing X–Y of Z records" (`text-sm text-gray-500`).
Center: page number buttons (hidden when `totalPages === 1`). Active page: `bg-brand-accent text-white`.
Right: Prev/Next using `<Button variant="secondary" size="sm">`.

---

### 12. LoadingSpinner Component

Props:
```ts
size?: 'xs' | 'sm' | 'md' | 'lg'
isFullPage?: boolean
label?: string
```

Size → dimension map: `xs`→16px, `sm`→20px, `md`→32px, `lg`→48px.
SVG circle: track `stroke="currentColor" className="text-gray-200"`, arc `className="text-brand-accent"` with `stroke-dasharray` animation.
Full-page: fixed overlay `inset-0 bg-white/80 flex items-center justify-center z-50`.

---

### 13. NotificationBell Component

Badge: `bg-brand-accent text-white text-[10px]`. Displays `9+` when count > 9.
Dropdown: `shadow-dropdown rounded-lg border border-gray-200 bg-white`.
Keyboard: Enter/Space opens, Escape closes, ArrowUp/ArrowDown navigate items.

---

### 14. Admin Portal Layout (`AdminLayout.jsx`)

**Sidebar header changes:**
- Replace text heading with `<img src="/darklogo.png" alt="Madison 88" className="h-10" />`
- Below logo: user name (`text-sm font-medium text-brand-primary`) + role (`text-xs text-gray-500`)

**Section group labels:**
- Add `border-t border-gray-100 pt-3 mt-1` above each section label (Recruitment, Workforce, Admin)

**Active nav item:**
- Replace current `bg-[#185FA5] border border-[#185FA5]` with `bg-brand-accent text-white relative`
- Add `before:absolute before:left-0 before:top-0 before:bottom-0 before:w-[3px] before:bg-brand-highlight before:rounded-r-sm` for the left accent bar

**Topbar changes:**
- Replace static `"Madison 88 HRIS"` with dynamic page title derived from `useLocation()` + a route→title map
- Replace email text with avatar: initials circle (`bg-brand-accent text-white rounded-full w-8 h-8`) + email text

---

### 15. Employee Portal Layout (`EmployeeLayout.jsx`)

Same changes as Admin sidebar/topbar (§14). Employee-specific: display employee's position/role below name.

---

### 16. Applicant Portal Layout (`ApplicantLayout.jsx`)

Apply same sidebar pattern: logo image, user name + "Applicant" role label, active state with left accent bar, dynamic topbar title.

---

### 17. Public Navbar (`Navbar.jsx`)

- Logo: `h-12` (48px), remove `shadow-md`, add `border-b border-gray-200`
- Scroll behavior: `useEffect` on `scroll` event; when `window.scrollY > 60` add `backdrop-blur-sm shadow-dropdown`

---

### 18. Admin Dashboard (`AdminDashboard.jsx`) — Detailed Spec

This is the most significant page-level change. The dashboard is rebuilt around six layout sections.

#### Section 1 — PageHeader
```jsx
<PageHeader
  breadcrumb={['Home', 'Dashboard']}
  title={`Good ${timeOfDay}, ${user.firstName}`}
  subtitle={formattedDate}
  action={<Button variant="primary" size="sm">Quick Action</Button>}
/>
```

#### Section 2 — Urgent Alert Bar
Computed from live stats. Priority: red > amber > blue.

| Condition | Style |
|---|---|
| `missed > 0 \|\| overdue > 0 \|\| expired > 0` | `border-l-4 border-red-500 bg-red-50` |
| `pending > 10 \|\| unread > 0` | `border-l-4 border-amber-400 bg-amber-50` |
| all clear | `border-l-4 border-blue-400 bg-blue-50` |

#### Section 3 — Primary Stat Row (grid-cols-4)

| Card | Icon color | Sub-badge |
|---|---|---|
| Total Employees | blue | — |
| Open Jobs | green | `% open rate` amber badge |
| Applications | amber | `% hire rate` green badge |
| Upcoming Interviews | purple | red badge if `missed > 0` |

#### Section 4 — Action-Required Row (grid-cols-4)

| Card | Data key | Red threshold | Amber threshold |
|---|---|---|---|
| Pending Requests | `dashboardStats.pendingRequests` | > 10 | > 0 |
| Unread Inquiries | `dashboardStats.unreadInquiries` | — | > 0 |
| Expired Trainings | `dashboardStats.expiredTrainings` | > 0 | — |
| Pre-Employment | `preEmploymentStats.inProgress` + `notStarted` | — | any > 0 |

Urgency color rules:
- `count === 0` → `text-gray-400`, neutral badge
- `count > 0` → `text-brand-accent`, amber badge
- `count > threshold` → `text-red-600`, red badge
- overdue/expired/missed → always red

#### Section 5 — Two-column main grid

Left (`flex-1`):
- **ATS Pipeline card**: each stage row shows `stage label | progress bar | count | → X% conversion to next stage`
  - Conversion % = `Math.round((nextStageCount / currentStageCount) * 100)` or `—` if current is 0
  - Stage fill colors: applied=`#b5d4f4`, screening=`#9fe1cb`, interview=`#7f77dd`, offer=`#5dcaa5`, hired=`#3b6d11`, rejected=`#e24b4a`
- **Recent Applications table**: `<Table>` with `StatusBadge` on stage column

Right (`w-[300px]`):
- **Pending Actions card**: existing items + new items for offboarding overdue, performance pending self-rating
- **Workforce Snapshot card**: fix `departments` showing `—` by falling back to `stats.employees?.departmentCount`

#### Section 6 — Three-column bottom grid

Col 1 — Open Positions: job title + department + slot count + `<StatusBadge status="active" />`

Col 2:
- **Onboarding Health widget**: progress bar (`completionRate %`) + 3-cell grid (Pending / In Progress / Complete)
- **Training Compliance widget**: 2-cell grid (In Progress count | Expired count with red bg if > 0) + warning icon if expired > 0

Col 3:
- **Upcoming Events**: birthdays, anniversaries, training expiring soon
- **Announcements preview**: latest 2 active announcements from `announcementStats`


---

## Data Models

No new data models are introduced. This redesign is purely presentational. The relevant data shapes already returned by the `/reports/dashboard` API endpoint are:

```ts
// Already available — no new API calls needed
dashboardStats: {
  pendingRequests: number,
  unreadInquiries: number,
  expiredTrainings: number,
}
onboardingStats: {
  completionRate: number,   // 0–100
  pending: number,
  inProgress: number,
  complete: number,
}
preEmploymentStats: {
  inProgress: number,
  notStarted: number,
}
offboardingStats: {
  overdue: number,
}
interviewStats: {
  missed: number,
  upcoming: number,
}
performanceStats: {
  pendingSelfRating: number,
}
surveyStats: {
  responseRate: number,     // 0–100
}
announcementStats: {
  active: number,
  latest: { title: string; createdAt: string }[],
}
```

Design token values (not runtime data):

| Token | Value |
|---|---|
| `brand.primary` | `#1a3a5c` |
| `brand.accent` | `#185FA5` |
| `brand.highlight` | `#2596BE` |
| `shadow-card` | `0 1px 3px 0 rgb(0 0 0 / 0.08)` |
| `shadow-dropdown` | `0 4px 6px -1px rgb(0 0 0 / 0.1)` |
| `shadow-modal` | `0 20px 25px -5px rgb(0 0 0 / 0.1)` |

---

## Correctness Properties

*A property is a characteristic or behavior that should hold true across all valid executions of a system — essentially, a formal statement about what the system should do. Properties serve as the bridge between human-readable specifications and machine-verifiable correctness guarantees.*

### Property 1: Button variant and size classes are always applied

*For any* valid `variant` value (`primary`, `secondary`, `danger`, `ghost`, `outline`) and any valid `size` value (`sm`, `md`, `lg`), the rendered Button element must contain the CSS classes that correspond to that variant and size combination — no variant or size should silently fall through to a default.

**Validates: Requirements 2.1, 2.2**

---

### Property 2: StatusBadge covers all known status keys without fallback

*For any* status key in the known set (all employee, ATS, job, performance, request, and priority statuses), the rendered StatusBadge must not apply the neutral gray fallback style — it must apply a semantically meaningful color class.

**Validates: Requirements 5.1, 5.4**

---

### Property 3: Input label is always associated with its input element

*For any* Input rendered with a `label` prop, the `<label>` element's `htmlFor` attribute must equal the `<input>` element's `id` attribute, ensuring correct screen-reader association.

**Validates: Requirements 3.1, 23.2**

---

### Property 4: PaginationBar record range is always mathematically correct

*For any* combination of `page`, `pageSize`, and `totalRecords`, the displayed "Showing X–Y of Z records" text must satisfy: `X = (page - 1) * pageSize + 1`, `Y = min(page * pageSize, totalRecords)`, `Z = totalRecords`.

**Validates: Requirements 11.3**

---

### Property 5: NotificationBell badge caps at "9+"

*For any* unread count greater than 9, the badge text rendered by NotificationBell must be exactly `"9+"` rather than the raw number.

**Validates: Requirements 13.2**

---

### Property 6: Active sidebar nav item always has the correct active classes

*For any* portal sidebar (Admin, Employee, Applicant) and any nav item whose path matches the current route, the rendered nav item must have the `bg-brand-accent` background class, `text-white` text class, and the 3px left accent bar pseudo-element class — and no other nav item in the same sidebar should have those classes simultaneously.

**Validates: Requirements 14.3, 15.3, 16.3**

---

### Property 7: Topbar page title matches the active route

*For any* route in the Admin or Employee portal, the page title displayed in the Topbar must match the human-readable label defined in the route→title map for that route — it must never display the static string `"Madison 88 HRIS"`.

**Validates: Requirements 14.5, 15.4**

---

### Property 8: Toast type always produces the correct semantic role

*For any* toast with type `error` or `warning`, the rendered toast element must have `role="alert"`. *For any* toast with type `success` or `info`, the rendered toast element must have `role="status"`.

**Validates: Requirements 8.2, 23.6**

---

### Property 9: Card variant always produces distinct visual classes

*For any* valid `variant` value (`default`, `flat`, `elevated`), the rendered Card must apply a distinct combination of shadow and border classes — no two variants should produce identical class output.

**Validates: Requirements 4.1**

---

### Property 10: LoadingSpinner size always produces the correct dimension class

*For any* valid `size` value (`xs`, `sm`, `md`, `lg`), the rendered LoadingSpinner SVG must have the dimension class corresponding to that size (16px, 20px, 32px, 48px respectively).

**Validates: Requirements 12.1**

---

### Property 11: Admin portal pages always include required shared components

*For any* Admin portal page, the rendered output must include a `PageHeader` component. For pages with filter controls, a `FiltersBar` must be present. For pages with tabular data, a `Table` and `PaginationBar` must be present. For pages with status indicators, `StatusBadge` must be used.

**Validates: Requirements 19.1, 19.2, 19.3, 19.4, 19.5**

---

## Error Handling

### Component-level errors

- **API fetch failure (AdminDashboard):** Renders a styled error card (`bg-red-50 border-l-4 border-red-500`) with the error message and a "Retry" button that re-invokes `fetchDashboard()`.
- **Missing/null stat values:** All stat accessors use optional chaining with `|| 0` fallback. The `toNumber()` helper guards against `NaN` and `null`.
- **Unknown StatusBadge status:** Falls back to neutral gray pill with capitalized raw string — never throws.
- **Unknown Button variant/size:** Falls back to `primary`/`md` defaults — never throws.

### Form validation errors

- Input `error` prop: red border + red focus ring + error message below field.
- Login/Signup: error messages rendered as styled alert (`border-l-4 border-red-400 bg-red-50`) above the form.

### Toast error feedback

All create/update/delete actions in Admin, Employee, and Applicant portals call `toast({ type: 'error', message })` on API failure, so the user always receives feedback.

---

## Testing Strategy

### Dual Testing Approach

Both unit tests and property-based tests are required. They are complementary:
- **Unit tests** verify specific examples, edge cases, and integration points
- **Property tests** verify universal behaviors across many generated inputs

### Property-Based Testing

**Library:** [fast-check](https://github.com/dubzzz/fast-check) (JavaScript/TypeScript, works with Vitest/Jest).

Each property test runs a minimum of **100 iterations** (fast-check default is 100; set `{ numRuns: 100 }` explicitly).

Each test is tagged with a comment referencing the design property:
```js
// Feature: ui-ux-redesign, Property 1: Button variant and size classes are always applied
```

**Property test mapping:**

| Design Property | Test file | fast-check arbitraries |
|---|---|---|
| P1: Button variant/size classes | `Button.test.jsx` | `fc.constantFrom(...variants)`, `fc.constantFrom(...sizes)` |
| P2: StatusBadge known keys | `StatusBadge.test.jsx` | `fc.constantFrom(...knownStatusKeys)` |
| P3: Input label association | `Input.test.jsx` | `fc.string()` for label text |
| P4: PaginationBar range text | `PaginationBar.test.jsx` | `fc.integer`, `fc.integer` for page/total |
| P5: NotificationBell 9+ cap | `NotificationBell.test.jsx` | `fc.integer({ min: 10, max: 999 })` |
| P6: Active sidebar nav item | `AdminLayout.test.jsx` | `fc.constantFrom(...navPaths)` |
| P7: Topbar page title | `AdminLayout.test.jsx` | `fc.constantFrom(...routePaths)` |
| P8: Toast role attribute | `Toast.test.jsx` | `fc.constantFrom('success','error','warning','info')` |
| P9: Card variant classes | `Card.test.jsx` | `fc.constantFrom('default','flat','elevated')` |
| P10: LoadingSpinner size | `LoadingSpinner.test.jsx` | `fc.constantFrom('xs','sm','md','lg')` |
| P11: Admin page components | `AdminPages.test.jsx` | `fc.constantFrom(...adminPageComponents)` |

### Unit Tests

Unit tests focus on specific examples, edge cases, and error conditions that properties don't cover:

- **Button:** `isLoading` renders SVG spinner, `isDisabled` applies opacity + cursor, click suppressed when loading
- **Input:** `error` prop shows red border + message, `prefix` slot renders inside container, disabled state
- **Select:** custom chevron SVG present, matches Input height/padding classes
- **Modal:** backdrop click calls `onClose`, Escape key calls `onClose`, `role="dialog"` + `aria-modal="true"` present, size classes applied
- **Table:** skeleton rows when `isLoading`, empty state message when data is empty, `onRowClick` adds cursor-pointer
- **Toast:** close button dismisses, progress bar element present, multiple toasts stack
- **PageHeader:** breadcrumb renders with separators, tabs render when provided, action slot renders
- **FiltersBar:** reset button highlighted when `count > 0`, search input present when `onSearch` provided
- **StatusBadge:** dot indicator present, sr-only span present, unknown key fallback
- **NotificationBell:** badge hidden when count is 0, dropdown renders on click
- **AdminDashboard:** urgent alert bar shows red when `missed > 0`, action-required cards show correct urgency colors, ATS conversion % computed correctly
- **AdminLayout:** logo image renders, user name + role displayed, mobile sidebar toggle works

### Test Configuration

```js
// vitest.config.js (already exists or add to vite.config.js)
test: {
  environment: 'jsdom',
  setupFiles: ['./src/test/setup.js'],
}
```

Run tests once (no watch mode):
```bash
npx vitest --run
```
