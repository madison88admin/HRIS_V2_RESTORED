import React, { useState, useEffect } from 'react';
import api from '../../lib/api';
import {
  LoadingSpinner,
  Button,
  Modal,
  Table,
  Toast,
  PageHeader,
  Select,
  Input,
  StatusBadge,
  FiltersBar,
  PaginationBar,
} from '../../components/ui';
import StatCard from '../../components/ui/StatCard';

const getStatValueColor = (title) => {
  const successStats = ['Active', 'Hired', 'Completed', 'Approved', 'Resolved', 'Passed', 'Submitted', 'Scheduled'];
  const dangerStats = ['Inactive', 'Rejected', 'Terminated', 'Missed', 'Errors', 'Skipped', 'Overdue', 'Unread', 'Failed'];
  const warningStats = ['Pending', 'In Progress', 'Under Review', 'Needs Scheduling', 'Awaiting', 'Due Soon', 'Pending Response', 'In Review'];
  
  if (successStats.includes(title)) return 'text-success-text';
  if (dangerStats.includes(title)) return 'text-danger-text';
  if (warningStats.includes(title)) return 'text-warning-text';
  return 'text-brand-primary';
};

import {
  Mail,
  Phone,
  MapPin,
  Calendar,
  Edit2,
  LinkIcon,
  CheckCircle,
  AlertCircle,
} from 'lucide-react';

// Avatar component for applicant names
const Avatar = ({ name, size = 40 }) => {
  const getInitials = (n) => {
    if (!n) return '?';
    const parts = n.trim().split(/\s+/);
    if (parts.length === 1) return parts[0][0]?.toUpperCase() || '?';
    return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
  };

  const COLORS = ['#185FA5', '#4F46E5', '#0891B2', '#059669', '#D97706', '#DC2626', '#7C3AED', '#DB2777'];
  let hash = 0;
  for (let i = 0; i < (name || '').length; i++) hash = name.charCodeAt(i) + ((hash << 5) - hash);
  const bg = COLORS[Math.abs(hash) % COLORS.length];

  return (
    <div style={{
      width: size, height: size, borderRadius: '50%',
      background: bg, color: '#fff',
      display: 'flex', alignItems: 'center', justifyContent: 'center',
      fontWeight: 700, fontSize: size * 0.35, flexShrink: 0,
    }}>
      {getInitials(name)}
    </div>
  );
};

const getApplicantDisplayName = (applicant) => {
  const candidates = [
    applicant?.fullName,
    applicant?.name,
    applicant?.user?.fullName,
  ].filter((value) => typeof value === 'string' && value.trim());

  const realName = candidates.find((value) => !value.includes('@'));
  if (realName) return realName;

  if (typeof applicant?.email === 'string' && applicant.email.includes('@')) {
    return applicant.email.split('@')[0].replace(/[._-]+/g, ' ');
  }

  return 'Applicant';
};

const isValidEmail = (value) => typeof value === 'string' && value.includes('@');

const looksEncrypted = (value) => typeof value === 'string' && value.includes(':') && /^[0-9a-f]+:[0-9a-f]+$/i.test(value);

const getApplicantEmail = (applicant) => {
  if (!applicant) return '—';
  if (isValidEmail(applicant.email)) return applicant.email;
  if (isValidEmail(applicant.user?.email)) return applicant.user.email;
  if (isValidEmail(applicant.contactInfo?.companyEmail)) return applicant.contactInfo.companyEmail;
  if (isValidEmail(applicant.companyEmail)) return applicant.companyEmail;
  return '—';
};

const getApplicantPhone = (applicant) => {
  if (!applicant) return '—';

  const candidates = [
    applicant.phone,
    applicant.contactInfo?.mainContactNo,
    applicant.contactInfo?.emergencyContactNo,
    applicant.user?.contactInfo?.mainContactNo,
    applicant.user?.contactInfo?.emergencyContactNo,
  ];

  const readable = candidates.find(
    (value) => typeof value === 'string' && value.trim() && !looksEncrypted(value)
  );

  return readable || '—';
};

// Sort helper
const sortApplicants = (list, sort) => {
  const arr = [...list];
  const STAGES = ['applied', 'screening', 'interview', 'offer', 'hired', 'rejected'];
  switch (sort) {
    case 'oldest':
      return arr.sort((a, b) => new Date(a.createdAt) - new Date(b.createdAt));
    case 'name_asc':
      return arr.sort((a, b) => (a.fullName || '').localeCompare(b.fullName || ''));
    case 'name_desc':
      return arr.sort((a, b) => (b.fullName || '').localeCompare(a.fullName || ''));
    case 'stage':
      return arr.sort((a, b) => STAGES.indexOf(a.stage) - STAGES.indexOf(b.stage));
    default:
      return arr.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
  }
};

// Stage definitions
const STAGES = ['applied', 'screening', 'interview', 'offer', 'hired', 'rejected'];
const TERMINAL_STAGES = ['hired', 'rejected'];
const VALID_TRANSITIONS = {
  applied: ['screening', 'rejected'],
  screening: ['interview', 'rejected'],
  interview: ['offer', 'rejected'],
  offer: ['hired', 'rejected'],
  hired: [],
  rejected: [],
};
const STAGE_COLORS = {
  applied: 'bg-gray-100 text-gray-700',
  screening: 'bg-yellow-100 text-yellow-800',
  interview: 'bg-blue-100 text-blue-800',
  offer: 'bg-purple-100 text-purple-800',
  hired: 'bg-green-100 text-green-800',
  rejected: 'bg-red-100 text-red-800',
};

export default function Applicants() {
  const getAvailableStages = (currentStage) => {
    return VALID_TRANSITIONS[currentStage] || [];
  };

  const isTerminalStage = (stage) => TERMINAL_STAGES.includes(stage);

  // Main state
  const [applicants, setApplicants] = useState([]);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState('');
  const [toast, setToast] = useState(null);

  // Filters
  const [filterStage, setFilterStage] = useState('all');
  const [filterJobId, setFilterJobId] = useState('all');
  const [search, setSearch] = useState('');
  const [sortBy, setSortBy] = useState('newest');
  const [jobs, setJobs] = useState([]);

  // Pagination
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);

  // Detail Modal
  const [selectedApplicant, setSelectedApplicant] = useState(null);
  const [isDetailOpen, setIsDetailOpen] = useState(false);
  const [activeDetailTab, setActiveDetailTab] = useState('timeline');

  // Stage Update Modal
  const [isStageModalOpen, setIsStageModalOpen] = useState(false);
  const [stagingApplicant, setStagingApplicant] = useState(null);
  const [newStage, setNewStage] = useState('');
  const [stageNote, setStageNote] = useState('');
  const [isSubmittingStage, setIsSubmittingStage] = useState(false);

  // Note Modal
  const [isNoteModalOpen, setIsNoteModalOpen] = useState(false);
  const [noteApplicant, setNoteApplicant] = useState(null);
  const [noteText, setNoteText] = useState('');
  const [isSubmittingNote, setIsSubmittingNote] = useState(false);

  // Fetch applicants
  const fetchApplicants = async () => {
    try {
      setIsLoading(true);
      setError('');

      let url = `/applications/admin/all?page=${page}&limit=20`;
      if (filterStage !== 'all') url += `&stage=${filterStage}`;
      if (filterJobId !== 'all') url += `&jobId=${filterJobId}`;
      if (search.trim()) url += `&search=${search.trim()}`;

      const response = await api.get(url);
      const list = response.data?.data || response.data || [];
      const pages = response.data?.totalPages || 1;

      setApplicants(list);
      setTotalPages(pages);
    } catch (err) {
      setError(err.response?.data?.error || 'Failed to load applicants');
      setApplicants([]);
    } finally {
      setIsLoading(false);
    }
  };

  // Fetch jobs for filter
  const fetchJobs = async () => {
    try {
      const response = await api.get('/jobs');
      setJobs(response.data?.data || response.data || []);
    } catch (err) {
      console.error('Failed to load jobs:', err);
    }
  };

  // Fetch on mount and filter changes
  useEffect(() => {
    fetchJobs();
  }, []);

  useEffect(() => {
    fetchApplicants();
  }, [filterStage, filterJobId, page]);

  // Debounced search
  useEffect(() => {
    const timer = setTimeout(() => {
      if (page === 1) {
        fetchApplicants();
      } else {
        setPage(1);
      }
    }, 500);
    return () => clearTimeout(timer);
  }, [search]);

  // Handlers
  const openDetail = (applicant) => {
    setSelectedApplicant(applicant);
    setActiveDetailTab('timeline');
    setIsDetailOpen(true);
  };

  const openRejectModal = (applicant) => {
    setStagingApplicant(applicant);
    setNewStage('rejected');
    setStageNote('');
    setIsStageModalOpen(true);
  };

  const openStageModal = (applicant) => {
    setStagingApplicant(applicant);
    const availableStages = getAvailableStages(applicant.stage);
    setNewStage(availableStages[0] || '');
    setStageNote('');
    setIsStageModalOpen(true);
  };

  const handleStageUpdate = async () => {
    const availableStages = getAvailableStages(stagingApplicant?.stage);
    if (!newStage || !availableStages.includes(newStage)) {
      setToast({
        message: 'Invalid stage transition for this applicant.',
        type: 'error',
      });
      return;
    }

    if (newStage === stagingApplicant.stage) {
      setIsStageModalOpen(false);
      return;
    }

    try {
      setIsSubmittingStage(true);
      await api.patch(`/applications/${stagingApplicant._id}/stage`, {
        newStage,
        notes: stageNote,
      });

      setIsStageModalOpen(false);
      fetchApplicants();

      if (newStage === 'hired') {
        localStorage.setItem('employeesListStale', 'true');
        setToast({
          message: '🎉 Applicant marked as Hired! Employee account activated.',
          type: 'success',
        });
      } else {
        setToast({
          message: 'Stage updated successfully.',
          type: 'success',
        });
      }
    } catch (err) {
      setToast({
        message: err.response?.data?.error || err.response?.data?.message || 'Failed to update stage.',
        type: 'error',
      });
    } finally {
      setIsSubmittingStage(false);
    }
  };

  const openNoteModal = (applicant) => {
    setNoteApplicant(applicant);
    setNoteText('');
    setIsNoteModalOpen(true);
  };

  const handleAddNote = async () => {
    if (!noteText.trim()) return;

    try {
      setIsSubmittingNote(true);
      await api.post(`/applications/${noteApplicant._id}/notes`, {
        text: noteText,
      });

      setIsNoteModalOpen(false);
      setToast({
        message: 'Note added successfully.',
        type: 'success',
      });
      fetchApplicants();
    } catch (err) {
      setToast({
        message: err.response?.data?.message || 'Failed to add note.',
        type: 'error',
      });
    } finally {
      setIsSubmittingNote(false);
    }
  };

  const handleDownloadOfferLetter = async () => {
    if (!selectedApplicant?._id) return;

    try {
      const res = await api.get(
        `/applications/${selectedApplicant._id}/offer-letter`,
        { responseType: 'blob' }
      );
      const url = URL.createObjectURL(
        new Blob([res.data], { type: 'application/pdf' })
      );
      const link = document.createElement('a');
      link.href = url;
      link.download = `offer-letter-${
        selectedApplicant.fullName ?? selectedApplicant._id
      }.pdf`;
      link.click();
      URL.revokeObjectURL(url);
      setToast({
        message: 'Offer letter downloaded.',
        type: 'success',
      });
    } catch (err) {
      setToast({
        message: 'Offer letter download failed.',
        type: 'error',
      });
    }
  };

  const handleDelete = async (applicant) => {
    if (
      !window.confirm(
        `Delete application from ${applicant.fullName}? This cannot be undone.`
      )
    )
      return;

    try {
      await api.delete(`/applications/${applicant._id}`);
      fetchApplicants();
      setToast({
        message: 'Application deleted successfully.',
        type: 'success',
      });
    } catch (err) {
      setToast({
        message: 'Failed to delete application.',
        type: 'error',
      });
    }
  };

  // Stats
  const stats = [
    {
      label: 'Total',
      value: applicants.length,
    },
    {
      label: 'Applied',
      value: applicants.filter((a) => a.stage === 'applied').length,
    },
    {
      label: 'Screening',
      value: applicants.filter((a) => a.stage === 'screening').length,
    },
    {
      label: 'Interview',
      value: applicants.filter((a) => a.stage === 'interview').length,
    },
    {
      label: 'Offer',
      value: applicants.filter((a) => a.stage === 'offer').length,
    },
    {
      label: 'Hired',
      value: applicants.filter((a) => a.stage === 'hired').length,
    },
  ];

  // Table columns
  const columns = [
    {
      key: 'applicant',
      label: 'Applicant',
      render: (row) => (
        <div className="flex items-center gap-3">
          <Avatar name={row.fullName} size={36} />
          <div>
            <div className="font-medium text-gray-900">{row.fullName}</div>
            <div className="text-xs text-gray-400">{row.email}</div>
          </div>
        </div>
      ),
    },
    {
      key: 'job',
      label: 'Applied For',
      render: (row) => (
        <span className="text-sm text-gray-700">
          {row.jobId?.title || '—'}
        </span>
      ),
    },
    {
      key: 'stage',
      label: 'Stage',
      render: (row) => (
        <StatusBadge status={row.stage} />
      ),
    },
    {
      key: 'date',
      label: 'Applied',
      render: (row) => (
        <span className="text-sm text-gray-500">
          {new Date(row.createdAt).toLocaleDateString()}
        </span>
      ),
    },
    {
      key: 'notes',
      label: 'Notes',
      render: (row) => (
        <span className="text-xs text-gray-400">
          {row.notes?.length || 0} note{row.notes?.length !== 1 ? 's' : ''}
        </span>
      ),
    },
    {
      key: 'actions',
      label: 'Actions',
      render: (row) => (
        <div className="flex gap-1 flex-wrap">
          <Button size="sm" variant="ghost" onClick={() => openDetail(row)}>
            View
          </Button>
          {isTerminalStage(row.stage) ? null : (
            <Button
              size="sm"
              variant="primary"
              onClick={() => openStageModal(row)}
            >
              Stage
            </Button>
          )}
          <Button
            size="sm"
            variant="ghost"
            onClick={() => openNoteModal(row)}
          >
            Note
          </Button>
          <Button size="sm" variant="danger-outline" onClick={() => handleDelete(row)}>
            Delete
          </Button>
        </div>
      ),
    },
  ];

  const pagination = { page, limit: 20, total: applicants.length, totalPages, hasNextPage: page < totalPages, hasPrevPage: page > 1 };

  return (
    <div className="w-full px-6 py-5 flex flex-col gap-4">
      {/* PAGE HEADER */}
      <PageHeader
        title="Applicants"
        subtitle="Manage all job applications and pipeline stages"
      />

      {/* STATS ROW */}
      <div className="grid grid-cols-2 md:grid-cols-6 gap-3 mb-4">
        {stats.map((stat, idx) => {
          const getSubtitle = () => {
            switch (stat.label) {
              case 'Total':
                return 'All applicants';
              case 'Applied':
                return 'New applications';
              case 'Screening':
                return 'Under review';
              case 'Interview':
                return 'Scheduled interviews';
              case 'Offer':
                return 'Pending decision';
              case 'Hired':
                return 'Selected candidates';
              case 'Rejected':
                return 'Not selected';
              default:
                return '';
            }
          };
          return (
            <StatCard
              key={idx}
              title={stat.label}
              value={stat.value}
              subtitle={getSubtitle()}
              valueClassName={getStatValueColor(stat.label)}
              isLoading={isLoading}
            />
          );
        })}
      </div>

      {/* FILTERS BAR */}
      <FiltersBar
        onReset={() => {
          setSearch('');
          setFilterStage('all');
          setFilterJobId('all');
          setSortBy('newest');
          setPage(1);
        }}
        onRefresh={() => fetchApplicants()}
        isLoading={isLoading}
      >
        <div className="flex items-center gap-2">
          <span className="text-sm text-gray-500 flex-shrink-0">Search</span>
          <div className="relative">
            <div className="pointer-events-none absolute inset-y-0 left-0 flex items-center pl-3 text-gray-400">
              <svg className="h-4 w-4" viewBox="0 0 20 20" fill="none" aria-hidden="true">
                <circle cx="8.5" cy="8.5" r="5.5" stroke="currentColor" strokeWidth="1.5" />
                <path d="m13 13 3 3" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
              </svg>
            </div>
            <input
              type="text"
              placeholder="Search name or email..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
className="w-72 pl-10 pr-3 py-1.5 text-sm border border-gray-200 rounded-md bg-white text-gray-900 placeholder:text-gray-400 focus:outline-none focus:ring-1 focus:ring-brand-accent"
            />
          </div>
        </div>

        <div className="flex items-center gap-2">
          <span className="text-sm text-gray-500">Stage</span>
          <Select
            label=""
            name="stageFilter"
            value={filterStage}
            onChange={(e) => {
              setFilterStage(e.target.value);
              setPage(1);
            }}
            options={[
              { value: 'all', label: 'All Stages' },
              { value: 'applied', label: 'Applied' },
              { value: 'screening', label: 'Screening' },
              { value: 'interview', label: 'Interview' },
              { value: 'offer', label: 'Offer' },
              { value: 'hired', label: 'Hired' },
              { value: 'rejected', label: 'Rejected' },
            ]}
          />
        </div>

        <div className="flex items-center gap-2">
          <span className="text-sm text-gray-500">Job</span>
          <Select
            label=""
            name="jobFilter"
            value={filterJobId}
            onChange={(e) => {
              setFilterJobId(e.target.value);
              setPage(1);
            }}
            options={[
              { value: 'all', label: 'All Jobs' },
              ...jobs.map((job) => ({ value: job._id, label: job.title })),
            ]}
          />
        </div>

        <div className="flex items-center gap-2">
          <span className="text-sm text-gray-500">Sort</span>
          <Select
            label=""
            name="sortBy"
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value)}
            options={[
              { value: 'newest', label: 'Newest First' },
              { value: 'oldest', label: 'Oldest First' },
              { value: 'name_asc', label: 'Name A → Z' },
              { value: 'name_desc', label: 'Name Z → A' },
              { value: 'stage', label: 'By Stage' },
            ]}
          />
        </div>
      </FiltersBar>

      {/* APPLICANTS TABLE */}
      <Table
        data={sortApplicants(applicants, sortBy)}
        columns={columns}
        isLoading={isLoading}
        emptyMessage="No applicants found."
      />

      {/* PAGINATION */}
      <PaginationBar pagination={pagination} onPageChange={setPage} compact />

      {/* TOAST */}
      {toast && (
        <Toast
          message={toast.message}
          type={toast.type}
          onClose={() => setToast(null)}
        />
      )}

      {/* DETAIL MODAL */}
      <Modal
        isOpen={isDetailOpen}
        onClose={() => setIsDetailOpen(false)}
        title=""
        size="2xl"
      >
        {selectedApplicant && (
          <div className="flex h-[min(72vh,700px)] -mx-5 -my-5 overflow-hidden">
            <div className="w-76 flex-shrink-0 flex flex-col bg-info-bg border-r border-info-border p-4">
              <div className="flex flex-col items-center text-center gap-3 flex-1 min-w-0">
                <Avatar name={selectedApplicant.fullName} size={76} />
                <h3 className="text-2xl font-semibold text-brand-primary text-center leading-tight break-words w-full">
                  {getApplicantDisplayName(selectedApplicant)}
                </h3>
                <div className="flex flex-col items-center gap-2 w-full">
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-success-bg border border-success-border text-success-text font-medium text-xs">
                    <CheckCircle size={12} />
                    Qualified Candidate
                  </span>
                  <StatusBadge status={selectedApplicant.stage} />
                </div>

                <div className="space-y-2 w-full px-1">
                  <div className="flex items-start gap-3 text-brand-primary w-full">
                    <Mail size={16} className="mt-0.5 flex-shrink-0" />
                    <span className="text-[11px] font-medium leading-tight whitespace-nowrap w-full overflow-visible">{selectedApplicant.email}</span>
                  </div>
                  <div className="flex items-center gap-3 text-brand-primary w-full">
                    <Phone size={16} className="flex-shrink-0" />
                    <span className="text-xs font-medium">{getApplicantPhone(selectedApplicant)}</span>
                  </div>
                  <div className="flex items-center gap-3 text-brand-primary w-full">
                    <MapPin size={16} className="flex-shrink-0" />
                    <span className="text-xs font-medium">{selectedApplicant.location || '—'}</span>
                  </div>
                </div>

                <div className="bg-white p-5 rounded-lg border border-info-border space-y-3.5 shadow-card w-full">
                  <p className="text-[10px] font-semibold uppercase tracking-wider text-brand-primary">Application Details</p>
                  <div className="space-y-3 border-t border-info-bg pt-3">
                    <div className="flex justify-between items-center gap-4">
                      <span className="text-xs text-gray-600 font-medium">Applied</span>
                      <span className="text-xs font-semibold text-brand-primary text-right">{new Date(selectedApplicant.createdAt).toLocaleDateString()}</span>
                    </div>
                    <div className="flex justify-between items-center gap-4">
                      <span className="text-xs text-gray-600 font-medium">Department</span>
                      <span className="text-xs font-semibold text-brand-primary text-right">{selectedApplicant.jobId?.department || '—'}</span>
                    </div>
                    <div className="flex justify-between items-center gap-4">
                      <span className="text-xs text-gray-600 font-medium">Manager</span>
                      <span className="text-xs font-semibold text-brand-primary text-right">{selectedApplicant.jobId?.hiringManager || '—'}</span>
                    </div>
                  </div>
                </div>
              </div>

              <div className="mt-auto pt-4 w-full">
                <Button
                  onClick={handleDownloadOfferLetter}
                  variant="primary"
                  size="md"
                  className="w-full"
                >
                  ↓ Offer Letter
                </Button>
              </div>
            </div>

            <div className="flex-1 flex flex-col bg-gray-50 min-w-0">
              <div className="px-8 py-5 border-b border-gray-200 flex justify-between items-center bg-white">
                <div className="flex space-x-1">
                  <button
                    type="button"
                    onClick={() => setActiveDetailTab('timeline')}
                    className={`px-4 py-2 text-xs font-semibold rounded-md shadow-sm transition-colors ${activeDetailTab === 'timeline' ? 'bg-brand-accent text-white' : 'text-gray-700 hover:bg-gray-100'}`}
                  >
                    Timeline
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveDetailTab('documents')}
                    className={`px-4 py-2 text-xs font-semibold rounded-md transition-colors ${activeDetailTab === 'documents' ? 'bg-brand-accent text-white shadow-sm' : 'text-gray-700 hover:bg-gray-100'}`}
                  >
                    Documents
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveDetailTab('notes')}
                    className={`px-4 py-2 text-xs font-semibold rounded-md transition-colors ${activeDetailTab === 'notes' ? 'bg-brand-accent text-white shadow-sm' : 'text-gray-700 hover:bg-gray-100'}`}
                  >
                    Notes ({selectedApplicant.notes?.length || 0})
                  </button>
                </div>
              </div>

              <div className="flex-1 min-h-0 p-8 overflow-y-auto">
                {activeDetailTab === 'timeline' ? (
                  <>
                    <h4 className="text-xs font-semibold uppercase tracking-wider text-brand-primary mb-4">Stage History</h4>
                    {selectedApplicant.stageHistory && selectedApplicant.stageHistory.length > 0 ? (
                      <div className="space-y-0 relative">
                        <div className="absolute left-3 top-8 bottom-0 w-0.5 bg-gradient-to-b from-brand-accent via-blue-300 to-gray-200"></div>
                        {selectedApplicant.stageHistory.map((h, i) => (
                          <div key={i} className="relative pl-14 pb-6 last:pb-0">
                            <div className="absolute left-0 top-0.5 w-7 h-7 rounded-full bg-brand-accent flex items-center justify-center z-10 border-4 border-white shadow-md">
                              <CheckCircle size={14} className="text-white" />
                            </div>
                            <div className="bg-white border border-gray-200 rounded-lg p-4 hover:border-brand-accent hover:shadow-card transition-all">
                              <div className="flex justify-between items-start gap-3">
                                <div className="flex-1">
                                  <h5 className="text-sm font-semibold text-brand-primary capitalize">{h.stage}</h5>
                                  {h.notes && (
                                    <p className="text-xs text-gray-600 mt-1.5">{h.notes}</p>
                                  )}
                                </div>
                                <span className="text-xs font-medium text-gray-500 whitespace-nowrap">{new Date(h.changedAt).toLocaleDateString()}</span>
                              </div>
                            </div>
                          </div>
                        ))}
                      </div>
                    ) : (
                      <p className="text-sm text-gray-600">No stage history yet.</p>
                    )}
                  </>
                ) : activeDetailTab === 'documents' ? (
                  <div className="space-y-3">
                    <h4 className="text-xs font-semibold uppercase tracking-wider text-brand-primary">Documents</h4>
                    {selectedApplicant.resumeUrl || selectedApplicant.coverLetter ? (
                      <div className="space-y-2">
                        {selectedApplicant.resumeUrl ? (
                          <a
                            href={selectedApplicant.resumeUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-2 text-sm font-medium text-brand-accent hover:underline"
                          >
                            View Resume
                          </a>
                        ) : null}
                        {selectedApplicant.coverLetter ? (
                          <div className="bg-gray-50 border border-gray-200 rounded-lg p-3">
                            <p className="text-xs font-semibold uppercase tracking-wider text-brand-primary mb-2">Cover Letter</p>
                            <p className="text-sm text-gray-700 whitespace-pre-wrap">{selectedApplicant.coverLetter}</p>
                          </div>
                        ) : null}
                      </div>
                    ) : (
                      <p className="text-sm text-gray-600">No documents available.</p>
                    )}
                  </div>
                ) : (
                  <div className="space-y-3">
                    <h4 className="text-xs font-semibold uppercase tracking-wider text-brand-primary">Notes</h4>
                    {selectedApplicant.notes?.length > 0 ? (
                      <div className="space-y-3">
                        {selectedApplicant.notes.map((note, index) => (
                          <div key={index} className="rounded-lg border border-gray-200 bg-white p-4">
                            <p className="text-sm text-gray-700">{note.text}</p>
                            <p className="mt-2 text-[11px] text-gray-500">{new Date(note.createdAt).toLocaleDateString()}</p>
                          </div>
                        ))}
                      </div>
                    ) : (
                      <p className="text-sm text-gray-600">No notes added yet.</p>
                    )}
                  </div>
                )}
              </div>

              <div className="px-8 py-6 bg-white border-t border-gray-200 space-y-4">
                <h5 className="text-xs font-semibold uppercase tracking-wider text-brand-primary">Quick Actions</h5>
                <div className="grid grid-cols-2 gap-3">
                  <Button
                    onClick={() => { setIsDetailOpen(false); openStageModal(selectedApplicant); }}
                    variant="action-blue"
                    size="sm"
                    leftIcon={<Calendar size={14} />}
                    className="w-full justify-center"
                  >
                    Schedule
                  </Button>
                  <Button
                    onClick={() => { setIsDetailOpen(false); openNoteModal(selectedApplicant); }}
                    variant="action-blue"
                    size="sm"
                    leftIcon={<Edit2 size={14} />}
                    className="w-full justify-center"
                  >
                    Add Review
                  </Button>
                  <Button
                    variant="action-blue"
                    size="sm"
                    leftIcon={<LinkIcon size={14} />}
                    className="w-full justify-center"
                  >
                    Refer
                  </Button>
                  <Button
                    onClick={() => {
                      setIsDetailOpen(false);
                      openRejectModal(selectedApplicant);
                    }}
                    variant="danger-outline"
                    size="sm"
                    leftIcon={<AlertCircle size={14} />}
                    className="w-full justify-center"
                  >
                    Reject
                  </Button>
                </div>
              </div>
            </div>
          </div>
        )}
      </Modal>

      {/* STAGE UPDATE MODAL */}
      <Modal
        isOpen={isStageModalOpen}
        onClose={() => setIsStageModalOpen(false)}
        title="Update Stage"
        size="sm"
      >
        {stagingApplicant && (
          <div className="space-y-4">
            {(() => {
              const availableStages = getAvailableStages(stagingApplicant.stage);
              if (availableStages.length === 0) {
                return (
                  <div className="bg-gray-50 border border-gray-200 rounded-lg p-3">
                    <p className="text-sm text-gray-600">
                      This applicant is in a <strong>terminal stage</strong> ({stagingApplicant.stage}) and cannot be moved further.
                    </p>
                  </div>
                );
              }

              return (
                <Select
                  label="Move to Stage"
                  value={newStage}
                  onChange={(e) => setNewStage(e.target.value)}
                  options={availableStages.map((s) => ({
                    value: s,
                    label: s.charAt(0).toUpperCase() + s.slice(1),
                  }))}
                />
              );
            })()}

            <p className="text-sm text-gray-600">
              Applicant: <strong>{stagingApplicant.fullName}</strong>
            </p>
            <p className="text-sm text-gray-500">
              Current stage:
              <span
                className={`ml-2 inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium ${
                  STAGE_COLORS[stagingApplicant.stage]
                }`}
              >
                {stagingApplicant.stage}
              </span>
            </p>

            <Input
              label="Note (optional)"
              placeholder="Reason for stage change..."
              value={stageNote}
              onChange={(e) => setStageNote(e.target.value)}
            />

            {/* HIRED WARNING */}
            {newStage === 'hired' && (
              <div className="bg-green-50 border border-green-200 rounded-lg p-3">
                <p className="text-sm text-green-800 font-medium">
                  ✅ Marking as Hired will:
                </p>
                <ul className="text-xs text-green-700 mt-1 space-y-1 list-disc list-inside">
                  <li>Activate their employee account</li>
                  <li>Remove the 90-day auto-delete timer</li>
                  <li>Allow them to login to the employee portal</li>
                </ul>
              </div>
            )}

            {newStage === 'rejected' && (
              <div className="bg-red-50 border border-red-200 rounded-lg p-3">
                <p className="text-xs text-red-700">
                  This applicant will be marked as rejected. Their record will
                  remain for 90 days then auto-delete.
                </p>
              </div>
            )}

            <div className="flex gap-2 justify-end">
              <Button
                variant="secondary"
                onClick={() => setIsStageModalOpen(false)}
              >
                Cancel
              </Button>
              <Button
                variant="primary"
                onClick={handleStageUpdate}
                isLoading={isSubmittingStage}
                isDisabled={isSubmittingStage || !newStage}
              >
                Confirm
              </Button>
            </div>
          </div>
        )}
      </Modal>

      {/* ADD NOTE MODAL */}
      <Modal
        isOpen={isNoteModalOpen}
        onClose={() => setIsNoteModalOpen(false)}
        title="Add Note"
        size="sm"
      >
        {noteApplicant && (
          <div className="space-y-4">
            <p className="text-sm text-gray-600">
              Adding note for: <strong>{noteApplicant.fullName}</strong>
            </p>

            <div className="flex flex-col gap-1">
              <label className="text-sm font-medium text-gray-700">Note</label>
              <textarea
                value={noteText}
                onChange={(e) => setNoteText(e.target.value)}
                rows={4}
                placeholder="Write your note here..."
                className="w-full px-3 py-2 border border-gray-300 rounded focus:outline-none focus:ring-2 focus:ring-brand-accent text-sm resize-none"
              />
            </div>

            <div className="flex gap-2 justify-end">
              <Button
                variant="secondary"
                onClick={() => setIsNoteModalOpen(false)}
              >
                Cancel
              </Button>
              <Button
                variant="primary"
                onClick={handleAddNote}
                isLoading={isSubmittingNote}
                isDisabled={isSubmittingNote || !noteText.trim()}
              >
                Add Note
              </Button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
