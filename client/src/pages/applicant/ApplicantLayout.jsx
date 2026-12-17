import React from 'react';
import { Navigate, useLocation, useNavigate, Link, Outlet } from 'react-router-dom';
import { useAuthStore } from '../../store/authStore';
import NotificationBell from '../../components/ui/NotificationBell';
import {
  LayoutDashboard,
  FileText,
  FileCheck,
  Bookmark,
  Briefcase,
  Calendar,
  LogOut,
  Menu,
  X,
} from 'lucide-react';
import { useState, useEffect } from 'react';
import api from '../../lib/api';

export default function ApplicantLayout() {
  const { user, logout } = useAuthStore();
  const navigate = useNavigate();
  const location = useLocation();
  const [isSidebarOpen, setIsSidebarOpen] = useState(false);
  const [showPreEmployment, setShowPreEmployment] = useState(false);

  useEffect(() => {
    api.get('/applications/my')
      .then(res => {
        const apps = res.data.data || res.data || [];
        const qualified = apps.some(a =>
          ['offer', 'hired'].includes(a.stage?.toLowerCase?.())
        );
        setShowPreEmployment(qualified);
      })
      .catch(() => setShowPreEmployment(false));
  }, []);

  const navigationItems = [
    { label: 'Dashboard', path: '/applicant/dashboard', icon: LayoutDashboard },
    { label: 'My Applications', path: '/applicant/applications', icon: FileText },
    { label: 'Privacy Policy', path: '/applicant/privacy-policy', icon: FileText },
    { label: 'Interviews', path: '/applicant/interview', icon: Calendar },
    ...(showPreEmployment
      ? [{ label: 'Pre-Employment', path: '/applicant/pre-employment', icon: FileCheck }]
      : []),
    { label: 'Saved Jobs', path: '/applicant/saved-jobs', icon: Bookmark },
    { label: 'Browse Jobs', path: '/applicant/browse-jobs', icon: Briefcase },
  ];

  // Role guard
  if (!user || user.role !== 'applicant') {
    return <Navigate to="/login" replace />;
  }

  const handleLogout = () => {
    logout();
    navigate('/login', { replace: true });
  };

  const initials = (() => {
    const name = user?.personalInfo?.firstName || user?.name || user?.email || '';
    const parts = name.trim().split(/\s+/);
    if (parts.length >= 2) return (parts[0][0] + parts[1][0]).toUpperCase();
    return name.slice(0, 2).toUpperCase();
  })();

  return (
    <div className="flex h-screen overflow-hidden bg-gray-50">
      {/* Sidebar */}
      <aside
        className={`fixed inset-y-0 left-0 z-50 w-64 bg-brand-primary transform transition-transform duration-300 md:relative md:transform-none flex flex-col ${
          isSidebarOpen ? 'translate-x-0' : '-translate-x-full md:translate-x-0'
        }`}
      >
        {/* Sidebar Header */}
        <div className="flex items-center justify-between h-16 px-6 border-b border-slate-700">
          <img src="/thumbnail_White Logo.png" alt="Madison 88" className="h-10 w-full object-cover object-center" loading="eager" />
          <button
            onClick={() => setIsSidebarOpen(false)}
            className="md:hidden text-slate-300 hover:text-white"
          >
            <X size={24} />
          </button>
        </div>

        {/* Navigation */}
        <nav className="flex-1 overflow-y-auto py-4">
          <div className="space-y-1 px-4">
            {navigationItems.map((item) => {
              const Icon = item.icon;
              const isActive = location.pathname === item.path;

              return (
                <Link
                  key={item.path}
                  to={item.path}
                  onClick={() => setIsSidebarOpen(false)}
                  className={`flex items-center gap-3 h-[36px] px-4 rounded-md text-[13px] transition-colors ${
                    isActive
                      ? 'bg-brand-accent text-white font-medium'
                      : 'text-slate-300 hover:bg-slate-700 hover:text-white'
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
        <div className="p-4 border-t border-slate-700">
          <button
            onClick={handleLogout}
            className="flex items-center gap-3 w-full h-[36px] px-4 rounded-md text-[13px] text-slate-300 hover:text-white hover:bg-slate-700 font-medium transition-colors"
          >
            <LogOut size={20} />
            <span>Logout</span>
          </button>
        </div>
      </aside>

      {/* Main Content */}
      <div className="flex-1 flex flex-col min-h-0">
        {/* Top Navbar */}
        <header className="bg-white border-b border-gray-100 h-16 flex items-center justify-between px-6">
          {/* Left: Hamburger (mobile only) */}
          <div className="flex items-center gap-4">
            <button
              onClick={() => setIsSidebarOpen(!isSidebarOpen)}
              className="md:hidden text-gray-600 hover:text-gray-900"
              aria-label="Toggle sidebar"
            >
              <Menu size={24} />
            </button>
            <h1 className="text-[20px] font-semibold text-brand-primary">
              Madison 88 HRIS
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
        <main className="bg-gray-50 flex-1 overflow-y-auto overflow-x-hidden">
          <div className="p-6">
            <Outlet />
          </div>
        </main>
      </div>

      {/* Mobile Sidebar Overlay */}
      {isSidebarOpen && (
        <div
          className="fixed inset-0 bg-black bg-opacity-50 z-40 md:hidden"
          onClick={() => setIsSidebarOpen(false)}
        />
      )}
    </div>
  );
}
