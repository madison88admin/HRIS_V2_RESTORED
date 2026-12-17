import React, { useEffect, useState } from 'react';
import { Outlet, useNavigate, useLocation, Navigate } from 'react-router-dom';
import { useAuthStore } from '../../store/authStore';
import PolicyRenderer from '../ui/PolicyRenderer.jsx';

import NotificationBell from '../ui/NotificationBell';
import {
  LayoutDashboard,
  Briefcase,
  Users2,
  Users,
  Mail,
  MessageSquare,
  GitBranch,
  Calendar,
  BookOpen,
  Shield,
  Activity,
  Bell,
  BarChart3,
  FileCheck,
  FileText,
  LogOut,
  Menu,
  X,
  Settings,
  ClipboardCheck,
  ClipboardList,
  TrendingUp,
  UserCheck,
  ChevronDown,
  ChevronRight,
  Download,
  Stethoscope,
  Scale,
  KeyRound,
  GraduationCap,
  FolderOpen,
  PieChart,
  Lock,
  ShieldCheck,
  UserPlus,
} from 'lucide-react';

const ROUTE_TITLE_MAP = {
  '/admin/dashboard': 'Dashboard',
  '/admin/jobs': 'Jobs',
  '/admin/applicants': 'Applicants',
  '/admin/bulk-import': 'Bulk Import',
  '/admin/pre-employment': 'Pre-Employment',
  '/admin/compliance': 'Compliance',
  '/admin/resources': 'Resources',
  '/admin/privacy-policy': 'Privacy Policy',
  '/admin/ats': 'ATS Pipeline',
  '/admin/interviews': 'Interviews',
  '/admin/employees': 'Employees',
  '/admin/onboarding': 'Onboarding',
  '/admin/training': 'Training',
  '/admin/performance': 'Performance',
  '/admin/onboarding-surveys': 'Onboarding Surveys',
  '/admin/pips': 'Active PIPs',
  '/admin/regularization': 'Regularization',
  '/admin/evaluator-assignments': 'Evaluator Assignments',
  '/admin/admins': 'Admin List',
  '/admin/requests': 'Requests',
  '/admin/inquiries': 'Inquiries',
  '/admin/offboarding': 'Offboarding',
  '/admin/logs': 'Activity Logs',
  '/admin/announcements': 'Announcements',
  '/admin/reports': 'Reports',
  '/admin/notifications': 'Notifications',
  '/admin/settings': 'Settings',
};

export default function AdminLayout() {
  const navigate = useNavigate();
  const location = useLocation();
  const { user, logout } = useAuthStore();
  const [isSidebarOpen, setIsSidebarOpen] = useState(false);
  const [isCollapsed, setIsCollapsed] = useState(false);
  const [isOnboardingOpen, setIsOnboardingOpen] = useState(false);
  const [isPerformanceOpen, setIsPerformanceOpen] = useState(false);

  // Role guard
  if (!user || (user.role !== 'admin' && user.role !== 'super-admin' && user.role !== 'hr')) {
    return <Navigate to="/login" replace />;
  }

  const handleLogout = () => {
    logout();
    navigate('/login', { replace: true });
  };

  const pageTitle = ROUTE_TITLE_MAP[location.pathname] ?? 'Admin';

  useEffect(() => {
    if (location.pathname === '/admin/onboarding' || location.pathname === '/admin/onboarding-surveys') {
      setIsOnboardingOpen(true);
    }

    if (location.pathname === '/admin/performance' || location.pathname === '/admin/pips') {
      setIsPerformanceOpen(true);
    }
  }, [location.pathname]);

  useEffect(() => {
    document.body.classList.add('admin-no-scroll');
    return () => {
      document.body.classList.remove('admin-no-scroll');
    };
  }, []);

  const initials = (() => {
    const name = user?.name || user?.firstName || user?.email || '';
    const parts = name.trim().split(/\s+/);
    if (parts.length >= 2) return (parts[0][0] + parts[1][0]).toUpperCase();
    return name.slice(0, 2).toUpperCase();
  })();

  const atsItems = [
    { path: '/admin/dashboard', label: 'Dashboard', icon: LayoutDashboard },
    { path: '/admin/jobs', label: 'Jobs', icon: Briefcase },
    { path: '/admin/applicants', label: 'Applicants', icon: UserPlus },
    { path: '/admin/bulk-import', label: 'Bulk Import', icon: Download },
    { path: '/admin/ats', label: 'ATS Pipeline', icon: GitBranch },
    { path: '/admin/interviews', label: 'Interviews', icon: Calendar },
    { path: '/admin/pre-employment', label: 'Pre-Employment', icon: Stethoscope },
  ];

  const learningItems = [
    { path: '/admin/employees', label: 'Employees', icon: Users2 },
    { path: '/admin/training', label: 'Training', icon: BookOpen },
  ];

  const onboardingParentItem = { path: '/admin/onboarding', label: 'Onboarding', icon: ClipboardCheck };

  const onboardingSubItems = [
    { path: '/admin/onboarding-surveys', label: 'Onboarding Surveys', icon: ClipboardList },
  ];

  const performanceParentItem = { path: '/admin/performance', label: 'Performance', icon: TrendingUp };

  const performanceSubItems = [
    { path: '/admin/evaluator-assignments', label: 'Evaluator Assignments', icon: UserCheck },
    { path: '/admin/regularization', label: 'Regularization', icon: GraduationCap },
    { path: '/admin/pips', label: 'Active PIPs', icon: BarChart3 },
  ];

  const workplaceSupportItems = [
    { path: '/admin/announcements', label: 'Announcements', icon: Bell },
    { path: '/admin/requests', label: 'Requests', icon: MessageSquare },
    { path: '/admin/inquiries', label: 'Inquiries', icon: Mail },
    { path: '/admin/offboarding', label: 'Offboarding', icon: LogOut },
    { path: '/admin/reports', label: 'Reports', icon: PieChart },
    { path: '/admin/compliance', label: 'Compliance', icon: Scale },
    { path: '/admin/resources', label: 'Resources', icon: FolderOpen },
    { path: '/admin/privacy-policy', label: 'Privacy Policy', icon: KeyRound },
  ];

  const systemManagementItems = [
    { path: '/admin/admins', label: 'Admin List', icon: ShieldCheck },
    { path: '/admin/logs', label: 'Activity Logs', icon: Activity },
    { path: '/admin/settings', label: 'Settings', icon: Settings },
  ];

  const isActive = (path) => location.pathname === path;

  const NavItem = ({ item }) => {
    const Icon = item.icon;
    const active = isActive(item.path);
    return (
      <button
        key={item.path}
        onClick={() => {
          navigate(item.path);
          setIsSidebarOpen(false);
        }}
        title={isCollapsed ? item.label : undefined}
        className={`w-full flex items-center h-8 rounded-md text-[13px] transition-colors overflow-hidden ${
          isCollapsed ? 'justify-center px-2' : 'gap-3 px-4'
        } ${
          active
            ? 'bg-brand-accent text-white font-medium'
            : 'text-slate-200 hover:bg-slate-700 hover:text-white'
        }`}
      >
        <Icon size={18} className="shrink-0" />
        {!isCollapsed && <span className="flex-1 min-w-0 whitespace-nowrap text-[12px] text-left">{item.label}</span>}
      </button>
    );
  };

  const SubNavItem = ({ item }) => {
    const Icon = item.icon;
    const active = isActive(item.path);
    return (
      <button
        key={item.path}
        onClick={() => {
          navigate(item.path);
          setIsSidebarOpen(false);
        }}
        className={`w-full flex items-center min-w-0 h-7 rounded-md text-[12px] transition-colors gap-2 pl-8 pr-2 overflow-hidden ${
          active
            ? 'bg-brand-accent/20 text-white font-medium'
            : 'text-slate-300 hover:bg-slate-700 hover:text-white'
        }`}
      >
        <Icon size={13} className="shrink-0" />
        <span className="flex-1 min-w-0 whitespace-nowrap text-[11px] text-left">{item.label}</span>
      </button>
    );
  };

  const OnboardingNavItem = () => {
    const Icon = onboardingParentItem.icon;
    const active = isActive('/admin/onboarding') || isActive('/admin/onboarding-surveys');
    return (
      <div className={`w-full ${isCollapsed ? '' : 'relative'}`}>
        <button
          onClick={() => {
            navigate('/admin/onboarding');
            setIsSidebarOpen(false);
          }}
          title={isCollapsed ? onboardingParentItem.label : undefined}
          className={`w-full flex items-center h-8 rounded-md text-[13px] transition-colors ${
            isCollapsed ? 'justify-center px-2' : 'gap-3 px-4'
          } ${
            active
              ? 'bg-brand-accent text-white font-medium'
              : 'text-slate-200 hover:bg-slate-700 hover:text-white'
          }`}
        >
          <Icon size={18} className="shrink-0" />
          {!isCollapsed && <span className="flex-1 text-left">{onboardingParentItem.label}</span>}
        </button>

        {!isCollapsed && (
          <button
            onClick={(e) => {
              e.stopPropagation();
              setIsOnboardingOpen((prev) => !prev);
            }}
            aria-label={isOnboardingOpen ? 'Hide onboarding sub menu' : 'View onboarding sub menu'}
            className="absolute right-2 top-1/2 -translate-y-1/2 h-7 w-7 inline-flex items-center justify-center text-slate-300 hover:text-white hover:bg-slate-700 rounded"
          >
            {isOnboardingOpen ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
          </button>
        )}
      </div>
    );
  };

  const PerformanceNavItem = () => {
    const Icon = performanceParentItem.icon;
    const active = isActive('/admin/performance') || isActive('/admin/pips') || isActive('/admin/evaluator-assignments');
    return (
      <div className={`w-full ${isCollapsed ? '' : 'relative'}`}>
        <button
          onClick={() => {
            navigate('/admin/performance');
            setIsSidebarOpen(false);
          }}
          title={isCollapsed ? performanceParentItem.label : undefined}
          className={`w-full flex items-center h-8 rounded-md text-[13px] transition-colors ${
            isCollapsed ? 'justify-center px-2' : 'gap-3 px-4'
          } ${
            active
              ? 'bg-brand-accent text-white font-medium'
              : 'text-slate-200 hover:bg-slate-700 hover:text-white'
          }`}
        >
          <Icon size={18} className="shrink-0" />
          {!isCollapsed && <span className="flex-1 text-left">{performanceParentItem.label}</span>}
        </button>

        {!isCollapsed && (
          <button
            onClick={(e) => {
              e.stopPropagation();
              setIsPerformanceOpen((prev) => !prev);
            }}
            aria-label={isPerformanceOpen ? 'Hide performance sub menu' : 'View performance sub menu'}
            className="absolute right-2 top-1/2 -translate-y-1/2 h-7 w-7 inline-flex items-center justify-center text-slate-300 hover:text-white hover:bg-slate-700 rounded"
          >
            {isPerformanceOpen ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
          </button>
        )}
      </div>
    );
  };

  return (
    <div className="flex h-screen overflow-hidden bg-gray-50">
      {/* Sidebar */}
      <aside
        className={`fixed inset-y-0 left-0 z-50 bg-brand-primary transform transition-all duration-300 flex flex-col shrink-0
          ${isCollapsed ? 'lg:w-16' : 'lg:w-64'}
          ${isSidebarOpen ? 'translate-x-0 w-64' : '-translate-x-full lg:translate-x-0'}
          lg:static lg:transform-none`}
      >
        {/* Sidebar Header */}
        <div className={`flex items-center h-14 border-b border-slate-700 ${isCollapsed ? 'justify-center px-2' : 'justify-between px-6'}`}>
          {!isCollapsed && (
            <img src="/thumbnail_White Logo.png" alt="Madison 88" className="h-10 w-full object-cover object-center" loading="eager" />
          )}
          <button
            onClick={() => setIsSidebarOpen(false)}
            className="lg:hidden text-slate-300 hover:text-white"
          >
            <X size={24} />
          </button>
        </div>

        {/* Navigation */}
        <nav className="flex-1 py-1.5 overflow-y-auto scrollbar-hide">
          {/* ATS Section */}
          <div className="mb-1">
            {!isCollapsed && (
              <p className="px-4 pb-0.5 text-slate-400 text-[10px] uppercase tracking-widest">
                ATS
              </p>
            )}
            <div className={`space-y-1 ${isCollapsed ? 'px-2' : 'px-4'}`}>
              {atsItems.map((item) => (
                <NavItem key={item.path} item={item} />
              ))}
            </div>
          </div>

          {/* Learning & Development Section */}
          <div className="mb-1">
            {!isCollapsed && (
              <p className="px-4 pb-1 text-slate-400 text-[10px] uppercase tracking-widest">
                Learning & Development
              </p>
            )}
            <div className={`space-y-1 ${isCollapsed ? 'px-2' : 'px-4'}`}>
              {learningItems.map((item) => (
                <NavItem key={item.path} item={item} />
              ))}

              <OnboardingNavItem />
              {isCollapsed ? (
                onboardingSubItems.map((item) => (
                  <NavItem key={item.path} item={item} />
                ))
              ) : isOnboardingOpen ? (
                <div className="pl-2 border-l border-slate-600 ml-4 mt-1 mb-1">
                  {onboardingSubItems.map((item) => (
                    <SubNavItem key={item.path} item={item} />
                  ))}
                </div>
              ) : null}

              <PerformanceNavItem />
              {isCollapsed ? (
                performanceSubItems.map((item) => (
                  <NavItem key={item.path} item={item} />
                ))
              ) : isPerformanceOpen ? (
                <div className="pl-2 border-l border-slate-600 ml-4 mt-1">
                  {performanceSubItems.map((item) => (
                    <SubNavItem key={item.path} item={item} />
                  ))}
                </div>
              ) : null}
            </div>
          </div>

          {/* Workplace & Support Section */}
          <div className="mb-1">
            {!isCollapsed && (
              <p className="px-4 pb-1 text-slate-400 text-[10px] uppercase tracking-widest">
                Workplace & Support
              </p>
            )}
            <div className={`space-y-1 ${isCollapsed ? 'px-2' : 'px-4'}`}>
              {workplaceSupportItems.map((item) => (
                <NavItem key={item.path} item={item} />
              ))}
            </div>
          </div>

          {/* System Management Section */}
          <div className="mb-1 pt-2 border-t border-slate-700/80">
            {!isCollapsed && (
              <p className="px-4 pb-1 text-slate-400 text-[10px] uppercase tracking-widest">
                System Management
              </p>
            )}
            <div className={`space-y-1 ${isCollapsed ? 'px-2' : 'px-4'}`}>
              {systemManagementItems.map((item) => (
                <NavItem key={item.path} item={item} />
              ))}

              <button
                onClick={handleLogout}
                title={isCollapsed ? 'Logout' : undefined}
                className={`w-full flex items-center h-8 rounded-md text-[13px] text-slate-200 hover:text-white hover:bg-slate-700 font-medium transition-colors ${
                  isCollapsed ? 'justify-center px-2' : 'gap-3 px-4'
                }`}
              >
                <LogOut size={18} className="shrink-0" />
                {!isCollapsed && <span>Logout</span>}
              </button>
            </div>
          </div>
        </nav>
      </aside>

      {/* Main Content */}
      <div className="flex-1 min-w-0 flex flex-col min-h-0 bg-gray-50">
        {/* Top Navbar */}
        <header className="bg-white border-b border-gray-100 h-16 flex items-center justify-between px-6">
          {/* Left: Toggle & Page Title */}
          <div className="flex items-center gap-4">
            <button
              onClick={() => {
                // On mobile: toggle overlay; on lg+: toggle collapse
                if (window.innerWidth < 1024) {
                  setIsSidebarOpen(!isSidebarOpen);
                } else {
                  setIsCollapsed((c) => !c);
                }
              }}
              className="text-gray-600 hover:text-gray-900"
              aria-label="Toggle sidebar"
            >
              <Menu size={24} />
            </button>
            <h1 className="text-[20px] font-semibold text-brand-primary">
              {pageTitle}
            </h1>
          </div>

          {/* Right: NotificationBell, Avatar & Email */}
          <div className="flex items-center gap-3">
            <NotificationBell />
            <div className="w-8 h-8 rounded-full bg-brand-accent text-white text-xs flex items-center justify-center font-semibold">
              {initials}
            </div>
            <p className="hidden sm:block text-[13px] text-gray-700">
              {user?.email}
            </p>
          </div>
        </header>

        {/* Page Content */}
        <main className="flex-1 overflow-y-auto overflow-x-hidden bg-gray-50">
          <Outlet />
        </main>
      </div>

      {/* Mobile Sidebar Overlay */}
      {isSidebarOpen && (
        <div
          className="fixed inset-0 bg-black bg-opacity-50 z-40 lg:hidden"
          onClick={() => setIsSidebarOpen(false)}
        />
      )}
    </div>
  );
}


