import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import api from '../../lib/api.js';
import {
  Button,
  Card,
  ConfirmDialog,
  Input,
  LoadingSpinner,
  Modal,
  PageHeader,
  StatCard,
  Table,
  Toast,
  FiltersBar,
} from '../../components/ui';

const extractErrorMessage = (err, fallback) => {
  const message = err?.response?.data?.error;
  if (typeof message === 'string') return message;
  return fallback;
};

const formatDate = (value) => {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' });
};

const formatDateTime = (value) => {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
};

const toDateInputValue = (value) => {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return date.toISOString().slice(0, 10);
};

const getRelativeTime = (dateString) => {
  if (!dateString) return '—';
  const date = new Date(dateString);
  if (Number.isNaN(date.getTime())) return '—';
  const now = new Date();
  const diffMs = now - date;
  const diffMins = Math.floor(diffMs / (1000 * 60));
  const diffHours = Math.floor(diffMs / (1000 * 60 * 60));
  const diffDays = Math.floor(diffMs / (1000 * 60 * 60 * 24));

  if (diffMins < 1) return 'Just now';
  if (diffMins < 60) return `${diffMins}m ago`;
  if (diffHours < 24) return `${diffHours}h ago`;
  if (diffDays < 7) return `${diffDays}d ago`;
  return formatDateTime(dateString);
};

const renderPolicyContent = (content) => {
  if (!content) return <p className="text-gray-500 italic">No content available.</p>;
  const lines = content.split('\n');
  const elements = [];
  let currentParagraph = [];

  lines.forEach((line, index) => {
    const trimmed = line.trim();
    if (!trimmed) {
      if (currentParagraph.length > 0) {
        elements.push(
          <p key={`p-${index}`} className="mb-4 leading-relaxed text-gray-800">
            {currentParagraph.join(' ')}
          </p>
        );
        currentParagraph = [];
      }
    } else if (trimmed === trimmed.toUpperCase() && trimmed.length > 3 && !trimmed.includes(' ')) {
      if (currentParagraph.length > 0) {
        elements.push(
          <p key={`p-${index}`} className="mb-4 leading-relaxed text-gray-800">
            {currentParagraph.join(' ')}
          </p>
        );
        currentParagraph = [];
      }
      elements.push(
        <h3 key={`h-${index}`} className="text-[11px] font-semibold tracking-widest uppercase text-gray-400 mt-8 mb-3">
          {trimmed}
        </h3>
      );
    } else if (trimmed.endsWith(':') && trimmed.length < 50) {
      if (currentParagraph.length > 0) {
        elements.push(
          <p key={`p-${index}`} className="mb-4 leading-relaxed text-gray-800">
            {currentParagraph.join(' ')}
          </p>
        );
        currentParagraph = [];
      }
      elements.push(
        <h4 key={`h4-${index}`} className="text-base font-semibold text-gray-900 mt-4 mb-2">
          {trimmed}
        </h4>
      );
    } else {
      currentParagraph.push(trimmed);
    }
  });

  if (currentParagraph.length > 0) {
    elements.push(
      <p key="last" className="mb-4 leading-relaxed text-gray-800">
        {currentParagraph.join(' ')}
      </p>
    );
  }

  return elements;
};

const getEmployeeName = (user) => {
  if (!user) return 'Auto-generated'; // For system-generated policies
  const firstName = user.personalInfo?.firstName || user.personalInfo?.givenName || '';
  const lastName = user.personalInfo?.lastName || '';
  return `${firstName} ${lastName}`.trim() || user.email || 'Unknown User';
};

const isVersionValid = (version) => {
  if (!version || typeof version !== 'string') return false;
  return /^v?\d+(\.\d+)*$/.test(version.trim());
};

export default function AdminPrivacyPolicy() {
  const [currentPolicy, setCurrentPolicy] = useState(null);
  const [consents, setConsents] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isEditModalOpen, setIsEditModalOpen] = useState(false);
  const [editModalTab, setEditModalTab] = useState('edit');

  const [activeTab, setActiveTab] = useState('policy');

  const [toastMessage, setToastMessage] = useState('');
  const [toastType, setToastType] = useState('success');

  const [editForm, setEditForm] = useState({
    version: '',
    effectiveDate: '',
    content: '',
  });
  const originalFormRef = useRef(null);

  const [isSaveConfirmOpen, setIsSaveConfirmOpen] = useState(false);
  const [isDiscardConfirmOpen, setIsDiscardConfirmOpen] = useState(false);

  const [policyHistory, setPolicyHistory] = useState([]);
  const [isRestoreModalOpen, setIsRestoreModalOpen] = useState(false);
  const [restoreForm, setRestoreForm] = useState({ policyId: '', newVersion: '', effectiveDate: '' });
  const [isRestoring, setIsRestoring] = useState(false);
  const [isViewModalOpen, setIsViewModalOpen] = useState(false);
  const [viewingPolicy, setViewingPolicy] = useState(null);

  const fetchHistory = useCallback(async () => {
    try {
      const res = await api.get('/privacy/policy/history');
      setPolicyHistory(res.data?.data || []);
    } catch (err) {
      setToastType('error');
      setToastMessage(extractErrorMessage(err, 'Failed to load policy history'));
    }
  }, []);

  const handleRestoreOpen = (policy) => {
    setRestoreForm({
      policyId: policy._id,
      newVersion: `restore-${policy.version}`,
      effectiveDate: toDateInputValue(new Date()),
    });
    setIsRestoreModalOpen(true);
  };

  const handleViewOpen = (policy) => {
    setViewingPolicy(policy);
    setIsViewModalOpen(true);
  };

  const handleRestoreSubmit = async () => {
    if (!isVersionValid(restoreForm.newVersion) || !restoreForm.effectiveDate) {
      setToastType('error');
      setToastMessage('Valid version and effective date required');
      return;
    }
    setIsRestoring(true);
    try {
      await api.post('/privacy/policy/restore', restoreForm);
      setToastType('success');
      setToastMessage('Policy restored successfully');
      setIsRestoreModalOpen(false);
      await Promise.all([fetchPolicy(), fetchHistory()]);
    } catch (err) {
      setToastType('error');
      setToastMessage(extractErrorMessage(err, 'Restore failed'));
    } finally {
      setIsRestoring(false);
    }
  };

  const historyColumns = useMemo(() => [
    { key: 'version', label: 'Version', render: (row) => <span className="font-mono">v{row.version}</span> },
    { key: 'isActive', label: 'Status', render: (row) => (
      <span className={`px-2 py-1 rounded-full text-xs ${row.isActive ? 'bg-emerald-100 text-emerald-800' : 'bg-gray-100 text-gray-700'}`}>
        {row.isActive ? 'Active' : 'Archived'}
      </span>
    ) },
    { key: 'effectiveDate', label: 'Effective', render: (row) => formatDate(row.effectiveDate) },
    { key: 'updatedBy', label: 'Updated By', render: (row) => getEmployeeName(row.updatedBy) },
    { key: 'createdAt', label: 'Created', render: (row) => formatDateTime(row.createdAt) },
    { 
      key: 'actions', 
      label: 'Actions', 
      render: (row) => (
        <div className="flex gap-2">
           <Button 
            size="sm" 
            variant="outline" 
            onClick={() => handleViewOpen(row)}
            className="text-xs px-2 py-1 h-auto"
          >
            View
          </Button>
          {!row.isActive && (
            <Button 
              size="sm" 
              variant="outline" 
              onClick={() => handleRestoreOpen(row)}
              className="text-xs px-2 py-1 h-auto"
            >
              Restore
            </Button>
          )}
        </div>
      )
    },
  ], []);

  useEffect(() => {
    if (activeTab === 'history') {
      fetchHistory();
    }
  }, [activeTab, fetchHistory]);

  const [consentFilters, setConsentFilters] = useState({
    searchTerm: '',
    policyVersion: 'all',
    consentType: 'all',
    startDate: '',
    endDate: '',
  });


  const isDirty = useMemo(() => {

    if (!originalFormRef.current) return false;
    return (
      editForm.version !== originalFormRef.current.version ||
      editForm.effectiveDate !== originalFormRef.current.effectiveDate ||
      editForm.content !== originalFormRef.current.content
    );
  }, [editForm]);

  const filteredConsents = useMemo(() => {
    return consents.filter((consent) => {
      const user = consent.userId;
      const userName = getEmployeeName(user);
      const userEmail = user?.email || '';

      if (consentFilters.searchTerm) {
        const searchLower = consentFilters.searchTerm.toLowerCase();
        if (!userName.toLowerCase().includes(searchLower) && !userEmail.toLowerCase().includes(searchLower)) {
          return false;
        }
      }

      if (consentFilters.policyVersion !== 'all' && consent.policyVersion !== consentFilters.policyVersion) {
        return false;
      }

      if (consentFilters.consentType !== 'all' && consent.consentType !== consentFilters.consentType) {
        return false;
      }

      if (consentFilters.startDate) {
        const startDate = new Date(consentFilters.startDate);
        const consentDate = new Date(consent.agreedAt);
        if (consentDate < startDate) return false;
      }
      if (consentFilters.endDate) {
        const endDate = new Date(consentFilters.endDate);
        endDate.setHours(23, 59, 59, 999);
        const consentDate = new Date(consent.agreedAt);
        if (consentDate > endDate) return false;
      }

      return true;
    });
  }, [consents, consentFilters]);

  const totalConsents = consents.length;
  const currentVersion = currentPolicy?.version ? `v${currentPolicy.version}` : '—';
  const lastUpdated = currentPolicy?.updatedAt ? formatDate(currentPolicy.updatedAt) : '—';
  const uniqueUsersCurrentVersion = new Set(
    consents.filter(c => c.policyVersion === currentPolicy?.version).map(c => c.userId?._id)
  ).size;

  const consentLogColumns = useMemo(() => [
    {
      key: 'user',
      label: 'User',
      render: (row) => (
        <div>
          <div className="font-medium text-gray-900">{getEmployeeName(row.userId)}</div>
          <div className="text-xs text-gray-500">{row.userId?.email || '—'}</div>
        </div>
      ),
    },
    {
      key: 'role',
      label: 'Role',
      render: (row) => (
        <span className={'inline-flex items-center px-2 py-1 rounded text-xs font-medium ' + (
          row.userId?.role === 'employee' ? 'bg-blue-50 text-blue-800' :
          row.userId?.role === 'admin' ? 'bg-purple-50 text-purple-800' :
          row.userId?.role === 'hr' ? 'bg-green-50 text-green-800' :
          'bg-gray-100 text-gray-600'
        )}>
          {row.userId?.role || 'unknown'}
        </span>
      ),
    },
    {
      key: 'policyVersion',
      label: 'Policy Version',
      render: (row) => <span>v{row.policyVersion}</span>,
    },
    {
      key: 'consentType',
      label: 'Consent Type',
      render: (row) => (
        <span className={'inline-block px-2 py-1 rounded text-xs font-medium ' + (
          row.consentType === 'login' ? 'bg-blue-100 text-blue-800' :
          row.consentType === 'onboarding' ? 'bg-green-100 text-green-800' :
          'bg-gray-100 text-gray-800'
        )}>
          {row.consentType}
        </span>
      ),
    },
    {
      key: 'agreedAt',
      label: 'Agreed At',
      render: (row) => (
        <span title={formatDateTime(row.agreedAt)} className="text-gray-500 text-xs">
          {getRelativeTime(row.agreedAt)}
        </span>
      ),
    },
  ], []);

  const fetchPolicy = useCallback(async () => {
    try {
      const res = await api.get('/privacy/policy');
      setCurrentPolicy(res.data?.data || null);
    } catch (err) {
      setToastType('error');
      setToastMessage(extractErrorMessage(err, 'Failed to load privacy policy'));
    }
  }, []);

  const fetchConsents = useCallback(async () => {
    try {
      const params = {};
      if (consentFilters.policyVersion !== 'all') {
        params.policyVersion = consentFilters.policyVersion;
      }
      if (consentFilters.consentType !== 'all') {
        params.consentType = consentFilters.consentType;
      }
      if (consentFilters.startDate) {
        params.startDate = consentFilters.startDate;
      }
      if (consentFilters.endDate) {
        params.endDate = consentFilters.endDate;
      }

      const res = await api.get('/privacy/consent', { params });
      setConsents(Array.isArray(res.data?.data) ? res.data.data : []);
    } catch (err) {
      setToastType('error');
      setToastMessage(extractErrorMessage(err, 'Failed to load consents'));
    }
  }, [consentFilters]);

  useEffect(() => {
    const load = async () => {
      try {
        setIsLoading(true);
        await Promise.all([fetchPolicy(), fetchConsents()]);
      } finally {
        setIsLoading(false);
      }
    };
    load();
  }, [fetchPolicy, fetchConsents]);

  const handleOpenEditModal = () => {
    if (currentPolicy) {
      const initial = {
        version: currentPolicy.version,
        effectiveDate: toDateInputValue(currentPolicy.effectiveDate),
        content: currentPolicy.content,
      };
      setEditForm(initial);
      originalFormRef.current = { ...initial };
    }
    setEditModalTab('edit');
    setIsEditModalOpen(true);
  };

  const handleCloseEditModal = () => {
    if (isDirty) {
      setIsDiscardConfirmOpen(true);
    } else {
      setIsEditModalOpen(false);
    }
  };

  const handleConfirmDiscard = () => {
    setIsDiscardConfirmOpen(false);
    setIsEditModalOpen(false);
  };

  const handleRequestSave = () => {
    if (!editForm.version || !editForm.effectiveDate || !editForm.content) {
      setToastType('error');
      setToastMessage('All fields are required');
      return;
    }
    if (!isVersionValid(editForm.version)) {
      setToastType('error');
      setToastMessage('Version must be a valid format (e.g., 1.0, 2.1, v3)');
      return;
    }
    setIsSaveConfirmOpen(true);
  };

  const handleConfirmSave = async () => {
    setIsSaveConfirmOpen(false);
    setIsSubmitting(true);
    try {
      await api.patch('/privacy/policy', {
        version: editForm.version.trim(),
        effectiveDate: new Date(editForm.effectiveDate),
        content: editForm.content,
      });

      setToastType('success');
      setToastMessage('Privacy policy updated successfully. All employees will need to re-agree.');
      setIsEditModalOpen(false);
      originalFormRef.current = null;
      await fetchPolicy();
      await fetchConsents();
    } catch (err) {
      setToastType('error');
      setToastMessage(extractErrorMessage(err, 'Failed to update privacy policy'));
    } finally {
      setIsSubmitting(false);
    }
  };

  

  return (
    <div className="space-y-6 p-6">
      <PageHeader title="Privacy Policy" />

      {toastMessage && (
        <Toast message={toastMessage} type={toastType} onClose={() => setToastMessage('')} />
      )}

      {/* Tabs */}
      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={() => setActiveTab('policy')}
          className={'px-3 py-1.5 rounded-full text-[12px] font-medium border ' + (activeTab === 'policy' ? 'bg-brand-primary text-white border-brand-primary' : 'bg-white text-gray-600 border-gray-300 hover:bg-gray-50')}
        >
          Policy
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('consent-log')}
          className={'px-3 py-1.5 rounded-full text-[12px] font-medium border ' + (activeTab === 'consent-log' ? 'bg-brand-primary text-white border-brand-primary' : 'bg-white text-gray-600 border-gray-300 hover:bg-gray-50')}
        >
          Consent Log
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('history')}
          className={'px-3 py-1.5 rounded-full text-[12px] font-medium border ' + (activeTab === 'history' ? 'bg-brand-primary text-white border-brand-primary' : 'bg-white text-gray-600 border-gray-300 hover:bg-gray-50')}
        >
          Version History
        </button>
      </div>


      {/* Tab Content */}
      {activeTab === 'policy' && (
        <Card >
          <div className="p-8">
            <div className="flex items-center justify-between mb-6 ">
              <div>
                <h1 className="text-2xl font-semibold text-gray-900">Privacy Policy</h1>
                <p className="text-xs text-gray-500 mt-1">
                  <span>Version {currentPolicy?.version}</span>
                  <span className="mx-2">·</span>
                  <span>Effective {formatDate(currentPolicy?.effectiveDate)}</span>
                  <span className="mx-2">·</span>
                  <span>Last updated {lastUpdated}</span>
                </p>
              </div>
              <Button
                onClick={handleOpenEditModal}
                className="px-4 py-2 bg-brand-accent text-white rounded-md hover:bg-brand-accent/90"
              >
                Edit Policy
              </Button>
            </div>

            <div className="bg-gray-50 p-8 rounded-lg">
              <div className="max-w-3xl mx-auto bg-white rounded-lg border border-gray-100 p-8 shadow-sm">
                <div className="prose prose-gray max-w-none">
                  {renderPolicyContent(currentPolicy?.content)}
                </div>
              </div>
            </div>
          </div>
        </Card>
      )}

      {activeTab === 'history' && (
        <Card>
          <div className="p-6 border-b border-gray-200">
            <h3 className="text-lg font-semibold text-gray-900 flex items-center gap-2">
              Version History
            </h3>
            <p className="text-sm text-gray-600 mt-1">All privacy policy versions with restore capability.</p>
          </div>
          <div className="p-2 pt-4">
            <Table
              columns={historyColumns}
              data={policyHistory}
              isLoading={isLoading}
              emptyMessage="No policy history found"
            />
          </div>
        </Card>
      )}

      {activeTab === 'consent-log' && (
        <Card>

          <div className="p-6 border-b border-gray-200">
            <h3 className="text-lg font-semibold text-gray-900">Consent Audit Log</h3>
            <p className="text-sm text-gray-600 mt-1">
              Track all user consents to the privacy policy across versions and types.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4 mt-4 mb-4 px-2">
            <StatCard
              title="Total Consents"
              value={totalConsents}
              valueClassName="text-brand-primary"
            />
            <StatCard
              title="Current Version"
              value={currentVersion}
              valueClassName="text-violet-600"
            />
            <StatCard
              title="Last Updated"
              value={lastUpdated}
              valueClassName="text-slate-900"
            />
            <StatCard
              title="Users Agreed"
              value={uniqueUsersCurrentVersion}
              valueClassName="text-emerald-600"
            />
          </div>

          <div className="px-2">
            <FiltersBar className="mb-4"
              onReset={() => setConsentFilters({
                searchTerm: '',
                policyVersion: 'all',
                consentType: 'all',
                startDate: '',
                endDate: '',
              })}
              onRefresh={() => fetchConsents()}
              isLoading={isLoading}
            >
              <div className="flex items-center gap-2">
                <span className="text-sm text-gray-500 flex-shrink-0">Search</span>
                <input
                  type="text"
                  placeholder="Search user name or email..."
                  value={consentFilters.searchTerm}
                  onChange={(e) => setConsentFilters({ ...consentFilters, searchTerm: e.target.value })}
                  className="w-80 px-3 py-1.5 text-sm border border-gray-200 rounded-md bg-white text-gray-900 placeholder:text-gray-400 focus:outline-none focus:ring-1 focus:ring-brand-accent"
                />
              </div>
              <div className="flex items-center gap-2">
                <span className="text-sm text-gray-500">Version</span>
                <select
                  value={consentFilters.policyVersion}
                  onChange={(e) =>
                    setConsentFilters({ ...consentFilters, policyVersion: e.target.value })
                  }
                  className="px-2 py-2 border border-gray-300 rounded-md text-sm focus:ring-2 focus:ring-brand-accent focus:border-transparent"
                >
                  <option value="all">All Versions</option>
                  {[...new Set(consents.map((c) => c.policyVersion))].map((version) => (
                    <option key={version} value={version}>
                      Version {version}
                    </option>
                  ))}
                </select>
              </div>
              <div className="flex items-center gap-2">
                <span className="text-sm text-gray-500">Type</span>
                <select
                  value={consentFilters.consentType}
                  onChange={(e) =>
                    setConsentFilters({ ...consentFilters, consentType: e.target.value })
                  }
                  className="px-2 py-2 border border-gray-300 rounded-md text-sm focus:ring-2 focus:ring-brand-accent focus:border-transparent"
                >
                  <option value="all">All Types</option>
                  <option value="login">Login</option>
                  <option value="onboarding">Onboarding</option>
                </select>
              </div>
              <div className="flex items-center gap-2">
                <span className="text-sm text-gray-500">From</span>
                <Input
                  type="date"
                  value={consentFilters.startDate}
                  onChange={(e) =>
                    setConsentFilters({ ...consentFilters, startDate: e.target.value })
                  }
                  placeholder="Start Date"
                />
              </div>
              <div className="flex items-center gap-2">
                <span className="text-sm text-gray-500">To</span>
                <Input
                  type="date"
                  value={consentFilters.endDate}
                  onChange={(e) =>
                    setConsentFilters({ ...consentFilters, endDate: e.target.value })
                  }
                  placeholder="End Date"
                />
              </div>
            </FiltersBar>
          </div>

          <div className="px-2 pb-6">
            <Table
              columns={consentLogColumns}
              data={filteredConsents}
              isLoading={isLoading}
              emptyMessage="No consents recorded yet"
            />
          </div>
        </Card>
      )}

      {/* Edit Policy Modal */}
      <Modal
        isOpen={isEditModalOpen}
        onClose={handleCloseEditModal}
        size="2xl"
        title="Edit Privacy Policy"
        footer={
          <>
            <Button
              onClick={handleCloseEditModal}
              isDisabled={isSubmitting}
              className="px-4 py-2 border border-gray-300 text-gray-700 rounded-md hover:bg-gray-50"
            >
              Cancel
            </Button>
            <Button
              onClick={handleRequestSave}
              isLoading={isSubmitting}
              isDisabled={isSubmitting || !isVersionValid(editForm.version) || !editForm.effectiveDate || !editForm.content}
              className="px-4 py-2 bg-brand-accent text-white rounded-md hover:bg-brand-accent/90"
            >
              Save Policy
            </Button>
          </>
        }
      >
        <div className="space-y-4">
          {/* Tabs */}
          <div className="flex items-center justify-between">
            <p className="text-sm text-gray-600">
              Update the privacy policy content and version information.
            </p>
            <div className="flex items-center gap-1 bg-gray-200 rounded-lg p-1">
              <button
                type="button"
                onClick={() => setEditModalTab('edit')}
                className={'px-3 py-1.5 rounded-md text-xs font-medium transition-colors ' + (editModalTab === 'edit' ? 'bg-white text-gray-900 shadow-sm' : 'text-gray-600 hover:text-gray-900')}
              >
                Edit
              </button>
              <button
                type="button"
                onClick={() => setEditModalTab('preview')}
                className={'px-3 py-1.5 rounded-md text-xs font-medium transition-colors ' + (editModalTab === 'preview' ? 'bg-white text-gray-900 shadow-sm' : 'text-gray-600 hover:text-gray-900')}
              >
                Preview
              </button>
            </div>
          </div>

          {editModalTab === 'edit' ? (
            <>
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-medium text-gray-900 mb-1">
                    Version *
                  </label>
                  <Input
                    type="text"
                    placeholder="e.g., 1.0, 1.1"
                    value={editForm.version}
                    onChange={(e) => setEditForm({ ...editForm, version: e.target.value })}
                  />
                  {!isVersionValid(editForm.version) && editForm.version && (
                    <p className="text-xs text-red-600 mt-1">
                      Please enter a valid version (e.g., 1.0, 2.1, v3)
                    </p>
                  )}
                </div>

                <div>
                  <label className="block text-sm font-medium text-gray-900 mb-1">
                    Effective Date *
                  </label>
                  <Input
                    type="date"
                    value={editForm.effectiveDate}
                    onChange={(e) =>
                      setEditForm({ ...editForm, effectiveDate: e.target.value })
                    }
                  />
                </div>
              </div>

              <div>
                <label className="block text-sm font-medium text-gray-900 mb-1">
                  Policy Content *
                </label>
                <textarea
                  value={editForm.content}
                  onChange={(e) => setEditForm({ ...editForm, content: e.target.value })}
                  rows={16}
                  className="w-full px-3 py-2 border border-gray-300 rounded-md text-sm font-mono focus:ring-2 focus:ring-brand-accent focus:border-transparent min-h-[400px]"
                  placeholder="Enter the full privacy policy text..."
                />
                <p className="text-xs text-gray-500 mt-1">
                  Use ALL CAPS lines for section headings (e.g. INTRODUCTION, DATA WE COLLECT)
                </p>
              </div>

              <div className="p-4 bg-amber-50 border border-amber-200 rounded-md text-amber-800">
                <p className="text-xs">
                  <strong>Warning:</strong> Saving a new version will require all users to
                  re-agree to the updated Privacy Policy on their next login.
                </p>
              </div>
            </>
          ) : (
            <div className="bg-gray-50 p-6 rounded-lg min-h-[400px]">
              <div className="max-w-3xl mx-auto bg-white p-6 rounded shadow-sm">
                <div className="prose prose-gray max-w-none">
                  <div className="mb-4 pb-4 border-b border-gray-100">
                    <p className="text-sm text-gray-500">
                      Previewing Version {editForm.version || '—'} • Effective {formatDate(editForm.effectiveDate)}
                    </p>
                  </div>
                  {renderPolicyContent(editForm.content)}
                </div>
              </div>
            </div>
          )}
        </div>
      </Modal>

      {/* Save Confirmation Dialog */}
      <ConfirmDialog
        isOpen={isSaveConfirmOpen}
        onClose={() => setIsSaveConfirmOpen(false)}
        onConfirm={handleConfirmSave}
        title="Confirm Policy Update"
        message="You are about to publish a new privacy policy version. This will deactivate the current policy and require all users to re-consent on their next login."
        messageSecondary={`New version: ${editForm.version || '—'} • Effective: ${formatDate(editForm.effectiveDate)}`}
        confirmLabel="Publish Policy"
        cancelLabel="Cancel"
        variant="danger"
        tone="warning"
        isLoading={isSubmitting}
      />

      {/* Restore Modal */}
      <Modal
        isOpen={isRestoreModalOpen}
        onClose={() => setIsRestoreModalOpen(false)}
        title="Restore Policy Version"
        footer={
          <>
            <Button
              onClick={() => setIsRestoreModalOpen(false)}
              isDisabled={isRestoring}
            >
              Cancel
            </Button>
            <Button
              onClick={handleRestoreSubmit}
              isLoading={isRestoring}
              isDisabled={!isVersionValid(restoreForm.newVersion) || !restoreForm.effectiveDate || isRestoring}
            >
              Restore as New
            </Button>
          </>
        }
      >
        <div className="space-y-4">
          <Input
            value={restoreForm.policyId}
            readOnly
            placeholder="Policy ID"
          />
          <Input
            type="text"
            value={restoreForm.newVersion}
            onChange={(e) => setRestoreForm({...restoreForm, newVersion: e.target.value})}
            placeholder="New version (e.g. 1.1-restore)"
          />
          <Input
            type="date"
            value={restoreForm.effectiveDate}
            onChange={(e) => setRestoreForm({...restoreForm, effectiveDate: e.target.value})}
          />
          <div className="p-3 bg-amber-50 border rounded text-xs text-amber-800">
            This will create a new active version. All users will need to re-consent.
          </div>
        </div>
      </Modal>

      {/* Discard Confirmation Dialog */}
      <ConfirmDialog
        isOpen={isDiscardConfirmOpen}
        onClose={() => setIsDiscardConfirmOpen(false)}
        onConfirm={handleConfirmDiscard}
        title="Unsaved Changes"
        message="You have unsaved changes. Are you sure you want to discard them?"
        confirmLabel="Discard Changes"
        cancelLabel="Keep Editing"
        variant="danger"
        tone="danger"
      />

      {/* View Policy Modal */}
      <Modal
        isOpen={isViewModalOpen}
        onClose={() => setIsViewModalOpen(false)}
        size="2xl"
        title={`Privacy Policy v${viewingPolicy?.version}`}
      >
        {viewingPolicy && (
          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-4 text-sm text-gray-600">
              <div>
                <strong>Status:</strong> {viewingPolicy.isActive ? 'Active' : 'Archived'}
              </div>
              <div>
                <strong>Effective:</strong> {formatDate(viewingPolicy.effectiveDate)}
              </div>
              <div>
                <strong>Updated By:</strong> {getEmployeeName(viewingPolicy.updatedBy)}
              </div>
              <div>
                <strong>Created:</strong> {formatDateTime(viewingPolicy.createdAt)}
              </div>
            </div>
            <div className="border-t pt-4">
              <div className="max-w-3xl mx-auto bg-white rounded-lg border border-gray-100 p-6 shadow-sm">
                <div className="prose prose-gray max-w-none">
                  {renderPolicyContent(viewingPolicy.content)}
                </div>
              </div>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}


