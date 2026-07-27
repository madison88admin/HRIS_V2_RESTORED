import React, { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Check } from 'lucide-react';
import api from '../../lib/api';
import { Button, Card, LoadingSpinner, PageHeader } from '../../components/ui';
import { useAuthStore } from '../../store/authStore';

const extractErrorMessage = (err, fallback) => {
  const message = err?.response?.data?.error;
  if (typeof message === 'string') return message;
  if (typeof message?.message === 'string') return message.message;
  return fallback;
};

const timeAgo = (dateStr) => {
  const parsed = new Date(dateStr);
  if (Number.isNaN(parsed.getTime())) return '';

  const diff = Date.now() - parsed.getTime();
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
    training_expiry_warning: 'bg-danger-bg text-danger-text',
    pip_resolved: 'bg-success-bg text-success-text',
    application_received: 'bg-info-bg text-info-text',
    new_application: 'bg-info-bg text-info-text',
    request_submitted: 'bg-brand-highlight/10 text-brand-highlight',
    pe_due_soon: 'bg-warning-bg text-warning-text',
    pe_under_review: 'bg-amber-50 text-amber-700',
    pe_discussion_scheduled: 'bg-amber-50 text-amber-700',
    pe_discussion_done: 'bg-green-50 text-green-700',
    pe_disposition: 'bg-purple-50 text-purple-700',
    survey_due_soon: 'bg-info-bg text-info-text',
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

export default function NotificationsCenter() {
  const navigate = useNavigate();
  const { user } = useAuthStore();
  const [notifications, setNotifications] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isMarkingAll, setIsMarkingAll] = useState(false);
  const [error, setError] = useState('');

  const unreadCount = useMemo(
    () => notifications.filter((notification) => notification?.isRead !== true).length,
    [notifications],
  );

  const fetchNotifications = async () => {
    try {
      setIsLoading(true);
      setError('');
      const response = await api.get('/notifications');
      const data = response.data?.data || response.data || [];
      setNotifications(Array.isArray(data) ? data : []);
    } catch (err) {
      setError(extractErrorMessage(err, 'Failed to load notifications'));
      setNotifications([]);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    fetchNotifications();
  }, []);

  const handleMarkAllRead = async () => {
    try {
      setIsMarkingAll(true);
      await api.patch('/notifications/read-all');
      setNotifications((prev) => prev.map((item) => ({ ...item, isRead: true })));
    } catch {
      // Keep UI state unchanged on failure.
    } finally {
      setIsMarkingAll(false);
    }
  };

  const handleItemClick = async (notification) => {
    let targetLink = notification?.link || '';

    try {
      if (notification?.isRead !== true) {
        await api.patch(`/notifications/${notification._id}/read`);
        setNotifications((prev) => prev.map((item) => (
          item._id === notification._id ? { ...item, isRead: true } : item
        )));
      }
    } catch {
      // Navigate even if mark-as-read fails.
    }

    if (targetLink) {
      // resolve admin links for non-admin users
      const isAdminPath = targetLink.startsWith('/admin');
      const isAdminUser = user && (['admin', 'super-admin', 'hr'].includes(user.role));
      if (isAdminPath && !isAdminUser) {
        if (targetLink === '/admin/performance') targetLink = '/employee/performance';
        if (targetLink === '/admin/notifications') targetLink = '/employee/notifications';
        if (targetLink.startsWith('/admin') && !targetLink.startsWith('/employee')) targetLink = '/employee/notifications';
      }

      // For admin users, ensure sessionMode is cleared when navigating to admin routes
      if (isAdminPath && isAdminUser) {
        sessionStorage.removeItem('sessionMode');
      }

      navigate(targetLink);
    }
  };

  const handleMarkOneRead = async (e, notification) => {
    e.stopPropagation();
    try {
      if (notification?.isRead) return;
      await api.patch(`/notifications/${notification._id}/read`);
      setNotifications((prev) => prev.map((item) => (item._id === notification._id ? { ...item, isRead: true } : item)));
    } catch {
      // silent fail
    }
  };

  return (
    <div className="w-full min-h-full bg-gray-50 px-6 py-5">
      <PageHeader
        title="Notifications"
        subtitle={unreadCount > 0 ? `${unreadCount} unread notifications` : 'All caught up'}
      />

      <Card elevation="sm" className="rounded-xl mt-4">
        <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
          <p className="text-[12px] font-semibold text-brand-primary uppercase tracking-wider">Latest Notifications</p>
          <Button
            onClick={handleMarkAllRead}
            isLoading={isMarkingAll}
            isDisabled={isMarkingAll || unreadCount === 0}
          >
            Mark all as read
          </Button>
        </div>

        {error ? (
          <div className="rounded-md border border-danger-border bg-danger-bg px-3 py-2 text-[12px] text-danger-text mb-3">
            {error}
          </div>
        ) : null}

        {isLoading ? (
          <div className="h-32 flex items-center justify-center">
            <LoadingSpinner size="sm" />
          </div>
        ) : notifications.length === 0 ? (
          <div className="h-28 flex flex-col items-center justify-center text-center">
            <p className="text-2xl mb-1">🔔</p>
            <p className="text-[13px] text-gray-500">No notifications yet</p>
          </div>
        ) : (
          <div className="space-y-2">
            {notifications.map((notification) => (
              <div
                key={notification._id}
                className={`w-full text-left border rounded-lg px-3 py-2.5 transition-colors ${
                  notification.isRead ? 'border-gray-200 bg-gray-50' : 'border-brand-accent/30 bg-white'
                }`}
                onClick={() => handleItemClick(notification)}
                role="button"
                tabIndex={0}
              >
                <div className="flex gap-3 items-start">
                  <span className={`w-8 h-8 rounded-full flex items-center justify-center text-sm flex-shrink-0 ${getTypeColor(notification)}`}>
                    {getTypeIcon(notification)}
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <p className={`text-[13px] truncate ${notification.isRead ? 'font-medium text-gray-700' : 'font-semibold text-gray-800'}`}>
                        {notification.title || 'Notification'}
                      </p>
                      {notification.isRead ? null : <span className="w-2 h-2 rounded-full bg-brand-accent flex-shrink-0" />}
                    </div>
                    <p className="text-[12px] text-gray-500 mt-0.5 line-clamp-2">{notification.message || ''}</p>
                    <p className="text-[10px] text-gray-400 mt-1">{timeAgo(notification.createdAt)}</p>
                  </div>
                  <div className="flex items-start">
                    {!notification.isRead && (
                      <button
                        onClick={(e) => handleMarkOneRead(e, notification)}
                        className="ml-3 p-1 rounded-md text-gray-500 hover:text-gray-700 hover:bg-gray-100"
                        title="Mark as read"
                      >
                        <Check className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </Card>
    </div>
  );
}
