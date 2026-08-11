
import React, { useEffect, useState } from 'react';
import api from '../../lib/api';
import { useAuthStore } from '../../store/authStore';
import { Card, Toast, PageHeader, PageSkeleton } from '../../components/ui';
// Inline onboarding template for checklist merge
const ONBOARDING_WORKFLOW_TEMPLATE = [
  { key: 'document-requirements', title: 'Document Requirements Checklist', ownerRole: 'hr', phase: 'pre-onboarding' },
  { key: 'gov-benefits-registration', title: 'Government Benefits Registration', ownerRole: 'hr', phase: 'pre-onboarding' },
  { key: 'm88-email-it-request', title: 'M88 Email + Computer Request to IT', ownerRole: 'it', phase: 'pre-onboarding' },
  { key: 'company-email-auto-assign', title: 'Company Email Auto-Assign', ownerRole: 'it', phase: 'pre-onboarding' },
  { key: 'workspace-arrangement', title: 'Workspace Arrangement', ownerRole: 'admin', phase: 'pre-onboarding' },
  { key: 'attendance-confirmation', title: 'Confirmation of Attendance from Employee', ownerRole: 'employee', phase: 'pre-onboarding' },
  { key: 'employee-intro-email', title: 'Employee Introduction Email', ownerRole: 'hr', phase: 'onboarding' },
  { key: 'onsite-team-intro', title: 'Onsite Employee Introduction with the Team', ownerRole: 'hr', phase: 'onboarding' },
  { key: 'new-hire-kit', title: 'New Hire Kit Issuance (ID + Planner)', ownerRole: 'hr', phase: 'onboarding' },
  { key: 'biometrics-registration', title: 'Biometrics Registration', ownerRole: 'hr', phase: 'onboarding' },
  { key: 'employment-contract', title: 'Employment Contract Issuance', ownerRole: 'hr', phase: 'onboarding' },
  { key: 'nda-issuance', title: 'NDA Issuance', ownerRole: 'hr', phase: 'onboarding' },
  { key: 'atm-application', title: 'ATM Application', ownerRole: 'hr', phase: 'onboarding' },
  { key: 'file-201-update', title: '201 File Update', ownerRole: 'hr', phase: 'onboarding' },
  { key: 'hr-orientation', title: 'HR Orientation', ownerRole: 'hr', phase: 'onboarding' },
  { key: 'business-introduction', title: 'Business Introduction', ownerRole: 'hr', phase: 'onboarding' },
  { key: 'employee-handbook', title: 'Employee Handbook Discussion', ownerRole: 'hr', phase: 'onboarding' },
  { key: 'dept-training-tracking', title: 'Departmental Training Tracking', ownerRole: 'admin', phase: 'onboarding' },
  { key: 'pre-joining-feedback', title: 'Pre-Joining Experience Feedback Form', ownerRole: 'employee', phase: 'onboarding' },
  { key: 'survey-week-1', title: '1st Week Onboarding Survey', ownerRole: 'employee', phase: 'onboarding' },
  { key: 'monthly-checkin', title: '1st Month Weekly Check-in', ownerRole: 'hr', phase: 'onboarding' },
  { key: 'survey-30-day', title: '30-Day Onboarding Survey Form', ownerRole: 'employee', phase: 'post-onboarding' },
  { key: 'pe-1st-month', title: '1st Month Performance Evaluation', ownerRole: 'hr', phase: 'post-onboarding' },
  { key: 'survey-90-day', title: '90-Day Onboarding Survey Form', ownerRole: 'employee', phase: 'post-onboarding' },
  { key: 'pe-3rd-month', title: '3rd Month Performance Evaluation', ownerRole: 'hr', phase: 'post-onboarding' },
  { key: 'survey-120-day', title: '120-Day Onboarding Survey Form', ownerRole: 'employee', phase: 'post-onboarding' },
  { key: 'pe-5th-month', title: '5th Month Performance Evaluation', ownerRole: 'hr', phase: 'post-onboarding' },
  { key: 'pip-flow', title: 'Performance Improvement Plan (PIP) Flow', ownerRole: 'hr', phase: 'post-onboarding' },
  { key: 'regularization-trigger', title: 'Regularization or Termination Trigger', ownerRole: 'hr', phase: 'post-onboarding' },
  { key: 'hmo-enrollment', title: 'HMO Enrollment', ownerRole: 'hr', phase: 'post-onboarding' },
  { key: 'idp-creation', title: 'IDP Creation', ownerRole: 'hr', phase: 'post-onboarding' },
  { key: 'payroll-benefits-update', title: 'Payroll + Benefits Update', ownerRole: 'hr', phase: 'post-onboarding' },
];

const extractErrorMessage = (err, fallback) => {
  const m = err?.response?.data?.error;
  if (typeof m === 'string') return m;
  return fallback;
};

const STATUS_LABELS = {
  pending: 'Pending',
  'in-progress': 'In Progress',
  completed: 'Completed',
};

export default function EmployeeOnboarding() {
  const { user } = useAuthStore();
  const [status, setStatus] = useState('pending');
  const [phase, setPhase] = useState('pre-onboarding');
  const [checklist, setChecklist] = useState([]);
  const [nopa, setNopa] = useState(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState('');
  const [toast, setToast] = useState({ message: '', type: 'success' });
  const [expandedPhases, setExpandedPhases] = useState(['onboarding']);

  const togglePhaseExpand = (p) => setExpandedPhases(prev => prev.includes(p) ? prev.filter(x => x !== p) : [...prev, p]);
  const phases = ['pre-onboarding', 'onboarding', 'post-onboarding'];
  const phaseLabels = { 'pre-onboarding': 'Pre-onboarding', 'onboarding': 'Onboarding', 'post-onboarding': 'Post-onboarding' };

  useEffect(() => {
    const loadOnboarding = async () => {
      if (!user?.id) {
        setIsLoading(false);
        return;
      }

      try {
        setIsLoading(true);
        setError('');
        const [onboardingRes, nopaRes] = await Promise.all([
          api.get('/onboarding/me'),
          api.get('/onboarding/me/nopa'),
        ]);
        const onboarding = onboardingRes.data?.data || {};
        const nopaData = nopaRes.data?.data || null;
        // Merge backend checklist with template to restore missing items
        const backendChecklist = Array.isArray(onboarding.onboardingChecklist) ? onboarding.onboardingChecklist : [];
        const mergedChecklist = ONBOARDING_WORKFLOW_TEMPLATE.map((tpl) => {
          const found = backendChecklist.find((item) => item.key === tpl.key);
          return found ? { ...tpl, ...found } : { ...tpl, status: 'pending' };
        });
        setChecklist(mergedChecklist);
        setStatus(onboarding.onboardingStatus || 'pending');
        setPhase(onboarding.onboardingPhase || 'pre-onboarding');
        setNopa(nopaData);
      } catch (err) {
        setError(extractErrorMessage(err, 'Failed to load onboarding status'));
      } finally {
        setIsLoading(false);
      }
    };

    loadOnboarding();
  }, [user?.id]);

  const updateStatus = async (newStatus) => {
    if (!user?.id || newStatus === status) return;

    try {
      setIsSaving(true);
      setError('');
      await api.patch(`/employees/${user.id}`, {
        onboardingStatus: newStatus,
      });
      setStatus(newStatus);
      setChecklist((prev) =>
        prev.map((item) => ({
          ...item,
          status:
            newStatus === 'completed'
              ? 'completed'
              : newStatus === 'in-progress' && item.status === 'pending'
                ? 'pending'
                : item.status,
        }))
      );
      setToast({
        message: `Onboarding marked as ${STATUS_LABELS[newStatus]}.`,
        type: 'success',
      });
    } catch (err) {
      setError(extractErrorMessage(err, 'Failed to update onboarding status'));
      setToast({
        message: extractErrorMessage(err, 'Failed to update onboarding status'),
        type: 'error',
      });
    } finally {
      setIsSaving(false);
    }
  };

  const formatDate = (value) => {
    if (!value) return 'Not yet issued';
    const parsed = new Date(value);
    return Number.isNaN(parsed.getTime()) ? 'Not yet issued' : parsed.toLocaleDateString();
  };

  const handleDownloadNopa = () => {
    if (!nopa) return;

    const printableWindow = window.open('', '_blank', 'width=800,height=900');
    if (!printableWindow) {
      setToast({
        message: 'Unable to open print window.',
        type: 'error',
      });
      return;
    }

    printableWindow.document.write(`
      <html>
        <head>
          <title>Notice of Personnel Action</title>
          <style>
            body { font-family: Arial, sans-serif; padding: 32px; color: #1f2937; }
            h1 { margin-bottom: 8px; color: #1a3a5c; }
            p { margin: 8px 0; line-height: 1.5; }
            .section { margin-top: 24px; }
            .label { font-weight: bold; }
          </style>
        </head>
        <body>
          <h1>Notice of Personnel Action</h1>
          <p>This document confirms the employee's regularization record.</p>
          <div class="section">
            <p><span class="label">Employee:</span> ${user?.email || 'Employee'}</p>
            <p><span class="label">Employment Status:</span> ${nopa.employmentStatus || 'probationary'}</p>
            <p><span class="label">NOPA Issued Date:</span> ${formatDate(nopa.issuedAt)}</p>
            <p><span class="label">Regularization Date:</span> ${formatDate(nopa.regularizationDate)}</p>
            <p><span class="label">Performance Evaluation ID:</span> ${nopa.peId || 'Not available'}</p>
          </div>
        </body>
      </html>
    `);
    printableWindow.document.close();
    printableWindow.focus();
    printableWindow.print();
  };

  return (
    <div className="w-full px-4 py-4 sm:px-6 sm:py-5 flex flex-col gap-4">
      <PageHeader
        title="Onboarding"
        subtitle="Track your onboarding progress after hire."
      />

      {error ? (
        <div className="bg-red-50 border border-red-200 rounded-lg p-3 text-[13px] text-danger-text">
          {error}
        </div>
      ) : (
        <div />
      )}

      {isLoading ? (
        <PageSkeleton variant="onboarding" bare />
      ) : (
        <Card className="border border-gray-200">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-[15px] font-semibold text-brand-primary">Current status</h2>
              <p className="text-[12px] text-gray-400 mt-1">Phase: {phase}</p>
            </div>
            <span className="text-[12px] font-medium px-3 py-1 rounded-full bg-[#e8f1fb] text-brand-accent">
              {STATUS_LABELS[status] || 'Pending'}
            </span>
          </div>
          <div className="mt-4">
            {(() => {
              const completedCount = checklist.filter(i => i.status === 'completed').length;
              const totalCount = checklist.length;
              const percentage = Math.round((completedCount / totalCount || 0) * 100);
              return (
                <>
                  <div className="flex items-center justify-between">
                    <p className="text-[12px] text-gray-400">{completedCount} of {totalCount} steps complete</p>
                    <p className="text-[12px] text-gray-400">{percentage}%</p>
                  </div>
                  <div className="h-1.5 rounded-full bg-gray-100 mt-2">
                    <div
                      className="h-1.5 rounded-full bg-blue-500"
                      style={{ width: `${percentage}%` }}
                    />
                  </div>
                </>
              );
            })()}
          </div>

          <div className="mt-4">
            {(() => {
              const getPhaseStatus = (phaseKey, cl, currentPhase) => {
                const items = cl.filter(i => i.phase === phaseKey);
                const completed = items.filter(i => i.status === 'completed').length;
                if (completed === items.length && items.length > 0) return 'completed';
                if (phaseKey === currentPhase) return 'current';
                return 'upcoming';
              };
              const phaseSteps = [
                { key: 'pre-onboarding', label: 'Pre-Onboarding', status: getPhaseStatus('pre-onboarding', checklist, phase) },
                { key: 'onboarding', label: 'Onboarding', status: getPhaseStatus('onboarding', checklist, phase) },
                { key: 'post-onboarding', label: 'Post-Onboarding', status: getPhaseStatus('post-onboarding', checklist, phase) },
              ];
              return (
                <div className="grid grid-cols-1 sm:grid-cols-3 border border-gray-200 rounded-lg overflow-hidden">
                  {phaseSteps.map((step, i) => {
                    const isDone = step.status === 'completed';
                    const isActive = step.status === 'current';
                    const phaseItems = checklist.filter(ci => ci.phase === step.key);
                    const phaseDone = phaseItems.filter(ci => ci.status === 'completed').length;
                    return (
                      <div key={step.key} className={`flex items-center gap-2 px-3 py-2.5 text-[12px] ${i > 0 ? 'border-l border-gray-200' : ''} ${isDone ? 'bg-green-50' : isActive ? 'bg-[#e8f1fb]' : 'bg-white'}`}>
                        <div className={`w-5 h-5 rounded-full flex items-center justify-center text-[11px] font-medium flex-shrink-0 ${isDone ? 'bg-green-600 text-white' : isActive ? 'bg-[#185FA5] text-white' : 'bg-gray-100 text-gray-400 border border-gray-200'}`}>
                          {isDone ? '✓' : i + 1}
                        </div>
                        <div>
                          <p className="font-medium leading-tight">{step.label}</p>
                          <p className="text-gray-400 mt-0.5">{phaseDone}/{phaseItems.length} done</p>
                        </div>
                      </div>
                    );
                  })}
                </div>
              );
            })()}
          </div>

          <div className="mt-4 space-y-0">
            {checklist.length === 0 ? (
              <div className="border border-dashed border-gray-200 rounded-lg p-4 text-[13px] text-gray-500">
                No onboarding checklist items found.
              </div>
            ) : (
              phases.map(ph => {
                const items = checklist.filter(i => i.phase === ph);
                const done = items.filter(i => i.status === 'completed').length;
                const allDone = done === items.length && items.length > 0;
                const isOpen = expandedPhases.includes(ph);
                return (
                  <div key={ph} className="border-t border-gray-100 first:border-t-0">
                    <button onClick={() => togglePhaseExpand(ph)} className="w-full flex items-center justify-between py-2.5 text-left">
                      <div className="flex items-center gap-2">
                        <span className={`text-[11px] font-medium px-2 py-0.5 rounded-full ${allDone ? 'bg-green-100 text-green-700' : ph === phase ? 'bg-[#e8f1fb] text-[#185FA5]' : 'bg-gray-100 text-gray-500'}`}>
                          {allDone ? '✓ Complete' : ph === phase ? 'In progress' : 'Not started'}
                        </span>
                        <span className="text-[13px] font-medium text-gray-700">{phaseLabels[ph]}</span>
                        <span className="text-[12px] text-gray-400">{done} of {items.length}</span>
                      </div>
                      <span className="text-gray-400 text-[12px]">{isOpen ? '▲' : '▼'}</span>
                    </button>
                    {isOpen && (
                      <div className="pb-2 space-y-0">
                        {items.map((item, index) => {
                          const isCompleted = item.status === 'completed';
                          const ownerColors = { hr: 'bg-[#EEEDFE] text-[#3C3489]', it: 'bg-[#E1F5EE] text-[#085041]', admin: 'bg-[#FAEEDA] text-[#633806]', employee: 'bg-[#FBEAF0] text-[#72243E]' };
                          return (
                            <div
                              key={item.key || index}
                              className={`flex items-center gap-3 py-2.5 border-t border-gray-100 pl-3 ${
                                isCompleted
                                  ? 'border-l-[3px] border-l-green-500'
                                  : 'border-l-[3px] border-l-gray-200'
                              }`}
                            >
                              <div className={`w-4 h-4 rounded-full flex items-center justify-center flex-shrink-0 ${
                                isCompleted ? 'bg-green-100' : 'bg-gray-100 border border-gray-200'
                              }`}>
                                {isCompleted && <span className="text-green-600 text-[10px]">✓</span>}
                              </div>
                              <div className="flex-1 min-w-0">
                                <p className="text-[13px] text-gray-800">{item.title || item.key}</p>
                                <span className={`text-[11px] font-medium px-2 py-0.5 rounded-full mt-1 inline-block ${
                                  ownerColors[item.ownerRole] || 'bg-gray-100 text-gray-500'
                                }`}>
                                  {item.ownerRole || 'n/a'}
                                </span>
                              </div>
                              {isCompleted ? (
                                <span className="text-[11px] font-medium px-2 py-0.5 rounded-full bg-green-100 text-green-700 whitespace-nowrap flex-shrink-0">
                                  Done
                                </span>
                              ) : (
                                <span className="text-[11px] font-medium px-2 py-0.5 rounded-full bg-gray-100 text-gray-400 whitespace-nowrap flex-shrink-0">
                                  {STATUS_LABELS[item.status] || 'Pending'}
                                </span>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </div>

          <div className="border-t border-gray-100 pt-4 mt-4 flex flex-wrap gap-2">
            <button
              onClick={() => updateStatus('pending')}
              disabled={isSaving || status === 'pending'}
              className="border border-gray-300 text-gray-700 text-[13px] px-3 py-2 rounded-md hover:bg-gray-50 disabled:opacity-70"
            >
              Set Pending
            </button>
            <button
              onClick={() => updateStatus('in-progress')}
              disabled={isSaving || status === 'in-progress'}
              className="border border-brand-accent text-brand-accent text-[13px] px-3 py-2 rounded-md hover:bg-[#f4f9ff] disabled:opacity-70"
            >
              Mark In Progress
            </button>
            <button
              onClick={() => updateStatus('completed')}
              disabled={isSaving || status === 'completed' || checklist.some(item => item.status !== 'completed')}
              className="bg-brand-accent text-white text-[13px] px-3 py-2 rounded-md hover:bg-brand-primary disabled:opacity-70"
            >
              Mark Completed
            </button>
          </div>
        </Card>
      )}

      <Card className="border border-gray-200">
        <div className="flex items-center justify-between gap-4">
          <div>
            <h3 className="text-[14px] font-semibold text-brand-primary">Need help?</h3>
            <p className="text-[12px] text-gray-500 mt-1">Blocked on a requirement? Contact HR for next steps.</p>
          </div>
          <a href="/employee/contact-hr" className="text-[12px] text-brand-accent hover:underline whitespace-nowrap">Contact HR →</a>
        </div>
      </Card>

      <Card className="border border-gray-200">
        <div className="flex items-center justify-between gap-4">
          <div>
            <h3 className="text-[15px] font-semibold text-brand-primary">NOPA</h3>
            <p className="text-[13px] text-gray-600 mt-2">
              View your regularization details and download a printable NOPA summary.
            </p>
          </div>
          <button
            onClick={handleDownloadNopa}
            disabled={!nopa?.issuedAt && !nopa?.regularizationDate && !nopa?.peId}
            className="bg-brand-accent text-white text-[13px] px-3 py-2 rounded-md hover:bg-brand-primary disabled:opacity-70"
          >
            Download NOPA
          </button>
        </div>
        <div className="mt-4 grid grid-cols-1 md:grid-cols-3 gap-3">
          <div className="bg-gray-50 rounded-lg p-3">
            <p className="text-[11px] text-gray-500">Employment Status</p>
            <p className="text-[13px] font-medium text-gray-900 mt-1">{nopa?.employmentStatus || 'Not yet issued'}</p>
          </div>
          <div className="bg-gray-50 rounded-lg p-3">
            <p className="text-[11px] text-gray-500">NOPA Issued Date</p>
            <p className="text-[13px] font-medium text-gray-900 mt-1">{formatDate(nopa?.issuedAt)}</p>
          </div>
          <div className="bg-gray-50 rounded-lg p-3">
            <p className="text-[11px] text-gray-500">Regularization Date</p>
            <p className="text-[13px] font-medium text-gray-900 mt-1">{formatDate(nopa?.regularizationDate)}</p>
          </div>
        </div>
      </Card>

      {toast.message ? (
        <Toast message={toast.message} type={toast.type} onClose={() => setToast({ message: '', type: 'success' })} />
      ) : (
        <div />
      )}
    </div>
  );
}
