import React, { useState, useEffect, useRef } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { Bell, Check } from 'lucide-react';
import api from '../../lib/api';
import { useAuthStore } from '../../store/authStore';

export default function NotificationBell({ notifications: propNotifications, unreadCount: propUnreadCount, onMarkAllRead }) {
  const [notifications, setNotifications] = useState(propNotifications || []);
  const [unreadCount, setUnreadCount] = useState(propUnreadCount ?? 0);
  const [isOpen, setIsOpen] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const dropdownRef = useRef(null);
  const navigate = useNavigate();
  const location = useLocation();
  const { user } = useAuthStore();

  // Sync props if provided externally
  useEffect(() => {
    if (propNotifications !== undefined) setNotifications(propNotifications);
  }, [propNotifications]);

  useEffect(() => {
    if (propUnreadCount !== undefined) setUnreadCount(propUnreadCount);
  }, [propUnreadCount]);

  // Poll unread count every 60 seconds (only when not controlled externally)
  useEffect(() => {
    if (propUnreadCount !== undefined) return;
    fetchUnreadCount();
    const interval = setInterval(fetchUnreadCount, 60000);
    return () => clearInterval(interval);
  }, []);

  // Close on outside click
  useEffect(() => {
    const handleClickOutside = (e) => {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target)) {
        setIsOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const fetchUnreadCount = async () => {
    try {
      const res = await api.get('/notifications/unread-count');
      setUnreadCount(res.data.data?.count || 0);
    } catch {
      setUnreadCount(0);
    }
  };

  const fetchNotifications = async () => {
    try {
      setIsLoading(true);
      const res = await api.get('/notifications', { params: { limit: 10 } });
      const list = res.data?.data || [];
      setNotifications(Array.isArray(list) ? list : []);
    } catch (err) {
      setNotifications([]);
      console.error('Notification fetch failed:', err);
    } finally {
      setIsLoading(false);
    }
  };

  const handleBellClick = () => {
    const opening = !isOpen;
    setIsOpen(opening);
    if (opening && propNotifications === undefined) fetchNotifications();
  };

  const handleNotificationClick = async (notification) => {
    try {
      if (!notification.isRead) {
        await api.patch(`/notifications/${notification._id}/read`);
        setUnreadCount((prev) => (prev > 0 ? prev - 1 : 0));
        setNotifications((prev) =>
          prev.map((n) => (n._id === notification._id ? { ...n, isRead: true } : n))
        );
      }
      setIsOpen(false);
      // Resolve admin links for non-admin users to avoid landing on /pending
      let targetLink = notification.link || '';
      const isAdminPath = targetLink.startsWith('/admin');
      const isAdminUser = user && (['admin', 'super-admin', 'hr'].includes(user.role));
      if (isAdminPath && !isAdminUser) {
        // Map known admin routes to employee equivalents
        if (targetLink === '/admin/performance') targetLink = '/employee/performance';
        if (targetLink === '/admin/notifications') targetLink = '/employee/notifications';
        // fallback: navigate to employee notifications
        if (targetLink.startsWith('/admin') && !targetLink.startsWith('/employee')) targetLink = '/employee/notifications';
      }

      // For admin users, ensure sessionMode is cleared when navigating to admin routes
      if (isAdminPath && isAdminUser) {
        sessionStorage.removeItem('sessionMode');
      }

      navigate(targetLink);
    } catch {
      setIsOpen(false);
      // best-effort navigation fallback
      navigate(notification.link || '/');
    }
  };

  const handleMarkReadOne = async (e, notification) => {
    e.stopPropagation();
    try {
      if (notification?.isRead) return;
      await api.patch(`/notifications/${notification._id}/read`);
      setUnreadCount((prev) => (prev > 0 ? prev - 1 : 0));
      setNotifications((prev) => prev.map((n) => (n._id === notification._id ? { ...n, isRead: true } : n)));
    } catch (err) {
      // silent fail
    }
  };

  const handleMarkAllRead = async () => {
    if (onMarkAllRead) {
      onMarkAllRead();
      return;
    }
    try {
      await api.patch('/notifications/read-all');
      setUnreadCount(0);
      setNotifications((prev) => prev.map((n) => ({ ...n, isRead: true })));
    } catch {
      // silent fail
    }
  };

  const timeAgo = (dateStr) => {
    const diff = Date.now() - new Date(dateStr).getTime();
    const mins = Math.floor(diff / 60000);
    if (mins < 1) return 'just now';
    if (mins < 60) return `${mins}m ago`;
    const hrs = Math.floor(mins / 60);
    if (hrs < 24) return `${hrs}h ago`;
    return `${Math.floor(hrs / 24)}d ago`;
  };

  const getTypeColor = (notification) => {
    if (notification.type === 'compliance_review') {
      return notification.title?.includes('Rejected')
        ? 'bg-danger-bg text-danger-text'
        : 'bg-success-bg text-success-text';
    }

    const colors = {
      stage_changed: 'bg-info-bg text-info-text',
      interview_scheduled: 'bg-brand-highlight/10 text-brand-highlight',
      request_updated: 'bg-success-bg text-success-text',
      announcement_posted: 'bg-warning-bg text-warning-text',
      training_expiry: 'bg-danger-bg text-danger-text',
      application_received: 'bg-info-bg text-info-text',
      new_application: 'bg-info-bg text-info-text',
      request_submitted: 'bg-brand-highlight/10 text-brand-highlight',
      pe_due_soon: 'bg-warning-bg text-warning-text',
      pe_under_review: 'bg-amber-50 text-amber-700',
      pe_discussion_scheduled: 'bg-amber-50 text-amber-700',
      pe_discussion_done: 'bg-green-50 text-green-700',
      pe_disposition: 'bg-purple-50 text-purple-700',
      survey_due_soon: 'bg-info-bg text-info-text',
      pip_resolved: 'bg-success-bg text-success-text',
      training_expiry_warning: 'bg-danger-bg text-danger-text',
      compliance_assigned: 'bg-brand-highlight/10 text-brand-highlight',
      compliance_submission: 'bg-info-bg text-info-text',
      compliance_reminder: 'bg-warning-bg text-warning-text',
      compliance_next_cycle: 'bg-brand-highlight/10 text-brand-highlight',
      // SLA notifications
      pe_sla_warning_self_rating: 'bg-orange-50 text-orange-700',
      pe_sla_warning_supervisor_rating: 'bg-orange-50 text-orange-700',
      pe_sla_warning_evaluator2: 'bg-orange-50 text-orange-700',
      pe_sla_warning_evaluator3: 'bg-orange-50 text-orange-700',
      pe_sla_breach_self_rating: 'bg-red-50 text-red-700',
      pe_sla_breach_supervisor_rating: 'bg-red-50 text-red-700',
      pe_sla_breach_evaluator2: 'bg-red-50 text-red-700',
      pe_sla_breach_evaluator3: 'bg-red-50 text-red-700',
      // PE Evaluation Flow
      pe_hr_review_complete: 'bg-green-50 text-green-700',
      pe_evaluator2_completed: 'bg-blue-50 text-blue-700',
      pe_evaluator2_completed_evaluator1: 'bg-blue-50 text-blue-700',
      pe_evaluator3_completed: 'bg-blue-50 text-blue-700',
      pe_evaluator3_review: 'bg-orange-50 text-orange-700',
      pe_evaluator2_assigned: 'bg-orange-50 text-orange-700',
      pe_evaluator3_assigned: 'bg-orange-50 text-orange-700',
      pe_under_review_employee: 'bg-blue-50 text-blue-700',
      pe_evaluator_override: 'bg-purple-50 text-purple-700',
      // Deliberation Flow
      pe_deliberation_started: 'bg-blue-50 text-blue-700',
      pe_deliberation_confirmed: 'bg-green-50 text-green-700',
      pe_deliberation_discussion_requested: 'bg-orange-50 text-orange-700',
      pe_deliberation_discussion_done: 'bg-green-50 text-green-700',
      pe_deliberation_score_changed: 'bg-purple-50 text-purple-700',
      // Completion/Disposition
      pe_acknowledged: 'bg-green-50 text-green-700',
      pe_completed: 'bg-green-50 text-green-700',
      pe_pip_triggered: 'bg-red-50 text-red-700',
      pe_regularization_triggered: 'bg-green-50 text-green-700',
      pe_rejected: 'bg-red-50 text-red-700',
      pe_failed: 'bg-red-50 text-red-700',
      // Other
      pe_discussion_requested: 'bg-orange-50 text-orange-700',
      pe_acknowledgement_reminder: 'bg-orange-50 text-orange-700',
    };
    return colors[notification.type] || 'bg-gray-100 text-gray-600';
  };

  const getTypeIcon = (notification) => {
    if (notification.type === 'compliance_review') {
      return notification.title?.includes('Rejected') ? '❌' : '✅';
    }

    const icons = {
      stage_changed: '📋',
      interview_scheduled: '📅',
      request_updated: '✅',
      announcement_posted: '📢',
      training_expiry: '⚠️',
      training_expiry_warning: '⚠️',
      pip_resolved: '✅',
      application_received: '👤',
      new_application: '👤',
      request_submitted: '📝',
      pe_due_soon: '⏰',
      pe_under_review: '📋',
      pe_discussion_scheduled: '📅',
      pe_discussion_done: '✅',
      pe_disposition: '🧭',
      survey_due_soon: '📝',
      compliance_assigned: '📌',
      compliance_submission: '📨',
      compliance_reminder: '⏰',
      compliance_next_cycle: '🔄',
      // SLA notifications
      pe_sla_warning_self_rating: '⚠️',
      pe_sla_warning_supervisor_rating: '⚠️',
      pe_sla_warning_evaluator2: '⚠️',
      pe_sla_warning_evaluator3: '⚠️',
      pe_sla_breach_self_rating: '🚨',
      pe_sla_breach_supervisor_rating: '🚨',
      pe_sla_breach_evaluator2: '🚨',
      pe_sla_breach_evaluator3: '🚨',
      // PE Evaluation Flow
      pe_hr_review_complete: '✅',
      pe_evaluator2_completed: '✅',
      pe_evaluator2_completed_evaluator1: '✅',
      pe_evaluator3_completed: '✅',
      pe_evaluator3_review: '📋',
      pe_evaluator2_assigned: '📋',
      pe_evaluator3_assigned: '📋',
      pe_under_review_employee: '📋',
      pe_evaluator_override: '🔄',
      // Deliberation Flow
      pe_deliberation_started: '📋',
      pe_deliberation_confirmed: '✅',
      pe_deliberation_discussion_requested: '📅',
      pe_deliberation_discussion_done: '✅',
      pe_deliberation_score_changed: '🔄',
      // Completion/Disposition
      pe_acknowledged: '✅',
      pe_completed: '✅',
      pe_pip_triggered: '⚠️',
      pe_regularization_triggered: '🎉',
      pe_rejected: '❌',
      pe_failed: '❌',
      // Other
      pe_discussion_requested: '📅',
      pe_acknowledgement_reminder: '⏰',
    };
    return icons[notification.type] || '🔔';
  };

  const badgeLabel = unreadCount > 9 ? '9+' : unreadCount;
  const viewAllPath = location.pathname.startsWith('/employee')
    ? '/employee/notifications'
    : '/admin/notifications';

  return (
    <div className="relative" ref={dropdownRef}>
      {/* Bell Button with Badge */}
      <button
        onClick={handleBellClick}
        aria-label={unreadCount > 0 ? `${unreadCount} unread notifications` : 'Notifications'}
        className="relative p-2 rounded-lg text-gray-500 hover:text-gray-700 hover:bg-gray-100 transition-colors"
      >
        <Bell className="w-5 h-5" />
        {unreadCount > 0 && (
          <span className="absolute -top-0.5 -right-0.5 min-w-[18px] h-[18px] bg-brand-accent text-white text-[10px] font-bold rounded-full flex items-center justify-center px-1">
            {badgeLabel}
          </span>
        )}
      </button>

      {/* Dropdown */}
      {isOpen && (
        <div className="absolute right-0 top-10 w-80 bg-white rounded-xl border border-gray-200 shadow-dropdown z-50 overflow-hidden">
          {/* Header */}
          <div className="flex items-center justify-between px-4 py-3 border-b border-gray-100">
            <span className="text-sm font-semibold text-gray-800">Notifications</span>
            {unreadCount > 0 && (
              <button
                onClick={handleMarkAllRead}
                className="text-xs text-brand-accent hover:text-brand-primary font-medium"
              >
                Mark all as read
              </button>
            )}
          </div>

          {/* Body */}
          <div className="max-h-80 overflow-y-auto">
              {isLoading ? (
              <div className="py-8 text-center text-sm text-gray-400">Loading...</div>
            ) : notifications.length === 0 ? (
              <div className="py-8 text-center">
                <p className="text-2xl mb-2">🔔</p>
                <p className="text-sm text-gray-400">No notifications yet</p>
              </div>
            ) : (
              notifications.map((notification) => (
                <div
                  key={notification._id}
                  onClick={() => handleNotificationClick(notification)}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => e.key === 'Enter' && handleNotificationClick(notification)}
                  className={`w-full text-left px-4 py-3 border-b border-gray-50 hover:bg-gray-50 transition-colors flex gap-3 items-start cursor-pointer ${
                    notification.isRead ? 'bg-gray-50' : 'bg-white'
                  }`}
                >
                  <span
                    className={`w-8 h-8 rounded-full flex items-center justify-center text-sm flex-shrink-0 ${getTypeColor(notification)}`}
                  >
                    {getTypeIcon(notification)}
                  </span>
                  <div className="flex-1 min-w-0">
                    <p
                      className={`text-sm leading-snug truncate ${
                        notification.isRead ? 'font-normal text-gray-700' : 'font-semibold text-gray-800'
                      }`}
                    >
                      {notification.title}
                    </p>
                    <p className="text-xs text-gray-500 mt-0.5 line-clamp-2">{notification.message}</p>
                    <p className="text-[10px] text-gray-400 mt-1">{timeAgo(notification.createdAt)}</p>
                  </div>
                  <div className="flex flex-col items-end gap-2">
                    {!notification.isRead && (
                      <button
                        onClick={(e) => handleMarkReadOne(e, notification)}
                        title="Mark as read"
                        className="p-1 rounded-md text-gray-500 hover:text-gray-700 hover:bg-gray-100"
                      >
                        <Check className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                </div>
              ))
            )}
          </div>

          {/* Footer */}
          <div className="px-4 py-2 border-t border-gray-100 text-center">
            <button
              onClick={() => {
                setIsOpen(false);
                navigate(viewAllPath);
              }}
              className="text-xs text-brand-accent hover:text-brand-primary font-medium py-1"
            >
              View all notifications
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
