import React, { useState, useEffect, useRef, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { Bell } from 'lucide-react';
import api from '../../lib/api';

export default function NotificationBell() {
  const [notifications, setNotifications] = useState([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [isOpen, setIsOpen] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const dropdownRef = useRef(null);
  const bellButtonRef = useRef(null);
  const listRef = useRef(null);
  const navigate = useNavigate();

  // Poll unread count every 60 seconds
  useEffect(() => {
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

  // Keyboard: Escape closes
  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e) => {
      if (e.key === 'Escape') {
        setIsOpen(false);
        bellButtonRef.current?.focus();
      }
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [isOpen]);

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
    if (opening) fetchNotifications();
  };

  const handleBellKeyDown = (e) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      handleBellClick();
    }
  };

  const handleNotificationClick = async (notification) => {
    try {
      if (!notification.isRead) {
        await api.patch(`/notifications/${notification._id}/read`);
        setUnreadCount((prev) => (prev > 0 ? prev - 1 : 0));
        setNotifications((prev) =>
          prev.map((n) =>
            n._id === notification._id ? { ...n, isRead: true } : n
          )
        );
      }
      setIsOpen(false);
      navigate(notification.link);
    } catch {
      setIsOpen(false);
      navigate(notification.link);
    }
  };

  const handleMarkAllRead = async () => {
    try {
      await api.patch('/notifications/read-all');
      setUnreadCount(0);
      setNotifications((prev) => prev.map((n) => ({ ...n, isRead: true })));
    } catch {
      // silent fail
    }
  };

  // ArrowUp/ArrowDown keyboard navigation within the list
  const handleListKeyDown = useCallback(
    (e) => {
      if (!listRef.current) return;
      const items = Array.from(
        listRef.current.querySelectorAll('button[data-notification-item]')
      );
      if (!items.length) return;
      const focused = document.activeElement;
      const idx = items.indexOf(focused);

      if (e.key === 'ArrowDown') {
        e.preventDefault();
        const next = idx < items.length - 1 ? items[idx + 1] : items[0];
        next?.focus();
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        const prev = idx > 0 ? items[idx - 1] : items[items.length - 1];
        prev?.focus();
      }
    },
    []
  );

  const timeAgo = (dateStr) => {
    const diff = Date.now() - new Date(dateStr).getTime();
    const mins = Math.floor(diff / 60000);
    if (mins < 1) return 'just now';
    if (mins < 60) return `${mins}m ago`;
    const hrs = Math.floor(mins / 60);
    if (hrs < 24) return `${hrs}h ago`;
    const days = Math.floor(hrs / 24);
    return `${days}d ago`;
  };

  const getTypeColor = (type) => {
    const colors = {
      stage_changed: 'bg-blue-100 text-blue-600',
      interview_scheduled: 'bg-purple-100 text-purple-600',
      request_updated: 'bg-green-100 text-green-600',
      announcement_posted: 'bg-yellow-100 text-yellow-600',
      training_expiry: 'bg-red-100 text-red-600',
      new_application: 'bg-blue-100 text-blue-600',
      request_submitted: 'bg-orange-100 text-orange-600',
      pe_due_soon: 'bg-amber-100 text-amber-800',
      survey_due_soon: 'bg-cyan-100 text-cyan-600',
      pip_resolved: 'bg-violet-100 text-violet-600',
      training_expiry_warning: 'bg-red-100 text-red-600',
    };
    return colors[type] || 'bg-gray-100 text-gray-600';
  };

  const getTypeIcon = (type) => {
    const icons = {
      stage_changed: '📋',
      interview_scheduled: '📅',
      request_updated: '✅',
      announcement_posted: '📢',
      training_expiry: '⚠️',
      training_expiry_warning: '⚠️',
      pip_resolved: '✅',
      new_application: '👤',
      request_submitted: '📝',
      pe_due_soon: '⏰',
      survey_due_soon: '📝',
    };
    return icons[type] || '🔔';
  };

  const badgeLabel = unreadCount > 9 ? '9+' : unreadCount;

  return (
    <div className="relative" ref={dropdownRef}>
      {/* Bell Button */}
      <button
        ref={bellButtonRef}
        onClick={handleBellClick}
        onKeyDown={handleBellKeyDown}
        aria-label="Open notifications"
        aria-expanded={isOpen}
        aria-haspopup="true"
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
        <div
          className="absolute right-0 top-10 w-80 bg-white rounded-lg border border-gray-200 shadow-dropdown z-50 overflow-hidden"
          role="dialog"
          aria-label="Notifications"
        >
          {/* Header */}
          <div className="flex items-center justify-between px-4 py-3 border-b border-gray-100">
            <span className="text-sm font-semibold text-gray-800">
              Notifications
            </span>
            {unreadCount > 0 && (
              <button
                onClick={handleMarkAllRead}
                className="text-xs text-brand-accent hover:text-brand-accent-dark font-medium"
              >
                Mark all as read
              </button>
            )}
          </div>

          {/* Body */}
          <div
            ref={listRef}
            className="max-h-80 overflow-y-auto"
            onKeyDown={handleListKeyDown}
          >
            {isLoading ? (
              <div className="py-8 text-center text-sm text-gray-400">
                Loading...
              </div>
            ) : notifications.length === 0 ? (
              <div className="py-8 text-center">
                <p className="text-2xl mb-2">🔔</p>
                <p className="text-sm text-gray-400">No notifications yet</p>
              </div>
            ) : (
              notifications.map((notification) => (
                <button
                  key={notification._id}
                  data-notification-item
                  onClick={() => handleNotificationClick(notification)}
                  className={`w-full text-left px-4 py-3 border-b border-gray-50 hover:bg-gray-50 transition-colors flex gap-3 items-start focus:outline-none focus:bg-gray-50 ${
                    notification.isRead ? 'bg-gray-50' : 'bg-white'
                  }`}
                >
                  <span
                    className={`w-8 h-8 rounded-full flex items-center justify-center text-sm flex-shrink-0 ${getTypeColor(
                      notification.type
                    )}`}
                  >
                    {getTypeIcon(notification.type)}
                  </span>

                  <div className="flex-1 min-w-0">
                    <p
                      className={`text-sm leading-snug truncate ${
                        notification.isRead
                          ? 'font-normal text-gray-700'
                          : 'font-semibold text-gray-800'
                      }`}
                    >
                      {notification.title}
                    </p>
                    <p className="text-xs text-gray-500 mt-0.5 line-clamp-2">
                      {notification.message}
                    </p>
                    <p className="text-[10px] text-gray-400 mt-1">
                      {timeAgo(notification.createdAt)}
                    </p>
                  </div>

                  {!notification.isRead && (
                    <span className="w-2 h-2 bg-brand-accent rounded-full flex-shrink-0 mt-1.5" />
                  )}
                </button>
              ))
            )}
          </div>

          {/* Footer */}
          <div className="px-4 py-2 border-t border-gray-100 text-center">
            <button
              onClick={() => {
                setIsOpen(false);
                navigate('/admin/notifications');
              }}
              className="text-xs text-brand-accent hover:text-brand-accent-dark font-medium py-1"
            >
              View all notifications
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
