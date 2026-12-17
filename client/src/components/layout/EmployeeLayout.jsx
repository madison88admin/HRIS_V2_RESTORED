import React, { useState } from 'react';
import { Navigate, useLocation, Link, Outlet, useNavigate } from 'react-router-dom';
import { useAuthStore } from '../../store/authStore';
import NotificationBell from '../ui/NotificationBell';
import {
  LayoutDashboard,
  User,
  FileText,
  Bell,
  MessageSquare,
  Settings,
  ClipboardCheck,
  ClipboardList,
  LogOut,
  Menu,
  X,
  FolderOpen,
  KeyRound,
  File,
  TrendingUp,
  BookOpen,
  Scale,
} from 'lucide-react';

const ROUTE_TITLE_MAP = {
  '/employee/dashboard': 'Dashboard',
  '/employee/profile': 'My Profile',
  '/employee/onboarding': 'Onboarding',
  '/employee/onboarding-surveys': 'Onboarding Surveys',
  '/employee/training': 'Training',
  '/employee/performance': 'Performance',
  '/employee/compliance': 'Compliance',
  '/employee/resources': 'Resources',
  '/employee/privacy-policy': 'Privacy Policy',
  '/employee/documents': 'Documents',
  '/employee/announcements': 'Announcements',
  '/employee/contact-hr': 'Contact HR',
  '/employee/notifications': 'Notifications',
  '/employee/settings': 'Settings',
};

// Grouped navigation following HRIS standard (Workday / BambooHR pattern)
const navigationGroups = [
  {
    label: 'General',
    items: [
      { label: 'Dashboard', path: '/employee/dashboard', icon: LayoutDashboard },
      { label: 'My Profile', path: '/employee/profile', icon: User },
    ],
  },
  {
    label: 'My Work',
    items: [
      { label: 'Training', path: '/employee/training', icon: BookOpen },
      { label: 'Performance', path: '/employee/performance', icon: TrendingUp },
      { label: 'Compliance', path: '/employee/compliance', icon: Scale },
    ],
  },
  {
    label: 'Onboarding',
    items: [
      { label: 'Onboarding', path: '/employee/onboarding', icon: ClipboardCheck },
      { label: 'Onboarding Surveys', path: '/employee/onboarding-surveys', icon: ClipboardList, indent: true },
    ],
  },
  {
    label: 'Documents & Files',
    items: [
      { label: 'Documents', path: '/employee/documents', icon: File },
      { label: 'Resources', path: '/employee/resources', icon: FolderOpen },
    ],
  },
  {
    label: 'Communication',
    items: [
      { label: 'Announcements', path: '/employee/announcements', icon: Bell },
      { label: 'Contact HR', path: '/employee/contact-hr', icon: MessageSquare },
    ],
  },
  {
    label: 'Account',
    items: [
      { label: 'Privacy Policy', path: '/employee/privacy-policy', icon: KeyRound },
      { label: 'Settings', path: '/employee/settings', icon: Settings },
    ],
  },
];

export default function EmployeeLayout() {
  const { user, logout } = useAuthStore();
  const location = useLocation();
  const navigate = useNavigate();
  const [isSidebarOpen, setIsSidebarOpen] = useState(false);
  const [isCollapsed, setIsCollapsed] = useState(false);

  const isPromotedEmployeeInEmployeeMode =
    ['admin', 'super-admin', 'hr'].includes(user?.role) &&
    sessionStorage.getItem('sessionMode') === 'employee';

  if (!user || (user.role !== 'employee' && !isPromotedEmployeeInEmployeeMode)) {
    return <Navigate to="/login" replace />;
  }

  const handleLogout = () => {
    logout();
    window.location.href = '/login';
  };

  const pageTitle = ROUTE_TITLE_MAP[location.pathname] ?? 'Employee Portal';

  const initials = (() => {
    const name = user?.name || user?.firstName || user?.email || '';
    const parts = name.trim().split(/\s+/);
    if (parts.length >= 2) return (parts[0][0] + parts[1][0]).toUpperCase();
    return name.slice(0, 2).toUpperCase();
  })();

  return (
    <div className="flex h-screen overflow-hidden bg-gray-50">
      {/* Sidebar */}
      <aside
        className={`fixed inset-y-0 left-0 z-50 bg-brand-primary transform transition-all duration-300 flex flex-col
          ${isCollapsed ? 'lg:w-16' : 'lg:w-64'}
          ${isSidebarOpen ? 'translate-x-0 w-64' : '-translate-x-full lg:translate-x-0'}
          lg:static lg:transform-none`}
      >
        {/* Sidebar Header */}
        <div
          className={`flex items-center h-16 border-b border-slate-700 ${
            isCollapsed ? 'justify-center px-2' : 'justify-between px-6'
          }`}
        >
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
        <nav className="flex-1 py-4 overflow-y-auto overflow-x-hidden">
          {navigationGroups.map((group, groupIdx) => (
            <div key={group.label} className={groupIdx !== 0 ? 'mt-4' : ''}>
              {/* Group Label — hidden when collapsed */}
              {!isCollapsed && (
                <p className="px-5 mb-1 text-[10px] font-semibold uppercase tracking-widest text-slate-400 select-none">
                  {group.label}
                </p>
              )}

              {/* Group Items */}
              <div className={`space-y-0.5 ${isCollapsed ? 'px-2' : 'px-3'}`}>
                {group.items.map((item) => {
                  const Icon = item.icon;
                  const active = location.pathname === item.path;
                  return (
                    <Link
                      key={item.path}
                      to={item.path}
                      onClick={() => setIsSidebarOpen(false)}
                      title={isCollapsed ? item.label : undefined}
                      className={`flex items-center h-[36px] rounded-md text-[13px] transition-colors ${
                        isCollapsed
                          ? 'justify-center px-2'
                          : `gap-3 ${item.indent ? 'pl-8 pr-3' : 'px-3'}`
                      } ${
                        active
                          ? 'bg-brand-accent text-white font-medium'
                          : 'text-slate-300 hover:bg-slate-700 hover:text-white'
                      }`}
                    >
                      <Icon size={17} className="shrink-0" />
                      {!isCollapsed && <span>{item.label}</span>}
                    </Link>
                  );
                })}
              </div>

              {/* Divider between groups — hidden when collapsed */}
              {!isCollapsed && groupIdx < navigationGroups.length - 1 && (
                <div className="mx-4 mt-3 border-t border-slate-700/60" />
              )}
            </div>
          ))}
        </nav>

        {/* Sidebar Footer */}
        <div
          className={`p-4 border-t border-slate-700 ${
            isCollapsed ? 'flex justify-center' : ''
          }`}
        >
          <button
            onClick={handleLogout}
            title={isCollapsed ? 'Logout' : undefined}
            className={`flex items-center h-[36px] rounded-md text-[13px] text-slate-300 hover:text-white hover:bg-slate-700 font-medium transition-colors ${
              isCollapsed ? 'justify-center w-10 px-2' : 'gap-3 w-full px-3'
            }`}
          >
            <LogOut size={17} className="shrink-0" />
            {!isCollapsed && <span>Logout</span>}
          </button>
        </div>
      </aside>

      {/* Main Content */}
      <div className="flex-1 flex flex-col min-h-0">
        {/* Top Navbar */}
        <header className="bg-white border-b border-gray-100 h-16 flex items-center justify-between px-4 sm:px-6">
          {/* Left: Toggle & Page Title */}
          <div className="flex items-center gap-4">
            <button
              onClick={() => {
                if (window.innerWidth < 1024) {
                  setIsSidebarOpen(!isSidebarOpen);
                } else {
                  setIsCollapsed((c) => !c);
                }
              }}
              className="text-gray-500 hover:text-gray-900"
              aria-label="Toggle sidebar"
            >
              <Menu size={22} />
            </button>
          </div>


          {/* Right: Bell, Email, Avatar */}
          <div className="flex items-center gap-3">
            <NotificationBell />
            <p className="hidden sm:block text-[13px] text-gray-500">{user?.email}</p>
            <div className="w-8 h-8 rounded-full bg-brand-accent text-white text-xs flex items-center justify-center font-semibold">
              {initials}
            </div>
          </div>
        </header>

        {/* Page Content */}
        <main className="bg-gray-50 flex-1 overflow-y-auto overflow-x-hidden">
          <div>
            <Outlet />
          </div>
        </main>
      </div>

      {/* Mobile Overlay */}
      {isSidebarOpen && (
        <div
          className="fixed inset-0 bg-black bg-opacity-50 z-40 lg:hidden"
          onClick={() => setIsSidebarOpen(false)}
        />
      )}
    </div>
  );
}
