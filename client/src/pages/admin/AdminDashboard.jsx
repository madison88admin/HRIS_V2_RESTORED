import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import api from '../../lib/api';
import { LoadingSpinner, StatusBadge, Card, NotificationBell, StatCard } from '../../components/ui';
import { useAuthStore } from '../../store/authStore';
import { ActionItemRow, PendingActionsCard } from '../../components/ui/PendingActionsWidget';

// Constants 
const STAGES = ['applied', 'screening', 'interview', 'offer', 'hired', 'rejected'];
const SURVEY_TYPES = ['pre-joining', 'week-1', '30-day', '90-day', '120-day'];
const SURVEY_OFFSETS = {
  'pre-joining': -1,
  'week-1': 7,
  '30-day': 30,
  '90-day': 90,
  '120-day': 120,
};

//  Helpers 
const getTimeOfDay = () => {
  const h = new Date().getHours();
  if (h < 12) return 'morning';
  if (h < 17) return 'afternoon';
  return 'evening';
};

const ATS_FLOW_RANK = {
  applied: 0,
  screening: 1,
  interview: 2,
  offer: 3,
  hired: 4,
};

const getMonthKey = (value) => {
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
};

const getQuarterKey = (value) => {
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  const quarter = Math.floor(date.getMonth() / 3) + 1;
  return `${date.getFullYear()}-Q${quarter}`;
};

const formatMonthKeyLabel = (monthKey) => {
  const [yearPart, monthPart] = String(monthKey || '').split('-');
  const year = Number(yearPart);
  const month = Number(monthPart);
  if (!Number.isInteger(year) || !Number.isInteger(month) || month < 1 || month > 12) {
    return monthKey;
  }
  const date = new Date(year, month - 1, 1);
  if (Number.isNaN(date.getTime())) return monthKey;
  return date.toLocaleDateString('en-US', { month: 'long', year: 'numeric' });
};

const daysUntil = (dateStr) => {
  if (!dateStr) return null;
  const diff = new Date(dateStr) - new Date();
  return Math.ceil(diff / (1000 * 60 * 60 * 24));
};

const getChecklistDaysRemaining = (item) => {
  const apiValue = Number(item?.dueInDaysRemaining);
  if (Number.isFinite(apiValue)) return apiValue;

  const dueDate = item?.dueDate || item?.deadline || null;
  if (!dueDate) return null;

  const due = new Date(dueDate);
  if (Number.isNaN(due.getTime())) return null;

  const now = new Date();
  const dueMidnight = new Date(due.getFullYear(), due.getMonth(), due.getDate());
  const nowMidnight = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  return Math.round((dueMidnight - nowMidnight) / (1000 * 60 * 60 * 24));
};

const toNumber = (v) => { const n = Number(v); return Number.isFinite(n) ? n : null; };
const firstNumeric = (vals) => { for (const v of vals) { const n = toNumber(v); if (n !== null) return n; } return null; };
const toPercent = (part, whole) => (!whole || whole <= 0 ? 0 : Math.round((part / whole) * 100));
const initialsFrom = (value = 'Admin') => {
  const text = String(value || '').trim();
  if (!text) return 'AD';
  const parts = text.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  return text.slice(0, 2).toUpperCase();
};

const formatDateValue = (value) => {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleDateString();
};

const toValidDate = (value) => {
  if (!value) return null;
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
};

const formatMonthYearRange = (startDate, endDate) => {
  const options = { month: 'short', year: 'numeric' };
  const startLabel = `January ${endDate.getFullYear()}`;
  return `${startLabel} – ${endDate.toLocaleDateString('en-US', options)}`;
};

// Main Component 
export default function AdminDashboard() {
  const [stats, setStats] = useState(null);
  const [applicationsData, setApplicationsData] = useState([]);
  const [onboardingOverview, setOnboardingOverview] = useState([]);
  const [trainingData, setTrainingData] = useState([]);
  const [perfData, setPerfData] = useState([]);
  const [onboardingSummary, setOnboardingSummary] = useState(null);
  const [preEmpData, setPreEmpData] = useState([]);
  const [employeesData, setEmployeesData] = useState([]);
  const [requestsData, setRequestsData] = useState([]);
  const [interviewsData, setInterviewsData] = useState([]);
  const [inquiriesData, setInquiriesData] = useState([]);
  const [announcementsData, setAnnouncementsData] = useState([]);
  const [offboardingData, setOffboardingData] = useState([]);
  const [surveyAssignmentsData, setSurveyAssignmentsData] = useState([]);
  const [performanceNeedsCreateData, setPerformanceNeedsCreateData] = useState(null);
  const [performanceGroup, setPerformanceGroup] = useState('all');
  const [atsPeriodMode, setAtsPeriodMode] = useState('monthly');
  const [atsPeriodValue, setAtsPeriodValue] = useState(getMonthKey(new Date()));
  const [loadingPrimary, setLoadingPrimary] = useState(true);
  const [loadingSecondary, setLoadingSecondary] = useState(true);
  const [error, setError] = useState('');
  const isLoading = loadingPrimary;
  const { user } = useAuthStore();
  const cancelledRef = useRef(false);

  const adminFirstName = user?.personalInfo?.firstName || user?.firstName || 'Admin';

  useEffect(() => {
    cancelledRef.current = false;

    let refreshInFlight = false;

    const fetchPrimary = async ({ silent = false, fresh = false } = {}) => {
      try {
        const refreshToken = fresh ? Date.now() : undefined;

        if (!silent) {
          setLoadingPrimary(true);
          setError('');
        }

        const [dashRes, appsRes, onboardingSummaryRes] =
          await Promise.allSettled([
            api.get('/reports/dashboard', { params: refreshToken ? { _t: refreshToken } : undefined }),
            api.get('/applications/admin/all', { params: { limit: 200, ...(refreshToken ? { _t: refreshToken } : {}) } }),
            api.get('/onboarding/summary', { params: refreshToken ? { _t: refreshToken } : undefined }),
          ]);

        if (cancelledRef.current) return;

        if (dashRes.status === 'fulfilled') {
          setStats(dashRes.value?.data?.data || dashRes.value?.data || null);
        } else {
          setError('Failed to load dashboard data.');
        }

        if (appsRes.status === 'fulfilled') {
          const raw =
            appsRes.value?.data?.data ||
            appsRes.value?.data?.applications ||
            appsRes.value?.data ||
            [];
          setApplicationsData(Array.isArray(raw) ? raw : []);
        }

        if (onboardingSummaryRes.status === 'fulfilled') {
          setOnboardingSummary(onboardingSummaryRes.value?.data?.data || onboardingSummaryRes.value?.data || null);
        }
      } catch (err) {
        if (!cancelledRef.current) {
          setError(err.response?.data?.error || 'Failed to load dashboard data.');
        }
      } finally {
        if (!cancelledRef.current && !silent) {
          setLoadingPrimary(false);
        }
      }
    };

    const fetchSecondary = async ({ silent = false, fresh = false } = {}) => {
      try {
        const refreshToken = fresh ? Date.now() : undefined;

        if (!silent) {
          setLoadingSecondary(true);
        }

        const [onboardingOverviewRes, employeesRes, trainingRes, perfRes, performanceNeedsCreateRes, preEmpRes, requestsRes, interviewsRes, inquiriesRes, announcementsRes, offboardingRes, surveysRes] =
          await Promise.allSettled([
            api.get('/onboarding', { params: { limit: 1000, ...(refreshToken ? { _t: refreshToken } : {}) } }),
            api.get('/employees', { params: { limit: 1000, ...(refreshToken ? { _t: refreshToken } : {}) } }),
            api.get('/training', { params: { limit: 200, ...(refreshToken ? { _t: refreshToken } : {}) } }),
            api.get('/performance', { params: { limit: 1000, ...(refreshToken ? { _t: refreshToken } : {}) } }),
            api.get('/performance/needs-create', { params: refreshToken ? { _t: refreshToken } : undefined }),
            api.get('/pre-employment', { params: refreshToken ? { _t: refreshToken } : undefined }),
            api.get('/requests', { params: { limit: 100, ...(refreshToken ? { _t: refreshToken } : {}) } }),
            api.get('/interviews', { params: refreshToken ? { _t: refreshToken } : undefined }),
            api.get('/inquiries', { params: { limit: 100, ...(refreshToken ? { _t: refreshToken } : {}) } }),
            api.get('/announcements', { params: { limit: 100, ...(refreshToken ? { _t: refreshToken } : {}) } }),
            api.get('/offboarding', { params: { limit: 100, ...(refreshToken ? { _t: refreshToken } : {}) } }),
            api.get('/onboarding/surveys', { params: { limit: 1000, ...(refreshToken ? { _t: refreshToken } : {}) } }),
          ]);

        if (cancelledRef.current) return;

        if (onboardingOverviewRes.status === 'fulfilled') {
          const raw = onboardingOverviewRes.value?.data?.data || onboardingOverviewRes.value?.data || [];
          setOnboardingOverview(Array.isArray(raw) ? raw : []);
        }

        if (employeesRes.status === 'fulfilled') {
          const raw = employeesRes.value?.data?.data?.employees || employeesRes.value?.data?.employees || employeesRes.value?.data?.data || employeesRes.value?.data || [];
          setEmployeesData(Array.isArray(raw) ? raw : []);
        }

        if (trainingRes.status === 'fulfilled') {
          const raw =
            trainingRes.value?.data?.records ||
            trainingRes.value?.data?.data?.records ||
            trainingRes.value?.data?.data ||
            trainingRes.value?.data ||
            [];
          setTrainingData(Array.isArray(raw) ? raw : []);
        }

        if (perfRes.status === 'fulfilled') {
          const raw =
            perfRes.value?.data?.evaluations ||
            perfRes.value?.data?.data?.evaluations ||
            perfRes.value?.data?.data ||
            perfRes.value?.data ||
            [];
          setPerfData(Array.isArray(raw) ? raw : []);
        }

        if (performanceNeedsCreateRes.status === 'fulfilled') {
          setPerformanceNeedsCreateData(
            performanceNeedsCreateRes.value?.data?.data ||
            performanceNeedsCreateRes.value?.data ||
            null,
          );
        }

        if (preEmpRes.status === 'fulfilled') {
          const raw = preEmpRes.value?.data?.data || preEmpRes.value?.data || [];
          setPreEmpData(Array.isArray(raw) ? raw : []);
        }

        if (requestsRes.status === 'fulfilled') {
          const raw = requestsRes.value?.data?.data || requestsRes.value?.data || [];
          setRequestsData(Array.isArray(raw) ? raw : []);
        }

        if (interviewsRes.status === 'fulfilled') {
          const raw =
            interviewsRes.value?.data?.data ||
            interviewsRes.value?.data ||
            [];
          setInterviewsData(Array.isArray(raw) ? raw : []);
        }

        if (inquiriesRes.status === 'fulfilled') {
          const raw = inquiriesRes.value?.data?.data || inquiriesRes.value?.data || [];
          setInquiriesData(Array.isArray(raw) ? raw : []);
        }

        if (announcementsRes.status === 'fulfilled') {
          const raw =
            announcementsRes.value?.data?.data ||
            announcementsRes.value?.data?.announcements ||
            announcementsRes.value?.data ||
            [];
          setAnnouncementsData(Array.isArray(raw) ? raw : []);
        }

        if (offboardingRes.status === 'fulfilled') {
          const raw =
            offboardingRes.value?.data?.offboardings ||
            offboardingRes.value?.data?.data ||
            offboardingRes.value?.data ||
            [];
          setOffboardingData(Array.isArray(raw) ? raw : []);
        }

        if (surveysRes.status === 'fulfilled') {
          const raw = surveysRes.value?.data?.data || surveysRes.value?.data || [];
          setSurveyAssignmentsData(Array.isArray(raw) ? raw : []);
        }
      } finally {
        if (!cancelledRef.current && !silent) {
          setLoadingSecondary(false);
        }
      }
    };

    fetchPrimary({ fresh: true }).then(() => {
      if (!cancelledRef.current) {
        fetchSecondary({ fresh: true });
      }
    });

    const refreshTimer = setInterval(async () => {
      if (refreshInFlight || cancelledRef.current) return;
      refreshInFlight = true;
      try {
        await fetchPrimary({ silent: true, fresh: true });
        if (!cancelledRef.current) {
          await fetchSecondary({ silent: true, fresh: true });
        }
      } finally {
        refreshInFlight = false;
      }
    }, 15000);

    return () => {
      cancelledRef.current = true;
      clearInterval(refreshTimer);
    };
  }, []);

  const now = new Date();
  const pipDueCutoff = new Date(now);
  pipDueCutoff.setDate(pipDueCutoff.getDate() + 7);
  const statsSafe = stats || {};
  const totalApplications = statsSafe.applications?.total || 0;
  const totalJobs = (statsSafe.jobs?.active || 0) + (statsSafe.jobs?.draft || 0) + (statsSafe.jobs?.closed || 0);

  const normalTraining = useMemo(() => trainingData.map((r) => ({
    ...r,
    _expiresAt: r.expiresAt || r.expiryDate || r.expirationDate || r.expiry || null,
    _course: r.courseName || r.trainingName || r.title || r.name || 'Training',
    _employeeName:
      r.employeeId?.personalInfo?.fullName ||
      r.employeeId?.name ||
      [r.employeeId?.personalInfo?.firstName, r.employeeId?.personalInfo?.lastName].filter(Boolean).join(' ') ||
      r.employeeId?.email ||
      'Employee',
    _dept:
      r.employeeId?.department ||
      r.department ||
      r.employeeId?.personalInfo?.department ||
      '-',
  })), [trainingData]);

  const normalPerf = useMemo(() => perfData.map((r) => ({
    ...r,
    _type: String(r.evaluationType || r.type || r.peType || r.performanceType || '').toLowerCase(),
    _status: String(r.status || '').toLowerCase(),
    _disposition: String(r.disposition || '').toLowerCase(),
    _name:
      r.employeeId?.personalInfo?.fullName ||
      r.employeeId?.name ||
      [r.employeeId?.firstName, r.employeeId?.lastName].filter(Boolean).join(' ') ||
      r.employeeId?.email ||
      'Employee',
    _dept: r.employeeId?.department || r.employeeId?.personalInfo?.department || '-',
    _due: r.dueDate || r.periodEnd || r.periodTo || r.period?.to || null,
    _hiredAt:
      r.employeeId?.employmentInfo?.hireDate ||
      r.employeeId?.dateOfEmployment ||
      r.employeeId?.hireDate ||
      r.employeeId?.createdAt ||
      null,
  })), [perfData]);

  const normalPreEmp = useMemo(() => preEmpData.map((r) => ({
    ...r,
    _overallStatus: String(r.overallStatus || r.status || '').toLowerCase(),
    _due: r.dueDate || r.periodTo || r.periodEnd || null,
  })), [preEmpData]);

  const normalEmployees = useMemo(() => employeesData.map((employee) => ({
    ...employee,
    _hiredAt:
      employee?.employmentInfo?.dateOfEmployment
      || employee?.employmentInfo?.hireDate
      || employee?.employmentInfo?.dateHired
      || employee?.employmentInfo?.startDate
      || employee?.hireDate
      || employee?.dateOfEmployment
      || employee?.createdAt
      || employee?.user?.hiredAt
      || null,
  })), [employeesData]);

  const normalRequests = useMemo(() => requestsData.map((r) => ({
    ...r,
    _status: String(r.status || r.requestStatus || '').toLowerCase(),
    _type: String(r.type || r.requestType || '').toLowerCase(),
  })), [requestsData]);

  const normalOnboardingSummary = useMemo(() => ({
    total: firstNumeric([onboardingSummary?.total]) || 0,
    pending: firstNumeric([onboardingSummary?.pending]) || 0,
    inProgress: firstNumeric([onboardingSummary?.inProgress]) || 0,
    completed: firstNumeric([onboardingSummary?.completed]) || 0,
    completionRate: firstNumeric([onboardingSummary?.completionRate]),
    surveyOverdue: firstNumeric([
      onboardingSummary?.surveys?.overdue,
      onboardingSummary?.surveyOverdue,
      onboardingSummary?.overdueSurveys,
    ]) || 0,
    byPhase: onboardingSummary?.byPhase || null,
  }), [onboardingSummary]);

  const normalOnboarding = useMemo(() => onboardingOverview.map((e) => ({
    ...e,
    _name:
      e?.fullName ||
      e?.user?.personalInfo?.fullName ||
      e?.user?.name ||
      [e?.user?.firstName, e?.user?.lastName].filter(Boolean).join(' ') ||
      e?.email ||
      'Employee',
    _dept: e?.department || e?.user?.department || '-',
    _currentPhase: String(e?.currentPhase || '').toLowerCase(),
    _onboardingStatus: String(e?.onboardingStatus || '').toLowerCase(),
    _phaseCompleted: firstNumeric([e?.phaseChecklistCompleted]) || 0,
    _phaseTotal: firstNumeric([e?.phaseChecklistTotal]) || 0,
    _phasePercent: firstNumeric([e?.phaseCompletionPercent]) || 0,
    _hiredAt:
      e?.dateOfEmployment
      || e?.hireDate
      || e?.employmentInfo?.dateOfEmployment
      || e?.employmentInfo?.hireDate
      || e?.employmentInfo?.dateHired
      || e?.employmentInfo?.startDate
      || e?.createdAt
      || e?.user?.hiredAt
      || null,
    _pipActive: e?.pip?.active === true || e?.user?.pip?.active === true,
    _pipTriggeredAt: e?.pip?.triggeredAt || e?.pip?.createdAt || e?.user?.pip?.triggeredAt || e?.user?.pip?.createdAt || null,
    _checklist: Array.isArray(e?.checklist) ? e.checklist : Array.isArray(e?.onboardingChecklist) ? e.onboardingChecklist : [],
  })), [onboardingOverview]);

  const onboardingChecklistDueSoonCount = normalOnboarding.reduce((count, emp) => {
    const dueSoonItems = emp._checklist.filter((item) => {
      const status = String(item?.status || '').toLowerCase();
      if (status === 'completed') return false;
      const d = getChecklistDaysRemaining(item);
      if (!Number.isFinite(d)) return false;
      return d >= 1 && d <= 3;
    });
    return count + dueSoonItems.length;
  }, 0);

  const onboardingChecklistOverdueCount = normalOnboarding.reduce((count, emp) => {
    const overdueItems = emp._checklist.filter((item) => {
      const status = String(item?.status || '').toLowerCase();
      if (status === 'completed') return false;
      const d = getChecklistDaysRemaining(item);
      if (!Number.isFinite(d)) return false;
      return d <= 0;
    });
    return count + overdueItems.length;
  }, 0);

  const expired = normalTraining.filter((r) => r._expiresAt && new Date(r._expiresAt) < now).length;
  const expiring1d = normalTraining.filter((r) => { const d = daysUntil(r._expiresAt); return d !== null && d >= 0 && d <= 1; }).length;
  const expiring7d = normalTraining.filter((r) => { const d = daysUntil(r._expiresAt); return d !== null && d > 1 && d <= 7; }).length;
  const expiring14d = normalTraining.filter((r) => { const d = daysUntil(r._expiresAt); return d !== null && d > 7 && d <= 14; }).length;
  const expiring30d = normalTraining.filter((r) => { const d = daysUntil(r._expiresAt); return d !== null && d > 14 && d <= 30; }).length;
  const trainingExpiringSoon = normalTraining.filter((r) => {
    const d = daysUntil(r._expiresAt);
    return d !== null && d >= 0 && d <= 30;
  }).length;
  const trainingDueSoonCount = normalTraining.filter((r) => {
    const d = daysUntil(r._expiresAt);
    return d !== null && d >= 0 && d <= 3;
  }).length;

  const preEmpPending = normalPreEmp.filter((r) => r._overallStatus !== 'approved').length;

  const activePIPRows = normalOnboarding.filter((e) => e._pipActive);
  const activePIPs = activePIPRows.length;

  const peDueThisWeek = normalPerf.filter((p) => {
    if (!['self-rating', 'supervisor-rating'].includes(p._status)) return false;
    const d = daysUntil(p._due);
    return d !== null ? (d >= 0 && d <= 7) : true;
  }).length;

  const pendingPEDueSoonCount = normalPerf.filter((p) => {
    const isMonthType = ['1st-month', '3rd-month', '5th-month'].includes(p._type);
    const isActive = !['completed', 'acknowledged', 'passed', 'failed'].includes(p._status);
    if (!isMonthType || !isActive) return false;
    const d = daysUntil(p._due);
    return d !== null && d >= 0 && d <= 3;
  }).length;

  const pendingPEOverdueCount = normalPerf.filter((p) => {
    const isMonthType = ['1st-month', '3rd-month', '5th-month'].includes(p._type);
    const isActive = !['completed', 'acknowledged', 'passed', 'failed'].includes(p._status);
    if (!isMonthType || !isActive) return false;
    const d = daysUntil(p._due);
    return d !== null && d < 0;
  }).length;

  const peUrgentEmployeeCount = useMemo(() => {
    const ids = new Set();
    const addEmployeeId = (value) => {
      const employeeId = value?._id || value?.id || value;
      if (employeeId) ids.add(String(employeeId));
    };

    normalPerf.forEach((p) => {
      const isMonthType = ['1st-month', '3rd-month', '5th-month'].includes(p._type);
      const isActive = !['completed', 'acknowledged', 'passed', 'failed'].includes(p._status);
      if (!isMonthType || !isActive) return;
      const d = daysUntil(p._due);
      if (d === null || d < 0 || d > 3) return;
      addEmployeeId(p.employeeId?._id || p.employeeId?.id || p.employeeId || p._employeeId);
    });

    (performanceNeedsCreateData?.items || []).forEach((item) => {
      if (!['due-soon', 'overdue'].includes(item?.urgency)) return;
      addEmployeeId(item.employeeId);
    });

    return ids.size;
  }, [normalPerf, performanceNeedsCreateData]);

  const pipDueCount = activePIPRows.filter((e) => {
    if (!e._pipTriggeredAt) return false;
    const dueDate = new Date(e._pipTriggeredAt);
    dueDate.setDate(dueDate.getDate() + 30);
    return dueDate <= pipDueCutoff;
  }).length;

  const isSurveyChecklistItem = (item) => {
    const bucket = [
      item?.type,
      item?.category,
      item?.itemType,
      item?.key,
      item?.stepKey,
      item?.title,
      item?.name,
    ]
      .map((v) => String(v || '').toLowerCase())
      .join(' ');
    return bucket.includes('survey');
  };

  const derivedSurveyOverdue = normalOnboarding.reduce((count, emp) => {
    const overdueItems = emp._checklist.filter((item) => {
      const status = String(item?.status || '').toLowerCase();
      const dueDate = item?.dueDate || item?.deadline || null;
      if (!dueDate) return false;
      return isSurveyChecklistItem(item) && status !== 'completed' && new Date(dueDate) < now;
    });
    return count + overdueItems.length;
  }, 0);

  const derivedSurveyDueSoon = normalOnboarding.reduce((count, emp) => {
    const dueSoonItems = emp._checklist.filter((item) => {
      const status = String(item?.status || '').toLowerCase();
      const dueDate = item?.dueDate || item?.deadline || null;
      if (!dueDate) return false;
      const days = daysUntil(dueDate);
      return isSurveyChecklistItem(item) && status !== 'completed' && days !== null && days >= 0 && days <= 3;
    });
    return count + dueSoonItems.length;
  }, 0);

  const derivedSurveyWindowCounts = useMemo(() => {
    const latestSurveyByKey = new Map();
    surveyAssignmentsData.forEach((survey) => {
      const employeeKey = String(survey?.employeeId?._id ?? survey?.employeeId ?? '');
      const surveyType = String(survey?.surveyType || '');
      if (!employeeKey || !surveyType) return;
      const mapKey = `${employeeKey}:${surveyType}`;
      const existing = latestSurveyByKey.get(mapKey);
      if (!existing) {
        latestSurveyByKey.set(mapKey, survey);
        return;
      }
      const existingTime = new Date(existing.updatedAt || existing.createdAt || 0).getTime();
      const currentTime = new Date(survey.updatedAt || survey.createdAt || 0).getTime();
      if (currentTime >= existingTime) {
        latestSurveyByKey.set(mapKey, survey);
      }
    });

    let overdue = 0;
    let dueSoon = 0;
    const nowMs = new Date().getTime();
    const soonMs = nowMs + (3 * 24 * 60 * 60 * 1000);

    normalEmployees.forEach((emp) => {
      const hireDate = emp?._hiredAt;
      if (!hireDate) return;

      SURVEY_TYPES.forEach((type) => {
        const dueDate = new Date(hireDate);
        if (Number.isNaN(dueDate.getTime())) return;
        dueDate.setDate(dueDate.getDate() + SURVEY_OFFSETS[type]);
        const dueMs = dueDate.getTime();

        let dueStatus = 'upcoming';
        if (dueMs < nowMs) dueStatus = 'overdue';
        else if (dueMs < soonMs) dueStatus = 'due-soon';
        if (dueStatus === 'upcoming') return;

        const mapKey = `${String(emp?._id || '')}:${type}`;
        const survey = latestSurveyByKey.get(mapKey);
        const isResolved = String(survey?.status || '').toLowerCase() === 'submitted';
        if (isResolved) return;

        if (dueStatus === 'overdue') overdue += 1;
        else dueSoon += 1;
      });
    });

    return { overdue, dueSoon };
  }, [normalEmployees, surveyAssignmentsData]);

  const surveyOverdueCount = Math.max(
    firstNumeric([
      normalOnboardingSummary.surveyOverdue,
      statsSafe.onboarding?.surveysOverdue,
    ]) || 0,
    derivedSurveyOverdue,
    derivedSurveyWindowCounts.overdue,
  );

  const surveyDueSoonCount = Math.max(
    firstNumeric([
      onboardingSummary?.surveys?.dueSoon,
      onboardingSummary?.surveyDueSoon,
      statsSafe.onboarding?.surveysDueSoon,
    ]) || 0,
    derivedSurveyDueSoon,
    derivedSurveyWindowCounts.dueSoon,
  );

  const requestPendingCount = normalRequests.filter((r) => ['pending', 'reviewed'].includes(r._status)).length;
  const requestsPending = requestPendingCount > 0
    ? requestPendingCount
    : firstNumeric([statsSafe.requests?.pending]) || 0;
  const pendingRequestTypes = useMemo(() => {
    const pendingRows = normalRequests.filter((r) => ['pending', 'reviewed'].includes(r._status));
    return Array.from(new Set(
      pendingRows
        .map((r) => r._type)
        .filter(Boolean),
    ));
  }, [normalRequests]);
  const draftJobsCount = firstNumeric([statsSafe.jobs?.draft]) || 0;
  const inquiriesPendingCount = inquiriesData.filter((item) => {
    const status = String(item?.status || item?.inquiryStatus || '').toLowerCase();
    return ['new', 'pending', 'open', 'unread'].includes(status);
  }).length;
  const missedInterviewsRows = useMemo(() => {
    const current = new Date();
    return interviewsData
      .filter((item) => {
        if (!item?.scheduledAt) return false;
        const scheduled = new Date(item.scheduledAt);
        if (Number.isNaN(scheduled.getTime())) return false;
        const status = String(item?.status || '').toLowerCase();
        return scheduled < current && status !== 'completed' && status !== 'cancelled';
      })
      .sort((a, b) => new Date(b.scheduledAt) - new Date(a.scheduledAt));
  }, [interviewsData]);
  const missedInterviewsDerivedCount = missedInterviewsRows.length;
  const needsSchedulingInterviewsRows = useMemo(() => interviewsData
    .filter((item) => {
      const status = String(item?.status || '').toLowerCase();
      const isNeedsSchedulingStatus = status === 'pending' || status === 'needs scheduling';
      return isNeedsSchedulingStatus && !item?.scheduledAt;
    }), [interviewsData]);
  const needsSchedulingInterviewsDerivedCount = needsSchedulingInterviewsRows.length;
  const urgentAnnouncementsCount = announcementsData.filter((item) => {
    const priority = String(item?.priority || '').toLowerCase();
    const isActive = item?.isActive !== false;
    return isActive && ['high', 'urgent'].includes(priority);
  }).length;
  const offboardingActiveCount = offboardingData.filter((item) => {
    const status = String(item?.status || '').toLowerCase();
    return ['initiated', 'in-progress'].includes(status);
  }).length;

  const performanceNeedsCreateSummary = useMemo(() => {
    const summary = performanceNeedsCreateData?.summary || null;
    const items = Array.isArray(performanceNeedsCreateData?.items)
      ? performanceNeedsCreateData.items
      : [];
    const dueSoonCount = firstNumeric([summary?.byUrgency?.['due-soon']]) || 0;
    const overdueCount = firstNumeric([summary?.byUrgency?.overdue]) || 0;
    const count = firstNumeric([
      summary?.actionableTotal,
      dueSoonCount + overdueCount,
      items.filter((item) => ['due-soon', 'overdue'].includes(item?.urgency)).length,
    ]) || 0;
    const breakdown = summary?.actionableByClassification || summary?.byClassification || {};

    return { count, breakdown, dueSoonCount, overdueCount };
  }, [performanceNeedsCreateData]);

  const urgentItems = useMemo(() => [
    { singular: 'request approval', plural: 'request approvals', count: requestsPending },
    { singular: 'draft job', plural: 'draft jobs', count: draftJobsCount },
    { singular: 'pre-employment pending', plural: 'pre-employment pending', count: preEmpPending },
    { singular: 'training overdue', plural: 'training overdue', count: expired },
    { singular: 'training due soon', plural: 'training due soon', count: trainingDueSoonCount },
    { singular: 'missed interview', plural: 'missed interviews', count: missedInterviewsDerivedCount },
    { singular: 'interview needs scheduling', plural: 'interviews need scheduling', count: needsSchedulingInterviewsDerivedCount },
    { singular: 'PE overdue', plural: 'PE overdue', count: pendingPEOverdueCount },
    { singular: 'PE due soon', plural: 'PE due soon', count: pendingPEDueSoonCount },
    { singular: 'new performance evaluation', plural: 'new performance evaluations', count: performanceNeedsCreateSummary.count },
    { singular: 'PIP due', plural: 'PIP due', count: pipDueCount },
    { singular: 'survey overdue', plural: 'surveys overdue', count: surveyOverdueCount },
    { singular: 'survey due soon', plural: 'surveys due soon', count: surveyDueSoonCount },
    { singular: 'inquiry pending', plural: 'inquiries pending', count: inquiriesPendingCount },
    { singular: 'urgent announcement', plural: 'urgent announcements', count: urgentAnnouncementsCount },
    { singular: 'active offboarding', plural: 'active offboarding', count: offboardingActiveCount },
    {
      singular: 'probationary PE pending',
      plural: 'probationary PEs pending',
      count: normalPerf.filter((p) => {
        const peType = p._type || '';
        const isMonthType = ['1st-month', '3rd-month', '5th-month'].includes(peType);
        const isActiveStatus = !['completed', 'acknowledged', 'passed', 'failed'].includes(p._status);
        return isMonthType && isActiveStatus;
      }).length,
    },
    {
      singular: 'onboarding checklist overdue',
      plural: 'onboarding checklist overdue',
      count: onboardingChecklistOverdueCount,
    },
    {
      singular: 'onboarding checklist due soon',
      plural: 'onboarding checklist due soon',
      count: onboardingChecklistDueSoonCount,
    },
  ].filter((item) => item.count > 0), [
    requestsPending,
    draftJobsCount,
    preEmpPending,
    expired,
    trainingDueSoonCount,
    missedInterviewsDerivedCount,
    needsSchedulingInterviewsDerivedCount,
    pendingPEDueSoonCount,
    pendingPEOverdueCount,
    performanceNeedsCreateSummary,
    pipDueCount,
    surveyOverdueCount,
    surveyDueSoonCount,
    inquiriesPendingCount,
    urgentAnnouncementsCount,
    offboardingActiveCount,
    normalPerf,
    onboardingChecklistDueSoonCount,
    onboardingChecklistOverdueCount,
  ]);
  const urgentTotal = urgentItems.reduce((sum, item) => sum + item.count, 0);
  const urgentBreakdownText = useMemo(() => {
    const parts = [];
    let peSummaryAdded = false;

    urgentItems.forEach((item) => {
      const isPeItem = ['PE overdue', 'PE due soon', 'probationary PE pending', 'new performance evaluation'].includes(item.singular);
      if (peUrgentEmployeeCount === 1 && isPeItem) {
        if (!peSummaryAdded) {
          parts.push('1 employee needs PE attention');
          peSummaryAdded = true;
        }
        return;
      }

      if (item.singular === 'survey overdue') {
        parts.push(`${item.count} overdue ${item.count === 1 ? 'survey' : 'surveys'}`);
        return;
      }
      if (item.singular === 'survey due soon') {
        parts.push(`${item.count} ${item.count === 1 ? 'survey' : 'surveys'} due soon`);
        return;
      }

      parts.push(`${item.count} ${item.count === 1 ? item.singular : item.plural}`);
    });

    return parts.join(' · ');
  }, [urgentItems, peUrgentEmployeeCount]);

  const dueStatusSummary = useMemo(() => {
    const overdue = onboardingChecklistOverdueCount + expired + pendingPEOverdueCount;
    const dueSoon = onboardingChecklistDueSoonCount + trainingDueSoonCount + pendingPEDueSoonCount;
    return { overdue, dueSoon };
  }, [
    onboardingChecklistOverdueCount,
    expired,
    pendingPEOverdueCount,
    onboardingChecklistDueSoonCount,
    trainingDueSoonCount,
    pendingPEDueSoonCount,
  ]);

  const kpiRow1 = useMemo(() => [
    {
      label: 'Total Employees',
      value: statsSafe.employees?.total || 0,
      subLabel: `${statsSafe.employees?.active || 0} active this month`,
      delta: firstNumeric([statsSafe.employees?.deltaPct, statsSafe.employees?.delta]) ??
        toPercent(statsSafe.employees?.newHiresThisMonth || 0, statsSafe.employees?.total || 0),
    },
    {
      label: 'Open Jobs',
      value: statsSafe.jobs?.active || 0,
      subLabel: `${statsSafe.jobs?.draft || 0} drafts`,
      delta: firstNumeric([statsSafe.jobs?.deltaPct, statsSafe.jobs?.delta]) ??
        toPercent(statsSafe.jobs?.active || 0, totalJobs),
    },
    {
      label: 'Applications',
      value: statsSafe.applications?.total || 0,
      subLabel: `${statsSafe.applications?.byStage?.hired || 0} hired this month`,
      delta: firstNumeric([statsSafe.applications?.deltaPct, statsSafe.applications?.delta]) ??
        toPercent(statsSafe.applications?.byStage?.hired || 0, totalApplications),
    },
    {
      label: 'Upcoming Interviews',
      value: statsSafe.interviews?.upcoming || 0,
      subLabel: 'Scheduled this week',
      delta: firstNumeric([statsSafe.interviews?.deltaPct, statsSafe.interviews?.delta]) ??
        toPercent(statsSafe.interviews?.upcoming || 0, (statsSafe.interviews?.upcoming || 0) + (statsSafe.interviews?.completed || 0)),
    },
  ], [statsSafe, totalApplications, totalJobs]);

  const kpiRow2 = useMemo(() => [
    {
      label: 'Active PIPs',
      value: activePIPs,
      subLabel: `${pipDueCount} due for resolution`,
      deltaLabel: 'Risk',
      tone: 'danger',
      href: '/admin/onboarding',
    },
    {
      label: 'PERFORMANCE EVALUATIONS',
      value: normalPerf.filter((p) => ['1st-month', '3rd-month', '5th-month'].includes(p._type) && !['completed', 'acknowledged', 'passed', 'failed'].includes(p._status)).length,
      subLabel: `${normalPerf.filter((p) => ['1st-month', '3rd-month', '5th-month'].includes(p._type) && !['completed', 'acknowledged', 'passed', 'failed'].includes(p._status)).length} probationary active · ${peDueThisWeek} due this week`,
      deltaLabel: 'PE',
      tone: 'warning',
      href: '/admin/performance',
    },
    {
      label: 'TRAINING',
      value: expired + trainingExpiringSoon,
      subLabel: `${expired} expired · ${trainingExpiringSoon} expiring in 30d`,
      deltaLabel: 'Alert',
      tone: expired > 0 ? 'danger' : trainingExpiringSoon > 0 ? 'warning' : 'info',
      href: '/admin/training',
    },
    {
      label: 'Pending Pre-Employment Docs',
      value: preEmpPending,
      subLabel: 'Blocking hire progression',
      deltaLabel: 'Gate',
      tone: 'warning',
      href: '/admin/pre-employment',
    },
  ], [activePIPs, pipDueCount, peDueThisWeek, trainingExpiringSoon, preEmpPending, normalPerf, expired]);

  const normalizedApplications = applicationsData.map((app) => {
    return {
      ...app,
      _stage: String(app?.stage || '').toLowerCase(),
      _createdAt: app?.createdAt || null,
      _createdMonthKey: getMonthKey(app?.createdAt),
      _createdQuarterKey: getQuarterKey(app?.createdAt),
      _history: Array.isArray(app?.stageHistory)
        ? app.stageHistory.map((entry) => ({
          stage: String(entry?.stage || '').toLowerCase(),
          changedAt: entry?.changedAt || null,
        })).filter((entry) => entry.stage)
        : [],
    };
  });

  const monthOptions = Array.from(new Set(normalizedApplications.map((a) => a._createdMonthKey).filter(Boolean))).sort().reverse();
  const quarterOptions = Array.from(new Set(normalizedApplications.map((a) => a._createdQuarterKey).filter(Boolean))).sort().reverse();
  const activePeriodOptions = atsPeriodMode === 'monthly' ? monthOptions : quarterOptions;
  const selectedPeriodValue = activePeriodOptions.includes(atsPeriodValue)
    ? atsPeriodValue
    : (activePeriodOptions[0] || atsPeriodValue);

  const matchesSelectedPeriod = (value) => {
    if (!value) return false;
    if (atsPeriodMode === 'monthly') return getMonthKey(value) === selectedPeriodValue;
    return getQuarterKey(value) === selectedPeriodValue;
  };

  const hasReachedStage = (app, stage) => {
    if (stage === 'applied') return matchesSelectedPeriod(app._createdAt);

    const currentStage = String(app._stage || '').toLowerCase();
    const history = Array.isArray(app._history) ? app._history : [];

    if (stage === 'rejected') {
      return currentStage === 'rejected'
        || history.some((entry) => entry.stage === 'rejected' && matchesSelectedPeriod(entry.changedAt));
    }

    return history.some((entry) => entry.stage === stage && matchesSelectedPeriod(entry.changedAt))
      || (ATS_FLOW_RANK[currentStage] >= ATS_FLOW_RANK[stage] && matchesSelectedPeriod(app._createdAt));
  };

  const stageCounts = useMemo(() => ({
    applied: normalizedApplications.filter((app) => hasReachedStage(app, 'applied')).length,
    screening: normalizedApplications.filter((app) => hasReachedStage(app, 'screening')).length,
    interview: normalizedApplications.filter((app) => hasReachedStage(app, 'interview')).length,
    offer: normalizedApplications.filter((app) => hasReachedStage(app, 'offer')).length,
    hired: normalizedApplications.filter((app) => hasReachedStage(app, 'hired')).length,
    rejected: normalizedApplications.filter((app) => hasReachedStage(app, 'rejected')).length,
  }), [normalizedApplications, atsPeriodMode, selectedPeriodValue]);
  const atsPipelineValue = stageCounts.applied;
  const stageMax = Math.max(1, ...Object.values(stageCounts));

  const pendingActionsData = useMemo(() => {
    // --- Tier 1 counts ---
    // Use local derived count directly — statsSafe.requests?.pending may be 0 from API
    const pendingRequestsCount = requestsPending;
    // Use local derived count — expired trainings from normalTraining
    const expiredTrainingsCount = expired;
    const missedInterviewsCandidates = [
      toNumber(statsSafe?.interviews?.missed),
      toNumber(statsSafe?.interviews?.missedCount),
      toNumber(statsSafe?.missedInterviews),
      toNumber(statsSafe?.interviews?.missedCandidates?.length),
      toNumber(missedInterviewsDerivedCount),
    ].filter((value) => value !== null);
    const missedInterviewsCount = missedInterviewsCandidates.length > 0
      ? Math.max(...missedInterviewsCandidates)
      : 0;
    const needsSchedulingInterviewCandidates = [
      toNumber(statsSafe?.interviews?.needsScheduling),
      toNumber(statsSafe?.interviews?.needsSchedulingCount),
      toNumber(statsSafe?.interviews?.unscheduled),
      toNumber(needsSchedulingInterviewsDerivedCount),
    ].filter((value) => value !== null);
    const needsSchedulingInterviewsCount = needsSchedulingInterviewCandidates.length > 0
      ? Math.max(...needsSchedulingInterviewCandidates)
      : 0;

    // --- Tier 2 counts ---
    // Use local derived count — inquiries filtered by status
    const unreadInquiriesCount = inquiriesPendingCount;
    // Derive overdue offboarding: non-completed with exitInterview.lastDay in the past
    const overdueOffboardingCount = offboardingData.filter((item) => {
      const status = String(item?.status || '').toLowerCase();
      if (status === 'completed') return false;
      const lastDay = item?.exitInterview?.lastDay
        || item?.lastDay
        || item?.lastWorkingDay
        || item?.endDate;
      if (!lastDay) return false;
      return new Date(lastDay) < now;
    }).length;
    const normalPreEmpInProgress = normalPreEmp.filter(
      (r) => r._overallStatus === 'in-progress' || r._overallStatus === 'in_progress',
    ).length;
    const normalPreEmpNotStarted = normalPreEmp.filter(
      (r) => r._overallStatus === 'not-started' || r._overallStatus === 'not_started' || r._overallStatus === 'pending',
    ).length;
    const preEmploymentCount = Math.max(
      normalPreEmpInProgress + normalPreEmpNotStarted,
      preEmpPending,
    );
    const pendingPECount = normalPerf.filter((p) => {
      const isMonthType = ['1st-month', '3rd-month', '5th-month'].includes(p._type);
      const isActive = !['completed', 'acknowledged', 'passed', 'failed'].includes(p._status);
      return isMonthType && isActive;
    }).length;
    const needsCreateSummary = performanceNeedsCreateData?.summary || null;
    const needsCreateItems = Array.isArray(performanceNeedsCreateData?.items)
      ? performanceNeedsCreateData.items
      : [];
    const needsCreateCount = Number(firstNumeric([
      needsCreateSummary?.actionableTotal,
      (needsCreateSummary?.byUrgency?.['due-soon'] || 0) + (needsCreateSummary?.byUrgency?.overdue || 0),
      needsCreateItems.filter((item) => ['due-soon', 'overdue'].includes(item?.urgency)).length,
    ]) || 0);
    const needsCreateBreakdown = needsCreateSummary?.actionableByClassification || {};

    // --- Tier 3 counts ---
    // TODO: wire statsSafe?.pendingLeaves when API exposes it
    const leaveRequestsCount = statsSafe?.pendingLeaves ?? 0;
    // draftJobsCount, activePIPs, surveyOverdueCount already computed above

    // --- Subtitles ---
    const urgentReqCount = statsSafe?.urgentRequests;
    const pendingRequestsSubtitle = urgentReqCount != null
      ? `Includes ${urgentReqCount} urgent reports`
      : pendingRequestTypes.length === 1
        ? `${pendingRequestTypes[0].charAt(0).toUpperCase()}${pendingRequestTypes[0].slice(1)} request awaiting approval`
        : pendingRequestTypes.length > 1
          ? 'Multiple request types awaiting approval'
          : 'Pending request awaiting approval';

    const missedCandidateName =
      statsSafe?.interviews?.missedCandidates?.[0]?.name ||
      missedInterviewsRows?.[0]?.applicantId?.fullName ||
      missedInterviewsRows?.[0]?.applicantId?.email;
    const missedInterviewsSubtitle = missedCandidateName
      ? `Last: ${missedCandidateName}`
      : 'Needs immediate rescheduling';
    const needsSchedulingName =
      needsSchedulingInterviewsRows?.[0]?.applicantId?.fullName ||
      needsSchedulingInterviewsRows?.[0]?.applicantId?.email;
    const needsSchedulingInterviewsSubtitle = needsSchedulingName
      ? `Waiting: ${needsSchedulingName}`
      : 'Pending interviews without schedule';

    const preEmpSubtitle = normalPreEmpInProgress > 0 && normalPreEmpNotStarted > 0
      ? `${normalPreEmpInProgress} in progress, ${normalPreEmpNotStarted} not started`
      : normalPreEmpInProgress > 0
        ? `${normalPreEmpInProgress} in progress`
        : normalPreEmpNotStarted > 0
          ? `${normalPreEmpNotStarted} not started`
          : `${preEmpPending} pending review`;
    const performanceNeedsCreateSubtitle = Number.isFinite(needsCreateCount) && needsCreateCount > 0
      ? `${needsCreateCount} employee${needsCreateCount === 1 ? '' : 's'} need a new Performance Evaluation · Regular: ${needsCreateBreakdown.Regular || 0} · Probationary: ${needsCreateBreakdown.Probationary || 0} · Overdue: ${performanceNeedsCreateSummary?.overdueCount || 0} · Due Soon: ${performanceNeedsCreateSummary?.dueSoonCount || 0}`
      : ''; // hide subtitle when there are zero actionable items
    const performanceNeedsCreateDueSoonCount = performanceNeedsCreateSummary.dueSoonCount || 0;
    const performanceNeedsCreateOverdueCount = performanceNeedsCreateSummary.overdueCount || 0;

    return {
      pendingRequestsCount,
      expiredTrainingsCount,
      missedInterviewsCount,
      needsSchedulingInterviewsCount,
      unreadInquiriesCount,
      overdueOffboardingCount,
      preEmploymentCount,
      pendingPECount,
      pendingPEDueSoonCount,
      pendingPEOverdueCount,
      performanceNeedsCreateCount: needsCreateCount,
      performanceNeedsCreateDueSoonCount,
      performanceNeedsCreateOverdueCount,
      onboardingChecklistDueSoonCount,
      onboardingChecklistOverdueCount,
      trainingDueSoonCount,
      leaveRequestsCount,
      draftJobsCount,
      activePipsCount: activePIPs,
      surveysOverdueCount: surveyOverdueCount,
      surveysDueSoonCount: surveyDueSoonCount,
      subtitles: {
        pendingRequests: pendingRequestsSubtitle,
        expiredTrainings: 'Certifications past expiry date',
        missedInterviews: missedInterviewsSubtitle,
        needsSchedulingInterviews: needsSchedulingInterviewsSubtitle,
        unreadInquiries: 'From public contact form',
        overdueOffboarding: 'Clearance checklists stalled',
        preEmployment: preEmpSubtitle,
        performanceEvaluationsDueSoon: 'Probationary evaluations due within 3 days',
        performanceEvaluationsOverdue: 'Probationary evaluations past due date',
        performanceEvaluationsCreate: performanceNeedsCreateSubtitle,
        onboardingChecklistsDueSoon: 'Checklist items due within 3 days',
        onboardingChecklistsOverdue: 'Checklist items past due date',
        trainingDueSoon: 'Certifications expiring within 3 days',
        surveysOverdue: 'Surveys past due date',
        surveysDueSoon: 'Surveys due within 3 days',
      },
    };
  }, [
    statsSafe, requestsPending, pendingRequestTypes, expired, inquiriesPendingCount,
    offboardingData, normalPreEmp, preEmpPending, activePIPs, surveyOverdueCount, draftJobsCount,
    surveyDueSoonCount,
    surveyAssignmentsData,
    missedInterviewsDerivedCount, missedInterviewsRows, needsSchedulingInterviewsDerivedCount,
    needsSchedulingInterviewsRows, normalPerf,
    pendingPEDueSoonCount, pendingPEOverdueCount,
    performanceNeedsCreateData,
    performanceNeedsCreateSummary,
    onboardingChecklistDueSoonCount, onboardingChecklistOverdueCount,
    trainingDueSoonCount,
  ]);

  const recentApps = statsSafe.recentApplications || [];
  const performanceSummaryStart = useMemo(() => {
    const date = new Date();
    date.setMonth(date.getMonth() - 6);
    return date;
  }, []);
  const performanceSummaryEnd = useMemo(() => new Date(), []);
  const performanceSummaryPeriodLabel = useMemo(
    () => formatMonthYearRange(performanceSummaryStart, performanceSummaryEnd),
    [performanceSummaryStart, performanceSummaryEnd],
  );
  const performanceSummaryPerf = useMemo(() => {
    if (performanceGroup === 'all') return normalPerf;

    return normalPerf.filter((item) => {
      const hiredAt = toValidDate(item._hiredAt);
      if (!hiredAt) return false;
      return performanceGroup === 'new'
        ? hiredAt >= performanceSummaryStart
        : hiredAt < performanceSummaryStart;
    });
  }, [normalPerf, performanceGroup, performanceSummaryStart]);

  const onboardingPhases = [
    { label: 'Pre-Onboarding', key: 'pre-onboarding', total: 6, color: 'bg-brand-highlight' },
    { label: 'Active Onboarding', key: 'onboarding', total: 15, color: 'bg-brand-accent' },
    { label: 'Post-Onboarding', key: 'post-onboarding', total: 11, color: 'bg-white/40' },
  ];
  const onboardingPhaseDefs = [
    { key: 'pre-onboarding', label: 'Pre-Onboarding', color: 'bg-brand-highlight' },
    { key: 'onboarding', label: 'Onboarding', color: 'bg-brand-accent' },
    { key: 'post-onboarding', label: 'Post-Onboarding', color: 'bg-white/70' },
  ];
  const onboardingPhaseRows = useMemo(() => onboardingPhaseDefs.map((phase) => {
    const phaseEmployees = normalOnboarding.filter((emp) => emp._currentPhase === phase.key);
    const total = phaseEmployees.reduce((sum, emp) => sum + (emp._phaseTotal || 0), 0);
    const completed = phaseEmployees.reduce((sum, emp) => sum + (emp._phaseCompleted || 0), 0);
    const pct = total > 0
      ? Math.round((completed / total) * 100)
      : Math.round(phaseEmployees.reduce((sum, emp) => sum + (emp._phasePercent || 0), 0) / Math.max(1, phaseEmployees.length));

    return {
      key: phase.key,
      label: phase.label,
      pct: Number.isFinite(pct) ? pct : 0,
      count: phaseEmployees.length,
      color: phase.color,
    };
  }), [normalOnboarding]);

  const passCount = performanceSummaryPerf.filter((p) => {
    if (['acknowledged', 'completed', 'regularized', 'pass', 'next-pe'].includes(p._status)) return true;
    return ['pass', 'regularize', 'next-pe', 'regularized'].includes(p._disposition);
  }).length;
  const failCount = performanceSummaryPerf.filter((p) => {
    if (['pip', 'failed', 'terminated', 'fail'].includes(p._status)) return true;
    return ['fail', 'failed', 'terminated', 'pip'].includes(p._disposition);
  }).length;
  const pendingCount = Math.max(0, performanceSummaryPerf.length - passCount - failCount);
  const hasPEData = performanceSummaryPerf.length > 0;
  const perfTotal = Math.max(1, passCount + failCount + pendingCount);
  const compliancePct = performanceSummaryPerf.length > 0 ? Math.round((passCount / performanceSummaryPerf.length) * 100) : 0;

  const regularizationFromPE = normalPerf
    .filter((p) => {
      const isFifthMonth = p._type.includes('5') || p._type.includes('fifth');
      return isFifthMonth && !['acknowledged', 'completed', 'regularized'].includes(p._status);
    })
    .map((p) => ({
      id: p._id,
      name: p._name,
      dept: p._dept,
      days: daysUntil(p._due || p.createdAt),
    }));

  const regularizationFromStats = Array.isArray(statsSafe?.regularization?.upcoming)
    ? statsSafe.regularization.upcoming.map((row, idx) => ({
      id: row._id || `reg-${idx}`,
      name: row.name || row.fullName || row.employeeName || row.email || 'Employee',
      dept: row.department || row.dept || '-',
      days: toNumber(row.daysRemaining) ?? daysUntil(row.dueDate || row.periodEnd || row.periodTo),
    }))
    : [];

  const regularizationFromOnboarding = normalOnboarding
    .map((emp) => {
      const hiredAt = emp._hiredAt;
      if (!hiredAt) return null;
      const target = new Date(hiredAt);
      target.setDate(target.getDate() + 150);
      return {
        id: emp?._id || emp?.user?._id || `onb-${String(hiredAt)}`,
        name: emp._name,
        dept: emp._dept,
        days: daysUntil(target),
      };
    })
    .filter(Boolean);

  const regularizationRows = useMemo(() => [...regularizationFromPE, ...regularizationFromOnboarding, ...regularizationFromStats]
    .filter((row) => row.days !== null)
    .sort((a, b) => a.days - b.days)
    .slice(0, 4), [regularizationFromPE, regularizationFromOnboarding, regularizationFromStats]);

  const femaleRatio = firstNumeric([
    statsSafe.employees?.femaleRatio,
    statsSafe.employees?.femalePercentage,
  ]);
  const avgTenure = firstNumeric([
    statsSafe.employees?.avgTenure,
    statsSafe.employees?.averageTenure,
  ]);
  const turnoverRate = firstNumeric([
    statsSafe.employees?.turnoverRate,
    statsSafe.employees?.turnover,
  ]);

  const passPct = Math.round((passCount / perfTotal) * 100);
  const pendingPct = Math.round((pendingCount / perfTotal) * 100);
  const failPct = Math.max(0, 100 - passPct - pendingPct);
  const trainingScrollClass = 'max-h-[228px] overflow-y-auto pr-1';

  const trainingRows = useMemo(() => normalTraining
    .map((item) => {
      const days = daysUntil(item._expiresAt);
      const urgency = days < 0 ? 'expired' : days <= 7 ? '7d' : days <= 14 ? '14d' : 'safe';
      return {
        id: item._id,
        course: item._course,
        employeeName: item._employeeName,
        dept: item._dept,
        days,
        expiresAt: item._expiresAt,
        urgency,
      };
    })
    .filter((item) => item.course)
    .sort((a, b) => a.days - b.days)
    .slice(0, 20), [normalTraining]);

  return (
    <div className="min-h-full w-full px-6 py-5 flex flex-col gap-4 bg-gray-50">
      {error ? (
        <div className="bg-danger-bg border border-danger-border text-danger-text rounded-lg px-4 py-2 text-xs">
          {error}
        </div>
      ) : null}

      <Card elevation="sm" className="rounded-xl">
        <div className="flex flex-wrap gap-4 items-center justify-between">
          <div>
            <h1 className="text-[18px] font-semibold text-brand-primary">
              Good {getTimeOfDay()}, {adminFirstName}
            </h1>
            <p className="text-[11px] text-gray-500 mt-1">
              Here&apos;s what&apos;s happening at Madison 88 today - {new Date().toLocaleDateString('en-US', { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' })}
            </p>
          </div>
        </div>
      </Card>

      {urgentTotal > 0 ? (
        <div className="rounded-xl border border-warning-border bg-warning-bg px-4 py-2.5 text-[11px] text-warning-text">
          <span className="font-semibold">{urgentTotal} items need your attention</span>
          <span className="ml-1">{urgentBreakdownText}</span>
        </div>
      ) : null}

      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4">
        {kpiRow1.map((item) => {
          const deltaClass = item.delta > 0
            ? 'bg-success-bg text-success-text border-success-border'
            : item.delta < 0
              ? 'bg-danger-bg text-danger-text border-danger-border'
              : 'bg-gray-100 text-gray-500 border-gray-200';
          if (isLoading) {
            return <StatCard key={item.label} title={item.label} value="" subtitle="" isLoading={true} />;
          }
          return (
            <Card key={item.label} elevation="sm" className="rounded-xl">
              <div className="flex items-start justify-between mb-2">
                <p className="text-[10px] uppercase tracking-wider text-gray-500 font-semibold">{item.label}</p>
                <span className={`text-[10px] font-semibold px-2 py-0.5 rounded-full border ${deltaClass}`}>
                  {item.delta > 0 ? `+${item.delta}%` : `${item.delta}%`}
                </span>
              </div>
              <p className="text-[30px] leading-none font-bold text-brand-primary">{item.value}</p>
              <p className="text-[11px] text-gray-500 mt-2">{item.subLabel}</p>
            </Card>
          );
        })}
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4">
        {kpiRow2.map((item) => {
          const deltaClass = item.tone === 'danger'
            ? 'bg-danger-bg text-danger-text border-danger-border'
            : 'bg-warning-bg text-warning-text border-warning-border';
          if (isLoading) {
            return (
              <div key={item.label} className="rounded-xl bg-white/5 p-4">
                <div className="flex items-start justify-between mb-2">
                  <div className="h-3 bg-white/20 rounded animate-pulse w-24"></div>
                  <div className="h-5 bg-white/20 rounded animate-pulse w-12"></div>
                </div>
                <div className="h-8 bg-white/20 rounded animate-pulse w-16 mb-2"></div>
                <div className="h-3 bg-white/20 rounded animate-pulse w-32"></div>
              </div>
            );
          }
          return (
            <Link key={item.label} to={item.href}>
              <div className="rounded-xl bg-brand-primary p-4 hover:opacity-90 transition-opacity cursor-pointer">
                <div className="flex items-start justify-between mb-2">
                  <p className="text-[10px] uppercase tracking-wider text-white/65 font-semibold">{item.label}</p>
                  <span className={`text-[10px] font-semibold px-2 py-0.5 rounded-full border ${deltaClass}`}>
                    {item.deltaLabel}
                  </span>
                </div>
                <p className="text-[30px] leading-none font-bold text-white">{item.value}</p>
                <p className="text-[11px] text-white/65 mt-2">{item.subLabel}</p>
              </div>
            </Link>
          );
        })}
      </div>

      <section className="bg-white p-8 rounded-3xl shadow-sm border border-gray-100">
        <div className="flex items-center justify-between mb-8">
          <div className="flex items-center gap-3">
            <h3 className="text-xl font-bold text-brand-primary tracking-tight">ATS Pipeline Overview</h3>
            <span className="rounded-full border border-brand-primary/15 bg-brand-primary/5 px-3 py-1 text-[11px] font-semibold text-brand-primary">
              {atsPipelineValue} processed
            </span>
          </div>
          <div className="flex items-center gap-2">
            <select
              value={selectedPeriodValue}
              onChange={(e) => setAtsPeriodValue(e.target.value)}
              className="h-8 rounded-md border border-gray-200 px-2 text-[11px] text-gray-700 bg-white"
            >
              {(atsPeriodMode === 'monthly' ? monthOptions : quarterOptions).map((m) => (
                <option key={m} value={m}>
                  {atsPeriodMode === 'monthly' ? formatMonthKeyLabel(m) : m.replace('-Q', ' Q')}
                </option>
              ))}
            </select>
             <div className="inline-flex rounded-md border border-gray-200 bg-white p-0.5">
              <button
                type="button"
                onClick={() => {
                  setAtsPeriodMode('monthly');
                  setAtsPeriodValue(monthOptions[0] || getMonthKey(new Date()));
                }}
                className={`px-3 py-1 text-[11px] font-semibold rounded-md transition-colors ${atsPeriodMode === 'monthly' ? 'bg-brand-primary text-white' : 'text-gray-600 hover:text-brand-primary'}`}
              >
                Monthly
              </button>
              <button
                type="button"
                onClick={() => {
                  setAtsPeriodMode('quarterly');
                  setAtsPeriodValue(quarterOptions[0] || getQuarterKey(new Date()));
                }}
                className={`px-3 py-1 text-[11px] font-semibold rounded-md transition-colors ${atsPeriodMode === 'quarterly' ? 'bg-brand-primary text-white' : 'text-gray-600 hover:text-brand-primary'}`}
              >
                Quarterly
              </button>
            </div>
          </div>
        </div>

        {isLoading ? (
          <div className="h-16 flex items-center justify-center">
            <LoadingSpinner size="sm" />
          </div>
        ) : (
          <div className="flex flex-col md:flex-row gap-2 h-16 items-end ">
            {STAGES.map((stage) => {
              const count = stageCounts[stage] || 0;
              const maxH = 48;
              const barH = count === 0 ? 4 : Math.max(8, Math.round((count / stageMax) * maxH));
              const barClass =
                stage === 'applied' ? 'bg-brand-primary rounded-l-md border border-r-0' :
                stage === 'screening' ? 'bg-brand-primary/90' :
                stage === 'interview' ? 'bg-brand-accent' :
                stage === 'offer' ? 'bg-brand-highlight' :
                stage === 'hired' ? 'bg-success-text' :
                'bg-gray-300 rounded-r-md';

              return (
                <div key={stage} className="flex-1 flex flex-col items-center">
                  <div className={`w-full relative group ${barClass}`} style={{ height: `${barH}px` }}>
                    <span className="absolute -top-6 left-1/2 -translate-x-1/2 text-[10px] font-bold text-brand-primary opacity-100 md:opacity-0 md:group-hover:opacity-100 transition-opacity">
                      {count}
                    </span>
                  </div>
                  <span className="text-[10px] mt-2 font-bold uppercase tracking-tighter text-gray-500">
                    {stage}
                  </span>
                </div>
              );
            })}
          </div>
        )}
      </section>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
        <Card elevation="sm" className="rounded-xl xl:col-span-4">
          <div className="flex items-center gap-2 mb-3">
            <svg width="13" height="13" viewBox="0 0 16 16" fill="none" stroke="#185FA5" strokeWidth="2">
              <path d="M8 1v6l4 2" strokeLinecap="round" />
              <circle cx="8" cy="8" r="7" />
            </svg>
            <p className="text-[11px] font-bold uppercase tracking-wider text-brand-primary">Pending Actions</p>
          </div>
          {isLoading ? (
            <div className="h-32 flex items-center justify-center"><LoadingSpinner size="sm" /></div>
          ) : (
            <PendingActionsCard data={pendingActionsData} isLoading={isLoading} />
          )}
        </Card>

        <Card elevation="sm" className="rounded-xl xl:col-span-8">
          <div className="flex items-center justify-between mb-3">
            <p className="text-[11px] font-bold uppercase tracking-wider text-brand-primary">Recent Applications</p>
            <Link to="/admin/ats" className="text-[10px] text-brand-accent hover:underline">View ATS Dashboard</Link>
          </div>
          {isLoading ? (
            <div className="h-32 flex items-center justify-center"><LoadingSpinner size="sm" /></div>
          ) : recentApps.length === 0 ? (
            <p className="text-xs text-gray-400 py-6 text-center">No recent applications.</p>
          ) : (
            <>
              <div className="grid grid-cols-[1.2fr_1fr_80px_90px] gap-2 mb-2 px-1">
                <span className="text-[9px] uppercase tracking-wider text-gray-500">Candidate</span>
                <span className="text-[9px] uppercase tracking-wider text-gray-500">Role</span>
                <span className="text-[9px] uppercase tracking-wider text-gray-500">Date</span>
                <span className="text-[9px] uppercase tracking-wider text-gray-500">Status</span>
              </div>
              <div className="space-y-0.5">
                {recentApps.map((app) => (
                  <div key={app._id} className="grid grid-cols-[1.2fr_1fr_80px_90px] gap-2 items-center py-2 border-b border-gray-100 last:border-b-0">
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="w-7 h-7 rounded-full bg-brand-accent text-white text-[9px] font-semibold inline-flex items-center justify-center flex-shrink-0">
                        {initialsFrom(app.email || app.fullName)}
                      </span>
                      <span className="text-[12px] text-brand-primary font-medium truncate">{app.email || app.fullName || 'Candidate'}</span>
                    </div>
                    <span className="text-[11px] text-gray-500 truncate">{app.appliedRole || app.jobTitle || app.positionTitle || app.user?.positionTitle || '-'}</span>
                    <span className="text-[10px] text-gray-500">{app.createdAt ? new Date(app.createdAt).toLocaleDateString() : '-'}</span>
                    <span><StatusBadge status={app.stage || 'pending'} size="sm" /></span>
                  </div>
                ))}
              </div>
            </>
          )}
        </Card>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 ">
        <div className="rounded-3xl xl:col-span-6 p-8 bg-brand-primary text-white shadow-sm">
          <h3 className="text-lg font-bold text-white tracking-tight mb-4">Onboarding Health</h3>
          {isLoading ? (
            <div className="h-24 flex items-center justify-center"><LoadingSpinner size="sm" /></div>
          ) : (
            <div className="space-y-4">
              {onboardingPhaseRows.map((phase) => {
                const visiblePct = phase.pct > 0 ? Math.max(phase.pct, 6) : 0;
                return (
                  <div key={phase.key} className="rounded-xl border border-white/15 bg-white/10 px-4 py-3">
                    <div className="flex items-center justify-between mb-2">
                      <span className="text-[10px] uppercase tracking-wider text-white/70 font-semibold">{phase.label}</span>
                      <span className="flex items-center gap-2">
                        <span className="text-[11px] font-semibold text-white">{phase.pct}%</span>
                        <span className="text-[10px] rounded-full bg-white/15 px-2 py-0.5 text-white/85">{phase.count} employees</span>
                      </span>
                    </div>
                    <div className="h-2.5 rounded-full overflow-hidden bg-white/20">
                      <div className={`h-full rounded-full ${phase.color}`} style={{ width: `${visiblePct}%` }} />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        <Card elevation="sm" className="rounded-3xl xl:col-span-6 p-8">
          <div className="mb-6 flex flex-col gap-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h3 className="text-lg font-bold text-brand-primary tracking-tight">Performance Summary</h3>
              <div className="inline-flex rounded-full bg-gray-100 p-1">
                {[
                  { key: 'all', label: 'All' },
                  { key: 'new', label: 'New Hires' },
                  { key: 'old', label: 'Old Employees' },
                ].map((option) => {
                  const isActive = performanceGroup === option.key;
                  return (
                    <button
                      key={option.key}
                      type="button"
                      onClick={() => setPerformanceGroup(option.key)}
                      className={`rounded-full px-3 py-1 text-[11px] font-semibold transition-colors ${isActive ? 'bg-brand-primary text-white shadow-sm' : 'text-gray-600 hover:text-brand-primary'}`}
                      aria-pressed={isActive}
                    >
                      {option.label}
                    </button>
                  );
                })}
              </div>
            </div>
            <p className="text-[10px] font-semibold uppercase tracking-wider text-gray-500">{performanceSummaryPeriodLabel}</p>
          </div>
          {isLoading ? (
            <div className="h-32 flex items-center justify-center"><LoadingSpinner size="sm" /></div>
          ) : (
            <div className="flex flex-col md:flex-row md:items-center md:justify-around gap-6">
              <div className="relative h-40 w-40 mx-auto md:mx-0">
                <svg className="h-full w-full" viewBox="0 0 36 36">
                  <path
                    className="text-gray-200"
                    d="M18 2.0845 a 15.9155 15.9155 0 0 1 0 31.831 a 15.9155 15.9155 0 0 1 0 -31.831"
                    fill="none"
                    stroke="currentColor"
                    strokeDasharray="100, 100"
                    strokeWidth="4"
                  />
                  {hasPEData ? (
                    <>
                      <path
                        className="text-brand-primary"
                        d="M18 2.0845 a 15.9155 15.9155 0 0 1 0 31.831 a 15.9155 15.9155 0 0 1 0 -31.831"
                        fill="none"
                        stroke="currentColor"
                        strokeDasharray={`${passPct}, 100`}
                        strokeLinecap="round"
                        strokeWidth="4"
                      />
                      <path
                        className="text-warning-text"
                        d="M18 2.0845 a 15.9155 15.9155 0 0 1 0 31.831 a 15.9155 15.9155 0 0 1 0 -31.831"
                        fill="none"
                        stroke="currentColor"
                        strokeDasharray={`${pendingPct}, 100`}
                        strokeDashoffset={`${-passPct}`}
                        strokeLinecap="round"
                        strokeWidth="4"
                      />
                      <path
                        className="text-danger-text"
                        d="M18 2.0845 a 15.9155 15.9155 0 0 1 0 31.831 a 15.9155 15.9155 0 0 1 0 -31.831"
                        fill="none"
                        stroke="currentColor"
                        strokeDasharray={`${failPct}, 100`}
                        strokeDashoffset={`${-(passPct + pendingPct)}`}
                        strokeLinecap="round"
                        strokeWidth="4"
                      />
                    </>
                  ) : null}
                </svg>
                <div className="absolute inset-0 flex flex-col items-center justify-center">
                  <span className="text-2xl font-black text-brand-primary">{hasPEData ? `${compliancePct}%` : '—'}</span>
                  <span className="text-[9px] uppercase tracking-tighter text-gray-700 font-bold">Compliant</span>
                </div>
              </div>

              <div className="space-y-4">
                <div className="flex items-center gap-3">
                  <div className="h-3 w-3 rounded-full  bg-brand-primary" />
                  <div>
                    <p className="text-[10px] font-bold text-gray-500 uppercase">Pass</p>
                    <p className="text-sm font-bold text-brand-primary">{passCount} Employees</p>
                  </div>
                </div>
                <div className="flex items-center gap-3">
                  <div className="h-3 w-3 rounded-full bg-warning-text" />
                  <div>
                    <p className="text-[10px] font-bold text-gray-500 uppercase">Pending</p>
                    <p className="text-sm font-bold text-brand-primary">{pendingCount} Employees</p>
                  </div>
                </div>
                <div className="flex items-center gap-3">
                  <div className="h-3 w-3 rounded-full bg-danger-text" />
                  <div>
                    <p className="text-[10px] font-bold text-gray-500 uppercase">Fail / PIP</p>
                    <p className="text-sm font-bold text-brand-primary">{failCount} Employees</p>
                  </div>
                </div>
              </div>
            </div>
          )}
        </Card>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
        <Card elevation="sm" className="rounded-xl xl:col-span-4">
          <p className="text-[11px] font-bold uppercase tracking-wider text-brand-primary mb-1">Training Compliance</p>          {isLoading ? (
            <div className="h-24 flex items-center justify-center"><LoadingSpinner size="sm" /></div>
          ) : normalTraining.length === 0 ? (
            <p className="text-xs text-gray-400 py-4">No training records available.</p>
          ) : (
            <div className={`space-y-2 ${trainingScrollClass}`}>
              {trainingRows.length === 0 ? (
                <p className="text-xs text-gray-400 py-3">No training records available.</p>
              ) : trainingRows.map((row) => {
                const isExpired = row.urgency === 'expired';
                const is7d = row.urgency === '7d';
                const is14d = row.urgency === '14d';
                const iconBg = isExpired ? 'bg-danger-bg' : is7d ? 'bg-warning-bg' : 'bg-info-bg';
                const icon = isExpired ? '🔴' : is7d ? '🟡' : '🔵';
                const badge = isExpired ? 'urgent' : is7d ? 'high' : is14d ? 'warning' : 'normal';
                return (
                  <div key={row.id} className="flex items-center gap-3 py-2 border-b border-gray-100 last:border-b-0">
                    <span className={`w-7 h-7 rounded-md ${iconBg} inline-flex items-center justify-center`}>{icon}</span>
                    <span className="flex-1 min-w-0">
                      <p className="text-[12px] font-semibold text-brand-primary truncate">{row.course}</p>
                      <p className="text-[10px] text-gray-500 truncate">{row.employeeName}</p>
                    </span>
                    <span className="text-right flex-shrink-0">
                      <p className="text-[9px] uppercase tracking-wide text-gray-400">Expires</p>
                      <p className="text-[10px] font-medium text-gray-600">{formatDateValue(row.expiresAt)}</p>
                    </span>
                    <StatusBadge status={badge} size="sm" />
                  </div>
                );
              })}
            </div>
          )}
        </Card>

        <Card elevation="sm" className="rounded-xl xl:col-span-4">
          <p className="text-[11px] font-bold uppercase tracking-wider text-brand-primary mb-1">Regularization count</p>
          {isLoading ? (
            <div className="h-24 flex items-center justify-center"><LoadingSpinner size="sm" /></div>
          ) : regularizationRows.length === 0 ? (
            <p className="text-xs text-gray-400 py-4">No upcoming regularization cases.</p>
          ) : (
            <div className="space-y-1.5">
              {regularizationRows.map((row) => {
                const dayTone = row.days <= 7 ? 'text-danger-text' : row.days <= 14 ? 'text-warning-text' : 'text-success-text';
                return (
                  <div key={row.id} className="flex items-center gap-2 py-1.5 border-b border-gray-100 last:border-b-0">
                    <span className="w-7 h-7 rounded-full bg-indigo-100 text-indigo-700 text-[9px] font-bold inline-flex items-center justify-center">
                      {initialsFrom(row.name)}
                    </span>
                    <span className="flex-1 min-w-0">
                      <p className="text-[12px] font-medium text-brand-primary truncate">{row.name}</p>
                      <p className="text-[10px] text-gray-500 truncate">{row.dept}</p>
                    </span>
                    <span className="text-right">
                      <p className={`text-[12px] font-semibold ${dayTone}`}>{row.days} Days</p>
                      <p className="text-[9px] uppercase tracking-wide text-gray-400">Remaining</p>
                    </span>
                  </div>
                );
              })}
            </div>
          )}
        </Card>

        <Card elevation="sm" className="rounded-3xl xl:col-span-4 bg-gray-50">
          <p className="text-[11px] font-bold uppercase tracking-wider text-brand-primary mb-6">Workforce Snapshot</p>
          {isLoading ? (
            <div className="h-24 flex items-center justify-center"><LoadingSpinner size="sm" /></div>
          ) : (
            <div className="grid grid-cols-2 gap-4">
              <div className="bg-gray-100 p-5 rounded-2xl">
                <p className="text-[10px] font-bold text-slate-500 uppercase tracking-widest mb-1">Headcount</p>
                <p className="text-2xl font-black text-brand-primary">{Number(statsSafe.employees?.total || 0).toLocaleString()}</p>
              </div>
              <div className="bg-gray-100 p-5 rounded-2xl">
                <p className="text-[10px] font-bold text-slate-500 uppercase tracking-widest mb-1">Departments</p>
                <p className="text-2xl font-black text-brand-primary">{Number(statsSafe.employees?.departments || statsSafe.byDepartment?.length || 0).toLocaleString()}</p>
              </div>
              <div className="bg-gray-100 p-5 rounded-2xl">
                <p className="text-[10px] font-bold text-slate-500 uppercase tracking-widest mb-1">On Leave</p>
                <p className="text-2xl font-black text-brand-accent">{Number(statsSafe.employees?.onLeave || 0).toLocaleString()}</p>
              </div>
              <div className="bg-gray-100 p-5 rounded-2xl">
                <p className="text-[10px] font-bold text-slate-500 uppercase tracking-widest mb-1">New Hires</p>
                <p className="text-2xl font-black text-green-600">{Number(statsSafe.employees?.newHiresLast6Months || 0).toLocaleString()}</p>
                <p className="text-[10px] text-slate-500 mt-1">Last 6 months</p>
              </div>
            </div>
          )}
        </Card>
      </div>
    </div>
  );
}

