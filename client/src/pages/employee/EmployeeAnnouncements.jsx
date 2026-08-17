import React, { useEffect, useState } from 'react';
import { useLocation } from 'react-router-dom';
import api from '../../lib/api';
import { LoadingSpinner, PageHeader, PageSkeleton } from '../../components/ui';
import {
  X,
  Calendar,
  Bell,
  Megaphone,
  AlertTriangle,
  Info,
  Search,
  ChevronRight,
} from 'lucide-react';

const extractErrorMessage = (error) => {
  if (typeof error?.response?.data?.error === 'string') return error.response.data.error;
  if (typeof error?.response?.data?.message === 'string') return error.response.data.message;
  if (typeof error?.message === 'string') return error.message;
  return 'Failed to load announcements';
};

const PRIORITY_CONFIG = {
  high: {
    label: 'High',
    icon: AlertTriangle,
    accentClass: 'bg-red-500',
    dotClass: 'bg-red-500',
    rowUnread: 'bg-red-50 hover:bg-red-100/60',
    rowRead: 'bg-white hover:bg-gray-50',
    badge: 'bg-red-100 text-red-700',
    modalHeader: 'bg-red-50 border-red-200',
    iconColor: 'text-red-500',
  },
  medium: {
    label: 'Medium',
    icon: Bell,
    accentClass: 'bg-amber-400',
    dotClass: 'bg-amber-400',
    rowUnread: 'bg-amber-50 hover:bg-amber-100/60',
    rowRead: 'bg-white hover:bg-gray-50',
    badge: 'bg-amber-100 text-amber-700',
    modalHeader: 'bg-amber-50 border-amber-200',
    iconColor: 'text-amber-500',
  },
  low: {
    label: 'Low',
    icon: Info,
    accentClass: 'bg-blue-500',
    dotClass: 'bg-blue-400',
    rowUnread: 'bg-blue-50 hover:bg-blue-100/60',
    rowRead: 'bg-white hover:bg-gray-50',
    badge: 'bg-blue-100 text-blue-700',
    modalHeader: 'bg-blue-50 border-blue-200',
    iconColor: 'text-blue-500',
  },
  general: {
    label: 'General',
    icon: Megaphone,
    accentClass: 'bg-gray-400',
    dotClass: 'bg-gray-400',
    rowUnread: 'bg-gray-50 hover:bg-gray-100/60',
    rowRead: 'bg-white hover:bg-gray-50',
    badge: 'bg-gray-100 text-gray-600',
    modalHeader: 'bg-gray-50 border-gray-200',
    iconColor: 'text-gray-400',
  },
};

const getPriority = (p) => PRIORITY_CONFIG[p?.toLowerCase()] || PRIORITY_CONFIG.general;
const PRIORITY_ORDER = { high: 0, medium: 1, low: 2, general: 3 };

const priorityBgMap = {
  high: '#FEF2F2',
  medium: '#FFFBEB',
  low: '#EFF6FF',
  general: '#F9FAFB',
};

const formatDate = (d) =>
  new Date(d).toLocaleDateString('en-US', { year: 'numeric', month: 'short', day: 'numeric' });

const formatDateLong = (d) =>
  new Date(d).toLocaleDateString('en-US', {
    weekday: 'long', year: 'numeric', month: 'long', day: 'numeric',
  });

const formatTimeAgo = (dateString) => {
  const diff = Date.now() - new Date(dateString).getTime();
  const mins = Math.floor(diff / 60000);
  const hours = Math.floor(mins / 60);
  const days = Math.floor(hours / 24);
  if (mins < 60) return `${mins}m ago`;
  if (hours < 24) return `${hours}h ago`;
  if (days === 1) return 'Yesterday';
  if (days < 7) return `${days}d ago`;
  return formatDate(dateString);
};

const getInitials = (name) => {
  if (!name || typeof name !== 'string') return '?';
  return name
    .split(' ')
    .map((w) => w.charAt(0).toUpperCase())
    .slice(0, 2)
    .join('');
};

export default function Announcements() {
  const [announcements, setAnnouncements] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState('');
  const [selected, setSelected] = useState(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [activeFilter, setActiveFilter] = useState('all');
  const [readIds, setReadIds] = useState(() => {
    try { return new Set(JSON.parse(localStorage.getItem('readAnnouncements') || '[]')); }
    catch { return new Set(); }
  });
  const location = useLocation();

  useEffect(() => {
    (async () => {
      try {
        setIsLoading(true);
        setError('');
        const res = await api.get('/announcements?limit=50');
        const sorted = (res.data.data || []).sort((a, b) => {
          const pa = PRIORITY_ORDER[a.priority?.toLowerCase()] ?? 3;
          const pb = PRIORITY_ORDER[b.priority?.toLowerCase()] ?? 3;
          return pa !== pb ? pa - pb : new Date(b.createdAt) - new Date(a.createdAt);
        });
        setAnnouncements(sorted);
      } catch (err) {
        setError(extractErrorMessage(err));
      } finally {
        setIsLoading(false);
      }
    })();
  }, []);

  useEffect(() => {
    const openId = location?.state?.openId;
    if (openId && announcements.length > 0) {
      const found = announcements.find((a) => a._id === openId);
      if (found) openItem(found);
    }
  }, [location, announcements]);

  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape') setSelected(null); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const openItem = (item) => {
    setSelected(item);
    const next = new Set([...readIds, item._id]);
    setReadIds(next);
    try { localStorage.setItem('readAnnouncements', JSON.stringify([...next])); } catch {}
  };

  const unreadCount = announcements.filter((a) => !readIds.has(a._id)).length;

  const priorityCounts = announcements.reduce((acc, a) => {
    const p = a.priority?.toLowerCase() || 'general';
    acc[p] = (acc[p] || 0) + 1;
    return acc;
  }, {});

  const filtered = announcements.filter((a) => {
    const matchFilter =
      activeFilter === 'all' ||
      (activeFilter === 'unread' && !readIds.has(a._id)) ||
      a.priority?.toLowerCase() === activeFilter;
    const matchSearch =
      !searchQuery ||
      a.title?.toLowerCase().includes(searchQuery.toLowerCase()) ||
      a.body?.toLowerCase().includes(searchQuery.toLowerCase());
    return matchFilter && matchSearch;
  });

  const filterTabs = [
    { key: 'all', label: 'All', count: announcements.length },
    { key: 'unread', label: 'Unread', count: unreadCount },
    { key: 'high', label: 'High', count: priorityCounts.high || 0 },
    { key: 'medium', label: 'Medium', count: priorityCounts.medium || 0 },
    { key: 'low', label: 'Low', count: priorityCounts.low || 0 },
    { key: 'general', label: 'General', count: priorityCounts.general || 0 },
  ].filter((t) => t.key === 'all' || t.key === 'unread' || t.count > 0);

  if (isLoading) return <PageSkeleton variant="announcements-list" />;

  return (
    <div className="w-full px-4 py-4 sm:px-6 sm:py-5 flex flex-col gap-4">
      {/* Page Header */}
      <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
        <PageHeader
          title="Announcements"
          subtitle="Stay updated with company-wide announcements"
        />
        {unreadCount > 0 && (
          <span className="flex items-center gap-1.5 text-xs font-semibold bg-blue-100 text-blue-700 px-3 py-1.5 rounded-full">
            <Bell size={12} />
            {unreadCount} unread
          </span>
        )}
      </div>

      {/* Error */}
      {error && (
        <div className="bg-red-50 border border-red-200 rounded-lg p-4 text-sm text-red-700">
          {error}
        </div>
      )}

      {/* Filter + Search */}
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <div className="flex items-center gap-1 bg-gray-100 rounded-lg p-1 flex-wrap">
          {filterTabs.map((tab) => (
            <button
              key={tab.key}
              onClick={() => setActiveFilter(tab.key)}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium transition-all ${
                activeFilter === tab.key
                  ? 'bg-white text-gray-900 shadow-sm'
                  : 'text-gray-500 hover:text-gray-700'
              }`}
            >
              {tab.label}
              {tab.count > 0 && (
                <span
                  className={`text-[10px] px-1.5 py-0.5 rounded-full font-semibold ${
                    activeFilter === tab.key
                      ? 'bg-brand-accent text-white'
                      : 'bg-gray-200 text-gray-500'
                  }`}
                >
                  {tab.count}
                </span>
              )}
            </button>
          ))}
        </div>

        <div className="relative w-full sm:w-56">
          <Search size={13} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
          <input
            type="text"
            placeholder="Search announcements..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="w-full pl-8 pr-8 py-2 text-xs border border-gray-200 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-brand-accent/30 focus:border-brand-accent placeholder-gray-400"
          />
          {searchQuery && (
            <button
              onClick={() => setSearchQuery('')}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600"
            >
              <X size={11} />
            </button>
          )}
        </div>
      </div>

      {/* Feed */}
      {filtered.length === 0 ? (
        <div className="flex flex-col items-center justify-center py-16 text-center">
          <Megaphone size={36} className="text-gray-200 mb-3" />
          <p className="text-sm text-gray-400">
            {searchQuery || activeFilter !== 'all'
              ? 'No announcements match your filter.'
              : 'No announcements yet.'}
          </p>
          {(searchQuery || activeFilter !== 'all') && (
            <button
              onClick={() => { setSearchQuery(''); setActiveFilter('all'); }}
              className="mt-2 text-xs text-blue-500 hover:underline"
            >
              Clear filters
            </button>
          )}
        </div>
      ) : (
        <div className="rounded-xl border border-gray-200 overflow-hidden bg-white divide-y divide-gray-100">
          {filtered.map((item) => {
            const cfg = getPriority(item.priority);
            const isRead = readIds.has(item._id);
            const Icon = cfg.icon;
            return (
              <button
                key={item._id}
                onClick={() => openItem(item)}
                className={`w-full text-left flex items-stretch transition-colors group ${
                  isRead ? cfg.rowRead : cfg.rowUnread
                }`}
                style={!isRead ? { backgroundColor: priorityBgMap[item.priority?.toLowerCase() || 'general'] } : {}}
              >
                {/* Left accent bar */}
                <div className={`w-1 flex-shrink-0 ${cfg.accentClass}`} />

                <div className="flex items-start gap-3 px-4 py-3 flex-1 min-w-0">
                  {/* Unread dot */}
                  {!isRead ? (
                    <span style={{ width: 8, height: 8, borderRadius: '50%', flexShrink: 0, marginTop: 6, display: 'inline-block' }}
                      className={cfg.dotClass} />
                  ) : (
                    <span style={{ width: 8, height: 8, flexShrink: 0, display: 'inline-block' }} />
                  )}

                  {/* Priority icon */}
                  <div className="flex-shrink-0 mt-0.5">
                    <Icon size={15} className={cfg.iconColor} />
                  </div>

                  {/* Content */}
                  <div className="flex-1 min-w-0">
                    {/* Title */}
                    <p className={`text-sm leading-snug truncate ${
                      !isRead ? 'font-semibold text-gray-900' : 'font-normal text-gray-500'
                    }`}>
                      {item.title}
                    </p>

                    {/* Timestamp */}
                    <span className="block text-[11px] text-gray-400 mt-1">
                      {formatTimeAgo(item.createdAt)}
                    </span>

                    {/* Preview */}
                    <p className="text-xs text-gray-400 mt-0.5 truncate leading-relaxed">
                      {item.body?.length > 100 ? `${item.body.substring(0, 100)}...` : item.body}
                    </p>

                    {/* Badges */}
                    <div className="flex items-center gap-2 mt-1.5">
                      {item.priority && (
                        <span className={`text-[10px] font-semibold px-2 py-0.5 rounded-full ${cfg.badge}`}>
                          {cfg.label}
                        </span>
                      )}
                      {!isRead && (
                        <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-blue-600 text-white">
                          New
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Chevron */}
                  <ChevronRight
                    size={14}
                    className="flex-shrink-0 text-gray-300 group-hover:text-gray-500 transition-colors mt-1"
                  />
                </div>
              </button>
            );
          })}
        </div>
      )}

      {/* Detail Modal */}
      {selected && (() => {
        const cfg = getPriority(selected.priority);
        const Icon = cfg.icon;
        return (
          <div
            className="fixed inset-0 bg-black/40 flex items-end sm:items-center justify-center z-50 p-0 sm:p-4"
            onClick={(e) => { if (e.target === e.currentTarget) setSelected(null); }}
          >
            <div className="bg-white rounded-t-2xl sm:rounded-2xl w-full max-w-xl max-h-[90vh] sm:max-h-[85vh] flex flex-col shadow-2xl border border-gray-100">
              <div className={`flex items-start gap-3 sm:gap-4 px-4 sm:px-6 py-4 sm:py-5 border-b rounded-t-2xl ${cfg.modalHeader}`}>
                <div className={`w-1 flex-shrink-0 rounded-sm ${cfg.accentClass}`}
                  style={{ alignSelf: 'stretch', minHeight: 60 }} />
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2 mb-1.5">
                    <Icon size={14} className={cfg.iconColor} />
                    <span className={`text-[10px] font-semibold uppercase tracking-wide px-2 py-0.5 rounded-full ${cfg.badge}`}>
                      {cfg.label} priority
                    </span>
                  </div>
                  <h2 className="text-base font-bold text-gray-900 leading-snug">
                    {selected.title}
                  </h2>
                  <div className="flex items-center gap-1.5 mt-1.5 text-xs text-gray-500">
                    <Calendar size={12} />
                    {formatDateLong(selected.createdAt)}
                  </div>
                </div>
                <button
                  onClick={() => setSelected(null)}
                  className="flex-shrink-0 w-7 h-7 flex items-center justify-center rounded-lg text-gray-400 hover:text-gray-600 hover:bg-white/60 transition-colors"
                  aria-label="Close"
                >
                  <X size={16} />
                </button>
              </div>

              <div className="flex-1 overflow-y-auto px-4 sm:px-6 py-5">
                <p className="text-sm text-gray-700 whitespace-pre-wrap leading-relaxed">
                  {selected.body}
                </p>
              </div>

              <div className="px-4 sm:px-6 py-4 border-t border-gray-100 flex flex-wrap gap-3 justify-between items-center bg-gray-50 sm:rounded-b-2xl">
                <span className="text-xs text-gray-400">
                  Posted {formatDate(selected.createdAt)}
                </span>
                <button
                  onClick={() => setSelected(null)}
                  className="px-4 py-2 text-xs font-medium text-gray-600 bg-white border border-gray-200 rounded-lg hover:bg-gray-50 transition-colors"
                >
                  Close
                </button>
              </div>
            </div>
          </div>
        );
      })()}
    </div>
  );
}
