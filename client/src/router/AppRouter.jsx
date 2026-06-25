import React from 'react';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { useAuthStore } from '../store/authStore';
import PrivacyGate from '../pages/admin/PrivacyGate';

// Layouts
import AdminLayout from '../components/layout/AdminLayout';
import PublicLayout from '../components/layout/PublicLayout';
import EmployeeLayout from '../components/layout/EmployeeLayout';

// Pages - Public
import Login from '../pages/auth/Login';
import Signup from '../pages/auth/Signup';
import ResetPassword from '../pages/auth/ResetPassword';
import JobBoard from '../pages/public/JobBoard';

import MeetingCalendar from '../pages/public/MeetingCalendar';
import Home from '../pages/public/Home';
import Careers from '../pages/public/Careers';
import AboutUs from '../pages/public/AboutUs';
import ContactUs from '../pages/public/ContactUs';

// Pages - Admin
import Dashboard from '../pages/admin/AdminDashboard';
import Jobs from '../pages/admin/AdminJobs';
import Applicants from '../pages/admin/AdminApplicants';
import ATS from '../pages/admin/AdminATS';
import Employees from '../pages/admin/AdminEmployees';
import Interviews from '../pages/admin/AdminInterviews';
import Training from '../pages/admin/AdminTraining';
import Reports from '../pages/admin/AdminReports';
import Announcements from '../pages/admin/AdminAnnouncements';
import AdminList from '../pages/admin/AdminList';
import ActivityLogs from '../pages/admin/AdminActivityLogs';
import AdminRequests from '../pages/admin/AdminRequests';
import AdminPreEmployment from '../pages/admin/AdminPreEmployment';
import AdminPerformance from '../pages/admin/AdminPerformance';
import AdminOffboarding from '../pages/admin/AdminOffboarding';
import AdminInquiries from '../pages/admin/AdminInquiries';
import AdminSettings from '../pages/admin/AdminSettings';
import AdminOnboarding from '../pages/admin/AdminOnboarding';
import AdminOnboardingSurveys from '../pages/admin/AdminOnboardingSurveys';
import AdminPIPs from '../pages/admin/AdminPIPs';
import AdminRegularization from '../pages/admin/AdminRegularization';
import AdminCompliance from '../pages/admin/AdminCompliance';
import AdminResources from '../pages/admin/AdminResources';
import AdminPrivacyPolicy from '../pages/admin/AdminPrivacyPolicy';
import AdminBulkImport from '../pages/admin/AdminBulkImport';
import AdminEvaluatorAssignments from '../pages/admin/AdminEvaluatorAssignments';
import NotificationsCenter from '../pages/common/NotificationsCenter';

// Pages - Employee
import EmployeeDashboard from '../pages/employee/EmployeeDashboard';
import EmployeeProfile from '../pages/employee/EmployeeProfile';
import EmployeeDocuments from '../pages/employee/EmployeeDocuments';
import EmployeeAnnouncements from '../pages/employee/EmployeeAnnouncements';
import EmployeeContactHR from '../pages/employee/EmployeeContactHR';
import EmployeeTraining from '../pages/employee/EmployeeTraining';
import EmployeeSettings from '../pages/employee/EmployeeSettings';
import EmployeeOnboarding from '../pages/employee/EmployeeOnboarding';
import EmployeeResources from '../pages/employee/EmployeeResources';

// Pages - Applicant & Auth
import ApplicantLayout from '../pages/applicant/ApplicantLayout';
import ApplicantDashboard from '../pages/applicant/ApplicantDashboard';
import MyApplications from '../pages/applicant/MyApplications';
import SavedJobs from '../pages/applicant/ApplicantSavedJobs';
import ApplicantInterviews from '../pages/applicant/ApplicantInterviews';
import ApplicantPreEmployment from '../pages/applicant/ApplicantPreEmployment';
import ApplicantPrivacyPolicy from '../pages/applicant/ApplicantPrivacyPolicy';
import PendingApproval from '../pages/auth/PendingApproval';
import EmployeePerformance from '../pages/employee/EmployeePerformance';
import EmployeeOnboardingSurveys from '../pages/employee/EmployeeOnboardingSurveys';
import EmployeeCompliance from '../pages/employee/EmployeeCompliance';
import EmployeePrivacyPolicy from '../pages/employee/EmployeePrivacyPolicy';

// Protect routes by auth + role.
const PrivateRoute = ({ children, roles }) => {
  const { user, authReady } = useAuthStore();

  if (!authReady) return null;

  if (!user)
    return <Navigate to="/login" replace />;

  if (!user.role)
    return <Navigate to="/pending" replace />;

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
  return (
    <BrowserRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
      <Routes>
        {/* Public Routes */}
        <Route element={<PublicOnlyRoute><PublicLayout /></PublicOnlyRoute>}>
          <Route path="/" element={<Home />} />
          <Route path="/jobs" element={<JobBoard />} />
          <Route path="/careers" element={<Careers />} />
          <Route path="/about-us" element={<AboutUs />} />
          <Route path="/contact-us" element={<ContactUs />} />
          <Route path="/meeting-calendar" element={<MeetingCalendar />} />
        </Route>

        {/* Auth Routes */}
        <Route path="/login" element={<Login />} />
        <Route path="/signup" element={<Signup />} />
        <Route path="/reset-password" element={<ResetPassword />} />
        <Route path="/pending" element={<PendingApproval />} />

        {/* Applicant Routes */}
        <Route
          path="/applicant"
          element={
            <PrivateRoute roles={['applicant']}>
              <PrivacyGate>
                <ApplicantLayout />
              </PrivacyGate>
            </PrivateRoute>
          }
        >
          <Route index element={<Navigate to="dashboard" replace />} />
          <Route path="dashboard" element={<ApplicantDashboard />} />
          <Route path="applications" element={<MyApplications />} />
          <Route path="saved-jobs" element={<SavedJobs />} />
          <Route path="interview" element={<ApplicantInterviews />} />
          <Route path="pre-employment" element={<ApplicantPreEmployment />} />
          <Route path="privacy-policy" element={<ApplicantPrivacyPolicy />} />
          <Route path="browse-jobs" element={<JobBoard />} />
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
          <Route path="dashboard" element={<Dashboard />} />
          <Route path="jobs" element={<Jobs />} />
          <Route path="applicants" element={<Applicants />} />
          <Route path="ats" element={<ATS />} />
          <Route path="employees" element={<Employees />} />
          <Route path="bulk-import" element={<AdminBulkImport />} />
          <Route path="interviews" element={<Interviews />} />
          <Route path="training" element={<Training />} />
          <Route path="performance" element={<AdminPerformance />} />
          <Route path="evaluator-assignments" element={<AdminEvaluatorAssignments />} />
          <Route path="offboarding" element={<AdminOffboarding />} />
          <Route path="onboarding" element={<AdminOnboarding />} />
          <Route path="pips" element={<AdminPIPs />} />
          <Route path="regularization" element={<AdminRegularization />} />
          <Route path="compliance" element={<AdminCompliance />} />
          <Route path="resources" element={<AdminResources />} />
          <Route path="privacy-policy" element={<AdminPrivacyPolicy />} />
          <Route path="reports" element={<Reports />} />
          <Route path="announcements" element={<Announcements />} />
          <Route path="admins" element={<AdminList />} />
          <Route path="requests" element={<AdminRequests />} />
          <Route path="inquiries" element={<AdminInquiries />} />
          <Route path="pre-employment" element={<AdminPreEmployment />} />
          <Route path="logs" element={<ActivityLogs />} />
          <Route path="onboarding-surveys" element={<AdminOnboardingSurveys />} />
          <Route path="notifications" element={<NotificationsCenter />} />
          <Route path="settings" element={<AdminSettings />} />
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
          <Route path="dashboard" element={<EmployeeDashboard />} />
          <Route path="profile" element={<EmployeeProfile />} />
          <Route path="announcements" element={<EmployeeAnnouncements />} />
          <Route path="contact-hr" element={<EmployeeContactHR />} />
          <Route path="documents" element={<EmployeeDocuments />} />
          <Route path="training" element={<EmployeeTraining />} />
          <Route path="performance" element={<EmployeePerformance />} />
          <Route path="notifications" element={<NotificationsCenter />} />
          <Route path="settings" element={<EmployeeSettings />} />
          <Route path="onboarding" element={<EmployeeOnboarding />} />
          <Route path="onboarding-surveys" element={<EmployeeOnboardingSurveys />} />
          <Route path="compliance" element={<EmployeeCompliance />} />
          <Route path="resources" element={<EmployeeResources />} />
          <Route path="privacy-policy" element={<EmployeePrivacyPolicy />} />

        </Route>

        {/* Catch all - must be last */}
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </BrowserRouter>
  );
}
