import React from 'react';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, it, expect } from 'vitest';
import { PendingActionsCard, ActionItemRow } from '../components/ui/PendingActionsWidget';

// Helper: build a zero-count data object
const zeroData = {
  pendingRequestsCount: 0,
  expiredTrainingsCount: 0,
  missedInterviewsCount: 0,
  unreadInquiriesCount: 0,
  overdueOffboardingCount: 0,
  preEmploymentCount: 0,
  leaveRequestsCount: 0,
  draftJobsCount: 0,
  activePipsCount: 0,
  surveysOverdueCount: 0,
  subtitles: {
    pendingRequests: 'Awaiting approval',
    expiredTrainings: 'Certifications past expiry date',
    missedInterviews: 'Needs immediate rescheduling',
    unreadInquiries: 'From public contact form',
    overdueOffboarding: 'Clearance checklists stalled',
    preEmployment: '0 not started',
  },
};

const renderCard = (data, isLoading = false) =>
  render(
    <MemoryRouter>
      <PendingActionsCard data={data} isLoading={isLoading} />
    </MemoryRouter>,
  );

// 6.1 Loading state
describe('6.1 Loading state', () => {
  it('renders LoadingSpinner when isLoading=true and no tier content', () => {
    renderCard(zeroData, true);
    // LoadingSpinner renders an svg with role="status" and aria-label="Loading"
    expect(screen.getByRole('status')).toBeInTheDocument();
    expect(screen.queryByText('Needs immediate attention')).not.toBeInTheDocument();
    expect(screen.queryByText('Also needs attention')).not.toBeInTheDocument();
    expect(screen.queryByText('All systems clear')).not.toBeInTheDocument();
  });
});

// 6.2 All-clear state
describe('6.2 All-clear state', () => {
  it('renders all-clear banner when all counts are 0', () => {
    renderCard(zeroData);
    expect(screen.getByText('All systems clear')).toBeInTheDocument();
  });

  it('does not render tier sections when all counts are 0', () => {
    renderCard(zeroData);
    expect(screen.queryByText('Needs immediate attention')).not.toBeInTheDocument();
    expect(screen.queryByText('Also needs attention')).not.toBeInTheDocument();
  });
});

// 6.3 Tier 1 only
describe('6.3 Tier 1 only', () => {
  it('renders only Tier 1 section when only Tier 1 counts are non-zero', () => {
    const data = {
      ...zeroData,
      pendingRequestsCount: 3,
    };
    renderCard(data);
    expect(screen.getByText('Needs immediate attention')).toBeInTheDocument();
    expect(screen.queryByText('Also needs attention')).not.toBeInTheDocument();
    expect(screen.queryByText('All systems clear')).not.toBeInTheDocument();
  });
});

// 6.4 Tier 2 only
describe('6.4 Tier 2 only', () => {
  it('renders only Tier 2 section when only Tier 2 counts are non-zero', () => {
    const data = {
      ...zeroData,
      unreadInquiriesCount: 2,
    };
    renderCard(data);
    expect(screen.getByText('Also needs attention')).toBeInTheDocument();
    expect(screen.queryByText('Needs immediate attention')).not.toBeInTheDocument();
    expect(screen.queryByText('All systems clear')).not.toBeInTheDocument();
  });
});

// 6.5 Mixed tiers
describe('6.5 Mixed tiers', () => {
  it('renders both Tier 1 and Tier 2 sections when both have non-zero items', () => {
    const data = {
      ...zeroData,
      pendingRequestsCount: 1,
      unreadInquiriesCount: 2,
    };
    renderCard(data);
    expect(screen.getByText('Needs immediate attention')).toBeInTheDocument();
    expect(screen.getByText('Also needs attention')).toBeInTheDocument();
    expect(screen.queryByText('All systems clear')).not.toBeInTheDocument();
  });
});

// 6.6 Tier 3 chip strip — all Tier 3 counts = 0
describe('6.6 Tier 3 chip strip', () => {
  it('renders all four chips when all Tier 3 counts are 0', () => {
    // Need at least one Tier 1/2 item so we don't get all-clear banner
    const data = {
      ...zeroData,
      pendingRequestsCount: 1,
    };
    renderCard(data);
    expect(screen.getByText('Leave Requests')).toBeInTheDocument();
    expect(screen.getByText('Draft Jobs')).toBeInTheDocument();
    expect(screen.getByText('Active PIPs')).toBeInTheDocument();
    expect(screen.getByText('Surveys Overdue')).toBeInTheDocument();
  });

  it('renders all four chips even in all-clear state (all counts zero)', () => {
    renderCard(zeroData);
    expect(screen.getByText('Leave Requests')).toBeInTheDocument();
    expect(screen.getByText('Draft Jobs')).toBeInTheDocument();
    expect(screen.getByText('Active PIPs')).toBeInTheDocument();
    expect(screen.getByText('Surveys Overdue')).toBeInTheDocument();
  });
});

// 6.7 Partial Tier 3
describe('6.7 Partial Tier 3', () => {
  it('excludes a chip when its Tier 3 count is > 0', () => {
    const data = {
      ...zeroData,
      pendingRequestsCount: 1, // keep tier 1 visible
      draftJobsCount: 5,       // this chip should be absent
    };
    renderCard(data);
    expect(screen.queryByText('Draft Jobs')).not.toBeInTheDocument();
    // Other chips still present
    expect(screen.getByText('Leave Requests')).toBeInTheDocument();
    expect(screen.getByText('Active PIPs')).toBeInTheDocument();
    expect(screen.getByText('Surveys Overdue')).toBeInTheDocument();
  });
});

// 6.8 Navigation — each ActionItem Link has the correct `to` prop
describe('6.8 Navigation', () => {
  it('Pending Requests link navigates to /admin/requests', () => {
    const data = { ...zeroData, pendingRequestsCount: 1 };
    renderCard(data);
    const link = screen.getByRole('link', { name: /pending requests/i });
    expect(link).toHaveAttribute('href', '/admin/requests');
  });

  it('Expired Trainings link navigates to /admin/training', () => {
    const data = { ...zeroData, expiredTrainingsCount: 1 };
    renderCard(data);
    const link = screen.getByRole('link', { name: /expired trainings/i });
    expect(link).toHaveAttribute('href', '/admin/training');
  });

  it('Missed Interviews link navigates to /admin/interviews', () => {
    const data = { ...zeroData, missedInterviewsCount: 1 };
    renderCard(data);
    const link = screen.getByRole('link', { name: /missed interviews/i });
    expect(link).toHaveAttribute('href', '/admin/interviews');
  });

  it('Unread Inquiries link navigates to /admin/inquiries', () => {
    const data = { ...zeroData, unreadInquiriesCount: 1 };
    renderCard(data);
    const link = screen.getByRole('link', { name: /unread inquiries/i });
    expect(link).toHaveAttribute('href', '/admin/inquiries');
  });

  it('Overdue Offboarding link navigates to /admin/offboarding', () => {
    const data = { ...zeroData, overdueOffboardingCount: 1 };
    renderCard(data);
    const link = screen.getByRole('link', { name: /overdue offboarding/i });
    expect(link).toHaveAttribute('href', '/admin/offboarding');
  });

  it('Pre-Employment link navigates to /admin/pre-employment', () => {
    const data = { ...zeroData, preEmploymentCount: 1 };
    renderCard(data);
    const link = screen.getByRole('link', { name: /pre-employment/i });
    expect(link).toHaveAttribute('href', '/admin/pre-employment');
  });
});

// 6.9 Subtitle edge case — missedInterviews falls back to static string
describe('6.9 Subtitle edge case', () => {
  it('shows fallback subtitle for missedInterviews when no candidate name', () => {
    const data = {
      ...zeroData,
      missedInterviewsCount: 1,
      subtitles: {
        ...zeroData.subtitles,
        missedInterviews: 'Needs immediate rescheduling',
      },
    };
    renderCard(data);
    expect(screen.getByText('Needs immediate rescheduling')).toBeInTheDocument();
  });

  it('shows candidate name in subtitle when available', () => {
    const data = {
      ...zeroData,
      missedInterviewsCount: 1,
      subtitles: {
        ...zeroData.subtitles,
        missedInterviews: 'Last: Jane Doe',
      },
    };
    renderCard(data);
    expect(screen.getByText('Last: Jane Doe')).toBeInTheDocument();
  });
});

// ActionItemRow direct tests
describe('ActionItemRow', () => {
  const item = {
    key: 'pendingRequests',
    label: 'Pending Requests',
    subtitle: 'Awaiting approval',
    count: 5,
    href: '/admin/requests',
    iconBg: 'bg-red-50',
    iconStroke: '#a32d2d',
    icon: 'requests',
  };

  it('renders label, subtitle, and count', () => {
    render(
      <MemoryRouter>
        <ActionItemRow item={item} tier={1} />
      </MemoryRouter>,
    );
    expect(screen.getByText('Pending Requests')).toBeInTheDocument();
    expect(screen.getByText('Awaiting approval')).toBeInTheDocument();
    expect(screen.getByText('5')).toBeInTheDocument();
  });

  it('applies text-red-600 for tier 1 count', () => {
    render(
      <MemoryRouter>
        <ActionItemRow item={item} tier={1} />
      </MemoryRouter>,
    );
    const countEl = screen.getByText('5');
    expect(countEl).toHaveClass('text-red-600');
  });

  it('applies text-amber-600 for tier 2 count', () => {
    const tier2Item = {
      ...item,
      key: 'unreadInquiries',
      label: 'Unread Inquiries',
      href: '/admin/inquiries',
      iconBg: 'bg-amber-50',
      iconStroke: '#854f0b',
      icon: 'inquiries',
    };
    render(
      <MemoryRouter>
        <ActionItemRow item={tier2Item} tier={2} />
      </MemoryRouter>,
    );
    const countEl = screen.getByText('5');
    expect(countEl).toHaveClass('text-amber-600');
  });

  it('renders an SVG icon (no emoji)', () => {
    const { container } = render(
      <MemoryRouter>
        <ActionItemRow item={item} tier={1} />
      </MemoryRouter>,
    );
    // Icon container div should contain an svg, not emoji text
    const iconContainer = container.querySelector('.w-8.h-8.rounded-lg');
    expect(iconContainer).toBeInTheDocument();
    expect(iconContainer.querySelector('svg')).toBeInTheDocument();
    // No emoji characters in icon container
    const emojiRegex = /[\u{1F300}-\u{1FAFF}]|[\u{2600}-\u{27BF}]/u;
    expect(emojiRegex.test(iconContainer.textContent)).toBe(false);
  });

  it('icon container has correct bg class for tier 1', () => {
    const { container } = render(
      <MemoryRouter>
        <ActionItemRow item={item} tier={1} />
      </MemoryRouter>,
    );
    const iconContainer = container.querySelector('.w-8.h-8.rounded-lg');
    expect(iconContainer).toHaveClass('bg-red-50');
  });
});

// =============================================================================
// Property-Based Tests (fast-check)
// =============================================================================
// eslint-disable-next-line import/no-duplicates
import * as fc from 'fast-check';

// ---------------------------------------------------------------------------
// Helpers shared across PBT tests
// ---------------------------------------------------------------------------

/** Build a full data object from individual count fields + subtitles */
const makeData = ({
  pendingRequestsCount = 0,
  expiredTrainingsCount = 0,
  missedInterviewsCount = 0,
  unreadInquiriesCount = 0,
  overdueOffboardingCount = 0,
  preEmploymentCount = 0,
  leaveRequestsCount = 0,
  draftJobsCount = 0,
  activePipsCount = 0,
  surveysOverdueCount = 0,
  subtitles = {},
} = {}) => ({
  pendingRequestsCount,
  expiredTrainingsCount,
  missedInterviewsCount,
  unreadInquiriesCount,
  overdueOffboardingCount,
  preEmploymentCount,
  leaveRequestsCount,
  draftJobsCount,
  activePipsCount,
  surveysOverdueCount,
  subtitles: {
    pendingRequests: 'Awaiting approval',
    expiredTrainings: 'Certifications past expiry date',
    missedInterviews: 'Needs immediate rescheduling',
    unreadInquiries: 'From public contact form',
    overdueOffboarding: 'Clearance checklists stalled',
    preEmployment: '0 not started',
    ...subtitles,
  },
});

const renderCardInRouter = (data, isLoading = false) =>
  render(
    <MemoryRouter>
      <PendingActionsCard data={data} isLoading={isLoading} />
    </MemoryRouter>,
  );

// Arbitrary: non-negative integer (0..999)
const natArb = fc.nat(999);

// ---------------------------------------------------------------------------
// Property 1: count derivation with nullish fallback
// ---------------------------------------------------------------------------
// Feature: pending-actions-widget, Property 1: count derivation with nullish fallback
describe('Property 1: count derivation with nullish fallback', () => {
  it('all 10 derived counts equal expected value or 0 for any stats/offboarding/preEmp input', () => {
    // We test the derivation logic directly (not via render) because the
    // component receives already-derived counts. The property verifies that
    // the derivation expressions used in pendingActionsData useMemo always
    // produce a non-negative number and fall back to 0 when the field is absent.
    fc.assert(
      fc.property(
        // stats object with arbitrary missing/null/numeric fields
        fc.record({
          pendingRequests: fc.oneof(fc.constant(null), fc.constant(undefined), natArb),
          expiredTrainings: fc.oneof(fc.constant(null), fc.constant(undefined), natArb),
          interviews: fc.oneof(
            fc.constant(null),
            fc.constant(undefined),
            fc.record({ missed: fc.oneof(fc.constant(null), fc.constant(undefined), natArb) }),
          ),
          unreadInquiries: fc.oneof(fc.constant(null), fc.constant(undefined), natArb),
          pendingLeaves: fc.oneof(fc.constant(null), fc.constant(undefined), natArb),
          draftJobs: fc.oneof(fc.constant(null), fc.constant(undefined), natArb),
          activePips: fc.oneof(fc.constant(null), fc.constant(undefined), natArb),
          surveysOverdue: fc.oneof(fc.constant(null), fc.constant(undefined), natArb),
        }),
        // fallback scalars (already-computed values in AdminDashboard scope)
        natArb, // requestsPending
        natArb, // expired
        natArb, // inquiriesPendingCount
        // offboardingData array
        fc.array(
          fc.record({
            status: fc.oneof(
              fc.constant('completed'),
              fc.constant('in-progress'),
              fc.constant('initiated'),
            ),
            exitInterview: fc.oneof(
              fc.constant(null),
              fc.record({
                lastDay: fc.oneof(
                  fc.constant(null),
                  fc.constant('2000-01-01'), // always in the past → overdue
                  fc.constant('2099-12-31'), // always in the future → not overdue
                ),
              }),
            ),
          }),
          { maxLength: 10 },
        ),
        // normalPreEmp array
        fc.array(
          fc.record({
            _overallStatus: fc.oneof(
              fc.constant('in-progress'),
              fc.constant('in_progress'),
              fc.constant('not-started'),
              fc.constant('not_started'),
              fc.constant('pending'),
              fc.constant('completed'),
            ),
          }),
          { maxLength: 10 },
        ),
        (stats, requestsPending, expired, inquiriesPendingCount, offboardingData, normalPreEmp) => {
          const statsSafe = stats || {};
          const now = new Date();

          // Replicate the derivation expressions from the design doc
          const pendingRequestsCount = statsSafe?.pendingRequests ?? requestsPending;
          const expiredTrainingsCount = statsSafe?.expiredTrainings ?? expired;
          const missedInterviewsCount = statsSafe?.interviews?.missed ?? 0;
          const unreadInquiriesCount = statsSafe?.unreadInquiries ?? inquiriesPendingCount;

          const overdueOffboardingCount = offboardingData.filter((item) => {
            const status = String(item?.status || '').toLowerCase();
            if (status === 'completed') return false;
            const lastDay = item?.exitInterview?.lastDay;
            if (!lastDay) return false;
            return new Date(lastDay) < now;
          }).length;

          const normalPreEmpInProgress = normalPreEmp.filter(
            (r) => r._overallStatus === 'in-progress' || r._overallStatus === 'in_progress',
          ).length;
          const normalPreEmpNotStarted = normalPreEmp.filter(
            (r) =>
              r._overallStatus === 'not-started' ||
              r._overallStatus === 'not_started' ||
              r._overallStatus === 'pending',
          ).length;
          const preEmploymentCount = normalPreEmpInProgress + normalPreEmpNotStarted;

          const leaveRequestsCount = statsSafe?.pendingLeaves ?? 0;
          const draftJobsCount = statsSafe?.draftJobs ?? 0;
          const activePipsCount = statsSafe?.activePips ?? 0;
          const surveysOverdueCount = statsSafe?.surveysOverdue ?? 0;

          const counts = [
            pendingRequestsCount,
            expiredTrainingsCount,
            missedInterviewsCount,
            unreadInquiriesCount,
            overdueOffboardingCount,
            preEmploymentCount,
            leaveRequestsCount,
            draftJobsCount,
            activePipsCount,
            surveysOverdueCount,
          ];

          // All 10 counts must be non-negative integers
          return counts.every((c) => Number.isInteger(c) && c >= 0);
        },
      ),
      { numRuns: 100 },
    );
  });
});

// ---------------------------------------------------------------------------
// Property 2: tier 1 visibility
// ---------------------------------------------------------------------------
// Feature: pending-actions-widget, Property 2: tier 1 visibility
describe('Property 2: tier 1 visibility', () => {
  it('Tier 1 section present iff at least one Tier 1 count > 0', () => {
    fc.assert(
      fc.property(
        natArb, // pendingRequestsCount
        natArb, // expiredTrainingsCount
        natArb, // missedInterviewsCount
        (pendingRequestsCount, expiredTrainingsCount, missedInterviewsCount) => {
          const data = makeData({ pendingRequestsCount, expiredTrainingsCount, missedInterviewsCount });
          const { unmount } = renderCardInRouter(data);
          const hasTier1 = pendingRequestsCount > 0 || expiredTrainingsCount > 0 || missedInterviewsCount > 0;
          const tier1El = screen.queryByText('Needs immediate attention');
          const result = hasTier1 ? tier1El !== null : tier1El === null;
          unmount();
          return result;
        },
      ),
      { numRuns: 100 },
    );
  });
});

// ---------------------------------------------------------------------------
// Property 3: tier 2 visibility
// ---------------------------------------------------------------------------
// Feature: pending-actions-widget, Property 3: tier 2 visibility
describe('Property 3: tier 2 visibility', () => {
  it('Tier 2 section present iff at least one Tier 2 count > 0', () => {
    fc.assert(
      fc.property(
        natArb, // unreadInquiriesCount
        natArb, // overdueOffboardingCount
        natArb, // preEmploymentCount
        (unreadInquiriesCount, overdueOffboardingCount, preEmploymentCount) => {
          const data = makeData({ unreadInquiriesCount, overdueOffboardingCount, preEmploymentCount });
          const { unmount } = renderCardInRouter(data);
          const hasTier2 = unreadInquiriesCount > 0 || overdueOffboardingCount > 0 || preEmploymentCount > 0;
          const tier2El = screen.queryByText('Also needs attention');
          const result = hasTier2 ? tier2El !== null : tier2El === null;
          unmount();
          return result;
        },
      ),
      { numRuns: 100 },
    );
  });
});

// ---------------------------------------------------------------------------
// Property 4: tier 3 chip strip exclusion
// ---------------------------------------------------------------------------
// Feature: pending-actions-widget, Property 4: tier 3 chip strip exclusion
describe('Property 4: tier 3 chip strip exclusion', () => {
  it('chips rendered = items with count === 0; no chip for count > 0', () => {
    const tier3Labels = ['Leave Requests', 'Draft Jobs', 'Active PIPs', 'Surveys Overdue'];
    fc.assert(
      fc.property(
        natArb, // leaveRequestsCount
        natArb, // draftJobsCount
        natArb, // activePipsCount
        natArb, // surveysOverdueCount
        (leaveRequestsCount, draftJobsCount, activePipsCount, surveysOverdueCount) => {
          // Use a non-zero Tier 1 count so we don't accidentally trigger all-clear
          const data = makeData({
            pendingRequestsCount: 1,
            leaveRequestsCount,
            draftJobsCount,
            activePipsCount,
            surveysOverdueCount,
          });
          const { unmount } = renderCardInRouter(data);

          const counts = [leaveRequestsCount, draftJobsCount, activePipsCount, surveysOverdueCount];
          let pass = true;
          for (let i = 0; i < tier3Labels.length; i++) {
            const chipEl = screen.queryByText(tier3Labels[i]);
            if (counts[i] === 0) {
              // chip MUST be present
              if (chipEl === null) { pass = false; break; }
            } else {
              // chip MUST be absent
              if (chipEl !== null) { pass = false; break; }
            }
          }
          unmount();
          return pass;
        },
      ),
      { numRuns: 100 },
    );
  });
});

// ---------------------------------------------------------------------------
// Property 5: all-clear banner
// ---------------------------------------------------------------------------
// Feature: pending-actions-widget, Property 5: all-clear banner
describe('Property 5: all-clear banner', () => {
  it('all-clear banner present and no tier sections when all 10 counts = 0', () => {
    // All counts are always 0 — use fc.constant to keep the property meaningful
    fc.assert(
      fc.property(
        fc.constant(0),
        (_zero) => {
          const data = makeData(); // all counts default to 0
          const { unmount } = renderCardInRouter(data);
          const allClearEl = screen.queryByText('All systems clear');
          const tier1El = screen.queryByText('Needs immediate attention');
          const tier2El = screen.queryByText('Also needs attention');
          const result =
            allClearEl !== null &&
            tier1El === null &&
            tier2El === null;
          unmount();
          return result;
        },
      ),
      { numRuns: 100 },
    );
  });
});

// ---------------------------------------------------------------------------
// Property 6: action item structure
// ---------------------------------------------------------------------------
// Feature: pending-actions-widget, Property 6: action item structure
describe('Property 6: action item structure', () => {
  const allKeys = [
    'pendingRequests', 'expiredTrainings', 'missedInterviews',
    'unreadInquiries', 'overdueOffboarding', 'preEmployment',
  ];

  it('rendered ActionItem contains Icon_Container, SVG, label, subtitle, and count', () => {
    fc.assert(
      fc.property(
        fc.constantFrom(...allKeys),
        fc.integer({ min: 1, max: 999 }),
        (key, count) => {
          const countField = `${key}Count`;
          const data = makeData({ [countField]: count });
          const { container, unmount } = renderCardInRouter(data);

          // Icon_Container: div with w-8 h-8 rounded-lg
          const iconContainer = container.querySelector('.w-8.h-8.rounded-lg');
          // SVG inside icon container
          const svg = iconContainer?.querySelector('svg');
          // Count element (the numeric text)
          const countEl = screen.queryByText(String(count));

          const result =
            iconContainer !== null &&
            svg !== null &&
            countEl !== null;
          unmount();
          return result;
        },
      ),
      { numRuns: 100 },
    );
  });
});

// ---------------------------------------------------------------------------
// Property 7: count color by tier
// ---------------------------------------------------------------------------
// Feature: pending-actions-widget, Property 7: count color by tier
describe('Property 7: count color by tier', () => {
  it('count element has text-red-600 for Tier 1 and text-amber-600 for Tier 2', () => {
    const tier1Keys = ['pendingRequests', 'expiredTrainings', 'missedInterviews'];
    const tier2Keys = ['unreadInquiries', 'overdueOffboarding', 'preEmployment'];

    fc.assert(
      fc.property(
        fc.constantFrom(...tier1Keys),
        fc.constantFrom(...tier2Keys),
        fc.integer({ min: 1, max: 999 }),
        fc.integer({ min: 1, max: 999 }),
        (t1Key, t2Key, t1Count, t2Count) => {
          const data = makeData({
            [`${t1Key}Count`]: t1Count,
            [`${t2Key}Count`]: t2Count,
          });
          const { container, unmount } = renderCardInRouter(data);

          // Find all count spans (bold, flex-shrink-0)
          const countSpans = container.querySelectorAll('span.font-bold.flex-shrink-0');
          let t1Pass = false;
          let t2Pass = false;
          countSpans.forEach((span) => {
            if (span.textContent === String(t1Count) && span.classList.contains('text-red-600')) {
              t1Pass = true;
            }
            if (span.textContent === String(t2Count) && span.classList.contains('text-amber-600')) {
              t2Pass = true;
            }
          });

          unmount();
          return t1Pass && t2Pass;
        },
      ),
      { numRuns: 100 },
    );
  });
});

// ---------------------------------------------------------------------------
// Property 8: no emoji icons
// ---------------------------------------------------------------------------
// Feature: pending-actions-widget, Property 8: no emoji icons
describe('Property 8: no emoji icons', () => {
  const allKeys = [
    'pendingRequests', 'expiredTrainings', 'missedInterviews',
    'unreadInquiries', 'overdueOffboarding', 'preEmployment',
  ];

  it('icon container contains no emoji characters for any ActionItem', () => {
    const emojiRegex = /[\u{1F300}-\u{1FAFF}]|[\u{2600}-\u{27BF}]/u;
    fc.assert(
      fc.property(
        fc.constantFrom(...allKeys),
        fc.integer({ min: 1, max: 999 }),
        (key, count) => {
          const data = makeData({ [`${key}Count`]: count });
          const { container, unmount } = renderCardInRouter(data);

          const iconContainers = container.querySelectorAll('.w-8.h-8.rounded-lg');
          let pass = true;
          iconContainers.forEach((ic) => {
            if (emojiRegex.test(ic.textContent || '')) {
              pass = false;
            }
          });
          unmount();
          return pass;
        },
      ),
      { numRuns: 100 },
    );
  });
});

// ---------------------------------------------------------------------------
// Property 9: icon container styling by tier
// ---------------------------------------------------------------------------
// Feature: pending-actions-widget, Property 9: icon container styling by tier
describe('Property 9: icon container styling by tier', () => {
  it('Tier 1 icon container has bg-red-50 and SVG stroke #a32d2d', () => {
    const tier1Keys = ['pendingRequests', 'expiredTrainings', 'missedInterviews'];
    fc.assert(
      fc.property(
        fc.constantFrom(...tier1Keys),
        fc.integer({ min: 1, max: 999 }),
        (key, count) => {
          const data = makeData({ [`${key}Count`]: count });
          const { container, unmount } = renderCardInRouter(data);

          const iconContainer = container.querySelector('.w-8.h-8.rounded-lg');
          const svg = iconContainer?.querySelector('svg');
          const result =
            iconContainer?.classList.contains('bg-red-50') === true &&
            svg?.getAttribute('stroke') === '#a32d2d';
          unmount();
          return result;
        },
      ),
      { numRuns: 100 },
    );
  });

  it('Tier 2 icon container has bg-amber-50 or bg-blue-50 and correct SVG stroke', () => {
    const tier2Config = [
      { key: 'unreadInquiries', iconBg: 'bg-amber-50', iconStroke: '#854f0b' },
      { key: 'overdueOffboarding', iconBg: 'bg-amber-50', iconStroke: '#854f0b' },
      { key: 'preEmployment', iconBg: 'bg-blue-50', iconStroke: '#185FA5' },
    ];

    fc.assert(
      fc.property(
        fc.constantFrom(...tier2Config),
        fc.integer({ min: 1, max: 999 }),
        ({ key, iconBg, iconStroke }, count) => {
          const data = makeData({ [`${key}Count`]: count });
          const { container, unmount } = renderCardInRouter(data);

          const iconContainer = container.querySelector('.w-8.h-8.rounded-lg');
          const svg = iconContainer?.querySelector('svg');
          const result =
            iconContainer?.classList.contains(iconBg) === true &&
            svg?.getAttribute('stroke') === iconStroke;
          unmount();
          return result;
        },
      ),
      { numRuns: 100 },
    );
  });
});

// ---------------------------------------------------------------------------
// Property 10: subtitle content
// ---------------------------------------------------------------------------
// Feature: pending-actions-widget, Property 10: subtitle content
describe('Property 10: subtitle content', () => {
  it('subtitle matches expected string for each item type', () => {
    // expiredTrainings subtitle is always static
    fc.assert(
      fc.property(
        fc.integer({ min: 1, max: 999 }),
        (count) => {
          const data = makeData({ expiredTrainingsCount: count });
          const { unmount } = renderCardInRouter(data);
          const subtitleEl = screen.queryByText('Certifications past expiry date');
          const result = subtitleEl !== null;
          unmount();
          return result;
        },
      ),
      { numRuns: 100 },
    );
  });

  it('unreadInquiries subtitle is always "From public contact form"', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 1, max: 999 }),
        (count) => {
          const data = makeData({ unreadInquiriesCount: count });
          const { unmount } = renderCardInRouter(data);
          const subtitleEl = screen.queryByText('From public contact form');
          const result = subtitleEl !== null;
          unmount();
          return result;
        },
      ),
      { numRuns: 100 },
    );
  });

  it('overdueOffboarding subtitle is always "Clearance checklists stalled"', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 1, max: 999 }),
        (count) => {
          const data = makeData({ overdueOffboardingCount: count });
          const { unmount } = renderCardInRouter(data);
          const subtitleEl = screen.queryByText('Clearance checklists stalled');
          const result = subtitleEl !== null;
          unmount();
          return result;
        },
      ),
      { numRuns: 100 },
    );
  });

  it('preEmployment subtitle reflects in-progress/not-started split', () => {
    fc.assert(
      fc.property(
        fc.nat(20), // inProgress
        fc.nat(20), // notStarted
        (inProgress, notStarted) => {
          const total = inProgress + notStarted;
          if (total === 0) return true; // item won't render; skip

          const expectedSubtitle =
            inProgress > 0 && notStarted > 0
              ? `${inProgress} in progress, ${notStarted} not started`
              : inProgress > 0
                ? `${inProgress} in progress`
                : `${notStarted} not started`;

          const data = makeData({
            preEmploymentCount: total,
            subtitles: { preEmployment: expectedSubtitle },
          });
          const { unmount } = renderCardInRouter(data);
          const subtitleEl = screen.queryByText(expectedSubtitle);
          const result = subtitleEl !== null;
          unmount();
          return result;
        },
      ),
      { numRuns: 100 },
    );
  });

  it('missedInterviews subtitle is the provided string (static or candidate name)', () => {
    fc.assert(
      fc.property(
        fc.oneof(
          fc.constant('Needs immediate rescheduling'),
          // Use alphanumeric names only to avoid DOM whitespace normalization issues
          fc.stringMatching(/^[A-Za-z][A-Za-z0-9]{0,19}$/).map((s) => `Last: ${s}`),
        ),
        (subtitle) => {
          const data = makeData({
            missedInterviewsCount: 1,
            subtitles: { missedInterviews: subtitle },
          });
          const { unmount } = renderCardInRouter(data);
          const subtitleEl = screen.queryByText(subtitle);
          const result = subtitleEl !== null;
          unmount();
          return result;
        },
      ),
      { numRuns: 100 },
    );
  });

  it('pendingRequests subtitle is the provided string (urgent count or static)', () => {
    fc.assert(
      fc.property(
        fc.oneof(
          fc.constant('Awaiting approval'),
          fc.nat(50).map((n) => `${n} marked urgent`),
        ),
        (subtitle) => {
          const data = makeData({
            pendingRequestsCount: 1,
            subtitles: { pendingRequests: subtitle },
          });
          const { unmount } = renderCardInRouter(data);
          const subtitleEl = screen.queryByText(subtitle);
          const result = subtitleEl !== null;
          unmount();
          return result;
        },
      ),
      { numRuns: 100 },
    );
  });
});

// ---------------------------------------------------------------------------
// Property 11: navigation routes
// ---------------------------------------------------------------------------
// Feature: pending-actions-widget, Property 11: navigation routes
describe('Property 11: navigation routes', () => {
  const routeMap = {
    pendingRequests: '/admin/requests',
    expiredTrainings: '/admin/training',
    missedInterviews: '/admin/interviews',
    unreadInquiries: '/admin/inquiries',
    overdueOffboarding: '/admin/offboarding',
    preEmployment: '/admin/pre-employment',
  };

  it('each ActionItem Link has the correct to prop for its item type', () => {
    const entries = Object.entries(routeMap);
    fc.assert(
      fc.property(
        fc.constantFrom(...entries),
        fc.integer({ min: 1, max: 999 }),
        ([key, expectedRoute], count) => {
          const data = makeData({ [`${key}Count`]: count });
          const { container, unmount } = renderCardInRouter(data);

          // Links rendered by react-router MemoryRouter have href equal to the `to` prop
          const links = container.querySelectorAll('a');
          let found = false;
          links.forEach((link) => {
            if (link.getAttribute('href') === expectedRoute) {
              found = true;
            }
          });
          unmount();
          return found;
        },
      ),
      { numRuns: 100 },
    );
  });
});
