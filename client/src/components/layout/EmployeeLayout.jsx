import React from 'react';
import { Navigate, useLocation, Link, Outlet } from 'react-router-dom';
import { useAuthStore } from '../../store/authStore';
import NotificationBell from '../ui/NotificationBell';
import {
  LayoutDashboard,
  User,
  FileText,
  Bell,
  MessageSquare,
  GraduationCap,
  Settings,
  ClipboardCheck,
  LogOut,
  Menu,
  X,
  BarChart3,
} from 'lucide-react';
import { useState } from 'react';

const ROUTE_TITLE_MAP = {
  '/employee/dashboard': 'Dashboard',
  '/employee/profile': 'My Profile',
  '/employee/announcements': 'Announcements',
  '/employee/contact-hr': 'Contact HR',
  '/employee/training': 'Training',
  '/employee/performance': 'Performance',
  '/employee/onboarding': 'Onboarding',
  '/employee/settings': 'Settings',
  '/employee/documents': 'Documents',
};

const navigationItems = [
  { label: 'Dashboard', path: '/employee/dashboard', icon: LayoutDashboard },
  { label: 'My Profile', path: '/employee/profile', icon: User },
  { label: 'Announcements', path: '/employee/announcements', icon: Bell },
  { label: 'Contact HR', path: '/employee/contact-hr', icon: MessageSquare },
  { label: 'Training', path: '/employee/training', icon: GraduationCap },
  { label: 'Performance', path: '/employee/performance', icon: BarChart3 },
  { label: 'Onboarding', path: '/employee/onboarding', icon: ClipboardCheck },
  { label: 'Settings', path: '/employee/settings', icon: Settings },
  { label: 'Documents', path: '/employee/documents', icon: FileText },
];

const activeClass =
  'bg-brand-accent text-white relative overflow-hidden font-medium before:absolute before:left-0 before:top-0 before:bottom-0 before:w-[3px] before:bg-brand-highlight before:rounded-r-sm';
const inactiveClass =
  'text-gray-500 hover:bg-gray-50 hover:text-brand-primary border border-transparent';

export default function EmployeeLayout() {
  const { user, logout } = useAuthStore();
  const location = useLocation();
  const [isSidebarOpen, setIsSidebarOpen] = useState(false);

  // Role guard
  if (!user || user.role !== 'employee') {
    return <Navigate to="/login" replace />;
  }

  const handleLogout = () => {
    logout();
    window.location.href = '/login';
  };

  const pageTitle = ROUTE_TITLE_MAP[location.pathname] || 'Dashboard';

  const initials =
    user?.firstName && user?.lastName
      ? `${user.firstName[0]}${user.lastName[0]}`
      : user?.email?.[0]?.toUpperCase() || '?';

  return (
    <div className="flex h-screen bg-gray-50">
      {/* Sidebar */}
      <aside
        className={`fixed inset-y-0 left-0 z-50 w-64 bg-white border-r border-gray-200 transform transition-transform duration-300 lg:static lg:transform-none flex flex-col ${
          isSidebarOpen ? 'translate-x-0' : '-translate-x-full lg:translate-x-0'
        }`}
      >
        {/* Sidebar Header */}
        <div className="flex items-center justify-between h-16 px-6 border-b border-gray-200">
          <div>
            <img src="/darklogo.png" alt="Madison 88" className="h-10" />
            <p className="text-sm font-medium text-brand-primary">
              {user?.name || `${user?.firstName || ''} ${user?.lastName || ''}`.trim() || 'Employee'}
            </p>
            <p className="text-xs text-gray-500">
              {user?.position || user?.role || 'Employee'}
            </p>
          </div>
          <button
            onClick={() => setIsSidebarOpen(false)}
            className="lg:hidden text-gray-600 hover:text-gray-900"
          >
            <X size={24} />
          </button>
        </div>

        {/* Navigation */}
        <nav className="flex-1 py-4 overflow-visible">
          <div className="space-y-2 px-4">
            {navigationItems.map((item) => {
              const Icon = item.icon;
              const isActive = location.pathname === item.path;

              return (
                <Link
                  key={item.path}
                  to={item.path}
                  onClick={() => setIsSidebarOpen(false)}
                  className={`flex items-center gap-3 h-[36px] px-4 rounded-md text-[13px] transition-colors ${
                    isActive ? activeClass : inactiveClass
                  }`}
                >
                  <Icon size={18} />
                  <span>{item.label}</span>
                </Link>
              );
            })}
          </div>
        </nav>

        {/* Sidebar Footer */}
        <div className="p-4 border-t border-gray-200">
          <button
            onClick={handleLogout}
            className="flex items-center gap-3 w-full h-[36px] px-4 rounded-md text-[13px] text-gray-500 hover:bg-gray-50 hover:text-brand-primary font-medium transition-colors"
          >
            <LogOut size={20} />
            <span>Logout</span>
          </button>
        </div>
      </aside>

      {/* Main Content */}
      <div className="flex-1 flex flex-col overflow-hidden">
        {/* Top Navbar */}
        <header className="bg-white border-b border-gray-200 h-16 flex items-center justify-between px-6 shadow-sm">
          {/* Left: Hamburger Menu & Page Title */}
          <div className="flex items-center gap-4">
            <button
              onClick={() => setIsSidebarOpen(!isSidebarOpen)}
              className="lg:hidden text-gray-600 hover:text-gray-900"
            >
              <Menu size={24} />
            </button>
            <h1 className="hidden lg:block text-[20px] font-semibold text-brand-primary">
              {pageTitle}
            </h1>
          </div>

          {/* Right: NotificationBell, Avatar & Email */}
          <div className="flex items-center gap-3">
            <NotificationBell />
            <div className="flex items-center gap-2">
              <div className="bg-brand-accent text-white rounded-full w-8 h-8 flex items-center justify-center text-xs font-semibold">
                {initials}
              </div>
              <p className="text-[13px] text-gray-700">{user?.email}</p>
            </div>
          </div>
        </header>

        {/* Page Content */}
        <main className="flex-1 overflow-auto p-6">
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
