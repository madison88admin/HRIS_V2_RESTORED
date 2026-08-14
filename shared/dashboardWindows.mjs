/**
 * Dashboard "due soon" window — SINGLE SOURCE OF TRUTH.
 *
 * The admin dashboard classifies overdue/due-soon items for performance
 * evaluations, onboarding checklists, training certifications, and onboarding
 * surveys using one shared window. Both the client (Vite, via the `@shared`
 * alias) and the server (relative import) consume these values so the windows
 * can never drift apart again.
 *
 * To change the window, edit ONLY `DUE_SOON_WINDOW_DAYS` — everything else is
 * derived from it.
 */
export const DUE_SOON_WINDOW_DAYS = 3;

export const DUE_SOON_WINDOW_MS = DUE_SOON_WINDOW_DAYS * 24 * 60 * 60 * 1000;
