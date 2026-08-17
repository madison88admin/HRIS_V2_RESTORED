import React, { useCallback, useEffect, useMemo, useState } from 'react';
import api from '../../lib/api.js';
import {
  Button,
  Card,
  Input,
  LoadingSpinner,
  PageHeader,
  PageSkeleton,
  Select,
  FiltersBar,
} from '../../components/ui';
import { useToast } from '../../hooks/useToast.js';
import { FileText, Info, Download } from 'lucide-react';

const extractErrorMessage = (err, fallback) => {
  const message = err?.response?.data?.error;
  if (typeof message === 'string') return message;
  return fallback;
};

const formatDate = (value) => {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
};

const isExpired = (validUntil) => {
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const expireDate = new Date(validUntil);
  expireDate.setHours(0, 0, 0, 0);
  return expireDate < today;
};

const isDueSoon = (validUntil) => {
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const expireDate = new Date(validUntil);
  expireDate.setHours(0, 0, 0, 0);
  const daysUntilExpiry = Math.floor((expireDate - today) / (1000 * 60 * 60 * 24));
  return daysUntilExpiry >= 0 && daysUntilExpiry <= 7;
};
 
const getUploadedByName = (user) => {
  if (!user) return '—';
  const firstName = user?.personalInfo?.firstName || '';
  const lastName = user?.personalInfo?.lastName || user?.personalInfo?.surname || '';
  const fullName = `${firstName} ${lastName}`.trim();
  return fullName || user?.email || '—';
};

export default function EmployeeResources() {
  const { showToast } = useToast();
  const [resources, setResources] = useState([]);
  const [loading, setLoading] = useState(false);
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [searchTerm, setSearchTerm] = useState('');
  const [detailResource, setDetailResource] = useState(null);
  const [isDetailOpen, setIsDetailOpen] = useState(false);

  // Fetch resources
  const fetchResources = useCallback(async () => {
    setLoading(true);
    try {
      const params = {
        category: categoryFilter !== 'all' ? categoryFilter : undefined,
        search: searchTerm || undefined,
      };

      const res = await api.get('/resources', { params });
      const list = Array.isArray(res.data?.data) ? res.data.data : [];
      setResources(list);
    } catch (err) {
      const msg = extractErrorMessage(err, 'Failed to fetch resources');
      showToast(msg, 'error');
    } finally {
      setLoading(false);
    }
  }, [categoryFilter, searchTerm, showToast]);

  useEffect(() => {
    fetchResources();
  }, [fetchResources]);

  // Get unique categories from resources
  const categories = useMemo(() => {
    const cats = new Set();
    resources.forEach((r) => {
      if (r.category === 'Other') {
        cats.add(r.customCategory);
      } else {
        cats.add(r.category);
      }
    });
    return Array.from(cats).sort();
  }, [resources]);

  // Handlers
  const handleSearch = (value) => {
    setSearchTerm(value);
  };

  return (
    <div className="w-full px-4 py-4 sm:px-6 sm:py-5 flex flex-col gap-4">
      <PageHeader
        title="Resources"
        description="Access company resources, policies, and documentation"
      />

      {/* Search and Filter */}
      <FiltersBar
        onReset={() => {
          setSearchTerm('');
          setCategoryFilter('all');
        }}
      >
        <Input
          placeholder="Search resources..."
          value={searchTerm}
          onChange={(e) => handleSearch(e.target.value)}
          disabled={loading}
          className="w-full sm:min-w-[200px]"
        />
        <Select
          label=""
          name="categoryFilter"
          value={categoryFilter}
          onChange={(e) => setCategoryFilter(e.target.value)}
          disabled={loading}
          options={[
            { value: 'all', label: 'All Categories' },
            ...categories.map((cat) => ({ value: cat, label: cat })),
          ]}
        />
      </FiltersBar>

      {/* Resources Table */}
      {loading ? (
        <PageSkeleton variant="generic" count={4} bare />
      ) : resources.length === 0 ? (
        <Card elevation="sm" className="flex flex-col items-center justify-center py-12 px-4 rounded-xl">
          <FileText size={40} className="text-slate-400 mb-3" />
          <p className="text-slate-600 font-medium">No resources found</p>
          <p className="text-sm text-slate-500">Check back later for new resources</p>
        </Card>
      ) : (
        <Card elevation="sm" className="overflow-x-auto rounded-xl">
          <table className="w-full min-w-[980px] text-sm">
            <thead className="bg-slate-50 border-b">
              <tr>
                <th className="px-4 py-3 text-left text-xs font-semibold text-slate-700 uppercase tracking-wider">Category</th>
                <th className="px-4 py-3 text-left text-xs font-semibold text-slate-700 uppercase tracking-wider">Title</th>
                <th className="px-4 py-3 text-left text-xs font-semibold text-slate-700 uppercase tracking-wider">Notes</th>
                <th className="px-4 py-3 text-left text-xs font-semibold text-slate-700 uppercase tracking-wider">Uploaded By</th>
                <th className="px-4 py-3 text-left text-xs font-semibold text-slate-700 uppercase tracking-wider">Valid Until</th>
                <th className="px-4 py-3 text-left text-xs font-semibold text-slate-700 uppercase tracking-wider">Last Updated</th>
                <th className="px-4 py-3 text-left text-xs font-semibold text-slate-700 uppercase tracking-wider">Status</th>
                <th className="px-4 py-3 text-right text-xs font-semibold text-slate-700 uppercase tracking-wider">Details</th>
              </tr>
            </thead>
            <tbody>
              {resources.map((resource) => (
                <tr key={resource._id} className="border-b hover:bg-slate-50 transition-colors">
                  <td className="px-4 py-3 text-sm">
                    <span className="text-xs bg-blue-100 text-blue-700 px-2 py-1 rounded">
                      {resource.category === 'Other'
                        ? resource.customCategory
                        : resource.category}
                    </span>
                  </td>
                  <td className="px-4 py-3 font-medium text-sm text-slate-900">{resource.title}</td>
                  <td className="px-4 py-3 text-sm text-slate-600">
                    {resource.notes ? (
                      <span title={resource.notes} className="truncate block max-w-xs">
                        {resource.notes}
                      </span>
                    ) : (
                      <span className="text-slate-400">—</span>
                    )}
                  </td>
                  <td className="px-4 py-3 text-sm">{getUploadedByName(resource.uploadedBy)}</td>
                  <td className="px-4 py-3 text-sm">
                    {isExpired(resource.validUntil) ? (
                      <span className="text-red-600 font-medium">
                        {formatDate(resource.validUntil)}
                      </span>
                    ) : isDueSoon(resource.validUntil) ? (
                      <span className="text-amber-600 font-medium">
                        {formatDate(resource.validUntil)}
                      </span>
                    ) : (
                      formatDate(resource.validUntil)
                    )}
                  </td>
                  <td className="px-4 py-3 text-sm text-slate-600">
                    {formatDate(resource.updatedAt || resource.createdAt)}
                  </td>
                  <td className="px-4 py-3 text-sm">
                    {resource.status === 'active' ? (
                      <span className="inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-medium bg-green-50 text-green-700 border border-green-200">Active</span>
                    ) : resource.status === 'expired' ? (
                      <span className="inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-medium bg-red-50 text-red-700 border border-red-200">Expired</span>
                    ) : resource.status === 'archived' ? (
                      <span className="inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-medium bg-gray-100 text-gray-500 border border-gray-200">Archived</span>
                    ) : (
                      <span className="text-slate-500">—</span>
                    )}
                  </td>
                  <td className="px-4 py-3 text-right">
                    <div className="flex items-center justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setDetailResource(resource);
                          setIsDetailOpen(true);
                        }}
                        className="p-1 hover:bg-slate-100 rounded transition-colors text-slate-600 hover:text-slate-900"
                        title="View details"
                      >
                        <Info size={16} />
                      </button>
                      {resource.fileUrl ? (
                        <a
                          href={resource.fileUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="p-1 hover:bg-slate-100 rounded transition-colors text-slate-600 hover:text-slate-900"
                          title="Download PDF"
                        >
                          <Download size={16} />
                        </a>
                      ) : (
                        <span className="text-slate-400">—</span>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      )}

      {isDetailOpen && detailResource && (
        <div className="fixed inset-0 z-50 flex items-center justify-end">
          <button
            type="button"
            className="absolute inset-0 bg-black/40"
            onClick={() => {
              setIsDetailOpen(false);
              setDetailResource(null);
            }}
          />
          <div className="relative h-full w-full max-w-[480px] border-l border-gray-200 bg-white shadow-lg overflow-y-auto">
            <div className="border-b border-gray-200 px-4 py-3">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-[11px] font-semibold text-gray-500 uppercase tracking-[0.18em]">Resource Details</p>
                  <div className="mt-1 flex flex-wrap items-center gap-2">
                    <h2 className="text-lg font-semibold text-brand-primary truncate">{detailResource.title}</h2>
                    <span className="inline-flex items-center rounded-full bg-slate-100 px-2.5 py-0.5 text-[10px] font-semibold uppercase tracking-[0.18em] text-slate-700 border border-slate-200">
                      {detailResource.category === 'Other' ? detailResource.customCategory : detailResource.category}
                    </span>
                    {detailResource.status === 'active' ? (
                      <span className="inline-flex items-center rounded-full bg-emerald-50 px-2.5 py-0.5 text-[10px] font-semibold text-emerald-700 border border-emerald-200">
                        Active
                      </span>
                    ) : detailResource.status === 'expired' ? (
                      <span className="inline-flex items-center rounded-full bg-rose-50 px-2.5 py-0.5 text-[10px] font-semibold text-rose-700 border border-rose-200">
                        Expired
                      </span>
                    ) : (
                      <span className="inline-flex items-center rounded-full bg-slate-100 px-2.5 py-0.5 text-[10px] font-semibold text-slate-700 border border-slate-200">
                        Archived
                      </span>
                    )}
                  </div>
                  <p className="mt-2 max-w-xl text-sm leading-6 text-gray-600">Document details, access rules, and status for this resource.</p>
                </div>
                <button
                  onClick={() => {
                    setIsDetailOpen(false);
                    setDetailResource(null);
                  }}
                  className="text-gray-500 hover:text-gray-900"
                  aria-label="Close resource detail panel"
                >
                  <span className="text-[20px]">×</span>
                </button>
              </div>
            </div>

            <div className="px-4 py-4 space-y-3">
              <div className="rounded-2xl border border-gray-200 bg-white p-4">
                <div className="flex items-center gap-2 mb-3">
                  <FileText size={18} className="text-gray-600" />
                  <div>
                    <p className="text-sm font-semibold text-gray-900">File information</p>
                    <p className="text-[12px] text-gray-500">Download and review the attached document.</p>
                  </div>
                </div>
                <div className="grid gap-3">
                  <div className="flex flex-col items-start gap-1 rounded-2xl border border-gray-100 bg-gray-50 px-3 py-3 sm:flex-row sm:items-center sm:justify-between sm:gap-3">
                    <span className="text-xs font-medium text-gray-500">File name:</span>
                    <span className="text-sm font-semibold text-gray-900 truncate">{detailResource.fileName}</span>
                  </div>
                  <div className="flex flex-col items-stretch gap-3 rounded-2xl border border-gray-100 bg-gray-50 px-3 py-3 sm:flex-row sm:items-end sm:justify-between">
                    <div className="space-y-1">
                      <p className="text-xs font-medium text-gray-500">Valid until:</p>
                      <p className={`text-sm font-semibold ${isExpired(detailResource.validUntil) ? 'text-rose-600' : isDueSoon(detailResource.validUntil) ? 'text-amber-600' : 'text-gray-900'}`}>
                        {formatDate(detailResource.validUntil)}
                      </p>
                    </div>
                    <a
                      href={detailResource.fileUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center justify-center gap-2 rounded-full bg-brand-primary px-3.5 py-2 text-sm font-medium text-white transition hover:bg-brand-accent"
                    >
                      <Download size={14} />
                      Download file
                    </a>
                  </div>
                </div>
              </div>

              {detailResource.notes ? (
                <div className="rounded-2xl border border-gray-200 bg-white p-4">
                  <p className="text-sm font-semibold text-gray-900 mb-2">Notes</p>
                  <p className="text-sm leading-6 text-gray-700">{detailResource.notes}</p>
                </div>
              ) : null}

              <div className="rounded-2xl border border-gray-200 bg-white p-4">
                <p className="text-sm font-semibold text-gray-900 mb-3">Metadata</p>
                <div className="grid gap-3 text-sm text-gray-700">
                  <div className="flex items-center justify-between gap-3">
                    <span className="text-xs font-medium text-gray-500">Uploaded by:</span>
                    <span className="font-medium text-gray-900">{getUploadedByName(detailResource.uploadedBy)}</span>
                  </div>
                  <div className="flex items-center justify-between gap-3">
                    <span className="text-xs font-medium text-gray-500">Created:</span>
                    <span className="font-medium text-gray-900">{formatDate(detailResource.createdAt)}</span>
                  </div>
                  {detailResource.updatedAt && detailResource.updatedAt !== detailResource.createdAt ? (
                    <div className="flex items-center justify-between gap-3">
                      <span className="text-xs font-medium text-gray-500">Last updated:</span>
                      <span className="font-medium text-gray-900">{formatDate(detailResource.updatedAt)}</span>
                    </div>
                  ) : null}
                </div>
              </div>

              <div className="rounded-2xl border border-gray-200 bg-white p-4">
                <p className="text-sm font-semibold text-gray-900 mb-2">Status overview</p>
                <div className="space-y-2">
                  <div className="rounded-2xl border border-gray-200 bg-gray-50 px-3 py-3">
                    <p className="text-xs font-medium text-gray-500">Status</p>
                    <p className="mt-2 text-sm font-semibold text-gray-900">
                      {detailResource.status === 'active' ? 'Active' : detailResource.status === 'expired' ? 'Expired' : 'Archived'}
                    </p>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
