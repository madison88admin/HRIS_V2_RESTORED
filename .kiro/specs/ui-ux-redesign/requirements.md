# Requirements Document

## Introduction

This feature covers a comprehensive UI/UX redesign and polish of the Madison 88 HRIS & ATS frontend. The application is fully functional; the goal is to elevate visual quality, establish a consistent design system, and deliver a professional, polished experience across all portals — Public, Auth, Admin, Employee, and Applicant — without touching the backend.

The redesign targets: a unified design token system (colors, typography, spacing, shadows), a fully refactored shared component library, and per-portal layout and page polish. All changes are frontend-only (React + Tailwind CSS).

## Glossary

- **Design_System**: The unified set of design tokens, component variants, and usage guidelines that govern the visual language of the application.
- **Token**: A named design variable (color, spacing, radius, shadow, font size) defined in `tailwind.config.js` and reused across all components.
- **UI_Component**: A shared React component in `client/src/components/ui/` consumed by pages across all portals.
- **Layout_Component**: A shell component in `client/src/components/layout/` that provides navigation, sidebar, and page structure for a portal.
- **Portal**: A distinct user-facing section of the application — Public, Auth, Admin, Employee, or Applicant.
- **Admin_Portal**: The portal served under `/admin/*` used by admin, super-admin, and hr roles.
- **Employee_Portal**: The portal served under `/employee/*` used by employees.
- **Applicant_Portal**: The portal served under `/applicant/*` used by job applicants.
- **Public_Pages**: The publicly accessible pages served under `/`, `/careers`, `/about-us`, `/contact-us`, `/job-board`, and `/meeting-calendar`.
- **Auth_Pages**: The login, signup, and pending-approval pages.
- **Brand_Primary**: The primary brand color `#1a3a5c` (dark navy), used for headings, active states, and primary actions.
- **Brand_Accent**: The accent color `#185FA5` (medium blue), used for interactive elements and CTAs.
- **Brand_Highlight**: The highlight color `#2596BE` (sky blue), used for decorative accents on public pages.
- **Sidebar**: The left-side navigation panel present in Admin and Employee portals.
- **Topbar**: The top navigation bar present in all portal layouts.
- **PageHeader**: The shared `PageHeader` UI component that renders a page title, optional subtitle, and optional action slot.
- **Toast**: The transient notification component rendered at the bottom-right of the viewport.
- **StatusBadge**: The shared component that renders a colored pill label for entity statuses (employee, ATS stage, job, request, etc.).
- **FiltersBar**: The shared component that wraps filter controls above data tables.
- **PaginationBar**: The shared component that renders page navigation below data tables.

---

## Requirements

### Requirement 1: Design Token System

**User Story:** As a developer, I want a single source of truth for all design tokens, so that colors, typography, spacing, and shadows are consistent across every component and page without manual duplication.

#### Acceptance Criteria

1. THE Design_System SHALL define all brand colors (`brand.primary`, `brand.accent`, `brand.highlight`, and their shade variants) as named Tailwind tokens in `tailwind.config.js`.
2. THE Design_System SHALL define a typography scale with at minimum: `xs` (11px), `sm` (13px), `base` (14px), `lg` (16px), `xl` (20px), `2xl` (24px), `3xl` (30px) mapped to Tailwind `fontSize` tokens.
3. THE Design_System SHALL define a consistent border-radius scale: `sm` (6px), `md` (8px), `lg` (12px), `xl` (16px) as Tailwind `borderRadius` tokens.
4. THE Design_System SHALL define a shadow scale: `card` (subtle card shadow), `dropdown` (elevated dropdown shadow), `modal` (modal overlay shadow) as Tailwind `boxShadow` tokens.
5. THE Design_System SHALL define the primary font stack as `Inter` (sans-serif) applied globally via `index.css`, replacing the current system-font fallback stack.
6. WHEN a developer uses a brand color, spacing value, or shadow in any component, THE Design_System SHALL provide a named token so that no raw hex values or arbitrary pixel values are needed for standard design decisions.

---

### Requirement 2: Button Component

**User Story:** As a developer, I want a polished, consistent Button component, so that all interactive actions across every portal look and behave uniformly.

#### Acceptance Criteria

1. THE Button SHALL support variants: `primary`, `secondary`, `danger`, `ghost`, and a new `outline` variant (transparent background, brand-accent border and text).
2. THE Button SHALL support sizes: `sm` (28px height), `md` (34px height), `lg` (40px height), each with proportional padding and font size.
3. WHEN `isLoading` is true, THE Button SHALL render a proper SVG spinner (replacing the current emoji spinner `⏳`) and suppress the click handler.
4. WHEN `isDisabled` is true, THE Button SHALL render with reduced opacity and a `not-allowed` cursor.
5. THE Button SHALL apply a smooth `transition-all` with a subtle `active:scale-[0.98]` press effect on all variants.
6. THE Button SHALL use Design_System tokens for all color, radius, and shadow values — no raw hex values.

---

### Requirement 3: Input and Select Components

**User Story:** As a developer, I want consistent, accessible form controls, so that all forms across every portal share the same visual language and interaction states.

#### Acceptance Criteria

1. THE Input SHALL have a default height of 36px (up from 34px) with `px-3 py-2` padding and `rounded-md` border radius.
2. THE Input SHALL render a visible focus ring using `brand.accent` color with a 2px offset ring on focus.
3. WHEN an `error` prop is provided, THE Input SHALL render a red border and red focus ring, and display the error message below the field.
4. THE Input SHALL support a `prefix` slot (e.g., a search icon) rendered inside the left side of the input container.
5. THE Select SHALL match the Input component's height, padding, border, focus ring, and error styles exactly.
6. THE Select SHALL render a custom chevron-down icon replacing the native browser arrow, using a consistent SVG icon.
7. WHEN `isDisabled` is true, THE Input and THE Select SHALL render with a `bg-gray-50` background and `cursor-not-allowed`.

---

### Requirement 4: Card Component

**User Story:** As a developer, I want a flexible Card component, so that content containers across all portals have consistent elevation, spacing, and hover behavior.

#### Acceptance Criteria

1. THE Card SHALL support a `variant` prop with values: `default` (white background, subtle border, `shadow-card`), `flat` (white background, border only, no shadow), and `elevated` (white background, stronger shadow, no border).
2. THE Card SHALL support a `padding` prop with values: `none`, `sm` (12px), `md` (16px, default), `lg` (24px).
3. WHEN an `onClick` prop is provided, THE Card SHALL render with `cursor-pointer` and a hover state that increases shadow and slightly shifts border color to `brand.accent`.
4. THE Card SHALL use Design_System tokens for all color, radius, and shadow values.

---

### Requirement 5: Badge and StatusBadge Components

**User Story:** As a developer, I want unified badge components, so that status labels are visually consistent and semantically correct across all portals.

#### Acceptance Criteria

1. THE StatusBadge SHALL consolidate all status mappings from both `Badge.jsx` and `StatusBadge.jsx` into a single `StatusBadge` component, eliminating the duplicate `Badge` component for status display.
2. THE StatusBadge SHALL support a `size` prop: `sm` (10px text, 2px/8px padding) and `md` (11px text, 2px/10px padding, default).
3. THE StatusBadge SHALL render a small colored dot indicator (4px circle) before the label text for all statuses.
4. THE StatusBadge SHALL cover all existing status keys: employee statuses, ATS stages, job statuses, performance statuses, request statuses, and priority levels.
5. WHEN an unrecognized status key is passed, THE StatusBadge SHALL render a neutral gray pill with the raw status string capitalized.

---

### Requirement 6: Modal Component

**User Story:** As a developer, I want a polished Modal component, so that all dialogs across the application have consistent animation, sizing, and accessibility behavior.

#### Acceptance Criteria

1. THE Modal SHALL animate on open with a fade-in backdrop and a subtle scale-up (`scale-95` to `scale-100`) entrance for the dialog panel.
2. THE Modal SHALL support sizes: `sm` (384px), `md` (448px), `lg` (560px), `xl` (672px), `2xl` (800px), `3xl` (1024px).
3. THE Modal SHALL render a close button using a proper SVG `×` icon (replacing the current text `✕`).
4. WHEN the backdrop is clicked, THE Modal SHALL call `onClose`.
5. WHEN the `Escape` key is pressed while the Modal is open, THE Modal SHALL call `onClose`.
6. THE Modal SHALL trap focus within the dialog panel while open.
7. THE Modal SHALL render the title in `text-lg font-semibold text-brand-primary` and a divider line below the header.

---

### Requirement 7: Table Component

**User Story:** As a developer, I want a polished Table component, so that all data tables across the Admin portal have consistent styling, hover states, and empty/loading states.

#### Acceptance Criteria

1. THE Table SHALL support a `striped` prop that applies alternating row background colors (`white` / `gray-50`) for improved readability.
2. THE Table SHALL render column headers with a sticky `top-0` position when the table is inside a scrollable container.
3. WHEN `isLoading` is true, THE Table SHALL render a skeleton loading state (3 placeholder rows with animated pulse) instead of the LoadingSpinner component.
4. WHEN `data` is empty and `isLoading` is false, THE Table SHALL render an empty state with a centered icon and the `emptyMessage` text.
5. THE Table SHALL support a `onRowClick` prop; WHEN provided, each row SHALL render with `cursor-pointer` and a hover highlight.
6. THE Table SHALL support a `stickyHeader` prop that makes the `thead` sticky within a scrollable wrapper.

---

### Requirement 8: Toast Component

**User Story:** As a developer, I want a polished Toast notification system, so that feedback messages are visually consistent and non-intrusive across all portals.

#### Acceptance Criteria

1. THE Toast SHALL animate in from the bottom-right with a slide-up and fade-in transition, and animate out with a fade-out transition before unmounting.
2. THE Toast SHALL support types: `success` (green), `error` (red), `warning` (amber), `info` (blue), each with a matching left-border accent, icon, and background tint (replacing the current solid background colors).
3. THE Toast SHALL render a close button (SVG `×` icon) that dismisses the toast immediately.
4. THE Toast SHALL auto-dismiss after 4 seconds (up from 3 seconds) with a visible countdown progress bar at the bottom of the toast.
5. WHEN multiple toasts are queued, THE Toast system SHALL stack them vertically with a gap, newest on top.

---

### Requirement 9: PageHeader Component

**User Story:** As a developer, I want a consistent PageHeader component, so that every portal page has a uniform title, subtitle, and action area layout.

#### Acceptance Criteria

1. THE PageHeader SHALL render the title in `text-xl font-semibold text-brand-primary` (20px, matching current style).
2. THE PageHeader SHALL support a `breadcrumb` prop that renders a small breadcrumb trail above the title.
3. THE PageHeader SHALL support a `tabs` prop that renders a tab bar below the title/subtitle row for pages with multiple views.
4. THE PageHeader SHALL maintain the existing `action` slot for right-aligned action buttons.
5. THE PageHeader SHALL render a bottom border separator line below the header block.

---

### Requirement 10: FiltersBar Component

**User Story:** As a developer, I want a consistent FiltersBar component, so that all filter toolbars above data tables share the same layout, spacing, and reset behavior.

#### Acceptance Criteria

1. THE FiltersBar SHALL support a `search` prop that renders a search Input with a magnifying-glass prefix icon as the first filter control.
2. THE FiltersBar SHALL visually separate the "Filters" label from the filter controls with a vertical divider.
3. WHEN `onReset` is provided and at least one filter has a non-default value, THE FiltersBar SHALL highlight the reset button to indicate active filters.
4. THE FiltersBar SHALL support a `count` prop that displays the number of active filters as a small badge on the "Filters" label.

---

### Requirement 11: PaginationBar Component

**User Story:** As a developer, I want a polished PaginationBar component, so that all paginated data views have consistent navigation controls.

#### Acceptance Criteria

1. THE PaginationBar SHALL render Prev/Next buttons using the shared Button component (`variant="secondary"`, `size="sm"`).
2. THE PaginationBar SHALL render page number buttons with the active page highlighted using `brand.accent` background.
3. THE PaginationBar SHALL display the record range summary ("Showing X–Y of Z records") on the left side.
4. WHEN `totalPages` is 1, THE PaginationBar SHALL hide the page number buttons and only show the record summary.

---

### Requirement 12: LoadingSpinner Component

**User Story:** As a developer, I want a consistent LoadingSpinner, so that all loading states across the application use the same visual indicator.

#### Acceptance Criteria

1. THE LoadingSpinner SHALL support sizes: `xs` (16px), `sm` (20px), `md` (32px, default), `lg` (48px).
2. THE LoadingSpinner SHALL use `brand.accent` as the active arc color and `gray-200` as the track color.
3. WHEN `isFullPage` is true, THE LoadingSpinner SHALL render centered in a full-viewport overlay with a semi-transparent white background.
4. THE LoadingSpinner SHALL support a `label` prop that renders a small text label below the spinner.

---

### Requirement 13: NotificationBell Component

**User Story:** As a developer, I want a polished NotificationBell, so that the notification indicator in all portal topbars is visually consistent and accessible.

#### Acceptance Criteria

1. THE NotificationBell SHALL render the unread count badge using `brand.accent` background with white text.
2. WHEN the unread count exceeds 9, THE NotificationBell SHALL display "9+" instead of the raw number.
3. THE NotificationBell SHALL render the dropdown panel with `shadow-dropdown` and `rounded-lg` styling.
4. THE NotificationBell SHALL support keyboard navigation (Enter/Space to open, Escape to close, arrow keys to navigate items).

---

### Requirement 14: Admin Portal Layout and Sidebar

**User Story:** As an admin user, I want a polished Admin portal shell, so that navigation is clear, visually organized, and professional.

#### Acceptance Criteria

1. THE Sidebar SHALL render the Madison 88 logo image (from `/darklogo.png`) in the sidebar header instead of the current text-only "Madison 88" heading.
2. THE Sidebar SHALL visually distinguish section group labels (Recruitment, Workforce, Admin) with a subtle top border separator above each group.
3. WHEN a sidebar nav item is active, THE Sidebar SHALL render it with `brand.accent` background, white text, and a 3px left accent bar.
4. THE Sidebar SHALL display the logged-in user's name and role below the logo in the sidebar header.
5. THE Topbar SHALL display the current page title (derived from the active route) instead of the static "Madison 88 HRIS" text.
6. THE Topbar SHALL render the user's avatar (initials-based fallback if no profile picture) next to the email address.
7. WHEN the sidebar is collapsed on mobile, THE Sidebar SHALL animate in/out with a smooth slide transition.

---

### Requirement 15: Employee Portal Layout and Sidebar

**User Story:** As an employee, I want a polished Employee portal shell, so that I can navigate my workspace clearly and feel the app is professional.

#### Acceptance Criteria

1. THE Employee_Portal Sidebar SHALL render the Madison 88 logo image in the sidebar header, matching the Admin portal sidebar style.
2. THE Employee_Portal Sidebar SHALL display the employee's name and role/position below the logo.
3. WHEN a sidebar nav item is active, THE Employee_Portal Sidebar SHALL apply the same active state style as the Admin portal (brand.accent background, white text, left accent bar).
4. THE Employee_Portal Topbar SHALL display the current page title derived from the active route.
5. THE Employee_Portal Topbar SHALL render the employee's avatar next to their email.

---

### Requirement 16: Applicant Portal Layout

**User Story:** As an applicant, I want a polished Applicant portal shell, so that my job application experience feels professional and trustworthy.

#### Acceptance Criteria

1. THE Applicant_Portal layout SHALL use a consistent sidebar or top-navigation pattern matching the visual style of the Admin and Employee portals.
2. THE Applicant_Portal navigation SHALL include links to: Dashboard, My Applications, Saved Jobs, Interviews, Pre-Employment.
3. WHEN a nav item is active, THE Applicant_Portal navigation SHALL apply the same active state style as the other portals.
4. THE Applicant_Portal layout SHALL display the applicant's name and a logout option.

---

### Requirement 17: Public Pages

**User Story:** As a visitor, I want polished public pages, so that the Madison 88 brand is presented professionally and the job board is easy to use.

#### Acceptance Criteria

1. THE Navbar SHALL use the Madison 88 logo image (`/darklogo.png`) at a consistent height (48px) and apply a subtle bottom border instead of the current `shadow-md`.
2. WHEN the user scrolls past 60px, THE Navbar SHALL apply a backdrop-blur and slightly elevated shadow to indicate scroll state.
3. THE Home page hero section SHALL render the headline and subheadline with improved typographic hierarchy using Design_System tokens.
4. THE Careers page and THE JobBoard page SHALL render job listing cards with consistent card styling using the Card component.
5. THE ContactUs page SHALL render the contact form using the shared Input, Select, and Button components.
6. THE Footer SHALL render with the brand primary color background, white text, and organized link columns.

---

### Requirement 18: Auth Pages

**User Story:** As a user, I want polished login and signup pages, so that my first impression of the platform is professional and the forms are easy to use.

#### Acceptance Criteria

1. THE Login page SHALL render the Madison 88 logo image above the form card instead of the current text-only heading.
2. THE Login page SHALL use the shared Input and Button components for the email, password fields, and submit button.
3. THE Login page SHALL render error and warning messages using a styled alert component consistent with the Design_System (left-border accent, icon, colored background tint).
4. THE Signup page SHALL render the multi-step progress bar using `brand.accent` color and smooth width transitions.
5. THE Signup page SHALL use the shared Input and Select components for all form fields, replacing the raw `<input className="input">` pattern.
6. THE PendingApproval page SHALL render a centered, card-based layout with a clear status illustration or icon, a descriptive message, and a logout button.

---

### Requirement 19: Admin Portal Pages — Consistency Pass

**User Story:** As an admin user, I want all Admin portal pages to have a consistent layout and visual style, so that the portal feels like a unified product.

#### Acceptance Criteria

1. THE Admin_Portal SHALL use the PageHeader component on every page with a consistent title, optional subtitle, and action slot.
2. THE Admin_Portal SHALL use the FiltersBar component on every page that has search or filter controls.
3. THE Admin_Portal SHALL use the Table component on every page that displays tabular data.
4. THE Admin_Portal SHALL use the PaginationBar component on every page that has paginated data.
5. THE Admin_Portal SHALL use the StatusBadge component for all status indicators, replacing any inline status styling.
6. THE Admin_Portal SHALL use the Modal component for all create/edit/detail dialogs, replacing any inline modal implementations.
7. WHEN an Admin_Portal page performs a create, update, or delete action, THE Admin_Portal SHALL display a Toast notification confirming the result.

---

### Requirement 20: Employee Portal Pages — Consistency Pass

**User Story:** As an employee, I want all Employee portal pages to have a consistent layout and visual style, so that the portal feels cohesive and easy to use.

#### Acceptance Criteria

1. THE Employee_Portal SHALL use the PageHeader component on every page.
2. THE Employee_Portal SHALL use the Card component for all content containers (profile sections, announcement cards, request cards).
3. THE Employee_Portal SHALL use the StatusBadge component for all status indicators.
4. WHEN an Employee_Portal page performs an action (submit request, update profile), THE Employee_Portal SHALL display a Toast notification confirming the result.
5. THE EmployeeDashboard page SHALL replace the raw inline `className` status color logic with the StatusBadge component.

---

### Requirement 21: Applicant Portal Pages — Consistency Pass

**User Story:** As an applicant, I want all Applicant portal pages to have a consistent layout and visual style, so that my application experience is smooth and professional.

#### Acceptance Criteria

1. THE Applicant_Portal SHALL use the PageHeader component on every page.
2. THE Applicant_Portal SHALL use the Card component for all content containers (application cards, saved job cards, stat cards).
3. THE Applicant_Portal SHALL use the StatusBadge component for all ATS stage indicators, replacing the inline `getStatusBadge` helper functions.
4. WHEN an Applicant_Portal page performs an action (apply, save job), THE Applicant_Portal SHALL display a Toast notification confirming the result.

---

### Requirement 22: Responsive Design

**User Story:** As a user on any device, I want the application to be usable on mobile, tablet, and desktop screen sizes, so that I can access the platform from any device.

#### Acceptance Criteria

1. THE Admin_Portal layout SHALL be fully usable on screens 768px and wider, with the sidebar collapsing to a hamburger-triggered drawer on screens below 1024px.
2. THE Employee_Portal layout SHALL be fully usable on screens 768px and wider, with the same responsive sidebar behavior.
3. THE Public_Pages SHALL be fully usable on screens 375px and wider, with the Navbar collapsing to a mobile menu on screens below 768px.
4. THE Auth_Pages SHALL be fully usable on screens 375px and wider, with form cards taking full width on small screens.
5. THE Table component SHALL support horizontal scrolling on small screens by wrapping in an `overflow-x-auto` container.

---

### Requirement 23: Accessibility Baseline

**User Story:** As a user relying on keyboard navigation or assistive technology, I want the application to meet a baseline of accessibility standards, so that I can use the platform effectively.

#### Acceptance Criteria

1. THE Button component SHALL always render as a `<button>` element with a visible focus ring on keyboard focus.
2. THE Input component SHALL always associate a `<label>` element with the input via matching `htmlFor` and `id` attributes.
3. THE Modal component SHALL set `role="dialog"` and `aria-modal="true"` on the dialog panel, and SHALL move focus to the first focusable element on open.
4. THE StatusBadge component SHALL include a visually hidden `<span>` with the status text for screen readers when only a dot indicator is shown.
5. THE Navbar and Sidebar navigation links SHALL be keyboard-navigable with visible focus indicators.
6. WHEN a Toast is displayed, THE Toast SHALL use `role="status"` or `role="alert"` so screen readers announce the message.
