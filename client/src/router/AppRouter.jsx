import React, { lazy, Suspense, useLayoutEffect } from 'react';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { useAuthStore } from '../store/authStore';
import PrivacyGate from '../pages/admin/PrivacyGate';

// Layouts
import AdminLayout from '../components/layout/AdminLayout';
import PublicLayout from '../components/layout/PublicLayout';
import EmployeeLayout from '../components/layout/EmployeeLayout';

// Loading component
const LoadingFallback = () => (
  <div className="flex items-center justify-center min-h-screen">
    <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-blue-600"></div>
  </div>
);

// Pages - Public (lazy loaded)
const Login = lazy(() => import('../pages/auth/Login'));
const Signup = lazy(() => import('../pages/auth/Signup'));
const ResetPassword = lazy(() => import('../pages/auth/ResetPassword'));
const JobBoard = lazy(() => import('../pages/public/JobBoard'));
const MeetingCalendar = lazy(() => import('../pages/public/MeetingCalendar'));
const Home = lazy(() => import('../pages/public/Home'));
const Careers = lazy(() => import('../pages/public/Careers'));
const AboutUs = lazy(() => import('../pages/public/AboutUs'));
const ContactUs = lazy(() => import('../pages/public/ContactUs'));

// Pages - Admin (lazy loaded)
const Dashboard = lazy(() => import('../pages/admin/AdminDashboard'));
const Jobs = lazy(() => import('../pages/admin/AdminJobs'));
const Applicants = lazy(() => import('../pages/admin/AdminApplicants'));
const ATS = lazy(() => import('../pages/admin/AdminATS'));
const Employees = lazy(() => import('../pages/admin/AdminEmployees'));
const Interviews = lazy(() => import('../pages/admin/AdminInterviews'));
const Training = lazy(() => import('../pages/admin/AdminTraining'));
const Reports = lazy(() => import('../pages/admin/AdminReports'));
const Announcements = lazy(() => import('../pages/admin/AdminAnnouncements'));
const AdminList = lazy(() => import('../pages/admin/AdminList'));
const ActivityLogs = lazy(() => import('../pages/admin/AdminActivityLogs'));
const AdminRequests = lazy(() => import('../pages/admin/AdminRequests'));
const AdminPreEmployment = lazy(() => import('../pages/admin/AdminPreEmployment'));
const AdminPerformance = lazy(() => import('../pages/admin/AdminPerformance'));
const AdminOffboarding = lazy(() => import('../pages/admin/AdminOffboarding'));
const AdminInquiries = lazy(() => import('../pages/admin/AdminInquiries'));
const AdminSettings = lazy(() => import('../pages/admin/AdminSettings'));
const AdminOnboarding = lazy(() => import('../pages/admin/AdminOnboarding'));
const AdminOnboardingSurveys = lazy(() => import('../pages/admin/AdminOnboardingSurveys'));
const AdminPIPs = lazy(() => import('../pages/admin/AdminPIPs'));
const AdminRegularization = lazy(() => import('../pages/admin/AdminRegularization'));
const AdminCompliance = lazy(() => import('../pages/admin/AdminCompliance'));
const AdminResources = lazy(() => import('../pages/admin/AdminResources'));
const AdminPrivacyPolicy = lazy(() => import('../pages/admin/AdminPrivacyPolicy'));
const AdminBulkImport = lazy(() => import('../pages/admin/AdminBulkImport'));
const AdminEvaluatorAssignments = lazy(() => import('../pages/admin/AdminEvaluatorAssignments'));
const NotificationsCenter = lazy(() => import('../pages/common/NotificationsCenter'));

// Pages - Employee (lazy loaded)
const EmployeeDashboard = lazy(() => import('../pages/employee/EmployeeDashboard'));
const EmployeeProfile = lazy(() => import('../pages/employee/EmployeeProfile'));
const EmployeeDocuments = lazy(() => import('../pages/employee/EmployeeDocuments'));
const EmployeeAnnouncements = lazy(() => import('../pages/employee/EmployeeAnnouncements'));
const EmployeeContactHR = lazy(() => import('../pages/employee/EmployeeContactHR'));
const EmployeeTraining = lazy(() => import('../pages/employee/EmployeeTraining'));
const EmployeeSettings = lazy(() => import('../pages/employee/EmployeeSettings'));
const EmployeeOnboarding = lazy(() => import('../pages/employee/EmployeeOnboarding'));
const EmployeeResources = lazy(() => import('../pages/employee/EmployeeResources'));
const EmployeePerformance = lazy(() => import('../pages/employee/EmployeePerformance'));
const EmployeeOnboardingSurveys = lazy(() => import('../pages/employee/EmployeeOnboardingSurveys'));
const EmployeeCompliance = lazy(() => import('../pages/employee/EmployeeCompliance'));
const EmployeePrivacyPolicy = lazy(() => import('../pages/employee/EmployeePrivacyPolicy'));

// Pages - Applicant & Auth (lazy loaded)
const ApplicantLayout = lazy(() => import('../pages/applicant/ApplicantLayout'));
const ApplicantDashboard = lazy(() => import('../pages/applicant/ApplicantDashboard'));
const MyApplications = lazy(() => import('../pages/applicant/MyApplications'));
const SavedJobs = lazy(() => import('../pages/applicant/ApplicantSavedJobs'));
const ApplicantInterviews = lazy(() => import('../pages/applicant/ApplicantInterviews'));
const ApplicantPreEmployment = lazy(() => import('../pages/applicant/ApplicantPreEmployment'));
const ApplicantPrivacyPolicy = lazy(() => import('../pages/applicant/ApplicantPrivacyPolicy'));
const PendingApproval = lazy(() => import('../pages/auth/PendingApproval'));

// Protect routes by auth + role.
const PrivateRoute = ({ children, roles }) => {
  const { user, authReady, isRefreshing, lastRefresh, refreshUser, refreshFailureCount } = useAuthStore();

  // Synchronously check if refresh is needed - more aggressive for direct links
  const needsRefresh = authReady && user && (
    !user.role ||
    !lastRefresh ||
    Date.now() - lastRefresh > 5 * 60 * 1000
  );

  // Trigger refresh in useLayoutEffect (fires before paint, synchronously after render)
  useLayoutEffect(() => {
    if (needsRefresh && !isRefreshing && refreshFailureCount < 3) {
      refreshUser().catch(() => {});
    }
  }, [needsRefresh, isRefreshing, refreshUser, refreshFailureCount]);

  // All hooks called unconditionally before any returns
  if (!authReady) return <LoadingFallback />;
  if (refreshFailureCount >= 3) return <Navigate to="/login" replace />;
  if (needsRefresh) return <LoadingFallback />;
  if (!user) return <Navigate to="/login" replace />;

  // If user exists but has no role, force refresh before redirecting to pending
  if (!user.role) {
    if (!isRefreshing && refreshFailureCount < 3) {
      refreshUser().catch(() => {});
      return <LoadingFallback />;
    }
    return <Navigate to="/pending" replace />;
  }

  // If employee is not verified (pending approval), redirect to pending page
  if (user.role === 'employee' && user.isVerified === false) {
    return <Navigate to="/pending" replace />;
  }
  
  if (user.role === 'applicant' &&
      !roles?.includes('applicant'))
    return <Navigate
      to="/applicant/dashboard" replace />;

  if (user.role === 'employee' &&
      roles?.includes('applicant') &&
      !roles?.includes('employee'))
    return <Navigate
      to="/employee/dashboard" replace />;

  if (['admin', 'super-admin', 'hr'].includes(user.role)
      && roles?.length === 1
      && roles[0] === 'employee'
      && sessionStorage.getItem('sessionMode') !== 'employee')
    return <Navigate to="/pending" replace />;

  if (roles && !roles.includes(user.role)
      && !(['admin', 'super-admin', 'hr'].includes(user.role)
          && roles?.length === 1
          && roles[0] === 'employee'
          && sessionStorage.getItem('sessionMode') === 'employee'))
    return <Navigate to="/pending" replace />;

  // Deactivated admin/hr trying to access admin routes
  if (
    ['admin', 'hr'].includes(user.role) &&
    user.isActive === false &&
    roles?.includes('admin')
  ) {
    return user.isFormerEmployee
      ? <Navigate to="/employee/dashboard" replace />
      : <Navigate to="/login" replace />;
  }

  return children;
};

// Redirect logged-in users away from public routes
const PublicOnlyRoute = ({ children }) => {
  const { user } = useAuthStore();

  if (!user) return children;

  if (user.role === 'applicant')
    return <Navigate 
      to="/applicant/browse-jobs" replace />;
  if (user.role === 'employee')
    return <Navigate 
      to="/employee/dashboard" replace />;
  if (['admin','super-admin','hr']
      .includes(user.role))
    return <Navigate 
      to="/admin/dashboard" replace />;
  if (!user.role)
    return <Navigate to="/pending" replace />;

  return children;
};

export default function AppRouter() {
  const { syncTokenFromStorage } = useAuthStore();

  // Only clear sessionMode from email links with reset tokens, not on normal refreshes
  React.useEffect(() => {
    const hasResetToken = window.location.search.includes('token=');
    if (hasResetToken) {
      sessionStorage.removeItem('sessionMode');
    }
    syncTokenFromStorage();
  }, [syncTokenFromStorage]);

  return (
    <BrowserRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
      <Routes>
        {/* Public Routes */}
        <Route element={<PublicOnlyRoute><PublicLayout /></PublicOnlyRoute>}>
          <Route path="/" element={<Suspense fallback={<LoadingFallback />}><Home /></Suspense>} />
          <Route path="/jobs" element={<Suspense fallback={<LoadingFallback />}><JobBoard /></Suspense>} />
          <Route path="/careers" element={<Suspense fallback={<LoadingFallback />}><Careers /></Suspense>} />
          <Route path="/about-us" element={<Suspense fallback={<LoadingFallback />}><AboutUs /></Suspense>} />
          <Route path="/contact-us" element={<Suspense fallback={<LoadingFallback />}><ContactUs /></Suspense>} />
          <Route path="/meeting-calendar" element={<Suspense fallback={<LoadingFallback />}><MeetingCalendar /></Suspense>} />
        </Route>

        {/* Auth Routes */}
        <Route path="/login" element={<Suspense fallback={<LoadingFallback />}><Login /></Suspense>} />
        <Route path="/signup" element={<Suspense fallback={<LoadingFallback />}><Signup /></Suspense>} />
        <Route path="/reset-password" element={<Suspense fallback={<LoadingFallback />}><ResetPassword /></Suspense>} />
        <Route path="/pending" element={<Suspense fallback={<LoadingFallback />}><PendingApproval /></Suspense>} />

        {/* Applicant Routes */}
        <Route
          path="/applicant"
          element={
            <PrivateRoute roles={['applicant']}>
              <PrivacyGate>
                <Suspense fallback={<LoadingFallback />}><ApplicantLayout /></Suspense>
              </PrivacyGate>
            </PrivateRoute>
          }
        >
          <Route index element={<Navigate to="dashboard" replace />} />
          <Route path="dashboard" element={<Suspense fallback={<LoadingFallback />}><ApplicantDashboard /></Suspense>} />
          <Route path="applications" element={<Suspense fallback={<LoadingFallback />}><MyApplications /></Suspense>} />
          <Route path="saved-jobs" element={<Suspense fallback={<LoadingFallback />}><SavedJobs /></Suspense>} />
          <Route path="interview" element={<Suspense fallback={<LoadingFallback />}><ApplicantInterviews /></Suspense>} />
          <Route path="pre-employment" element={<Suspense fallback={<LoadingFallback />}><ApplicantPreEmployment /></Suspense>} />
          <Route path="privacy-policy" element={<Suspense fallback={<LoadingFallback />}><ApplicantPrivacyPolicy /></Suspense>} />
          <Route path="browse-jobs" element={<Suspense fallback={<LoadingFallback />}><JobBoard /></Suspense>} />
        </Route>

        {/* Admin Routes - Nested with Layout */}
        <Route
          path="/admin"
          element={
            <PrivateRoute roles={['admin', 'super-admin', 'hr']}>
              <PrivacyGate>
                <AdminLayout />
              </PrivacyGate>
            </PrivateRoute>
          }
        >
          <Route index element={<Navigate to="dashboard" replace />} />
          <Route path="dashboard" element={<Suspense fallback={<LoadingFallback />}><Dashboard /></Suspense>} />
          <Route path="jobs" element={<Suspense fallback={<LoadingFallback />}><Jobs /></Suspense>} />
          <Route path="applicants" element={<Suspense fallback={<LoadingFallback />}><Applicants /></Suspense>} />
          <Route path="ats" element={<Suspense fallback={<LoadingFallback />}><ATS /></Suspense>} />
          <Route path="employees" element={<Suspense fallback={<LoadingFallback />}><Employees /></Suspense>} />
          <Route path="bulk-import" element={<Suspense fallback={<LoadingFallback />}><AdminBulkImport /></Suspense>} />
          <Route path="interviews" element={<Suspense fallback={<LoadingFallback />}><Interviews /></Suspense>} />
          <Route path="training" element={<Suspense fallback={<LoadingFallback />}><Training /></Suspense>} />
          <Route path="performance" element={<Suspense fallback={<LoadingFallback />}><AdminPerformance /></Suspense>} />
          <Route path="evaluator-assignments" element={<Suspense fallback={<LoadingFallback />}><AdminEvaluatorAssignments /></Suspense>} />
          <Route path="offboarding" element={<Suspense fallback={<LoadingFallback />}><AdminOffboarding /></Suspense>} />
          <Route path="onboarding" element={<Suspense fallback={<LoadingFallback />}><AdminOnboarding /></Suspense>} />
          <Route path="pips" element={<Suspense fallback={<LoadingFallback />}><AdminPIPs /></Suspense>} />
          <Route path="regularization" element={<Suspense fallback={<LoadingFallback />}><AdminRegularization /></Suspense>} />
          <Route path="compliance" element={<Suspense fallback={<LoadingFallback />}><AdminCompliance /></Suspense>} />
          <Route path="resources" element={<Suspense fallback={<LoadingFallback />}><AdminResources /></Suspense>} />
          <Route path="privacy-policy" element={<Suspense fallback={<LoadingFallback />}><AdminPrivacyPolicy /></Suspense>} />
          <Route path="reports" element={<Suspense fallback={<LoadingFallback />}><Reports /></Suspense>} />
          <Route path="announcements" element={<Suspense fallback={<LoadingFallback />}><Announcements /></Suspense>} />
          <Route path="admins" element={<Suspense fallback={<LoadingFallback />}><AdminList /></Suspense>} />
          <Route path="requests" element={<Suspense fallback={<LoadingFallback />}><AdminRequests /></Suspense>} />
          <Route path="inquiries" element={<Suspense fallback={<LoadingFallback />}><AdminInquiries /></Suspense>} />
          <Route path="pre-employment" element={<Suspense fallback={<LoadingFallback />}><AdminPreEmployment /></Suspense>} />
          <Route path="logs" element={<Suspense fallback={<LoadingFallback />}><ActivityLogs /></Suspense>} />
          <Route path="onboarding-surveys" element={<Suspense fallback={<LoadingFallback />}><AdminOnboardingSurveys /></Suspense>} />
          <Route path="notifications" element={<Suspense fallback={<LoadingFallback />}><NotificationsCenter /></Suspense>} />
          <Route path="settings" element={<Suspense fallback={<LoadingFallback />}><AdminSettings /></Suspense>} />
        </Route>

        {/* Employee Routes */}
        <Route
          path="/employee"
          element={
            <PrivateRoute roles={['employee']}>
              <PrivacyGate>
                <EmployeeLayout />
              </PrivacyGate>
            </PrivateRoute>
          }
        >
          <Route index element={<Navigate to="dashboard" replace />} />
          <Route path="dashboard" element={<Suspense fallback={<LoadingFallback />}><EmployeeDashboard /></Suspense>} />
          <Route path="profile" element={<Suspense fallback={<LoadingFallback />}><EmployeeProfile /></Suspense>} />
          <Route path="announcements" element={<Suspense fallback={<LoadingFallback />}><EmployeeAnnouncements /></Suspense>} />
          <Route path="contact-hr" element={<Suspense fallback={<LoadingFallback />}><EmployeeContactHR /></Suspense>} />
          <Route path="documents" element={<Suspense fallback={<LoadingFallback />}><EmployeeDocuments /></Suspense>} />
          <Route path="training" element={<Suspense fallback={<LoadingFallback />}><EmployeeTraining /></Suspense>} />
          <Route path="performance" element={<Suspense fallback={<LoadingFallback />}><EmployeePerformance /></Suspense>} />
          <Route path="notifications" element={<Suspense fallback={<LoadingFallback />}><NotificationsCenter /></Suspense>} />
          <Route path="settings" element={<Suspense fallback={<LoadingFallback />}><EmployeeSettings /></Suspense>} />
          <Route path="onboarding" element={<Suspense fallback={<LoadingFallback />}><EmployeeOnboarding /></Suspense>} />
          <Route path="onboarding-surveys" element={<Suspense fallback={<LoadingFallback />}><EmployeeOnboardingSurveys /></Suspense>} />
          <Route path="compliance" element={<Suspense fallback={<LoadingFallback />}><EmployeeCompliance /></Suspense>} />
          <Route path="resources" element={<Suspense fallback={<LoadingFallback />}><EmployeeResources /></Suspense>} />
          <Route path="privacy-policy" element={<Suspense fallback={<LoadingFallback />}><EmployeePrivacyPolicy /></Suspense>} />

        </Route>

        {/* Catch all - must be last */}
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </BrowserRouter>
  );
}
