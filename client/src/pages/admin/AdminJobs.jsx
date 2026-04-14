import React, { useState, useEffect } from 'react';
import api from '../../lib/api';
import { Button, StatusBadge } from '../../components/ui';
import Modal from '../../components/ui/Modal';
import Input from '../../components/ui/Input';
import Select from '../../components/ui/Select';
import Table from '../../components/ui/Table';
import Toast from '../../components/ui/Toast';
import PageHeader from '../../components/ui/PageHeader';
import FiltersBar from '../../components/ui/FiltersBar';
import PaginationBar from '../../components/ui/PaginationBar';

export default function Jobs() {
  const getMinClosingDate = () => {
    const minDate = new Date();
    minDate.setHours(0, 0, 0, 0);
    minDate.setDate(minDate.getDate() + 14);
    return minDate;
  };

  const minClosingDate = getMinClosingDate().toISOString().slice(0, 10);

  // Main state
  const [jobs, setJobs] = useState([]);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState('');
  const [toast, setToast] = useState(null);
  const [page, setPage] = useState(1);
  const [pagination, setPagination] = useState(null);
  const [overviewMetrics, setOverviewMetrics] = useState({
    avgTimeToHire: null,
    hiredThisMonth: 0,
    openPositions: 0,
  });

  // Modal state
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingJob, setEditingJob] = useState(null);

  // Form state
  const [form, setForm] = useState({
    title: '',
    department: '',
    description: '',
    slots: 1,
    status: 'active',
    country: 'Philippines',
    closingDate: '',
    requirements: '',
  });

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [formError, setFormError] = useState('');

  // Filter state
  const [tab, setTab] = useState('all');
  const [search, setSearch] = useState('');

  // Fetch jobs on mount and when page changes
  useEffect(() => {
    fetchJobs();
  }, [page]);

  useEffect(() => {
    fetchOverviewMetrics();
  }, []);

  // FETCH DATA
  const fetchJobs = async () => {
    try {
      setIsLoading(true);
      setError('');
      const response = await api.get(`/jobs?page=${page}&limit=10`);
      const list = response.data?.data || response.data || [];
      setJobs(list);
      const total = response.data?.total || list.length;
      const totalPages = response.data?.totalPages || Math.ceil(total / 10);
      setPagination({ page, limit: 10, total, totalPages, hasNextPage: page < totalPages, hasPrevPage: page > 1 });
    } catch (err) {
      setError(err.response?.data?.error || 'Failed to load jobs');
      setJobs([]);
    } finally {
      setIsLoading(false);
    }
  };

  const fetchOverviewMetrics = async () => {
    try {
      const response = await api.get('/jobs/overview');
      const data = response.data?.data || response.data || {};
      setOverviewMetrics({
        avgTimeToHire: Number.isFinite(data?.avgTimeToHire) ? data.avgTimeToHire : null,
        hiredThisMonth: Number.isFinite(data?.hiredThisMonth) ? data.hiredThisMonth : 0,
        openPositions: Number.isFinite(data?.openPositions) ? data.openPositions : 0,
      });
    } catch (err) {
      setOverviewMetrics({
        avgTimeToHire: null,
        hiredThisMonth: 0,
        openPositions: 0,
      });
    }
  };

  // HANDLERS
  const openCreate = () => {
    setEditingJob(null);
    setForm({
      title: '',
      department: '',
      description: '',
      slots: 1,
      status: 'active',
      country: 'Philippines',
      closingDate: '',
      requirements: '',
    });
    setFormError('');
    setIsModalOpen(true);
  };

  const openEdit = (job) => {
    setEditingJob(job);
    setForm({
      title: job.title,
      department: job.department,
      description: job.description,
      slots: job.slots,
      status: job.status,
      country: job.country || 'Philippines',
      closingDate: job.closingDate ? new Date(job.closingDate).toISOString().slice(0, 10) : '',
      requirements: (job.requirements || []).join(', '),
    });
    setFormError('');
    setIsModalOpen(true);
  };

  const handleSubmit = async () => {
    setFormError('');

    // Validation
    if (!form.title || !form.department || !form.description || !form.slots) {
      setFormError('Please fill in all required fields.');
      return;
    }

    if (!editingJob && !form.closingDate) {
      setFormError('Target closing date is required when creating a job.');
      return;
    }

    if (!editingJob && form.closingDate) {
      const selectedDate = new Date(`${form.closingDate}T00:00:00`);
      if (selectedDate < getMinClosingDate()) {
        setFormError('Target closing date must be at least 14 days from today.');
        return;
      }
    }

    if (editingJob && form.closingDate) {
      const selectedDate = new Date(`${form.closingDate}T00:00:00`);
      const today = new Date();
      today.setHours(0, 0, 0, 0);
      if (selectedDate < today) {
        setFormError('Target closing date must be a future date.');
        return;
      }
    }

    const payload = {
      title: form.title,
      department: form.department,
      description: form.description,
      slots: parseInt(form.slots),
      requirements: form.requirements
        .split(',')
        .map((r) => r.trim())
        .filter((r) => r.length > 0),
    };

    if (editingJob) {
      if (form.closingDate) {
        payload.closingDate = form.closingDate;
      }
    } else {
      payload.closingDate = form.closingDate;
    }

    try {
      setIsSubmitting(true);

      if (editingJob) {
        // Update
        await api.patch(`/jobs/${editingJob._id}`, payload);
        setToast({
          message: 'Job updated successfully.',
          type: 'success',
        });
      } else {
        // Create
        await api.post('/jobs', payload);
        setToast({
          message: 'Job created successfully.',
          type: 'success',
        });
      }

      setIsModalOpen(false);
      fetchJobs();
    } catch (err) {
      setFormError(
        err.response?.data?.message || 'Failed to save job.'
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleStatusToggle = async (job) => {
    try {
      const newStatus = job.status === 'active' ? 'closed' : 'active';
      await api.patch(`/jobs/${job._id}`, { status: newStatus });
      setToast({
        message: 'Status updated successfully.',
        type: 'success',
      });
      fetchJobs();
    } catch (err) {
      setToast({
        message: 'Failed to update status.',
        type: 'error',
      });
    }
  };

  const handleDelete = async (job) => {
    if (!window.confirm('Close this job posting?')) return;

    try {
      await api.delete(`/jobs/${job._id}`);
      setToast({
        message: 'Job closed successfully.',
        type: 'success',
      });
      fetchJobs();
    } catch (err) {
      setToast({
        message: 'Failed to close job.',
        type: 'error',
      });
    }
  };

  // FILTERS
  const displayedJobs = jobs.filter((job) => {
    const tabMatch = tab === 'all' ? true : job.status === tab;
    const q = search.trim().toLowerCase();
    if (!q) return tabMatch;
    const title = (job.title || '').toLowerCase();
    const department = (job.department || '').toLowerCase();
    const country = (job.country || '').toLowerCase();
    return tabMatch && (title.includes(q) || department.includes(q) || country.includes(q));
  });

  // STATS
  const stats = [
    {
      label: 'Total Jobs',
      value: jobs.length,
    },
    {
      label: 'Active',
      value: jobs.filter((j) => j.status === 'active').length,
    },
    {
      label: 'Closed',
      value: jobs.filter((j) => j.status === 'closed').length,
    },
    {
      label: 'Draft',
      value: jobs.filter((j) => j.status === 'draft').length,
    },
  ];

  // HELPER: Slot fill indicator
  const getSlotIndicator = (job) => {
    const totalSlots = parseInt(job.slots) || 1;
    const filledSlots = job.slotsFilled || 0;
    if (filledSlots === 0) return { color: 'bg-gray-400', label: 'Empty' };
    if (filledSlots >= totalSlots) return { color: 'bg-blue-500', label: 'Full' };
    return { color: 'bg-green-500', label: 'Filling' };
  };

  // HELPER: Upcoming deadlines (jobs closing in 14 days)
  const upcomingDeadlines = jobs
    .filter((job) => {
      if (!job.closingDate || job.status !== 'active') return false;
      const totalSlots = Number(job.slots) || 0;
      const filledSlots = Number(job.slotsFilled) || 0;
      if (filledSlots >= totalSlots) return false;
      const now = new Date();
      const closing = new Date(job.closingDate);
      const daysUntil = Math.ceil((closing - now) / (24 * 60 * 60 * 1000));
      return daysUntil >= 0 && daysUntil <= 14;
    })
    .sort((a, b) => new Date(a.closingDate) - new Date(b.closingDate))
    .slice(0, 5);

  const hiringInsightText = (() => {
    const hiredThisMonth = Number(overviewMetrics?.hiredThisMonth || 0);
    const openPositions = Number(overviewMetrics?.openPositions || 0);

    const hiresByDepartment = jobs.reduce((acc, job) => {
      const department = String(job?.department || '').trim();
      const hires = Number(job?.slotsFilled || 0);
      if (!department || hires <= 0) return acc;
      acc[department] = (acc[department] || 0) + hires;
      return acc;
    }, {});

    const departments = Object.keys(hiresByDepartment);
    const topDepartment = departments.length > 0
      ? departments.reduce((best, current) =>
        hiresByDepartment[current] > hiresByDepartment[best] ? current : best
      , departments[0])
      : '';
    const topCount = topDepartment ? Number(hiresByDepartment[topDepartment] || 0) : 0;

    if (hiredThisMonth === 0) {
      return `No positions filled this month. ${openPositions} open role(s) are actively hiring.`;
    }

    if (hiredThisMonth === 1) {
      return topDepartment
        ? `1 position filled this month in the ${topDepartment} department.`
        : '1 position filled this month.';
    }

    if (hiredThisMonth > 1 && departments.length === 1 && topDepartment) {
      return `${hiredThisMonth} positions filled this month, all from the ${topDepartment} department.`;
    }

    return `${hiredThisMonth} positions filled this month. ${topDepartment} department leads with ${topCount} placement(s).`;
  })();

  // TABLE COLUMNS
  const columns = [
    {
      key: 'title',
      label: 'Position & Department',
      render: (job) => (
        <div>
          <div className="font-semibold text-gray-900">{job.title}</div>
          <div className="text-xs text-gray-400">{job.department}</div>
        </div>
      ),
    },
    {
      key: 'slots',
      label: 'Slots',
      render: (job) => {
        const totalSlots = parseInt(job.slots) || 1;
        const filledSlots = job.slotsFilled || 0;
        const indicator = getSlotIndicator(job);
        return (
          <div className="flex items-center gap-2">
            <span className={`w-2 h-2 rounded-full ${indicator.color}`}></span>
            <span className="text-sm text-gray-700">{filledSlots} / {totalSlots} Filled</span>
          </div>
        );
      },
    },
    {
      key: 'country',
      label: 'Location',
      render: (job) => (
        <span className="text-sm text-gray-600">{job.country || '—'}</span>
      ),
    },
    {
      key: 'status',
      label: 'Status',
      render: (job) => (
        <StatusBadge status={job.status} size="sm" />
      ),
    },
    {
      key: 'created_at',
      label: 'Posted Date',
      render: (job) => (
        <span className="text-sm text-gray-500">
          {new Date(job.createdAt).toLocaleDateString()}
        </span>
      ),
    },
    {
      key: 'closingDate',
      label: 'Target Date',
      render: (job) => (
        <span className="text-sm text-gray-500">
          {job.closingDate ? new Date(job.closingDate).toLocaleDateString() : '—'}
        </span>
      ),
    },
    {
      key: 'actions',
      label: 'Actions',
      render: (job) => (
        <div className="flex gap-2">
          <Button size="sm" variant="ghost" onClick={() => openEdit(job)}>
            Edit
          </Button>
          <Button
            size="sm"
            variant={job.status === 'active' ? 'danger-outline' : 'action-amber'}
            onClick={() => handleStatusToggle(job)}
          >
            {job.status === 'active' ? 'Close' : 'Reopen'}
          </Button>
        </div>
      ),
    },
  ];

  return (
    <div className="w-full px-6 sm:px-8 py-6 flex flex-col space-y-6">
      {/* PAGE HEADER */}
      <PageHeader
        title="Job Postings"
        subtitle="Manage all open, draft, and closed positions"
        action={
          <Button variant="primary" onClick={openCreate}>
            + New Job
          </Button>
        }
      />

      {/* STATS ROW */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        {stats.map((stat, idx) => (
          <div
            key={idx}
            className="bg-white border border-gray-200 rounded-lg p-6"
          >
            <div className="text-xs font-medium text-gray-500 uppercase tracking-wide mb-2">
              {stat.label}
            </div>
            <div className="text-3xl font-bold text-brand-primary leading-none">{stat.value}</div>
            <div className="mt-2 text-xs text-gray-500">
              {stat.label === 'Total Jobs' && 'across all departments'}
              {stat.label === 'Active' && 'currently hiring'}
              {stat.label === 'Closed' && 'positions filled'}
              {stat.label === 'Draft' && 'pending approval'}
            </div>
          </div>
        ))}
      </div>

      {/* FILTER TABS */}
      <FiltersBar
        className="my-6 flex-nowrap overflow-x-auto"
        onReset={() => {
          setTab('all');
          setSearch('');
        }}
      >
        <div className="min-w-[240px]">
          <Input
            label=""
            name="jobSearch"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search job title, department, location"
          />
        </div>
        <Select
          label=""
          name="statusFilter"
          value={tab}
          onChange={(e) => setTab(e.target.value)}
          options={[
            { value: 'all', label: 'All Jobs' },
            { value: 'active', label: 'Active' },
            { value: 'draft', label: 'Draft' },
            { value: 'closed', label: 'Closed' },
          ]}
        />
      </FiltersBar>

      {/* JOBS TABLE */}
      <Table
        data={displayedJobs}
        columns={columns}
        isLoading={isLoading}
        emptyMessage="No job postings found."
      />

      {pagination ? (
        <PaginationBar pagination={pagination} onPageChange={setPage} compact />
      ) : null}

      {/* METRICS SECTION */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 items-stretch">
        {/* Hiring Velocity Card */}
        <div className="lg:col-span-2 h-full">
          <div className="relative h-full overflow-hidden bg-gradient-to-br from-brand-primary to-brand-accent rounded-lg p-6 text-white shadow-lg">
            <svg
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              className="absolute top-2 right-2 w-20 h-20 opacity-10 text-white pointer-events-none"
              aria-hidden="true"
            >
              <polyline points="22 7 13.5 15.5 8.5 10.5 2 17" />
              <polyline points="16 7 22 7 22 13" />
            </svg>
            <h3 className="text-2xl font-bold">Hiring Velocity Insight</h3>
            <p className="text-[11px] text-white/60 mt-1 max-w-md">
              Track your team's recruitment speed and hiring progress this month.
            </p>
            <p className="text-xs text-white/75 mt-1 max-w-md mb-3 ml-2">
              {hiringInsightText}
            </p>
            <div className="grid grid-cols-3 gap-4">
              <div>
                <div className="text-[10px] uppercase tracking-widest text-white/70">AVG. TIME TO HIRE</div>
                <div className="text-3xl font-bold italic">
                  {(() => {
                    const avg = overviewMetrics.avgTimeToHire;
                    const hires = overviewMetrics.hiredThisMonth || 0;
                    if ((avg === null || avg === 0) && hires === 0) return 'N/A';
                    if ((avg === null || avg === 0) && hires > 0) return '1 day';
                    return `${avg} days`;
                  })()}
                </div>
              </div>
              <div>
                <div className="text-[10px] uppercase tracking-widest text-white/70">HIRED THIS MONTH</div>
                <div className="text-3xl font-bold italic">{overviewMetrics.hiredThisMonth}</div>
              </div>
              <div>
                <div className="text-[10px] uppercase tracking-widest text-white/70">OPEN POSITIONS</div>
                <div className="text-3xl font-bold italic">{overviewMetrics.openPositions}</div>
              </div>
            </div>
          </div>
        </div>

        {/* Upcoming Deadlines Card */}
        <div className="h-full">
          <div className="h-full bg-sky-50 border border-sky-100 rounded-xl p-6 shadow-sm flex flex-col">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-base font-bold text-slate-800">Upcoming Deadlines</h3>
              <svg
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.8"
                className="w-4 h-4 text-slate-500"
                aria-hidden="true"
              >
                <rect x="3" y="4" width="18" height="17" rx="2" ry="2" />
                <line x1="16" y1="2" x2="16" y2="6" />
                <line x1="8" y1="2" x2="8" y2="6" />
                <line x1="3" y1="10" x2="21" y2="10" />
              </svg>
            </div>

            <div className="space-y-4 min-h-[110px] flex-1">
              {upcomingDeadlines.length > 0 ? (
                upcomingDeadlines.map((job) => {
                  const daysUntil = Math.ceil(
                    (new Date(job.closingDate) - new Date()) / (24 * 60 * 60 * 1000)
                  );
                  const urgencyColor = daysUntil <= 3 ? 'bg-red-500' : daysUntil <= 7 ? 'bg-amber-500' : 'bg-lime-500';
                  return (
                    <div key={job._id} className="flex items-start gap-4">
                      <span className={`w-1 h-10 rounded-full ${urgencyColor} flex-shrink-0 mt-0.5`}></span>
                      <div className="min-w-0 leading-tight">
                        <p className="text-sm font-bold text-slate-800 truncate">{job.title}</p>
                        <p className="text-xs text-slate-500 mt-1">Closes in {daysUntil} day{daysUntil !== 1 ? 's' : ''}</p>
                      </div>
                    </div>
                  );
                })
              ) : (
                <p className="text-xs text-slate-500 text-center pt-8">No upcoming deadlines</p>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* TOAST */}
      {toast ? (
        <Toast
          message={toast.message}
          type={toast.type}
          onClose={() => setToast(null)}
        />
      ) : null}

      {/* CREATE/EDIT MODAL */}
      <Modal
        isOpen={isModalOpen}
        onClose={() => setIsModalOpen(false)}
        title={editingJob ? 'Edit Job Posting' : 'Create Job Posting'}
        size="2xl"
      >
        <div className="max-w-4xl">
          <p className="text-xs text-gray-500 mt-1 mb-6">Fill in the details to open a new position.</p>

          <div className="space-y-8">
            <div className="text-xs font-bold uppercase tracking-widest text-gray-400 border-b border-gray-100 pb-2 mb-4">
              General Information
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              <div className="space-y-2">
                <label className="text-[10px] uppercase tracking-[0.15em] font-bold text-gray-500 ml-1">Job Title</label>
                <input
                  name="title"
                  value={form.title}
                  onChange={(e) => setForm({ ...form, title: e.target.value })}
                  placeholder="e.g., Senior React Developer"
                  className="w-full bg-gray-100 border border-gray-200 focus:border-brand-accent focus:ring-0 px-5 py-3.5 rounded-xl text-gray-900 placeholder:text-gray-400 transition-all"
                />
              </div>
              <div className="space-y-2">
                <label className="text-[10px] uppercase tracking-[0.15em] font-bold text-gray-500 ml-1">Department</label>
                <input
                  name="department"
                  value={form.department}
                  onChange={(e) => setForm({ ...form, department: e.target.value })}
                  placeholder="e.g., Engineering"
                  className="w-full bg-gray-100 border border-gray-200 focus:border-brand-accent focus:ring-0 px-5 py-3.5 rounded-xl text-gray-900 placeholder:text-gray-400 transition-all"
                />
              </div>
            </div>

            <div className="text-xs font-bold uppercase tracking-widest text-gray-400 border-b border-gray-100 pb-2 mb-4">
              Job Specifications
            </div>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
              <div className="space-y-2">
                <label className="text-[10px] uppercase tracking-[0.15em] font-bold text-gray-500 ml-1">Slots Available</label>
                <div className="relative">
                  <svg className="w-4 h-4 absolute left-4 top-1/2 -translate-y-1/2 text-gray-500" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
                    <path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/>
                    <circle cx="12" cy="7" r="4"/>
                  </svg>
                  <input
                    type="number"
                    min="1"
                    name="slots"
                    value={form.slots}
                    onChange={(e) => setForm({ ...form, slots: e.target.value })}
                    placeholder="1"
                    className="w-full bg-gray-100 border border-gray-200 focus:border-brand-accent focus:ring-0 pl-11 pr-5 py-3.5 rounded-xl text-gray-900 placeholder:text-gray-400 transition-all"
                  />
                </div>
              </div>
              <div className="space-y-2">
                <label className="text-[10px] uppercase tracking-[0.15em] font-bold text-gray-500 ml-1">Initial Status</label>
                <div className="relative">
                  <select
                    name="status"
                    value={form.status}
                    onChange={(e) => setForm({ ...form, status: e.target.value })}
                    className="w-full appearance-none bg-gray-100 border border-gray-200 focus:border-brand-accent focus:ring-0 px-5 py-3.5 rounded-xl text-gray-900 transition-all pr-12"
                  >
                    <option value="active">Active</option>
                    <option value="draft">Draft</option>
                    <option value="closed">Closed</option>
                  </select>
                  <svg className="w-4 h-4 absolute right-4 top-1/2 -translate-y-1/2 text-gray-500 pointer-events-none" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
                    <polyline points="6 9 12 15 18 9"/>
                  </svg>
                </div>
              </div>
              <div className="space-y-2">
                <label className="text-[10px] uppercase tracking-[0.15em] font-bold text-gray-500 ml-1">Target Country</label>
                <div className="relative">
                  <select
                    name="country"
                    value={form.country}
                    onChange={(e) => setForm({ ...form, country: e.target.value })}
                    className="w-full appearance-none bg-gray-100 border border-gray-200 focus:border-brand-accent focus:ring-0 px-5 py-3.5 rounded-xl text-gray-900 transition-all pr-12"
                  >
                    <option value="Philippines">Philippines</option>
                    <option value="USA">USA</option>
                    <option value="Indonesia">Indonesia</option>
                  </select>
                  <svg className="w-4 h-4 absolute right-4 top-1/2 -translate-y-1/2 text-gray-500 pointer-events-none" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
                    <polyline points="6 9 12 15 18 9"/>
                  </svg>
                </div>
              </div>
            </div>

            <div className="space-y-2">
              <label className="text-[10px] uppercase tracking-[0.15em] font-bold text-gray-500 ml-1">
                {editingJob ? 'Closing Date (Optional)' : 'Target Closing Date'}
              </label>
              <input
                type="date"
                value={form.closingDate}
                onChange={(e) => setForm({ ...form, closingDate: e.target.value })}
                required={!editingJob}
                min={!editingJob ? minClosingDate : undefined}
                className="w-full bg-gray-100 border border-gray-200 focus:border-brand-accent focus:ring-0 px-5 py-3.5 rounded-xl text-gray-900 placeholder:text-gray-400 transition-all"
              />
            </div>

            <div className="space-y-2">
              <label className="text-[10px] uppercase tracking-[0.15em] font-bold text-gray-500 ml-1">Job Description</label>
              <textarea
                name="description"
                value={form.description}
                onChange={(e) => setForm({ ...form, description: e.target.value })}
                rows={5}
                placeholder="Describe the role's mission, impact, and daily responsibilities..."
                className="w-full bg-gray-100 border border-gray-200 focus:border-brand-accent focus:ring-0 px-5 py-4 rounded-xl text-gray-900 placeholder:text-gray-400 transition-all resize-none"
              />
            </div>
      
            <div className="space-y-2">
              <label className="text-[10px] uppercase tracking-[0.15em] font-bold text-gray-500 ml-1">Requirements (comma-separated)</label>
              <div className="relative">
                <svg className="w-4 h-4 absolute left-4 top-4 text-gray-500" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
                  <path d="M9 11l3 3L22 4"/>
                  <path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11"/>
                </svg>
                <textarea
                  name="requirements"
                  value={form.requirements}
                  onChange={(e) => setForm({ ...form, requirements: e.target.value })}
                  rows={2}
                  placeholder="React, TypeScript, 5+ years experience, System Design..."
                  className="w-full bg-gray-100 border border-gray-200 focus:border-brand-accent focus:ring-0 pl-11 pr-5 py-4 rounded-xl text-gray-900 placeholder:text-gray-400 transition-all resize-none"
                />
              </div>
              <p className="text-[10px] text-gray-500 px-1">Press enter or comma to separate individual requirements.</p>
            </div>
          </div>

          {formError ? (
            <p className="text-sm text-red-500 text-center mt-6">{formError}</p>
          ) : null}

          <div className="pt-8 flex items-center justify-between gap-4">
            <button
              type="button"
              className="text-sm text-gray-400 hover:text-red-400"
              onClick={() => {
                setForm({
                  title: '',
                  department: '',
                  description: '',
                  slots: 1,
                  status: 'active',
                  country: 'Philippines',
                  closingDate: '',
                  requirements: '',
                });
                setFormError('');
              }}
            >
              Reset Form
            </button>
            <div className="flex items-center gap-4">
              <Button variant="secondary" onClick={() => setIsModalOpen(false)}>
                Cancel
              </Button>
              <Button
                variant="primary"
                onClick={handleSubmit}
                isLoading={isSubmitting}
                isDisabled={isSubmitting}
              >
                {editingJob ? 'Save Changes' : 'Create Job'}
              </Button>
            </div>
          </div>
        </div>
      </Modal>
    </div>
  );
}
