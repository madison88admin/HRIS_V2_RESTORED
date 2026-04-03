import React, { useState } from 'react';
import { Outlet, useNavigate, useLocation, Navigate } from 'react-router-dom';
import { useAuthStore } from '../../store/authStore';
import NotificationBell from '../ui/NotificationBell';
import {
  LayoutDashboard,
  Briefcase,
  Users,
  MessageSquare,
  GitBranch,
  Calendar,
  BookOpen,
  Shield,
  Activity,
  Bell,
  BarChart3,
  FileCheck,
  LogOut,
  Menu,
  X,
  Settings,
  ClipboardCheck,
  ClipboardList,
  TrendingUp,
  UserCheck,
} from 'lucide-react';

const ROUTE_TITLE_MAP = {
  '/admin/dashboard': 'Dashboard',
  '/admin/jobs': 'Jobs',
  '/admin/applicants': 'Applicants',
  '/admin/pre-employment': 'Pre-Employment',
  '/admin/ats': 'ATS Pipeline',
  '/admin/interviews': 'Interviews',
  '/admin/employees': 'Employees',
  '/admin/onboarding': 'Onboarding',
  '/admin/training': 'Training',
  '/admin/performance': 'Performance',
  '/admin/onboarding-surveys': 'Onboarding Surveys',
  '/admin/pips': 'Active PIPs',
  '/admin/regularization': 'Regularization',
  '/admin/admins': 'Admin List',
  '/admin/requests': 'Requests',
  '/admin/inquiries': 'Inquiries',
  '/admin/offboarding': 'Offboarding',
  '/admin/logs': 'Activity Logs',
  '/admin/announcements': 'Announcements',
  '/admin/reports': 'Reports',
  '/admin/settings': 'Settings',
};

export default function AdminLayout() {
  const navigate = useNavigate();
  const location = useLocation();
  const { user, logout } = useAuthStore();
  const [isSidebarOpen, setIsSidebarOpen] = useState(false);
  const [isCollapsed, setIsCollapsed] = useState(false);

  // Role guard
  if (!user || (user.role !== 'admin' && user.role !== 'super-admin' && user.role !== 'hr')) {
    return <Navigate to="/login" replace />;
  }

  const handleLogout = () => {
    logout();
    navigate('/login', { replace: true });
  };

  const pageTitle = ROUTE_TITLE_MAP[location.pathname] ?? 'Admin';

  const initials = (() => {
    const name = user?.name || user?.firstName || user?.email || '';
    const parts = name.trim().split(/\s+/);
    if (parts.length >= 2) return (parts[0][0] + parts[1][0]).toUpperCase();
    return name.slice(0, 2).toUpperCase();
  })();

  const recruitmentItems = [
    { path: '/admin/jobs', label: 'Jobs', icon: Briefcase },
    { path: '/admin/applicants', label: 'Applicants', icon: Users },
    { path: '/admin/pre-employment', label: 'Pre-Employment', icon: FileCheck },
    { path: '/admin/ats', label: 'ATS Pipeline', icon: GitBranch },
    { path: '/admin/interviews', label: 'Interviews', icon: Calendar },
  ];

  const workforceItems = [
    { path: '/admin/employees', label: 'Employees', icon: Users },
    { path: '/admin/onboarding', label: 'Onboarding', icon: ClipboardCheck },
    { path: '/admin/training', label: 'Training', icon: BookOpen },
    { path: '/admin/performance', label: 'Performance', icon: BarChart3 },
    { path: '/admin/onboarding-surveys', label: 'Onboarding Surveys', icon: ClipboardList },
    { path: '/admin/pips', label: 'Active PIPs', icon: TrendingUp },
    { path: '/admin/regularization', label: 'Regularization', icon: UserCheck },
  ];

  const adminItems = [
    { path: '/admin/admins', label: 'Admin List', icon: Shield },
    { path: '/admin/requests', label: 'Requests', icon: MessageSquare },
    { path: '/admin/inquiries', label: 'Inquiries', icon: MessageSquare },
    { path: '/admin/offboarding', label: 'Offboarding', icon: LogOut },
    { path: '/admin/logs', label: 'Activity Logs', icon: Activity },
    { path: '/admin/announcements', label: 'Announcements', icon: Bell },
    { path: '/admin/reports', label: 'Reports', icon: BarChart3 },
    { path: '/admin/settings', label: 'Settings', icon: Settings },
  ];

  const topNavItems = [{ path: '/admin/dashboard', label: 'Dashboard', icon: LayoutDashboard }];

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
        className={`w-full flex items-center h-[36px] rounded-md text-[13px] transition-colors ${
          isCollapsed ? 'justify-center px-2' : 'gap-3 px-4'
        } ${
          active
            ? 'bg-brand-accent text-white font-medium'
            : 'text-slate-200 hover:bg-slate-700 hover:text-white'
        }`}
      >
        <Icon size={18} className="shrink-0" />
        {!isCollapsed && <span>{item.label}</span>}
      </button>
    );
  };

  return (
    <div className="flex h-screen bg-gray-50">
      {/* Sidebar */}
      <aside
        className={`fixed inset-y-0 left-0 z-50 bg-brand-primary transform transition-all duration-300 flex flex-col
          ${isCollapsed ? 'lg:w-16' : 'lg:w-64'}
          ${isSidebarOpen ? 'translate-x-0 w-64' : '-translate-x-full lg:translate-x-0'}
          lg:static lg:transform-none`}
      >
        {/* Sidebar Header */}
        <div className={`flex items-center h-16 border-b border-slate-700 ${isCollapsed ? 'justify-center px-2' : 'justify-between px-6'}`}>
          {!isCollapsed && (
            <img src="/darklogo.png" alt="Madison 88" className="h-8 w-auto" />
          )}
          <button
            onClick={() => setIsSidebarOpen(false)}
            className="lg:hidden text-slate-300 hover:text-white"
          >
            <X size={24} />
          </button>
        </div>

        {/* Navigation */}
        <nav className="flex-1 py-4 overflow-y-auto overflow-x-hidden">
          {/* Dashboard — no section label */}
          <div className={`space-y-1 mb-3 ${isCollapsed ? 'px-2' : 'px-4'}`}>
            {topNavItems.map((item) => (
              <NavItem key={item.path} item={item} />
            ))}
          </div>

          {/* Recruitment Section */}
          <div className="mb-3">
            {!isCollapsed && (
              <p className="px-4 pb-1 text-slate-400 text-[10px] uppercase tracking-widest">
                Recruitment
              </p>
            )}
            <div className={`space-y-1 ${isCollapsed ? 'px-2' : 'px-4'}`}>
              {recruitmentItems.map((item) => (
                <NavItem key={item.path} item={item} />
              ))}
            </div>
          </div>

          {/* Workforce Section */}
          <div className="mb-3">
            {!isCollapsed && (
              <p className="px-4 pb-1 text-slate-400 text-[10px] uppercase tracking-widest">
                Workforce
              </p>
            )}
            <div className={`space-y-1 ${isCollapsed ? 'px-2' : 'px-4'}`}>
              {workforceItems.map((item) => (
                <NavItem key={item.path} item={item} />
              ))}
            </div>
          </div>

          {/* Admin Section */}
          <div className="mb-3">
            {!isCollapsed && (
              <p className="px-4 pb-1 text-slate-400 text-[10px] uppercase tracking-widest">
                Admin
              </p>
            )}
            <div className={`space-y-1 ${isCollapsed ? 'px-2' : 'px-4'}`}>
              {adminItems.map((item) => (
                <NavItem key={item.path} item={item} />
              ))}
            </div>
          </div>
        </nav>

        {/* Sidebar Footer */}
        <div className={`p-4 border-t border-slate-700 ${isCollapsed ? 'flex justify-center' : ''}`}>
          <button
            onClick={handleLogout}
            title={isCollapsed ? 'Logout' : undefined}
            className={`flex items-center h-[36px] rounded-md text-[13px] text-slate-200 hover:text-white hover:bg-slate-700 font-medium transition-colors ${
              isCollapsed ? 'justify-center w-10 px-2' : 'gap-3 w-full px-4'
            }`}
          >
            <LogOut size={20} className="shrink-0" />
            {!isCollapsed && <span>Logout</span>}
          </button>
        </div>
      </aside>

      {/* Main Content */}
      <div className="flex-1 flex flex-col overflow-hidden">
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
        <main className="bg-gray-50 flex-1 overflow-auto p-6">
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
